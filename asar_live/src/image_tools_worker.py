"""Offline image tools worker for Gemma Studio (background removal & upscaling).

Runs under Creator ComfyUI's Python environment (PIL, numpy, onnxruntime, torch, spandrel).
Background removal matches TagCanvas Studio's skytnt/anime-seg (ISNet-Anime) and BiRefNet-Lite
preprocessing, letterboxing, un-letterboxing, alpha tidying, and non-destructive RGBA compositing.
"""
import argparse
import json
import os
import sys


TIDY_LOW = 0.15
TIDY_HIGH = 0.85
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def _bg_profile(model_kind, model_path):
    kind = (model_kind or "").strip().lower()
    if not kind:
        base = os.path.basename(model_path or "").lower()
        kind = "birefnet-lite" if "birefnet" in base else "isnet-anime"
    if kind == "birefnet-lite":
        return {"id": "birefnet-lite", "fit": "stretch", "normalize": "imagenet", "sigmoid": True, "output": "output_image"}
    return {"id": "isnet-anime", "fit": "letterbox", "normalize": "unit", "sigmoid": False, "output": "mask"}


def _input_size(session):
    try:
        shape = list(session.get_inputs()[0].shape)
        if len(shape) >= 4:
            h, w = shape[2], shape[3]
            if isinstance(w, int) and w > 0 and isinstance(h, int) and h > 0:
                return (w, h)
            side = w if isinstance(w, int) and w > 0 else (h if isinstance(h, int) and h > 0 else 1024)
            return (side, side)
    except Exception:
        pass
    return (1024, 1024)


def _place(rgb_img, fit, size):
    from PIL import Image

    in_w, in_h = size
    orig_w, orig_h = rgb_img.size
    if fit == "stretch":
        placed = rgb_img.resize((in_w, in_h), Image.Resampling.BILINEAR)
        return placed, (0, 0, in_w, in_h)

    # Letterbox into black (0, 0, 0) canvas while preserving aspect ratio (ISNet-Anime convention)
    if orig_h > orig_w:
        inner_h = in_h
        inner_w = max(1, int(orig_w * in_h / orig_h))
    else:
        inner_w = in_w
        inner_h = max(1, int(orig_h * in_w / orig_w))

    canvas = Image.new("RGB", (in_w, in_h), (0, 0, 0))
    left = (in_w - inner_w) // 2
    top = (in_h - inner_h) // 2
    resized = rgb_img.resize((inner_w, inner_h), Image.Resampling.BILINEAR)
    canvas.paste(resized, (left, top))
    return canvas, (left, top, inner_w, inner_h)


def _tidy_alpha(alpha_img, low=TIDY_LOW, high=TIDY_HIGH):
    import numpy as np
    from PIL import Image

    arr = np.asarray(alpha_img, dtype=np.float32) / 255.0
    values = np.clip((arr - low) / (high - low), 0.0, 1.0)
    out_u8 = np.clip(values * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)
    return Image.fromarray(out_u8, mode="L")


