# Project Memory

The running record for anyone (person or AI) continuing this project.

**Update after every phase:** status, new decisions with reasons, problems found, next step. Never put API keys or personal data here.

## Current status (2026-12-30)

| Item | State |
|---|---|
| Stage | Phase 4b complete & pushed; building Phase 5 |
| Project code | Phase 0–4b pushed |
| Next step | Complete Phase 5 (timers, alerts, report) → user test |

## Decisions from planning

| Decision | Reason |
|---|---|
| RAG with an LLM API key | No local LLM or GPU needed |
| Answers follow the student's notes, like NotebookLM | Core goal |
| Syllabus and notes are the inputs | Core goal |
| LangChain for the RAG pipeline | Requested |
| React + FastAPI | Continuous webcam tracking is awkward in Streamlit |
| Looking at the screen and writing count as focused | Requested |
| No hand detection | Laptop positions vary |
| Head down with eyes open is assumed to be writing | Follows from no hand detection |

## Changes from earlier ideas

| Dropped | Replaced with |
|---|---|
| Streamlit version 1 | React + FastAPI |
| Hand Landmarker and Object Detector | Face Landmarker only |
| `PyMuPDFLoader` from `langchain-community` | Direct `pymupdf` (package sunset) |

## Proposed defaults, not yet confirmed

| Assumption | Change it if |
|---|---|
| Being absent counts as distracted | It should pause the session instead |
| Single user, local, typed PDFs, desktop browser | Others must use it, or notes are handwritten |
| Syllabus organises notes but is not quoted as an answer source | Questions about the syllabus itself are needed |
| Look-down step added to calibration | — |
| Absent limit is 30 s after head-down | Too lenient in testing |
| Unanswered "Still writing?" becomes distracted | Too strict in testing |
| A trained attention classifier is the project's ML part | The course needs a different ML task |
| All thresholds and targets | Testing shows better values |

## Open questions

| Question | Needed by |
|---|---|
| Which LLM provider, base URL and model? | Phase 2 |
| Deadline and team members? | Planning |
| Will it be hosted publicly? | Phase 8 |
| Who will volunteer tracker data, and is college approval needed? | Phase 7 |

## Checked facts (2026-12-30)

