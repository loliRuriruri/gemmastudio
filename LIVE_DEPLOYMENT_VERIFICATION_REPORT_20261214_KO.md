# GemmaStudio 실배포 및 실장비 최종 검증 보고서 (2026-12-14)

## 1. 배포 기준 및 패키지 무결성

- **작업 브랜치:** `fix/active-llm-autoconnect-20261214`
- **배포 코드 커밋:** `a4282cc1451ae0e0f83572b6051656e54c9b4827` (`a4282cc`)
- **최종 통합 보고서 커밋:** `1fd414b8aa3fcb25b2db9cf4939b8ac20278e2bc` (`1fd414b`)
- **운영 배포 경로 및 SHA-256:**
  - `I:\GemmaStudio_Deployment\app\resources\app.asar`: `3,374,137` bytes, SHA-256 `7EEE761F5287C2A44B7E4614089010034A9A10B237947E6B25BB9F45F4275CB5`
  - `I:\GemmaStudio_Deployment\_dgx_work\shim\llama-server-shim.exe`: `6,827,520` bytes, SHA-256 `73AA2ECFD0D18069EAFF45DC2894A54FE0D8F6BE9C9C193F1D1886560E0C6A85`
  - `I:\GemmaStudio_Deployment\_dgx_work\Start-GemmaStudio-DGX.ps1`: SHA-256 `BEA5F8BFDF74BD3BEDCBCAC1C62B7E2A28DA333ADF474887205708F40887BC6F`
  - `I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked`: 58개 sidecar(`571,425` bytes) 변경 없이 보존
  - 기존 26MB 셰임 로그 안전 아카이브: `I:\GemmaStudio_Deployment\_dgx_work\shim\_shim.log.legacy-20261214-030732.bak` (`26,345,766` bytes), 신규 `_shim.log` 회전 계약 준수 확인(본문·토큰 비기록)
- **운영 롤백 백업 (`C:\Users\a4jud\spark-backups\prod-deploy-20261214\`):**
  - `app-pre-deploy-c6e2b4b.asar`: `3,344,636` bytes, SHA-256 `16239C598F1C2FD83E25553752E0C6313D0C4EBA14F8BA39EC4FD0CF4985C7B6`
  - `llama-server-shim-pre-deploy.exe`: `9,629,696` bytes, SHA-256 `905AC7AF129D9DD377E877B3C7D007790726F3BBB4A55A0C0482272969DB0DDF`
  - `Start-GemmaStudio-DGX-pre-deploy.ps1`: `11,308` bytes, SHA-256 `9B6248263DF09D154D3925DAC29F91697D54C4133DF13D5C5C103AB7620DE6F7`
  - `_shim-pre-deploy.log`: `26,345,766` bytes, SHA-256 `57B2D68AB19A31522D8BD9AFD12517850C5847979020ECF6766840DFCEF8005F`
  - Git 번들: `C:\Users\a4jud\spark-backups\studio-glm-autoconnect-20261214\gemmastudio-final-20261214.bundle` (`2,290,341` bytes, `90B9CE4ED2D66C80942D97B8E6D877162F664BAE5E7B9106B95363D3977FF799`)

## 2. 실장비 무재시작 모델 왕복 검증 (`shim PID 36876` · Electron 유지)

`Start-GemmaStudio-DGX.ps1`로 기동된 운영 GemmaStudio와 외부 셰임(`127.0.0.1:46454`)을 **재시작 없이** 유지한 상태에서 4단계 전환을 모두 통과했습니다.

1. **초기 상태 (`GLM-5.3-Flash`):** `upstream=http://192.168.0.70:8888`, `source=descriptor`, `/v1/chat/completions` 응답 `OK`.
2. **Qwen4 전환 (`Qwen4 DealignAI Q8 + Korean Fix`):** 전환 중 `/health` `state=switching` 감지 후 `generation=3`, `revision=390067391b56b8eb`로 자동 전환. 추론 응답 정상(`content=OK.`, `hasReasoning=true`).
3. **Qwen3.8 전환 (`DevelopingDad/Qwen3.8-Flash-Next-Uncensored-NVFP4-DGX-Spark`):** `generation=5`, `revision=42826cafb170ad7c` 자동 추적 및 추론 응답 `OK`.
4. **GLM-5.3 복귀 (`GLM-5.3-Flash`):** `generation=7`, `revision=ad4680a201f532b3` 자동 복귀 및 추론 응답 `OK`.

## 3. 대표 이미지 생성 및 기능 보존 확인

- **Anima Turbo v1.2b 대표 이미지 생성 (Live Creator ComfyUI `127.0.0.1:18313`, prompt `d57c6a50-bfb8-4e84-80fd-889b7e3936d7`):**
  - 상태: `success`
  - 저장 경로: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\output\FinalDeploySmoke_AnimaTurbo_00001_.png` (`707,142` bytes, `768x768`)
- **기존 기능 모듈 보존 확인:** 배포 ASAR 내 SnapRef(`snapref`), TagCanvas(`pose-card`), Style DNA(`style-dna-core`), FAST/DETAIL/LAKIS(`lakis`, `detail`), Anima Compiler(`anima-compiler`), MOSS(`moss`), Prompt Contract(`prompt-contract`) 및 58/58 sidecar 보존 확인.

## 4. 롤백 절차

1. `I:\GemmaStudio_Deployment\_dgx_work\Start-GemmaStudio-DGX.ps1 -Stop` 실행으로 Electron·셰임 종료
2. `C:\Users\a4jud\spark-backups\prod-deploy-20261214\`의 `app-pre-deploy-c6e2b4b.asar`, `llama-server-shim-pre-deploy.exe`, `Start-GemmaStudio-DGX-pre-deploy.ps1`를 운영 위치로 복원
3. `Start-GemmaStudio-DGX.ps1`로 재기동
