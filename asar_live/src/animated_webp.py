import argparse
import os

import av
from PIL import Image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("destination")
    args = parser.parse_args()

    container = av.open(args.source)
    stream = container.streams.video[0]
    source_fps = float(stream.average_rate or stream.base_rate or 24.0)
    duration = 0.0
    if stream.duration is not None and stream.time_base is not None:
        duration = float(stream.duration * stream.time_base)
    elif container.duration is not None:
        duration = float(container.duration) / 1_000_000.0

    target_fps = min(12.0, max(2.0, 360.0 / max(1.0, duration)))
    frame_step = max(1, int(round(source_fps / target_fps)))
    frame_duration_ms = max(20, int(round(1000.0 / (source_fps / frame_step))))
    frames = []
    for index, frame in enumerate(container.decode(stream)):
        if index % frame_step:
            continue
        image = frame.to_image().convert("RGB")
        if image.width > 960:
            height = max(1, int(round(image.height * 960.0 / image.width)))
            image = image.resize((960, height), Image.Resampling.LANCZOS)
        frames.append(image)
    container.close()
    if not frames:
        raise RuntimeError("영상에서 WebP 프레임을 읽지 못했습니다.")
    os.makedirs(os.path.dirname(os.path.abspath(args.destination)), exist_ok=True)
    frames[0].save(args.destination, format="WEBP", save_all=True, append_images=frames[1:], duration=frame_duration_ms, loop=0, quality=82, method=4)


if __name__ == "__main__":
    main()
