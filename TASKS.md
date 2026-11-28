# TASKS

One row per task. Status values: `todo`, `in_progress`, `blocked`, `review`, `done`.

| ID | Task | Owner | Status | Due | Notes |
| --- | --- | --- | --- | --- | --- |
| T-001 | Set first priority | Youssef | todo | - | Decide what the repo tracks first |
| T-002 | Fill project list | Youssef | todo | - | Add projects to `PROJECTS.md` |

## Conventions

- ID format: `T-###`, never reused.
- `Owner` is exactly one of ChatGPT, Instinct, Youssef.
- `blocked` requires a note saying what it waits on.
- `done` requires evidence in `INSTINCT_LOG.md` or a link in `Notes`.
- A task only moves to `done` after the owner reports it and, where relevant, Youssef accepts it.
