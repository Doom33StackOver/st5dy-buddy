# AI Study Assistant with Focus Tracking

## Read order

| File | Answers |
|---|---|
| `project.md` | What are we building, and why? |
| `architecture.md` | How does it work? (**source of truth** for numbers, APIs and rules) |
| `phases.md` | In what order do we build it? |
| `skills.md` | How should the AI coding assistant work? |
| `memory.md` | What was decided, and where are we now? |

## 1. Problem and objective

Students search long notes by hand and lose attention while studying. This web app answers questions **from the student's own notes**, like NotebookLM, guided by their syllabus, and notifies them when they seem distracted.

## 2. Users

A college student studying alone on a desktop or laptop browser. Version 1 is single-user and runs locally.

## 3. Functional requirements

| ID | Requirement |
|---|---|
| FR-1 | Upload typed PDF notes and a syllabus |
| FR-2 | Read syllabus units and let the student correct them |
| FR-3 | Tag note chunks by unit and filter questions by unit |
| FR-4 | Answer only from the notes, citing file and page |
| FR-5 | Say "Not found in your notes" when there is no support |
| FR-6 | Handle follow-up questions |
| FR-7 | Start, pause and end a study session with live Studying and Not studying timers |
| FR-8 | Detect looking away, closed eyes, absence and cell phone use from the camera |
| FR-9 | Treat looking at the screen and writing (head down, no phone) as focused |
| FR-10 | Send browser notifications, with "Recalibrate" and "I'm studying" buttons |
| FR-11 | Show a session report (focused, distracted, phone, absent, unknown, paused time) |
| FR-12 | List and delete uploaded documents |

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | Camera video and images never leave the browser or get saved |
| NFR-2 | The API key exists only on the backend |
| NFR-3 | Works without a GPU |
| NFR-4 | No hand detection (laptop positions vary) |
| NFR-5 | Target: 95% of answers within 8 s on a normal connection |
| NFR-6 | Q&A still works if the camera is denied |

## 5. User flow

```
Upload syllabus → check units → upload notes → Start session
→ camera calibration → ask questions + focus tracking → End → report
```

## 6. Where the LLM and ML are

| Part | Type | Trained by us? |
|---|---|---|
| Answer generation | LLM through an API | No |
| Meaning search | Pretrained embedding model | No |
| Face landmarks | Pretrained MediaPipe model | No |
| Phone detection (Phase 4b) | Pretrained MediaPipe EfficientDet-Lite0 (`cell phone` only) | No |
| Attention rules (baseline) | Hand-written rules | No |
| Attention classifier (Phase 7) | scikit-learn model | **Yes** |

## 7. Success criteria (proposed targets)

| Area | Metric | Target |
|---|---|---|
| Retrieval | Hit@4 | ≥ 0.80 |
| Out-of-notes questions | Correct refusal rate | ≥ 0.90 |
| Answers | Claims supported by cited text | ≥ 0.90 |
| Focus tracker | Macro-F1 on unseen people | Report it; aim ≥ 0.80 |

## 8. Out of scope for version 1

Scanned or handwritten notes (OCR), DOCX, mobile browsers, multiple users, quizzes, proctoring.

## 9. Limitations to state in the report

| Limitation | Reason |
|---|---|
| Phone use on the desk can still look like writing if the phone is hidden or below frame | ObjectDetector only catches visible `cell phone` detections in frame |
| The camera estimates attention, not concentration | It sees only face, head and visible phone |
| Poor light or a deeply bent head can lose the face | Camera limit |
| Tracking may pause in a background tab | Browsers throttle hidden pages |
| `all-MiniLM-L6-v2` is mainly for English | Non-English notes need another model |
| Questions and retrieved note text go to the API provider | Needed to generate answers |

## 10. Glossary

| Term | Plain meaning |
|---|---|
| LLM | A model that writes text |
| RAG | Look up relevant text first, then let the LLM answer from it |
| Chunk | A small passage cut from a document |
| Token | A word or word piece that a model reads |
| Embedding | A list of numbers representing meaning |
| Vector database | Storage that finds the closest embeddings |
| Top-k | The k best search results |
| Grounding | Basing the answer on supplied text |
| Hallucination | A confident answer with no real support |
| Prompt injection | Text inside a document that tries to command the LLM |
| Face landmarks | Points located on a face |
| Blendshape | A 0–1 score for a facial movement, such as a blink |
| Yaw / Pitch | Head turning left-right / tilting up-down |
| Calibration | Recording the student's normal posture first |
| Hit@k | Share of questions whose correct page is in the top k |
| MRR | Average of 1 ÷ rank of the first correct result |
| Macro-F1 | Balance of precision and recall, averaged over classes |
