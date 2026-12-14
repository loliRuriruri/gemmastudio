'use strict';

const crypto = require('crypto');
const fsNative = require('fs');
const path = require('path');

const SnapRefWorkflows = require('./snapref-workflows');
const SnapRefReference = require('./snapref-reference');

const GITHUB_OWNER = 'ArcAnima';
const GITHUB_REPO = 'SnapRef';
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
const GITHUB_RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const HF_ANIMA_REPO = '0ppxnhximxr/snapref-v3';
const HF_MOSS_REPO = '0ppxnhximxr/SnapRef-Moss-PRE1';
const PINNED_ANIMA_WORKFLOWS_OID = '5d7a2665791af2f39f62e8962623442bfd32576a';

const ANIMA_EXTRA_DOCS = new Set(['LICENSE', 'SNAPREF_V3_LICENSE.md', 'SNAPREF_V3_NOTICE.txt']);
const SKIP_DIRS = new Set(['__pycache__', '.pytest_cache', '.git', 'node_modules']);

// Pinned official upstream commit blob tables (verified against ArcAnima/SnapRef)
const KNOWN_REVISIONS = Object.freeze({
  anima: Object.freeze([
    {
      revision: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      short: 'faabbf73',
      date: '2026-12-12T15:27:44Z',
      label: 'PR #12 + PR #13 (v3 Runtime & UI Opt)',
      blobs: {
        '__init__.py': '080bffd918608d2820f9da833e61f58e944a5021',
        'adapter_info.py': '00a5e7344d6b318b316da3ece31adf43b3af55f5',
        'mix.py': '87cf787064ff3f63cfaceeff6525a8310867239c',
        'mix_attention.py': 'f2a48c8c9c47d8a00a1962763b7e13c5f0ebd783',
        'mix_rules.py': 'fefab431a53ec0574d4e4d0108dd8587982e84d5',
        'simple.py': '53a130401953e6e71c1838feb9cefdfda316b138',
        'web/snapref.js': 'e76e6c5b6135bb7d34e9d6d94eddf33e3a1e3358'
      }
    },
    {
      revision: 'ea55955db555ce4b5583eb238074b849646df9fc',
      short: 'ea55955d',
      date: '2026-12-12T15:19:59Z',
      label: 'PR #12 (v3 Runtime Opt)',
      blobs: {
        '__init__.py': '080bffd918608d2820f9da833e61f58e944a5021',
        'adapter_info.py': '00a5e7344d6b318b316da3ece31adf43b3af55f5',
        'mix.py': '87cf787064ff3f63cfaceeff6525a8310867239c',
        'mix_attention.py': 'f2a48c8c9c47d8a00a1962763b7e13c5f0ebd783',
        'mix_rules.py': 'fefab431a53ec0574d4e4d0108dd8587982e84d5',
        'simple.py': '53a130401953e6e71c1838feb9cefdfda316b138',
        'web/snapref.js': 'f4f68d739c1f11ba70bc683e9c8b976b72829fc5'
      }
    },
    {
      revision: 'a8e5b05e19408e40054068c4eca46d623b4fbeb4',
      short: 'a8e5b05e',
      date: '2026-12-12T11:31:23Z',
      label: 'SnapRef v3 Baseline (Two Characters)',
      blobs: {
        '__init__.py': '7dd951797d65d572130cfd19263a8ca854eb4f14',
        'adapter_info.py': '00a5e7344d6b318b316da3ece31adf43b3af55f5',
        'mix.py': '1b097334df5a4428e2f8af4e6328b68fca9d9ce2',
        'mix_attention.py': 'c5111808e6c3a45e33ee5062413a261252251f4a',
        'mix_rules.py': 'fefab431a53ec0574d4e4d0108dd8587982e84d5',
        'simple.py': '53a130401953e6e71c1838feb9cefdfda316b138',
        'web/snapref.js': 'f4f68d739c1f11ba70bc683e9c8b976b72829fc5'
      }
    }
  ]),
  moss: Object.freeze([
    {
      revision: 'a2980cf5490705b1b1edbdc24f215a8cc88994fd',
      short: 'a2980cf5',
      date: '2026-12-05T04:02:47Z',
      label: 'PR #10 (ComfyUI 0.43+ Version Check)',
      blobs: {
        'LICENSE': 'd645695673349e3947e8e5ae42332d0ac3164cd7',
        'README.ko.md': '099d4e2542f8defbeaf9ec6c625881fd357bed4c',
        'README.md': '57d2de4ca2a2407ee65a5bc469806016e3020992',
        '__init__.py': '1e8f7d486238ed4a88d3bfd72bf3657b161ec24c',
        'core/__init__.py': '6e74a7eaa88af18c4e031268bae54354701b176a',
        'core/adapter.py': 'dd0bb2f720d9fa3eb3ea2a0c2376663bafb61ede',
        'core/attn.py': 'e604efc04219364fe2c9ad5955522781a99ddc07',
        'core/compat.py': '3241ae45735c3893e627773889e0b79d3efa2ea5',
        'core/imaging.py': 'c82c483d173caba273b5363be5a622991fe3a4dd',
        'core/lora.py': '75de077f6b557391d5c274b7c9a46636a0c85d2d',
        'core/matting.py': '96cdfb7601b54a8bcb613d1f02dc494e760efbcf',
        'core/runtime.py': '24879fb3bfd480cbfbca253c39d4013d5904a7b9',
        'nodes.py': '0be1e6b645c4f8ac6b8bb0dc08799409ac9ab56b',
        'pyproject.toml': '67a84aba8cc1e24fb283e286d58f7bf65c7c3535',
        'tests/conftest.py': 'a52b194104cc05ed892606056b1cb08473b21495',
        'tests/fake_moss.py': '167c71be41ddd2a1332e4276e7758c79d53568b2',
        'tests/mutation_check.py': '53f53877bd31a7a26d4d5363325ae7522b1fe5d7',
        'tests/pytest.ini': '50a8c2ea22254bbf44c3af252a67960cf63818c1',
        'tests/test_package.py': '4babfef4ba109dd4c820ca7657d34507c74daae1',
        'tests/test_parity_training_code.py': '7f02dd51c40331c406b6c7ac2888a15c5018aff3',
        'tests/test_runtime.py': '691733144adbee528e9ed4478fb379d2f8849ce6',
        'tests/test_ui.mjs': 'cc0813073b8ffe503ae4ac476d64dd21a99b758f',
        'tools/convert_adapter.py': 'f9c47705290b76f76c4e5ebb7f4d9b081137668f',
        'tools/make_workflows.py': '6d7d88e8eed71848891d7b2dbaec17393a731d8a',
        'web/snapref_moss.js': 'a1bb27d6e0edc7117546436c578892cdf2a4bec5',
        'workflows/snapref_moss.json': '123df031721ea4a521aa16e57e6560f516f29837',
        'workflows/snapref_moss_advanced.json': '168d4d5279cc49c4c12638dc9e6e3283a987e45f'
      }
    },
    {
      revision: '0e54128be708ce7a7450df55e9554f631c7c2c5c',
      short: '0e54128b',
      date: '2026-12-01T23:29:26Z',
      label: 'SnapRef Moss PRE1 Initial Release',
      blobs: {
        'LICENSE': 'd645695673349e3947e8e5ae42332d0ac3164cd7',
        'README.ko.md': 'c41e74065f22ec7fe7348263621c910c56834108',
        'README.md': '8c06e4aaa361b67492873d45150740cf0e24d26b',
        '__init__.py': '1e8f7d486238ed4a88d3bfd72bf3657b161ec24c',
        'core/__init__.py': '6e74a7eaa88af18c4e031268bae54354701b176a',
        'core/adapter.py': 'dd0bb2f720d9fa3eb3ea2a0c2376663bafb61ede',
        'core/attn.py': 'e604efc04219364fe2c9ad5955522781a99ddc07',
        'core/compat.py': '9a54dfd5eaad210f41903a27d90f045ac4ebc322',
        'core/imaging.py': 'c82c483d173caba273b5363be5a622991fe3a4dd',
        'core/lora.py': '75de077f6b557391d5c274b7c9a46636a0c85d2d',
        'core/matting.py': '96cdfb7601b54a8bcb613d1f02dc494e760efbcf',
        'core/runtime.py': '24879fb3bfd480cbfbca253c39d4013d5904a7b9',
        'nodes.py': '0be1e6b645c4f8ac6b8bb0dc08799409ac9ab56b',
        'pyproject.toml': '67a84aba8cc1e24fb283e286d58f7bf65c7c3535',
        'tests/conftest.py': 'a52b194104cc05ed892606056b1cb08473b21495',
        'tests/fake_moss.py': '167c71be41ddd2a1332e4276e7758c79d53568b2',
        'tests/mutation_check.py': '53f53877bd31a7a26d4d5363325ae7522b1fe5d7',
        'tests/pytest.ini': '50a8c2ea22254bbf44c3af252a67960cf63818c1',
        'tests/test_package.py': 'acee044b651c5205190e5a9bdfe13c950ace0944',
        'tests/test_parity_training_code.py': '7f02dd51c40331c406b6c7ac2888a15c5018aff3',
        'tests/test_runtime.py': '691733144adbee528e9ed4478fb379d2f8849ce6',
        'tests/test_ui.mjs': 'cc0813073b8ffe503ae4ac476d64dd21a99b758f',
        'tools/convert_adapter.py': 'f9c47705290b76f76c4e5ebb7f4d9b081137668f',
        'tools/make_workflows.py': '6d7d88e8eed71848891d7b2dbaec17393a731d8a',
        'web/snapref_moss.js': 'a1bb27d6e0edc7117546436c578892cdf2a4bec5',
        'workflows/snapref_moss.json': '123df031721ea4a521aa16e57e6560f516f29837',
        'workflows/snapref_moss_advanced.json': '168d4d5279cc49c4c12638dc9e6e3283a987e45f'
      }
    }
  ])
});

const COMPONENT_CONFIG = Object.freeze({
  anima: {
    id: 'anima',
    label: 'Anima SnapRef',
    nodeDirName: 'snapref',
    repoPathPrefix: 'comfyui_nodes/snapref/',
    githubUrl: 'https://github.com/ArcAnima/SnapRef',
    modelPageUrl: 'https://huggingface.co/0ppxnhximxr/snapref-v3',
    workflowsUrl: 'https://huggingface.co/0ppxnhximxr/snapref-v3/tree/main/workflows',
    officialModelVersion: 'SnapRef v3',
    stability: 'Stable',
    workflowRevision: SnapRefWorkflows.ANIMA_WORKFLOW_REVISION
  },
  moss: {
    id: 'moss',
    label: 'MOSS SnapRef',
    nodeDirName: 'snapref_moss',
    repoPathPrefix: 'comfyui_nodes/snapref_moss/',
    githubUrl: 'https://github.com/ArcAnima/SnapRef/tree/main/comfyui_nodes/snapref_moss',
    modelPageUrl: 'https://huggingface.co/0ppxnhximxr/SnapRef-Moss-PRE1',
    workflowsUrl: 'https://github.com/ArcAnima/SnapRef/tree/main/comfyui_nodes/snapref_moss/workflows',
    officialModelVersion: 'SnapRef Moss v1 PRE1',
    stability: 'PRE',
    workflowRevision: SnapRefWorkflows.MOSS_WORKFLOW_REVISION
  }
});

