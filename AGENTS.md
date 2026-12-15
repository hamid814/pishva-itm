# Pishva-ITM — Agent instructions

## Scope and architecture

Develop the integrated industrial estate management system incrementally. Preserve existing naming and architecture: React/Vite, Express ESM, MongoDB/Mongoose, Tailwind, shadcn Base UI, wouter, Zustand with devtools. Inspect actual code before assuming implementation status. Preserve Persian RTL UI and Jalali date strings `jYYYY-jMM-jDD`; normalize and validate dates consistently with existing API. Login uses phoneNumber/password and httpOnly JWT cookies. Do not redesign these rules without owner approval.

## Shared project management

- GitHub Issues are the canonical feature/task backlog once configured. Use labels `phase:*`, `priority:P0` through `priority:P3`, `status:backlog`, `status:ready`, `status:in-progress`, `status:review`, `status:blocked`, `status:unknown`, `status:done`. Use exactly one status and priority per managed issue. Each issue includes scope, acceptance criteria, dependencies, blockers and verification evidence. Closed means accepted/completed; do not close unverified work. GitHub Projects may display these issues; do not maintain a second independent backlog.
- Root `ROADMAP.md`: owner-approved phases, outcomes and dependencies. Never silently change scope or priorities.
- Root `TASKS.md`: generated snapshot of GitHub issues with issue IDs, status, priority, phase and sync timestamp. Never overwrite remote issues from a stale snapshot. If GitHub is unavailable, preserve pending changes separately and label them unsynced.
- Root `PROGRESS.md`: current phase, verified progress, next actions, blockers, unknowns, and dated session log.
- Root `DECISIONS.md`: append dated technical decisions, rationale, alternatives and approval status; preserve history.
- Root `CHANGELOG.md`: append material user-facing and technical changes under Unreleased; avoid duplicate entries.
- Create missing files on the first authorized documentation task; merge existing content without deleting history. Mark uncertain facts as unknown. Do not fabricate tests or completion percentages.

## Workflow

Before substantial work, inspect git status, relevant code, roadmap and the relevant issue or local snapshot. Identify scope and acceptance criteria; ask before changing product requirements. Work on the requested task only. Run relevant existing lint/build/tests and targeted checks; record actual commands and results, including failures and tests not run. Do not overwrite unrelated user changes.

At the end of each substantive development session, save relevant Markdown updates locally even if the task is incomplete. Record changed files, issue IDs, completed criteria, remaining work, blockers, verification and next step in PROGRESS.md. Update DECISIONS.md and CHANGELOG.md only when relevant. Update TASKS.md from verified issue data or clearly mark pending local status. Keep ROADMAP.md unchanged unless the owner approves a roadmap change. Report the documentation changes in the final response.

## GitHub and dashboard integration

Use authenticated GitHub CLI/API if available. Check access and existing issues/labels before creating anything; avoid duplicates. Obtain approval for initial setup, external writes, commits, pushes and deployments; do not request credentials in chat. After approval, update only relevant issues and refresh TASKS.md. If offline, report pending sync. The dashboard should read roadmap/progress/decisions/changelog from repository files and manage issues through an authenticated server-side GitHub integration; never expose tokens in browser code. Use stable issue IDs, pagination, conflict checks, error states and last-sync timestamps. Do not claim dashboard integration works until verified. Never publish secrets, personal data or production records in documentation or issues, especially in public repositories.