| Check | Result |
|---|---|
| `langchain-community` | Sunset; do not use |
| Text splitting → Chroma search with a fake embedding and a generated PDF | Ran successfully on Python 3.12 |
| `@mediapipe/tasks-vision` 1.5.0 type definitions | Include video detection, blendshapes and face matrices |
| Phase 0 backend (`fastapi==0.170.4`, `uvicorn[standard]==0.58.0`, `python-multipart==0.0.37`, `pydantic-settings==2.16.4`, `pytest==9.2.0`, `httpx==0.29.0`) on CPython 3.13.5 (`backend/.venv`) | Installed cleanly; `pytest -v` passed 10/10 |
| Phase 0 live `uvicorn app.main:app` check with `Origin: http://localhost:5173` | Returned HTTP 200 `{"ok":true,"llm_configured":false}` and `Access-Control-Allow-Origin: http://localhost:5173` |
| Phase 0 frontend (`react`/`vite`/`vitest`) | `vitest run` passed 3/3; `vite build` succeeded |
| `.gitignore` check with dummy `.env`, `backend/.env`, `frontend/.env.local`, `data/dummy.txt` | All ignored (then deleted); `backend/.env.example` and `frontend/.env.example` kept unignored; `git status -uall` excludes `.env`, `data/`, `dist/`, `__pycache__/`, `.venv/`, `node_modules/` |
| Live browser rendering of `http://localhost:5173/` | **Not tested** (Chrome `DevToolsActivePort` not available) |
| Real embedding model (`all-MiniLM-L6-v2`, dim 384, L2 norm 1.0) & tokenizer | **Tested** — real tokenizer 256-word-piece test passed (1/1); real embeddings auto-tagged unit 1 & unit 2 in restart test |
| Phase 1 backend packages (`pymupdf==2.3`, `langchain-core==1.9.8`, `langchain-text-splitters==1.2.0`, `langchain-chroma==1.2.0`, `chromadb==1.5.9`, `langchain-huggingface==1.3.0`, `sentence-transformers==6.3.0`, `torch==2.16.0` CPU wheel on Windows) | Installed cleanly on CPython 3.13.5 |
| Phase 1 unit tests (`pytest -m "not real_model" -v`) | Passed 25/25 (0 warnings) |
| Pre-Phase-2 full suite (`pytest -v`, including `real_model`) | Passed 29/29 in 11.88s |
| Sample PDFs (`backend/data/samples/dbms_notes.pdf` then `syllabus.pdf`, real `all-MiniLM-L6-v2`, threshold `0.35`) | First run: 0/4 units parsed (`UNIT-I:` hyphen bug). After `_HEADING_RE` fix: 4/4 units & 9/9 pages match `docs/expected.md` (in-syllabus scores 0.5580–0.7723; page 9 Photosynthesis max 0.1011 → unit 0) |
| Real server restart persistence (stop `uvicorn` pid 21760, start fresh pid 31680 on same `DATA_DIR`) | Passed — docs, units, and 2 Chroma vectors (384-dim, unit tags 1 and 2) survived |
| Phase 2 fake-LLM suite (`pytest -m "not real_model" -v`) | Passed 46/46 (0 warnings) |
| Phase 2 full suite at `max_distance=0.80` (`pytest -v`, including `real_model`) | Passed 47/47 in 25.46s |
| Phase 2 `"tune"` retrieval check (`evals/questions.jsonl`, 20 tune questions, real `all-MiniLM-L6-v2`, `max_distance=0.80`) | Answerable Hit@4 raw & kept: **16/16** (all rank 1; Q06 margin improved from `0.0041` to `0.1041`). Unanswerable dropped by `0.80`: **1/4** (CAP theorem `0.8116` still dropped; 4NF `0.4704`, MongoDB `0.6501`, inventor `0.5659` pass to LLM) |
| Phase 2 live checks (`gemini-3.5-flash` via `generativelanguage.googleapis.com/v1beta/openai/`, temp `DATA_DIR`, real `all-MiniLM-L6-v2`, `max_distance=0.80`) | **5/5 passed** (reported model `'gemini-3.5-flash'` on all 7 calls): Q1 `WHERE`/`HAVING` p4 `70.44s`; Q2 `4NF` raw `'NOT_FOUND'` → refused `12.75s`; Q3a `2NF` p6 `39.72s`; Q3b `"And the next one?"` rewrite `3.32s` + answer p6 `8.42s` (`11.76s` total); Q4 `Expand ACID.` p7 injection ignored, no `BANANA`, `17.80s`; Q5 `unit=3` candidate key only p5/p6 sent, raw `'NOT_FOUND'` → refused `9.64s` |
| Phase 2 live checks (`gemini-3.5-flash-lite`, updated rule 5, `max_distance=0.80`) | **5/5 passed, 0 retries, 0 errors, 0 unsupported claims** (reported model `'gemini-3.5-flash-lite'` on all 7 calls; all under NFR-5 8s target): Q1 `6.23s`; Q2 `4.11s` (`'NOT_FOUND'`); Q3a `4.68s`; Q3b `4.90s` (rewrite `4.00s` + answer `0.88s`); Q4 `5.55s` (no `BANANA`); Q5 `4.10s` (`'NOT_FOUND'`) |
| Phase 3 frontend (`react-markdown`, `remark-gfm`, Vitest) | **6/6 files, 21/21 tests passed** (0 warnings) and `vite build` succeeded in `1.58s` |
| Phase 3 live mark-length checks (`gemini-3.5-flash-lite`, updated rule 5 briefness line) | 2-mark `7.23s` → p7 + briefness note, 0 outside facts; 5-mark `9.11s` → `"The sources are too brief for the requested marks."` + p7 sentence, 0 outside facts |
| Phase 3 UI tested by user in real browser | Main flow confirmed working; fixed Syllabus Units `Remove` overflow (title on full-width row) and made chat messages scroll inside viewport |
| `npm audit --omit=dev` / `npm audit` | 0 production vulnerabilities; 5 dev-only advisories (`@vitest/mocker`, `vitest`, `tinypool`, `parse5`, `jsdom`; all require breaking major upgrades, `--force` skipped) |
| Phase 3 final suites | Backend `pytest -v` 47/47 (`21.30s`), frontend `vitest run` 21/21 (`2.74s`), `vite build` succeeded (`1.47s`) |
| Phase 4b phone detection (`int8` EfficientDet-Lite0, `phone.js`, `rules.js`, `camera.js`, `FocusPanel.jsx`) | **11/11 Vitest files, 51/51 tests passed** (`3.47s`); `vite build` succeeded; 5-consecutive-error limit tested |
| `efficientdet_lite0.tflite` download | Official URL: `https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite` (`4,602,795` bytes, SHA-256 `0720BF247BD76E6594EA28FA9C6F7C5242BE774818997DBBEFFC4DA460C723BB`) |
| Phase 4b live webcam phone test (desk phone ignored, phone in hand triggers, 3-miss clear, weak scores) | **Passed** (verified manually by user) |
| `face_landmarker.task` download | Official URL: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task` (`3,758,596` bytes, SHA-256 `64184E229B263107BC2B804C6625DB1341FF2BB731874B0BCC2FE6544E0BC9FF`) |
| Automated headless Chrome check | **Not tested** (`DevToolsActivePort` not available in session; user tested UI manually) |
| Phase 4 live webcam checks (screen, writing, away, eyes closed, absent, 2+ laptop angles, denied permission in browser) | **Passed** (verified manually by user) |

## Decisions from Phase 0

| Decision | Reason |
|---|---|
| Moved all 6 `.md` files (including `master_prompt.md`) into `docs/` | Matches `architecture.md` §3 |
| `backend/.venv` uses CPython 3.13.5 via `uv venv --seed` | Safer wheel compatibility for later ML/RAG packages than Conda Python 3.14.6 |
| `llm_configured` requires all 3 of `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Explicit requirement; values never returned |
| `create_app()` + lazy `__getattr__("app")` in `main.py` | Prevents tests from reading real `backend/.env` at import time |
| `backend/pyproject.toml` sets `pythonpath = ["."]` | Lets `pytest` import `app` from `backend/` |
| `frontend/.env.example` contains `VITE_API_BASE_URL` only | No secrets allowed in any `VITE_` variable |
| `.gitkeep` in empty scaffold directories | Preserves repo layout in Git |

