'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');

// Staged upstream candidates live at <repo>/deploy/snapref-candidates when the suite runs from the
// repository (asar_live/tests/prompt). A standalone package checkout has no repo root next to it,
// so fall back to the identical copy kept in tests/prompt/fixtures/snapref-candidates.
function snapRefCandidatesDir() {
  const candidates = [
    process.env.GS_SNAPREF_CANDIDATES_DIR,
    path.join(path.resolve(root, '..'), 'deploy', 'snapref-candidates'),
    path.join(__dirname, 'fixtures', 'snapref-candidates')
  ].filter(Boolean);
  return candidates.find(dir => fs.existsSync(path.join(dir, 'candidate-manifest.json'))) || candidates[candidates.length - 1];
}

const SnapRefSync = require(path.join(srcDir, 'snapref-sync.js'));
const SnapRefWorkflows = require(path.join(srcDir, 'snapref-workflows.js'));
const MetadataParse = require(path.join(srcDir, 'metadata-parse.js'));
const ModelPresets = require(path.join(srcDir, 'model-presets.js'));

const ANIMA_BASELINE_SHA = 'a8e5b05e19408e40054068c4eca46d623b4fbeb4';
const ANIMA_LATEST_SHA = 'faabbf73fc62a34d56dc89b22f9af5d93e342b18';
const MOSS_BASE_SHA = '0e54128be708ce7a7450df55e9554f631c7c2c5c';
const MOSS_PR10_SHA = 'a2980cf5490705b1b1edbdc24f215a8cc88994fd';

function gitBlob(buf) {
  return SnapRefSync.gitBlobSha1(Buffer.isBuffer(buf) ? buf : Buffer.from(buf, 'utf8'));
}

function makeFixtureRepoFiles() {
  const animaBase = {
    '__init__.py': Buffer.from('class SnapRef:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"required": {"model": ("MODEL",), "clip": ("CLIP",), "vae": ("VAE",), "image": ("IMAGE",), "adapter": (["a"],), "mode": (["cs"],)}, "optional": {"two_characters": ("BOOLEAN", {"default": False})}}\n'),
    'adapter_info.py': Buffer.from('# adapter_info\n'),
    'mix.py': Buffer.from('class SnapRefMixSockets:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"required": {"model": ("MODEL",)}, "optional": {"two_characters": ("BOOLEAN", {"default": False})}}\n'),
    'mix_attention.py': Buffer.from('# mix_attention\n'),
    'mix_rules.py': Buffer.from('# mix_rules\n'),
    'simple.py': Buffer.from('MAX_REFERENCES = 8\nclass SnapRefSimple:\n    @classmethod\n    def INPUT_TYPES(cls):\n        opt = {}\n        opt["mix_roles"] = ("STRING", {"default": ""})\n        opt["two_characters"] = ("BOOLEAN", {"default": False})\n        return {"required": {"model": ("MODEL",)}, "optional": opt}\n'),
    'web/snapref.js': Buffer.from('// snapref ui v3\n')
  };
  const animaNew = {
    ...animaBase,
    '__init__.py': Buffer.from(animaBase['__init__.py'].toString('utf8') + '# pr12 runtime optimization\n'),
    'web/snapref.js': Buffer.from('// snapref ui v3 + pr13\n')
  };
  const mossBase = {
    '__init__.py': Buffer.from('from .nodes import SnapRefMoss, SnapRefMossAdvanced\n'),
    'nodes.py': Buffer.from('class SnapRefMoss:\n    pass\nclass SnapRefMossAdvanced:\n    pass\n'),
    'core/compat.py': Buffer.from('# compat 0e54128b\n'),
    'README.md': Buffer.from('# moss readme\n')
  };
  const mossNew = {
    ...mossBase,
    'core/compat.py': Buffer.from('# compat a2980cf5 PR #10\n'),
    'README.md': Buffer.from('# moss readme updated PR #10\n')
  };
  return { animaBase, animaNew, mossBase, mossNew };
}

function writeFiles(baseDir, map) {
  for (const [rel, buf] of Object.entries(map)) {
    const full = path.join(baseDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
  }
}

function createTempEnv() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-snapref-sync-'));
  const customNodesRoot = path.join(tmp, 'custom_nodes');
  const modelsRoot = path.join(tmp, 'models');
  const dataDir = path.join(tmp, 'data');
  const backupRoot = path.join(tmp, 'backups');
  fs.mkdirSync(path.join(customNodesRoot, 'snapref'), { recursive: true });
  fs.mkdirSync(path.join(customNodesRoot, 'snapref_moss'), { recursive: true });
  fs.mkdirSync(path.join(modelsRoot, 'loras'), { recursive: true });
  fs.mkdirSync(path.join(modelsRoot, 'snapref_moss'), { recursive: true });
  fs.mkdirSync(path.join(modelsRoot, 'diffusion_models'), { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(modelsRoot, 'loras', 'snapref_v3.safetensors'), Buffer.from('anima-v3-weight'));
  fs.writeFileSync(path.join(modelsRoot, 'snapref_moss', 'snapref_moss_v1_pre1.safetensors'), Buffer.from('moss-pre1-weight'));
  return { tmp, customNodesRoot, modelsRoot, dataDir, backupRoot };
}

function makeMockFetch(spec) {
  const animaWeightSha = crypto.createHash('sha256').update(Buffer.from('anima-v3-weight')).digest('hex');
  const mossWeightSha = crypto.createHash('sha256').update(Buffer.from('moss-pre1-weight')).digest('hex');
  const buildHfAnimaTree = () => [
    { type: 'file', path: 'snapref_v3.safetensors', lfs: { oid: spec.animaWeightSha || animaWeightSha } },
    { type: 'directory', path: 'workflows', oid: spec.animaWorkflowOid || '5d7a2665791af2f39f62e8962623442bfd32576a' },
    ...SnapRefWorkflows.OFFICIAL_WORKFLOWS
      .filter(w => w.component === 'anima')
      .map(w => ({ type: 'file', path: `workflows/${w.filename}`, oid: (spec.workflowOids && spec.workflowOids[w.filename]) || w.pinnedHash })),
    ...(spec.extraAnimaWorkflows || [])
  ];
  const hfMossTree = [
    { type: 'file', path: 'snapref_moss_v1_pre1.safetensors', lfs: { oid: spec.mossWeightSha || mossWeightSha } }
  ];

  const jsonRes = (body, headers = {}, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: k => headers[k.toLowerCase()] ?? null },
    async json() { return body; },
    async arrayBuffer() { return Buffer.from(JSON.stringify(body)); }
  });

  return async (url, init = {}) => {
    if (spec.networkError) throw new Error('ECONNREFUSED');
    if (spec.rateLimit && url.includes('api.github.com')) {
      return jsonRes({ message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1893456000' }, 403);
    }
    const ifNoneMatch = init?.headers?.['If-None-Match'];
    if (spec.etag && ifNoneMatch && ifNoneMatch === spec.etag) {
      return { ok: false, status: 304, headers: { get: k => (k.toLowerCase() === 'etag' ? spec.etag : null) } };
    }
    const etagHdr = spec.etag ? { etag: spec.etag, 'x-ratelimit-remaining': '55' } : { 'x-ratelimit-remaining': '55' };

    if (url.includes('/commits?path=comfyui_nodes%2Fsnapref_moss')) {
      return jsonRes(spec.mossCommits, etagHdr);
    }
    if (url.includes('/commits?path=comfyui_nodes%2Fsnapref')) {
      return jsonRes(spec.animaCommits, etagHdr);
    }
    if (url.includes('/commits?per_page=3')) {
      return jsonRes([{ sha: spec.headSha || ANIMA_LATEST_SHA }], etagHdr);
    }
    if (url.includes('/commits/')) {
      const sha = url.split('/commits/')[1].split('?')[0];
      return jsonRes({ sha, commit: { tree: { sha: `tree-${sha}` } } }, etagHdr);
    }
    if (url.includes('/git/trees/')) {
      const tsha = url.split('/git/trees/')[1].split('?')[0];
      const files = spec.trees[tsha] || [];
      return jsonRes({ tree: files }, etagHdr);
    }
    if (url.includes('raw.githubusercontent.com/ArcAnima/SnapRef/')) {
      const m = /ArcAnima\/SnapRef\/([^/]+)\/(.+)$/.exec(url);
      const rev = m[1];
      const relPath = m[2];
      const buf = spec.raw?.[rev]?.[relPath];
      if (!buf) return { ok: false, status: 404, headers: { get: () => null } };
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        async arrayBuffer() { return buf; }
      };
    }
    if (url.includes('huggingface.co/api/models/0ppxnhximxr/snapref-v3')) {
      return jsonRes(buildHfAnimaTree());
    }
    if (url.includes('huggingface.co/api/models/0ppxnhximxr/SnapRef-Moss-PRE1')) {
      return jsonRes(hfMossTree);
    }
    return { ok: false, status: 404, headers: { get: () => null } };
  };
}

