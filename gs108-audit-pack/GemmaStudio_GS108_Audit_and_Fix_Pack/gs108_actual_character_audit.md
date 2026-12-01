# gs108 캐릭터·검색·pilot 소스 감사

검사 수준은 후보 ASAR 원문 대조와 격리 제품 함수 실행이다. ZIP 소스 7개와 후보 ASAR의 대응 내용을 비교한 뒤, 후보 내부의 src/prompt-extractor.js를 그대로 사용했다. ZIP에 포함된 활성 매니페스트와 CSV 2개는 실제 바이트를 복제했다. 기존 한국어 이름 사전, FCDB 입력, 작가 HTTP 오류, 정상 200 응답, 작성기 답변, 파일 잠금은 fixture다. 원본·운영 앱·운영 서버·설치 파일은 수정하거나 실행하지 않았다.

## 1. 자동 RS v2가 요청 인물과 슬롯을 보존하지 못함 · P1 · GS-29/30

- **근거** source/renderer.js:5728–5755에서 v2를 선택하고 source/main.js:5695–5703에서 최대 6명을 전달한다. 그러나 실제 ASAR src/prompt-extractor.js:455–476·636–648·651–682·685–700의 이름 추출·핀·사전 매칭·병합이 각각 최대 3개이고 같은 canonical을 합친다. main.js:5353–5359에서 ID를 부여할 때 최초 인물 수·순서·원문 구간이 이미 유실됐다.
- **재현** 기존 이름 사전을 대신한 등록 6인 fixture와 모든 인물의 로컬 외형을 두었다. 3인 pilot 외의 3명은 성공 캐시 fixture다. 4인/6인 요청이 모두 3인으로 writer 계약을 통과했다. “왼쪽의 하츠네 미쿠와 오른쪽의 하츠네 미쿠”는 한 canonical, 한 ID였다. FCDB true fixture에서도 상한과 동일 인물 중복 결과가 같았다.
- **재현** 감우+하츠네 미쿠+미등록 OC 아리나는 3명을 유지해야 한다. 실제 main.js:5342–5351은 알려진 이름이 하나라도 있으면 잔여 이름 추출을 건너뛰며, 5393–5433은 외형이 없는 인물을 결과에서 빼고, 5724–5730은 외형 결과로만 writer 인원·ID를 만든다. writer에 원문은 남았지만 2인 스키마가 강제됐다. 모의 2인 답은 llm/ok, OC 없는 rsPeople로 반환됐다. 감우+OC와 외형 OFF의 알려진 2인은 writer 전송 0회와 invalid/unassigned였다. 5772–5778에 이름과 ID 대응표도 전달하지 않는다.
- **재현** 응답을 [s2,s1]로 주면 해당 ID의 외형은 맞게 붙지만 최종 슬롯이 [s2,s1]로 바뀌었다(main.js:5587–5605·5817–5835). legacy의 모호한 “girl one; girl two”에도 첫 빈 슬롯부터 감우·미쿠 외형을 붙인다(5635–5654). v2의 ID 누락·중복·미등록·문자열 배열 거부와 수동 세미콜론 조각별 호출은 유지할 구현이다.
- **최소 보완** 원문 등장 구간과 입력 슬롯 기준의 2–6인 계획을 외형 조회에서 분리한다. 미확인 대상의 원문과 ID를 유지하고 writer에 ID-이름 대응표를 보낸 뒤 결과를 기존 슬롯 순서로 배치한다. 기술설계 03 §10.1·10.3과 후속 04 §3.3.

## 2. 한국어 다인 의도 귀속과 RS 최종 색 조립 단절 · P1 · GS-26–28

- **근거** ASAR src/prompt-extractor.js:651–682는 실제 발견한 한국어 별칭/위치를 버리고 영어 표시명과 canonical만 반환한다. main.js:5353–5354·5396·5425·5508–5515는 영어 표시명으로 한국어 조건 파서를 호출한다. character-profiles.js:424–434는 그 이름/canonical이 원문 절에 있을 때 다인 소유자를 설정한다.
- **재현** 후속 04의 “미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에”로 실제 외형 진입점을 호출했다. 미쿠는 pilot의 기본 청록 머리/눈과 소매, 감우는 기본 파란 머리/보라 눈과 기존 복장이 남았다. 미쿠의 흰 머리, 좌우 눈, 정장, 제외 기록, 감우의 keep/코트는 모두 빠졌다. 기존 evidence.test.cjs:280–307처럼 한국어 이름을 미리 주입하면 병합 함수 자체는 해당 연산을 만든다.
- **재현** 앞 단계의 소유자만 한국어로 보정하고 실제 finishRsLayoutV2에 “1girl, white hair, blue eyes, pink eyes, sitting”을 주어도 미쿠 최종은 “1girl, sitting, hatsune_miku, twintails, suit”였다. 감우 기본 파란 머리·보라 눈도 같이 빠졌다. ASAR extractor:755–769·802–828에서 전체 요청에 대한 색 플래그로 양쪽 인물의 병합 색과 writer 문장의 해당 색을 함께 덜기 때문이다. main.js:5443–5448 및 extractor:519–525에도 eyeSides 전송이 없다. “미쿠는 흰 머리, 빨간 머리”는 분리된 두 replace를 생성하나 첫 색을 채택하고 unresolved가 비었다(character-profiles.js:501–507).
- **최소 보완** 원문 조건을 인물 ID와 묶어서 작성기와 최종 조립에 전달하고 명시 색·기본색·좌우 정보 및 상충을 인물별로 보존한다. 기술설계 03 §10.2와 후속 04 §3.3.