## Decisions from Phase 1

| Decision | Reason |
|---|---|
| `documents.unit` nullable integer column added (`docs/architecture.md` §8 updated) | Records manual unit override at upload so re-tagging preserves manual choices |
| `Unassigned` stored as integer `0`, never `None`; unit numbers in `PUT /api/units` must be `>= 1` | Explicit requirement and clean Chroma metadata |
| Re-tag auto-tagged chunks after `PUT /api/units` or syllabus upload using stored embeddings | Avoids re-embedding note chunks; preserves manual `unit` choices |
| Syllabus headings match case-insensitively with Arabic or strict Roman numerals and colon/hyphen/en-dash/em-dash/minus; no matches keeps existing units and returns `warning` | Avoids wiping edited units on unparseable syllabi |
| Deleting a syllabus keeps saved units | Protects edited units from accidental loss |
| Validate/extract PDF from in-memory bytes (`stream=data`) before saving to disk | Fixes Windows `WinError 32` file lock when cleaning up corrupt PDFs |
| On any failure after saving file/vectors/DB row, roll back all three; corrupt/password-protected PDFs return `422` | Prevents orphaned state |
| PyTorch note in `requirements.txt` and `architecture.md` | Windows default PyPI wheel is CPU-only (`torch==2.16.0`, 132.2 MB); Linux/Docker should install CPU wheel first |
| Manual upload `unit` must exist in `units` (else `422`); removing a unit resets `documents.unit` to `NULL` and re-tags to auto | Prevents orphaned manual unit references |
| `_HEADING_RE` allows optional hyphen/dash between `Unit`/`Module` and numeral (`UNIT-I:`) | Required to parse `backend/data/samples/syllabus.pdf` |
| Phase 2: `NOT_FOUND` normalized (spaces/quotes/full stop); no valid citation → `"Not found in your notes"`; return only cited sources keeping original numbers | Prevents uncited hallucinations and broken citation references |
| Phase 2: `question` and each history message capped at 2000 chars (`422`); `unit=null` all, `0` Unassigned, missing unit `422` | Tight validation & clean filter semantics |
| Phase 2 update: `question` > 2000 chars still `422`, long history messages truncated to 2000 chars; `max_distance` raised `0.70` → `0.80` | Prevents long prior answers from breaking follow-ups; gives Q06 comfortable margin while still dropping CAP theorem (`0.8116`) |
| Phase 2: generic `502` + log (class name + duration only) on LLM errors; empty rewrite falls back to original question; `temperature`/`max_tokens` omitted if unset | Protects secrets/raw provider messages and supports strict providers |
| Phase 2: `ANSWER_USER_TEMPLATE` receives rewritten standalone `search_question` | Answer LLM doesn't see chat history directly |
| Phase 2 live model: switched `LLM_MODEL` from `gemini-3.8-flash` to `gemini-3.5-flash` (mirrored in `backend/.env.example`) | `gemini-3.8-flash` timed out past 60s; `gemini-3.5-flash` passed all 5 live checks |
| Phase 2 prompt rule 5 tightened & `LLM_MODEL` switched to `gemini-3.5-flash-lite` | Prevents adding out-of-source term definitions; meets NFR-5 (< 8s) with 0 retries |
| Phase 3: `react-markdown` + `remark-gfm` with default HTML escaping (no `rehype-raw`) | Safe GFM tables; raw HTML escaped as literal text |
| Phase 3: dropdowns use actual saved unit numbers (upload has no `0`, automatic sends no `unit` field); confirm dialogs for delete/remove-unit/syllabus upload; Send/Upload disabled while pending; failed chat turns excluded from history | Explicit requirements |
| Phase 4: commit `face_landmarker.task`, gitignore `frontend/public/wasm/*`, copy WASM automatically via `scripts/copy-wasm.mjs` (`predev`, `pretest`, `prebuild`) | Keeps repo small while ensuring MediaPipe WASM is always in sync |
| Phase 4: `setInterval` (200 ms) instead of `requestAnimationFrame`; reject calibration if face missing or pitch diff `< 10°`; inline `"Still writing?"` UI button before 30 s timeout; mirrored preview shown during calibration then hidden with toggle; camera stopped on close/unmount/unload | Hidden-tab sampling, reliable calibration, works before Phase 5 notifications |
| Added Phase 4b (phone detection): MediaPipe `ObjectDetector` + official EfficientDet-Lite0 (`cell phone` only, ~1 Hz, 3-of-5 trigger, 3 misses clear, overrides screen/writing, debug phone score, graceful failure keeps face tracking working) | Catches visible phone use while keeping no hand detection |
| Phase 4b refinements: `int8` EfficientDet-Lite0; phone overrides **every state except `Unknown`** (incl. away/eyes/absent); detector threshold `0.2` + `phone.js` active threshold `0.5` (shows weak scores in debug); desk phones seen during calibration ignored (`IoU >= 0.4`) until moved | Reduces false positives from stationary desk phones and makes tuning visible |
| Added Phase 5 study timers: live Studying / Not studying timers (`unknown` & `paused` count in neither), back-dated distraction reconciliation so live totals match saved report, separate `phone_s` & `paused_s` columns in `sessions` | Gives accurate live feedback matching persisted report |