function buildTreeItems(prefix, fileMap) {
  return Object.entries(fileMap).map(([rel, buf]) => ({
    type: 'blob',
    path: `${prefix}${rel}`,
    sha: gitBlob(buf)
  }));
}

test('Section 21: Independent Anima/MOSS change, repo HEAD unchanged guard, partial-patch, weight/workflow change, and error states', async () => {
  const env = createTempEnv();
  try {
    const fx = makeFixtureRepoFiles();
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const treeItemsBase = [
      ...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase),
      ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)
    ];
    const treeItemsAnimaNew = [
      ...buildTreeItems('comfyui_nodes/snapref/', fx.animaNew),
      ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)
    ];
    const treeItemsMossNew = [
      ...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase),
      ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossNew)
    ];

    // 1. Anima-only change (MOSS unchanged even when repo HEAD moves)
    const sync1 = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: makeMockFetch({
        headSha: 'dddddddddddddddddddddddddddddddddddddddd',
        animaCommits: [{ sha: '11111111', commit: { committer: { date: '2026-12-13T00:00:00Z' }, tree: { sha: 'tAnima' }, message: 'Anima opt' } }],
        mossCommits: [{ sha: '22222222', commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'MOSS old' } }],
        trees: { tAnima: treeItemsAnimaNew, tBase: treeItemsBase }
      })
    });
    const r1 = await sync1.checkForUpdates();
    assert.equal(r1.ok, true);
    assert.equal(r1.status.anima.updateAvailable, true);
    assert.equal(r1.status.moss.updateAvailable, false);
    assert.equal(r1.status.moss.upstreamReason, 'component_files_unchanged');

    // 2. MOSS-only change
    const sync2 = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: makeMockFetch({
        headSha: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        animaCommits: [{ sha: '11111111', commit: { committer: { date: '2026-12-12T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'Anima same' } }],
        mossCommits: [{ sha: '33333333', commit: { committer: { date: '2026-12-13T00:00:00Z' }, tree: { sha: 'tMoss' }, message: 'MOSS fix' } }],
        trees: { tBase: treeItemsBase, tMoss: treeItemsMossNew }
      })
    });
    const r2 = await sync2.checkForUpdates();
    assert.equal(r2.status.anima.updateAvailable, false);
    assert.equal(r2.status.moss.updateAvailable, true);

    // 3. Repo HEAD changed (e.g. root README only) while component files are identical -> no update recommended
    const sync3 = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: makeMockFetch({
        headSha: 'ffffffffffffffffffffffffffffffffffffffff',
        animaCommits: [{ sha: '11111111', commit: { committer: { date: '2026-12-12T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'Anima same' } }],
        mossCommits: [{ sha: '22222222', commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'MOSS same' } }],
        trees: { tBase: treeItemsBase }
      })
    });
    const r3 = await sync3.checkForUpdates();
    assert.equal(r3.status.anima.updateAvailable, false);
    assert.equal(r3.status.moss.updateAvailable, false);

    // 4. Weight-only and Workflow-only detection
    const sync4 = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: makeMockFetch({
        animaCommits: [{ sha: '11111111', commit: { committer: { date: '2026-12-12T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'same' } }],
        mossCommits: [{ sha: '22222222', commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'same' } }],
        trees: { tBase: treeItemsBase },
        animaWeightSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        animaWorkflowOid: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
      })
    });
    const r4 = await sync4.checkForUpdates();
    assert.equal(r4.status.anima.weightUpdateAvailable, true);
    assert.equal(r4.status.anima.workflowUpdateAvailable, true);
    assert.equal(r4.status.anima.classification.type, 'MAJOR');

    // 5. Network error & rate limit clearly distinguished from up-to-date
    const syncNetErr = SnapRefSync.createSnapRefSync({ ...env, fetchImpl: makeMockFetch({ networkError: true }) });
    const rNet = await syncNetErr.checkForUpdates();
    assert.equal(rNet.ok, false);
    assert.equal(rNet.checkStatus, 'network_error');

    const syncRl = SnapRefSync.createSnapRefSync({ ...env, fetchImpl: makeMockFetch({ rateLimit: true }) });
    const rRl = await syncRl.checkForUpdates();
    assert.equal(rRl.ok, false);
    assert.equal(rRl.checkStatus, 'rate_limited');
    assert.equal(rRl.status.rateLimit.remaining, 0);

    // 6. ETag 304 cache hit reuses cached payload
    let calls = 0;
    const baseEtagFetch = makeMockFetch({
      etag: '"etag-v1"',
      animaCommits: [{ sha: '11111111', commit: { committer: { date: '2026-12-12T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'same' } }],
      mossCommits: [{ sha: '22222222', commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'same' } }],
      trees: { tBase: treeItemsBase }
    });
    const syncEtag = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: async (u, i) => { calls += 1; return baseEtagFetch(u, i); }
    });
    await syncEtag.checkForUpdates();
    const callsAfterFirst = calls;
    const r304 = await syncEtag.checkForUpdates();
    assert.equal(r304.ok, true, `r304 failed: ${JSON.stringify(r304)}`);
    assert.ok(calls > callsAfterFirst);
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('Section 9 & 16: Real pinned revision & partial-patch detection + DOCS/MINOR/FEATURE/MAJOR classifier', () => {
  const env = createTempEnv();
  try {
    // Hermetic partial-patch check (0e54128b base with core/compat.py upgraded to a2980cf5)
    const mossRevPr10 = SnapRefSync.KNOWN_REVISIONS.moss[0];
    const mossRevBase = SnapRefSync.KNOWN_REVISIONS.moss[1];
    assert.equal(mossRevPr10.revision, MOSS_PR10_SHA);
    assert.equal(mossRevBase.revision, MOSS_BASE_SHA);
    const partialScanFiles = {};
    for (const [rel, blob] of Object.entries(mossRevBase.blobs)) {
      partialScanFiles[rel] = { blob, blobLf: blob };
    }
    partialScanFiles['core/compat.py'] = {
      blob: mossRevPr10.blobs['core/compat.py'],
      blobLf: mossRevPr10.blobs['core/compat.py']
    };
    const partialMatch = SnapRefSync.matchInstalledRevision('moss', { exists: true, files: partialScanFiles, extraFiles: {} });
    assert.equal(partialMatch.status, 'partial-patch');
    assert.equal(partialMatch.baseRevision, MOSS_BASE_SHA);
    assert.ok(partialMatch.partiallyPatchedFiles.includes('core/compat.py'));

    // Hermetic CRLF-normalization check against staged MOSS a2980cf5 candidate
    const stagedMoss = path.join(snapRefCandidatesDir(), 'moss-a2980cf5');
    const mossDir = path.join(env.customNodesRoot, 'snapref_moss');
    fs.cpSync(stagedMoss, mossDir, {
      recursive: true,
      filter: src => !src.includes('__pycache__') && !src.includes('.pytest_cache')
    });
    const rtPath = path.join(mossDir, 'core', 'runtime.py');
    const rtRaw = fs.readFileSync(rtPath, 'utf8');
    fs.writeFileSync(rtPath, rtRaw.replace(/\r?\n/g, '\r\n'), 'utf8');
    const sync = SnapRefSync.createSnapRefSync(env);
    const mossInfo = sync.inspectComponent('moss');
    assert.equal(mossInfo.versionMatrix.installIntegrityStatus, 'exact');
    assert.equal(mossInfo.versionMatrix.installedNodeRevision, MOSS_PR10_SHA);

    // Classifier tests
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', changedFiles: ['README.md', 'figures/hero.jpg'] }).type, 'DOCS');
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', changedFiles: ['__init__.py', 'web/snapref.js'] }).type, 'MINOR');
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', changedFiles: ['__init__.py'], diffDetails: { newOptionalInput: true } }).type, 'FEATURE');
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', changedFiles: ['__init__.py'], diffDetails: { newRequiredInput: true } }).type, 'MAJOR');
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', changedFiles: ['__init__.py'], diffDetails: { newThirdPartyImport: true } }).type, 'MAJOR');
    assert.equal(SnapRefSync.classifyUpdate({ component: 'anima', uncertain: true }).type, 'MAJOR');
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('Section 17, 18 & 21: Corrupted candidate rejection, active queue block, Fast Track apply, /object_info mismatch auto-rollback, and manual rollback', async () => {
  const env = createTempEnv();
  try {
    const fx = makeFixtureRepoFiles();
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);

    const treeItemsNew = buildTreeItems('comfyui_nodes/snapref/', fx.animaNew);
    const rawNew = {};
    for (const [k, v] of Object.entries(fx.animaNew)) rawNew[`comfyui_nodes/snapref/${k}`] = v;

    // 1. Corrupted candidate blob rejected
    const badRaw = { ...rawNew, 'comfyui_nodes/snapref/mix.py': Buffer.from('# CORRUPTED') };
    const syncBad = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: makeMockFetch({
        animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-12T15:27:44Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'PR 12+13' } }],
        mossCommits: [{ sha: MOSS_PR10_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'moss' } }],
        trees: { [`tree-${ANIMA_LATEST_SHA}`]: treeItemsNew },
        raw: { [ANIMA_LATEST_SHA]: badRaw }
      })
    });
    const badPrep = await syncBad.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(badPrep.ok, false);
    assert.match(badPrep.error, /무결성 검증 실패/);

    // 2. Valid candidate prepare + queue busy block
    let queueBusy = true;
    let returnBadObjectInfo = false;
    const validFetch = makeMockFetch({
      animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-12T15:27:44Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'PR 12+13' } }],
      mossCommits: [{ sha: MOSS_PR10_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'moss' } }],
      trees: { [`tree-${ANIMA_LATEST_SHA}`]: treeItemsNew },
      raw: { [ANIMA_LATEST_SHA]: rawNew }
    });
    const validObjectInfo = {
      SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
      SnapRefMixSockets: { input: { required: {} } },
      SnapRefSimple: {
        input: {
          required: {
            model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
            adapter: [['snapref_v3.safetensors']],
            reference: [['a.png']],
            mode: [['Character & Style', 'Character', 'Style', 'Mix']],
            strength: ['FLOAT'], fidelity: ['FLOAT']
          },
          optional: {
            mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
            ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
          }
        }
      }
    };

    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl: validFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, running: queueBusy ? 1 : 0, pending: 0 }),
        restartAndInspect: async () => {
          const isCandidate = fs.readFileSync(path.join(env.customNodesRoot, 'snapref', '__init__.py'), 'utf8').includes('pr12 runtime optimization');
          return {
            ok: true,
            objectInfo: (returnBadObjectInfo && isCandidate) ? { SnapRefSimple: { input: { required: {}, optional: {} } } } : validObjectInfo
          };
        }
      }
    });

    const prep = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prep.ok, true);
    assert.equal(prep.prepared.classification.type, 'MINOR');
    const mockEvidence = {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: prep.prepared.treeHash,
      officialTests: { passed: true, detail: 'mock 167/170' },
      isolatedGeneration: { passed: true, detail: 'mock 5090' }
    };

    // Unattended apply without confirmApply=true must fail
    const noConfirm = await sync.applyPreparedUpdate('anima', {});
    assert.equal(noConfirm.ok, false);

    // Busy queue blocks apply
    const busyRes = await sync.applyPreparedUpdate('anima', { confirmApply: true, verificationEvidence: mockEvidence });
    assert.equal(busyRes.ok, false);
    assert.match(busyRes.error, /진행\/대기 중/);

    // Incompatible /object_info triggers auto-rollback!
    queueBusy = false;
    returnBadObjectInfo = true;
    const beforeHash = sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash;
    const badOiRes = await sync.applyPreparedUpdate('anima', { confirmApply: true, verificationEvidence: mockEvidence });
    assert.equal(badOiRes.ok, false);
    assert.equal(badOiRes.rolledBack, true);
    assert.equal(sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash, beforeHash);

    // Clean apply + manual rollback restores exact hash
    returnBadObjectInfo = false;
    const prep2 = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    const okApply = await sync.applyPreparedUpdate('anima', {
      confirmApply: true,
      adapterName: 'snapref_v3.safetensors',
      verificationEvidence: { ...mockEvidence, treeHash: prep2.prepared.treeHash }
    });
    assert.equal(okApply.ok, true);
    assert.notEqual(okApply.status.anima.versionMatrix.installedNodeTreeHash, beforeHash);

    const rb = await sync.rollbackComponent('anima', okApply.backupId);
    assert.equal(rb.ok, true);
    assert.equal(rb.status.anima.versionMatrix.installedNodeTreeHash, beforeHash);
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('Phase 3 & 4: Official workflow library (11 Anima + 2 MOSS) and missing BF16 preset guard', () => {
  const animaWfs = SnapRefWorkflows.OFFICIAL_WORKFLOWS.filter(w => w.component === 'anima');
  const mossWfs = SnapRefWorkflows.OFFICIAL_WORKFLOWS.filter(w => w.component === 'moss');
  assert.equal(animaWfs.length, 11);
  assert.equal(mossWfs.length, 2);

  // When moss_image_base_bf16.safetensors is NOT installed, resolvePresetAvailability must NOT pretend it is available
  const mossAvail = SnapRefWorkflows.resolvePresetAvailability('mossOfficial', ['moss_image_base_int8_convrot.safetensors']);
  assert.equal(mossAvail.available, false);
  assert.equal(mossAvail.approvalRequired, true);
  assert.equal(mossAvail.missingCheckpoint, 'moss_image_base_bf16.safetensors');
  assert.equal(mossAvail.fallbackCheckpoint, 'moss_image_base_int8_convrot.safetensors');

  // Mapping workflow never triggers generation or overwrites prompts
  const patch = SnapRefWorkflows.mapWorkflowToFormPatch('snapref_v3_two_characters_mix', {});
  assert.equal(patch.ok, true);
  assert.equal(patch.autoGenerate, false);
  assert.equal(patch.overwritePrompts, false);
  assert.equal(patch.fields.steps, 28);
  assert.equal(patch.fields.cfg, 4.5);
  assert.equal(patch.fields.snapRefMode, 'mix');
  assert.equal(patch.fields.snapRefTwoCharacters, true);

  // ModelPresets keeps Base official 28/4.5 and records Turbo v1.2b CFG 1 Fidelity observation
  const turboB = ModelPresets.resolveTarget({ kind: 'anima', modelName: 'anima-turbo-v1.2b.safetensors', useSnapRef: true });
  assert.match(turboB.basis, /Fidelity/);
});

