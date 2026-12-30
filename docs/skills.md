# Skills and Working Rules

## 1. Kickoff prompt (paste into your AI coding assistant)

```
You are the lead engineer on the project described in docs/.

Read in this order: memory.md, project.md, architecture.md, phases.md,
skills.md. Then tell me:
1. the current phase,
2. your plan for it (files and tests),
3. any question that blocks you.

Build only that phase. Wait for my approval before writing code.
```

## 2. Working rules

| # | Rule |
|---|---|
| 1 | `architecture.md` wins over guesses. To change a design, propose it first. |
| 2 | Do one phase at a time and add no unrequested features. |
| 3 | Never write, print or commit an API key. |
| 4 | Check current library docs before using an API you are unsure of. |
| 5 | Run tests before saying something works. Say what was not tested. |
| 6 | Explain each new technical term in one plain sentence. |
| 7 | Never invent metrics, results or data. |
| 8 | Update `memory.md` after each phase. |

## 3. Coding standards

| Area | Standard |
|---|---|
| Python | Type hints, Pydantic schemas, small functions, `pytest` |
| JavaScript | Functional React components; tracker logic kept pure; Vitest |
| Config | All settings from `.env` through `config.py` |
| Errors | Clear message to the user, detail in the log |
| Dependencies | Pin versions once installed and working |
| Commits | One logical change each |

## 4. Skill cards

**Debug a wrong answer**

| Step | Check |
|---|---|
| 1 | Is the text on that page extracted correctly? |
| 2 | Is it kept together in a chunk? |
| 3 | Is that chunk in the top 4? Print the distances. |
| 4 | Did the threshold or unit filter remove it? |
| 5 | Only now check the prompt and model. |

> Prompt: *"For this question, show the retrieved chunks with distances and pages, then say which step failed and why."*

**Change a prompt**

> Prompt: *"Change only one instruction in prompts.py. Run the evaluation before and after and show both results."*

**Tune the focus tracker**

> Prompt: *"Using these debug readings and what I was actually doing, propose one threshold change. Add a test for the case."*

**Add an API endpoint**

> Prompt: *"Add the endpoint with a schema, error cases and tests, and update the API table in architecture.md."*

**Review before finishing a phase**

> Prompt: *"Check each 'Done when' item and show the evidence. Mark anything unverified."*

## 5. What you should learn

| Phase | Skill | You should be able to explain |
|---|---|---|
| 0–1 | Python, FastAPI, Git | How a PDF becomes chunks |
| 2 | Embeddings, LangChain, prompting | Why retrieval comes before generation |
| 3 | React | How the browser talks to the backend |
| 4–5 | Camera APIs, basic 3D angles | What yaw, pitch and calibration mean |
| 6 | Evaluation | Hit@k, MRR, precision, recall |
| 7 | scikit-learn | Data leakage and person-wise splitting |
| 8 | Docker, CI, security | How the app runs on another machine |