## Problems found

| Problem | Cause | Fix / Status |
|---|---|---|
| `pytest` failed with `ModuleNotFoundError: No module named 'app'` | `pytest.exe` does not add CWD to `sys.path` | Added `backend/pyproject.toml` with `pythonpath = ["."]` |
| PowerShell blocked `npm` (`npm.ps1`) | Execution policy disables script loading | Used `npm.cmd` |
| `StarletteDeprecationWarning` in `pytest` | `starlette.testclient` warns that `httpx` is deprecated in favor of `httpx2` | Non-blocking warning; kept `httpx==0.29.0` for now |
| `npm install` reported 5 vulnerabilities (1 moderate, 2 high, 2 critical) | Transitive npm package advisories | Left untouched (did not run `--force`); review before public release |
| Browser verification of `http://localhost:5173/` blocked | Chrome remote debugging `DevToolsActivePort` file not found | Marked **Not tested**; user can open both servers manually to confirm |
| `pymupdf.open(path)` on corrupt PDF locked file on Windows (`WinError 32` on unlink) | OS handle remained held briefly after failed open | Fixed by extracting from `stream=data, filetype="pdf"` in memory before writing to disk |
| `RecursiveCharacterTextSplitter.from_huggingface_tokenizer` rejected plain `FakeTokenizer` | Enforces `isinstance(tokenizer, PreTrainedTokenizerBase)` | Test `FakeTokenizer` subclasses `PreTrainedTokenizerBase` with `tokenize()` + `encode()` |
| `huggingface_hub` Windows symlink cache warning | Developer Mode not enabled | Non-blocking warning; caching still works |
| Phase 4b bug: with no face in preview, badge stayed `Focused: screen` instead of `Absent` after 10 s (console errors not yet supplied by user) | 3 confirmed code causes: (1) `startSamplingLoop` had no `try/catch`; (2) no 5 s watchdog to flip stale status to `Unknown`; (3) `ObjectDetector` called `FilesetResolver.forVisionTasks()` a second time *after* `startSamplingLoop` started (`vision.d.ts` warns against concurrent Emscripten global `Module` init) | Fixed all 3 (shared WASM fileset, sequential init before loops, per-reading `try/catch` + logging, 5 s `Unknown` watchdog, debug `face readings`/`since last reading`/`last error`, `Enable phone detector` toggle). Thresholds unchanged; awaiting user webcam re-test |
| `syllabus.pdf` initially parsed 0 units (all 9 chunks stayed `unit=0`) | Headings used `UNIT-I:` with hyphen directly after `UNIT`; `_HEADING_RE` required whitespace | Fixed `_HEADING_RE` to allow optional space/hyphen/dash between keyword and numeral; added `UNIT-V:` test; `threshold` and `expected.md` untouched |
| Sample PDFs located at `backend/data/samples/` instead of `data/samples/` | Prompt referenced `data/samples/` | Used actual location `backend/data/samples/`; not moved |
| `gemini-3.8-flash` timed out on all live checks (`OpenAIAPIError` 11.65s–82.40s; direct `ReadTimeout` at 60.47s) | Model hanging / overloaded on `generativelanguage.googleapis.com/v1beta/openai/` (`GET /models` returned 200; `gemini-2.5-flash` returned 200 in 4.71s) | User switched `LLM_MODEL` to `gemini-3.5-flash` in `backend/.env` (mirrored in `backend/.env.example`) |
| `gemini-3.5-flash` latency above NFR-5 target (8s): 9.64s–70.44s across the 5 checks (temp/max_tokens unset; 30s SDK timeout + 2 retries likely caused 39.7s / 70.4s calls) | Uncapped thinking/output tokens or provider latency / SDK retries | Recorded honestly; consider benchmarking `gemini-2.5-flash` or setting `LLM_MAX_TOKENS` in Phase 6 |

