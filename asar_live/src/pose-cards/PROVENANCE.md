# Pose card data — provenance

- Source: TagCanvas Studio 1.5.1 (build 415), installed at `I:\TagCanvas Studio\_internal\resources\pose_cards\`.
- `cards.json` is copied byte-for-byte (schema 1, 638 cards: pose 315, composition 82, gaze 23, expression 218; NSFW 108).
  33 of the cards name an image that TagCanvas itself does not ship; they show a drawn diagram instead.
  sha256 `0ac2ca795f55b9d8b45612dc01f661d0419bd4c12eb91954ef3b7f531778c9b3`
- `images/*.webp` (605 files, ~8.6 MB) are copied unchanged from `pose_cards/images/`.
- `../pose-cards-data.js` is generated from `cards.json` by `scripts/build-pose-card-data.cjs`
  (CSP forbids fetch of local JSON in the renderer, so the data ships as a script).
- `.gitattributes` (`* -text`) keeps the bytes exact so the sha256 check in
  `tests/prompt/tagcanvas-style-cards.test.cjs` holds on every checkout.

## Notice

Pose, composition, gaze and expression cards and their thumbnails come from **TagCanvas Studio**
(1.5.1, build 415, `resources/pose_cards/`). They are bundled unchanged, with thanks to its author.
The project owner decided on 2026-12-15 to bundle them in Gemma Studio, a personal project
("해당 프로그램 및 사이트는 오픈소스로 … 적극 도입바람. 개인 프로젝트임 젬마스튜디오는").
TagCanvas's own EULA (`Readme_KR.txt` in its install folder) forbids selling it or putting it in a paid
product without the author's consent; keep Gemma Studio builds that contain this folder non-commercial.
No public source repository for TagCanvas was located while porting; if one is published, record its
URL and licence here.
