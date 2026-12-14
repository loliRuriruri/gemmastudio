"""Offline image tools worker for Gemma Studio (background removal & upscaling).

Runs under Creator ComfyUI's Python environment (PIL, numpy, onnxruntime, torch, spandrel).
All outputs are written to explicit non-destructive target PNG paths and reported as JSON.
"""
import argparse
import json
import os
import sys


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def run_bg_remove(args):
    import numpy as np
    import onnxruntime as ort
    from PIL import Image, ImageOps

    if not os.path.isfile(args.input):
        raise FileNotFoundError(f"Input file not found: {args.input}")
    if not args.model or not os.path.isfile(args.model):
        raise FileNotFoundError(f"Background removal ONNX model not found: {args.model}")

    raw_img = ImageOps.exif_transpose(Image.open(args.input))
    orig_w, orig_h = raw_img.size
    existing_alpha = None
    if raw_img.mode in ("RGBA", "LA") or ("transparency" in raw_img.info):
        rgba = raw_img.convert("RGBA")
        existing_alpha = np.asarray(rgba.getchannel("A"), dtype=np.float32) / 255.0
        rgb_img = rgba.convert("RGB")
    else:
        rgb_img = raw_img.convert("RGB")

    input_size = (1024, 1024)
    resized = rgb_img.resize(input_size, Image.Resampling.BILINEAR)
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    # Standard ISNet normalization: (x - 0.5) / 1.0 -> [-0.5, 0.5]
    arr = (arr - 0.5) / 1.0
    tensor = np.ascontiguousarray(np.transpose(arr, (2, 0, 1))[None, ...], dtype=np.float32)

    avail = ort.get_available_providers()
    providers = [p for p in ("CUDAExecutionProvider", "CPUExecutionProvider") if p in avail]
    if not providers:
        providers = ["CPUExecutionProvider"]

    session = None
    used_provider = "CPUExecutionProvider"
    try:
        session = ort.InferenceSession(args.model, providers=providers)
        used_provider = session.get_providers()[0] if session.get_providers() else providers[0]
    except Exception:
        session = ort.InferenceSession(args.model, providers=["CPUExecutionProvider"])
        used_provider = "CPUExecutionProvider"

    in_name = session.get_inputs()[0].name
    out_name = session.get_outputs()[0].name
    pred = session.run([out_name], {in_name: tensor})[0]
    mask = np.squeeze(pred).astype(np.float32)

    m_min = float(mask.min())
    m_max = float(mask.max())
    if m_min < -0.05 or m_max > 1.05:
        # Handle un-normalized logits cleanly via sigmoid when outside [0, 1]
        mask = 1.0 / (1.0 + np.exp(-np.clip(mask, -30.0, 30.0)))
    elif m_max > m_min:
        mask = (mask - m_min) / (m_max - m_min)
    mask = np.clip(mask, 0.0, 1.0)

    mask_u8 = (mask * 255.0 + 0.5).astype(np.uint8)
    alpha_img = Image.fromarray(mask_u8, mode="L").resize((orig_w, orig_h), Image.Resampling.LANCZOS)
    alpha = np.asarray(alpha_img, dtype=np.float32) / 255.0

    if args.tidy:
        # Suppress faint semi-transparent background haze while preserving smooth hair transitions
        low, high = 0.12, 0.88
        t = np.clip((alpha - low) / (high - low), 0.0, 1.0)
        alpha = t * t * (3.0 - 2.0 * t)

    if existing_alpha is not None:
        alpha = np.minimum(alpha, existing_alpha)

    final_alpha_u8 = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)
    final_alpha_img = Image.fromarray(final_alpha_u8, mode="L")

    out_rgba = rgb_img.convert("RGBA")
    out_rgba.putalpha(final_alpha_img)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    out_rgba.save(args.output, format="PNG")

    if args.alpha_out:
        os.makedirs(os.path.dirname(os.path.abspath(args.alpha_out)), exist_ok=True)
        final_alpha_img.save(args.alpha_out, format="PNG")

    emit({
        "ok": True,
        "width": orig_w,
        "height": orig_h,
        "provider": used_provider,
        "model": os.path.basename(args.model),
        "output": args.output,
        "alphaOutput": args.alpha_out or "",
    })


def _tiled_spandrel_upscale(model, tensor_rgb, scale, device, tile=512, overlap=32):
    import torch

    _, _, h, w = tensor_rgb.shape
    if h <= tile and w <= tile:
        with torch.no_grad():
            return model(tensor_rgb)

    out_h, out_w = h * scale, w * scale
    output = tensor_rgb.new_zeros((1, 3, out_h, out_w))
    weight = tensor_rgb.new_zeros((1, 1, out_h, out_w))
    stride = max(64, tile - overlap * 2)

    ys = list(range(0, max(1, h - tile + 1), stride))
    if not ys or ys[-1] + tile < h:
        ys.append(max(0, h - tile))
    xs = list(range(0, max(1, w - tile + 1), stride))
    if not xs or xs[-1] + tile < w:
        xs.append(max(0, w - tile))

    with torch.no_grad():
        for y0 in ys:
            y1 = min(h, y0 + tile)
            for x0 in xs:
                x1 = min(w, x0 + tile)
                patch = tensor_rgb[:, :, y0:y1, x0:x1]
                sr = model(patch)
                oy0, oy1 = y0 * scale, y1 * scale
                ox0, ox1 = x0 * scale, x1 * scale
                output[:, :, oy0:oy1, ox0:ox1] += sr
                weight[:, :, oy0:oy1, ox0:ox1] += 1.0

    return output / torch.clamp(weight, min=1.0)


