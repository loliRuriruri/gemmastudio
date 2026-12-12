# GemmaStudio SnapRef v3 · 승인된 범위와 검증표

기준 커밋 `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8` · Phase 0 승인 2026-12-13 KST

이 문서는 기존 작업 지시서에서 아래 네 항목을 대체한다. [Phase 0 감사 보고서](C:/TEST/snapref-v3-complete-audit.md)의 기준점과 나머지 검증 범위는 이어서 적용한다. 이 표의 합격 조건은 구현 진행 상태와 별개다.

| 기존 조항 | 승인된 변경 |
|---|---|
| §7.4 Compare | SnapRef 활성 상태에서의 Style DNA OFF/ON 비교는 **DEFERRED**. 참조 설정 단독 비교와 최종 프롬프트까지 달라질 수 있는 실사용 비교를 지원한다. |
| §9 Style DNA | SnapRef 활성 상태는 기존 `SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`을 적용한다. v1.2.0, Retake, 기존 저장 스키마, DGX 분석 연결, 기존 테스트를 보존한다. |
| SR16 | SnapRef 활성 시 기존 Style DNA 차단과 최종 프롬프트 보호, 비활성 시 기존 Anima Style DNA 적용·Retake 동작을 회귀 검증한다. |
| 최종 Gate | 기존 Style DNA 동작 보호와 SR16 통과가 필수다. SnapRef와 Style DNA 병용은 Gate에서 제외한다. |

## 검증 매트릭스

모든 항목은 Phase 0 근거를 재사용한다. 후보에서 검증하기 전에는 합격으로 표시하지 않는다.

| ID | 합격 조건 |
|---|---|
| SR01–03 | C&S, Character, Style 각 대표 생성 성공 |
| SR04 | 같은 인물 한 장과 얼굴·전신 다중 참조 비교 |
| SR05–06 | 두 인물 이미지 조합과 이미지 1장+텍스트 상대 검증 |
| SR07–09 | 캐릭터+화풍, 두 인물+화풍, 화풍 여러 장의 제출 및 생성 |
| SR10–12 | 고정 시드에서 이미지별 0/0.4/0.5/1, 0 제외와 Fidelity 적용을 확인. Base와 Turbo CFG 1을 구별 |
| SR13–14 | UI·IPC·그래프에서 8장, 9번째, 세 번째 활성 캐릭터, 0·빈 칸·재정렬·삭제·교체·누락 검증 |
| SR15 | 역할별 자연어·태그 처리와 최종 제출 양성 프롬프트 검증 |
| SR16 | 활성 시 v1.2.0 Style DNA 차단 및 동결 요청 거부, 비활성 시 기존 프롬프트·Retake 검증. 병용 비교는 DEFERRED |
| SR17–19 | 세트 저장·복원, 결과 재참조·시드 복원, Compare 대기열·원본 설정 유지 |
| SR20 | SnapRef OFF·기존 그래프·I2I·MOSS·LoRA·FAST/DETAIL/LAKIS·갤러리 회귀 검증 |
| HF01 | 참조별 파일 선택·붙여넣기·숫자·슬라이더와 0 제외 |
| HF02 | 네 모드, 1장+텍스트, 2장+화풍, 동일인·다중 화풍, 세 번째 인물 차단 |
| HF03 | 세 비율과 Fidelity 0~1/0.05, 기존 해상도 유지 |
| HF04 | 접힌 샘플링 설정, 양·음 프롬프트, 사용 시드 표시 및 재사용 |
| HF05 | 결과 이미지 표시·확대·저장, 초기화 범위 |
| HF06 | 공개 예제 7개와 기능이 대응하는 입력으로 검증. 자동 제출 방지 |
| HF07 | 빈 참조와 모두 0의 명시적 처리, 파일 크기·누락·손상 안내 |
| HF08 | 아래 사용자 Space 사례의 의도 충돌 안내 및 정상 혼합 기능 검증 |

## HF08 사용자 사례

[공식 Space](https://huggingface.co/spaces/0ppxnhximxr/snapref-v3)에서 두 참조 이미지의 외형과 기계식 의상이 한 인물에 섞인 사례다. 기록된 설정은 C&S, 강도 1.0/1.0, Fidelity 1.0, 시드 442743729, Portrait, Two characters ON이다.

```text
1girl, solo, full body, sitting, cafe, holding cup, smile, window, day, sunlight, indoors, depth of field
```

1girl, solo와 Two characters ON의 의도 충돌을 생성 전에 안내한다. 정상 혼합 비교에서는 Two characters OFF로 고정하고 1.0/1.0과 1.0/0.4를 비교한다. 얼굴·의상의 특징 반영을 관찰한다. 강도를 정확한 얼굴·의상 분리 비율로 설명하지 않는다. 원본 참조를 확보하지 못하면 권한이 있는 합성 참조로 기능 동등성을 검증한다.

## 후보 패키징

기준 ASAR의 SHA-256은 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`다. 격리 후보는 기준 ASAR와 검증된 기존 sidecar 58개에서 시작한다. 후보 ASAR 헤더, 실제 sidecar 해시, 시작 기준 해시를 모두 대조한다. 저장소 동명 파일 57개의 불일치는 후속 OCR/vendor 유지보수 기록으로 남긴다. 최종 검증은 후보 ASAR로 UI·IPC·그래프·GPU·결과 메타데이터를 확인하고 원상 복구 절차를 점검한다.
