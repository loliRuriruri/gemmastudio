'use strict';

const fs = require('fs');
const path = require('path');

function isWithin(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function canonicalPath(value, { mustExist = false } = {}) {
  if (typeof value !== 'string' || !value.trim() || !path.isAbsolute(value)) {
    throw new Error('QA 경로는 절대 경로여야 합니다.');
  }
  const resolved = path.resolve(value);
  let originalCursor = path.parse(resolved).root;
  for (const part of path.relative(originalCursor, resolved).split(path.sep).filter(Boolean)) {
    originalCursor = path.join(originalCursor, part);
    if (fs.existsSync(originalCursor) && fs.lstatSync(originalCursor).isSymbolicLink()) {
      throw new Error('QA 경로에는 심볼릭 링크나 Windows junction을 사용할 수 없습니다.');
    }
  }
  let ancestor = resolved;
  const suffix = [];
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new Error('QA 경로의 기존 상위 폴더를 확인할 수 없습니다.');
    suffix.unshift(path.basename(ancestor));
    ancestor = parent;
  }
  const realAncestor = fs.realpathSync.native(ancestor);
  let cursor = path.parse(realAncestor).root;
  for (const part of path.relative(cursor, realAncestor).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    if (fs.lstatSync(cursor).isSymbolicLink()) throw new Error('QA 경로에는 심볼릭 링크나 Windows junction을 사용할 수 없습니다.');
  }
  const canonical = path.resolve(realAncestor, ...suffix);
  if (mustExist && !fs.existsSync(canonical)) throw new Error('QA 경로가 존재하지 않습니다.');
  return canonical;
}

function assertDisjoint(candidate, protectedRoots) {
  const target = canonicalPath(candidate);
  for (const value of protectedRoots) {
    if (!value) continue;
    const protectedRoot = canonicalPath(value, { mustExist: true });
    if (isWithin(protectedRoot, target) || isWithin(target, protectedRoot)) {
      throw new Error('QA 경로가 운영 경로와 겹칩니다.');
    }
  }
  return target;
}

function resolveQaConfig({ enabled, root, protectedRoot, protectedRoots = [], runtimeRoot, remoteConfig, shimPath }) {
  if (!enabled) return null;
  const canonicalProtectedRoot = canonicalPath(protectedRoot, { mustExist: true });
  const canonicalProtectedRoots = [...new Set([canonicalProtectedRoot, ...protectedRoots.filter(Boolean).map(value => canonicalPath(value, { mustExist: true }))])];
  const canonicalQaRoot = canonicalPath(root, { mustExist: true });
  const qaRoot = assertDisjoint(canonicalQaRoot, canonicalProtectedRoots);
  const canonicalRuntimeRoot = canonicalPath(runtimeRoot, { mustExist: true });
  if (!isWithin(canonicalProtectedRoot, canonicalRuntimeRoot)) {
    throw new Error('QA ComfyUI 런타임은 검증된 운영 모델 경로 아래에 있어야 합니다.');
  }
  const canonicalRemoteConfig = canonicalPath(remoteConfig, { mustExist: true });
  if (!canonicalProtectedRoots.some(value => isWithin(value, canonicalRemoteConfig)) || !fs.statSync(canonicalRemoteConfig).isFile()) {
    throw new Error('QA 원격 연결 설정은 QA 쓰기 영역 밖의 기존 파일이어야 합니다.');
  }
  const canonicalShim = canonicalPath(shimPath, { mustExist: true });
  if (!isWithin(qaRoot, canonicalShim) || canonicalProtectedRoots.some(value => isWithin(value, canonicalShim) || isWithin(canonicalShim, value)) || !fs.statSync(canonicalShim).isFile()) {
    throw new Error('QA shim은 격리된 QA 영역 안의 후보 실행 파일이어야 합니다.');
  }

  const paths = {
    data: qaRoot,
    appData: path.join(qaRoot, 'data'),
    styleDna: path.join(qaRoot, 'style-dna'),
    creator: path.join(qaRoot, 'Creator'),
    settings: path.join(qaRoot, 'Creator', 'Settings'),
    extensions: path.join(qaRoot, 'Creator', 'Extensions'),
    imageSearchCache: path.join(qaRoot, 'data', 'image-search-cache'),
    models: path.join(qaRoot, 'models'),
    runtime: path.join(qaRoot, 'runtime', 'llama'),
    input: path.join(qaRoot, 'Creator', 'ComfyUI', 'input'),
    output: path.join(qaRoot, 'Creator', 'ComfyUI', 'output'),
    temp: path.join(qaRoot, 'Creator', 'ComfyUI', 'temp'),
    user: path.join(qaRoot, 'Creator', 'ComfyUI', 'user'),
    previews: path.join(qaRoot, 'Creator', 'ComfyUI', 'previews'),
    cache: path.join(qaRoot, 'cache'),
    electronCache: path.join(qaRoot, 'cache', 'electron'),
    session: path.join(qaRoot, 'data', 'session'),
    crashDumps: path.join(qaRoot, 'data', 'crashDumps'),
    huggingfaceCache: path.join(qaRoot, 'cache', 'huggingface'),
    torchCache: path.join(qaRoot, 'cache', 'torch'),
    xdgCache: path.join(qaRoot, 'cache', 'xdg'),
    pycache: path.join(qaRoot, 'cache', 'pycache'),
    bin: path.join(qaRoot, 'bin')
  };
  for (const value of Object.values(paths)) {
    const resolved = canonicalPath(value);
    if (!isWithin(qaRoot, resolved)) throw new Error('QA 쓰기 경로가 QA 영역 밖으로 나갑니다.');
    assertDisjoint(resolved, canonicalProtectedRoots);
  }
  return { root: qaRoot, protectedRoot: canonicalProtectedRoot, protectedRoots: canonicalProtectedRoots, runtimeRoot: canonicalRuntimeRoot, remoteConfig: canonicalRemoteConfig, shimPath: canonicalShim, paths };
}

function resolveOutputDirectory(qa, requested = '') {
  if (!qa) return path.resolve(requested || '');
  const value = String(requested || '').trim();
  const target = value && path.isAbsolute(value) ? canonicalPath(value) : qa.paths.output;
  const resolved = assertDisjoint(target, qa.protectedRoots || [qa.protectedRoot]);
  if (!isWithin(qa.root, resolved)) throw new Error('QA 실행 결과는 QA 전용 폴더 안에만 저장할 수 있습니다.');
  return resolved;
}

module.exports = { assertDisjoint, canonicalPath, isWithin, resolveOutputDirectory, resolveQaConfig };
