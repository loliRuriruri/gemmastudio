import csv
import hashlib
import io
import json
import os
import struct
import zipfile
from collections import Counter
from pathlib import Path, PurePosixPath


ROOT = Path(__file__).resolve().parent
WORKSPACE = ROOT.parent.parent
PACKET_PREFIX = 'gs108-evidence-2026-12-02'
ZIP = Path(os.environ.get('GS108_EVIDENCE_ZIP') or WORKSPACE / 'upload' / f'{PACKET_PREFIX}.zip').resolve()
OUTPUT = Path(os.environ.get('GS108_AUDIT_OUTPUT') or ROOT).resolve()
DEFAULT_PACKET = WORKSPACE / 'audit' / 'gs108_20261202' / PACKET_PREFIX
PORTABLE = bool(os.environ.get('GS108_EVIDENCE_ZIP') or os.environ.get('GS108_AUDIT_OUTPUT') or not DEFAULT_PACKET.is_dir())
PACKET = Path(os.environ.get('GS108_EVIDENCE_ROOT') or (OUTPUT / 'evidence' if PORTABLE else DEFAULT_PACKET)).resolve()
CREATE_PACKET = PORTABLE and not os.environ.get('GS108_EVIDENCE_ROOT') and not PACKET.exists()
CANDIDATE = 'candidate/app.asar.gs108-prompt-v2-candidate'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def describe(data):
    return {'sha256': sha(data), 'bytes': len(data)}


def read_json(data):
    def unique_items(items):
        output = {}
        for key, value in items:
            if key in output:
                raise ValueError(f'duplicate JSON key in packet: {key}')
            output[key] = value
        return output

    return json.loads(data.decode('utf-8-sig'), object_pairs_hook=unique_items)


def iter_leaves(tree, base=''):
    for name, item in tree['files'].items():
        assert name not in {'.', '..', ''} and '/' not in name and '\\' not in name
        path = f'{base}/{name}' if base else name
        if 'files' in item:
            yield from iter_leaves(item, path)
        else:
            yield path, item


with zipfile.ZipFile(ZIP) as archive:
    assert archive.testzip() is None
    assets = {}
    for entry in archive.infolist():
        normalized = entry.filename.replace('\\', '/')
        if normalized.endswith('/'):
            assert entry.file_size == 0
            continue
        assert normalized.startswith(PACKET_PREFIX + '/')
        key = normalized.removeprefix(PACKET_PREFIX + '/')
        assert key not in assets and not PurePosixPath(key).is_absolute()
        assert not ({'', '.', '..'} & set(key.split('/')))
        assets[key] = archive.read(entry)
        if not CREATE_PACKET:
            assert assets[key] == (PACKET / key).read_bytes()

candidate = assets[CANDIDATE]
outer_payload, header_size, inner_payload, json_length = struct.unpack_from('<IIII', candidate)
data_start = 8 + header_size
assert outer_payload == 4
assert header_size == inner_payload + 4
assert inner_payload == ((json_length + 7) & ~3)
assert not any(candidate[16 + json_length:data_start])
header = read_json(candidate[16:16 + json_length])
report = read_json(assets['pack/pack-result.json'])
manifest = read_json(assets['data/manifest.json'])
snapshot = read_json(assets['data/noob-wiki-pilot.json'])
queue = read_json(assets['pack/queue-inspector-records.json'])

entries = {}
packed = {}
ranges = []
unpacked_integrity = Counter()
for path, item in iter_leaves(header):
    assert path not in entries
    entries[path] = item
    if item.get('unpacked'):
        assert 'offset' not in item
        unpacked_integrity['header_hash_present' if item.get('integrity') else 'header_hash_absent'] += 1
        continue
    offset = int(item['offset'])
    size = item['size']
    start = data_start + offset
    end = start + size
    assert start >= data_start and end <= len(candidate) and size >= 0
    ranges.append((start, end, path))
    body = candidate[start:end]
    integrity = item['integrity']
    assert integrity['algorithm'] == 'SHA256' and integrity['hash'] == sha(body)
    assert integrity['blockSize'] > 0
    block_size = integrity['blockSize']
    blocks = [sha(body[index:index + block_size]) for index in range(0, size, block_size)]
    if not blocks and integrity['blocks']:
        blocks = [sha(b'')]
    assert blocks == integrity['blocks']
    packed[path] = body

cursor = data_start
for start, end, path in sorted(ranges):
    assert start == cursor, f'payload gap or overlap before {path}'
    cursor = end
assert cursor == len(candidate)
assert len(entries) == report['diff']['after']
assert sum(unpacked_integrity.values()) == report['diff']['unpacked']
assert describe(candidate) == {key: report['candidate'][key] for key in ('sha256', 'bytes')}
assert describe(candidate) == {'sha256': queue['candidateSha256'], 'bytes': queue['candidateBytes']}

source_results = []
extraction_records = {item['path']: item for item in report['extractedOk']}
for path, packed_record in report['sourceHashes'].items():
    shipped_path = 'source/' + PurePosixPath(path).name
    body = assets[shipped_path]
    actual = describe(body)
    recorded = extraction_records[path]
    assert body == packed[path]
    assert actual == packed_record
    assert actual['sha256'] == recorded['sourceSha256'] == recorded['extractedSha256']
    assert actual['bytes'] == recorded['bytes'] and recorded['match']
    source_results.append({'path': path, **actual, 'source': shipped_path, 'headerIntegrity': entries[path]['integrity']['hash']})
