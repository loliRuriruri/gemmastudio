'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { assertDisjoint, canonicalPath, isWithin, resolveOutputDirectory, resolveQaConfig } = require('../../src/qa-isolation');
const mainSource = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'style-dna-qa-'));
  const protectedRoot = path.join(root, 'operations', 'GemmaStudio_Data');
  const runtimeRoot = path.join(protectedRoot, 'Creator', 'ComfyUI');
  const qaRoot = path.join(root, 'candidate', 'qa-data');
  const remoteConfig = path.join(protectedRoot, '_dgx_work', 'dgx-remote.json');
  const shimPath = path.join(qaRoot, 'bin', 'llama-server-shim.exe');
  for (const directory of [runtimeRoot, path.dirname(remoteConfig), path.dirname(shimPath)]) fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(remoteConfig, '{}');
  fs.writeFileSync(shimPath, 'candidate');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, protectedRoot, runtimeRoot, qaRoot, remoteConfig, shimPath };
}

test('QA isolation is disabled unless the explicit flag is set', () => {
  assert.equal(resolveQaConfig({ enabled: false }), null);
});

test('QA paths require an absolute existing root and protected runtime', t => {
  const f = fixture(t);
  assert.throws(() => resolveQaConfig({ ...f, enabled: true, root: 'relative' }), /절대 경로/);
  assert.throws(() => resolveQaConfig({ ...f, enabled: true, root: path.join(f.root, 'missing') }), /QA 경로가 존재하지 않습니다/);
});

test('all derived writable paths stay within isolated QA root', t => {
  const f = fixture(t);
  const qa = resolveQaConfig({ ...f, enabled: true, root: f.qaRoot });
  assert.equal(qa.root, canonicalPath(f.qaRoot));
  for (const value of Object.values(qa.paths)) {
    assert.equal(isWithin(qa.root, canonicalPath(value)), true);
    assert.equal(isWithin(qa.protectedRoot, canonicalPath(value)), false);
  }
  assert.equal(resolveOutputDirectory(qa), qa.paths.output);
  const nested = path.join(qa.root, 'exports');
  assert.equal(resolveOutputDirectory(qa, nested), canonicalPath(nested));
});

test('operation overlap is rejected in either containment direction', t => {
  const f = fixture(t);
  assert.throws(() => assertDisjoint(f.protectedRoot, [f.protectedRoot]), /겹칩니다/);
  assert.throws(() => assertDisjoint(f.qaRoot, [f.root]), /겹칩니다/);
  assert.equal(isWithin(f.protectedRoot.toUpperCase(), f.protectedRoot), true);
});

test('runtime, remote config, and shim must remain in their approved locations', t => {
  const f = fixture(t);
  assert.throws(() => resolveQaConfig({ ...f, enabled: true, root: f.qaRoot, runtimeRoot: f.qaRoot }), /런타임/);
  assert.throws(() => resolveQaConfig({ ...f, enabled: true, root: f.qaRoot, remoteConfig: f.qaRoot }), /연결 설정/);
  const operationShim = path.join(f.protectedRoot, 'shim.exe');
  fs.writeFileSync(operationShim, 'operations');
  assert.throws(() => resolveQaConfig({ ...f, enabled: true, root: f.qaRoot, shimPath: operationShim }), /격리된 QA 영역/);
});

test('custom generation output cannot escape QA root or overlap operations', t => {
  const f = fixture(t);
  const qa = resolveQaConfig({ ...f, enabled: true, root: f.qaRoot });
  assert.throws(() => resolveOutputDirectory(qa, path.join(f.root, 'outside')), /QA 전용 폴더/);
  assert.throws(() => resolveOutputDirectory(qa, f.protectedRoot), /겹칩니다/);
});

test('a Windows junction cannot redirect QA output into operations', t => {
  const f = fixture(t);
  const link = path.join(f.root, 'candidate', 'junction');
  fs.symlinkSync(f.protectedRoot, link, 'junction');
  assert.throws(() => canonicalPath(path.join(link, 'Creator', 'ComfyUI', 'output')), /링크/);
});

test('QA main-process side paths use the isolated output, temp, and read-only runtime', () => {
  const comicStart = mainSource.indexOf("ipcMain.handle('comic:export-animation'");
  assert.notEqual(comicStart, -1);
  const comicEnd = mainSource.indexOf("\nipcMain.handle('", comicStart + 1);
  const comicHandler = mainSource.slice(comicStart, comicEnd);
  assert.match(comicHandler, /defaultPath:\s*path\.join\(QA_MODE\s*\?\s*creatorOutputRoot\s*:\s*rootDir,/);
  assert.match(comicHandler, /const webpPath\s*=\s*qaWriteFilePath\(result\.filePath\)/);
  assert.match(mainSource, /'--temp-directory',\s*creatorTempRoot/);

  const wdStart = mainSource.indexOf('async function analyzeWdImage(');
  assert.notEqual(wdStart, -1);
  const wdEnd = mainSource.indexOf('\nipcMain.handle(', wdStart + 1);
  const wdHandler = mainSource.slice(wdStart, wdEnd);
  assert.match(wdHandler, /if\s*\(QA_MODE\)[\s\S]*?fs\.existsSync\(creatorPython\)/);
  assert.match(wdHandler, /else\s*\{\s*repairDeploymentCreatorVenv\(\);\s*\}/);
});