function gitBlobSha1(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`, 'ascii');
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

function isTextFilePath(rel) {
  return /\.(py|js|mjs|json|md|txt|toml|ini|yml|yaml|css|html)$/i.test(String(rel || ''));
}

function gitBlobSha1Lf(buf, rel) {
  if (!isTextFilePath(rel) || !buf.includes(0x0d)) return gitBlobSha1(buf);
  const str = buf.toString('utf8').replace(/\r\n/g, '\n');
  return gitBlobSha1(Buffer.from(str, 'utf8'));
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function computeTreeHash(fileMap, useLf = false) {
  const lines = Object.keys(fileMap)
    .sort()
    .map(rel => `${rel}:${useLf ? (fileMap[rel].blobLf || fileMap[rel].blob) : fileMap[rel].blob}`);
  return sha256(Buffer.from(lines.join('\n'), 'utf8'));
}

function scanNodeDirectory(dir, fs = fsNative, options = {}) {
  const extraIgnore = options.ignoreSet || new Set();
  if (!dir || !fs.existsSync(dir)) {
    return { exists: false, files: {}, extraFiles: {}, treeHash: '' };
  }
  const files = {};
  const extraFiles = {};
  function walk(cur, prefix = '') {
    const entries = fs.readdirSync(cur, { withFileTypes: true });
    for (const ent of entries) {
      if (SKIP_DIRS.has(ent.name)) continue;
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        walk(full, rel);
      } else if (ent.isFile()) {
        const buf = fs.readFileSync(full);
        const info = { blob: gitBlobSha1(buf), blobLf: gitBlobSha1Lf(buf, rel), sha256: sha256(buf), size: buf.length };
        if (extraIgnore.has(rel)) extraFiles[rel] = info;
        else files[rel] = info;
      }
    }
  }
  walk(dir, '');
  return {
    exists: Boolean(files['__init__.py']),
    files,
    extraFiles,
    treeHash: computeTreeHash(files, false),
    normalizedTreeHash: computeTreeHash(files, true)
  };
}

function fileMatchesBlob(entry, expectedBlob) {
  return Boolean(entry && (entry.blob === expectedBlob || entry.blobLf === expectedBlob));
}

function matchInstalledRevision(component, scan, extraRevisions = []) {
  const known = [];
  const seenRev = new Set();
  for (const rev of [...(Array.isArray(extraRevisions) ? extraRevisions : []), ...(KNOWN_REVISIONS[component] || [])]) {
    if (!rev || !rev.revision || !rev.blobs || typeof rev.blobs !== 'object') continue;
    if (seenRev.has(rev.revision)) continue;
    seenRev.add(rev.revision);
    known.push(rev);
  }
  if (!scan.exists) {
    return {
      status: 'missing',
      revision: '',
      shortRevision: '',
      label: '미설치',
      matchedFiles: [],
      divergedFiles: [],
      extraFiles: Object.keys(scan.extraFiles || {})
    };
  }
  const scannedKeys = Object.keys(scan.files).sort();
  for (const rev of known) {
    const revKeys = Object.keys(rev.blobs).sort();
    if (scannedKeys.length === revKeys.length && scannedKeys.every((k, i) => k === revKeys[i] && fileMatchesBlob(scan.files[k], rev.blobs[k]))) {
      return {
        status: 'exact',
        revision: rev.revision,
        shortRevision: rev.short,
        label: rev.label,
        date: rev.date,
        matchedFiles: scannedKeys,
        divergedFiles: [],
        extraFiles: Object.keys(scan.extraFiles || {})
      };
    }
  }
  // Check if all files come from a mix of known upstream revisions (partial-patch)
  const fileMatchedRevs = new Map();
  const divergedFiles = [];
  for (const rel of scannedKeys) {
    const matches = known.filter(r => fileMatchesBlob(scan.files[rel], r.blobs[rel])).map(r => r.short);
    if (!matches.length) divergedFiles.push(rel);
    else fileMatchedRevs.set(rel, matches);
  }
  if (!divergedFiles.length && fileMatchedRevs.size > 0) {
    let bestRev = known[known.length - 1];
    let bestScore = -1;
    for (const rev of known) {
      const score = scannedKeys.filter(k => fileMatchesBlob(scan.files[k], rev.blobs[k])).length;
      if (score > bestScore) {
        bestScore = score;
        bestRev = rev;
      }
    }
    const newerPatched = scannedKeys.filter(k => !fileMatchesBlob(scan.files[k], bestRev.blobs[k]));
    return {
      status: 'partial-patch',
      revision: bestRev.revision,
      shortRevision: `${bestRev.short} (+partial)`,
      label: `${bestRev.label} · 부분 패치 (${newerPatched.join(', ')})`,
      baseRevision: bestRev.revision,
      partiallyPatchedFiles: newerPatched,
      divergedFiles: [],
      extraFiles: Object.keys(scan.extraFiles || {})
    };
  }
  return {
    status: 'local-modified',
    revision: 'local-modified',
    shortRevision: 'local-mod',
    label: `로컬 수정됨 (${divergedFiles.length}개 파일 불일치)`,
    divergedFiles,
    extraFiles: Object.keys(scan.extraFiles || {})
  };
}

function classifyUpdate({ component, changedFiles = [], diffDetails = {}, weightChanged = false, workflowChanged = false, uncertain = false } = {}) {
  if (uncertain || !Array.isArray(changedFiles)) {
    return { type: 'MAJOR', risk: 'high', fastTrackEligible: false, nodeUpdateNeeded: true, reason: '변경 범위가 불확실하여 상위 위험도(MAJOR)로 분류했습니다.' };
  }
  if (weightChanged || diffDetails.weightSchemaChanged || diffDetails.removedNodeClass || diffDetails.removedInput || diffDetails.newRequiredInput || diffDetails.newThirdPartyImport) {
    const reasons = [];
    if (weightChanged || diffDetails.weightSchemaChanged) reasons.push('모델 가중치/체크포인트 변경');
    if (diffDetails.removedNodeClass || diffDetails.removedInput || diffDetails.newRequiredInput) reasons.push('노드 입력 규격 호환성 변경');
    if (diffDetails.newThirdPartyImport) reasons.push('신규 외부 Python 의존성 추가');
    return {
      type: 'MAJOR',
      risk: 'high',
      fastTrackEligible: false,
      nodeUpdateNeeded: true,
      reason: reasons.join(', ') || '주요 호환성/가중치 변경'
    };
  }
  if (diffDetails.newNodeClass || diffDetails.newOptionalInput || workflowChanged) {
    return {
      type: 'FEATURE',
      risk: 'medium',
      fastTrackEligible: false,
      nodeUpdateNeeded: changedFiles.some(f => !isDocOnlyPath(f)),
      reason: diffDetails.newNodeClass
        ? '신규 노드 추가'
        : (diffDetails.newOptionalInput ? '신규 선택 입력 옵션 추가' : '공식 워크플로우 변경')
    };
  }
  if (!changedFiles.length) {
    return { type: 'DOCS', risk: 'low', fastTrackEligible: false, nodeUpdateNeeded: false, reason: '컴포넌트 파일 변경 없음' };
  }
  if (changedFiles.every(isDocOnlyPath)) {
    return { type: 'DOCS', risk: 'low', fastTrackEligible: false, nodeUpdateNeeded: false, reason: '문서·예제·라이선스 변경만 존재 (노드 교체 불필요)' };
  }
  const allowedMinorExts = /\.(py|js|mjs|json|md|txt|toml|ini)$/i;
  if (changedFiles.every(f => allowedMinorExts.test(f))) {
    return {
      type: 'MINOR',
      risk: 'low-medium',
      fastTrackEligible: true,
      nodeUpdateNeeded: true,
      reason: `${component === 'moss' ? 'MOSS' : 'Anima'} 호환 유지 런타임/UI/호환성 패치`
    };
  }
  return { type: 'MAJOR', risk: 'high', fastTrackEligible: false, nodeUpdateNeeded: true, reason: '알 수 없는 파일 형식 변경으로 안전상 MAJOR 분류' };
}

function isDocOnlyPath(rel) {
  const p = String(rel || '').replace(/\\/g, '/').toLowerCase();
  if (/^(readme|license|notice|agent_setup|changelog)/i.test(path.posix.basename(p))) return true;
  if (p.includes('/figures/') || p.startsWith('figures/') || /\.(png|jpg|jpeg|webp|gif|svg|md|txt)$/i.test(p)) return true;
  return false;
}

function resolveInsideDir(baseDir, relPath) {
  if (!relPath || typeof relPath !== 'string' || relPath.includes('\0') || relPath.includes('\\')) {
    throw new Error(`허용되지 않은 상대 경로입니다: ${String(relPath || '')}`);
  }
  if (relPath.startsWith('/')) {
    throw new Error(`절대 경로는 허용되지 않습니다: ${relPath}`);
  }
  const parts = relPath.split('/');
  if (!parts.length || parts.some(seg => !seg || seg === '.' || seg === '..')) {
    throw new Error(`상위 경로 탐색이 감지되었습니다: ${relPath}`);
  }
  const base = path.resolve(baseDir);
  const full = path.resolve(base, ...parts);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error(`대상 디렉터리 경계를 벗어난 경로입니다: ${relPath}`);
  }
  return full;
}

const STANDARD_PY_IMPORTS = new Set([
  '__future__', 'argparse', 'collections', 'contextlib', 'copy', 'dataclasses', 'enum', 'functools',
  'gc', 'hashlib', 'importlib', 'inspect', 'io', 'itertools', 'json', 'logging', 'math',
  'os', 'pathlib', 're', 'shutil', 'struct', 'subprocess', 'sys', 'threading', 'time', 'traceback', 'types',
  'typing', 'urllib', 'uuid', 'warnings', 'weakref',
  // Existing ComfyUI / SnapRef / Hugging Face runtime deps
  'torch', 'numpy', 'safetensors', 'PIL', 'cv2', 'onnxruntime', 'folder_paths',
  'comfy', 'comfy_api', 'comfyui_version', 'huggingface_hub', 'node_helpers', 'server', 'aiohttp', 'nodes', 'execution'
]);

function scanPythonImports(pySources, localModules = null) {
  const localSet = localModules instanceof Set ? localModules : new Set();
  const external = new Set();
  for (const src of pySources) {
    for (const line of String(src || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      let m = /^import\s+([a-zA-Z0-9_]+)/.exec(trimmed);
      if (m && !STANDARD_PY_IMPORTS.has(m[1]) && !localSet.has(m[1])) external.add(m[1]);
      m = /^from\s+([a-zA-Z0-9_]+)\s+import\b/.exec(trimmed);
      if (m && !trimmed.startsWith('from .') && !STANDARD_PY_IMPORTS.has(m[1]) && !localSet.has(m[1])) external.add(m[1]);
    }
  }
  return [...external];
}

function verifyCandidateContract(component, dir, fs = fsNative) {
  const errors = [];
  const pyFiles = [];
  const localModules = new Set();
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name) || ent.name === 'tests' || ent.name === 'tools') continue;
    if (ent.isDirectory()) localModules.add(ent.name);
    else if (ent.isFile() && ent.name.endsWith('.py')) localModules.add(ent.name.slice(0, -3));
  }
  function collectPy(cur) {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      if (SKIP_DIRS.has(ent.name)) continue;
      if (cur === dir && (ent.name === 'tests' || ent.name === 'tools')) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) collectPy(full);
      else if (ent.isFile() && ent.name.endsWith('.py')) pyFiles.push(full);
    }
  }
  collectPy(dir);
  const sources = pyFiles.map(f => fs.readFileSync(f, 'utf8'));
  const externalImports = scanPythonImports(sources, localModules);
  if (externalImports.length) {
    errors.push(`허용되지 않은 신규 외부 Python 모듈: ${externalImports.join(', ')}`);
  }
  if (component === 'anima') {
    const initPath = path.join(dir, '__init__.py');
    const simplePath = path.join(dir, 'simple.py');
    const mixPath = path.join(dir, 'mix.py');
    if (!fs.existsSync(initPath) || !fs.existsSync(simplePath) || !fs.existsSync(mixPath)) {
      errors.push('Anima SnapRef 필수 파일(__init__.py, simple.py, mix.py)이 누락되었습니다.');
    } else {
      const initSrc = fs.readFileSync(initPath, 'utf8');
      const simpleSrc = fs.readFileSync(simplePath, 'utf8');
      const mixSrc = fs.readFileSync(mixPath, 'utf8');
      if (!/"two_characters"\s*:\s*\("BOOLEAN"/.test(initSrc)) errors.push('SnapRef.two_characters 입력 누락');
      if (!/class SnapRefSimple\b/.test(simpleSrc) || !/MAX_REFERENCES\s*=\s*8\b/.test(simpleSrc)) errors.push('SnapRefSimple 8슬롯 규격 누락');
      if (!/class SnapRefMixSockets\b/.test(mixSrc)) errors.push('SnapRefMixSockets 클래스 누락');
    }
  } else if (component === 'moss') {
    const initPath = path.join(dir, '__init__.py');
    const nodesPath = path.join(dir, 'nodes.py');
    if (!fs.existsSync(initPath) || !fs.existsSync(nodesPath)) {
      errors.push('MOSS SnapRef 필수 파일(__init__.py, nodes.py)이 누락되었습니다.');
    } else {
      const nodesSrc = fs.readFileSync(nodesPath, 'utf8');
      if (!/class SnapRefMoss\b/.test(nodesSrc) || !/class SnapRefMossAdvanced\b/.test(nodesSrc)) {
        errors.push('SnapRefMoss / SnapRefMossAdvanced 클래스 누락');
      }
    }
  }
  return { ok: errors.length === 0, errors, externalImports, pyFileCount: pyFiles.length };
}

function extractPythonNodeSchemas(dir, fs = fsNative) {
  const schemas = {};
  if (!dir || !fs.existsSync(dir)) return schemas;
  const pyFiles = [];
  function walk(cur) {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      if (SKIP_DIRS.has(ent.name)) continue;
      if (cur === dir && (ent.name === 'tests' || ent.name === 'tools')) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.endsWith('.py')) pyFiles.push(full);
    }
  }
  walk(dir);
  for (const file of pyFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const classRx = /^class\s+([A-Za-z0-9_]+)\s*(?:\([^)]*\))?\s*:/gm;
    const matches = [];
    let m;
    while ((m = classRx.exec(src)) !== null) {
      matches.push({ name: m[1], index: m.index });
    }
    for (let i = 0; i < matches.length; i += 1) {
      const cls = matches[i].name;
      const block = src.slice(matches[i].index, i + 1 < matches.length ? matches[i + 1].index : src.length);
      if (!/def\s+INPUT_TYPES\s*\(/.test(block)) continue;
      const required = new Set();
      const optional = new Set();
      let section = '';
      for (const line of block.split(/\r?\n/)) {
        if (/["']required["']\s*:/.test(line)) { section = 'required'; continue; }
        if (/["']optional["']\s*:/.test(line)) { section = 'optional'; continue; }
        if (/^\s*return\s+\{/.test(line) && !/required|optional/.test(line)) continue;
        const keyMatch = /^\s*["']([a-zA-Z0-9_]+)["']\s*:\s*\(/.exec(line);
        const optIdxMatch = /^\s*opt\[["']([a-zA-Z0-9_]+)["']\]\s*=\s*\(/.exec(line);
        const reqIdxMatch = /^\s*req\[["']([a-zA-Z0-9_]+)["']\]\s*=\s*\(/.exec(line);
        if (optIdxMatch) optional.add(optIdxMatch[1]);
        else if (reqIdxMatch) required.add(reqIdxMatch[1]);
        else if (keyMatch) {
          if (section === 'required') required.add(keyMatch[1]);
          else if (section === 'optional') optional.add(keyMatch[1]);
        }
      }
      schemas[cls] = { required: [...required].sort(), optional: [...optional].sort() };
    }
  }
  return schemas;
}

function diffNodeSchemas(beforeSchemas, afterSchemas) {
  const diff = {
    removedNodeClass: false,
    newNodeClass: false,
    removedInput: false,
    newRequiredInput: false,
    newOptionalInput: false
  };
  const beforeClasses = Object.keys(beforeSchemas || {});
  const afterClasses = Object.keys(afterSchemas || {});
  if (!beforeClasses.length || !afterClasses.length) return diff;
  for (const cls of beforeClasses) {
    if (!afterSchemas[cls]) diff.removedNodeClass = true;
  }
  for (const cls of afterClasses) {
    if (!beforeSchemas[cls]) {
      diff.newNodeClass = true;
      continue;
    }
    const prevReq = new Set(beforeSchemas[cls].required);
    const prevOpt = new Set(beforeSchemas[cls].optional);
    const nextReq = new Set(afterSchemas[cls].required);
    const nextOpt = new Set(afterSchemas[cls].optional);
    for (const k of prevReq) {
      if (!nextReq.has(k) && !nextOpt.has(k)) diff.removedInput = true;
    }
    for (const k of prevOpt) {
      if (!nextReq.has(k) && !nextOpt.has(k)) diff.removedInput = true;
    }
    for (const k of nextReq) {
      if (!prevReq.has(k)) diff.newRequiredInput = true;
    }
    for (const k of nextOpt) {
      if (!prevReq.has(k) && !prevOpt.has(k)) diff.newOptionalInput = true;
    }
  }
  return diff;
}

function verifyComfyObjectInfo(component, objectInfo, adapterName = '') {
  if (!objectInfo || typeof objectInfo !== 'object') {
    return { ok: false, error: 'ComfyUI /object_info 응답이 비어 있습니다.' };
  }
  if (component === 'anima') {
    if (!objectInfo.SnapRefSimple) return { ok: false, error: 'SnapRefSimple 노드가 로드되지 않았습니다.' };
    if (adapterName && !SnapRefReference.supportsNode(objectInfo.SnapRefSimple, adapterName)) {
      return { ok: false, error: `SnapRefSimple 규격 또는 어댑터(${adapterName}) 불일치` };
    }
    const simpleReq = objectInfo.SnapRefSimple?.input?.required || {};
    const simpleOpt = objectInfo.SnapRefSimple?.input?.optional || {};
    if (!Array.isArray(simpleReq.adapter?.[0]) || simpleOpt.two_characters?.[0] !== 'BOOLEAN' || simpleOpt.mix_roles?.[0] !== 'STRING') {
      return { ok: false, error: 'SnapRefSimple v3 필수 입력 규격 불일치' };
    }
    if (!objectInfo.SnapRef || objectInfo.SnapRef?.input?.optional?.two_characters?.[0] !== 'BOOLEAN') {
      return { ok: false, error: 'SnapRef Advanced 노드 규격 불일치' };
    }
    if (!objectInfo.SnapRefMixSockets) {
      return { ok: false, error: 'SnapRefMixSockets 노드가 로드되지 않았습니다.' };
    }
    return { ok: true };
  }
  if (component === 'moss') {
    const adv = objectInfo.SnapRefMossAdvanced;
    if (!adv) return { ok: false, error: 'SnapRefMossAdvanced 노드가 로드되지 않았습니다.' };
    const req = adv.input?.required || {};
    const opt = adv.input?.optional || {};
    if (req.model?.[0] !== 'MODEL' || req.vae?.[0] !== 'VAE' || !Array.isArray(req.background?.[0]) || opt.mask_1?.[0] !== 'MASK') {
      return { ok: false, error: 'SnapRefMossAdvanced 입력 규격 불일치' };
    }
    return { ok: true };
  }
  return { ok: false, error: '알 수 없는 컴포넌트입니다.' };
}

function createSnapRefSync(config = {}) {
  const fs = config.fs || fsNative;
  const fetchImpl = config.fetchImpl || globalThis.fetch;
  const now = config.now || (() => Date.now());
  const customNodesRoot = String(config.customNodesRoot || '');
  const modelsRoot = String(config.modelsRoot || '');
  const dataDir = String(config.dataDir || '');
  const backupRoot = String(config.backupRoot || path.join(dataDir, 'snapref-backups'));
  const stateFile = path.join(dataDir, 'snapref-sync-state.json');
  const stagedRoot = path.join(dataDir, 'snapref-sync', 'staged');
  const appVersion = String(config.appVersion || '1.0.0');
  const gemmaIntegrationRevision = String(config.gemmaIntegrationRevision || 'snapref-upstream-sync-v1.0.2');
  const comfyControl = config.comfyControl || {};
  const execPythonCompile = config.execPythonCompile || null;
  const weightShaCache = new Map();

  function cachedFileSha256(fullPath) {
    const stat = fs.statSync(fullPath);
    const cached = weightShaCache.get(fullPath);
    if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
      return { size: stat.size, sha256: cached.sha256 };
    }
    const digest = sha256(fs.readFileSync(fullPath));
    weightShaCache.set(fullPath, { size: stat.size, mtimeMs: stat.mtimeMs, sha256: digest });
    return { size: stat.size, sha256: digest };
  }

  let activeMutation = null;

  function loadState() {
    let parsed = null;
    try {
      if (fs.existsSync(stateFile)) {
        parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      }
    } catch {}
    const base = (parsed && typeof parsed === 'object') ? parsed : {};
    return {
      schemaVersion: 1,
      autoApply: false,
      etags: base.etags && typeof base.etags === 'object' ? base.etags : {},
      cachedPayloads: base.cachedPayloads && typeof base.cachedPayloads === 'object' ? base.cachedPayloads : {},
      lastCheck: base.lastCheck || null,
      rateLimit: base.rateLimit || null,
      verifiedRevisions: {
        anima: Array.isArray(base.verifiedRevisions?.anima) ? base.verifiedRevisions.anima : [],
        moss: Array.isArray(base.verifiedRevisions?.moss) ? base.verifiedRevisions.moss : []
      },
      workflowCatalog: {
        anima: base.workflowCatalog?.anima || null,
        moss: base.workflowCatalog?.moss || null
      },
      verifiedWorkflowHashes: base.verifiedWorkflowHashes && typeof base.verifiedWorkflowHashes === 'object' ? base.verifiedWorkflowHashes : {},
      components: {
        anima: base.components?.anima || { lastVerificationResult: null, prepared: null, history: [] },
        moss: base.components?.moss || { lastVerificationResult: null, prepared: null, history: [] }
      }
    };
  }

  function recordVerifiedRevision(state, component, { revision, date = '', label = '', blobs = null } = {}) {
    if (!state || !['anima', 'moss'].includes(component)) return false;
    if (!/^[a-f0-9]{7,40}$/i.test(String(revision || ''))) return false;
    if (!blobs || typeof blobs !== 'object' || !Object.keys(blobs).length) return false;
    const normalizedBlobs = {};
    for (const [rel, val] of Object.entries(blobs)) {
      const blobSha = typeof val === 'string' ? val : val?.blob;
      if (!blobSha || !/^[a-f0-9]{40}$/i.test(blobSha)) return false;
      normalizedBlobs[rel] = blobSha;
    }
    state.verifiedRevisions = state.verifiedRevisions || { anima: [], moss: [] };
    const list = Array.isArray(state.verifiedRevisions[component]) ? state.verifiedRevisions[component] : [];
    const entry = {
      revision,
      short: revision.slice(0, 8),
      date: String(date || new Date(now()).toISOString()),
      label: String(label || `공식 검증 리비전 ${revision.slice(0, 8)}`),
      blobs: normalizedBlobs,
      recordedAt: new Date(now()).toISOString()
    };
    const filtered = list.filter(item => item && item.revision !== revision);
    filtered.unshift(entry);
    state.verifiedRevisions[component] = filtered.slice(0, 24);
    return true;
  }

  function isMutationInProgress() {
    return Boolean(activeMutation);
  }

  function getActiveMutation() {
    return activeMutation ? { ...activeMutation } : null;
  }

  function saveState(state) {
    if (!dataDir) return;
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmp = `${stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, stateFile);
  }

  function inspectWeights(component) {
    if (!modelsRoot) return { files: [], primary: null };
    if (component === 'anima') {
      const dir = path.join(modelsRoot, 'loras');
      if (!fs.existsSync(dir)) return { files: [], primary: null };
      const names = fs.readdirSync(dir).filter(n => /^snapref.*\.safetensors$/i.test(n) && !/moss/i.test(n) && !/\.partial$/i.test(n));
      names.sort((a, b) => Number(!/^snapref_v3/i.test(a)) - Number(!/^snapref_v3/i.test(b)) || Number(/fp8/i.test(a)) - Number(/fp8/i.test(b)));
      const files = names.map(name => {
        const full = path.join(dir, name);
        const hashed = cachedFileSha256(full);
        return {
          filename: name,
          size: hashed.size,
          sha256: hashed.sha256,
          precision: /fp8/i.test(name) ? 'FP8' : 'BF16',
          stability: /pre/i.test(name.replace(/snapref/gi, '')) ? 'PRE' : 'Stable',
          modelVersion: /^snapref_v3/i.test(name) ? 'SnapRef v3' : (/v2s/i.test(name) ? 'SnapRef v2s PRE1' : 'SnapRef v2a')
        };
      });
      return { files, primary: files[0] || null };
    }
    const dir = path.join(modelsRoot, 'snapref_moss');
    if (!fs.existsSync(dir)) return { files: [], primary: null };
    const names = fs.readdirSync(dir).filter(n => /\.safetensors$/i.test(n) && /snapref/i.test(n) && !/\.partial$/i.test(n));
    names.sort((a, b) => Number(/fp8/i.test(a)) - Number(/fp8/i.test(b)) || a.localeCompare(b));
    const files = names.map(name => {
      const full = path.join(dir, name);
      const hashed = cachedFileSha256(full);
      return {
        filename: name,
        size: hashed.size,
        sha256: hashed.sha256,
        precision: /fp8/i.test(name) ? 'FP8' : 'BF16',
        stability: /pre/i.test(name.replace(/snapref/gi, '')) ? 'PRE' : 'Stable',
        modelVersion: 'SnapRef Moss v1 PRE1'
      };
    });
    return { files, primary: files[0] || null };
  }

  function listInstalledCheckpoints(component) {
    const dir = path.join(modelsRoot, 'diffusion_models');
    if (!modelsRoot || !fs.existsSync(dir)) return [];
    const rx = component === 'moss' ? /moss/i : /anima/i;
    return fs.readdirSync(dir).filter(n => /\.safetensors$/i.test(n) && rx.test(n));
  }

  function listBackups(component) {
    const dir = path.join(backupRoot, component);
    if (!fs.existsSync(dir)) return [];
    const dirs = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort().reverse();
    const list = [];
    for (const id of dirs) {
      const manifestPath = path.join(dir, id, 'manifest.json');
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        list.push({ id, ...manifest });
      } catch {}
    }
    return list;
  }

  function inspectComponent(component, stateOverride = null) {
    const cfg = COMPONENT_CONFIG[component];
    if (!cfg) throw new Error(`지원하지 않는 SnapRef 컴포넌트입니다: ${component}`);
    const state = stateOverride || loadState();
    const compState = state.components?.[component] || {};
    const nodeDir = path.join(customNodesRoot, cfg.nodeDirName);
    const scan = scanNodeDirectory(nodeDir, fs, {
      ignoreSet: component === 'anima' ? ANIMA_EXTRA_DOCS : new Set()
    });
    const extraRevs = Array.isArray(state.verifiedRevisions?.[component]) ? state.verifiedRevisions[component] : [];
    const match = matchInstalledRevision(component, scan, extraRevs);
    const weights = inspectWeights(component);
    const primaryWeight = weights.primary;
    const upstreamInfo = state.lastCheck?.components?.[component] || null;
    const comfyInfo = typeof comfyControl.getVersionInfo === 'function' ? comfyControl.getVersionInfo() : {};
    const comfyUiVersion = String(comfyInfo.comfyuiVersion || config.comfyUiVersion || '');
    const comfyUiCompatible = component === 'moss'
      ? (!comfyUiVersion || compareSemver(comfyUiVersion, '0.43.0') >= 0)
      : true;
    const latestRev = upstreamInfo?.latestRevision || (extraRevs[0]?.revision || KNOWN_REVISIONS[component]?.[0]?.revision || '');
    const latestTreeHash = upstreamInfo?.latestTreeHash || '';
    const treeDiffersFromUpstream = Boolean(
      upstreamInfo
      && latestTreeHash
      && scan.normalizedTreeHash !== latestTreeHash
    );
    const weightUpdateAvailable = Boolean(
      upstreamInfo?.weightUpdateAvailable
    );
    const workflowUpdateAvailable = Boolean(
      upstreamInfo?.workflowUpdateAvailable
    );
    const updateAvailable = Boolean(
      upstreamInfo?.ok !== false
      && (treeDiffersFromUpstream || weightUpdateAvailable || workflowUpdateAvailable)
    );

    const versionMatrix = {
      appVersion,
      officialModelVersion: primaryWeight?.modelVersion || cfg.officialModelVersion,
      stability: primaryWeight?.stability || cfg.stability,
      precision: primaryWeight?.precision || 'BF16',
      weightFilename: primaryWeight?.filename || '',
      weightSha256: primaryWeight?.sha256 || '',
      installedNodeRevision: match.revision,
      installedNodeShortRevision: match.shortRevision,
      installedNodeTreeHash: scan.treeHash,
      installIntegrityStatus: match.status,
      installIntegrityLabel: match.label,
      divergedFiles: match.divergedFiles || [],
      partiallyPatchedFiles: match.partiallyPatchedFiles || [],
      localPatchRevision: gemmaIntegrationRevision,
      officialWorkflowRevision: cfg.workflowRevision,
      comfyUiVersion,
      comfyUiCompatible,
      lastVerifiedRevision: compState.lastVerificationResult?.revision || '',
      lastVerifiedAt: compState.lastVerificationResult?.verifiedAt || '',
      lastVerificationResult: compState.lastVerificationResult || null
    };

    return {
      component,
      label: cfg.label,
      githubUrl: cfg.githubUrl,
      modelPageUrl: cfg.modelPageUrl,
      workflowsUrl: cfg.workflowsUrl,
      fileCount: Object.keys(scan.files).length,
      files: scan.files,
      weights: weights.files,
      installedCheckpoints: listInstalledCheckpoints(component),
      latestUpstreamRevision: latestRev,
      latestUpstreamShortRevision: latestRev ? latestRev.slice(0, 8) : '',
      latestUpstreamDate: upstreamInfo?.latestDate || '',
      latestUpstreamTreeHash: latestTreeHash,
      updateAvailable,
      treeDiffersFromUpstream,
      weightUpdateAvailable,
      workflowUpdateAvailable,
      changedCommitCount: upstreamInfo?.changedCommitCount ?? 0,
      commits: upstreamInfo?.commits || [],
      classification: upstreamInfo?.classification || null,
      upstreamReason: upstreamInfo?.reason || '',
      prepared: compState.prepared || null,
      backups: listBackups(component),
      versionMatrix
    };
  }

  function getStatus() {
    const state = loadState();
    return {
      ok: true,
      autoApply: false,
      mutationInProgress: Boolean(activeMutation),
      activeMutation: getActiveMutation(),
      lastCheck: state.lastCheck || null,
      rateLimit: state.rateLimit || null,
      anima: inspectComponent('anima', state),
      moss: inspectComponent('moss', state)
    };
  }

  async function fetchJsonWithEtag(url, state, fetchFn) {
    const headers = { 'User-Agent': 'GemmaStudio-SnapRefSync/1.0', Accept: 'application/vnd.github+json' };
    const cachedEtag = state.etags?.[url];
    if (cachedEtag) headers['If-None-Match'] = cachedEtag;
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(10000) });
        const rlRemaining = res.headers?.get?.('x-ratelimit-remaining');
        const rlReset = res.headers?.get?.('x-ratelimit-reset');
        if (rlRemaining != null) {
          const remNum = Number(rlRemaining);
          const resetNum = Number(rlReset);
          state.rateLimit = {
            remaining: Number.isFinite(remNum) ? remNum : null,
            resetAt: Number.isFinite(resetNum) && resetNum > 0 ? new Date(resetNum * 1000).toISOString() : ''
          };
        }
        if (res.status === 304 && state.cachedPayloads?.[url] !== undefined) {
          return { ok: true, notModified: true, data: state.cachedPayloads[url] };
        }
        if (res.status === 403 || res.status === 429) {
          return { ok: false, status: 'rate_limited', httpStatus: res.status, error: `API 요청 제한 초과 (HTTP ${res.status})` };
        }
        if (!res.ok) {
          if (res.status >= 500 && attempt < 2) {
            lastErr = new Error(`HTTP ${res.status}`);
            continue;
          }
          return { ok: false, status: 'api_error', httpStatus: res.status, error: `HTTP ${res.status}` };
        }
        const data = await res.json();
        const nextEtag = res.headers?.get?.('etag');
        if (nextEtag) {
          state.etags[url] = nextEtag;
          state.cachedPayloads[url] = data;
        }
        return { ok: true, notModified: false, data };
      } catch (err) {
        lastErr = err;
        if (attempt < 2) continue;
      }
    }
    return {
      ok: false,
      status: 'network_error',
      error: lastErr?.message || '네트워크 연결 실패'
    };
  }

  async function checkComponentUpstream(component, state, fetchFn) {
    const cfg = COMPONENT_CONFIG[component];
    const scan = scanNodeDirectory(path.join(customNodesRoot, cfg.nodeDirName), fs, {
      ignoreSet: component === 'anima' ? ANIMA_EXTRA_DOCS : new Set()
    });
    const extraRevs = Array.isArray(state.verifiedRevisions?.[component]) ? state.verifiedRevisions[component] : [];
    const match = matchInstalledRevision(component, scan, extraRevs);
    const weights = inspectWeights(component);

    const commitsRes = await fetchJsonWithEtag(`${GITHUB_API_BASE}/commits?path=${encodeURIComponent(cfg.repoPathPrefix.slice(0, -1))}&per_page=10`, state, fetchFn);
    if (!commitsRes.ok) {
      return { ok: false, status: commitsRes.status, error: commitsRes.error };
    }
    const commits = Array.isArray(commitsRes.data) ? commitsRes.data : [];
    if (!commits.length) {
      return { ok: false, status: 'api_error', error: '공식 커밋 이력을 찾을 수 없습니다.' };
    }
    const latestCommit = commits[0];
    const latestRevision = latestCommit.sha;
    const latestDate = latestCommit.commit?.committer?.date || latestCommit.commit?.author?.date || '';
    const treeSha = latestCommit.commit?.tree?.sha;
    const treeRes = await fetchJsonWithEtag(`${GITHUB_API_BASE}/git/trees/${treeSha}?recursive=1`, state, fetchFn);
    if (!treeRes.ok) {
      return { ok: false, status: treeRes.status, error: treeRes.error };
    }
    const treeItems = (Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [])
      .filter(it => it.type === 'blob' && it.path.startsWith(cfg.repoPathPrefix));
    const latestBlobs = {};
    for (const item of treeItems) {
      latestBlobs[item.path.slice(cfg.repoPathPrefix.length)] = { blob: item.sha };
    }
    const latestFirstLine = String(latestCommit.commit?.message || '').split(/\r?\n/)[0] || `공식 ${component} ${latestRevision.slice(0, 8)}`;
    recordVerifiedRevision(state, component, {
      revision: latestRevision,
      date: latestDate,
      label: latestFirstLine,
      blobs: latestBlobs
    });
    const latestTreeHash = computeTreeHash(latestBlobs, false);
    const treeDiffers = Boolean(scan.normalizedTreeHash !== latestTreeHash);

    // Count commits ahead of installed exact/base revision
    let changedCommitCount = 0;
    const installedRef = match.baseRevision || match.revision;
    if (treeDiffers) {
      const idx = commits.findIndex(c => c.sha === installedRef);
      changedCommitCount = idx >= 0 ? idx : commits.length;
      if (match.status === 'partial-patch' && changedCommitCount === 0) changedCommitCount = 1;
    }

    // Determine changed files between installed and latest
    const changedFiles = [];
    const allRel = new Set([...Object.keys(scan.files), ...Object.keys(latestBlobs)]);
    for (const rel of allRel) {
      if (!fileMatchesBlob(scan.files[rel], latestBlobs[rel]?.blob)) changedFiles.push(rel);
    }

    // Check HF weights & workflows independently + update dynamic workflow catalog
    let weightUpdateAvailable = false;
    let workflowUpdateAvailable = false;
    let hfError = '';
    if (component === 'anima') {
      const hfRes = await fetchJsonWithEtag(`https://huggingface.co/api/models/${HF_ANIMA_REPO}/tree/main?recursive=true`, state, fetchFn);
      if (hfRes.ok && Array.isArray(hfRes.data)) {
        const primary = weights.primary;
        if (primary) {
          const remoteWeight = hfRes.data.find(it => it.path === primary.filename);
          const remoteSha = remoteWeight?.lfs?.oid || '';
          if (remoteSha && remoteSha.toLowerCase() !== primary.sha256.toLowerCase()) {
            weightUpdateAvailable = true;
          }
        }
        const wfDir = hfRes.data.find(it => it.path === 'workflows' && it.type === 'directory');
        const remoteWfItems = hfRes.data.filter(it => (it.type === 'file' || it.type === 'blob') && it.path.startsWith('workflows/') && it.path.endsWith('.json'));
        const catalogEntries = {};
        for (const it of remoteWfItems) {
          const fname = path.posix.basename(it.path);
          catalogEntries[fname] = {
            filename: fname,
            oid: String(it.lfs?.oid || it.oid || ''),
            size: Number(it.size || 0),
            sourceUrl: `https://huggingface.co/${HF_ANIMA_REPO}/blob/main/${it.path}`
          };
        }
        state.workflowCatalog.anima = {
          revision: String(wfDir?.oid || SnapRefWorkflows.ANIMA_WORKFLOW_REVISION),
          updatedAt: new Date(now()).toISOString(),
          entries: catalogEntries
        };
        const mergedAnimaWfs = SnapRefWorkflows.mergeDynamicCatalog({}, state).filter(w => w.component === 'anima');
        const hasWorkflowDelta = mergedAnimaWfs.some(w => w.changeState === 'new' || w.changeState === 'modified');
        const pinnedWfFiles = SnapRefWorkflows.OFFICIAL_WORKFLOWS.filter(w => w.component === 'anima').map(w => w.filename).sort();
        const remoteWfFiles = Object.keys(catalogEntries).sort();
        const pinnedOid = config.pinnedAnimaWorkflowTreeOid || PINNED_ANIMA_WORKFLOWS_OID;
        if (hasWorkflowDelta || JSON.stringify(remoteWfFiles) !== JSON.stringify(pinnedWfFiles) || (wfDir?.oid && wfDir.oid !== pinnedOid)) {
          workflowUpdateAvailable = true;
        }
      } else if (!hfRes.ok) {
        hfError = hfRes.error || 'HuggingFace 조회 실패';
      }
    } else {
      const mossWfPrefix = `${cfg.repoPathPrefix}workflows/`;
      const mossWfItems = (Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [])
        .filter(it => it.type === 'blob' && it.path.startsWith(mossWfPrefix) && it.path.endsWith('.json'));
      const catalogEntries = {};
      for (const it of mossWfItems) {
        const fname = path.posix.basename(it.path);
        catalogEntries[fname] = {
          filename: fname,
          oid: String(it.sha || ''),
          size: Number(it.size || 0),
          sourceUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/blob/${latestRevision}/${it.path}`
        };
      }
      state.workflowCatalog.moss = {
        revision: latestRevision,
        updatedAt: new Date(now()).toISOString(),
        entries: catalogEntries
      };
      const mergedMossWfs = SnapRefWorkflows.mergeDynamicCatalog({}, state).filter(w => w.component === 'moss');
      if (mergedMossWfs.some(w => w.changeState === 'new' || w.changeState === 'modified')) {
        workflowUpdateAvailable = true;
      }

      const hfRes = await fetchJsonWithEtag(`https://huggingface.co/api/models/${HF_MOSS_REPO}/tree/main?recursive=true`, state, fetchFn);
      if (hfRes.ok && Array.isArray(hfRes.data)) {
        const primary = weights.primary;
        if (primary) {
          const remoteWeight = hfRes.data.find(it => it.path === primary.filename);
          const remoteSha = remoteWeight?.lfs?.oid || '';
          if (remoteSha && remoteSha.toLowerCase() !== primary.sha256.toLowerCase()) {
            weightUpdateAvailable = true;
          }
        }
      } else if (!hfRes.ok) {
        hfError = hfRes.error || 'HuggingFace 조회 실패';
      }
    }

    const classification = classifyUpdate({
      component,
      changedFiles,
      weightChanged: weightUpdateAvailable,
      workflowChanged: workflowUpdateAvailable,
      diffDetails: {}
    });

    const reason = !treeDiffers && !weightUpdateAvailable && !workflowUpdateAvailable
      ? 'component_files_unchanged'
      : (weightUpdateAvailable && !treeDiffers ? 'weight_changed' : (workflowUpdateAvailable && !treeDiffers ? 'workflow_changed' : 'node_changed'));

    return {
      ok: true,
      status: 'ok',
      latestRevision,
      latestDate,
      latestTreeHash,
      treeDiffers,
      weightUpdateAvailable,
      workflowUpdateAvailable,
      updateAvailable: treeDiffers || weightUpdateAvailable || workflowUpdateAvailable,
      changedCommitCount,
      changedFiles,
      classification,
      reason,
      hfWarning: hfError,
      commits: commits.slice(0, 6).map(c => ({
        sha: c.sha,
        short: c.sha.slice(0, 8),
        date: c.commit?.committer?.date || '',
        message: String(c.commit?.message || '').split(/\r?\n/)[0]
      }))
    };
  }

  async function checkForUpdates(opts = {}) {
    if (typeof opts.fetchImpl !== 'function' && typeof fetchImpl !== 'function') {
      return { ok: false, checkStatus: 'network_error', error: 'fetch를 사용할 수 없습니다.' };
    }
    const fetchFn = opts.fetchImpl || fetchImpl;
    const state = loadState();
    const headRes = await fetchJsonWithEtag(`${GITHUB_API_BASE}/commits?per_page=3`, state, fetchFn);
    if (!headRes.ok) {
      const failRecord = {
        checkedAt: new Date(now()).toISOString(),
        checkStatus: headRes.status,
        ok: false,
        error: headRes.error,
        repoHeadRevision: state.lastCheck?.repoHeadRevision || '',
        components: state.lastCheck?.components || {}
      };
      state.lastCheck = failRecord;
      saveState(state);
      return { ok: false, checkStatus: headRes.status, error: headRes.error, status: getStatus() };
    }

    const repoHeadRevision = Array.isArray(headRes.data) && headRes.data[0]?.sha ? headRes.data[0].sha : '';
    const [animaRes, mossRes] = await Promise.all([
      checkComponentUpstream('anima', state, fetchFn),
      checkComponentUpstream('moss', state, fetchFn)
    ]);

    const allOk = animaRes.ok && mossRes.ok;
    const failedRes = !animaRes.ok ? animaRes : (!mossRes.ok ? mossRes : null);
    state.lastCheck = {
      checkedAt: new Date(now()).toISOString(),
      checkStatus: allOk ? 'ok' : (failedRes?.status || 'api_error'),
      ok: allOk,
      error: failedRes?.error || '',
      repoHeadRevision,
      components: {
        anima: animaRes,
        moss: mossRes
      }
    };
    saveState(state);
    return {
      ok: allOk,
      checkStatus: state.lastCheck.checkStatus,
      error: state.lastCheck.error,
      repoHeadRevision,
      status: getStatus()
    };
  }

  function validateBoundStageEvidence(stageEvidence, fallbackBinding, targetRevision, treeHash, stageLabel) {
    if (!stageEvidence || stageEvidence.passed !== true) return null;
    const detail = String(stageEvidence.detail || stageEvidence.summary || '').trim();
    if (!detail) return null;
    const boundRev = String(stageEvidence.targetRevision || stageEvidence.revision || fallbackBinding?.targetRevision || fallbackBinding?.revision || '').trim();
    const boundHash = String(stageEvidence.treeHash || fallbackBinding?.treeHash || '').trim();
    const expRev = String(targetRevision || '').trim();
    const expHash = String(treeHash || '').trim();
    if (!expRev || !expHash || boundRev !== expRev || boundHash !== expHash) {
      return {
        matched: false,
        stage: {
          status: 'unverified',
          detail: `${stageLabel} 검증 증거의 대상 커밋(targetRevision) 또는 후보 파일 해시(treeHash)가 일치하지 않습니다.`
        }
      };
    }
    return {
      matched: true,
      stage: {
        status: 'passed',
        detail,
        targetRevision: expRev,
        treeHash: expHash,
        recordedAt: String(stageEvidence.recordedAt || new Date(now()).toISOString())
      }
    };
  }

  function buildVerificationStages({ pyRes, contract, schemaDiff, officialTestsRes, isolatedGenRes, evidence = {}, targetRevision = '', treeHash = '' }) {
    const syntax = typeof execPythonCompile === 'function'
      ? {
          status: pyRes?.skipped ? 'skipped' : (pyRes?.ok ? 'passed' : 'failed'),
          detail: pyRes?.skipped
            ? 'Python 컴파일러 건너뜀 (Fast Track 차단: 구문 검증 passed 필수)'
            : (pyRes?.ok ? `Python 구문 검증 통과 (${pyRes.compiledCount || 0}개 파일)` : String(pyRes?.error || 'Python 구문 오류'))
        }
      : { status: 'skipped', detail: 'Python 컴파일러 미연결 (Fast Track 차단: 구문 검증 passed 필수)' };

    const incompatible = Boolean(schemaDiff?.removedNodeClass || schemaDiff?.removedInput || schemaDiff?.newRequiredInput);
    const nodeCompatibility = {
      status: contract?.ok && !incompatible ? 'passed' : 'failed',
      detail: !contract?.ok
        ? (contract?.errors?.join('; ') || '노드 계약 검증 실패')
        : (incompatible ? '기존 노드 클래스 또는 입력 규격과 호환되지 않음' : '노드 클래스 및 입력 규격 호환 확인'),
      externalImports: contract?.externalImports || [],
      schemaDiff
    };

    const recordedAt = new Date(now()).toISOString();
    let officialTests;
    if (officialTestsRes) {
      officialTests = officialTestsRes.ok
        ? {
            status: 'passed',
            detail: String(officialTestsRes.detail || officialTestsRes.summary || '공식 테스트 통과'),
            targetRevision: String(targetRevision || ''),
            treeHash: String(treeHash || ''),
            recordedAt
          }
        : {
            status: 'failed',
            detail: String(officialTestsRes.detail || officialTestsRes.summary || officialTestsRes.error || '공식 테스트 실패')
          };
    } else {
      const boundOfficial = validateBoundStageEvidence(evidence?.officialTests, evidence, targetRevision, treeHash, '공식 테스트');
      officialTests = boundOfficial
        ? boundOfficial.stage
        : {
            status: 'unverified',
            detail: '공식 테스트 미실행 (Fast Track 적용 전 대상 커밋·해시 검증 증거 필요)'
          };
    }

    let isolatedGeneration;
    if (isolatedGenRes) {
      isolatedGeneration = isolatedGenRes.ok
        ? {
            status: 'passed',
            detail: String(isolatedGenRes.detail || isolatedGenRes.summary || '격리 실생성 검증 통과'),
            targetRevision: String(targetRevision || ''),
            treeHash: String(treeHash || ''),
            recordedAt
          }
        : {
            status: 'failed',
            detail: String(isolatedGenRes.detail || isolatedGenRes.summary || isolatedGenRes.error || '격리 실생성 실패')
          };
    } else {
      const boundIsolated = validateBoundStageEvidence(evidence?.isolatedGeneration, evidence, targetRevision, treeHash, '격리 실생성');
      isolatedGeneration = boundIsolated
        ? boundIsolated.stage
        : {
            status: 'unverified',
            detail: '격리 실생성 미실행 (Fast Track 적용 전 대상 커밋·해시 검증 증거 필요)'
          };
    }

    return { syntax, nodeCompatibility, officialTests, isolatedGeneration };
  }

  function isFastTrackEligibleAndVerified({ classification, weightChanged, verification, targetRevision = '', treeHash = '' }) {
    const expRev = String(targetRevision || '').trim();
    const expHash = String(treeHash || '').trim();
    const officialBoundOk = !expRev || !expHash || (
      verification?.officialTests?.targetRevision === expRev
      && verification?.officialTests?.treeHash === expHash
    );
    const isolatedBoundOk = !expRev || !expHash || (
      verification?.isolatedGeneration?.targetRevision === expRev
      && verification?.isolatedGeneration?.treeHash === expHash
    );
    return Boolean(
      classification?.type === 'MINOR'
      && classification?.fastTrackEligible === true
      && !weightChanged
      && verification?.syntax?.status === 'passed'
      && verification?.nodeCompatibility?.status === 'passed'
      && verification?.officialTests?.status === 'passed'
      && officialBoundOk
      && verification?.isolatedGeneration?.status === 'passed'
      && isolatedBoundOk
    );
  }

  async function prepareUpdate(component, opts = {}) {
    if (activeMutation) {
      return { ok: false, error: `다른 업데이트/복구 작업(${activeMutation.action}:${activeMutation.component})이 진행 중이어서 후보 준비를 차단했습니다.` };
    }
    const cfg = COMPONENT_CONFIG[component];
    if (!cfg) return { ok: false, error: `지원하지 않는 컴포넌트입니다: ${component}` };
    const fetchFn = opts.fetchImpl || fetchImpl;
    const state = loadState();
    const targetRevision = String(opts.targetRevision || state.lastCheck?.components?.[component]?.latestRevision || '').trim();
    if (!/^[a-f0-9]{7,40}$/i.test(targetRevision)) {
      return { ok: false, error: '유효한 목표 커밋 리비전이 없습니다. 먼저 업데이트 확인을 실행해 주세요.' };
    }

    const commitRes = await fetchJsonWithEtag(`${GITHUB_API_BASE}/commits/${targetRevision}`, state, fetchFn);
    if (!commitRes.ok) return { ok: false, error: `대상 리비전 조회 실패: ${commitRes.error}` };
    const commitDate = commitRes.data?.commit?.committer?.date || commitRes.data?.commit?.author?.date || '';
    const commitTitle = String(commitRes.data?.commit?.message || '').split(/\r?\n/)[0] || '';
    const treeSha = commitRes.data?.commit?.tree?.sha;
    const treeRes = await fetchJsonWithEtag(`${GITHUB_API_BASE}/git/trees/${treeSha}?recursive=1`, state, fetchFn);
    if (!treeRes.ok) return { ok: false, error: `대상 파일 트리 조회 실패: ${treeRes.error}` };

    const items = (Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [])
      .filter(it => it.type === 'blob' && it.path.startsWith(cfg.repoPathPrefix));
    if (!items.length) return { ok: false, error: '대상 리비전에 해당 노드 파일이 없습니다.' };
    if (!/^[a-zA-Z0-9._-]+$/.test(String(targetRevision || ''))) {
      return { ok: false, error: '유효하지 않은 리비전 식별자입니다.' };
    }

    const stageDir = resolveInsideDir(path.join(stagedRoot, component), targetRevision);
    if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
    fs.mkdirSync(stageDir, { recursive: true });

    const stagedManifest = {
      component,
      targetRevision,
      commitDate,
      commitTitle,
      preparedAt: new Date(now()).toISOString(),
      files: {}
    };

    try {
      for (const item of items) {
        const rel = item.path.slice(cfg.repoPathPrefix.length);
        const rawUrl = `${GITHUB_RAW_BASE}/${targetRevision}/${item.path}`;
        const res = await fetchFn(rawUrl, { headers: { 'User-Agent': 'GemmaStudio-SnapRefSync/1.0' }, signal: AbortSignal.timeout(15000) });
        if (!res || !res.ok) {
          throw new Error(`파일 다운로드 실패 (${rel}: HTTP ${res?.status || 'ERR'})`);
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const actualBlob = gitBlobSha1(buf);
        if (actualBlob !== item.sha) {
          throw new Error(`후보 파일 무결성 검증 실패 (${rel}: expected ${item.sha}, got ${actualBlob})`);
        }
        const dest = resolveInsideDir(stageDir, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        stagedManifest.files[rel] = { blob: actualBlob, sha256: sha256(buf), size: buf.length };
      }

      const contract = verifyCandidateContract(component, stageDir, fs);
      if (!contract.ok) {
        throw new Error(`노드 계약 검증 실패: ${contract.errors.join('; ')}`);
      }
      let pyRes = null;
      if (typeof execPythonCompile === 'function') {
        pyRes = await execPythonCompile(stageDir);
        if (!pyRes || pyRes.ok !== true) {
          throw new Error(`Python 구문 검증 실패: ${pyRes?.error || 'compile failed'}`);
        }
      }

      const liveDir = path.join(customNodesRoot, cfg.nodeDirName);
      const currentScan = scanNodeDirectory(liveDir, fs, {
        ignoreSet: component === 'anima' ? ANIMA_EXTRA_DOCS : new Set()
      });
      const allRelPaths = [...new Set([...Object.keys(stagedManifest.files), ...Object.keys(currentScan.files)])].sort();
      const changedFiles = allRelPaths.filter(
        rel => !stagedManifest.files[rel] || !fileMatchesBlob(currentScan.files[rel], stagedManifest.files[rel].blob)
      );
      const schemaDiff = diffNodeSchemas(
        extractPythonNodeSchemas(liveDir, fs),
        extractPythonNodeSchemas(stageDir, fs)
      );
      const weightChanged = Boolean(opts.weightChanged || state.lastCheck?.components?.[component]?.weightUpdateAvailable);
      const classification = classifyUpdate({
        component,
        changedFiles,
        weightChanged,
        diffDetails: {
          ...schemaDiff,
          newThirdPartyImport: contract.externalImports.length > 0
        }
      });

      const testRunner = opts.execOfficialTests || config.execOfficialTests;
      const officialTestsRes = typeof testRunner === 'function'
        ? await testRunner(stageDir, { component, targetRevision, classification })
        : null;
      if (officialTestsRes && officialTestsRes.ok !== true) {
        throw new Error(`공식 테스트 실패: ${officialTestsRes.error || 'official tests failed'}`);
      }

      const genRunner = opts.execIsolatedGeneration || config.execIsolatedGeneration;
      const isolatedGenRes = typeof genRunner === 'function'
        ? await genRunner(stageDir, { component, targetRevision, classification })
        : null;
      if (isolatedGenRes && isolatedGenRes.ok !== true) {
        throw new Error(`격리 실생성 검증 실패: ${isolatedGenRes.error || 'isolated generation failed'}`);
      }

      const treeHash = computeTreeHash(stagedManifest.files);
      const verification = buildVerificationStages({
        pyRes,
        contract,
        schemaDiff,
        officialTestsRes,
        isolatedGenRes,
        evidence: opts.verificationEvidence,
        targetRevision,
        treeHash
      });
      const fastTrackReady = isFastTrackEligibleAndVerified({
        classification,
        weightChanged,
        verification,
        targetRevision,
        treeHash
      });

      recordVerifiedRevision(state, component, {
        revision: targetRevision,
        date: commitDate,
        label: commitTitle,
        blobs: stagedManifest.files
      });

      stagedManifest.treeHash = treeHash;
      stagedManifest.changedFiles = changedFiles;
      stagedManifest.weightChanged = weightChanged;
      stagedManifest.classification = classification;
      stagedManifest.contract = contract;
      stagedManifest.verification = verification;
      stagedManifest.fastTrackReady = fastTrackReady;
      stagedManifest.verified = true;
      fs.writeFileSync(path.join(stageDir, 'staged-manifest.json'), JSON.stringify(stagedManifest, null, 2), 'utf8');

      state.components[component] = state.components[component] || {};
      state.components[component].prepared = {
        targetRevision,
        commitDate,
        commitTitle,
        stageDir,
        treeHash: stagedManifest.treeHash,
        changedFiles,
        weightChanged,
        classification,
        verification,
        fastTrackReady,
        verified: true,
        preparedAt: stagedManifest.preparedAt
      };
      saveState(state);
      return { ok: true, component, prepared: state.components[component].prepared, status: getStatus() };
    } catch (err) {
      if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function recordVerificationEvidence(component, evidence = {}) {
    if (!COMPONENT_CONFIG[component]) return { ok: false, error: `지원하지 않는 컴포넌트입니다: ${component}` };
    const state = loadState();
    const prepared = state.components?.[component]?.prepared;
    if (!prepared || !prepared.stageDir || !fs.existsSync(prepared.stageDir)) {
      return { ok: false, error: '준비된 후보가 없습니다.' };
    }
    const manifestPath = path.join(prepared.stageDir, 'staged-manifest.json');
    if (!fs.existsSync(manifestPath)) {
      return { ok: false, error: '후보 매니페스트(staged-manifest.json)가 없어 검증 증거를 등록할 수 없습니다.' };
    }
    const stagedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (stagedManifest.targetRevision !== prepared.targetRevision || stagedManifest.treeHash !== prepared.treeHash) {
      return { ok: false, error: '준비 상태와 후보 매니페스트의 커밋/트리 해시가 일치하지 않습니다.' };
    }
    const nextVerification = { ...(prepared.verification || {}) };
    if (evidence.officialTests?.passed === true) {
      const boundOfficial = validateBoundStageEvidence(evidence.officialTests, evidence, prepared.targetRevision, prepared.treeHash, '공식 테스트');
      if (!boundOfficial || !boundOfficial.matched) {
        return { ok: false, error: '검증 증거는 준비된 후보의 targetRevision 및 treeHash와 정확히 일치해야 합니다 (공식 테스트).' };
      }
      nextVerification.officialTests = boundOfficial.stage;
    }
    if (evidence.isolatedGeneration?.passed === true) {
      const boundIsolated = validateBoundStageEvidence(evidence.isolatedGeneration, evidence, prepared.targetRevision, prepared.treeHash, '격리 실생성');
      if (!boundIsolated || !boundIsolated.matched) {
        return { ok: false, error: '검증 증거는 준비된 후보의 targetRevision 및 treeHash와 정확히 일치해야 합니다 (격리 실생성).' };
      }
      nextVerification.isolatedGeneration = boundIsolated.stage;
    }
    const fastTrackReady = isFastTrackEligibleAndVerified({
      classification: prepared.classification,
      weightChanged: prepared.weightChanged,
      verification: nextVerification,
      targetRevision: prepared.targetRevision,
      treeHash: prepared.treeHash
    });
    prepared.verification = nextVerification;
    prepared.fastTrackReady = fastTrackReady;
    stagedManifest.verification = nextVerification;
    stagedManifest.fastTrackReady = fastTrackReady;
    fs.writeFileSync(manifestPath, JSON.stringify(stagedManifest, null, 2), 'utf8');
    saveState(state);
    return { ok: true, prepared, status: getStatus() };
  }

  async function ensureQueueIdle() {
    if (typeof comfyControl.getQueue !== 'function') {
      return { idle: false, error: 'ComfyUI 대기열 조회 기능이 연결되지 않아 안전상 업데이트를 차단했습니다.' };
    }
    let q;
    try {
      q = await comfyControl.getQueue();
    } catch (err) {
      return { idle: false, error: `ComfyUI 대기열 조회 오류로 업데이트를 차단했습니다: ${err?.message || err}` };
    }
    if (!q || typeof q !== 'object' || q.ok !== true) {
      return { idle: false, error: `ComfyUI 대기열 상태를 확인할 수 없어 업데이트를 차단했습니다 (${q?.error || 'invalid response'}).` };
    }
    if (!Number.isInteger(q.running) || q.running < 0 || !Number.isInteger(q.pending) || q.pending < 0) {
      return { idle: false, error: 'ComfyUI 대기열 응답 형식이 올바르지 않아 업데이트를 차단했습니다.' };
    }
    if (q.running > 0 || q.pending > 0) {
      return {
        idle: false,
        running: q.running,
        pending: q.pending,
        error: `현재 이미지 생성 작업이 진행/대기 중입니다 (실행 ${q.running} · 대기 ${q.pending}). 대기열이 완전히 비어진 뒤 다시 시도해 주세요.`
      };
    }
    return { idle: true, comfyRunning: q.comfyRunning !== false };
  }

  function createComponentBackup(component) {
    const cfg = COMPONENT_CONFIG[component];
    const liveDir = path.join(customNodesRoot, cfg.nodeDirName);
    const scan = scanNodeDirectory(liveDir, fs, { ignoreSet: new Set() });
    const state = loadState();
    const extraRevs = Array.isArray(state.verifiedRevisions?.[component]) ? state.verifiedRevisions[component] : [];
    const match = matchInstalledRevision(component, scanNodeDirectory(liveDir, fs, {
      ignoreSet: component === 'anima' ? ANIMA_EXTRA_DOCS : new Set()
    }), extraRevs);
    const id = `${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${match.shortRevision || 'backup'}`;
    const dest = path.join(backupRoot, component, id);
    fs.mkdirSync(dest, { recursive: true });
    for (const [rel, meta] of Object.entries(scan.files)) {
      const srcFile = resolveInsideDir(liveDir, rel);
      const dstFile = resolveInsideDir(dest, rel);
      fs.mkdirSync(path.dirname(dstFile), { recursive: true });
      const buf = fs.readFileSync(srcFile);
      if (sha256(buf) !== meta.sha256) throw new Error(`백업 원본 해시 불일치: ${rel}`);
      fs.writeFileSync(dstFile, buf);
      if (sha256(fs.readFileSync(dstFile)) !== meta.sha256) throw new Error(`백업 사본 해시 검증 실패: ${rel}`);
    }
    const manifest = {
      id,
      component,
      revision: match.revision,
      shortRevision: match.shortRevision,
      status: match.status,
      treeHash: scan.treeHash,
      createdAt: new Date(now()).toISOString(),
      files: scan.files
    };
    fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    return manifest;
  }

  function replaceDirectoryFromFiles(liveDir, fileMap, sourceBaseDir, preservedExtras = null) {
    const fileEntries = Object.entries(fileMap || {});
    if (!fileEntries.length) {
      throw new Error('교체할 파일 목록이 비어 있습니다.');
    }
    const stagedReads = [];
    for (const [rel, meta] of fileEntries) {
      const src = resolveInsideDir(sourceBaseDir, rel);
      const dst = resolveInsideDir(liveDir, rel);
      const buf = fs.readFileSync(src);
      if (sha256(buf) !== meta.sha256) throw new Error(`적용 파일 해시 불일치: ${rel}`);
      stagedReads.push({ dst, buf });
    }
    const preserved = new Map();
    if (preservedExtras && fs.existsSync(liveDir)) {
      for (const name of preservedExtras) {
        const p = resolveInsideDir(liveDir, name);
        if (fs.existsSync(p) && fs.statSync(p).isFile()) {
          preserved.set(name, fs.readFileSync(p));
        }
      }
    }
    if (fs.existsSync(liveDir)) fs.rmSync(liveDir, { recursive: true, force: true });
    fs.mkdirSync(liveDir, { recursive: true });
    for (const { dst, buf } of stagedReads) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, buf);
    }
    for (const [name, buf] of preserved.entries()) {
      const dst = resolveInsideDir(liveDir, name);
      if (!fs.existsSync(dst)) fs.writeFileSync(dst, buf);
    }
  }

  async function applyPreparedUpdate(component, opts = {}) {
    if (opts.confirmApply !== true) {
      return { ok: false, error: '무인 자동 반영은 비활성화되어 있습니다. 명시적 적용 승인이 필요합니다.' };
    }
    if (activeMutation) {
      return { ok: false, error: `다른 업데이트/복구 작업(${activeMutation.action}:${activeMutation.component})이 진행 중이어서 적용을 차단했습니다.` };
    }
    const cfg = COMPONENT_CONFIG[component];
    if (!cfg) return { ok: false, error: `지원하지 않는 컴포넌트입니다: ${component}` };
    if (opts.verificationEvidence) {
      const evRes = recordVerificationEvidence(component, opts.verificationEvidence);
      if (!evRes.ok) return evRes;
    }
    const state = loadState();
    const prepared = state.components?.[component]?.prepared;
    if (!prepared || !prepared.verified || !fs.existsSync(prepared.stageDir)) {
      return { ok: false, error: '준비 및 검증이 완료된 후보가 없습니다. 먼저 후보를 준비해 주세요.' };
    }
    const clsType = prepared.classification?.type;
    if (clsType === 'DOCS') {
      return { ok: false, error: 'DOCS 등급(문서·예제 변경)은 노드 교체가 불필요하므로 Fast Track에서 제외됩니다.' };
    }
    if (clsType === 'FEATURE') {
      return { ok: false, error: 'FEATURE 등급은 별도 기능 감사 대상이므로 Fast Track으로 자동 적용할 수 없습니다.' };
    }
    if (clsType === 'MAJOR' || prepared.weightChanged) {
      return { ok: false, error: 'MAJOR 또는 가중치 변경은 마이너 Fast Track으로 자동 적용할 수 없습니다. 별도 전체 감사가 필요합니다.' };
    }
    if (clsType !== 'MINOR' || prepared.classification?.fastTrackEligible !== true) {
      return { ok: false, error: `MINOR 등급만 Fast Track 적용이 허용됩니다 (현재: ${clsType || 'UNKNOWN'}).` };
    }
    const verification = prepared.verification || {};
    if (verification.syntax?.status !== 'passed' || verification.nodeCompatibility?.status !== 'passed') {
      return { ok: false, error: `구문 검증(passed 필수, 현재: ${verification.syntax?.status || 'unknown'}) 또는 노드 호환성 검증을 통과하지 못했습니다.` };
    }
    const manifestPath = path.join(prepared.stageDir, 'staged-manifest.json');
    if (!fs.existsSync(manifestPath)) {
      return { ok: false, error: '후보 매니페스트가 손상되었습니다.' };
    }
    const stagedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (stagedManifest.targetRevision !== prepared.targetRevision || stagedManifest.treeHash !== prepared.treeHash) {
      return { ok: false, error: '준비된 후보와 스테이징 매니페스트의 커밋/해시가 일치하지 않습니다.' };
    }
    if (
      verification.officialTests?.status !== 'passed'
      || verification.officialTests?.targetRevision !== stagedManifest.targetRevision
      || verification.officialTests?.treeHash !== stagedManifest.treeHash
      || verification.isolatedGeneration?.status !== 'passed'
      || verification.isolatedGeneration?.targetRevision !== stagedManifest.targetRevision
      || verification.isolatedGeneration?.treeHash !== stagedManifest.treeHash
    ) {
      return { ok: false, error: '대상 커밋 및 후보 파일 해시에 연결된 공식 테스트·격리 실생성 검증 증거가 없어 Fast Track 적용을 차단했습니다.' };
    }
    for (const [rel, meta] of Object.entries(stagedManifest.files || {})) {
      const stagedFile = resolveInsideDir(prepared.stageDir, rel);
      if (!fs.existsSync(stagedFile) || sha256(fs.readFileSync(stagedFile)) !== meta?.sha256) {
        return { ok: false, error: `검증 후 후보 파일(${rel})이 변경되거나 누락되어 적용을 차단했습니다.` };
      }
    }

    activeMutation = { action: 'apply', component, startedAt: new Date(now()).toISOString() };
    let queueCheck;
    let backup;
    try {
      queueCheck = await ensureQueueIdle();
      if (!queueCheck.idle) return { ok: false, error: queueCheck.error };

      try {
        backup = createComponentBackup(component);
      } catch (err) {
        return { ok: false, error: `백업 생성 실패로 업데이트를 중단했습니다: ${err?.message || err}` };
      }

      const liveDir = path.join(customNodesRoot, cfg.nodeDirName);
      try {
        replaceDirectoryFromFiles(
          liveDir,
          stagedManifest.files,
          prepared.stageDir,
          component === 'anima' ? ANIMA_EXTRA_DOCS : null
        );
        let objectInfoVerified = false;
        let deferredObjectInfoCheck = false;
        if (typeof comfyControl.restartAndInspect === 'function') {
          const restarted = await comfyControl.restartAndInspect(component);
          if (!restarted || restarted.ok !== true) {
            throw new Error(restarted?.error || 'ComfyUI 재시작 실패');
          }
          if (restarted.skippedRestart === true) {
            const confirmedStopped = restarted.comfyConfirmedStopped === true || queueCheck?.comfyRunning === false;
            if (!confirmedStopped) {
              throw new Error('ComfyUI가 확실하게 종료된 상태가 확인되지 않아 오프라인 패치를 차단했습니다.');
            }
            deferredObjectInfoCheck = true;
          } else {
            const oiCheck = verifyComfyObjectInfo(component, restarted.objectInfo, opts.adapterName || '');
            if (!oiCheck.ok) {
              throw new Error(`/object_info 규격 불일치: ${oiCheck.error}`);
            }
            objectInfoVerified = true;
          }
        }

        const nextState = loadState();
        recordVerifiedRevision(nextState, component, {
          revision: stagedManifest.targetRevision,
          date: stagedManifest.commitDate,
          label: stagedManifest.commitTitle,
          blobs: stagedManifest.files
        });
        nextState.components[component] = nextState.components[component] || {};
        nextState.components[component].prepared = null;
        nextState.components[component].lastVerificationResult = {
          ok: true,
          revision: stagedManifest.targetRevision,
          treeHash: stagedManifest.treeHash,
          verifiedAt: new Date(now()).toISOString(),
          backupId: backup.id,
          verification: stagedManifest.verification || verification,
          objectInfoVerified,
          deferredUntilComfyStart: deferredObjectInfoCheck
        };
        saveState(nextState);
        return {
          ok: true,
          appliedRevision: stagedManifest.targetRevision,
          backupId: backup.id,
          verification: stagedManifest.verification || verification,
          objectInfoVerified,
          deferredObjectInfoCheck,
          status: getStatus()
        };
      } catch (err) {
        const rb = await rollbackComponent(component, backup.id, {
          skipQueueCheck: true,
          _internalRollback: true,
          _comfyConfirmedStopped: queueCheck?.comfyRunning === false
        });
        return {
          ok: false,
          rolledBack: rb.ok,
          backupId: backup.id,
          error: err?.message || String(err),
          rollbackError: rb.ok ? '' : rb.error,
          status: getStatus()
        };
      }
    } finally {
      activeMutation = null;
    }
  }

  async function rollbackComponent(component, backupId = '', opts = {}) {
    if (!opts._internalRollback && activeMutation) {
      return { ok: false, error: `다른 업데이트/복구 작업(${activeMutation.action}:${activeMutation.component})이 진행 중이어서 롤백을 차단했습니다.` };
    }
    const cfg = COMPONENT_CONFIG[component];
    if (!cfg) return { ok: false, error: `지원하지 않는 컴포넌트입니다: ${component}` };
    const backups = listBackups(component);
    const target = backupId ? backups.find(b => b.id === backupId) : backups[0];
    if (!target) {
      return { ok: false, error: '복구 가능한 백업 지점을 찾지 못했습니다.' };
    }
    const targetFiles = target.files && typeof target.files === 'object' && !Array.isArray(target.files) ? target.files : null;
    const fileEntries = targetFiles ? Object.entries(targetFiles) : [];
    if (!fileEntries.length || !Object.prototype.hasOwnProperty.call(targetFiles, '__init__.py')) {
      return { ok: false, error: '백업 매니페스트가 비어 있거나 필수 파일(__init__.py)이 누락되었습니다.' };
    }
    const backupDir = resolveInsideDir(path.join(backupRoot, component), target.id);
    try {
      for (const [rel, meta] of fileEntries) {
        const f = resolveInsideDir(backupDir, rel);
        if (!fs.existsSync(f)) return { ok: false, error: `백업 파일 누락: ${rel}` };
        if (sha256(fs.readFileSync(f)) !== meta?.sha256) return { ok: false, error: `백업 파일 무결성 오류: ${rel}` };
      }
    } catch (err) {
      return { ok: false, error: err?.message || '백업 경로 검증 실패' };
    }

    const ownsMutex = !opts._internalRollback;
    if (ownsMutex) {
      activeMutation = { action: 'rollback', component, startedAt: new Date(now()).toISOString() };
    }
    try {
      let queueCheck = { idle: true, comfyRunning: opts._comfyConfirmedStopped !== true };
      if (!opts.skipQueueCheck) {
        queueCheck = await ensureQueueIdle();
        if (!queueCheck.idle) return { ok: false, error: queueCheck.error };
      }

      const liveDir = path.join(customNodesRoot, cfg.nodeDirName);
      replaceDirectoryFromFiles(liveDir, targetFiles, backupDir, null);
      let objectInfoVerified = false;
      let deferredObjectInfoCheck = false;
      if (typeof comfyControl.restartAndInspect === 'function') {
        const restarted = await comfyControl.restartAndInspect(component);
        if (!restarted || restarted.ok !== true) {
          return { ok: false, error: `복구 후 ComfyUI 재시작 실패: ${restarted?.error || 'unknown'}` };
        }
        if (restarted.skippedRestart === true) {
          const confirmedStopped = restarted.comfyConfirmedStopped === true || queueCheck?.comfyRunning === false || opts._comfyConfirmedStopped === true;
          if (!confirmedStopped) {
            return { ok: false, error: 'ComfyUI가 확실하게 종료된 상태가 확인되지 않아 오프라인 복구를 차단했습니다.' };
          }
          deferredObjectInfoCheck = true;
        } else {
          const oiCheck = verifyComfyObjectInfo(component, restarted.objectInfo, '');
          if (!oiCheck.ok) {
            return { ok: false, error: `복구 후 /object_info 검증 실패: ${oiCheck.error}` };
          }
          objectInfoVerified = true;
        }
      }

      const state = loadState();
      state.components[component] = state.components[component] || {};
      state.components[component].lastVerificationResult = {
        ok: true,
        rolledBack: true,
        revision: target.revision,
        treeHash: target.treeHash,
        verifiedAt: new Date(now()).toISOString(),
        restoredFromBackup: target.id,
        objectInfoVerified,
        deferredUntilComfyStart: deferredObjectInfoCheck
      };
      saveState(state);
      return {
        ok: true,
        restoredBackupId: target.id,
        restoredRevision: target.revision,
        objectInfoVerified,
        deferredObjectInfoCheck,
        status: getStatus()
      };
    } finally {
      if (ownsMutex) activeMutation = null;
    }
  }

  function getPendingDeferredComponents() {
    const state = loadState();
    const pending = [];
    for (const component of Object.keys(COMPONENT_CONFIG)) {
      const last = state.components?.[component]?.lastVerificationResult;
      if (last && last.deferredUntilComfyStart === true && last.objectInfoVerified === false) {
        pending.push({
          component,
          revision: String(last.revision || ''),
          backupId: String(last.backupId || last.restoredFromBackup || ''),
          rolledBack: Boolean(last.rolledBack),
          verifiedAt: String(last.verifiedAt || '')
        });
      }
    }
    return pending;
  }

  async function verifyDeferredOnStartup(objectInfo, opts = {}) {
    const pending = getPendingDeferredComponents();
    if (!pending.length) {
      return { ok: true, verified: [], status: getStatus() };
    }
    const verified = [];
    for (const item of pending) {
      const adapterName = opts?.adapters?.[item.component] || '';
      const oiCheck = verifyComfyObjectInfo(item.component, objectInfo, adapterName);
      if (oiCheck.ok) {
        const state = loadState();
        const prev = state.components?.[item.component]?.lastVerificationResult || {};
        state.components[item.component] = state.components[item.component] || {};
        state.components[item.component].lastVerificationResult = {
          ...prev,
          ok: true,
          objectInfoVerified: true,
          deferredUntilComfyStart: false,
          verifiedAt: new Date(now()).toISOString()
        };
        saveState(state);
        verified.push(item.component);
        continue;
      }

      // Clear deferred flag before rollback so any ComfyUI restart triggered by rollback
      // does not re-enter startup verification for the same failing revision.
      const preRbState = loadState();
      if (preRbState.components?.[item.component]?.lastVerificationResult) {
        preRbState.components[item.component].lastVerificationResult.deferredUntilComfyStart = false;
        saveState(preRbState);
      }
      const rb = await rollbackComponent(item.component, item.backupId || '', { skipQueueCheck: true, _internalRollback: true });
      return {
        ok: false,
        failedComponent: item.component,
        error: `/object_info 기동 검증 실패: ${oiCheck.error}`,
        rolledBack: rb.ok,
        rollbackError: rb.ok ? '' : (rb.error || '롤백 실패'),
        restoredBackupId: rb.ok ? rb.restoredBackupId : '',
        status: getStatus()
      };
    }
    return { ok: true, verified, status: getStatus() };
  }

  function getWorkflowCatalog(env = {}) {
    const state = loadState();
    return {
      animaRevision: state.workflowCatalog?.anima?.revision || SnapRefWorkflows.ANIMA_WORKFLOW_REVISION,
      mossRevision: state.workflowCatalog?.moss?.revision || SnapRefWorkflows.MOSS_WORKFLOW_REVISION,
      lastVerifiedDate: SnapRefWorkflows.LAST_VERIFIED_DATE,
      workflows: SnapRefWorkflows.listWorkflows(env, state)
    };
  }

  function verifyWorkflowCompatibility(workflowId, { hash = '', status = 'FULL', note = '' } = {}) {
    if (!workflowId || typeof workflowId !== 'string') return { ok: false, error: '유효한 워크플로우 ID가 필요합니다.' };
    if (!SnapRefWorkflows.SUPPORT_STATUSES.includes(status) || status === 'UNVERIFIED') {
      return { ok: false, error: '호환성 검증 상태는 FULL/PARTIAL/UNSUPPORTED/NOT APPLICABLE 중 하나여야 합니다.' };
    }
    if (!hash || typeof hash !== 'string') return { ok: false, error: '검증 대상 워크플로우 해시가 필요합니다.' };
    const state = loadState();
    state.verifiedWorkflowHashes = state.verifiedWorkflowHashes || {};
    state.verifiedWorkflowHashes[workflowId] = {
      hash: String(hash),
      status,
      verifiedAt: new Date(now()).toISOString(),
      note: String(note || '')
    };
    saveState(state);
    return { ok: true, verified: state.verifiedWorkflowHashes[workflowId], catalog: getWorkflowCatalog({}) };
  }

  return {
    getStatus,
    inspectComponent,
    checkForUpdates,
    prepareUpdate,
    recordVerificationEvidence,
    applyPreparedUpdate,
    rollbackComponent,
    getPendingDeferredComponents,
    verifyDeferredOnStartup,
    getWorkflowCatalog,
    verifyWorkflowCompatibility,
    isMutationInProgress,
    getActiveMutation,
    listBackups
  };
}

function compareSemver(a, b) {
  const pa = String(a || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

module.exports = {
  KNOWN_REVISIONS,
  COMPONENT_CONFIG,
  gitBlobSha1,
  sha256,
  computeTreeHash,
  resolveInsideDir,
  scanNodeDirectory,
  matchInstalledRevision,
  classifyUpdate,
  scanPythonImports,
  extractPythonNodeSchemas,
  diffNodeSchemas,
  verifyCandidateContract,
  verifyComfyObjectInfo,
  createSnapRefSync
};
