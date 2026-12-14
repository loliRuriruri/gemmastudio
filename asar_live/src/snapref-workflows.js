'use strict';

// Official Anima SnapRef v3 and MOSS SnapRef workflow library & reference presets.
// Pure data catalog: never executes external workflow JSONs or installs arbitrary nodes.
(function (root) {
  const ANIMA_WORKFLOW_REVISION = 'b956e7786a0fe55ce3f02178dcb75015c2369932';
  const MOSS_WORKFLOW_REVISION = 'faabbf73fc62a34d56dc89b22f9af5d93e342b18';
  const LAST_VERIFIED_DATE = '2026-12-14';

  const HF_WORKFLOW_BASE = `https://huggingface.co/0ppxnhximxr/snapref-v3/blob/${ANIMA_WORKFLOW_REVISION}/workflows/`;
  const GH_MOSS_WORKFLOW_BASE = `https://github.com/ArcAnima/SnapRef/blob/${MOSS_WORKFLOW_REVISION}/comfyui_nodes/snapref_moss/workflows/`;

  const SUPPORT_STATUSES = Object.freeze(['FULL', 'PARTIAL', 'UNSUPPORTED', 'NOT APPLICABLE', 'UNVERIFIED']);

  const OFFICIAL_WORKFLOWS = Object.freeze([
    {
      id: 'snapref_v3',
      component: 'anima',
      filename: 'snapref_v3.json',
      pinnedHash: 'ef6717e45b6446a5803a8fb29dbbeaf618a074a8',
      category: 'Character & Style',
      description: 'Anima v3 기본 고급 노드(SnapRef) 기반 캐릭터+화풍 동시 참조 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRef',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio는 v3 SnapRefSimple(선형 강도 1.0) 또는 레거시 SnapRef(Advanced)로 의미상 동등한 그래프를 제출합니다. Advanced 전용 ref_guidance/multi_layout=stitch/use_batch/ref_caption은 기본값(off/separate/빈 문자열)을 사용합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRef -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'cs (Character & Style)',
        strength: 1.0,
        strengthNote: 'Advanced 노드 로그 스케일 0 (= Simple 선형 1.0)',
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트 (score_7, safe, 1girl, solo, 행동/배경)',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'cs',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_character_mode',
      component: 'anima',
      filename: 'snapref_v3_character_mode.json',
      pinnedHash: 'f7a89860d95e0b7738d87fd4bcf504a2408c776a',
      category: 'Character Only',
      description: '캐릭터 외형만 참조하고 화풍·작가 태그는 프롬프트/모델로 제어하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_character_mode.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRef',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio SnapRef Character 모드(mode="Character")로 동일하게 제출됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRef(mode=char) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'char (Character)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '캐릭터 행동 + 원하는 화풍/작가 태그',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'char',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_simple',
      component: 'anima',
      filename: 'snapref_v3_simple.json',
      pinnedHash: 'b1ef7af2bbf58cdcb1270e37b99389a35c510fce',
      category: 'Simple 노드',
      description: 'SnapRefSimple(8슬롯 선형 강도) 단일 노드를 사용하는 공식 표준 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_simple.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefSimple',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio 기본 v3 제출 그래프가 SnapRefSimple과 1:1 일치합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRefSimple -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'cs (Character & Style)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'cs',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_style',
      component: 'anima',
      filename: 'snapref_v3_style.json',
      pinnedHash: 'f6010c7e885219c758f4b720f9e4c3b7a3799d40',
      category: 'Style Only',
      description: 'SnapRefSimple 노드로 화풍만 참조하고 인물/장면은 프롬프트에 작성하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_style.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefSimple',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio Style 모드(mode="Style")로 동일하게 제출됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRefSimple(mode=Style) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'style (Style Only)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '캐릭터 외형·의상·장면을 직접 프롬프트에 기술',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'style',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_style_advanced',
      component: 'anima',
      filename: 'snapref_v3_style_advanced.json',
      pinnedHash: '10c9824cffa5dfd171743f9ce044d9fbda806ef6',
      category: 'Style Only / 다중 화풍 참조',
      description: 'Advanced SnapRef 노드(style 모드, 가로 구도 1216x832) 기반 화풍 참조 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_style_advanced.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRef',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: '단일/다중 화풍 참조 모두 SnapRefSimple(mode="Style", 최대 8장) 또는 레거시 Advanced SnapRef로 동일하게 지원됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRef(mode=style) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'style (Style Only)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '1216x832',
        positivePrompt: '캐릭터 외형·의상·장면을 직접 프롬프트에 기술',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'style',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_multi_reference',
      component: 'anima',
      filename: 'snapref_v3_multi_reference.json',
      pinnedHash: '0ad1cd7ab05b654a5cddf13545a5853adb29a8f5',
      category: '동일 캐릭터 다중 참조',
      description: '동일 인물의 여러 각도/전신·얼굴 참조 이미지를 함께 입력하는 다중 참조 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_multi_reference.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRef',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio는 SnapRefSimple로 최대 8장의 동일 캐릭터 참조(separate 레이아웃 동등)를 지원합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRef(image + image_2) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'cs (동일 캐릭터 다중 참조)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'cs',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_multi_reference_weights',
      component: 'anima',
      filename: 'snapref_v3_multi_reference_weights.json',
      pinnedHash: 'e9fcb92bdd6dab3ba92cbda781e0afcb64d9dde1',
      category: '동일 캐릭터 다중 참조 (가중치 조절)',
      description: '동일 캐릭터 다중 참조에서 슬롯별 비중(예: 1.0 vs 0.4)을 차등 적용하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_multi_reference_weights.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRef',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio 카드별 강도 슬라이더(0~2) 및 2슬롯 Blend 바가 SnapRefSimple strength_1..8에 직접 매핑됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRef(weight_1=1.0, weight_2=0.4) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'cs (가중치 차등 1.0 / 0.4)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'cs',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_mix',
      component: 'anima',
      filename: 'snapref_v3_mix.json',
      pinnedHash: 'fd3b114460d40308a7378cb7d0dc3c7c18d97979',
      category: 'Mix 역할별 참조',
      description: 'SnapRefSimple Mix 모드로 캐릭터 이미지와 별도 화풍 이미지를 역할별로 조합하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_mix.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefSimple',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio Mix 모드 카드(char/style/cs 역할 선택, 최대 8장)와 1:1 동등합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRefSimple(mode=Mix, mix_roles) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'mix (char + style 역할별 참조)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트 (sitting at a cafe table 등)',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'mix',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_mix_sockets',
      component: 'anima',
      filename: 'snapref_v3_mix_sockets.json',
      pinnedHash: '732af46aa0e78f6aca58bbdf601fd3eebf8bd5bc',
      category: 'Mix 소켓 노드',
      description: 'SnapRefMixSockets 노드(character/character_2/style/style_2 소켓)로 역할별 이미지 배치를 연결하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_mix_sockets.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefMixSockets',
      gemmaNodeClass: 'SnapRefSimple / SnapRefMixSockets',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio는 기본 Mix에서 더 유연한 8슬롯 SnapRefSimple을 제출하며, 레거시 v3 Mix 모드에서는 SnapRefMixSockets 그래프도 직접 지원합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader + LoadImage -> SnapRefMixSockets -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'mix (character + style sockets)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '832x1216',
        positivePrompt: '장면 중심 프롬프트',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'mix',
        snapRefTwoCharacters: false,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_two_characters',
      component: 'anima',
      filename: 'snapref_v3_two_characters.json',
      pinnedHash: '0894156f12ab77ac3bb2ab8262db711ec73397a9',
      category: 'Two Characters / 이미지 한 장 + 텍스트 캐릭터',
      description: '서로 다른 두 캐릭터(2장 참조 또는 1장+프롬프트 2인물 묘사)를 한 장면에 생성하는 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_two_characters.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefSimple',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio는 two_characters=true로 2장 서로 다른 인물 참조 및 1장+텍스트 캐릭터(인원 태그 2girls/2boys/1boy,1girl 일치 검증 포함)를 모두 지원합니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRefSimple(two_characters=true) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'cs + two_characters (1~2명)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: true,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '1216x832',
        positivePrompt: '2girls, cowboy shot, walking, side-by-side 등 인원 태그 일치 필수',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'cs',
        snapRefTwoCharacters: true,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_v3_two_characters_mix',
      component: 'anima',
      filename: 'snapref_v3_two_characters_mix.json',
      pinnedHash: '2725a9a89d497468f23cbef04d1a4077f7db4a01',
      category: 'Two Characters + Style',
      description: '두 명의 서로 다른 캐릭터(char,char)와 별도 화풍(style)을 함께 조합하는 복합 Mix 워크플로우',
      sourceUrl: `${HF_WORKFLOW_BASE}snapref_v3_two_characters_mix.json`,
      modelVersion: 'SnapRef v3 (Anima Base v1.0)',
      nodeVersion: 'faabbf73fc62a34d56dc89b22f9af5d93e342b18',
      revision: ANIMA_WORKFLOW_REVISION,
      nodeClass: 'SnapRefSimple',
      gemmaNodeClass: 'SnapRefSimple',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio Mix + 두 캐릭터 토글(mix_roles="char,char,style", two_characters=true)로 1:1 제출됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (anima-base-v1.0.safetensors)',
        clip: 'CLIPLoader (qwen_3_06b_base.safetensors, stable_diffusion)',
        vae: 'VAELoader (qwen_image_vae.safetensors)',
        nodeOrder: 'UNETLoader -> SnapRefSimple(mode=Mix, mix_roles="char,char,style", two_characters=true) -> KSampler -> VAEDecode -> SaveImage',
        refRole: 'mix (char, char, style) + two_characters',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: true,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.5,
        seed: 20261029,
        resolution: '1216x832',
        positivePrompt: '2girls, cowboy shot, walking, side-by-side 등 인원 태그 일치 필수',
        negativePrompt: 'worst quality, low quality, score_1..3, artist name, blurry, jpeg'
      },
      presetPatch: {
        kind: 'anima',
        checkpoint: 'anima-base-v1.0.safetensors',
        steps: 28,
        cfg: 4.5,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefMode: 'mix',
        snapRefTwoCharacters: true,
        snapRefFidelity: 1.0,
        snapRefStrengthLinear: 1.0
      }
    },
    {
      id: 'snapref_moss',
      component: 'moss',
      filename: 'snapref_moss.json',
      pinnedHash: '123df031721ea4a521aa16e57e6560f516f29837',
      category: 'MOSS Simple 노드',
      description: 'SnapRefMoss 기본 노드 + MOSS Base BF16 + 1024x1024 표준 참조 워크플로우 (최대 4장, 자동 배경 제거)',
      sourceUrl: `${GH_MOSS_WORKFLOW_BASE}snapref_moss.json`,
      modelVersion: 'SnapRef Moss v1 PRE1 (MOSS-Image Base BF16)',
      nodeVersion: 'a2980cf5490705b1b1edbdc24f215a8cc88994fd',
      revision: MOSS_WORKFLOW_REVISION,
      nodeClass: 'SnapRefMoss',
      gemmaNodeClass: 'SnapRefMossAdvanced',
      checkpointRequirement: 'moss_image_base_bf16.safetensors',
      supportStatus: 'PARTIAL',
      parityNote: 'GemmaStudio는 더 많은 제어(마스크/배경 옵션/Fidelity)를 제공하는 SnapRefMossAdvanced로 동등 기능을 구현합니다. 공식 체크포인트 moss_image_base_bf16.safetensors 미설치 환경에서는 Base INT8 ConvRot로 대체 실행됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (moss_image_base_bf16.safetensors)',
        clip: 'CLIPLoader (qwen3.5_9b_bf16.safetensors, moss_image)',
        vae: 'VAELoader (flux2-vae_small.safetensors)',
        slg: 'SkipLayerGuidanceDiTSimple (single_layers="22")',
        nodeOrder: 'UNETLoader -> SnapRefMoss -> ModelSamplingAuraFlow(shift=5) -> SkipLayerGuidanceDiTSimple(22) -> KSampler -> VAEDecode -> SaveImage',
        refRole: '동일 캐릭터 최대 4장 참조 (가중치 지원)',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.0,
        seed: 'randomize',
        resolution: '1024x1024',
        positivePrompt: 'rating:general, 1girl, solo, sitting on a bench in a park...',
        negativePrompt: 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact'
      },
      presetPatch: {
        kind: 'moss',
        checkpoint: 'moss_image_base_bf16.safetensors',
        fallbackCheckpoint: 'moss_image_base_int8_convrot.safetensors',
        steps: 28,
        cfg: 4.0,
        sampler: 'euler',
        scheduler: 'simple',
        size: '1024x1024',
        slg: true,
        snapRefStrength: 1.0,
        snapRefFidelity: 1.0,
        snapRefBackground: 'auto'
      }
    },
    {
      id: 'snapref_moss_advanced',
      component: 'moss',
      filename: 'snapref_moss_advanced.json',
      pinnedHash: '168d4d5279cc49c4c12638dc9e6e3283a987e45f',
      category: 'MOSS Advanced 노드',
      description: 'SnapRefMossAdvanced 노드 (최대 4장 IMAGE+MASK, 개별 weight, Auto/Remove/Keep, isnetis, SLG 22)',
      sourceUrl: `${GH_MOSS_WORKFLOW_BASE}snapref_moss_advanced.json`,
      modelVersion: 'SnapRef Moss v1 PRE1 (MOSS-Image Base BF16)',
      nodeVersion: 'a2980cf5490705b1b1edbdc24f215a8cc88994fd',
      revision: MOSS_WORKFLOW_REVISION,
      nodeClass: 'SnapRefMossAdvanced',
      gemmaNodeClass: 'SnapRefMossAdvanced',
      checkpointRequirement: 'moss_image_base_bf16.safetensors',
      supportStatus: 'FULL',
      parityNote: 'GemmaStudio MOSS SnapRef 그래프는 SnapRefMossAdvanced, SLG 22, IMAGE+MASK 연결, Auto/Remove/Keep를 직접 제출합니다. 공식 BF16 체크포인트 미설치 시 Base INT8 ConvRot로 동작하며 공식 BF16과 구분 표시됩니다.',
      lastVerifiedDate: LAST_VERIFIED_DATE,
      spec: {
        loader: 'UNETLoader (moss_image_base_bf16.safetensors)',
        clip: 'CLIPLoader (qwen3.5_9b_bf16.safetensors, moss_image)',
        vae: 'VAELoader (flux2-vae_small.safetensors)',
        slg: 'SkipLayerGuidanceDiTSimple (single_layers="22")',
        nodeOrder: 'UNETLoader -> SnapRefMossAdvanced(image_1..4, mask_1..4, weight_1..4, auto) -> ModelSamplingAuraFlow(shift=5) -> SkipLayerGuidanceDiTSimple(22) -> KSampler -> VAEDecode -> SaveImage',
        refRole: '동일 캐릭터 최대 4장 + 마스크 + 개별 weight',
        strength: 1.0,
        fidelity: 1.0,
        twoCharacters: false,
        sampler: 'euler',
        scheduler: 'simple',
        steps: 28,
        cfg: 4.0,
        seed: 'randomize',
        resolution: '1024x1024',
        positivePrompt: 'rating:general, 1girl, solo, sitting on a bench in a park...',
        negativePrompt: 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact'
      },
      presetPatch: {
        kind: 'moss',
        checkpoint: 'moss_image_base_bf16.safetensors',
        fallbackCheckpoint: 'moss_image_base_int8_convrot.safetensors',
        steps: 28,
        cfg: 4.0,
        sampler: 'euler',
        scheduler: 'simple',
        size: '1024x1024',
        slg: true,
        snapRefStrength: 1.0,
        snapRefFidelity: 1.0,
        snapRefBackground: 'auto'
      }
    }
  ]);

  const OFFICIAL_REFERENCE_PRESETS = Object.freeze({
    animaOfficial: Object.freeze({
      id: 'animaOfficial',
      component: 'anima',
      title: 'Anima SnapRef 공식 레퍼런스 프리셋',
      checkpoint: 'anima-base-v1.0.safetensors',
      checkpointLabel: 'Anima Base v1.0',
      steps: 28,
      cfg: 4.5,
      sampler: 'euler',
      scheduler: 'simple',
      shift: 3,
      strength: 1.0,
      strengthAdvancedLog: 0,
      fidelity: 1.0,
      turboNotice: '공식 Base 기준(28스텝·CFG 4.5)과 GemmaStudio Turbo 최적화(8스텝·CFG 1)는 별도로 관리됩니다. Turbo v1.2b CFG 1 조건에서는 Fidelity 조절 효과가 관찰되지 않았습니다.',
      modeGuides: Object.freeze({
        cs: 'Character & Style: 인물 외형과 화풍은 참조 이미지가 담당하므로 장면·행동·배경 중심 프롬프트를 작성하세요.',
        char: 'Character: 캐릭터 외형은 참조 이미지가 유지하고, 원하는 화풍·작가 태그는 프롬프트에 별도로 지시하세요.',
        style: 'Style: 참조 이미지의 화풍만 반영하므로 캐릭터 외형과 장면을 모두 프롬프트에 직접 작성하세요.',
        mix: 'Mix: 참조 이미지마다 Char / Style / C&S 역할을 구분해 지정하세요.',
        two_characters: 'Two Characters: 2girls / 2boys / 1boy, 1girl 등 인원 태그를 참조 이미지 구성과 일치시키세요.'
      })
    }),
    mossOfficial: Object.freeze({
      id: 'mossOfficial',
      component: 'moss',
      title: 'MOSS SnapRef 공식 레퍼런스 프리셋',
      checkpoint: 'moss_image_base_bf16.safetensors',
      checkpointLabel: 'MOSS Base BF16',
      steps: 28,
      cfg: 4.0,
      sampler: 'euler',
      scheduler: 'simple',
      size: '1024x1024',
      slg: 22,
      strength: 1.0,
      fidelity: 1.0,
      background: 'auto',
      fallbackNotice: '기존 Base INT8 ConvRot 및 SFT 설정은 그대로 보존됩니다. 공식 BF16 체크포인트가 없으면 공식 프리셋으로 위장하지 않고 별도 다운로드 승인 또는 기존 INT8 프리셋 사용을 안내합니다.'
    })
  });

  function resolvePresetAvailability(presetId, installedModels = []) {
    const preset = OFFICIAL_REFERENCE_PRESETS[presetId];
    if (!preset) {
      return { ok: false, available: false, reason: 'unknown_preset', missingCheckpoint: '' };
    }
    const modelSet = new Set((Array.isArray(installedModels) ? installedModels : []).map(m => String(m || '').toLowerCase()));
    const target = preset.checkpoint.toLowerCase();
    const available = modelSet.has(target);
    if (available) {
      return { ok: true, available: true, preset, selectedCheckpoint: preset.checkpoint, missingCheckpoint: '' };
    }
    const fallbackCheckpoint = preset.component === 'moss'
      ? (modelSet.has('moss_image_base_int8_convrot.safetensors')
        ? 'moss_image_base_int8_convrot.safetensors'
        : (modelSet.has('moss_image_sft_int8_convrot.safetensors') ? 'moss_image_sft_int8_convrot.safetensors' : ''))
      : '';
    return {
      ok: true,
      available: false,
      preset,
      missingCheckpoint: preset.checkpoint,
      fallbackCheckpoint,
      approvalRequired: preset.component === 'moss',
      message: preset.component === 'moss'
        ? `공식 체크포인트(${preset.checkpoint})가 설치되어 있지 않습니다. 별도 다운로드 승인이 필요하며, 현재는 설치된 INT8 최적화 프리셋을 구분해 사용할 수 있습니다.`
        : `공식 체크포인트(${preset.checkpoint})가 설치되어 있지 않습니다.`
    };
  }

  function evaluateWorkflowSupport(workflow, env = {}) {
    if (!workflow || typeof workflow !== 'object') return { status: 'UNVERIFIED', reason: 'invalid_workflow' };
    if (workflow.component === 'anima') {
      const hasSimple = env.snapRefSimpleNode !== false;
      const hasV3 = env.snapRefV3Duo !== false;
      if (!hasSimple && workflow.nodeClass === 'SnapRefSimple') {
        return { status: 'PARTIAL', reason: 'SnapRefSimple v3 노드 미확인' };
      }
      if (workflow.spec?.twoCharacters && !hasV3) {
        return { status: 'PARTIAL', reason: 'SnapRef v3 어댑터 또는 two_characters 지원 미확인' };
      }
      return { status: workflow.supportStatus, reason: workflow.parityNote };
    }
    if (workflow.component === 'moss') {
      const models = new Set((Array.isArray(env.installedMossModels) ? env.installedMossModels : []).map(m => String(m || '').toLowerCase()));
      const hasBf16 = models.has('moss_image_base_bf16.safetensors');
      if (!env.snapRefMossNode) {
        return { status: 'UNSUPPORTED', reason: 'snapref_moss 노드가 설치되어 있지 않습니다.' };
      }
      if (!hasBf16) {
        return {
          status: 'PARTIAL',
          reason: '노드 그래프는 동등 지원되나 공식 체크포인트(moss_image_base_bf16.safetensors)가 미설치 상태입니다 (INT8 대체 가능).'
        };
      }
      return { status: workflow.supportStatus, reason: workflow.parityNote };
    }
    return { status: workflow.supportStatus || 'UNVERIFIED', reason: workflow.parityNote || '' };
  }

  function mergeDynamicCatalog(env = {}, dynamicState = {}) {
    const catalogByComp = dynamicState?.workflowCatalog || {};
    const verifiedMap = dynamicState?.verifiedWorkflowHashes || {};
    const knownFilenames = { anima: new Set(), moss: new Set() };

    const items = OFFICIAL_WORKFLOWS.map(wf => {
      knownFilenames[wf.component]?.add(wf.filename);
      const compCatalog = catalogByComp[wf.component] || null;
      const remoteEntry = compCatalog?.entries?.[wf.filename] || null;
      const remoteHash = String(remoteEntry?.oid || '');
      const verified = verifiedMap[wf.id] || null;
      const evaluated = evaluateWorkflowSupport(wf, env);

      if (remoteHash && wf.pinnedHash && remoteHash !== wf.pinnedHash) {
        if (verified && verified.hash === remoteHash && SUPPORT_STATUSES.includes(verified.status) && verified.status !== 'UNVERIFIED') {
          return {
            ...wf,
            revision: compCatalog.revision || wf.revision,
            remoteHash,
            changeState: 'verified-update',
            lastVerifiedDate: verified.verifiedAt ? String(verified.verifiedAt).slice(0, 10) : wf.lastVerifiedDate,
            effectiveSupportStatus: verified.status,
            effectiveSupportReason: verified.note || `변경된 공식 해시(${remoteHash.slice(0, 8)}) 호환성 검증 완료`
          };
        }
        return {
          ...wf,
          revision: compCatalog.revision || wf.revision,
          remoteHash,
          changeState: 'modified',
          effectiveSupportStatus: 'UNVERIFIED',
          effectiveSupportReason: `공식 워크플로우 파일 해시가 변경되었습니다 (${wf.pinnedHash.slice(0, 8)} -> ${remoteHash.slice(0, 8)}). 호환성 재검증 전까지 UNVERIFIED로 표시됩니다.`
        };
      }

      return {
        ...wf,
        remoteHash: remoteHash || wf.pinnedHash || '',
        changeState: 'unchanged',
        effectiveSupportStatus: evaluated.status,
        effectiveSupportReason: evaluated.reason
      };
    });

    for (const compKey of ['anima', 'moss']) {
      const compCatalog = catalogByComp[compKey];
      const entries = compCatalog?.entries && typeof compCatalog.entries === 'object' ? compCatalog.entries : {};
      for (const filename of Object.keys(entries).sort()) {
        if (knownFilenames[compKey].has(filename)) continue;
        const entry = entries[filename] || {};
        const slug = filename.replace(/\.json$/i, '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase();
        const id = `dynamic_${compKey}_${slug}`;
        const verified = verifiedMap[id] || null;
        const isExplicitlyVerified = Boolean(verified && entry.oid && verified.hash === entry.oid && SUPPORT_STATUSES.includes(verified.status) && verified.status !== 'UNVERIFIED');
        const status = isExplicitlyVerified ? verified.status : 'UNVERIFIED';
        items.push({
          id,
          component: compKey,
          filename,
          pinnedHash: '',
          remoteHash: String(entry.oid || ''),
          changeState: isExplicitlyVerified ? 'verified-new' : 'new',
          isDynamic: true,
          category: '신규 공식 워크플로우',
          description: `공식 저장소에서 새로 감지된 워크플로우 파일 (${filename}). 외부 JSON/스크립트 자동 실행 금지.`,
          sourceUrl: entry.sourceUrl || (compKey === 'anima' ? `${HF_WORKFLOW_BASE}${filename}` : `${GH_MOSS_WORKFLOW_BASE}${filename}`),
          modelVersion: compKey === 'moss' ? 'SnapRef Moss' : 'SnapRef v3',
          nodeVersion: compCatalog?.revision || '',
          revision: compCatalog?.revision || '',
          nodeClass: '미검증',
          gemmaNodeClass: '호환성 검증 대기',
          supportStatus: status,
          effectiveSupportStatus: status,
          effectiveSupportReason: isExplicitlyVerified
            ? (verified.note || `신규 공식 워크플로우(${String(entry.oid).slice(0, 8)}) 호환성 검증 완료`)
            : '공식 저장소에서 새로 발견된 워크플로우입니다. 호환성 검증 및 수동 매핑 완료 전까지 UNVERIFIED 상태이며 자동 실행하지 않습니다.',
          parityNote: '외부 워크플로우 JSON 자동 실행/임의 노드 설치는 차단되어 있습니다.',
          lastVerifiedDate: isExplicitlyVerified && verified.verifiedAt ? String(verified.verifiedAt).slice(0, 10) : '미검증',
          presetPatch: null
        });
      }
    }

    return items;
  }

  function mapWorkflowToFormPatch(workflowId, env = {}, dynamicState = null) {
    const catalog = dynamicState ? mergeDynamicCatalog(env, dynamicState) : null;
    const dynWf = catalog ? catalog.find(item => item.id === workflowId) : null;
    if (dynWf && dynWf.effectiveSupportStatus === 'UNVERIFIED') {
      return { ok: false, error: `미검증(UNVERIFIED) 또는 변경된 공식 워크플로우(${dynWf.filename})는 호환성 검증 완료 전까지 설정을 불러올 수 없습니다.` };
    }
    const wf = OFFICIAL_WORKFLOWS.find(item => item.id === workflowId);
    if (!wf || !wf.presetPatch) {
      return { ok: false, error: '알 수 없거나 프리셋 매핑이 검증되지 않은 공식 워크플로우입니다.' };
    }
    const p = wf.presetPatch;
    if (wf.component === 'anima') {
      return {
        ok: true,
        workflowId: wf.id,
        filename: wf.filename,
        component: 'anima',
        autoGenerate: false,
        overwritePrompts: false,
        fields: {
          steps: p.steps,
          cfg: p.cfg,
          sampler: p.sampler,
          scheduler: p.scheduler,
          snapRefMode: p.snapRefMode,
          snapRefTwoCharacters: Boolean(p.snapRefTwoCharacters),
          snapRefFidelity: p.snapRefFidelity,
          snapRefStrengthLinear: p.snapRefStrengthLinear
        },
        recommendedCheckpoint: p.checkpoint,
        notice: `${wf.filename}의 검증된 생성 설정(스텝 ${p.steps}, CFG ${p.cfg}, ${p.sampler}/${p.scheduler}, 모드 ${p.snapRefMode})만 적용했습니다. 기존 프롬프트와 참조 이미지는 덮어쓰지 않습니다.`
      };
    }
    const avail = resolvePresetAvailability('mossOfficial', env.installedMossModels || []);
    return {
      ok: true,
      workflowId: wf.id,
      filename: wf.filename,
      component: 'moss',
      autoGenerate: false,
      overwritePrompts: false,
      checkpointAvailable: avail.available,
      missingCheckpoint: avail.missingCheckpoint,
      fields: {
        steps: p.steps,
        cfg: p.cfg,
        sampler: p.sampler,
        scheduler: p.scheduler,
        size: p.size,
        slg: Boolean(p.slg),
        snapRefStrength: p.snapRefStrength,
        snapRefFidelity: p.snapRefFidelity,
        snapRefBackground: p.snapRefBackground
      },
      recommendedCheckpoint: avail.available ? p.checkpoint : (avail.fallbackCheckpoint || ''),
      notice: avail.available
        ? `${wf.filename}의 공식 Base BF16 권장 설정(1024×1024, 28스텝, CFG 4.0)을 적용했습니다.`
        : `${wf.filename}의 샘플링/SnapRef 설정(1024×1024, 28스텝, CFG 4.0, SLG 22)을 적용했습니다. 공식 체크포인트(${p.checkpoint})는 미설치 상태이므로 설치된 모델 선택은 유지합니다.`
    };
  }

  function listWorkflows(env = {}, dynamicState = null) {
    return mergeDynamicCatalog(env, dynamicState || {});
  }

  const api = {
    ANIMA_WORKFLOW_REVISION,
    MOSS_WORKFLOW_REVISION,
    LAST_VERIFIED_DATE,
    SUPPORT_STATUSES,
    OFFICIAL_WORKFLOWS,
    OFFICIAL_REFERENCE_PRESETS,
    resolvePresetAvailability,
    evaluateWorkflowSupport,
    mergeDynamicCatalog,
    mapWorkflowToFormPatch,
    listWorkflows
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SnapRefWorkflows = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
