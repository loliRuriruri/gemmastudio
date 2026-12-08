"""CPU pixel measurements & CLI helper for GemmaStudio Style DNA Ticket 1."""

import fractions
import hashlib
import io
import json
import pathlib
import sys
from typing import Any, Dict

from PIL import Image, ImageOps

MAX_IMAGE_BYTES = 12 * 1024 * 1024
MAX_DIM = 24000
MAX_PIXELS = 24_000_000
FORMAT_TO_MIME = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}


def compute_measurements_and_mime(raw_bytes: bytes) -> Dict[str, Any]:
    if not raw_bytes:
        raise ValueError("INVALID_IMAGE:Empty image")
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("IMAGE_TOO_LARGE:Image exceeds 12 MiB limit")

    img_sha = hashlib.sha256(raw_bytes).hexdigest()
    with Image.open(io.BytesIO(raw_bytes)) as im:
        if im.format not in FORMAT_TO_MIME:
            raise ValueError(f"UNSUPPORTED_IMAGE:Unsupported format {im.format}")
        mime = FORMAT_TO_MIME[im.format]
        if getattr(im, "is_animated", False):
            raise ValueError("INVALID_IMAGE:Animated images not supported")
        im = ImageOps.exif_transpose(im)
        w, h = im.size
        if w < 1 or h < 1 or w > MAX_DIM or h > MAX_DIM or (w * h) > MAX_PIXELS:
            raise ValueError(f"INVALID_IMAGE:Dimensions {w}x{h} exceed 24 MP")

        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            rgba = im.convert("RGBA")
            if rgba.getchannel("A").getextrema()[1] == 0:
                raise ValueError("INVALID_IMAGE:All pixels transparent")
            bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            comp = Image.alpha_composite(bg, rgba).convert("RGB")
        else:
            comp = im.convert("RGB")

        max_side = max(w, h)
        if max_side > 512:
            scale = 512.0 / float(max_side)
            nw = max(1, int(round(w * scale)))
            nh = max(1, int(round(h * scale)))
            sample = comp.resize((nw, nh), Image.Resampling.BILINEAR)
        else:
            sample = comp

        quant = sample.quantize(colors=6, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        pal = quant.getpalette() or []
        counts = quant.getcolors() or []
        if not counts:
            raise ValueError("INVALID_IMAGE:Empty palette")

        merged: Dict[str, int] = {}
        for cnt, idx in counts:
            r, g, b = pal[idx * 3 : idx * 3 + 3]
            hx = f"#{r:02X}{g:02X}{b:02X}"
            merged[hx] = merged.get(hx, 0) + cnt

        items = sorted(merged.items(), key=lambda kv: (-kv[1], kv[0]))[:6]
        denom = sum(c for _, c in items)
        exact_bp = [(hx, (cnt * 10000) / denom) for hx, cnt in items]
        floored = [(hx, max(1, int(val))) for hx, val in exact_bp]
        diff = 10000 - sum(v for _, v in floored)
        if diff > 0:
            order = sorted(range(len(exact_bp)), key=lambda i: (-(exact_bp[i][1] - int(exact_bp[i][1])), exact_bp[i][0]))
            for idx in order[:diff]:
                hx, v = floored[idx]
                floored[idx] = (hx, v + 1)
        elif diff < 0:
            order = sorted(range(len(exact_bp)), key=lambda i: ((exact_bp[i][1] - int(exact_bp[i][1])), exact_bp[i][0]))
            for idx in order:
                if diff == 0:
                    break
                hx, v = floored[idx]
                if v > 1:
                    take = min(v - 1, -diff)
                    floored[idx] = (hx, v - take)
                    diff += take

        g = fractions.Fraction(w, h)
        return {
            "mime": mime,
            "measurements": {
                "image_sha256": img_sha,
                "width": w,
                "height": h,
                "aspect_ratio": f"{g.numerator}:{g.denominator}",
                "colors": [{"hex": hx, "share_bp": bp} for hx, bp in floored],
            },
        }


if __name__ == "__main__":
    raw = pathlib.Path(sys.argv[1]).read_bytes()
    print(json.dumps(compute_measurements_and_mime(raw)))