def _apply_target_geometry(img, target_w, target_h, fit_mode):
    from PIL import Image

    w, h = img.size
    if target_w <= 0 or target_h <= 0:
        return img
    if fit_mode == "crop":
        src_ratio = w / float(h)
        dst_ratio = target_w / float(target_h)
        if abs(src_ratio - dst_ratio) > 1e-4:
            if src_ratio > dst_ratio:
                crop_w = max(1, int(round(h * dst_ratio)))
                left = (w - crop_w) // 2
                img = img.crop((left, 0, left + crop_w, h))
            else:
                crop_h = max(1, int(round(w / dst_ratio)))
                top = (h - crop_h) // 2
                img = img.crop((0, top, w, top + crop_h))
        return img.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # preserve aspect ratio inside target_w x target_h
    ratio = min(target_w / float(w), target_h / float(h))
    out_w = max(1, int(round(w * ratio)))
    out_h = max(1, int(round(h * ratio)))
    return img.resize((out_w, out_h), Image.Resampling.LANCZOS)


def run_upscale(args):
    import numpy as np
    from PIL import Image, ImageOps

    if not os.path.isfile(args.input):
        raise FileNotFoundError(f"Input file not found: {args.input}")

    raw_img = ImageOps.exif_transpose(Image.open(args.input))
    orig_w, orig_h = raw_img.size
    has_alpha = raw_img.mode in ("RGBA", "LA") or ("transparency" in raw_img.info)
    alpha_chan = raw_img.convert("RGBA").getchannel("A") if has_alpha else None
    rgb_img = raw_img.convert("RGB")

    target_w = int(args.width or 0)
    target_h = int(args.height or 0)
    if target_w <= 0 or target_h <= 0:
        scale_factor = float(args.scale or 2.0)
        target_w = max(1, int(round(orig_w * scale_factor)))
        target_h = max(1, int(round(orig_h * scale_factor)))

    device_used = "cpu"
    model_used = "lanczos"

    if args.model and os.path.isfile(args.model):
        import torch
        import spandrel

        descriptor = spandrel.ModelLoader().load_from_file(args.model)
        model_scale = int(getattr(descriptor, "scale", 4) or 4)
        model = descriptor.model
        model.eval()

        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        device_used = "cuda" if device.type == "cuda" else "cpu"
        model_used = os.path.basename(args.model)

        arr = np.asarray(rgb_img, dtype=np.float32) / 255.0
        tensor_base = torch.from_numpy(np.transpose(arr, (2, 0, 1))[None, ...])

        def infer(use_half):
            m = model.to(device)
            t = tensor_base.to(device)
            if use_half:
                m = m.half()
                t = t.half()
            else:
                m = m.float()
                t = t.float()
            out_t = _tiled_spandrel_upscale(m, t, model_scale, device, tile=max(128, int(args.tile or 512)))
            return out_t.float().clamp(0.0, 1.0).cpu().numpy()

        try:
            out_np = infer(device.type == "cuda")
        except Exception:
            if device.type == "cuda":
                try:
                    out_np = infer(False)
                except Exception:
                    device = torch.device("cpu")
                    device_used = "cpu"
                    out_np = infer(False)
            else:
                raise

        out_rgb_u8 = np.clip(np.transpose(out_np[0], (1, 2, 0)) * 255.0 + 0.5, 0, 255).astype(np.uint8)
        up_img = Image.fromarray(out_rgb_u8, mode="RGB")
    else:
        up_img = rgb_img

    final_img = _apply_target_geometry(up_img, target_w, target_h, args.fit)
    if alpha_chan is not None:
        if args.fit == "crop":
            # Match crop on alpha channel before resizing
            aw, ah = alpha_chan.size
            src_ratio = aw / float(ah)
            dst_ratio = final_img.width / float(final_img.height)
            if abs(src_ratio - dst_ratio) > 1e-4:
                if src_ratio > dst_ratio:
                    cw = max(1, int(round(ah * dst_ratio)))
                    left = (aw - cw) // 2
                    alpha_chan = alpha_chan.crop((left, 0, left + cw, ah))
                else:
                    ch = max(1, int(round(aw / dst_ratio)))
                    top = (ah - ch) // 2
                    alpha_chan = alpha_chan.crop((0, top, aw, top + ch))
        resized_alpha = alpha_chan.resize(final_img.size, Image.Resampling.LANCZOS)
        final_img = final_img.convert("RGBA")
        final_img.putalpha(resized_alpha)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    final_img.save(args.output, format="PNG")

    emit({
        "ok": True,
        "width": final_img.width,
        "height": final_img.height,
        "origWidth": orig_w,
        "origHeight": orig_h,
        "device": device_used,
        "model": model_used,
        "output": args.output,
    })


def main():
    parser = argparse.ArgumentParser(description="Gemma Studio offline image tools worker")
    sub = parser.add_subparsers(dest="command", required=True)

    p_bg = sub.add_parser("bg-remove")
    p_bg.add_argument("--input", required=True)
    p_bg.add_argument("--output", required=True)
    p_bg.add_argument("--alpha-out", default="")
    p_bg.add_argument("--model", required=True)
    p_bg.add_argument("--tidy", type=int, default=1)

    p_up = sub.add_parser("upscale")
    p_up.add_argument("--input", required=True)
    p_up.add_argument("--output", required=True)
    p_up.add_argument("--model", default="")
    p_up.add_argument("--scale", type=float, default=2.0)
    p_up.add_argument("--width", type=int, default=0)
    p_up.add_argument("--height", type=int, default=0)
    p_up.add_argument("--fit", choices=("preserve", "crop"), default="preserve")
    p_up.add_argument("--tile", type=int, default=512)

    args = parser.parse_args()
    try:
        if args.command == "bg-remove":
            run_bg_remove(args)
        elif args.command == "upscale":
            run_upscale(args)
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
        sys.exit(1)


if __name__ == "__main__":
    main()
