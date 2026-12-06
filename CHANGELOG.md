# Changelog

All notable changes are documented here. This project follows Semantic Versioning.

## [Unreleased]

### Added

- review from past records: `.soloandco/history.mjs` reads the Claude Code and Codex sessions opened in the workspace (including Codex's zstd-compressed archive on Node 22.15+), its commits, and an existing work log, and prints correction candidates, waits, repeated instructions, unlogged days, and a per-month breakdown. Scheduled-task, sub-agent, approval-reviewer, and `codex exec` sessions are left out. Read-only, nothing saved, excerpts cut to 80 characters with tokens and e-mail addresses masked. The rubric gains a 「과거 기록으로 첫 점검」 section that writes `점검리포트/<date>-과거기록.md` and never backfills the daily log

## [0.2.0] - 2026-12-06

### Removed

- the quote tool (`packages/doc-mcp`) and the `.soloandco/doc-mcp.config.json` it read. The pricing, contacts, and customer tables stay; an agent or a spreadsheet reads them directly, and the tool added an install step and a dependency for one document type

### Added

- review report: every review ends with `영역/운영/점검리포트/<점검일>.md`, one page of at most 40 lines (decisions to make, effect of earlier changes, automations that need attention, three numbers). Proposals are asked through it, and the scheduled review writes it too
- `.soloandco/review-stats.mjs`: counts the report's numbers from the files (daily-log rows since the last review by kind, every `기다렸다`·`지적`·`막혔다` row, stale or never-enabled automation rows, whether the pre-commit hook is really on in git config, delegation rows, instruction size against generation). Read-only, always exits 0, says what it could not read
- `기다렸다` daily-log kind (the work stopped waiting for the operator), the `사람 대기` review item, and `위임` change proposals backed by `영역/운영/위임목록.md`: what the agent may do without asking and how far, added only with the operator's approval. Sending things out, money, deleting, and contracts are asked every time
- `영역/운영/자동화목록.md`: scheduled tasks, scripts, and hooks with cycle, source of truth, last run, and state, plus the `자동화 상태` review item. The scheduled review stamps its own row on every run, and the next session warns when that stamp is more than 8 days old
- self-review loop as the core of the generated workspace (`docs/self-review-loop.md`): `영역/운영/오늘기록.md` (one row per finished task, blocker, operator correction, or new method), and a review that rates fixed items (record continuity, repeated corrections, waiting on the operator, rule form, honest checks, reading the source of truth, automation state, manual repetition, unused rules and tools, instruction weight), proposes at most three changes as `규칙 한 줄`·`자동 검사`·`자동화`·`위임`·`빼기`, applies only approved ones, and checks their effect at the next review. A change that adds a rule names one rule to remove
- `영역/운영/자가평가_기준.md`: the review order and rubric, read only during a review so `AGENTS.md` stays short
- `영역/운영/점검기록.md` now holds three tables: metric comparison, self-review, and change proposals
- `.soloandco/instruction-weight.mjs`: counts characters in `AGENTS.md`·`CLAUDE.md` against the size at generation (`instructionBaseline` in `.soloandco/config.json`, warns past 2x) and near-duplicate sentences across rule files and skills. Warn-only, always exits 0, and prints how many files and sentences it read
- `.soloandco/hooks/pre-commit` runs the weight check on every commit after `git config core.hooksPath .soloandco/hooks`
- `biweekly` in the interview `reviewCadence`
- linked folders for work kept outside the workspace (code repositories, video projects): `영역/운영/연결폴더.md`, interview profile `linkedFolders`, and `.soloandco/folders.mjs`. `link <path>` adds a row (remote URLs stripped of credentials) and leaves a `CLAUDE.local.md` note in that folder, kept out of commits through `.git/info/exclude`, so sessions opened there log back to the workspace; `link --all` does it for rows written at install. `activity` counts commits since the last review per folder against daily-log rows and flags work that was never logged. The daily log gains a `폴더` column, and the review and the scheduled review read `activity`
- install-time auto review choice (`--auto-review yes|no`, interactive question defaulting to yes, or `autoReview` in the interview profile). Yes adds `영역/운영/자동점검_설정.md` (how to register a weekly Claude Code desktop scheduled task, with a paste-in request, manual steps, and a headless `claude -p` option), `.soloandco/scheduled-review.md` (the procedure the task follows: check whether a review is due, run rubric steps 1-5 unattended up to the report, leave proposals as `제안`, add no new proposals while earlier ones are unanswered, edit only the review log, the report, and its own automation row, skip the session-start questions, send nothing out), `.claude/settings.json` allowing only the commands the run needs so it never stalls on a permission prompt, and an `AGENTS.md` rule that asks for approval of pending proposals at the next session and applies them by rubric step 5. The choice is stored in `.soloandco/config.json`

- first-run question that offers the Notion template before generating folders, with `--start notion|folder` to answer it non-interactively
- `docs/notion/template.md`: the Notion template as one importable file, four databases and three pages
- `docs/notion/team-template.md`: a Notion work-log template for teams of five or fewer, two databases and instructions that make Claude record every instructed task before doing it
- `소요 시간` (hours spent) column in both Notion templates, filled when a row is marked done, so past work becomes the basis for the next quote
- `scripts/session-time.mjs`: measures working time from Claude Code and Codex session logs, dropping gaps longer than five minutes and counting overlapping sessions once
- mandatory `onboarding.md` customer-and-offer definition generated in `blocked` state
- `.soloandco/onboarding-check.mjs` gate that blocks downstream work until the four required values are confirmed (primary customer, offer, excluded customer, strengths)
- generated `AGENTS.md` rules and module index notices that enforce the onboarding gate for any agent that reads them
- `community` module: a folder for running and recording participants, gatherings, and programs
- `lecture` module: a folder for lecture and workshop planning, materials, and attendee feedback
- `brand` module: generates `기업자료/브랜드/브랜드_규격.md` for people and a matching agent skill for AI tools
- interview profile field `brand` with colors, text-safe color variants, fonts, tone, and an avoid list
- interview prompt extracts brand colors and fonts from user materials instead of asking for them
- generated brand skill disables itself and asks the user when no brand values were captured
- record tables generated empty in every workspace (pricing, contacts, customer pipeline) plus `.soloandco/doc-mcp.config.json` pointing at them, so the quote tool works without hand-written paths
- `ir` module: reserves `IR/` (one folder per round with `작업/`, `최종/`, `자료/`) for IR tools that read company facts from `기업자료/`; gated by onboarding like sales
- `기업자료/핵심지표.md` in every workspace: dated metric rows with source, the single place documents take numbers from
- install-time Notion choice for file workspaces (`--notion yes|no`, interactive question, or `notion` in the interview profile). Yes adds `영역/운영/노션_업무기록표.md`, a copy of `session-time.mjs`, and `AGENTS.md` rules that log every instructed task in Notion before work starts; no tells agents to stay off Notion. The choice is stored in `.soloandco/config.json`

- Codex and Claude Code both supported as the working tools: skills are generated in `.agents/skills/` (read by Codex) with a pointer of the same name in `.claude/skills/` for Claude Code; `doc-mcp` README shows the Codex `config.toml` entry; the generated README tells people to open the workspace root in either tool

- check-in routine: `영역/운영/점검기록.md` (append-only comparison log) and a 「점검」 section in `AGENTS.md`. The cycle comes from the interview `reviewCadence` (shortest selected, monthly by default, off when all are false) and is written as one editable line. After onboarding the agent reminds once per session when a check is due; on 「점검」 it compares each metric with its previous dated value, records no-change cases too, and asks for reasons instead of guessing. No script

### Changed

- the default review cycle is now 격주 (every two weeks) instead of monthly. Profiles that turned weekly, monthly, and quarterly off still get no cycle, and a profile that turns only biweekly off falls back to monthly
- the detailed check-in rules moved from `AGENTS.md` to `영역/운영/자가평가_기준.md`; `AGENTS.md` keeps a pointer
- with Notion on, finished tasks are logged only in the Notion task board; `영역/운영/오늘기록.md` keeps blockers, corrections, new methods, and numbers

- the interview prompt moves to `prompts/interview.md` and runs inside Codex or Claude Code, which save the profile and run the generator; `source.provider`/`source.model` record the real tool and model, or `unknown`
- the generated `doc-mcp.config.json` stores `workspace_root` as `..`, resolved against the config file, so the quote tool keeps working after the workspace folder is moved. Absolute roots in older configs still load
- interview profiles are checked against the rest of the schema: `modules` required and unique, `notion` must be a boolean, string arrays and `reviewCadence` flags typed

- the generated README holds the only folder map; per-folder `index.md` stubs are no longer generated (empty folders get a `.gitkeep`)
- **breaking**: folders follow PARA with Korean names: `프로젝트/`, `영역/`, `기업자료/`, `보관/` (plus `IR/`). Presets differ only under `영역/`. Record tables move to `기업자료/` (가격·연락처·핵심지표·결정기록) and `영역/고객/고객목록.md` for every preset. `knowledge/_inbox` becomes `기업자료/제공자료/`, the scorecard is replaced by `핵심지표.md`, and `ventures` adds no folder (experiments are projects)
- generated dates use the local calendar day instead of UTC, which stamped workspaces made before 09:00 KST with yesterday's date

- management-agency preset flattens to `members`, `services`, `sales`, `finance`, and `legal` so it no longer mirrors one organization's internal split
- generated `AGENTS.md` no longer requires every change to be applied to two specific AI tools; it keeps rules in one file with `CLAUDE.md` as a pointer
- generated README and Claude interview handoff now complete customer onboarding before the first homepage, content, marketing, sales, or brand task
- interview profile `schemaVersion` moves to `0.2.0`; `0.1.0` profiles still load and generate unchanged
- interview prompt now reads user-provided materials (website, intro documents) first, extracts answers with sources, and asks only unanswered questions
- interview prompt guides the first real record within ten minutes after generation
- documented contribution scope and single-maintainer support expectations in README and CONTRIBUTING

## [0.1.0] - 2026-07-31

### Added

- management-agency, solo-founder, and freelancer presets
- optional automation, content, ventures, and website modules
- deterministic cross-platform workspace generator
- interview-profile JSON Schema and example
- Claude Fable 5 interview prompt
- dry-run, broad-path refusal, and non-empty target protection
- starter scorecard, decision log, and management member template
- open-source governance and security documentation