test('Phase 1 PR #13 selective UI DOM/img reuse & Section 22 PNG metadata roundtrip without path leaks', async () => {
  // 1. Verify PR #13 selective DOM reuse in renderer.js
  const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
  const fnStart = rendererSrc.indexOf('function renderCreatorAnimaSnapRefMix()');
  const fnBody = rendererSrc.slice(fnStart, rendererSrc.indexOf('\nfunction creatorAnimaPipeline', fnStart));
  assert.equal(/while\s*\(list\.firstChild\)\s*list\.firstChild\.remove\(\)/.test(fnBody), false, 'Must reuse cards instead of clearing all children');
  assert.ok(fnBody.includes("img.decoding = 'async'"));
  assert.ok(fnBody.includes("img.loading = 'lazy'"));
  assert.ok(fnBody.includes('r.img.dataset.srcUrl !== nextUrl'));

  // 2. Verify zero duplicate ipcMain.handle channels in main.js
  const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
  const channels = [];
  for (const m of mainSrc.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
    channels.push(m[1]);
  }
  assert.equal(new Set(channels).size, channels.length, 'Duplicate ipcMain.handle channel detected');
  assert.ok(channels.includes('snapref-sync:status'));
  assert.ok(channels.includes('snapref-sync:apply'));
  assert.ok(channels.includes('snapref-sync:rollback'));

  // 3. Section 22 PNG metadata extension write + parse roundtrip
  const writerStart = mainSrc.lastIndexOf('(function () {', mainSrc.indexOf('globalThis.GemmaMetaWriter ='));
  const writerEnd = mainSrc.indexOf('// ===== GS-10 끝 =====', writerStart);
  const writerSlice = mainSrc.slice(writerStart, writerEnd);
  const serverLog = [];
  const sandbox = {
    require,
    Buffer,
    process,
    console,
    ipcMain: { handle() {} },
    // The slice now also spans the TagCanvas Workbench IPC try/catch (added 2026-12-14), whose catch
    // logs through appendServerLog. That block is not under test here; collect its log line instead.
    appendServerLog: msg => serverLog.push(String(msg)),
    module: { exports: {} }
  };
  vm.runInNewContext(writerSlice, sandbox);
  const { GemmaMetaWriter, GemmaAttachMeta } = sandbox;
  assert.ok(GemmaMetaWriter && GemmaAttachMeta);

  // Minimal 1x1 PNG
  const minimalPng = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
    'hex'
  );
  const tmpPng = path.join(os.tmpdir(), `gs-snapref-meta-${Date.now()}.png`);
  try {
    fs.writeFileSync(tmpPng, minimalPng);
    const item = { path: tmpPng };
    GemmaAttachMeta(item, {
      model: 'anima-base-v1.0.safetensors',
      sampler: 'euler',
      scheduler: 'simple',
      steps: 28,
      cfg: 4.5,
      seed: 20261214,
      width: 832,
      height: 1216,
      prompt: '1girl, solo, cafe',
      negativePrompt: 'worst quality',
      snapRefMeta: {
        component: 'anima',
        modelVersion: 'SnapRef v3',
        adapterName: 'snapref_v3.safetensors',
        adapterSha256: 'bb386052eb97e8339c26711c05d297fbd5e7e555dedf29ab2f01542b62bbc655',
        officialNodeRevision: ANIMA_LATEST_SHA,
        gemmaIntegrationRevision: 'snapref-upstream-sync-v1.0',
        mode: 'mix',
        twoCharacters: false,
        strength: 1,
        fidelity: 1,
        weights: [{ slot: 1, role: 'char', strength: 1.0 }, { slot: 2, role: 'style', strength: 0.8 }],
        officialPresetUsed: true,
        workflowId: 'snapref_v3_mix'
      }
    });
    assert.equal(item.metaWritten, true);
    const parsed = await MetadataParse.parse(new Uint8Array(fs.readFileSync(tmpPng)), { fileName: path.basename(tmpPng) });
    assert.equal(parsed.ok, true);
    assert.ok(parsed.generation.snapRefMeta);
    assert.equal(parsed.generation.snapRefMeta.modelVersion, 'SnapRef v3');
    assert.equal(parsed.generation.snapRefMeta.adapterName, 'snapref_v3.safetensors');
    assert.equal(parsed.generation.snapRefMeta.officialNodeRevision, ANIMA_LATEST_SHA);
    assert.equal(parsed.generation.snapRefMeta.workflowId, 'snapref_v3_mix');
    assert.equal(parsed.generation.snapRefMeta.officialPresetUsed, true);
    const rawStr = fs.readFileSync(tmpPng).toString('utf8');
    assert.equal(rawStr.includes('C:\\Users\\'), false);
    assert.equal(rawStr.includes('I:\\GemmaStudio_Deployment'), false);
  } finally {
    if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
  }
});

