# Build Phases

Do one phase at a time. A phase is finished only when every **Done when** item passes. Then update `memory.md`.

| Phase | Goal | Deliverable |
|---|---|---|
| 0 | Setup | Running skeleton |
| 1 | Ingestion | Notes indexed |
| 2 | RAG | Cited answers from the API |
| 3 | Frontend | Usable web app |
| 4 | Focus tracker | Correct live face states |
| 4b | Phone detection | In-browser `cell phone` detection + debug score |
| 5 | Alerts, timers and report | Full study session with live timers |
| 6 | Evaluation | Measured quality |
| 7 | ML model | Trained classifier and comparison |
| 8 | Release | Docker, CI, demo, report |

---

## Phase 0: Setup

**Tasks:** repository layout, virtual environment, Vite React app, `.env.example`, `.gitignore`, `/api/health`.

**Done when**
- [ ] Frontend shows the backend health status
- [ ] `git status` never lists `.env` or `data/`

**Prompt**
> Read all files in docs/. Do Phase 0 only. Show your file plan first, then build it and run the health check.

## Phase 1: Ingestion

**Tasks:** upload, list and delete endpoints; PDF extraction; splitting; embeddings; Chroma; syllabus parsing and unit tagging (`architecture.md` §4–5).

**Done when**
- [ ] A typed PDF produces chunks with correct page numbers
- [ ] A scanned PDF returns 422
- [ ] Data survives a restart
- [ ] Deleting a document removes its vectors
- [ ] No chunk exceeds the embedding model's limit

**Prompt**
> Do Phase 1 from docs/phases.md, following architecture.md sections 4, 5, 8 and 9. Write tests with small generated PDFs. Do not use langchain-community.

## Phase 2: RAG

**Tasks:** retriever, threshold, prompts, follow-up rewriting, citation checking, `/api/chat`, error handling.

**Done when**
- [ ] A question in the notes returns an answer with a correct page
- [ ] An unrelated question returns "Not found in your notes"
- [ ] A note saying "ignore your instructions" does not change behaviour
- [ ] A wrong API key gives a clear 502, with no key in the message
- [ ] Tests run with a fake LLM, with no API cost

**Prompt**
> Do Phase 2 following architecture.md sections 6 and 7. Use the prompts exactly as written. Add tests for not-found, bad citations and LLM failure.

## Phase 3: Frontend

**Tasks:** upload screen, unit editor, chat with source cards, unit filter, loading and error states.

**Done when**
- [ ] The whole Q&A flow works without using the terminal
- [ ] Each citation shows file, page and snippet

**Prompt**
> Do Phase 3 using only the API in architecture.md section 9. Keep the interface simple and handle every listed error.

## Phase 4: Focus tracker

**Tasks:** camera permission, MediaPipe, feature extraction, two-step calibration, pure rule engine, live status badge.

**Done when**
- [ ] Vitest covers every row in the rules table
- [ ] Manual test: screen, writing, looking away, eyes closed, leaving
- [ ] Tested with the laptop at two or more angles
- [ ] Denying the camera leaves Q&A working

**Prompt**
> Do Phase 4 following architecture.md section 11. Write rules.js and its tests first, then connect the camera. No hand detection. Add a debug panel showing dyaw, dpitch, blink and state.

## Phase 4b: Phone detection

**Tasks:** add MediaPipe `ObjectDetector` with official EfficientDet-Lite0 (`cell phone` only, ~1 Hz in the browser, no hand detection), 3-of-5 sliding window to enter `"Distracted: phone"`, 3 consecutive misses to clear, override screen/writing, show phone score in debug panel, keep face tracking running if the model fails to load.

**Done when**
- [ ] Unit tests cover 3-of-5 trigger, overriding screen/writing, clearing after 3 misses, and graceful load failure
- [ ] Debug panel shows live phone score and detection status
- [ ] Manual webcam test confirms phone held in view triggers `"Distracted: phone"` and clears after removal

**Prompt**
> Do Phase 4b following architecture.md section 11. No hand detection. Video stays in the browser. Keep face tracking working if ObjectDetector fails to load.

## Phase 5: Alerts, study timers and session report

**Tasks:** start/pause/end, **live Studying and Not studying timers** (`unknown` and `paused` count in neither), back-dated distraction accounting so live totals match the saved report, separate `phone_s` storage, notifications, cooldown, "Still writing?", "I'm studying", "Recalibrate", session saving (`POST`/`GET /api/sessions`) and report.

> **Focus score (%) = focused ÷ (focused + distracted + phone + absent) × 100**

If the denominator is 0, show "No data". Unknown and paused time are excluded.

**Done when**
- [ ] Alerts respect the 60 s cooldown
- [ ] Live Studying / Not studying totals match the saved report, including back-dated distractions and separate `phone_s`
- [ ] Report times add up to the session length (including paused and unknown)
- [ ] Behaviour in a background tab is tested and written down

**Prompt**
> Do Phase 5. Store only summary numbers for a session (including phone_s and paused_s). Test timing with fake clocks.

## Phase 6: Evaluation

**RAG:** write 30–50 questions in `evals/questions.jsonl`, about one fifth of them unanswerable from the notes.

```json
{"question": "...", "doc": "unit2.pdf", "page": 7, "answerable": true}
```

| Metric | Formula |
|---|---|
| Hit@4 | questions with the right page in top 4 ÷ answerable questions |
| MRR@4 | average of 1 ÷ rank of the right page (0 if missing) |
| Refusal accuracy | correct "Not found" ÷ unanswerable questions |
| Faithfulness | supported claims ÷ all claims (checked by hand) |
| Latency | 95th percentile response time |

Change **one setting at a time** (chunk size, k, threshold) and record the result. Tune on one set of questions and report on a separate set.

**Tracker:** record labelled trials and build a confusion matrix.

> **Precision = TP/(TP+FP)**   **Recall = TP/(TP+FN)**   **F1 = 2PR/(P+R)**

**Done when**
- [ ] `python evals/run_eval.py` prints the retrieval and refusal metrics
- [ ] Results and failure examples are written in `docs/results.md`

**Prompt**
> Do Phase 6. Do not invent results or change test questions to raise scores. Report failures honestly.

## Phase 7: ML attention classifier

**Tasks:** consent form, data-collection screen (CSV download), training script, person-wise split, comparison with rules, JSON export, rule/model switch.

**Done when**
- [ ] No person appears in both training and testing
- [ ] JavaScript and Python predictions match on sample rows
- [ ] The comparison table and confusion matrix are saved

**Prompt**
> Do Phase 7 following architecture.md section 12. Never save images or video. Fit the scaler on training data only. Keep the rules as the fallback.

## Phase 8: Release

**Tasks:** Dockerfile, GitHub Actions (tests and build), access token and rate limit, README with setup steps, demo script, project report.

**Done when**
- [ ] A fresh clone runs by following the README
- [ ] CI passes
- [ ] No key in the Git history
- [ ] The demo shows upload → answer → citation → distraction alert → report

**Prompt**
> Do Phase 8. Follow architecture.md section 13. List anything that still blocks a public deployment.
