# Studio Phase 2 Recovery Inventory (v1.9.1)

Generated: 2026-12-04 13:28 KST  
Scope: **GemmaStudio** (`I:\GemmaStudio_Deployment\_dgx_work`, Windows RTX 5090) & **Imagination Studio** (`/home/dgx2/Imagination-Studio-by-keys-Wasserman`, DGX2).  
Preserved untouched: DGX1 LLM (`8000`), Control Center, CX7 power scripts, ComfyUI `8188`/`8195`/`8290`, user media (`/mnt/dgx2-ssd/DGX2/outputs` = `1,495` files).

## 1. Git Repositories, Branches, Tags & Recovery Bundles

| Component | Branch | Release Tag | Previous Baseline | Backup Bundle Path |
| --- | --- | --- | --- | --- |
| GemmaStudio | `master` | `gs108-r7-quality-engine-v1.9.1-20261204` | `95877115228d9e27048c770588b629cc8ad93eae` (`gs108-r7-quality-engine-v1.9-20261204`) | `I:\GemmaStudio_Deployment\_dgx_work\backup\gemma-gs108-v1.9.1.bundle` |
| DGX2 Imagination Studio | `feat/video-studio-engine-unification` | `anima-quality-engine-v1.9.1-20261204` | `d969c5bb` (`anima-quality-engine-v1.9-20261204`) | `I:\GemmaStudio_Deployment\_dgx_work\backup\imagination-anima-quality-v1.9.1.bundle` |

## 2. GemmaStudio ASAR Deployment & Backup (Windows)

- Live ASAR: `I:\GemmaStudio_Deployment\app\resources\app.asar` (`2,565,558 bytes`)
- Backup ASAR: `I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.gs108-r7-v1.9.1.bak`
- SHA256: `91982550E98A4E535A015AFED8CDCAED22714CE0556815EE16028AD420767CB9`

## 3. Custom Nodes Inventory

### Windows (`I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\custom_nodes`)
- `ComfyUI-Impact-Pack`: `429d0159ad429e64d2b3916e6e7be9c22d025c3c`
- `ComfyUI_RS_MultiCharacter_Sampler`: `64de1896f32d224525632fff2e52b0d89033fe21` (`https://github.com/raspie10032/ComfyUI_RS_MultiCharacter_Sampler.git`)
- `ComfyUI_UltimateSDUpscale`: `a5547db9e1d07d3318bb21e9e9c474f4c1e9c8df`
- Non-git local directories: `Anzhc-ComfyUI-Cosmos-Reference`, `ComfyUI-LAKIS-Detail`, `ComfyUI-LAKIS-Fast-Refiner`, `ComfyUI-MiniMax-H3-Turbo`, `comfyui-minimax-h3-blockcache-T8`, `ComfyUI-Spectrum-KSampler`, `GemmaStudio-H3ConditioningCache`, `GemmaStudio-H3PDMD`, `GemmaStudio-Krea2Edit`, `GemmaStudio-MotionBooster`, `GemmaStudio-VideoPreprocessor`, `snapref`, `snapref_moss`

### DGX2 (`/home/dgx2/.local/opt/tensorfold-studio/ComfyUI/custom_nodes`)
- `ComfyUI-H3-ContactSheet`: `3c8c8c66e69362e5abf9cf4c4e693baddab90ca3` (`https://github.com/matlowai/ComfyUI-H3-ContactSheet`)
- `ComfyUI-H3-Video-Upsampler`: `36cb612ec3df30094eeb4fec66f1528925ebba73` (`https://github.com/dntpi/ComfyUI-H3-Video-Upsampler`)
- `ComfyUI-SolAttn_triton`: `26d816ebd4f1e43a2c6e4d4759be3137f10a7a73` (`https://github.com/kijai/ComfyUI-SolAttn_triton`)
- `ComfyUI-piFlow`: `e0ca46f7a7dcd080d8ab1d759719e8bc046617f0` (`https://github.com/Lakonik/ComfyUI-piFlow.git`)
- `h3-relay`: `cf489b7f2472fdf33866fae36de49aea03ef464f` (`https://github.com/akatz-ai/h3-relay`)
- Non-git local directories: `ComfyUI-Impact-Pack`, `ComfyUI-LAKIS-Detail`, `ComfyUI-LAKIS-Fast-Refiner`, `ComfyUI-Spectrum-KSampler`, `ComfyUI-TensorFold-FL2VA-Hybrid`, `ComfyUI_RS_MultiCharacter_Sampler`, `ComfyUI_UltimateSDUpscale`, `snapref`, `tensorfold_h3`

## 4. Python Runtime Packages

### Windows ComfyUI `.venv` (`I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\.venv\Scripts\python.exe`)
`torch==2.13.0+cu130`, `torchaudio==2.11.0+cu130`, `torchvision==0.28.0+cu130`, `torchsde==0.2.6`, `safetensors==0.8.0`, `transformers==5.14.1`, `onnxruntime==1.32.0`, `opencv-python-headless==5.1.0.95`, `pillow==12.2.0`, `numpy==2.4.4`, `comfyui_frontend_package==1.59.6`, `comfyui-manager==4.2.2`, `comfy-kitchen==0.2.41`, `comfy-aimdo==0.6.0`