## 3. 파일에는 pilot 작가가 있지만 UI와 검색 v2 온라인 결과가 누락됨 · P1 · GS-17–24

- **작가 UI** 실제 ZIP pilot과 외부 403 fixture에서 renderer.js:4068–4098의 runCreatorArtistSearch에 wlop을 주면 v2 0회, v1 1회, 기존 main.js:5104–5143의 autocomplete 및 tag-index 전송 2회와 UI 후보 0건이다. 같은 환경 searchDanbooruTagsV2(main.js:5233–5249) 직접 호출은 wlop/category 1, 외부 전송 0회이고 refresh의 403도 wlop을 보존한다. 나머지 실제 pilot 작가 세 명의 입력도 artistQuery(ASAR extractor:913–922) 유효 문자열이므로 같은 기존 경로를 탄다.
- **v2 온라인** Danbooru 공식 AutocompleteService의 일반 tag 결과 형식을 따라 category 0 landscape 한 행을 HTTP 200으로 주었다. 기대는 landscape 한 건이다. 실제 v2는 전송 1회, autocomplete:ok, status:empty, items:[]였다. main.js:5220–5230은 top-level row.name만 읽는데 공식 결과는 value·label·category·tag를 제공한다. 5251–5286에 기존 tag-index 보완도 없다. 공식 소스는 danbooru/danbooru commit c65d48bc2337f659c2c3685eb4f5b0d427497744의 app/logical/autocomplete_service.rb 207·263줄이다. [공식 구현](https://github.com/danbooru/danbooru/blob/c65d48bc2337f659c2c3685eb4f5b0d427497744/app/logical/autocomplete_service.rb)
- IPC v2는 general 0·3·5, artist 1, work 3, character 4를 적용하고 이미 알려진 괄호 canonical을 바로 반환한다(prompt-search.js:14–31·128–131). UI 일반/작품/작가의 경로는 모두 v2로 통합되지 않았으며 상태도 버린다(renderer.js:3757–3773·3776–3798·3889–3915·4068–4090). 레거시 캐릭터 선택 화면은 별도 CSV IPC다(renderer.js:9070–9222, main.js:7395–7446). 사용자 별칭 저장소는 미연결이다. v2의 미등록 한국어 검색도 모의 네트워크 실패에서 unmapped 대신 unavailable이었고, 취소된 wlop은 cancelled와 pilot 항목을 함께 반환했다.
- **최소 보완** 기존 v1 호환 IPC를 유지하고, UI의 비어 있지 않은 검색을 local-first 경로로 연결한다. 공식 결과를 canonical과 category로 정규화한 뒤 공용 category 필터를 적용한다. 모의 403과 정상 200을 같은 제품 위젯/IPC 경로로 확인한다. 기술설계 03 §8·9.2, 후속 04 §4.1–4.2.

## 4. pilot 데이터는 정상이나 활성 자료 검증과 교체 복구가 없음 · P1 · GS-23

- 파일 해시는 캐릭터 fc2f681f0e9bf6537534d394f164f50ef35d4a1a33bc307fd37a852f3decead5, 작가 4752deb9aac8863519edbed78f053d0d1d6a675a029e4f1f3e37dc88bf6f32ae다. 캐릭터 원본 바이트 뒤에 작가 원본 바이트를 붙인 15bf80dfb01365ed78e79865f979b7f5a727c1ec9b0f16f5df8f9946830e5921은 활성 manifest와 일치한다. 캐릭터 3행 감우·하츠네 미쿠·유키 미쿠 및 작가 4행 wlop·ciloranko·as109·chen_bin 범위다. ask는 활성 manifest의 미포함 목록에 있다. 가져오기 직후 산출물에는 미포함 필드가 없다. 업스트림 전체 스트림은 이 검사에서 검산하지 않았다.
- **재현** staging 작가 CSV에 짧은 행을 붙이고 manifest.localSha256을 64자리 0으로 바꾸면 거부와 기존 조회 유지가 기대된다. 실제 activateDataset은 ok:true였고 새 active CSV 파서가 row-errors를 보고했다(character-profiles.js:330–350). main.js:5314–5332는 CSV 검사 결과, 행 수, 해시 없이 자료를 로드한다. importer:129–169도 기대 파일 검증과 실제 활성화를 연결하지 않는다.
- **재현** 두 번째 rename만 EBUSY를 던지게 하면 active가 없어지고 -previous만 남았다. 함수가 ok:false·previousKept:false를 반환했다. 새 시작의 조회는 active만 읽는다. 실제 Windows 잠금의 재현을 의미하지 않는다. catalog.test.cjs:13–31·98–105의 잘못된 헤더 단독 검사와 불완전 매니페스트 검사는 위 흐름을 검증하지 않는다.
- **최소 보완** 사전 구조·개수·주요 키·해시를 검증한 뒤 교체하고, 교체 실패 시 기존 active를 조회할 수 있도록 복구한다. 기술설계 03 §9.3, 후속 04 §4.3.

## 5. 새 핀 정책 기본값은 연결됐으나 기존 폼의 체크 단독 변경은 유실 · P2 · GS-29

- 실제 renderer의 saveCreatorForm·restoreCreatorForm·creatorPinPolicyVersion과 이벤트 등록을 격리했다. 새 폼의 첫 핀 저장은 실행/저장 v2였다. 무버전 기존 폼의 복원·일반 저장은 v1이었다. 기존 폼에서 체크만 바꾸면 실행 v2·저장 v1이고 바로 재열면 둘 다 v1이었다. 별도의 저장을 한 뒤 재열면 둘 다 v2였다.
- renderer.js:5157–5167·7150–7155의 저장 이벤트 목록에 체크박스가 빠졌다. 2941–2945의 페이지 change는 시간 추정 표시용이다. 실제 외형 조회에 v1을 전달하면 핀 감우만, v2에선 감우와 별도 등록 미쿠까지 나온다. 미등록 OC는 1번에서 별도 확인했다.
- **최소 보완** 체크 변경을 폼 저장에 연결한다. 기존 폼 일반 편집에서 v1 유지와 새 폼 첫 핀 저장에서 v2 유지를 회귀 검사한다. 기술설계 03 §10.1, 후속 04 §3.3.

## 6. pilot과 FCDB 외형 보강은 조건부로 연결 · P2 · GS-24/25

- ZIP의 pilot만 놓고 빈 캐시와 레거시 이름 사전 부재를 모델링했다. v2의 character/감우는 하드코딩 별칭으로 category 4 적중했지만, 실제 자동 외형의 “감우와 하츠네 미쿠”는 하드코딩 이름이 있는 하츠네 미쿠만 반환했다. 이름 인덱스가 legacy danbooru-characters.csv/추가 CSV를 읽고 pilot/PromptSearch 별칭을 사용하지 않기 때문이다(main.js:4754–4762·4921–4965·5345·5364). 실제 설치 환경에 해당 이름 사전이 없다는 증거는 아니다.
- 별도 생성한 레거시 CSV 최소 fixture로 이름을 등록하면 같은 문장에서 감우의 blue_hair/purple_eyes와 미쿠의 aqua_hair/aqua_eyes를 실제 ZIP pilot에서 조회했다. 빈 성공 캐시였고 관련 태그 전송 0회다. 별도 FCDB fixture의 false는 해당 자료를 합치지 않고, true는 감우에 wool_coat만 추가하고 large_breasts·wide_hips·cowboy_shot을 걸렀다. 하위 FCDB 흰 머리는 pilot 파란 머리를 덮지 않았다. 추가 코트는 traitSources에 출처가 없었다. 켜더라도 인물 상한·중복·OC 결과는 같았다.
- 별도 성공 캐시 fixture [large_breasts,solo,long_hair,blue_eyes,red_hair]를 ZIP pilot 밖의 핀 oc_not_in_pilot 키에 저장하자 실제 외형 반환에서 공용 자동 제외 태그 세 개가 들어갔다. 설치 캐시에 해당 값이 있다는 뜻은 아니다. main.js:5372–5379는 온라인 원 traits를 저장하며 character-profiles.js:206–250는 저장 성공값에 공용 필터를 적용하지 않는다. 실제 온라인 frequency에만 0.3을 적용하고 CSV에서 빈도를 만들지 않는 동작은 확인했다.
- reviewed-local은 모듈 병합에 있으나 프로덕션 외형 입력에 공급원이 연결되지 않았고, 사용자 수정 읽기는 연결됐다. 새 편집 UI 및 전량 색인은 현재 결함 확인에 필요하지 않다.
- **최소 보완** 이름 로컬 별칭과 실제 외형 진입의 canonical을 연결하고, 자동 성공 캐시에도 같은 필터와 구체적 출처를 적용한다. 기술설계 03 §9, 후속 04 §4.

## 재현

- 스크립트 audit/gs108_20261202/character-repro/verify.cjs, 출력 output.txt. EVIDENCE_ROOT에 압축 해제된 증거 ZIP의 루트를 지정한다. CANDIDATE_ASAR는 선택 재정의다. 별도 extractor 복사본은 필요 없다.
- 명령은 EVIDENCE_ROOT=/path/to/gs108-evidence-2026-12-02 node verify.cjs 이다.
- 원래 catalog/search/subjects/rs-layout/pilot/evidence 시험에 있는 모듈 수준 단정과 실제 제품 호출 재현을 구분했다. 전체 Node 시험과 Electron/설치·실제 큐 검사는 여기에서 수행하지 않았다.
