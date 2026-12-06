# Solo & Co OS

[![test](https://github.com/soloandco/soloandco-os/actions/workflows/test.yml/badge.svg)](https://github.com/soloandco/soloandco-os/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D20-339933)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

[한국어](README.ko.md) · English

![A one-page review report: three decisions for the operator and ten red, green, or unknown signals](docs/assets/hero.png)

**Your AI workflow, reviewed from its own records.** The same corrections keep coming back, rule files grow until every session is slow, and scheduled jobs fail without anyone noticing. Solo & Co OS reads what actually happened (your Claude Code and Codex sessions, commits, and work log), rates ten signals, and proposes at most three changes. Nothing is applied until you approve it.

It also generates the workspace around that loop: a folder of records for a solo founder, freelancer, or small agency, built from an interview about how your work really runs.

## Try it on your own history

You need Node.js 20 or later and a folder where you have already worked with Claude Code or Codex.

1. Create a workspace (nothing to install, runs straight from GitHub):

   ```bash
   npx github:soloandco/soloandco-os --preset solo-founder --target ./my-business-os --name "My Business"
   ```

2. Open `my-business-os` in Claude Code or Codex.
3. Say 「과거 기록으로 점검」 ("review from past records") and name the folder you have been working in.

A script reads that folder's past sessions, commits, and work log on your computer and the AI writes a one-page report like the one above. Conversation text is never saved, tokens and e-mail addresses are masked before the AI sees an excerpt, and the report says exactly which folders were read.

> Status: `v0.2.0`, experimental. The structure may change until it has been tested with real users and across platforms.
>
> **Language:** generated workspaces (folder names, rules, tables) are in Korean today. The generator, scripts, and this README are usable in English, but an English workspace preset does not exist yet. Issues and pull requests toward one are welcome.

## The core: a work loop that reviews itself

After the first review, the workspace keeps reviewing itself on a fixed cycle from its own records.

```text
daily log → self-review (10 items) → up to 3 proposals → one-page review report → operator approval → apply → check the effect at the next review
```

- When the AI finishes a task, gets stuck, stops to wait for the operator, or is corrected, it adds one row to the daily log (`영역/운영/오늘기록.md`).
- Every two weeks (configurable), saying 「점검」 ("review") makes the AI rate ten items from that log: record continuity, repeated corrections, waiting on the operator, rule form, honest checks, reading the source of truth, automation state, manual repetition, unused rules and tools, and instruction weight.
- Each proposal is one of five forms: a one-line rule, an automated check, an automation, a delegation, or a removal. Only what the operator approves is applied. A proposal that adds a rule names one rule to remove.
- The next review starts by checking whether earlier changes actually worked.
- You can be reviewed right after install from past records (see "Try it on your own history" above). The script is `.soloandco/history.mjs`.
- Each review leaves one page at `영역/운영/점검리포트/<date>.md`: decisions to make, the effect of earlier changes, automations that stopped, and a few numbers. The numbers are counted from the records by a script (`.soloandco/review-stats.mjs`), not estimated by the AI.
- It also measures where a person has to sit at the computer. Work that stopped waiting for the operator is logged as `기다렸다` ("waited"). When the same kind of wait repeats, the review proposes adding "what may be done without asking, and how far" to the delegation list (`영역/운영/위임목록.md`). Sending things out, money, deleting, and contracts are asked every time, even when delegated.
- Scheduled tasks, scripts, and hooks that run without a person are listed in `영역/운영/자동화목록.md`. The review finds automations that stopped, were never switched on, or whose results nobody reads.
- Instruction size and duplicate sentences are counted by a script (`.soloandco/instruction-weight.mjs`), not by the AI. With git, it warns on every commit (it never blocks).
- Code repositories and video project folders are not moved into the workspace; they are registered as linked folders. The review reads their commit history to find folders where work happened but nothing was logged.
- If automatic review is chosen at install, a Claude desktop scheduled task checks every week whether a review is due and runs it unattended.

Design decisions and their reasons: [docs/self-review-loop.md](docs/self-review-loop.md) (Korean).

## What is different

- Instead of "what folders do you want?", it asks how a recent real job started and how it ended in payment.
- No questionnaire dump. It reads your homepage and materials first and asks only what they do not say.
- The AI does the interview and classification; a deterministic generator builds the folders.
- The same interview JSON always produces the same preset and module structure.
- Until the customer-and-offer onboarding is complete, homepage, content, marketing, and sales work is blocked.
- Works with Codex or Claude Code. Both read the same rules and skills.
- Built so that contracts, customers, and finances never end up in public examples.

## Presets

| Preset | For | Areas |
|---|---|---|
| `management-agency` | An organization that grows several solo businesses | customers, members, support services, sales, finance, contracts |
| `solo-founder` | A solo founder with their own products, customers, and content | customers, products, content, finance |
| `freelancer` | A freelancer working on many client projects | customers, services, sales, content, finance |

Presets differ only under `영역/` (Areas). The top-level folders are the same.

Optional modules: `automation`, `brand`, `community`, `content`, `ir`, `lecture`, `ventures`, `website`. `ventures` does not get its own folder; experiments end on a date, so they live in `프로젝트/` (Projects).

## Four top-level folders (PARA)

Folders follow Tiago Forte's PARA method from *Building a Second Brain*. They split by **how long the material is used**, not by topic, so there is less deciding where a new file goes.

```text
<workspace>/
├── 프로젝트/    Projects: work with an end date. One folder per job (2026-11-client-homepage)
├── IR/          Created by the ir module. One folder per funding round
├── 영역/        Areas: ongoing responsibilities. customers, sales, content, finance, operations
├── 기업자료/    Company facts, the source of truth: prices, contacts, key metrics, decisions, received files
│   ├── 제공자료/      Inbox for new material
│   ├── 원본보고서/    External report PDFs
│   └── BM/<business>/ Analysis per business
└── 보관/        Archive: finished projects moved here whole
```

- Unsure where something goes? Put it in `기업자료/제공자료/`; the AI sorts it.
- No `index.md` in every folder. The map is the root `README.md`.
- Finished projects are moved to `보관/`, not deleted.

## Records are tables, not summary documents

Records that repeat in the same shape (prices, contacts, customers) are generated as empty tables. You add one row at a time and the AI reads the table as is. This costs less than an AI rewriting a wiki page, and original values such as amounts and terms never drift.

Numbers go into `기업자료/핵심지표.md` (key metrics) with a reference date, so the trend is kept. At each review the AI compares every metric with its previous value, writes one row per metric to the review log, and asks rather than guesses why it changed. The cycle (default every two weeks) is one line in the generated `AGENTS.md`.

## IR module

`ir` adds a top-level `IR/` folder with one `IR/<round>/` per funding round, split into `작업/` (working files: fact sheet, script, outline), `최종/` (files sent to investors), and `자료/` (documents the company confirmed). Numbers come from `기업자료/핵심지표.md` only, so a changed number is fixed in one place.

## Brand module

`brand` generates two files: `기업자료/브랜드/브랜드_규격.md` for people, and `.agents/skills/<name>-brand/SKILL.md` as the source of truth for Codex and Claude Code (with a pointer in `.claude/skills/`). The interview extracts real colors and fonts from your homepage and materials, so "make a proposal" comes out in your brand without repeating the colors. With no brand yet, the values stay empty and the skill **stops and asks** instead of picking colors.

## Two ways to start

Run the generator with no arguments and it first asks:

```
노션 템플릿을 먼저 만들까요? 설치 없이 노션에서 바로 씁니다. [Y/n]
(Start with the Notion template? No install, use it in Notion right away.)
```

| Option | For | What you get |
|---|---|---|
| **Notion template** (default) | Solo founders who do not use a terminal | 4 databases and 3 pages, driven by a daily 「오늘 시작」 ("start today") |
| **File workspace** | People who also use coding tools | Preset folder structure and the onboarding gate |

For Notion, import [`docs/notion/template.md`](docs/notion/template.md) with `Import > Markdown`, convert the tables to databases, and paste the 「클로드 지시문」 page into your AI tool's instructions. Teams of five or fewer can use [`docs/notion/team-template.md`](docs/notion/team-template.md) the same way. Both record hours spent per task, measured for Claude Code and Codex by [`scripts/session-time.mjs`](scripts/session-time.mjs).

## Quick start (file workspace)

Requires Node.js 20 or later. No `npm install` needed.

> New to the terminal? Give this README's URL to Codex or Claude Code and say "install this as described". It will handle Node.js and the workspace.

One line, without cloning (runs straight from GitHub):

```bash
npx github:soloandco/soloandco-os --preset solo-founder --target ./my-business-os --name "My Business"
```

To change the code or generate from an interview, clone the repository:

```bash
git clone https://github.com/soloandco/soloandco-os.git
cd soloandco-os
npm test
node ./bin/create-soloandco-os.mjs --preset solo-founder --modules automation,brand,content,website --target ../my-business-os --name "My Business"
```

The workspace starts with `onboarding.md` in `blocked` state. Four values are required: the first customer to bring in, the offer, customers you do not sell to, and work you have actually delivered results on. Confirm them with the operator, set `status: active`, and run the check:

```bash
cd ../my-business-os
node .soloandco/onboarding-check.mjs
```

After `OK: onboarding complete`, homepage, content, marketing, and sales work can start. Rules live in the generated `AGENTS.md`; `CLAUDE.md` only points to it.

### Install-time choices

| Choice | Flag | Default | Adds |
|---|---|---|---|
| Notion work log | `--notion yes\|no` | no | A Notion work-log table to import, a session timer, and rules that log every instructed task in Notion before work starts |
| Automatic review | `--auto-review yes\|no` | yes (interactive) | A setup guide for a weekly Claude desktop scheduled task, the procedure it follows, and `.claude/settings.json` allowing only the commands it needs |

The same choices can be set in an interview profile (`"notion": true`, `"autoReview": true`). In a non-interactive run both default to `no`.

Automatic review uses a **local** scheduled task in the Claude desktop app (Code tab), because a cloud schedule clones the GitHub repository and cannot read a local folder. It runs only while the app is open and the computer is awake. The task holds one line pointing at `.soloandco/scheduled-review.md`, so changing the procedure or cycle never means recreating the task. Unattended, it runs the review up to the report, leaves proposals as pending, and edits only the review log, the report, and its own row in the automation list. For machines that cannot keep the app open, the guide shows a headless `claude -p` command for the OS scheduler.

### Linked folders (code and video)

```bash
node .soloandco/folders.mjs link ../my-app --kind 개발
node .soloandco/folders.mjs link ../launch-video --kind 영상 --output "drive URL"
node .soloandco/folders.mjs activity
```

`link` adds a row to `영역/운영/연결폴더.md` (remote URLs stripped of credentials) and leaves a `CLAUDE.local.md` note in that folder, kept out of commits via `.git/info/exclude`, so a Claude Code session opened there logs back to the workspace without putting a private path in a public repository. The repository's own `AGENTS.md` is never touched. `activity` is read-only: it compares commits since the last review with log rows per folder and flags work that was never logged.

Preview the structure without writing anything:

```bash
node ./bin/create-soloandco-os.mjs --preset management-agency --target ../preview --dry-run
```

## Generate from an interview (Codex or Claude Code)

1. Open this repository in Codex or Claude Code.
2. Say: "Read `prompts/interview.md` and run the interview." The output follows [`schemas/interview-profile.schema.json`](schemas/interview-profile.schema.json).
3. The AI shows a summary and asks for confirmation.
4. It saves `interview-profile.json` and runs the generator:

```bash
node ./bin/create-soloandco-os.mjs --profile interview-profile.json --target ../my-business-os
```

To look at an example first: `node ./bin/create-soloandco-os.mjs --profile ./examples/interview-profile.json --target ../sample-business-os`. No API key is needed.

## Verification

```bash
npm test
npm pack --dry-run
```

GitHub Actions runs the tests on Windows, macOS, and Linux with Node.js 20 and 22 for every push and pull request.

## Safety

- Never overwrites a folder that already has files.
- Refuses drive roots and the user's home directory.
- Does not ask for passwords, tokens, bank credentials, or unnecessary personal data.
- Unknown numbers are `unknown`, never `0`.
- Until onboarding is done, the AI does not guess empty values to produce downstream work.
- Real operating repositories are never copied into the public edition.

## Project layout

```text
bin/       CLI
src/       presets and generation
schemas/   interview output contract
prompts/   interview prompts
docs/      architecture and operating documents
examples/  fully fictional examples
test/      generation, validation, and safety tests
```

## Roadmap

- Problem interviews with 15 real users
- Windows, macOS, and Linux compatibility testing
- Interactive CLI
- Anonymization check and public export tool
- Preset updates and migrations
- npm `create-soloandco-os` release (once there are more users; install from GitHub for now)
- An English workspace preset

## Support and contributions

- Maintained by one person. Issues are read, with no guaranteed response time.
- Welcome: template improvements, translations, documentation fixes, preset polish.
- Maintainer-decided: folder structure, schema, validation rules, generator safety behavior, licensing. Please open an issue before implementing.

- Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Security reports: [`SECURITY.md`](SECURITY.md)
- Code of conduct: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)

Licensed under Apache-2.0. The Solo & Co name and logo follow the [trademark policy](TRADEMARKS.md).