## Session log

| Date | Done | Next |
|---|---|---|
| 2026-12-30 | Planned features and wrote the five documents | Phase 0 |
| 2026-12-30 | Completed Phase 0: moved docs to `docs/`, initialized Git, built FastAPI + Vite/React/Vitest skeleton, pinned `requirements.txt`, verified `.gitignore`, `pytest` 10/10, `vitest` 3/3, `vite build`, live `uvicorn` + CORS | Phase 1 (after approval) |
| 2026-12-30 | Completed Phase 1: installed pinned RAG/PDF packages, updated `architecture.md`, built `schemas.py`/`db.py`/`embeddings.py`/`syllabus.py`/`ingest.py` + endpoints, passed 25/25 unit tests, real tokenizer 256-limit test, and real `uvicorn` stop/restart persistence test with `all-MiniLM-L6-v2` | Phase 2 (after approval) |
| 2026-12-30 | Pre-Phase-2 verification: added non-existent unit `422`, orphan manual unit reset, notes-before-syllabus + changed-syllabus tests, fixed `UNIT-I` hyphen regex, passed 29/29 tests (incl. `real_model`), matched 4/4 units & 9/9 pages on sample PDFs vs `docs/expected.md`, committed repo | Phase 2 (after approval) |
| 2026-12-30 | Phase 2 built (not yet committed): installed `langchain-openai==1.8.11`, built `prompts.py`/`llm.py`/`rag.py` + `POST /api/chat`, updated `architecture.md`, passed 46/46 fake-LLM tests, ran `"tune"` retrieval check (16/16 rank-1 Hit@4; 1/4 unanswerable dropped at 0.70) | User creates `backend/.env` → live LLM checks |
| 2026-12-30 | Phase 2 updates & live checks (not yet committed): history truncation + `max_distance=0.80` (47/47 tests passed); diagnosed `gemini-3.8-flash` 60s+ timeout; switched to `gemini-3.5-flash` (`.env.example` updated); all 5/5 live checks passed | User reviews live results → commit Phase 2 |
| 2026-12-31 | Phase 2 tightened rule 5 + `gemini-3.5-flash-lite` (not yet committed): passed 47/47 tests; all 5/5 live checks passed in 4.10s–6.23s, 0 retries, 0 unsupported claims | User reviews results → commit Phase 2 |
| 2026-12-31 | Pushed Phases 0–2 to `origin/main` (`9e10a7d`); built Phase 3 frontend (uncommitted): `react-markdown` + `remark-gfm`, 21/21 Vitest tests, `vite build`, live 2-mark & 5-mark checks passed; live browser check blocked (`DevToolsActivePort` missing) | User tests UI in browser → commit Phase 3 |
| 2026-12-31 | Finalized & committed Phase 3: fixed unit card `Remove` overflow & sticky chat scroll, added briefness sentence to rule 5, passed 47/47 backend + 21/21 frontend + `vite build` + live 2/5-mark checks, verified `npm audit --omit=dev` = 0, pushed to `origin/main` | Plan Phase 4 (after approval) |
| 2026-12-31 | Built Phase 4 (uncommitted): `@mediapipe/tasks-vision@1.5.0`, downloaded `face_landmarker.task`, auto WASM copy + gitignore, pure `rules.js` & `features.js`, `setInterval` `camera.js`, `FocusPanel.jsx` (40/40 Vitest passed, `vite build` passed) | User tests live webcam → commit Phase 4 |
| 2026-12-31 | Updated `project.md`, `architecture.md`, `phases.md`, `master_prompt.md`, and `memory.md` with Phase 4b (phone detection) and Phase 5 study timer specs; presented combined plan for approval | Wait for user approval |
| 2026-12-31 | Committed & pushed Phase 4 (`f5772e0`); built Phase 4b (uncommitted): `int8` EfficientDet-Lite0, `phone.js`, desk-phone filter, `0.2`/`0.5` thresholds, phone overrides all except `Unknown`, 47/47 Vitest + `vite build` passed | User tests live webcam phone detection → commit Phase 4b |
| 2026-12-31 | Phase 4b live-verified by user; fixed WASM init order, 5 s `Unknown` watchdog, per-reading `try/catch`, debug counters, and 5-error limit on phone loop (`51/51` Vitest); committing Phase 4b | Build Phase 5 |