assert set(report['sourceHashes']) == set(extraction_records)
assert len(source_results) == len([name for name in assets if name.startswith('source/')])

explained = []
for record in report['explained']:
    path = record['path']
    actual = describe(packed[path])
    assert actual == {key: record[key] for key in ('sha256', 'bytes')}
    explained.append({'path': path, **actual})
changed = []
for record in report['diff']['changed']:
    path = record['path']
    actual = describe(packed[path])
    assert actual == {'sha256': record['afterSha256'], 'bytes': record['afterBytes']}
    changed.append({'path': path, **actual})
assert all(path in entries for path in report['diff']['added'])

pilot = {}
for kind in ('character', 'artist'):
    upstream = f'danbooru_{kind}.csv'
    filename = f'danbooru_{kind}.pilot.csv'
    body = assets[f'data/{filename}']
    rows = list(csv.DictReader(io.StringIO(body.decode('utf-8-sig'))))
    keys = [row[kind] for row in rows]
    missing = [key for key in manifest['pilotKeys'][kind] if key not in keys]
    actual = describe(body)
    assert {'file': filename, **actual} == report['pilot'][kind]
    assert len(rows) == manifest['rowCounts'][upstream]
    assert missing == manifest['missingPilotKeys'].get(kind, [])
    pilot[kind] = {'file': filename, **actual, 'rowCount': len(rows), 'keys': keys, 'missingPilotKeys': missing}

character_csv = assets[f"data/{pilot['character']['file']}"]
artist_csv = assets[f"data/{pilot['artist']['file']}"]
forward = sha(character_csv + artist_csv)
reverse = sha(artist_csv + character_csv)
assert forward == manifest['localSha256'] == report['pilot']['localSha256Field'] == report['pilot']['concatCharacterThenArtist']
assert reverse == report['pilot']['concatArtistThenCharacter']
assert all(manifest[key] == snapshot['manifest'][key] for key in snapshot['manifest'])
assert set(manifest) - set(snapshot['manifest']) == {'missingPilotKeys'}
assert manifest['missingPilotKeys'] == report['pilot']['missingPilotKeys']
assert manifest['sourceRevision'] == report['pilot']['sourceRevision']
assert manifest['coverage'] == report['pilot']['coverage']
assert ('missingPilotKeys' in snapshot['manifest']) == report['pilot']['snapshotHasMissingPilotKeys']
assert len(snapshot['parts']) == 2
for part in snapshot['parts']:
    assert part['rows'] == manifest['rowCounts'][part['file']]
    assert part['upstreamSha256'] == manifest['upstreamSha256'][part['file']]
    assert part['contentLength'] == manifest['upstreamContentLength'][part['file']]

output = {
    'zip': {
        **describe(ZIP.read_bytes()),
        'fileEntries': len(assets),
        'crcCheckPassed': True,
        'normalizedExtractionMatched': True,
        'preexistingExtractionCompared': not CREATE_PACKET,
    },
    'candidate': {
        **describe(candidate),
        'headerSize': header_size,
        'headerJsonLength': json_length,
        'dataStart': data_start,
        'fileEntries': len(entries),
        'packedVerified': len(packed),
        'packedBlocksVerified': sum(len(entries[path]['integrity']['blocks']) for path in packed),
        'unpackedHeaders': sum(unpacked_integrity.values()),
        'unpackedIntegrity': unpacked_integrity,
        'unpackedBodiesProvided': 0,
        'dataContiguous': True,
    },
    'candidateSourceMatched': source_results,
    'candidateOnlyChecksOnBaselineDiff': {
        'reportedAddedPresent': report['diff']['added'],
        'reportedChangedAfter': changed,
        'reportedExplainedAfter': explained,
        'baselineBytesProvided': False,
    },
    'pilot': {
        **pilot,
        'sourceRevision': manifest['sourceRevision'],
        'coverage': manifest['coverage'],
        'concatenatedCharacterThenArtist': forward,
        'concatenatedArtistThenCharacter': reverse,
        'manifestLocalSha256Matched': True,
        'snapshotOnlyManifestDifference': 'missingPilotKeys',
        'upstreamBodiesProvided': False,
    },
}

OUTPUT.mkdir(parents=True, exist_ok=True)
if CREATE_PACKET:
    PACKET.mkdir()
    for path, body in assets.items():
        target = PACKET / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        assert target.read_bytes() == body

json_output = json.dumps(output, indent=2, ensure_ascii=False) + '\n'
(OUTPUT / 'recomputed.json').write_text(json_output)

runtime = OUTPUT / 'runtime'
for path, body in packed.items():
    if path.startswith('src/'):
        target = runtime / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
for path, body in assets.items():
    if path.startswith('tests/prompt/'):
        target = runtime / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)

print(json.dumps({key: output[key] for key in ('zip', 'candidate', 'pilot')}, indent=2))