### DGX2 Venv (`/home/dgx2/.local/opt/tensorfold-studio/venv/bin/python`)
`torch==2.14.1+cu130`, `torchaudio==2.11.0+cu130`, `torchvision==0.29.1+cu130`, `torchsde==0.2.6`, `safetensors==0.8.0`, `transformers==5.22.2`, `fastapi==0.142.2`, `uvicorn==0.54.0`, `onnxruntime==1.31.1`, `pillow==12.3.0`, `comfyui_frontend_package==1.55.18`, `comfyui-manager==4.4.2`, `comfy-kitchen==0.2.41`, `comfy-aimdo==0.6.0`  
Additional drop-in Python path: `/home/dgx2/anima-phase2-dependencies/python`

## 5. Anima / Quality / SnapRef Model SHA256 Checksums

| File | SHA256 | Windows | DGX2 |
| --- | --- | --- | --- |
| `anima-aesthetic-v1.1.safetensors` | `3C1868387A3A1FF504BBB87C33678321965EAD381FCF87AFBD0264DAA600C082` | Installed | Installed |
| `anima-base-v1.0.safetensors` | `BD43B7CFFE1ED1153D9C41E7BEB2F18CB1273EAFBAA3AF3EDD6A173DC90A006E` | Installed | Installed |
| `anima-turbo-v1.2.safetensors` | `61399914175858DB09B03F329A93193277A8E682077695B5EE006C12FB22BE21` | Installed | Installed |
| `anima-turbo-v1.2b.safetensors` | `15E47432107D9786008F9F0E0825B84DB65F5B1A83F9CB6BDAE08BD612ABC25E` | Installed | N/A |
| `sam3.1_multiplex_fp16.safetensors` | `9BA99C92703C2E8B4F47DE2D34A539BB8E18923049E238B780D70DBE6368EB03` | Installed | Installed |
| `RealESRGAN_x4plus_anime_6B.pth` | `F872D837D3C90ED2E05227BED711AF5671A6FD1C9F7D7E91C911A61F155E99DA` | Installed | Installed |
| `snapref_v2s_pre1_fp8.safetensors` | `55A429F078D74F3E144A89D14AAAAEDBD9F51C2AC598728F8F0135A6E67A1600` | Installed | Installed |
| `snapref_v2a_fp8.safetensors` | `DABA95B57A54DE81E98DA1BDA9F3C939CE7F71681164FB92FBDAB4E053BC2782` | Installed | N/A |

## 6. DGX2 User Systemd Services & Drop-ins (`~/.config/systemd/user/`)

- `imagination-studio.service` (`spark`, `HOST=0.0.0.0`, `PREFIX=/home/dgx2/.local/opt/tensorfold-studio`) + drop-ins:
  - `70-voice-storage.conf` (`DRAMA3_EXTERNAL_WEIGHTS=/mnt/dgx2-ssd/DGX2/models/tts/studio-drama3`)
  - `80-media-volume.conf` (`STUDIO_MEDIA_EXTERNAL_ROOT=/mnt/dgx2-ssd/DGX2/outputs`)
- `imagination-studio-memguard.service` (`scripts/memguard.py run --url http://127.0.0.1:7870`)
- `comfyui-8190.service` (`spark/comfy.sh run`, `SPARK_MEMORY_FLOOR_MB=6000`) + `91-anima-quality-deps.conf` (`PYTHONPATH=/home/dgx2/anima-phase2-dependencies/python`)
- `comfyui.service` (port `8188`, `spark-eval-pih3/ComfyUI`) + `91-anima-phase2-qa.conf` (`PYTHONPATH=/home/dgx2/anima-phase2-dependencies/python`)
- `comfy-lan-proxy.service` (`8188->8190, 8189->8195`), `comfyui-8195-proxy.service`, `dgx1-qwen-tunnel.service` (`18000->127.0.0.1:8000` on `192.168.0.70`)

## 7. Verification Record

- `gemma-unit`: `120/120` pass (`node --test asar_live\tests\prompt\*.test.cjs`)
- `gemma-asar`: `ALL CHECKS PASSED` (`node verify-asar.js I:\GemmaStudio_Deployment\app\resources\app.asar asar_live`)
- `gemma-e2e`: `GEMMA_V191_MAINT_E2E_PASSED` (`task-7357`) + `SAFETY_FILTER_VERIFIED_OK`
- `dgx2-pytest`: `70 passed, 3 skipped` (`pytest tests/test_anima*.py tests/test_image_models.py tests/test_memory_guard.py`)
- `dgx2-e2e`: Cases 1-8 + Voice API `200` (`task-7276`, `task-7313`, `task-7327`), outputs count `1,495` preserved, transient ComfyUI files `0`
- `jev-evidence`: `docs/prompt-v2/evidence/jev-phase2-maint-v191.json`
