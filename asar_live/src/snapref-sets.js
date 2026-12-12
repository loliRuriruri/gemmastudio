'use strict';

// Named SnapRef reference set serialization, parsing, and restore validation.
(function (root) {
  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = 'gemma.creator.snapref.sets.v1';
  const VALID_MODES = new Set(['cs', 'char', 'style', 'mix']);
  const VALID_ROLES = new Set(['cs', 'char', 'style']);

  function normalizeRef(ref, index) {
    if (!ref || typeof ref !== 'object' || Array.isArray(ref)) {
      throw new Error(`${index + 1}번 참조 항목 형식이 올바르지 않습니다.`);
    }
    const refPath = String(ref.path || '').trim();
    if (!refPath) throw new Error(`${index + 1}번 참조 파일 경로가 비어 있습니다.`);
    const role = String(ref.role || 'cs').trim().toLowerCase();
    if (!VALID_ROLES.has(role)) throw new Error(`${index + 1}번 참조 역할이 올바르지 않습니다.`);
    const strength = Number(ref.strength == null ? 1 : ref.strength);
    if (!Number.isFinite(strength) || strength < 0 || strength > 2) {
      throw new Error(`${index + 1}번 참조 강도는 0~2 사이여야 합니다.`);
    }
    const sha256 = String(ref.sha256 || '').trim().toLowerCase();
    if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) {
      throw new Error(`${index + 1}번 참조 SHA-256 해시 형식이 올바르지 않습니다.`);
    }
    return {
      id: typeof ref.id === 'string' && ref.id.trim() ? ref.id.trim() : `ref-${index + 1}`,
      path: refPath,
      role,
      strength: Math.round(strength * 100) / 100,
      ...(sha256 ? { sha256 } : {})
    };
  }

  function serializeSet(name, formState = {}, options = {}) {
    const cleanName = String(name || '').trim().slice(0, 60);
    if (!cleanName) throw new Error('참조 세트 이름을 입력해 주세요.');
    const mode = String(formState.mode || 'cs').trim().toLowerCase();
    if (!VALID_MODES.has(mode)) throw new Error('지원하지 않는 SnapRef 모드입니다.');
    const rawRefs = Array.isArray(formState.references) ? formState.references : [];
    if (!rawRefs.length || rawRefs.length > 8) {
      throw new Error('참조 세트는 1~8장의 이미지가 필요합니다.');
    }
    const fidelity = Number(formState.fidelity == null ? 1 : formState.fidelity);
    if (!Number.isFinite(fidelity) || fidelity < 0 || fidelity > 1) {
      throw new Error('원본 유지도(Fidelity)는 0~1 사이여야 합니다.');
    }
    const references = rawRefs.map(normalizeRef);
    const id = typeof options.id === 'string' && options.id.trim()
      ? options.id.trim()
      : `set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const countTag = ['2girls', '2boys', '1boy, 1girl'].includes(String(formState.countTag || '').trim())
      ? String(formState.countTag).trim()
      : '';
    return {
      schemaVersion: SCHEMA_VERSION,
      id,
      name: cleanName,
      savedAt: Number.isFinite(options.savedAt) ? options.savedAt : Date.now(),
      mode,
      twoCharacters: mode !== 'style' && formState.twoCharacters === true,
      fidelity: Math.round(fidelity * 100) / 100,
      countTag,
      references
    };
  }

  function isValidSetObject(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    if (entry.schemaVersion !== SCHEMA_VERSION) return false;
    if (typeof entry.id !== 'string' || !entry.id.trim()) return false;
    if (typeof entry.name !== 'string' || !entry.name.trim()) return false;
    if (!VALID_MODES.has(String(entry.mode || '').toLowerCase())) return false;
    if (!Array.isArray(entry.references) || !entry.references.length || entry.references.length > 8) return false;
    try {
      entry.references.forEach(normalizeRef);
      return true;
    } catch {
      return false;
    }
  }

  function parseSets(rawJson) {
    if (!rawJson || typeof rawJson !== 'string') return { sets: [], invalidCount: 0 };
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return { sets: [], invalidCount: 1 };
    }
    if (!Array.isArray(parsed)) return { sets: [], invalidCount: 1 };
    const sets = [];
    let invalidCount = 0;
    for (const entry of parsed) {
      if (isValidSetObject(entry)) {
        sets.push({
          ...entry,
          mode: String(entry.mode).toLowerCase(),
          twoCharacters: entry.mode !== 'style' && entry.twoCharacters === true,
          fidelity: Number.isFinite(Number(entry.fidelity)) ? Math.max(0, Math.min(1, Number(entry.fidelity))) : 1,
          countTag: ['2girls', '2boys', '1boy, 1girl'].includes(String(entry.countTag || '').trim()) ? String(entry.countTag).trim() : '',
          references: entry.references.map(normalizeRef)
        });
      } else {
        invalidCount += 1;
      }
    }
    return { sets, invalidCount };
  }

  function validateRestoredSet(set, inspectMap = {}) {
    if (!set || typeof set !== 'object' || Array.isArray(set)) {
      throw new Error('참조 세트 데이터가 손상되었습니다.');
    }
    if (set.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`지원하지 않는 참조 세트 버전입니다 (v${String(set.schemaVersion ?? 'unknown')}).`);
    }
    if (!VALID_MODES.has(String(set.mode || '').toLowerCase())) {
      throw new Error('저장된 참조 세트의 모드가 올바르지 않습니다.');
    }
    const refs = Array.isArray(set.references) ? set.references.map(normalizeRef) : [];
    const missingPaths = [];
    const changedHashPaths = [];
    const validReferences = [];
    const warnings = [];
    for (const ref of refs) {
      const info = inspectMap[ref.path];
      if (!info || info.exists !== true) {
        missingPaths.push(ref.path);
        continue;
      }
      const actualSha = String(info.sha256 || '').trim().toLowerCase();
      if (ref.sha256 && actualSha && ref.sha256 !== actualSha) {
        changedHashPaths.push(ref.path);
        validReferences.push({ ...ref, sha256: actualSha });
      } else {
        validReferences.push(actualSha && !ref.sha256 ? { ...ref, sha256: actualSha } : { ...ref });
      }
    }
    if (missingPaths.length) {
      warnings.push(`누락된 참조 파일 ${missingPaths.length}건을 제외했습니다.`);
    }
    if (changedHashPaths.length) {
      warnings.push(`내용이 변경된 참조 파일 ${changedHashPaths.length}건의 해시를 갱신했습니다.`);
    }
    return {
      ok: validReferences.length > 0 && missingPaths.length === 0 && changedHashPaths.length === 0,
      missingPaths,
      changedHashPaths,
      validReferences,
      warnings
    };
  }

  const api = {
    SCHEMA_VERSION,
    STORAGE_KEY,
    serializeSet,
    parseSets,
    validateRestoredSet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SnapRefSets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