test('Remediation regression: real candidates contract, offline ComfyUI apply/rollback, path/manifest/URL hardening, and UI preset state', async () => {
  const candidatesDir = snapRefCandidatesDir();
  const animaCandDir = path.join(candidatesDir, 'anima-faabbf73');
  const mossCandDir = path.join(candidatesDir, 'moss-a2980cf5');
  assert.ok(fs.existsSync(animaCandDir), 'Staged Anima candidate missing');
  assert.ok(fs.existsSync(mossCandDir), 'Staged MOSS candidate missing');

  // 1. Real official upstream candidates must pass contract verification (no false-positive on stdlib/test files)
  const animaContract = SnapRefSync.verifyCandidateContract('anima', animaCandDir);
  assert.equal(animaContract.ok, true, `Anima contract failed: ${animaContract.errors.join('; ')}`);
  assert.deepEqual(animaContract.externalImports, []);

  const mossContract = SnapRefSync.verifyCandidateContract('moss', mossCandDir);
  assert.equal(mossContract.ok, true, `MOSS contract failed: ${mossContract.errors.join('; ')}`);
  assert.deepEqual(mossContract.externalImports, []);

  // Synthetic unexpected third-party runtime import must still fail
  const rogueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-rogue-import-'));
  try {
    fs.writeFileSync(path.join(rogueDir, '__init__.py'), 'import completely_unknown_pkg\nclass SnapRef:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"optional": {"two_characters": ("BOOLEAN",)}}\n');
    fs.writeFileSync(path.join(rogueDir, 'simple.py'), 'MAX_REFERENCES = 8\nclass SnapRefSimple:\n    pass\n');
    fs.writeFileSync(path.join(rogueDir, 'mix.py'), 'class SnapRefMixSockets:\n    pass\n');
    const rogueRes = SnapRefSync.verifyCandidateContract('anima', rogueDir);
    assert.equal(rogueRes.ok, false);
    assert.ok(rogueRes.externalImports.includes('completely_unknown_pkg'));
  } finally {
    fs.rmSync(rogueDir, { recursive: true, force: true });
  }

  // 2. Hardening: resolveInsideDir traversal guard
  assert.throws(() => SnapRefSync.resolveInsideDir('C:\\safe\\base', '../evil.py'));
  assert.throws(() => SnapRefSync.resolveInsideDir('C:\\safe\\base', '/abs/evil.py'));
  assert.throws(() => SnapRefSync.resolveInsideDir('C:\\safe\\base', 'sub\\evil.py'));
  assert.ok(SnapRefSync.resolveInsideDir('C:\\safe\\base', 'web/snapref.js').endsWith(path.join('web', 'snapref.js')));

  // 3. Offline ComfyUI (skippedRestart: true, objectInfo: null), deleted-file diff, and empty-manifest rollback guard
  const fixture = makeFixtureRepoFiles();
  const baseInit = Buffer.from('class SnapRef:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"required": {"model": ("MODEL",), "clip": ("CLIP",), "vae": ("VAE",), "image": ("IMAGE",), "adapter": (["a"],), "mode": (["cs"],)}, "optional": {"two_characters": ("BOOLEAN", {"default": False})}}\n');
  const nextInit = Buffer.from('# updated anima\nclass SnapRef:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"required": {"model": ("MODEL",), "clip": ("CLIP",), "vae": ("VAE",), "image": ("IMAGE",), "adapter": (["a"],), "mode": (["cs"],)}, "optional": {"two_characters": ("BOOLEAN", {"default": False})}}\n');
  const obsoleteFile = Buffer.from('# old leftover\n');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-offline-sync-'));
  try {
    const customNodesRoot = path.join(tmp, 'custom_nodes');
    const modelsRoot = path.join(tmp, 'models');
    const dataDir = path.join(tmp, 'data');
    const backupRoot = path.join(tmp, 'backups');
    fs.mkdirSync(path.join(customNodesRoot, 'snapref'), { recursive: true });
    fs.mkdirSync(path.join(customNodesRoot, 'snapref_moss'), { recursive: true });
    fs.mkdirSync(modelsRoot, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    const animaStartFiles = { ...fixture.animaBase, '__init__.py': baseInit, 'obsolete_helper.py': obsoleteFile };
    for (const [rel, buf] of Object.entries(animaStartFiles)) {
      const p = path.join(customNodesRoot, 'snapref', ...rel.split('/'));
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, buf);
    }
    const animaNextFiles = { ...fixture.animaBase, '__init__.py': nextInit };
    const nextTreeItems = Object.entries(animaNextFiles).map(([rel, buf]) => ({
      path: `comfyui_nodes/snapref/${rel}`,
      type: 'blob',
      sha: gitBlob(buf)
    }));

    const offlineFetch = makeMockFetch({
      animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-12T15:27:44Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'offline sync test' } }],
      trees: { [`tree-${ANIMA_LATEST_SHA}`]: nextTreeItems },
      raw: { [ANIMA_LATEST_SHA]: Object.fromEntries(Object.entries(animaNextFiles).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf])) }
    });

    const offlineSync = SnapRefSync.createSnapRefSync({
      customNodesRoot,
      modelsRoot,
      dataDir,
      backupRoot,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl: offlineFetch,
      comfyControl: {
        getQueue: async () => ({ ok: true, comfyRunning: false, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, skippedRestart: true, comfyConfirmedStopped: true, objectInfo: null })
      }
    });

    const prep = await offlineSync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prep.ok, true);
    assert.ok(prep.prepared.changedFiles.includes('obsolete_helper.py'), 'Deleted upstream file must be included in changedFiles');
    const mockEvidence = {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: prep.prepared.treeHash,
      officialTests: { passed: true, detail: 'mock offline' },
      isolatedGeneration: { passed: true, detail: 'mock offline' }
    };

    const offlineApply = await offlineSync.applyPreparedUpdate('anima', { confirmApply: true, verificationEvidence: mockEvidence });
    assert.equal(offlineApply.ok, true, `Offline apply failed: ${offlineApply.error}`);
    assert.equal(offlineApply.deferredObjectInfoCheck, true);
    assert.equal(offlineApply.objectInfoVerified, false);
    assert.equal(fs.existsSync(path.join(customNodesRoot, 'snapref', 'obsolete_helper.py')), false);

    // Tamper backup manifest to empty files -> rollback must fail BEFORE modifying liveDir
    const badBackupDir = path.join(backupRoot, 'anima', '2026-01-01T00-00-00-000Z-bad');
    fs.mkdirSync(badBackupDir, { recursive: true });
    fs.writeFileSync(path.join(badBackupDir, 'manifest.json'), JSON.stringify({
      id: '2026-01-01T00-00-00-000Z-bad',
      component: 'anima',
      revision: 'bad',
      createdAt: '2026-01-01T00:00:00.000Z',
      files: {}
    }));
    const badRb = await offlineSync.rollbackComponent('anima', '2026-01-01T00-00-00-000Z-bad');
    assert.equal(badRb.ok, false);
    assert.match(badRb.error, /비어 있거나/);
    assert.equal(fs.existsSync(path.join(customNodesRoot, 'snapref', '__init__.py')), true);

    // Valid offline rollback must succeed
    const offlineRb = await offlineSync.rollbackComponent('anima', offlineApply.backupId);
    assert.equal(offlineRb.ok, true, `Offline rollback failed: ${offlineRb.error}`);
    assert.equal(offlineRb.deferredObjectInfoCheck, true);
    assert.equal(fs.existsSync(path.join(customNodesRoot, 'snapref', 'obsolete_helper.py')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // 4. Hardening: snapref-sync:open-url rejects path traversal segments
  const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
  const urlFnStart = mainSrc.indexOf('function isAllowedSnapRefExternalUrl(');
  const urlFnEnd = mainSrc.indexOf('ipcMain.handle(\'snapref-sync:open-url\'', urlFnStart);
  const urlSandbox = { URL };
  vm.runInNewContext(mainSrc.slice(urlFnStart, urlFnEnd), urlSandbox);
  assert.equal(urlSandbox.isAllowedSnapRefExternalUrl('https://github.com/ArcAnima/SnapRef/pull/12'), true);
  assert.equal(urlSandbox.isAllowedSnapRefExternalUrl('https://huggingface.co/0ppxnhximxr/snapref-v3/tree/main/workflows'), true);
  assert.equal(urlSandbox.isAllowedSnapRefExternalUrl('https://github.com/ArcAnima/SnapRef/../../other'), false);
  assert.equal(urlSandbox.isAllowedSnapRefExternalUrl('https://github.com/ArcAnima/SnapRef/%2e%2e/other'), false);
  assert.equal(urlSandbox.isAllowedSnapRefExternalUrl('https://github.com/ArcAnima/SnapRef\\foo'), false);

  // 5. Cross-script Update Center applyWorkflowPatchToForm updates lexical preset metadata via renderer helper
  const domNodes = new Map();
  const makeNode = id => {
    const n = { id, value: '', checked: false, hidden: false, open: false, innerHTML: '', textContent: '', dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, addEventListener() {}, append() {}, querySelectorAll() { return []; }, querySelector() { return null; } };
    domNodes.set(id, n);
    return n;
  };
  for (const id of [
    'creatorAnimaMode', 'creatorAnimaSnapRefLegacy', 'creatorAnimaUseSnapRef',
    'creatorAnimaSampler', 'creatorAnimaScheduler', 'creatorAnimaSteps', 'creatorAnimaCfg',
    'creatorAnimaSnapRefMode', 'creatorAnimaSnapRefFidelity', 'creatorAnimaSnapRefFidelityRange',
    'creatorAnimaSnapRefTwoCharacters'
  ]) makeNode(id);
  domNodes.get('creatorAnimaMode').value = 'image';
  domNodes.get('creatorAnimaSnapRefLegacy').checked = true;

  let presetCall = null;
  let toastMsg = '';
  const uiSandbox = {
    SnapRefWorkflows,
    document: {
      readyState: 'complete',
      getElementById: id => domNodes.get(id) || null,
      createElement: tag => makeNode(`anon-${tag}-${domNodes.size}`)
    },
    showToast: msg => { toastMsg = msg; },
    setCreatorTab: () => {},
    renderCreatorFeatureTests: () => {},
    saveCreatorForm: () => {},
    applyCreatorOfficialSnapRefPresetState: opts => {
      presetCall = opts;
      domNodes.get('creatorAnimaMode').value = 'text';
      domNodes.get('creatorAnimaSnapRefLegacy').checked = false;
    }
  };
  uiSandbox.window = uiSandbox;
  vm.runInNewContext(fs.readFileSync(path.join(srcDir, 'snapref-update-center-ui.js'), 'utf8'), uiSandbox);
  uiSandbox.SnapRefUpdateCenter.applyWorkflowPatchToForm('snapref_v3_two_characters_mix');
  assert.deepEqual({ ...presetCall }, {
    component: 'anima',
    officialPresetUsed: true,
    workflowId: 'snapref_v3_two_characters_mix'
  });
  assert.equal(domNodes.get('creatorAnimaMode').value, 'text');
  assert.equal(domNodes.get('creatorAnimaSnapRefLegacy').checked, false);
  assert.equal(domNodes.get('creatorAnimaUseSnapRef').checked, true);
  assert.equal(domNodes.get('creatorAnimaSnapRefMode').value, 'mix');
  assert.equal(domNodes.get('creatorAnimaSnapRefTwoCharacters').checked, true);
  assert.ok(toastMsg.length > 0);
});

