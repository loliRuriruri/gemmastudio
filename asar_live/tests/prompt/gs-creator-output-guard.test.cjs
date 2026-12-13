'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

function loadGuardHarness(tmpDir, { initialSettings = {} } = {}) {
  const mainSrc = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');
  const sanitizeBlock = mainSrc.slice(
    mainSrc.indexOf('function sanitizeTrustedOutputRootsList('),
    mainSrc.indexOf('function isBundledModelPath(')
  );
  const saveBlock = mainSrc.slice(
    mainSrc.indexOf('function saveSettings('),
    mainSrc.indexOf('function clampInt(')
  );
  const guardBlock = mainSrc.slice(
    mainSrc.indexOf('const creatorTrustedOutputRoots = new Map();'),
    mainSrc.indexOf('async function saveCreatorPngAs(')
  );
  const rootDir = path.join(tmpDir, 'root');
  const outputRoot = path.join(tmpDir, 'output');
  const desktopDir = path.join(tmpDir, 'desktop');
  fs.mkdirSync(rootDir, { recursive: true });
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.mkdirSync(desktopDir, { recursive: true });
  const settingsFile = path.join(tmpDir, 'settings.json');
  const trashed = [];

  const ctx = {
    fs,
    os,
    path,
    process,
    rootDir,
    settingsFile,
    QA_MODE: false,
    QA_CONFIG: null,
    DEPLOYMENT_MODE: false,
    modelDir: path.join(tmpDir, 'models'),
    defaults: {
      contextSize: 8192,
      gpuLayers: 16,
      threads: 4,
      temperature: 0.7,
      topP: 0.9,
      maxTokens: 2048,
      trustedCreatorOutputRoots: [],
      workspacePath: rootDir,
      creatorRecommendationApplyMode: 'steps_cfg',
      creatorModelRecommendations: {}
    },
    settings: {
      contextSize: 8192,
      gpuLayers: 16,
      threads: 4,
      temperature: 0.7,
      topP: 0.9,
      maxTokens: 2048,
      trustedCreatorOutputRoots: [],
      workspacePath: rootDir,
      creatorRecommendationApplyMode: 'steps_cfg',
      creatorModelRecommendations: {},
      ...initialSettings
    },
    ModelPresets: { sanitizeUserStore: v => v || {} },
    clampInt: (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || lo))),
    clampNumber: (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || lo)),
    creatorOutputDirs: { anima: outputRoot, real: outputRoot, video: outputRoot },
    creatorImageExtensions: new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']),
    creatorVideoExtensions: new Set(['.mp4', '.webm', '.mov', '.mkv']),
    shell: {
      trashItem: async target => {
        trashed.push(target);
      }
    },
    app: {
      getPath: name => (name === 'desktop' ? desktopDir : tmpDir)
    },
    qaWriteFilePath: p => p
  };

  vm.runInNewContext(`${sanitizeBlock}\n${saveBlock}\n${guardBlock}`, ctx);
  return { ctx, rootDir, outputRoot, desktopDir, trashed };
}

