"""Copy the source soundtrack into a generated MP4 without AI or re-encoding."""
import heapq
import json
import os
from pathlib import Path
import sys

import av


def preserve_audio(video_path, source_path):
    video_path, source_path = Path(video_path), Path(source_path)
    if video_path.resolve() == source_path.resolve():
        raise ValueError('Generated video and source must be different files.')
    temporary = video_path.with_name(video_path.stem + '.audio-copy.tmp.mp4')
    try:
        with av.open(str(video_path)) as video, av.open(str(source_path)) as source:
            if not source.streams.audio:
                return {'audioCopied': False, 'reason': 'no_audio_track'}
            vstream = video.streams.video[0]
            astream = source.streams.audio[0]
            duration = (float(vstream.duration * vstream.time_base)
                        if vstream.duration is not None else video.duration / av.time_base)
            video_start = (vstream.start_time or 0) * vstream.time_base
            source_video = source.streams.video[0]
            source_start = (source_video.start_time or 0) * source_video.time_base
            with av.open(str(temporary), 'w', format='mp4') as output:
                output.metadata.update(video.metadata)
                out_video = output.add_stream_from_template(vstream)
                out_audio = output.add_stream_from_template(astream)

                def packets(container, stream, target, start, trim=False):
                    offset = round(start / stream.time_base)
                    for packet in container.demux(stream):
                        if packet.dts is None:
                            continue
                        if trim and packet.pts is not None and float(packet.pts * packet.time_base - start) >= duration:
                            break
                        packet.dts -= offset
                        if packet.pts is not None:
                            packet.pts -= offset
                        timestamp = packet.dts * packet.time_base
                        packet.stream = target
                        yield timestamp, packet

                for _, packet in heapq.merge(
                    packets(video, vstream, out_video, video_start),
                    packets(source, astream, out_audio, source_start, trim=True),
                    key=lambda pair: pair[0],
                ):
                    output.mux(packet)
        os.replace(temporary, video_path)
        return {'audioCopied': True}
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    try:
        print(json.dumps(preserve_audio(sys.argv[1], sys.argv[2])))
    except Exception as error:
        print(f'원본 소리 복사 실패: {error}', file=sys.stderr)
        sys.exit(1)