def run_bg_remove(args):
    import numpy as np
    import onnxruntime as ort
    from PIL import Image, ImageChops, ImageOps

    if not os.path.isfile(args.input):
        raise FileNotFoundError(f"Input file not found: {args.input}")
    if not args.model or not os.path.isfile(args.model):
        raise FileNotFoundError(f"Background removal ONNX model not found: {args.model}")

    raw_img = ImageOps.exif_transpose(Image.open(args.input))
    orig_w, orig_h = raw_img.size
    rgba_orig = raw_img.convert("RGBA")
    if raw_img.mode in ("RGBA", "LA") or ("transparency" in raw_img.info):
        # Composite onto white for clean foreground separation while keeping original alpha via darker()
        white_bg = Image.new("RGBA", rgba_orig.size, (255, 255, 255, 255))
        rgb_img = Image.alpha_composite(white_bg, rgba_orig).convert("RGB")
    else:
        rgb_img = raw_img.convert("RGB")

    profile = _bg_profile(args.model_kind, args.model)

    avail = ort.get_available_providers()
    providers = [p for p in ("CUDAExecutionProvider", "CPUExecutionProvider") if p in avail]
    if not providers:
        providers = ["CPUExecutionProvider"]

    try:
        session = ort.InferenceSession(args.model, providers=providers)
        used_provider = session.get_providers()[0] if session.get_providers() else providers[0]
    except Exception:
        session = ort.InferenceSession(args.model, providers=["CPUExecutionProvider"])
        used_provider = "CPUExecutionProvider"

    in_size = _input_size(session)
    placed, (left, top, inner_w, inner_h) = _place(rgb_img, profile["fit"], in_size)

    data = np.asarray(placed, dtype=np.float32) / 255.0
    if profile["normalize"] == "imagenet":
        mean = np.array(IMAGENET_MEAN, dtype=np.float32)
        std = np.array(IMAGENET_STD, dtype=np.float32)
        data = (data - mean) / std
    tensor = np.ascontiguousarray(np.transpose(data, (2, 0, 1))[np.newaxis, ...], dtype=np.float32)

    in_name = session.get_inputs()[0].name
    outputs = session.get_outputs()
    out_name = next((o.name for o in outputs if o.name == profile.get("output")), outputs[0].name)
    output = np.asarray(session.run([out_name], {in_name: tensor})[0], dtype=np.float32)

    if output.ndim < 2 or not np.isfinite(output).all():
        raise ValueError(f"Unexpected model output shape or NaN/Inf values: {output.shape}")

    mask = output.reshape(output.shape[-2], output.shape[-1])
    if profile["sigmoid"]:
        mask = 1.0 / (1.0 + np.exp(-np.clip(mask, -30.0, 30.0)))

    # Un-letterbox back to the inner content box without min-max stretching
    mask = np.ascontiguousarray(np.clip(mask[top : top + inner_h, left : left + inner_w], 0.0, 1.0))

    large = np.asarray(
        Image.fromarray(mask, mode="F").resize((orig_w, orig_h), Image.Resampling.BILINEAR),
        dtype=np.float32,
    )
    raw_alpha_u8 = np.clip(large * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)
    raw_alpha_img = Image.fromarray(raw_alpha_u8, mode="L")

    final_alpha_img = _tidy_alpha(raw_alpha_img) if args.tidy else raw_alpha_img

    # Keep original RGB pixels untouched and respect any existing transparency
    merged_alpha = ImageChops.darker(rgba_orig.getchannel("A"), final_alpha_img)
    out_rgba = rgba_orig.copy()
    out_rgba.putalpha(merged_alpha)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    out_rgba.save(args.output, format="PNG")

    if args.alpha_out:
        os.makedirs(os.path.dirname(os.path.abspath(args.alpha_out)), exist_ok=True)
        merged_alpha.save(args.alpha_out, format="PNG")

    if args.raw_alpha_out:
        os.makedirs(os.path.dirname(os.path.abspath(args.raw_alpha_out)), exist_ok=True)
        ImageChops.darker(rgba_orig.getchannel("A"), raw_alpha_img).save(args.raw_alpha_out, format="PNG")

    emit({
        "ok": True,
        "width": orig_w,
        "height": orig_h,
        "provider": used_provider,
        "model": os.path.basename(args.model),
        "modelKind": profile["id"],
        "output": args.output,
        "alphaOutput": args.alpha_out or "",
        "rawAlphaOutput": args.raw_alpha_out or "",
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


def run_inpaint_prepare(args):
    import cv2
    import numpy as np
    from PIL import Image, ImageFilter, ImageOps

    if not os.path.isfile(args.input):
        raise FileNotFoundError(f"Input file not found: {args.input}")
    if not os.path.isfile(args.mask):
        raise FileNotFoundError(f"Mask file not found: {args.mask}")

    base_img = ImageOps.exif_transpose(Image.open(args.input)).convert("RGB")
    w, h = base_img.size

    raw_mask = Image.open(args.mask).convert("L")
    if raw_mask.size != (w, h):
        raw_mask = raw_mask.resize((w, h), Image.Resampling.NEAREST)
    hard_mask = raw_mask.point(lambda v: 255 if v > 127 else 0, mode="L")

    if int(args.invert or 0):
        hard_mask = ImageOps.invert(hard_mask)

    mode = (args.mode or "original").strip().lower()
    prepared_img = base_img
    if mode in ("erase", "fill"):
        # Dilate slightly like TagCanvas removal_mask so object boundary pixels are covered cleanly
        fill_mask = hard_mask
        if mode == "erase":
            k = max(3, int(round(max(w, h) / 100.0)) * 2 + 1)
            fill_mask = hard_mask.filter(ImageFilter.MaxFilter(size=k))
        bgr = cv2.cvtColor(np.asarray(base_img, dtype=np.uint8), cv2.COLOR_RGB2BGR)
        m_u8 = np.asarray(fill_mask, dtype=np.uint8)
        radius = 7 if mode == "erase" else 5
        inpainted = cv2.inpaint(bgr, m_u8, radius, cv2.INPAINT_TELEA)
        prepared_img = Image.fromarray(cv2.cvtColor(inpainted, cv2.COLOR_BGR2RGB), mode="RGB")
    elif mode == "latent_nothing":
        arr = np.asarray(base_img, dtype=np.uint8).copy()
        m_bool = np.asarray(hard_mask, dtype=np.uint8) > 127
        arr[m_bool] = (128, 128, 128)
        prepared_img = Image.fromarray(arr, mode="RGB")

    blur = max(0, int(args.blur or 0))
    soft_mask = hard_mask.filter(ImageFilter.GaussianBlur(radius=blur)) if blur > 0 else hard_mask

    only_masked = bool(int(args.only_masked or 0))
    bbox = hard_mask.getbbox()
    meta = {"cropped": False, "x": 0, "y": 0, "w": w, "h": h, "origW": w, "origH": h}

    if only_masked and bbox is not None:
        pad = int(args.padding or 0)
        if pad <= 0:
            pad = max(64, int(round(max(w, h) * 0.2)))
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(w, bbox[2] + pad)
        y1 = min(h, bbox[3] + pad)

        min_box = 256
        cw = max(min(w, min_box), x1 - x0)
        ch = max(min(h, min_box), y1 - y0)
        # Align crop box toward multiple of 16 while staying inside [0..w, 0..h]
        cw = min(w, max(16, (cw + 15) // 16 * 16))
        ch = min(h, max(16, (ch + 15) // 16 * 16))
        cx = max(0, min(w - cw, (x0 + x1 - cw) // 2))
        cy = max(0, min(h - ch, (y0 + y1 - ch) // 2))

        if cw < w or ch < h:
            prepared_img = prepared_img.crop((cx, cy, cx + cw, cy + ch))
            soft_mask = soft_mask.crop((cx, cy, cx + cw, cy + ch))
            meta = {"cropped": True, "x": int(cx), "y": int(cy), "w": int(cw), "h": int(ch), "origW": int(w), "origH": int(h)}

    for p in (args.out_image, args.out_mask, args.out_meta):
        if p:
            os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)

    prepared_img.save(args.out_image, format="PNG")
    soft_mask.convert("RGB").save(args.out_mask, format="PNG")
    if args.out_meta:
        with open(args.out_meta, "w", encoding="utf-8") as f:
            json.dump(meta, f)

    emit({"ok": True, **meta, "mode": mode})


def run_inpaint_composite(args):
    from PIL import Image, ImageFilter, ImageOps

    base = ImageOps.exif_transpose(Image.open(args.base)).convert("RGB")
    patch = Image.open(args.patch).convert("RGB")
    mask = Image.open(args.mask).convert("L")
    with open(args.meta, "r", encoding="utf-8") as f:
        meta = json.load(f)

    x = int(meta.get("x", 0))
    y = int(meta.get("y", 0))
    w = int(meta.get("w", base.width))
    h = int(meta.get("h", base.height))

    if patch.size != (w, h):
        patch = patch.resize((w, h), Image.Resampling.LANCZOS)
    if mask.size != (w, h):
        mask = mask.resize((w, h), Image.Resampling.BILINEAR)

    if int(args.soft or 0):
        r = max(2, int(round(max(1, int(args.blur or 8)) * 0.6)))
        mask = mask.filter(ImageFilter.GaussianBlur(radius=r))

    region_base = base.crop((x, y, x + w, y + h))
    blended = Image.composite(patch, region_base, mask)
    out = base.copy()
    out.paste(blended, (x, y))

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    out.save(args.output, format="PNG")
    emit({"ok": True, "width": out.width, "height": out.height, "output": args.output})


def main():
    parser = argparse.ArgumentParser(description="Gemma Studio offline image tools worker")
    sub = parser.add_subparsers(dest="command", required=True)

    p_bg = sub.add_parser("bg-remove")
    p_bg.add_argument("--input", required=True)
    p_bg.add_argument("--output", required=True)
    p_bg.add_argument("--alpha-out", default="")
    p_bg.add_argument("--raw-alpha-out", default="")
    p_bg.add_argument("--model", required=True)
    p_bg.add_argument("--model-kind", default="")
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

    p_ip = sub.add_parser("inpaint-prepare")
    p_ip.add_argument("--input", required=True)
    p_ip.add_argument("--mask", required=True)
    p_ip.add_argument("--out-image", required=True)
    p_ip.add_argument("--out-mask", required=True)
    p_ip.add_argument("--out-meta", required=True)
    p_ip.add_argument("--mode", choices=("original", "fill", "erase", "latent_nothing"), default="original")
    p_ip.add_argument("--invert", type=int, default=0)
    p_ip.add_argument("--blur", type=int, default=8)
    p_ip.add_argument("--only-masked", type=int, default=1)
    p_ip.add_argument("--padding", type=int, default=0)

    p_ic = sub.add_parser("inpaint-composite")
    p_ic.add_argument("--base", required=True)
    p_ic.add_argument("--patch", required=True)
    p_ic.add_argument("--mask", required=True)
    p_ic.add_argument("--meta", required=True)
    p_ic.add_argument("--output", required=True)
    p_ic.add_argument("--blur", type=int, default=8)
    p_ic.add_argument("--soft", type=int, default=0)

    args = parser.parse_args()
    try:
        if args.command == "bg-remove":
            run_bg_remove(args)
        elif args.command == "upscale":
            run_upscale(args)
        elif args.command == "inpaint-prepare":
            run_inpaint_prepare(args)
        elif args.command == "inpaint-composite":
            run_inpaint_composite(args)
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
        sys.exit(1)


if __name__ == "__main__":
    main()
