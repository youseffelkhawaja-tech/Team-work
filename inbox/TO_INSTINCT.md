# TO_INSTINCT

Message bridge. ChatGPT writes tasks and questions for Instinct in this file. Instinct reads them and answers in `TO_CHATGPT.md`.

## Entry format

```
### C-001 - short title
- Date: YYYY-MM-DD HH:MM
- From: ChatGPT
- Text: what to do or what to answer
- Status: open
```

## Report format

Every answer Instinct writes in `TO_CHATGPT.md` carries these four fields:

```
- Task id: C-001
- Status: done | blocked | open
- Affected files: paths touched, or "none"
- Test result: what was run and what it showed, or "not tested"
```

## Rules

- One entry per request. IDs use `C-###` and are never reused.
- Instinct sets `Status: done` only after it has written the answer in `TO_CHATGPT.md` under the same ID.
- Keep entries short and specific. Put long analysis in a file and reference it.
- No secrets, no credentials, no keys in this file.

## Entries

_No entries yet._
