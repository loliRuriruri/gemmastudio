import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
OUTPUT = Path(os.environ.get('GS108_AUDIT_OUTPUT') or ROOT).resolve()
DEFAULT_PACKET = ROOT.parent.parent / 'audit' / 'gs108_20261202' / 'gs108-evidence-2026-12-02'
PORTABLE = bool(os.environ.get('GS108_EVIDENCE_ZIP') or os.environ.get('GS108_AUDIT_OUTPUT') or not DEFAULT_PACKET.is_dir())
PACKET = Path(os.environ.get('GS108_EVIDENCE_ROOT') or (OUTPUT / 'evidence' if PORTABLE else DEFAULT_PACKET)).resolve()
RUNTIME = OUTPUT / 'runtime'
if os.name != 'posix':
    raise SystemExit('Run rerun.py in Linux or WSL so Windows fixture paths stay inside the isolated run directory.')
MODE = sys.argv[1]
assert MODE in {'unmodified', 'zip-pilot-path'}
run_dir = OUTPUT / ('run-' + MODE)
shutil.copytree(RUNTIME, run_dir, dirs_exist_ok=True)
temp = run_dir / 'temp'
temp.mkdir(exist_ok=True)

windows_pilot = run_dir / r'I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active'
windows_rs = run_dir / r'I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\custom_nodes\ComfyUI_RS_MultiCharacter_Sampler\nodes.py'
if MODE == 'zip-pilot-path':
    windows_pilot.mkdir(exist_ok=True)
    for filename in ('manifest.json', 'danbooru_character.pilot.csv', 'danbooru_artist.pilot.csv'):
        shutil.copyfile(PACKET / 'data' / filename, windows_pilot / filename)
else:
    assert not windows_pilot.exists()
assert not windows_rs.exists()
for path in (run_dir / 'tests' / 'prompt').rglob('*'):
    if path.is_file():
        assert path.read_bytes() == (PACKET / path.relative_to(run_dir)).read_bytes()

tests = sorted(path.relative_to(run_dir).as_posix() for path in (run_dir / 'tests' / 'prompt').glob('*.test.cjs'))
assert len(tests) == 11
args = ['node', '--test', '--test-reporter=tap', *tests]
env = dict(os.environ, TMPDIR=str(temp))
env.pop('NODE_OPTIONS', None)
tap = OUTPUT / ('node-' + MODE + '.tap')
with tap.open('wb') as out:
    run = subprocess.run(args, cwd=run_dir, env=env, stdout=out, stderr=subprocess.STDOUT)
result = tap.read_text()
summary = {
    'mode': MODE,
    'node': subprocess.check_output(['node', '--version'], text=True).strip(),
    'platform': subprocess.check_output(['uname', '-sm'], text=True).strip(),
    'command': args,
    'cwd': str(run_dir),
    'status': run.returncode,
    'tap': str(tap),
    'counts': dict(re.findall(r'^# (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) (\S+)$', result, flags=re.M)),
    'failedNames': re.findall(r'^not ok \d+ - (.+)$', result, flags=re.M),
    'failureCodes': re.findall(r'^  code: (.+)$', result, flags=re.M),
    'zipPilotFilesCopied': windows_pilot.is_dir(),
    'rsNodeSupplied': windows_rs.is_file(),
}
summary_text = json.dumps(summary, indent=2) + '\n'
(OUTPUT / ('node-' + MODE + '.json')).write_text(summary_text)
print(summary_text)
