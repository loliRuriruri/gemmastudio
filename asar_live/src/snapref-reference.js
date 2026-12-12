'use strict';

const MAX_REFERENCES = 8;
const MODES = Object.freeze({ cs: 'Character & Style', char: 'Character', style: 'Style', mix: 'Mix' });
const ROLES = new Set(['cs', 'char', 'style']);

function readNumber(value, max, label) {
  if (value == null) return 1;
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !value.trim())) {
    throw new Error(`${label}은(는) 0~${max} 사이의 숫자여야 합니다.`);
  }
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0 || result > max) {
    throw new Error(`${label}은(는) 0~${max} 사이의 숫자여야 합니다.`);
  }
  return result;
}

function plan(options, uploaded = false) {
  const references = uploaded ? options.uploadedSnapRefReferences : options.snapRefReferences;
  if (!Array.isArray(references) || references.length > MAX_REFERENCES) {
    throw new Error('SnapRef 참조 목록은 최대 8장의 배열이어야 합니다.');
  }
  const mode = String(options.snapRefMode ?? 'cs').trim().toLowerCase();
  if (!Object.hasOwn(MODES, mode)) throw new Error('SnapRef 참조 모드를 확인해 주세요.');
  const twoCharacters = mode !== 'style' && options.snapRefTwoCharacters === true;
  const fidelity = readNumber(options.snapRefFidelity, 1, 'SnapRef 원본 유지도(Fidelity)');
  const fileKey = uploaded ? 'uploadedName' : 'path';
  const slots = [];
  let inactiveZeroCount = 0;
  for (const [index, reference] of references.entries()) {
    if (!reference || typeof reference !== 'object' || Array.isArray(reference)) {
      throw new Error(`SnapRef ${index + 1}번 참조를 확인해 주세요.`);
    }
    const value = reference[fileKey];
    if (value != null && typeof value !== 'string') throw new Error(`SnapRef ${index + 1}번 참조 파일을 확인해 주세요.`);
    const file = (value ?? '').trim();
    const role = String(reference.role ?? '').trim().toLowerCase();
    if (file && !ROLES.has(role)) throw new Error(`SnapRef ${index + 1}번 참조의 역할을 확인해 주세요.`);
    const strength = readNumber(reference.strength, 2, `SnapRef ${index + 1}번 참조 강도`);
    if (!file) continue;
    if (strength === 0) {
      inactiveZeroCount += 1;
      continue;
    }
    const sha256 = String(reference.sha256 ?? '').trim().toLowerCase();
    if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) throw new Error(`SnapRef ${index + 1}번 참조 해시가 올바르지 않습니다.`);
    slots.push({
      id: typeof reference.id === 'string' && reference.id.trim() ? reference.id : String(index + 1),
      index: index + 1,
      [fileKey]: file,
      role: mode === 'mix' ? role : mode,
      strength,
      ...(sha256 ? { sha256 } : {})
    });
  }
  if (!slots.length) throw new Error('SnapRef에 강도가 0보다 큰 활성 참조 이미지가 1장 이상 필요합니다.');
  const characters = slots.filter(slot => slot.role !== 'style');
  if (twoCharacters && (characters.length < 1 || characters.length > 2)) {
    throw new Error('SnapRef 두 캐릭터에는 활성 캐릭터 참조가 1~2장 필요합니다.');
  }
  if (twoCharacters && characters.length === 2) {
    const [first, second] = characters;
    if (first[fileKey] === second[fileKey] || (first.sha256 && first.sha256 === second.sha256)) {
      throw new Error('SnapRef 두 캐릭터에는 서로 다른 이미지를 선택해 주세요.');
    }
  }
  return {
    slots,
    mode,
    twoCharacters,
    fidelity,
    inactiveZeroCount,
    hasStyle: slots.some(slot => slot.role !== 'char'),
    needsStyleBranch: slots.some(slot => slot.role === 'style')
  };
}

function buildInputs(referencePlan) {
  const { slots, mode, fidelity, twoCharacters } = referencePlan;
  const inputs = { mode: MODES[mode], fidelity };
  for (const [index, slot] of slots.entries()) {
    const suffix = index ? `_${index + 1}` : '';
    inputs[`reference${suffix}`] = slot.uploadedName;
    inputs[`strength${suffix}`] = slot.strength;
  }
  if (mode === 'mix') inputs.mix_roles = slots.map(slot => slot.role).join(',');
  if (twoCharacters) inputs.two_characters = true;
  return inputs;
}

function supportsNode(node, adapter) {
  const required = node?.input?.required;
  const optional = node?.input?.optional;
  if (!required || !optional) return false;
  const adapters = required.adapter?.[0];
  const modes = required.mode?.[0];
  if (!Array.isArray(adapters) || !adapters.includes(adapter) || !Array.isArray(modes) || !Object.values(MODES).every(mode => modes.includes(mode))) return false;
  if (required.model?.[0] !== 'MODEL' || required.clip?.[0] !== 'CLIP' || required.vae?.[0] !== 'VAE'
    || !Array.isArray(required.reference?.[0]) || required.strength?.[0] !== 'FLOAT' || required.fidelity?.[0] !== 'FLOAT'
    || optional.mix_roles?.[0] !== 'STRING' || optional.two_characters?.[0] !== 'BOOLEAN') return false;
  for (let index = 2; index <= MAX_REFERENCES; index += 1) {
    if (!Array.isArray(optional[`reference_${index}`]?.[0]) || optional[`strength_${index}`]?.[0] !== 'FLOAT') return false;
  }
  return true;
}

module.exports = { MAX_REFERENCES, plan, buildInputs, supportsNode };
