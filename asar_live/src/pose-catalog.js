'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaPoseCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const CATEGORIES = [
    { id: 'pose', label: '자세', hint: '인물의 전신·팔다리 자세를 지정합니다.' },
    { id: 'composition', label: '구도', hint: '화면 프레임 범위와 카메라 구도를 지정합니다.' },
    { id: 'gaze', label: '시선', hint: '인물이 바라보는 방향과 눈 상태를 지정합니다.' },
    { id: 'expression', label: '표정', hint: '얼굴 감정과 입·눈 표정을 지정합니다.' }
  ];

  // Built-in catalog (50 original cards across 4 categories)
  const BUILTIN_CARDS = [
    // --- POSE: 서기 (6) ---
    { id: 'pose_standing', category: 'pose', group: '서기', title: '서기', description: '자연스럽게 정면을 보고 서 있는 기본 자세입니다.', tags: 'standing', nsfw: false, diagram: 'stand' },
    { id: 'pose_contrapposto', category: 'pose', group: '서기', title: '짝다리로 서기', description: '한쪽 다리에 체중을 싣고 골반을 비스듬히 뺀 입체적인 자세입니다.', tags: 'standing, contrapposto, weight on one leg', nsfw: false, diagram: 'contrapposto' },
    { id: 'pose_one_leg', category: 'pose', group: '서기', title: '한 다리로 서기', description: '한쪽 다리를 들고 균형을 잡는 발랄한 포즈입니다.', tags: 'standing on one leg', nsfw: false, diagram: 'one_leg' },
    { id: 'pose_hand_on_hip', category: 'pose', group: '서기', title: '허리에 손 올리기', description: '한 손 또는 양손을 허리에 올린 당당한 자세입니다.', tags: 'standing, hand on hip', nsfw: false, diagram: 'hip' },
    { id: 'pose_arms_behind', category: 'pose', group: '서기', title: '뒷짐 지기', description: '양손을 등 뒤로 모으고 상체를 살짝 내민 차분한 자세입니다.', tags: 'standing, arms behind back', nsfw: false, diagram: 'arms_back' },
    { id: 'pose_leaning_wall', category: 'pose', group: '서기', title: '벽에 기대기', description: '벽이나 난간에 어깨·등을 기대고 선 여유로운 자세입니다.', tags: 'leaning against wall, standing', nsfw: false, diagram: 'lean_wall' },

    // --- POSE: 앉기 (4) ---
    { id: 'pose_sitting', category: 'pose', group: '앉기', title: '앉기 (기본)', description: '의자나 벤치에 편하게 걸터앉은 자세입니다.', tags: 'sitting', nsfw: false, diagram: 'sit' },
    { id: 'pose_seiza', category: 'pose', group: '앉기', title: '무릎 꿇고 앉기', description: '정좌(무릎 꿇기) 자세로 단정히 앉아 있습니다.', tags: 'kneeling, seiza', nsfw: false, diagram: 'kneel' },
    { id: 'pose_hug_knees', category: 'pose', group: '앉기', title: '무릎 감싸 안기', description: '바닥에 앉아 무릎을 가슴 쪽으로 끌어안은 포즈입니다.', tags: 'sitting, hugging own legs', nsfw: false, diagram: 'hug_knees' },
    { id: 'pose_cross_legs', category: 'pose', group: '앉기', title: '다리 꼬고 앉기', description: '한쪽 다리를 포개어 도도하거나 우아하게 앉은 자세입니다.', tags: 'sitting, crossed legs', nsfw: false, diagram: 'cross_legs' },

    // --- POSE: 눕기 (4) ---
    { id: 'pose_lying_back', category: 'pose', group: '눕기', title: '하늘 보고 눕기', description: '바닥·잔디·모래 위에 등을 대고 편안히 누운 자세입니다.', tags: 'lying, on back', nsfw: false, diagram: 'lie_back' },
    { id: 'pose_lying_stomach', category: 'pose', group: '눕기', title: '엎드려 눕기', description: '배를 대고 엎드려 턱을 괴거나 앞을 보는 자세입니다.', tags: 'lying, on stomach', nsfw: false, diagram: 'lie_stomach' },
    { id: 'pose_lying_side', category: 'pose', group: '눕기', title: '옆으로 눕기', description: '옆으로 돌아누워 한 팔로 머리를 받친 휴식 포즈입니다.', tags: 'lying, on side', nsfw: false, diagram: 'lie_side' },
    { id: 'pose_reclining', category: 'pose', group: '눕기', title: '비스듬히 기대 눕기', description: '상체를 살짝 일으킨 채 팔꿈치로 기대어 쉰 자세입니다.', tags: 'reclining, resting', nsfw: false, diagram: 'recline' },

    // --- POSE: 동작 (4 SFW + 3 NSFW) ---
    { id: 'pose_leaning_forward', category: 'pose', group: '동작', title: '앞으로 숙이기', description: '카메라 쪽으로 상체를 살짝 기울여 친근감을 줍니다.', tags: 'leaning forward', nsfw: false, diagram: 'lean_fwd' },
    { id: 'pose_walking', category: 'pose', group: '동작', title: '걷기', description: '자연스럽게 한 걸음 내딛으며 걷는 역동적인 장면입니다.', tags: 'walking', nsfw: false, diagram: 'walk' },
    { id: 'pose_jumping', category: 'pose', group: '동작', title: '점프 · 도약', description: '공중으로 가볍게 뛰어오른 생동감 있는 포즈입니다.', tags: 'jumping, airborne', nsfw: false, diagram: 'jump' },
    { id: 'pose_looking_back', category: 'pose', group: '동작', title: '뒤돌아보기 (전신)', description: '몸을 반쯤 돌린 상태에서 어깨 너머로 뒤를 돌아봅니다.', tags: 'from behind, looking back, turning around', nsfw: false, diagram: 'look_back' },
    { id: 'pose_nsfw_all_fours', category: 'pose', group: '성인 동작', title: '네 발 엎드리기', description: '성인 포즈 옵션: 양손과 무릎을 바닥에 댄 자세입니다.', tags: 'all fours, crawling', nsfw: true, diagram: 'all_fours' },
    { id: 'pose_nsfw_kneel_apart', category: 'pose', group: '성인 동작', title: '무릎 꿇고 다리 벌리기', description: '성인 포즈 옵션: 무릎을 꿇은 채 다리를 벌린 자세입니다.', tags: 'kneeling, legs apart', nsfw: true, diagram: 'kneel_apart' },
    { id: 'pose_nsfw_stomach_legs_up', category: 'pose', group: '성인 동작', title: '엎드려 다리 들어올리기', description: '성인 포즈 옵션: 엎드린 자세에서 종아리를 위로 든 포즈입니다.', tags: 'lying, on stomach, legs up', nsfw: true, diagram: 'lie_stomach_up' },

    // --- COMPOSITION: 구도 (12) ---
    { id: 'comp_full_body', category: 'composition', group: '프레임 거리', title: '전신', description: '머리 끝부터 발끝까지 전신과 발밑 배경이 모두 들어갑니다.', tags: 'full body', nsfw: false, diagram: 'comp_full' },
    { id: 'comp_cowboy', category: 'composition', group: '프레임 거리', title: '무릎 위 (카우보이 샷)', description: '허벅지~무릎 위쪽을 자르는 애니 일러스트 황금 구도입니다.', tags: 'cowboy shot', nsfw: false, diagram: 'comp_cowboy' },
    { id: 'comp_upper_body', category: 'composition', group: '프레임 거리', title: '상반신', description: '허리 위로 상체와 손동작, 표정을 균형 있게 담습니다.', tags: 'upper body', nsfw: false, diagram: 'comp_upper' },
    { id: 'comp_portrait', category: 'composition', group: '프레임 거리', title: '초상 · 바스트 샷', description: '가슴 위 어깨선과 얼굴에 시선을 집중시키는 초상 구도입니다.', tags: 'portrait, bust shot', nsfw: false, diagram: 'comp_portrait' },
    { id: 'comp_closeup', category: 'composition', group: '프레임 거리', title: '클로즈업', description: '피사체와 배경 거리를 바짝 좁혀 디테일을 강조합니다.', tags: 'close-up', nsfw: false, diagram: 'comp_close' },
    { id: 'comp_face_focus', category: 'composition', group: '프레임 거리', title: '얼굴 클로즈업', description: '눈동자와 미세한 표정 변화에 화면 전체를 할애합니다.', tags: 'close-up, face focus', nsfw: false, diagram: 'comp_face' },
    { id: 'comp_wide', category: 'composition', group: '배경·앵글', title: '와이드 · 원경', description: '인물은 작게 두고 웅장한 풍경·배경을 넓게 담습니다.', tags: 'wide shot, scenery, distant figure', nsfw: false, diagram: 'comp_wide' },
    { id: 'comp_profile', category: 'composition', group: '배경·앵글', title: '측면 프로필', description: '옆모습 실루엣을 또렷하게 살리는 90도 측면 구도입니다.', tags: 'from side, profile', nsfw: false, diagram: 'comp_side' },
    { id: 'comp_from_behind', category: 'composition', group: '배경·앵글', title: '뒷모습', description: '등과 뒷머리, 바라보는 풍경을 함께 보여줍니다.', tags: 'from behind, back', nsfw: false, diagram: 'comp_back' },
    { id: 'comp_dutch', category: 'composition', group: '연출', title: '더치 앵글 (기울어진 구도)', description: '수평선을 비스듬히 기울여 긴장감이나 역동성을 더합니다.', tags: 'dutch angle, dynamic angle', nsfw: false, diagram: 'comp_dutch' },
    { id: 'comp_symmetrical', category: 'composition', group: '연출', title: '대칭 · 중앙 구도', description: '인물과 배경 요소를 좌우 대칭으로 정갈하게 배치합니다.', tags: 'symmetrical, centered composition', nsfw: false, diagram: 'comp_sym' },
    { id: 'comp_bokeh', category: 'composition', group: '연출', title: '얕은 심도 · 보케', description: '배경을 부드럽게 흐려 인물만 또렷이 부각합니다.', tags: 'depth of field, blurry background, bokeh', nsfw: false, diagram: 'comp_bokeh' },

    // --- GAZE: 시선 (8) ---
    { id: 'gaze_viewer', category: 'gaze', group: '방향', title: '정면 응시', description: '관찰자(카메라)의 눈을 똑바로 바라봅니다.', tags: 'looking at viewer', nsfw: false, diagram: 'gaze_front' },
    { id: 'gaze_away', category: 'gaze', group: '방향', title: '시선 돌리기', description: '카메라를 피하고 다른 곳을 자연스럽게 바라봅니다.', tags: 'looking away', nsfw: false, diagram: 'gaze_away' },
    { id: 'gaze_side', category: 'gaze', group: '방향', title: '옆으로 보기', description: '고개나 눈동자를 화면 좌우 방향으로 돌립니다.', tags: 'looking to the side', nsfw: false, diagram: 'gaze_side' },
    { id: 'gaze_up', category: 'gaze', group: '방향', title: '위 올려다보기', description: '눈을 들어 하늘이나 위쪽 상대를 올려다봅니다.', tags: 'looking up', nsfw: false, diagram: 'gaze_up' },
    { id: 'gaze_down', category: 'gaze', group: '방향', title: '아래 내려다보기', description: '고개를 숙이거나 아래쪽을 내려다보는 차분한 시선입니다.', tags: 'looking down', nsfw: false, diagram: 'gaze_down' },
    { id: 'gaze_back', category: 'gaze', group: '방향', title: '어깨 너머 뒤돌아 응시', description: '뒤를 돌아보며 카메라 쪽을 바라보는 인상적인 시선입니다.', tags: 'looking back, looking at viewer', nsfw: false, diagram: 'gaze_back' },
    { id: 'gaze_closed', category: 'gaze', group: '눈 상태', title: '두 눈 감기', description: '바람이나 햇살을 느끼듯 눈을 편안히 감고 있습니다.', tags: 'closed eyes', nsfw: false, diagram: 'gaze_closed' },
    { id: 'gaze_half', category: 'gaze', group: '눈 상태', title: '반쯤 뜬 눈 (지그시)', description: '나른하거나 도발적·차분한 느낌으로 눈꺼풀을 반만 뜹니다.', tags: 'half-closed eyes, heavy-lidded', nsfw: false, diagram: 'gaze_half' },

    // --- EXPRESSION: 표정 (12) ---
    { id: 'expr_smile', category: 'expression', group: '긍정', title: '미소', description: '입꼬리를 올린 가장 자연스럽고 기분 좋은 미소입니다.', tags: 'smile', nsfw: false, diagram: 'expr_smile' },
    { id: 'expr_laugh', category: 'expression', group: '긍정', title: '환한 웃음', description: '입을 벌리고 눈이 휘어질 정도로 밝게 웃는 표정입니다.', tags: 'happy, open mouth, bright smile, laughing', nsfw: false, diagram: 'expr_laugh' },
    { id: 'expr_gentle', category: 'expression', group: '긍정', title: '부드러운 미소', description: '입을 다문 채 온화하게 번지는 따스한 미소입니다.', tags: 'gentle smile, closed mouth', nsfw: false, diagram: 'expr_gentle' },
    { id: 'expr_wink', category: 'expression', group: '긍정', title: '윙크', description: '한쪽 눈을 찡긋 감고 장난스럽게 웃는 표정입니다.', tags: 'wink, one eye closed, smile', nsfw: false, diagram: 'expr_wink' },
    { id: 'expr_blush', category: 'expression', group: '수줍음', title: '수줍음 · 홍조', description: '양 볼이 발그레하게 물들며 부끄러워하는 표정입니다.', tags: 'blush, shy, embarrassed', nsfw: false, diagram: 'expr_blush' },
    { id: 'expr_confident', category: 'expression', group: '당당함', title: '자신감 · 여유로운 웃음', description: '한쪽 입꼬리를 올린 여유롭고 당당한 표정입니다.', tags: 'confident, smirk', nsfw: false, diagram: 'expr_smirk' },
    { id: 'expr_serious', category: 'expression', group: '긴장·감정', title: '진지함', description: '눈썹에 힘을 주고 결의에 찬 표정으로 집중합니다.', tags: 'serious, determined', nsfw: false, diagram: 'expr_serious' },
    { id: 'expr_surprised', category: 'expression', group: '긴장·감정', title: '놀람', description: '눈을 크게 뜨고 입을 살짝 벌려 깜짝 놀란 표정입니다.', tags: 'surprised, wide-eyed', nsfw: false, diagram: 'expr_surprised' },
    { id: 'expr_pout', category: 'expression', group: '긴장·감정', title: '뾰로통 · 볼 부풀리기', description: '볼을 살짝 부풀리며 토라진 듯한 귀여운 표정입니다.', tags: 'pout, puffed cheeks', nsfw: false, diagram: 'expr_pout' },
    { id: 'expr_expressionless', category: 'expression', group: '중립·슬픔', title: '차분함 · 무표정', description: '감정을 드러내지 않고 담담하게 정돈된 표정입니다.', tags: 'expressionless, calm', nsfw: false, diagram: 'expr_calm' },
    { id: 'expr_sad', category: 'expression', group: '중립·슬픔', title: '슬픔 · 눈물', description: '눈가가 촉촉하게 젖거나 처진 눈썹으로 슬픔을 전합니다.', tags: 'sad, tears, crying', nsfw: false, diagram: 'expr_sad' },
    { id: 'expr_teasing', category: 'expression', group: '긍정', title: '장난스러움 · 메롱', description: '입꼬리를 올리고 혀를 살짝 내민 개구쟁이 표정입니다.', tags: 'naughty face, tongue out, playful', nsfw: false, diagram: 'expr_tease' }
  ];

  // Articulated wooden-mannequin joint specs [headX, headY, neckX, neckY, hipX, hipY, lElbowX, lElbowY, lHandX, lHandY, rElbowX, rElbowY, rHandX, rHandY, lKneeX, lKneeY, lFootX, lFootY, rKneeX, rKneeY, rFootX, rFootY]
  const MANNEQUIN_POSES = {
    stand: [50, 18, 50, 29, 50, 56, 38, 42, 35, 58, 62, 42, 65, 58, 44, 75, 43, 94, 56, 75, 57, 94],
    contrapposto: [50, 18, 49, 29, 53, 56, 37, 42, 39, 57, 62, 43, 66, 56, 46, 75, 42, 93, 56, 74, 58, 94],
    one_leg: [50, 18, 49, 29, 50, 55, 34, 34, 24, 24, 66, 34, 76, 24, 46, 74, 46, 94, 64, 65, 54, 78],
    hip: [50, 18, 50, 29, 50, 56, 34, 41, 43, 53, 64, 42, 66, 58, 44, 75, 42, 94, 56, 75, 59, 94],
    arms_back: [52, 19, 50, 29, 48, 56, 40, 42, 46, 51, 58, 42, 52, 51, 45, 75, 44, 94, 55, 75, 57, 94],
    lean_wall: [42, 20, 44, 31, 50, 56, 34, 43, 39, 55, 58, 43, 62, 56, 48, 75, 48, 94, 60, 74, 66, 93],
    sit: [46, 22, 47, 33, 47, 59, 36, 46, 44, 57, 58, 46, 60, 58, 66, 62, 66, 86, 63, 66, 61, 88],
    kneel: [50, 24, 50, 35, 50, 62, 39, 48, 44, 62, 61, 48, 56, 62, 45, 81, 42, 74, 55, 81, 58, 74],
    hug_knees: [48, 28, 46, 39, 40, 68, 52, 56, 60, 60, 54, 58, 60, 62, 60, 54, 54, 76, 62, 56, 57, 78],
    cross_legs: [46, 22, 47, 33, 47, 59, 36, 46, 43, 58, 58, 46, 59, 58, 67, 60, 56, 84, 63, 66, 69, 86],
    lie_back: [18, 66, 28, 68, 54, 72, 26, 54, 16, 48, 36, 78, 48, 78, 72, 68, 90, 70, 74, 74, 91, 76],
    lie_stomach: [20, 58, 29, 68, 56, 72, 18, 76, 26, 64, 34, 78, 24, 78, 74, 72, 91, 72, 74, 76, 91, 76],
    lie_side: [20, 58, 30, 65, 54, 70, 20, 74, 28, 60, 42, 62, 54, 68, 72, 64, 88, 72, 72, 74, 90, 76],
    recline: [24, 38, 30, 48, 52, 68, 20, 62, 26, 72, 44, 56, 56, 62, 72, 62, 88, 74, 74, 70, 90, 76],
    lean_fwd: [54, 22, 51, 33, 45, 59, 36, 45, 42, 56, 62, 45, 68, 56, 43, 76, 42, 94, 54, 76, 56, 94],
    walk: [51, 18, 50, 29, 50, 55, 39, 41, 34, 54, 61, 42, 68, 53, 41, 74, 33, 92, 59, 73, 68, 91],
    jump: [50, 15, 50, 25, 50, 50, 32, 30, 24, 18, 68, 30, 76, 18, 40, 66, 36, 82, 64, 63, 55, 76],
    look_back: [46, 18, 50, 29, 51, 56, 39, 43, 37, 58, 62, 42, 65, 56, 45, 75, 44, 94, 56, 75, 58, 94],
    all_fours: [24, 48, 34, 52, 66, 52, 32, 68, 32, 82, 38, 68, 38, 82, 64, 72, 78, 80, 70, 72, 82, 80],
    kneel_apart: [50, 24, 50, 35, 50, 62, 38, 48, 36, 64, 62, 48, 64, 64, 36, 80, 30, 86, 64, 80, 70, 86],
    lie_stomach_up: [18, 56, 28, 66, 56, 70, 18, 76, 26, 62, 34, 76, 24, 76, 76, 68, 84, 46, 78, 72, 88, 50]
  };

  function renderPoseSvg(key) {
    const p = MANNEQUIN_POSES[key] || MANNEQUIN_POSES.stand;
    const [hx, hy, nx, ny, px, py, leX, leY, lhX, lhY, reX, reY, rhX, rhY, lkX, lkY, lfX, lfY, rkX, rkY, rfX, rfY] = p;
    const wall = key === 'lean_wall'
      ? '<line x1="26" y1="12" x2="26" y2="94" stroke="currentColor" stroke-opacity="0.32" stroke-width="3" stroke-dasharray="4 3"/>'
      : '';
    const floor = key === 'jump'
      ? '<ellipse cx="50" cy="92" rx="18" ry="3" fill="currentColor" fill-opacity="0.18"/>'
      : '';
    const limbs = [
      [nx, ny, px, py, 6.5],
      [nx - 6, ny + 3, leX, leY, 3.6], [leX, leY, lhX, lhY, 3.2],
      [nx + 6, ny + 3, reX, reY, 3.6], [reX, reY, rhX, rhY, 3.2],
      [px - 4, py + 2, lkX, lkY, 4.2], [lkX, lkY, lfX, lfY, 3.4],
      [px + 4, py + 2, rkX, rkY, 4.2], [rkX, rkY, rfX, rfY, 3.4]
    ];
    const segs = limbs.map(([x1, y1, x2, y2, w]) =>
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-opacity="0.88"/>`
    ).join('');
    const joints = [
      [nx, ny, 2.2], [px, py, 3.2], [leX, leY, 2], [reX, reY, 2],
      [lkX, lkY, 2.4], [rkX, rkY, 2.4]
    ].map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--bg, #151820)" stroke="currentColor" stroke-width="1.2"/>`).join('');
    return `<svg viewBox="0 0 100 100" class="gs-pose-svg" aria-hidden="true">${floor}${wall}${segs}<circle cx="${hx}" cy="${hy}" r="7.5" fill="currentColor" fill-opacity="0.9"/>${joints}</svg>`;
  }

  function renderCompositionSvg(key) {
    const crops = {
      comp_full: [12, 8, 76, 84, 0],
      comp_cowboy: [18, 10, 64, 62, 0],
      comp_upper: [20, 12, 60, 46, 0],
      comp_portrait: [24, 12, 52, 36, 0],
      comp_close: [28, 10, 44, 30, 0],
      comp_face: [34, 10, 32, 22, 0],
      comp_wide: [8, 10, 84, 80, 0],
      comp_side: [20, 12, 60, 74, 0],
      comp_back: [18, 10, 64, 76, 0],
      comp_dutch: [18, 14, 64, 70, -14],
      comp_sym: [18, 10, 64, 80, 0],
      comp_bokeh: [20, 12, 60, 64, 0]
    };
    const [fx, fy, fw, fh, rot] = crops[key] || crops.comp_upper;
    const figureScale = key === 'comp_wide' ? 'transform="translate(22 30) scale(0.56)"' : '';
    const bokeh = key === 'comp_bokeh'
      ? '<circle cx="18" cy="22" r="6" fill="currentColor" fill-opacity="0.18"/><circle cx="82" cy="30" r="8" fill="currentColor" fill-opacity="0.16"/><circle cx="78" cy="76" r="5" fill="currentColor" fill-opacity="0.2"/>'
      : '';
    const symLine = key === 'comp_sym'
      ? '<line x1="50" y1="8" x2="50" y2="92" stroke="var(--accent, #5ea1ff)" stroke-width="1" stroke-dasharray="3 3"/>'
      : '';
    const figure = `<g ${figureScale} opacity="0.45"><circle cx="50" cy="22" r="7.5" fill="currentColor"/><path d="M36 42 Q50 32 64 42 L61 66 L55 90 L52 90 L50 66 L48 90 L45 90 L39 66 Z" fill="currentColor"/></g>`;
    const frame = `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="4" fill="none" stroke="var(--accent, #5ea1ff)" stroke-width="2.4" transform="rotate(${rot} 50 50)"/>`;
    return `<svg viewBox="0 0 100 100" class="gs-pose-svg" aria-hidden="true">${bokeh}${figure}${symLine}${frame}</svg>`;
  }

  function renderGazeSvg(key) {
    const dirs = {
      gaze_front: [50, 50, 50, 50, 'open'],
      gaze_away: [36, 48, 22, 46, 'open'],
      gaze_side: [62, 50, 82, 50, 'open'],
      gaze_up: [50, 38, 50, 18, 'open'],
      gaze_down: [50, 62, 50, 82, 'open'],
      gaze_back: [60, 46, 80, 38, 'open'],
      gaze_closed: [50, 50, 50, 50, 'closed'],
      gaze_half: [50, 53, 50, 53, 'half']
    };
    const [ix, iy, ax, ay, state] = dirs[key] || dirs.gaze_front;
    const head = '<circle cx="50" cy="50" r="24" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="2.4"/>';
    let eyes = '';
    if (state === 'closed') {
      eyes = '<path d="M36 48 Q41 53 46 48 M54 48 Q59 53 64 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>';
    } else if (state === 'half') {
      eyes = '<line x1="35" y1="45" x2="46" y2="45" stroke="currentColor" stroke-width="2.4"/><path d="M36 45 A5 4 0 0 0 45 45" fill="var(--accent, #5ea1ff)"/><line x1="54" y1="45" x2="65" y2="45" stroke="currentColor" stroke-width="2.4"/><path d="M55 45 A5 4 0 0 0 64 45" fill="var(--accent, #5ea1ff)"/>';
    } else {
      const dx = (ix - 50) * 0.28;
      const dy = (iy - 50) * 0.28;
      eyes = `<circle cx="41" cy="47" r="4.5" fill="var(--bg, #151820)" stroke="currentColor" stroke-width="1.6"/><circle cx="${41 + dx}" cy="${47 + dy}" r="2.2" fill="var(--accent, #5ea1ff)"/>`
        + `<circle cx="59" cy="47" r="4.5" fill="var(--bg, #151820)" stroke="currentColor" stroke-width="1.6"/><circle cx="${59 + dx}" cy="${47 + dy}" r="2.2" fill="var(--accent, #5ea1ff)"/>`;
    }
    const arrow = (ax !== 50 || ay !== 50)
      ? `<line x1="50" y1="50" x2="${ax}" y2="${ay}" stroke="var(--accent, #5ea1ff)" stroke-width="2.2" stroke-dasharray="3 2" stroke-linecap="round"/><circle cx="${ax}" cy="${ay}" r="3" fill="var(--accent, #5ea1ff)"/>`
      : (state === 'open' ? '<circle cx="50" cy="50" r="32" fill="none" stroke="var(--accent, #5ea1ff)" stroke-width="1.4" stroke-dasharray="4 3"/>' : '');
    return `<svg viewBox="0 0 100 100" class="gs-pose-svg" aria-hidden="true">${head}${eyes}${arrow}</svg>`;
  }

  function renderExpressionSvg(key) {
    const baseHead = '<circle cx="50" cy="50" r="28" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="2.4"/>';
    let eyes = '<circle cx="39" cy="44" r="3" fill="currentColor"/><circle cx="61" cy="44" r="3" fill="currentColor"/>';
    let mouth = '<path d="M40 62 Q50 69 60 62" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
    let extra = '';

    if (key === 'expr_laugh') {
      eyes = '<path d="M34 45 Q39 39 44 45 M56 45 Q61 39 66 45" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>';
      mouth = '<path d="M38 59 Q50 75 62 59 Z" fill="var(--accent, #5ea1ff)" fill-opacity="0.7" stroke="currentColor" stroke-width="2"/>';
    } else if (key === 'expr_gentle') {
      mouth = '<path d="M42 63 Q50 67 58 63" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (key === 'expr_wink') {
      eyes = '<path d="M34 45 Q39 40 44 45" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="61" cy="44" r="3.2" fill="currentColor"/>';
    } else if (key === 'expr_blush') {
      extra = '<ellipse cx="34" cy="56" rx="6" ry="3" fill="#fb7185" fill-opacity="0.55"/><ellipse cx="66" cy="56" rx="6" ry="3" fill="#fb7185" fill-opacity="0.55"/>';
      mouth = '<path d="M44 63 Q50 66 56 63" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (key === 'expr_smirk') {
      extra = '<line x1="34" y1="36" x2="45" y2="38" stroke="currentColor" stroke-width="2"/><line x1="55" y1="38" x2="66" y2="35" stroke="currentColor" stroke-width="2"/>';
      mouth = '<path d="M41 64 Q53 66 61 59" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
    } else if (key === 'expr_serious') {
      extra = '<line x1="34" y1="36" x2="46" y2="40" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><line x1="66" y1="36" x2="54" y2="40" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
      mouth = '<line x1="42" y1="64" x2="58" y2="64" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
    } else if (key === 'expr_surprised') {
      eyes = '<circle cx="39" cy="43" r="4.5" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="61" cy="43" r="4.5" fill="none" stroke="currentColor" stroke-width="2.2"/>';
      mouth = '<ellipse cx="50" cy="64" rx="5" ry="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/>';
    } else if (key === 'expr_pout') {
      extra = '<circle cx="35" cy="60" r="5" fill="#fb7185" fill-opacity="0.3"/><circle cx="65" cy="60" r="5" fill="#fb7185" fill-opacity="0.3"/>';
      mouth = '<path d="M44 63 Q50 59 56 63" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (key === 'expr_calm') {
      mouth = '<line x1="43" y1="63" x2="57" y2="63" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (key === 'expr_sad') {
      extra = '<line x1="34" y1="40" x2="45" y2="36" stroke="currentColor" stroke-width="2"/><line x1="66" y1="40" x2="55" y2="36" stroke="currentColor" stroke-width="2"/><path d="M36 52 Q35 58 37 61" stroke="#38bdf8" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
      mouth = '<path d="M42 66 Q50 60 58 66" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (key === 'expr_tease') {
      eyes = '<path d="M34 45 Q39 40 44 45" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="61" cy="44" r="3" fill="currentColor"/>';
      mouth = '<path d="M40 60 Q50 65 60 60" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M46 62 L46 69 Q50 73 54 69 L54 62 Z" fill="#fb7185" stroke="currentColor" stroke-width="1.5"/>';
    }
    return `<svg viewBox="0 0 100 100" class="gs-pose-svg" aria-hidden="true">${baseHead}${eyes}${extra}${mouth}</svg>`;
  }

  function renderCardSvg(card) {
    if (!card) return '';
    const key = String(card.diagram || '');
    if (card.category === 'composition') return renderCompositionSvg(key);
    if (card.category === 'gaze') return renderGazeSvg(key);
    if (card.category === 'expression') return renderExpressionSvg(key);
    return renderPoseSvg(key);
  }

  function splitPromptTokens(text) {
    const raw = String(text || '');
    const out = [];
    let buf = '';
    let brace = 0;
    let inQuote = false;
    let esc = false;
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      if (esc) { buf += ch; esc = false; continue; }
      if (ch === '\\') { buf += ch; esc = true; continue; }
      if (ch === '"') { inQuote = !inQuote; buf += ch; continue; }
      if (!inQuote) {
        if (ch === '{') brace += 1;
        else if (ch === '}' && brace > 0) brace -= 1;
        else if (ch === ',' && brace === 0) {
          const trimmed = buf.trim();
          if (trimmed) out.push(trimmed);
          buf = '';
          continue;
        }
      }
      buf += ch;
    }
    const tail = buf.trim();
    if (tail) out.push(tail);
    return out;
  }

  function parseTagList(tagString) {
    return splitPromptTokens(tagString).map(t => t.trim()).filter(Boolean);
  }

  function isLeadingAnchorToken(tok) {
    const low = String(tok || '').trim().toLowerCase().replace(/^\\+/, '');
    if (!low) return false;
    if (/^(masterpiece|best quality|good quality|high quality|absurdres|highres|newest|recent|safe|sensitive|nsfw|questionable|explicit|solo|\d+(?:girl|boy|other)s?)$/.test(low)) return true;
    if (/^score_\d+/.test(low)) return true;
    if (low.includes('\\(') || low.includes('(')) return true;
    return false;
  }

  function removeCardTagsFromPrompt(promptText, card) {
    const tokens = splitPromptTokens(promptText);
    const targetSet = new Set(parseTagList(card?.tags).map(t => t.toLowerCase()));
    if (!targetSet.size) return { text: tokens.join(', '), removedCount: 0 };
    const kept = [];
    let removedCount = 0;
    for (const tok of tokens) {
      if (targetSet.has(tok.toLowerCase())) {
        removedCount += 1;
        continue;
      }
      kept.push(tok);
    }
    return { text: kept.join(', '), removedCount };
  }

  function applyCardTagsToPrompt(promptText, card, previousCard = null) {
    const prevRemoved = previousCard && previousCard.id !== card?.id
      ? removeCardTagsFromPrompt(promptText, previousCard).text
      : String(promptText || '');
    const tokens = splitPromptTokens(prevRemoved);
    const newTags = parseTagList(card?.tags);
    if (!newTags.length) return { text: tokens.join(', '), tagsAdded: [] };

    const newSet = new Set(newTags.map(t => t.toLowerCase()));
    const filtered = tokens.filter(t => !newSet.has(t.toLowerCase()));

    let insertAt = 0;
    while (insertAt < filtered.length && isLeadingAnchorToken(filtered[insertAt])) {
      insertAt += 1;
    }
    filtered.splice(insertAt, 0, ...newTags);
    return { text: filtered.join(', '), tagsAdded: newTags };
  }

  function filterCards(cards, { category = 'pose', group = '', query = '', includeNsfw = false } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const g = String(group || '').trim();
    return (Array.isArray(cards) ? cards : BUILTIN_CARDS).filter(card => {
      if (!card) return false;
      if (category && card.category !== category) return false;
      if (!includeNsfw && card.nsfw === true) return false;
      if (g && card.group !== g) return false;
      if (!q) return true;
      const hay = `${card.title || ''} ${card.group || ''} ${card.description || ''} ${card.tags || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function normalizeCustomPack(raw) {
    const arr = Array.isArray(raw) ? raw : (Array.isArray(raw?.cards) ? raw.cards : []);
    const allowedCats = new Set(CATEGORIES.map(c => c.id));
    const seenIds = new Set();
    const out = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const title = String(item.title || '').trim().slice(0, 60);
      const tags = String(item.tags || '').trim().slice(0, 400);
      const category = allowedCats.has(String(item.category || '').trim()) ? String(item.category).trim() : 'pose';
      if (!title || !tags) continue;
      const id = String(item.id || `custom_${Date.now()}_${out.length}`).trim().slice(0, 64);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      out.push({
        id,
        category,
        group: String(item.group || '사용자 카드').trim().slice(0, 32) || '사용자 카드',
        title,
        description: String(item.description || '').trim().slice(0, 240),
        tags,
        nsfw: item.nsfw === true,
        diagram: String(item.diagram || 'stand').trim(),
        custom: true,
        ...(typeof item.imageUrl === 'string' && item.imageUrl.trim() ? { imageUrl: item.imageUrl.trim() } : {})
      });
      if (out.length >= 200) break;
    }
    return out;
  }

  return {
    CATEGORIES,
    BUILTIN_CARDS,
    renderCardSvg,
    splitPromptTokens,
    parseTagList,
    filterCards,
    applyCardTagsToPrompt,
    removeCardTagsFromPrompt,
    normalizeCustomPack
  };
});