test('Phase 1 guard blocks spoofed payload.roots, traversal, ADS, bad extensions, junctions, and hardlinks', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-output-guard-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const { ctx, outputRoot, desktopDir, trashed } = loadGuardHarness(tmpDir);
  const victimDir = path.join(tmpDir, 'victim');
  fs.mkdirSync(victimDir, { recursive: true });
  const victimPng = path.join(victimDir, 'secret.png');
  fs.writeFileSync(victimPng, 'secret-image');

  await assert.rejects(
    () => ctx.deleteCreatorOutput({ path: victimPng, roots: [victimDir] }),
    /Creator 출력 폴더 밖/
  );
  await assert.rejects(
    () => ctx.copyCreatorOutputToDesktop({ path: victimPng, roots: [victimDir] }),
    /Creator 출력 폴더 밖/
  );
  assert.equal(trashed.length, 0);

  for (const badPath of [
    path.join(outputRoot, '..', 'victim', 'secret.png'),
    path.join(outputRoot, 'bad.png\0.png'),
    path.join(outputRoot, 'ads.png:stream'),
    path.join(outputRoot, 'note.txt'),
    path.join(outputRoot, 'run.exe'),
    path.join(victimDir, 'missing_outside.png')
  ]) {
    await assert.rejects(() => ctx.deleteCreatorOutput({ path: badPath }));
    await assert.rejects(() => ctx.copyCreatorOutputToDesktop({ path: badPath }));
  }

  // Windows junction / symlink inside trusted outputRoot pointing to victimDir
  const junctionDir = path.join(outputRoot, 'junction_escape');
  fs.symlinkSync(victimDir, junctionDir, process.platform === 'win32' ? 'junction' : 'dir');
  const escapedViaJunction = path.join(junctionDir, 'secret.png');
  await assert.rejects(() => ctx.deleteCreatorOutput({ path: escapedViaJunction }), /심볼릭 링크|junction|밖/);
  await assert.rejects(() => ctx.copyCreatorOutputToDesktop({ path: escapedViaJunction }), /심볼릭 링크|junction|밖/);

  // Hardlink inside outputRoot pointing to external victimPng (nlink > 1)
  const hardlinkPath = path.join(outputRoot, 'hardlink_secret.png');
  fs.linkSync(victimPng, hardlinkPath);
  await assert.rejects(() => ctx.deleteCreatorOutput({ path: hardlinkPath }), /링크 파일/);
  await assert.rejects(() => ctx.copyCreatorOutputToDesktop({ path: hardlinkPath }), /링크 파일/);

  // Renderer settings:save cannot inject trustedCreatorOutputRoots
  const saved = ctx.saveSettings({ trustedCreatorOutputRoots: [victimDir], contextSize: 4096 });
  assert.deepEqual(Array.from(saved.trustedCreatorOutputRoots), []);
  await assert.rejects(() => ctx.deleteCreatorOutput({ path: victimPng }));

  // Normal operations inside default outputRoot and native-registered custom root work
  const safeImg = path.join(outputRoot, 'Anima_0001.png');
  fs.writeFileSync(safeImg, 'ok-png');
  const copied = await ctx.copyCreatorOutputToDesktop({ path: safeImg });
  assert.equal(copied.ok, true);
  assert.ok(fs.existsSync(path.join(desktopDir, 'Anima_0001.png')));
  const deleted = await ctx.deleteCreatorOutput({ path: safeImg });
  assert.equal(deleted.ok, true);
  assert.equal(fs.realpathSync.native(deleted.path), fs.realpathSync.native(safeImg));

  // Missing file inside trusted root preserves { ok: true, missing: true }
  const missingInside = path.join(outputRoot, 'not_there.mp4');
  assert.deepEqual({ ...(await ctx.deleteCreatorOutput({ path: missingInside })) }, { ok: true, missing: true });

  // Main-process native folder registration works and persists cleanly
  const customDir = path.join(tmpDir, 'external-ssd-outputs');
  fs.mkdirSync(customDir, { recursive: true });
  const customVideo = path.join(customDir, 'clip.mp4');
  fs.writeFileSync(customVideo, 'video-bytes');
  assert.ok(ctx.registerTrustedCreatorOutputRoot(customDir, { persist: true }));
  assert.equal(ctx.settings.trustedCreatorOutputRoots.length, 1);
  const customDel = await ctx.deleteCreatorOutput({ path: customVideo });
  assert.equal(customDel.ok, true);

  // Exact file emitted via copyCreatorResult outside default roots also works without widening sibling access
  const emittedDir = path.join(tmpDir, 'one-off-emitted');
  fs.mkdirSync(emittedDir, { recursive: true });
  const emittedFile = path.join(emittedDir, 'generated.png');
  const siblingFile = path.join(emittedDir, 'private_other.png');
  fs.writeFileSync(emittedFile, 'gen');
  fs.writeFileSync(siblingFile, 'other');
  ctx.registerTrustedCreatorOutputResult(emittedFile);
  assert.equal((await ctx.copyCreatorOutputToDesktop({ path: emittedFile })).ok, true);
  await assert.rejects(() => ctx.deleteCreatorOutput({ path: siblingFile }), /Creator 출력 폴더 밖/);
});
