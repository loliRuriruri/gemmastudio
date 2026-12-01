import argparse
import json
import os

import av
from PIL import Image, ImageDraw, ImageFont, ImageOps


def cover(image, width, height):
    scale = max(width / image.width, height / image.height)
    resized = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
    left = max(0, (resized.width - width) // 2)
    top = max(0, (resized.height - height) // 2)
    return resized.crop((left, top, left + width, top + height))


def read_frames(path, width, height, fps, frame_count):
    container = av.open(path)
    stream = container.streams.video[0]
    source_fps = float(stream.average_rate or stream.base_rate or 24)
    step = max(1, round(source_fps / fps))
    frames = []
    for index, frame in enumerate(container.decode(stream)):
        if index % step == 0:
            frames.append(cover(frame.to_image().convert("RGB"), width, height))
            if len(frames) >= frame_count:
                break
    container.close()
    if not frames:
        raise RuntimeError(f"영상 프레임을 읽지 못했습니다: {path}")
    while len(frames) < frame_count:
        frames.append(frames[len(frames) % len(frames)].copy())
    return frames


def font(size):
    candidates = [r"C:\Windows\Fonts\malgun.ttf", r"C:\Windows\Fonts\malgunbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def wrapped_lines(draw, text, active_font, max_width, max_lines=6):
    lines, current = [], ""
    for character in str(text or ""):
        candidate = current + character
        if character == "\n" or draw.textbbox((0, 0), candidate, font=active_font)[2] > max_width:
            if current:
                lines.append(current.strip())
            current = "" if character == "\n" else character
            if len(lines) >= max_lines:
                break
        else:
            current = candidate
    if current and len(lines) < max_lines:
        lines.append(current.strip())
    return lines


def draw_bubbles(page, bubbles, width, height):
    draw = ImageDraw.Draw(page)
    for bubble in bubbles:
        x = round(float(bubble.get("x", 0)) / 100 * width)
        y = round(float(bubble.get("y", 0)) / 100 * height)
        w = max(20, round(float(bubble.get("w", 10)) / 100 * width))
        h = max(20, round(float(bubble.get("h", 8)) / 100 * height))
        box = (x, y, x + w, y + h)
        if bubble.get("style") == "narration":
            draw.rounded_rectangle(box, radius=8, fill="white", outline="#151815", width=4)
        else:
            draw.ellipse(box, fill="white", outline="#151815", width=4)
        active_font = font(max(16, min(30, round(h * 0.22))))
        lines = wrapped_lines(draw, bubble.get("text", ""), active_font, max(20, w - 34))
        line_height = active_font.size + 5
        top = y + h / 2 - len(lines) * line_height / 2
        for index, line in enumerate(lines):
            draw.text((x + w / 2, top + index * line_height), line, font=active_font, fill="#101210", anchor="ma")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    args = parser.parse_args()
    with open(args.spec, "r", encoding="utf-8") as handle:
        spec = json.load(handle)
    width = int(spec.get("width", 1400))
    height = int(spec.get("height", 2100))
    fps = max(4, min(12, int(spec.get("fps", 8))))
    duration = max(1, min(8, float(spec.get("duration", 3))))
    frame_count = max(1, round(fps * duration))
    color_mode = spec.get("colorMode", "original")
    panels = []
    for panel in spec.get("panels", []):
        x = round(float(panel["x"]) / 100 * width)
        y = round(float(panel["y"]) / 100 * height)
        w = max(4, round(float(panel["w"]) / 100 * width))
        h = max(4, round(float(panel["h"]) / 100 * height))
        panels.append((x, y, w, h, read_frames(panel["videoPath"], w, h, fps, frame_count)))
    webp_frames = []
    mp4 = av.open(spec["mp4Path"], "w")
    stream = mp4.add_stream("libx264", rate=fps)
    stream.width = width
    stream.height = height
    stream.pix_fmt = "yuv420p"
    stream.options = {"crf": "20", "preset": "medium"}
    for frame_index in range(frame_count):
        page = Image.new("RGB", (width, height), "white")
        draw = ImageDraw.Draw(page)
        for x, y, w, h, frames in panels:
            image = frames[frame_index % len(frames)]
            if color_mode == "grayscale":
                image = ImageOps.grayscale(image).convert("RGB")
            elif color_mode == "color":
                image = ImageOps.autocontrast(image.convert("RGB"))
            page.paste(image, (x, y))
            draw.rectangle((x, y, x + w, y + h), outline="#101210", width=8)
        draw_bubbles(page, spec.get("bubbles", []), width, height)
        video_frame = av.VideoFrame.from_image(page)
        for packet in stream.encode(video_frame):
            mp4.mux(packet)
        preview_width = min(960, width)
        preview_height = round(height * preview_width / width)
        webp_frames.append(page.resize((preview_width, preview_height), Image.Resampling.LANCZOS))
    for packet in stream.encode():
        mp4.mux(packet)
    mp4.close()
    frame_duration = max(20, round(1000 / fps))
    webp_frames[0].save(spec["webpPath"], format="WEBP", save_all=True, append_images=webp_frames[1:], duration=frame_duration, loop=0, quality=84, method=4)


if __name__ == "__main__":
    main()
