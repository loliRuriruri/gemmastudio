# Korean Danbooru tag data: notice

- Source: 단보루 태그툴, https://danbooru-tag.mephistopheles.moe/ (pages read through `POST /api/data
  {major, page}`, the same endpoint the site's own page uses, 50 tags per page).
- Fields kept per tag: Danbooru tag, Korean name, Korean keywords, category (major/minor) with Korean
  group names from the site's category table, post count, Korean description.
  The descriptions look machine-written (the site footer says "Powered by Gemini, Neon & HeroUI") and
  paraphrase Danbooru wiki content.
- Licence: **the site states none** (no licence, terms or contact found on 2026-12-15), and no public
  repository or dump was found (web search, links on the site, the site's JS bundle). The project owner
  decided on 2026-12-15 to adopt the data for Gemma Studio, a personal project. If the operator publishes
  a repository, dump or terms, record them here and prefer that source.
- Rebuild: `node scripts/fetch-danbooru-ko-tags.cjs fetch` (serial, ~1.5 s between requests, every page cached
  in `scripts/.cache/danbooru-ko/`, resumable) then `node scripts/fetch-danbooru-ko-tags.cjs build`, which writes
  `ko-tags.json` and `manifest.json` (source, revision, counts, sha256). The app itself never calls the site.
- `.gitattributes` keeps `ko-tags.json` byte-exact (LF) so the manifest sha256 holds.
