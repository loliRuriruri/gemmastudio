"""Single-image WD SwinV2 v2 inference. CPU-only, offline, JSON-lines output.

Preprocessing follows the model author's WD Tagger demo (white square, BGR 0..255).
Model: SmilingWolf/wd-v1-4-swinv2-tagger-v2, Apache-2.0.
"""
import argparse
import csv
import json
import os
import sys
import time


def emit(value):
    print(json.dumps(value, ensure_ascii=False), flush=True)


def prepare_image(image, size):
    import numpy as np
    from PIL import Image, ImageOps
    image = ImageOps.exif_transpose(image)
    # Bound square-padding memory for very wide or tall uploads.
    image.thumbnail((4096, 4096), Image.Resampling.LANCZOS)
    image = image.convert('RGBA')
    white = Image.new('RGBA', image.size, (255, 255, 255, 255))
    white.alpha_composite(image)
    image = white.convert('RGB')
    side = max(image.size)
    canvas = Image.new('RGB', (side, side), 'white')
    canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
    canvas = canvas.resize((size, size), Image.Resampling.BICUBIC)
    return np.ascontiguousarray(np.asarray(canvas, dtype=np.float32)[None, :, :, ::-1])


def select_tags(labels, scores):
    general, characters = [], []
    # Preserve emoticons containing underscores; regular Danbooru tags use spaces.
    kaomoji = {'0_0', '(o)_(o)', '+_+', '+_-', '._.', '<o>_<o>', '<|>_<|>', '=_=', '>_<', '3_3', '6_9', '>_o', '@_@', '^_^', 'o_o', 'u_u', 'x_x', '|_|', '||_||'}
    for row, score in zip(labels, scores):
        category, confidence = int(row['category']), float(score)
        if category not in (0, 4) or confidence < (0.35 if category == 0 else 0.85):
            continue
        name = row['name']
        name = name if name in kaomoji else name.replace('_', ' ')
        (general if category == 0 else characters).append({'name': name, 'confidence': round(confidence, 4)})
    return sorted(general, key=lambda x: -x['confidence'])[:60], sorted(characters, key=lambda x: -x['confidence'])[:10]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model-dir', required=True)
    parser.add_argument('--image', required=True)
    parser.add_argument('--deps', required=True)
    args = parser.parse_args()
    started = time.perf_counter()
    emit({'type': 'progress', 'stage': 'loading'})
    sys.path.insert(0, args.deps)
    import onnxruntime as ort
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 40_000_000
    options = ort.SessionOptions()
    options.intra_op_num_threads = min(4, os.cpu_count() or 1)
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    session = ort.InferenceSession(os.path.join(args.model_dir, 'model.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
    with open(os.path.join(args.model_dir, 'selected_tags.csv'), encoding='utf-8') as file:
        labels = list(csv.DictReader(file))
    model_input = session.get_inputs()[0]
    size = model_input.shape[1]
    if not isinstance(size, int) or model_input.shape[-1] != 3:
        raise ValueError('지원하지 않는 WD 모델 입력 형식입니다.')
    emit({'type': 'progress', 'stage': 'analyzing'})
    with Image.open(args.image) as image:
        if image.width * image.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError('이미지 픽셀 수가 너무 큽니다. 크기를 줄여 주세요.')
        batch = prepare_image(image, size)
    scores = session.run(None, {model_input.name: batch})[0][0]
    if len(scores) != len(labels):
        raise ValueError('WD 모델과 태그 목록 버전이 일치하지 않습니다.')
    general, characters = select_tags(labels, scores)
    emit({'type': 'result', 'tags': general, 'characters': characters, 'durationMs': round((time.perf_counter() - started) * 1000), 'provider': 'CPUExecutionProvider'})


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        emit({'type': 'error', 'message': str(error)})
        sys.exit(1)
