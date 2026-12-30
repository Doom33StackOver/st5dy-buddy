# Project Memory

The running record for anyone (person or AI) continuing this project.

**Update after every phase:** status, new decisions with reasons, problems found, next step. Never put API keys or personal data here.

## Current status (2026-12-30)

| Item | State |
|---|---|
| Stage | Phase 1 hardened & verified against sample PDFs |
| Project code | Phase 0 + Phase 1 committed; ready for Phase 2 |
| Next step | Phase 2 (RAG) — wait for approval |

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
| LLM call, camera tracking | **Not tested** |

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
| `syllabus.pdf` initially parsed 0 units (all 9 chunks stayed `unit=0`) | Headings used `UNIT-I:` with hyphen directly after `UNIT`; `_HEADING_RE` required whitespace | Fixed `_HEADING_RE` to allow optional space/hyphen/dash between keyword and numeral; added `UNIT-V:` test; `threshold` and `expected.md` untouched |
| Sample PDFs located at `backend/data/samples/` instead of `data/samples/` | Prompt referenced `data/samples/` | Used actual location `backend/data/samples/`; not moved |

## Session log

| Date | Done | Next |
|---|---|---|
| 2026-12-30 | Planned features and wrote the five documents | Phase 0 |
| 2026-12-30 | Completed Phase 0: moved docs to `docs/`, initialized Git, built FastAPI + Vite/React/Vitest skeleton, pinned `requirements.txt`, verified `.gitignore`, `pytest` 10/10, `vitest` 3/3, `vite build`, live `uvicorn` + CORS | Phase 1 (after approval) |
| 2026-12-30 | Completed Phase 1: installed pinned RAG/PDF packages, updated `architecture.md`, built `schemas.py`/`db.py`/`embeddings.py`/`syllabus.py`/`ingest.py` + endpoints, passed 25/25 unit tests, real tokenizer 256-limit test, and real `uvicorn` stop/restart persistence test with `all-MiniLM-L6-v2` | Phase 2 (after approval) |
| 2026-12-30 | Pre-Phase-2 verification: added non-existent unit `422`, orphan manual unit reset, notes-before-syllabus + changed-syllabus tests, fixed `UNIT-I` hyphen regex, passed 29/29 tests (incl. `real_model`), matched 4/4 units & 9/9 pages on sample PDFs vs `docs/expected.md`, committed repo | Phase 2 (after approval) |