test('Offline deferred verification blocks generation until verified and auto-rolls back on invalid /object_info', async () => {
  const fixture = makeFixtureRepoFiles();
  const nextAnima = {
    ...fixture.animaBase,
    '__init__.py': Buffer.from('# next rev\nclass SnapRef:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {"required": {"model": ("MODEL",), "clip": ("CLIP",), "vae": ("VAE",), "image": ("IMAGE",), "adapter": (["a"],), "mode": (["cs"],)}, "optional": {"two_characters": ("BOOLEAN", {"default": False})}}\n')
  };
  const validObjectInfo = {
    SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
    SnapRefMixSockets: { input: { required: {} } },
    SnapRefSimple: {
      input: {
        required: {
          model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
          adapter: [['snapref_v3.safetensors']],
          reference: [['a.png']],
          mode: [['Character & Style', 'Character', 'Style', 'Mix']],
          strength: ['FLOAT'], fidelity: ['FLOAT']
        },
        optional: {
          mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
          ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
        }
      }
    }
  };
  const nextTreeItems = Object.entries(nextAnima).map(([rel, buf]) => ({
    path: `comfyui_nodes/snapref/${rel}`,
    type: 'blob',
    sha: gitBlob(buf)
  }));
  const env = createTempEnv();
  writeFiles(path.join(env.customNodesRoot, 'snapref'), fixture.animaBase);
  writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fixture.mossBase);
  try {
    let inspectPhase = 'offline';
    const fetchImpl = makeMockFetch({
      animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-12T15:27:44Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'deferred verify test' } }],
      trees: { [`tree-${ANIMA_LATEST_SHA}`]: nextTreeItems },
      raw: { [ANIMA_LATEST_SHA]: Object.fromEntries(Object.entries(nextAnima).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf])) }
    });
    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl,
      comfyControl: {
        getQueue: async () => ({ ok: true, comfyRunning: inspectPhase === 'online', running: 0, pending: 0 }),
        restartAndInspect: async () => {
          if (inspectPhase === 'offline') return { ok: true, skippedRestart: true, comfyConfirmedStopped: true, objectInfo: null };
          return { ok: true, objectInfo: validObjectInfo };
        }
      }
    });

    const beforeTreeHash = sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash;
    assert.deepEqual(sync.getPendingDeferredComponents(), []);

    // Offline prepare + apply puts component into deferred startup verification pending state
    const prep = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prep.ok, true);
    const mockEvidence = {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: prep.prepared.treeHash,
      officialTests: { passed: true, detail: 'mock deferred' },
      isolatedGeneration: { passed: true, detail: 'mock deferred' }
    };
    const applyRes = await sync.applyPreparedUpdate('anima', { confirmApply: true, verificationEvidence: mockEvidence });
    assert.equal(applyRes.ok, true);
    assert.equal(applyRes.deferredObjectInfoCheck, true);

    const pending = sync.getPendingDeferredComponents();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].component, 'anima');
    const afterApplyTreeHash = sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash;
    assert.notEqual(afterApplyTreeHash, beforeTreeHash);

    // Next startup with INVALID /object_info must auto-rollback and restore pre-update tree hash
    inspectPhase = 'online';
    const failStartup = await sync.verifyDeferredOnStartup({ SnapRefSimple: { input: { required: {}, optional: {} } } }, {});
    assert.equal(failStartup.ok, false);
    assert.equal(failStartup.failedComponent, 'anima');
    assert.equal(failStartup.rolledBack, true);
    assert.deepEqual(sync.getPendingDeferredComponents(), []);
    assert.equal(sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash, beforeTreeHash);

    // Offline apply again -> next startup with VALID /object_info clears pending and marks verified
    inspectPhase = 'offline';
    const prep2 = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    await sync.applyPreparedUpdate('anima', {
      confirmApply: true,
      verificationEvidence: { ...mockEvidence, treeHash: prep2.prepared.treeHash }
    });
    assert.equal(sync.getPendingDeferredComponents().length, 1);
    inspectPhase = 'online';
    const okStartup = await sync.verifyDeferredOnStartup(validObjectInfo, { adapters: { anima: 'snapref_v3.safetensors' } });
    assert.equal(okStartup.ok, true);
    assert.deepEqual(okStartup.verified, ['anima']);
    assert.deepEqual(sync.getPendingDeferredComponents(), []);
    assert.equal(sync.getStatus().anima.versionMatrix.lastVerificationResult.objectInfoVerified, true);

    // Verify main.js generateCreator & startCreatorHub contain the deferred startup gate
    const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
    assert.ok(mainSrc.includes('snapRefSync.getPendingDeferredComponents().length > 0'));
    assert.ok(mainSrc.includes('snapRefSync.verifyDeferredOnStartup('));
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('v1.0.1 Dynamic Official Revision Registry: persists verified official revisions for offline exact identification', async () => {
  const env = createTempEnv();
  const fx = makeFixtureRepoFiles();
  const NEW_OFFICIAL_SHA = '9999888877776666555544443333222211110000';
  const animaV4Dynamic = {
    ...fx.animaBase,
    '__init__.py': Buffer.from(fx.animaBase['__init__.py'].toString('utf8') + '# v1.0.1 dynamic upstream optimization\n'),
    'runtime_opt.py': Buffer.from('# dynamic upstream file\n')
  };
  try {
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const buildTreeItems = (prefix, map) => Object.entries(map).map(([rel, buf]) => ({
      type: 'blob',
      path: `${prefix}${rel}`,
      sha: gitBlob(buf),
      size: buf.length
    }));
    const validObjectInfo = {
      SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
      SnapRefMixSockets: { input: { required: {} } },
      SnapRefSimple: {
        input: {
          required: {
            model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
            adapter: [['snapref_v3.safetensors']],
            reference: [['a.png']],
            mode: [['Character & Style', 'Character', 'Style', 'Mix']],
            strength: ['FLOAT'], fidelity: ['FLOAT']
          },
          optional: {
            mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
            ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
          }
        }
      }
    };

    const mockFetch = makeMockFetch({
      headSha: NEW_OFFICIAL_SHA,
      animaCommits: [{ sha: NEW_OFFICIAL_SHA, commit: { committer: { date: '2026-12-15T01:00:00Z' }, tree: { sha: 'tDyn' }, message: 'Dynamic perf patch' } }],
      mossCommits: [{ sha: MOSS_BASE_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'MOSS base' } }],
      trees: {
        tDyn: [
          ...buildTreeItems('comfyui_nodes/snapref/', animaV4Dynamic),
          ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)
        ],
        [`tree-${NEW_OFFICIAL_SHA}`]: [
          ...buildTreeItems('comfyui_nodes/snapref/', animaV4Dynamic),
          ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)
        ],
        tBase: [
          ...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase),
          ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)
        ]
      },
      raw: {
        [NEW_OFFICIAL_SHA]: Object.fromEntries(Object.entries(animaV4Dynamic).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf]))
      }
    });

    const sync1 = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl: mockFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, comfyRunning: true, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, objectInfo: validObjectInfo })
      }
    });

    const chk = await sync1.checkForUpdates();
    assert.equal(chk.ok, true);
    assert.equal(chk.status.anima.latestUpstreamRevision, NEW_OFFICIAL_SHA);

    const prep = await sync1.prepareUpdate('anima', { targetRevision: NEW_OFFICIAL_SHA });
    assert.equal(prep.ok, true);
    const applyRes = await sync1.applyPreparedUpdate('anima', {
      confirmApply: true,
      adapterName: 'snapref_v3.safetensors',
      verificationEvidence: {
        targetRevision: NEW_OFFICIAL_SHA,
        treeHash: prep.prepared.treeHash,
        officialTests: { passed: true, detail: 'upstream tests pass' },
        isolatedGeneration: { passed: true, detail: '5090 pass' }
      }
    });
    assert.equal(applyRes.ok, true);

    // Simulate app restart completely offline (fetch throws) — dynamic revision registry must identify NEW_OFFICIAL_SHA as exact!
    const offlineRestartSync = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: async () => { throw new Error('offline restart'); }
    });
    const inspected = offlineRestartSync.inspectComponent('anima');
    assert.equal(inspected.versionMatrix.installIntegrityStatus, 'exact');
    assert.equal(inspected.versionMatrix.installedNodeRevision, NEW_OFFICIAL_SHA);

    // Modifying one local byte must still switch status to local-modified
    fs.appendFileSync(path.join(env.customNodesRoot, 'snapref', 'runtime_opt.py'), '# user edit\n');
    const tampered = offlineRestartSync.inspectComponent('anima');
    assert.equal(tampered.versionMatrix.installIntegrityStatus, 'local-modified');
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('v1.0.1 Fast Track Gate & 4-stage Verification: blocks non-MINOR, weight changes, and missing runtime verification evidence', async () => {
  const env = createTempEnv();
  const fx = makeFixtureRepoFiles();
  try {
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const REV_DOCS = '1111111111111111111111111111111111111111';
    const REV_FEAT = '2222222222222222222222222222222222222222';
    const REV_MINOR = '3333333333333333333333333333333333333333';

    const animaDocs = { ...fx.animaBase, 'README.md': Buffer.from('# updated docs\n') };
    const animaFeature = {
      ...fx.animaBase,
      'experimental_feature.py': Buffer.from('class SnapRefExperimental:\n    @classmethod\n    def INPUT_TYPES(cls):\n        return {\n            "required": {"model": ("MODEL",)},\n            "optional": {"new_socket_opt": ("FLOAT", {"default": 1.0})}\n        }\n')
    };
    const animaMinor = fx.animaNew;

    const buildTreeItems = (prefix, map) => Object.entries(map).map(([rel, buf]) => ({
      type: 'blob',
      path: `${prefix}${rel}`,
      sha: gitBlob(buf),
      size: buf.length
    }));
    const validObjectInfo = {
      SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
      SnapRefMixSockets: { input: { required: {} } },
      SnapRefSimple: {
        input: {
          required: {
            model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
            adapter: [['snapref_v3.safetensors']],
            reference: [['a.png']],
            mode: [['Character & Style', 'Character', 'Style', 'Mix']],
            strength: ['FLOAT'], fidelity: ['FLOAT']
          },
          optional: {
            mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
            ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
          }
        }
      }
    };

    let dynamicWeightChanged = false;
    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, detail: 'py_compile ok' }),
      fetchImpl: makeMockFetch({
        animaCommits: [{ sha: REV_MINOR, commit: { committer: { date: '2026-12-15T02:00:00Z' }, tree: { sha: `tree-${REV_MINOR}` }, message: 'opt' } }],
        mossCommits: [{ sha: MOSS_BASE_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'base' } }],
        trees: {
          [`tree-${REV_DOCS}`]: [...buildTreeItems('comfyui_nodes/snapref/', animaDocs), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)],
          [`tree-${REV_FEAT}`]: [...buildTreeItems('comfyui_nodes/snapref/', animaFeature), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)],
          [`tree-${REV_MINOR}`]: [...buildTreeItems('comfyui_nodes/snapref/', animaMinor), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)],
          tBase: [...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)]
        },
        raw: {
          [REV_DOCS]: Object.fromEntries(Object.entries(animaDocs).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf])),
          [REV_FEAT]: Object.fromEntries(Object.entries(animaFeature).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf])),
          [REV_MINOR]: Object.fromEntries(Object.entries(animaMinor).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf]))
        },
        get animaWeightSha() { return dynamicWeightChanged ? 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc' : undefined; }
      }),
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, comfyRunning: true, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, objectInfo: validObjectInfo })
      }
    });

    // 1. DOCS update must be rejected from Fast Track apply
    const docsEvidence = {
      officialTests: { passed: true, detail: 'mock tests' },
      isolatedGeneration: { passed: true, detail: 'mock 5090' }
    };
    const docsPrep = await sync.prepareUpdate('anima', {
      targetRevision: REV_DOCS,
      verificationEvidence: docsEvidence
    });
    assert.equal(docsPrep.ok, true);
    assert.equal(docsPrep.prepared.classification.type, 'DOCS');
    assert.equal(docsPrep.prepared.fastTrackReady, false);
    const docsApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(docsApply.ok, false);

    // 2. FEATURE update (new node/INPUT_TYPES option) must be separated and rejected from Fast Track apply
    const featPrep = await sync.prepareUpdate('anima', {
      targetRevision: REV_FEAT,
      verificationEvidence: docsEvidence
    });
    assert.equal(featPrep.ok, true);
    assert.equal(featPrep.prepared.classification.type, 'FEATURE');
    assert.equal(featPrep.prepared.fastTrackReady, false);
    const featApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(featApply.ok, false);

    // 3. MINOR without officialTests / isolatedGeneration evidence -> syntax & nodeCompatibility pass, runtime stages remain unverified -> blocked!
    const unverifiedMinor = await sync.prepareUpdate('anima', { targetRevision: REV_MINOR });
    assert.equal(unverifiedMinor.ok, true);
    assert.equal(unverifiedMinor.prepared.classification.type, 'MINOR');
    assert.equal(unverifiedMinor.prepared.verification.syntax.status, 'passed');
    assert.equal(unverifiedMinor.prepared.verification.nodeCompatibility.status, 'passed');
    assert.equal(unverifiedMinor.prepared.verification.officialTests.status, 'unverified');
    assert.equal(unverifiedMinor.prepared.verification.isolatedGeneration.status, 'unverified');
    assert.equal(unverifiedMinor.prepared.fastTrackReady, false);
    const unverifiedApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(unverifiedApply.ok, false);

    // 4. MINOR when weightChanged is true -> upgraded to MAJOR / blocked
    dynamicWeightChanged = true;
    await sync.checkForUpdates({ force: true });
    const weightPrep = await sync.prepareUpdate('anima', {
      targetRevision: REV_MINOR,
      verificationEvidence: docsEvidence
    });
    assert.equal(weightPrep.prepared.fastTrackReady, false);
    const weightApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(weightApply.ok, false);

    // 5. MINOR with clean weights + commit/hash-bound evidence unlocks Fast Track and applies cleanly
    dynamicWeightChanged = false;
    await sync.checkForUpdates({ force: true });
    const okPrep = await sync.prepareUpdate('anima', { targetRevision: REV_MINOR });
    assert.equal(okPrep.prepared.fastTrackReady, false);
    const evRec = sync.recordVerificationEvidence('anima', {
      targetRevision: REV_MINOR,
      treeHash: okPrep.prepared.treeHash,
      officialTests: { passed: true, detail: 'pytest 12/12' },
      isolatedGeneration: { passed: true, detail: '5090 seed 42 OK' }
    });
    assert.equal(evRec.ok, true);
    assert.equal(evRec.prepared.fastTrackReady, true);
    const okApply = await sync.applyPreparedUpdate('anima', { confirmApply: true, adapterName: 'snapref_v3.safetensors' });
    assert.equal(okApply.ok, true);
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('v1.0.1 Queue Safety Guard, Confirmed-Stopped Offline Check & Mutation Mutex', async () => {
  const env = createTempEnv();
  const fx = makeFixtureRepoFiles();
  try {
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const buildTreeItems = (prefix, map) => Object.entries(map).map(([rel, buf]) => ({
      type: 'blob',
      path: `${prefix}${rel}`,
      sha: gitBlob(buf),
      size: buf.length
    }));
    const validObjectInfo = {
      SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
      SnapRefMixSockets: { input: { required: {} } },
      SnapRefSimple: {
        input: {
          required: {
            model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
            adapter: [['snapref_v3.safetensors']],
            reference: [['a.png']],
            mode: [['Character & Style', 'Character', 'Style', 'Mix']],
            strength: ['FLOAT'], fidelity: ['FLOAT']
          },
          optional: {
            mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
            ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
          }
        }
      }
    };

    const mockFetch = makeMockFetch({
      animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-15T03:00:00Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'opt' } }],
      mossCommits: [{ sha: MOSS_PR10_SHA, commit: { committer: { date: '2026-12-14T03:00:00Z' }, tree: { sha: `tree-${MOSS_PR10_SHA}` }, message: 'moss fix' } }],
      trees: {
        [`tree-${ANIMA_LATEST_SHA}`]: [...buildTreeItems('comfyui_nodes/snapref/', fx.animaNew), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)],
        [`tree-${MOSS_PR10_SHA}`]: [...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossNew)]
      },
      raw: {
        [ANIMA_LATEST_SHA]: Object.fromEntries(Object.entries(fx.animaNew).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf])),
        [MOSS_PR10_SHA]: Object.fromEntries(Object.entries(fx.mossNew).map(([rel, buf]) => [`comfyui_nodes/snapref_moss/${rel}`, buf]))
      }
    });

    let queueBehavior = 'throw';
    let restartBehavior = 'normal';
    let releaseSlowRestart = null;

    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl: mockFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => {
          if (queueBehavior === 'throw') throw new Error('ETIMEDOUT');
          if (queueBehavior === 'fail') return { ok: false, error: 'HTTP 503' };
          if (queueBehavior === 'malformed') return { ok: true, running: 'nan', pending: null };
          return { ok: true, comfyRunning: true, running: 0, pending: 0 };
        },
        restartAndInspect: async () => {
          if (restartBehavior === 'unconfirmed_skip') {
            restartBehavior = 'normal';
            return { ok: true, skippedRestart: true, comfyConfirmedStopped: false, objectInfo: null };
          }
          if (restartBehavior === 'slow') {
            await new Promise(resolve => { releaseSlowRestart = resolve; });
          }
          return { ok: true, objectInfo: validObjectInfo };
        }
      }
    });

    const prepAnima = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prepAnima.ok, true);
    const evidence = {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: prepAnima.prepared.treeHash,
      officialTests: { passed: true, detail: 'mock official pytest pass' },
      isolatedGeneration: { passed: true, detail: 'mock isolated 5090 pass' }
    };
    const recAnima = sync.recordVerificationEvidence('anima', evidence);
    assert.equal(recAnima.ok, true);

    // 1. Fail closed on queue throw, error response, and malformed counts
    for (const mode of ['throw', 'fail', 'malformed']) {
      queueBehavior = mode;
      const blocked = await sync.applyPreparedUpdate('anima', { confirmApply: true });
      assert.equal(blocked.ok, false, `Expected queue mode ${mode} to fail closed`);
    }

    // 2. Offline skippedRestart without confirmed ComfyUI stop must fail closed and rollback
    queueBehavior = 'idle';
    restartBehavior = 'unconfirmed_skip';
    const beforeHash = sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash;
    const unconfirmedOffline = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(unconfirmedOffline.ok, false);
    assert.equal(unconfirmedOffline.rolledBack, true);
    assert.equal(sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash, beforeHash);

    // 3. Re-prepare Anima & prepare MOSS, hold slow restart in flight, verify mutex blocks concurrent prepare/apply/rollback
    const prepAnima2 = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prepAnima2.ok, true);
    assert.equal(sync.recordVerificationEvidence('anima', { ...evidence, treeHash: prepAnima2.prepared.treeHash }).ok, true);
    restartBehavior = 'slow';
    const inFlightApply = sync.applyPreparedUpdate('anima', { confirmApply: true, adapterName: 'snapref_v3.safetensors' });
    await new Promise(resolve => setTimeout(resolve, 30));

    assert.equal(sync.isMutationInProgress(), true);
    assert.ok(sync.getStatus().mutationInProgress);

    const concurrentPrep = await sync.prepareUpdate('moss', { targetRevision: MOSS_PR10_SHA, verificationEvidence: evidence });
    assert.equal(concurrentPrep.ok, false);
    const concurrentApply = await sync.applyPreparedUpdate('moss', { confirmApply: true });
    assert.equal(concurrentApply.ok, false);
    const concurrentRb = await sync.rollbackComponent('anima');
    assert.equal(concurrentRb.ok, false);

    releaseSlowRestart();
    const doneApply = await inFlightApply;
    assert.equal(doneApply.ok, true);
    assert.equal(sync.isMutationInProgress(), false);

    // 4. Verify main.js wires queue fail-closed HTTP probing, confirmed-stop tracking, and mutation block in generateCreator
    const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
    assert.ok(mainSrc.includes('probeComfyQueueHttp('));
    assert.ok(mainSrc.includes('comfyConfirmedStopped'));
    assert.ok(mainSrc.includes('isMutationInProgress'));
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('v1.0.1 Dynamic Workflow Catalog: flags new/modified workflows UNVERIFIED until compatible verification', async () => {
  const env = createTempEnv();
  const fx = makeFixtureRepoFiles();
  try {
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const MODIFIED_OID = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    const NEW_WF_OID = 'feedfacefeedfacefeedfacefeedfacefeedface';
    const MODIFIED_OID_V2 = 'cafebabecafebabecafebabecafebabecafebabe';
    let modifiedOid = MODIFIED_OID;

    const buildTreeItems = (prefix, map) => Object.entries(map).map(([rel, buf]) => ({
      type: 'blob',
      path: `${prefix}${rel}`,
      sha: gitBlob(buf),
      size: buf.length
    }));

    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, detail: 'py_compile ok' }),
      fetchImpl: makeMockFetch({
        animaCommits: [{ sha: ANIMA_BASELINE_SHA, commit: { committer: { date: '2026-12-12T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'base' } }],
        mossCommits: [{ sha: MOSS_BASE_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'base' } }],
        trees: { tBase: [...buildTreeItems('comfyui_nodes/snapref/', fx.animaBase), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)] },
        get workflowOids() { return { 'snapref_v3.json': modifiedOid }; },
        extraAnimaWorkflows: [{ type: 'file', path: 'workflows/snapref_v3_experimental.json', oid: NEW_WF_OID }]
      })
    });

    const chk = await sync.checkForUpdates({ force: true });
    assert.equal(chk.ok, true);

    const catalogRes = sync.getWorkflowCatalog();
    const catalog = catalogRes.workflows;
    assert.equal(catalog.length, 14, '11 pinned Anima + 1 new dynamic Anima + 2 MOSS workflows');

    const modEntry = catalog.find(w => w.filename === 'snapref_v3.json');
    const newEntry = catalog.find(w => w.filename === 'snapref_v3_experimental.json');
    assert.ok(modEntry);
    assert.ok(newEntry);
    assert.equal(modEntry.effectiveSupportStatus, 'UNVERIFIED');
    assert.equal(newEntry.effectiveSupportStatus, 'UNVERIFIED');
    assert.equal(modEntry.changeState, 'modified');
    assert.equal(newEntry.changeState, 'new');

    const readSyncState = () => JSON.parse(fs.readFileSync(path.join(env.dataDir, 'snapref-sync-state.json'), 'utf8'));

    // Loading preset patch for UNVERIFIED workflow must be blocked
    const blockedPatch = SnapRefWorkflows.mapWorkflowToFormPatch(modEntry.id, {}, readSyncState());
    assert.equal(blockedPatch.ok, false);
    const blockedNew = SnapRefWorkflows.mapWorkflowToFormPatch(newEntry.id, {}, readSyncState());
    assert.equal(blockedNew.ok, false);

    // Explicit compatibility verification unlocks ONLY the exact verified hash
    const verRes = sync.verifyWorkflowCompatibility(modEntry.id, { hash: MODIFIED_OID, note: 'Node schema & API verified' });
    assert.equal(verRes.ok, true);

    const verifiedModEntry = verRes.catalog.workflows.find(w => w.filename === 'snapref_v3.json');
    assert.equal(verifiedModEntry.effectiveSupportStatus, 'FULL');
    const allowedPatch = SnapRefWorkflows.mapWorkflowToFormPatch(modEntry.id, {}, readSyncState());
    assert.equal(allowedPatch.ok, true);

    // New upstream hash change must automatically re-downgrade it to UNVERIFIED
    modifiedOid = MODIFIED_OID_V2;
    await sync.checkForUpdates({ force: true });
    const reDowngraded = sync.getWorkflowCatalog().workflows.find(w => w.filename === 'snapref_v3.json');
    assert.equal(reDowngraded.effectiveSupportStatus, 'UNVERIFIED');
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});

