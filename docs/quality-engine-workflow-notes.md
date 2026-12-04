# Studio Anima Quality Engine Architecture & License Notes (GS108 v1.9)

## 1. Visual Pipeline Block Architecture (API-Equivalent)

Both **GemmaStudio (`asar_live/src/anima-pipeline.js` + `main.js`)** and **Imagination Studio (`app/anima_quality.py` + `app/anima.py` + `spark/spark_generate.py`)** execute identical two-stage ComfyUI API graphs when `DETAIL` is enabled, guaranteeing clean `_original` preservation and visual stage separation:

```mermaid
flowchart LR
  subgraph S1["Stage 1: Base Generation (First Pass)"]
    M1["UNETLoader + LoRAs\n(postprocessModelRef)"] --> SRef{"SnapRef / Spectrum?\n(First Pass Only)"}
    SRef --> KS1["KSampler / RS Multi-Char\n(14 -> KSampler -> VAEDecode)"]
    KS1 --> ORIG["Preserve *_original.png\n(Exact First Pass)"]
  end

  subgraph S2["Stage 2: Face & Eyes Detection / Refinement"]
    ORIG -. "DGX2 LoadImage / Gemma In-Memory [image]" .-> SAM["SAM3_Detect (threshold=0.65)\n-> MaskToSEGS (drop_size=24)"]
    SAM --> DET{"DETAIL Mode?"}
    DET -- "전용 (LAKIS)" --> LD["LAKIS_DETAIL (GPL-3.0-only)\nTurbo: steps=1, face_denoise=0.0001 (Eye Freq Only)\nBase/Aesthetic/Refiner: steps=8, denoise=0.24"]
    DET -- "일반 (General)" --> DFE["DetailerForEach (GPL-3.0)\nFace + Eyes SEGS Passes"]
  end

  subgraph S3["Stage 3: Learned Tile Upscale"]
    LD --> LS["LAKIS_SCOPE (MIT)\nRealESRGAN_x4plus_anime_6B.pth\nsteps=2, denoise=0.06, tile=768, overlap=192, quality=true"]
    DFE --> USDU["UltimateSDUpscale (GPL-3.0)\nRealESRGAN_x4plus_anime_6B.pth\nGemma 512x512 / DGX2 768x768, steps=4"]
  end

  subgraph S4["Stage 4: Final Output & Disclosure"]
    LS --> SAVE["SaveImage + PNG tEXt Metadata\n(anima quality / anima quality nodes / generation size)"]
    USDU --> SAVE
  end
```

### API Graph Equivalency
- **FAST**: Single pass (`14 -> KSampler -> VAEDecode -> SaveImage`), zero detector/upscaler overhead; optional `DiTSpectrumPatch` (`Base`/`Aesthetic` only, disabled on `Turbo CFG 1.0`).
- **DETAIL 전용 (LAKIS)**: Pre-SnapRef model (`postprocessModelRef` in GemmaStudio; `postprocess_model` in `app/anima.py`) feeds Stage 2 (`CheckpointLoaderSimple(sam3.1_multiplex_fp16.safetensors) -> SAM3_Detect(0.65) -> MaskToSEGS(24) -> LAKIS_DETAIL -> LAKISScopeUpscaleModelLoader(RealESRGAN_x4plus_anime_6B.pth) -> LAKIS_SCOPE -> SaveImage`). GemmaStudio connects the Stage 1 image tensor directly in-memory while saving `pp_original` (`_original`) in parallel; Imagination Studio preserves `_original.png` on disk first and passes it via `LoadImage` into pass 2.
- **DETAIL 일반**: `SAM3_Detect(0.65) -> MaskToSEGS(24) -> DetailerForEach -> UpscaleModelLoader(RealESRGAN_x4plus_anime_6B.pth) -> UltimateSDUpscale -> SaveImage`.
- **Non-Silent Failure & `_original` Preservation**: First pass is written to `*_original.png` before invoking Stage 2; any postprocess failure preserves `*_original.png` and raises an explicit error rather than silently downgrading to `FAST`.
- **Mutual Exclusion**: `DETAIL` and Lanczos `1.5x` postprocess cannot run simultaneously (`postprocess: "none"` enforced when `mode === "detail"`).

---

## 2. Independent Component & License Boundaries

| Component | License | Location / Role | Redistribution Constraint |
|---|---|---|---|
| `ComfyUI-LAKIS-Detail` | **GPL-3.0-only** | `LAKIS_DETAIL`, `LAKIS_FACE_SCOPE`, `LAKIS_VRAM_GATE` | Standalone backend nodes only; `native_controls.py` & `web/` removed (`NOTICE.md` updated) |
| `ComfyUI-LAKIS-Fast-Refiner` | **MIT** | `LAKIS_SCOPE`, `LAKISScopeUpscaleModelLoader` | `LICENSE` & `NOTICE.md` preserved |
| `ComfyUI-Impact-Pack` | **GPL-3.0** | `SAM3_Detect`, `MaskToSEGS`, `DetailerForEach` | Upstream `LICENSE.txt` preserved |
| `ComfyUI_UltimateSDUpscale` | **GPL-3.0** | `UltimateSDUpscale` | Upstream `LICENSE` preserved |
| `ComfyUI-Spectrum-KSampler` | **MIT** | `DiTSpectrumPatch` | Upstream `LICENSE` preserved |
| `sam3.1_multiplex_fp16.safetensors` | **Meta SAM License** | `models/checkpoints/` | Local user-installed weight |
| `RealESRGAN_x4plus_anime_6B.pth` | **BSD-3-Clause** | `models/upscale_models/` | Xintao Wang et al. official weight |