test('v1.0.2 Strict Fast Track: enforces passed syntax only, commit/hash-bound evidence, and staged file integrity', async () => {
  const env = createTempEnv();
  const fx = makeFixtureRepoFiles();
  try {
    writeFiles(path.join(env.customNodesRoot, 'snapref'), fx.animaBase);
    writeFiles(path.join(env.customNodesRoot, 'snapref_moss'), fx.mossBase);

    const buildTreeItems = (prefix, map) => Object.entries(map).map(([rel, buf]) => ({
      type: 'blob',
      path: `${prefix}${rel}`,
      sha: gitBlob(buf),
      size: buf.length
    }));
    const validObjectInfo = {
      SnapRef: { input: { optional: { two_characters: ['BOOLEAN'] } } },
      SnapRefMixSockets: { input: { required: {} } },
      SnapRefSimple: {
        input: {
          required: {
            model: ['MODEL'], clip: ['CLIP'], vae: ['VAE'],
            adapter: [['snapref_v3.safetensors']],
            reference: [['a.png']],
            mode: [['Character & Style', 'Character', 'Style', 'Mix']],
            strength: ['FLOAT'], fidelity: ['FLOAT']
          },
          optional: {
            mix_roles: ['STRING'], two_characters: ['BOOLEAN'],
            ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`reference_${i + 2}`, [['a.png']]], [`strength_${i + 2}`, ['FLOAT']]]).flat())
          }
        }
      }
    };

    const mockFetch = makeMockFetch({
      animaCommits: [{ sha: ANIMA_LATEST_SHA, commit: { committer: { date: '2026-12-15T04:00:00Z' }, tree: { sha: `tree-${ANIMA_LATEST_SHA}` }, message: 'opt' } }],
      mossCommits: [{ sha: MOSS_BASE_SHA, commit: { committer: { date: '2026-12-05T00:00:00Z' }, tree: { sha: 'tBase' }, message: 'base' } }],
      trees: {
        [`tree-${ANIMA_LATEST_SHA}`]: [...buildTreeItems('comfyui_nodes/snapref/', fx.animaNew), ...buildTreeItems('comfyui_nodes/snapref_moss/', fx.mossBase)]
      },
      raw: {
        [ANIMA_LATEST_SHA]: Object.fromEntries(Object.entries(fx.animaNew).map(([rel, buf]) => [`comfyui_nodes/snapref/${rel}`, buf]))
      }
    });

    // 1. Missing execPythonCompile -> syntax skipped -> blocked even with valid commit/hash evidence
    const syncNoPy = SnapRefSync.createSnapRefSync({
      ...env,
      fetchImpl: mockFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, comfyRunning: true, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, objectInfo: validObjectInfo })
      }
    });
    const prepSkipMissing = await syncNoPy.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prepSkipMissing.ok, true);
    assert.equal(prepSkipMissing.prepared.verification.syntax.status, 'skipped');
    assert.equal(prepSkipMissing.prepared.fastTrackReady, false);
    const applySkipMissing = await syncNoPy.applyPreparedUpdate('anima', {
      confirmApply: true,
      verificationEvidence: {
        targetRevision: ANIMA_LATEST_SHA,
        treeHash: prepSkipMissing.prepared.treeHash,
        officialTests: { passed: true, detail: 'pytest ok' },
        isolatedGeneration: { passed: true, detail: '5090 ok' }
      }
    });
    assert.equal(applySkipMissing.ok, false);
    assert.match(applySkipMissing.error, /passed 필수/);

    // 2. execPythonCompile returning skipped: true -> syntax skipped -> blocked
    const syncPySkipped = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, skipped: true }),
      fetchImpl: mockFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, comfyRunning: true, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, objectInfo: validObjectInfo })
      }
    });
    const prepPySkipped = await syncPySkipped.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prepPySkipped.prepared.verification.syntax.status, 'skipped');
    assert.equal(prepPySkipped.prepared.fastTrackReady, false);
    assert.equal((await syncPySkipped.applyPreparedUpdate('anima', { confirmApply: true })).ok, false);

    // 3. Passing execPythonCompile -> verify commit/hash binding + unverified syntax rejection + stage tamper guard
    const sync = SnapRefSync.createSnapRefSync({
      ...env,
      execPythonCompile: async () => ({ ok: true, compiledCount: 6 }),
      fetchImpl: mockFetch,
      comfyControl: {
        getVersionInfo: () => ({ comfyuiVersion: '0.46.3' }),
        getQueue: async () => ({ ok: true, comfyRunning: true, running: 0, pending: 0 }),
        restartAndInspect: async () => ({ ok: true, objectInfo: validObjectInfo })
      }
    });
    const prep = await sync.prepareUpdate('anima', { targetRevision: ANIMA_LATEST_SHA });
    assert.equal(prep.prepared.verification.syntax.status, 'passed');

    // Missing or mismatched targetRevision / treeHash must be rejected
    assert.equal(sync.recordVerificationEvidence('anima', {
      officialTests: { passed: true, detail: 'unbound' },
      isolatedGeneration: { passed: true, detail: 'unbound' }
    }).ok, false);
    assert.equal(sync.recordVerificationEvidence('anima', {
      targetRevision: '0000000000000000000000000000000000000000',
      treeHash: prep.prepared.treeHash,
      officialTests: { passed: true, detail: 'wrong rev' },
      isolatedGeneration: { passed: true, detail: 'wrong rev' }
    }).ok, false);
    assert.equal(sync.recordVerificationEvidence('anima', {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      officialTests: { passed: true, detail: 'wrong hash' },
      isolatedGeneration: { passed: true, detail: 'wrong hash' }
    }).ok, false);

    const badApplyEvidence = await sync.applyPreparedUpdate('anima', {
      confirmApply: true,
      verificationEvidence: {
        targetRevision: ANIMA_LATEST_SHA,
        treeHash: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
        officialTests: { passed: true, detail: 'wrong hash' },
        isolatedGeneration: { passed: true, detail: 'wrong hash' }
      }
    });
    assert.equal(badApplyEvidence.ok, false);

    // Tampered unverified syntax in state file must block applyPreparedUpdate
    const beforeLiveHash = sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash;
    const validEv = {
      targetRevision: ANIMA_LATEST_SHA,
      treeHash: prep.prepared.treeHash,
      officialTests: { passed: true, detail: 'bound tests pass' },
      isolatedGeneration: { passed: true, detail: 'bound isolated 5090 pass' }
    };
    const recOk = sync.recordVerificationEvidence('anima', validEv);
    assert.equal(recOk.ok, true);
    assert.equal(recOk.prepared.fastTrackReady, true);
    // Recording evidence alone must NEVER mutate live files
    assert.equal(sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash, beforeLiveHash);

    const statePath = path.join(env.dataDir, 'snapref-sync-state.json');
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    saved.components.anima.prepared.verification.syntax.status = 'unverified';
    fs.writeFileSync(statePath, JSON.stringify(saved, null, 2));
    const unverifiedSyntaxApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(unverifiedSyntaxApply.ok, false);
    assert.match(unverifiedSyntaxApply.error, /passed 필수/);

    // Restore syntax=passed, tamper staged file after verification -> must abort before mutating liveDir
    saved.components.anima.prepared.verification.syntax.status = 'passed';
    fs.writeFileSync(statePath, JSON.stringify(saved, null, 2));
    fs.appendFileSync(path.join(prep.prepared.stageDir, '__init__.py'), '\n# post-verify tamper\n');
    const tamperedStageApply = await sync.applyPreparedUpdate('anima', { confirmApply: true });
    assert.equal(tamperedStageApply.ok, false);
    assert.equal(sync.inspectComponent('anima').versionMatrix.installedNodeTreeHash, beforeLiveHash);

    // Confirm main.js & release-metadata sync string for v1.0.2 integration revision
    const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
    assert.ok(mainSrc.includes("SNAPREF_INTEGRATION_REVISION = 'snapref-upstream-sync-v1.0.2'"));
  } finally {
    fs.rmSync(env.tmp, { recursive: true, force: true });
  }
});
