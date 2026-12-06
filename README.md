# Solo & Co OS

[![test](https://github.com/soloandco/soloandco-os/actions/workflows/test.yml/badge.svg)](https://github.com/soloandco/soloandco-os/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![node](https://img.shields.io/badge/node-%3E%3D20-339933)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

**[English](#english) · [한국어](#korean)**

<a id="english"></a>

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

---

<a id="korean"></a>

# 한국어

![점검 리포트 한 장: 운영자가 정할 것 3개와 빨강·초록·모름으로 표시한 10개 항목(예시 데이터)](docs/assets/hero.ko.png)

AI와 일하는 방식을 스스로 점검하고 고쳐 가게 만드는 오픈소스 Business OS입니다. 1인 창업자·프리랜서·매니지먼트 조직의 실제 업무 흐름을 인터뷰로 파악해 기록 폴더를 만들고, 그 기록으로 정해진 주기마다 일하는 방식을 평가합니다.

> Status: `v0.2.0` experimental. 실제 사용자 인터뷰와 호환성 검증 전까지 구조가 변경될 수 있습니다.

## 내 과거 기록으로 바로 써 보기

Node.js 20 이상과, 이미 Claude Code나 Codex로 일해 온 폴더가 있으면 됩니다.

1. 워크스페이스를 만듭니다(설치 없이 깃허브에서 바로 실행).

   ```bash
   npx github:soloandco/soloandco-os --preset solo-founder --target ./my-business-os --name "My Business"
   ```

2. `my-business-os`를 Claude Code나 Codex로 엽니다.
3. 「과거 기록으로 점검」이라고 말하고, 그동안 일한 폴더를 알려 줍니다.

스크립트가 이 컴퓨터 안에서 그 폴더의 과거 대화·커밋·작업 기록을 읽고, AI가 위 그림 같은 리포트 한 장을 씁니다. 대화 원문은 저장하지 않고, 토큰·메일 주소는 AI가 보기 전에 가리며, 리포트에 읽은 폴더를 적습니다.

## 핵심: 스스로 점검하는 업무 루프

AI와 일하는 방식은 한 번 정하면 굳습니다. 같은 지적이 반복되고, 규칙 문서는 길어져 매 세션이 느려지고 토큰이 늘고, 자동화는 옛 값을 들고 돕니다. 생성된 워크스페이스는 이것을 기록으로 잡아냅니다.

```text
오늘 기록 → 자가 평가(10개 항목) → 개선안(최대 3개) → 점검 리포트 한 장 → 운영자 승인 → 반영 → 다음 평가에서 효과 확인
```

- AI가 일을 끝내거나, 막히거나, 운영자 답을 기다리며 멈추거나, 지적을 받으면 `영역/운영/오늘기록.md`에 한 줄을 남깁니다.
- 격주(바꿀 수 있음)마다 「점검」이라고 하면 AI가 그 기록으로 10개 항목을 평가합니다. 기록 연속성·반복 지적·사람 대기·규칙의 형태·검사의 정직성·정본 읽기·자동화 상태·손 반복·군살·지침 무게입니다.
- 개선안은 `규칙 한 줄`·`자동 검사`·`자동화`·`위임`·`빼기` 중 하나이고, 운영자가 승인한 것만 반영합니다. 규칙을 하나 더할 때는 뺄 후보도 하나 함께 냅니다.
- 다음 점검은 지난 개선안이 실제로 효과가 있었는지부터 확인합니다.
- 설치 직후에도 평가받을 수 있습니다. 「과거 기록으로 점검」이라고 하면 그 폴더에서 이미 쓴 Claude Code·Codex 대화, 커밋, 기존 작업 기록을 스크립트(`.soloandco/history.mjs`)가 읽어 첫 리포트를 만듭니다. 이 컴퓨터 안에서만 읽고, 대화 원문은 저장하지 않습니다.
- 점검이 끝나면 `영역/운영/점검리포트/<점검일>.md`에 정할 것·지난 개선안 효과·멈춘 자동화·숫자만 모은 한 장이 남습니다. 숫자는 스크립트(`.soloandco/review-stats.mjs`)가 기록에서 셉니다.
- 사람이 컴퓨터 앞에 붙어 있어야 하는 지점도 잽니다. AI가 답을 기다리며 멈춘 일은 `기다렸다`로 남고, 같은 종류가 쌓이면 `영역/운영/위임목록.md`에 「묻지 않고 해도 되는 범위」를 더하자는 개선안이 나옵니다. 밖으로 보내기·돈·지우기·계약은 위임 목록에 있어도 매번 묻습니다.
- 사람 없이 도는 예약 작업·스크립트·훅은 `영역/운영/자동화목록.md`에 둡니다. 점검이 멈춘 자동화, 켜지 않은 자동화, 결과를 아무도 안 보는 자동화를 찾습니다.
- 지침 분량과 중복 문장은 AI가 아니라 스크립트(`.soloandco/instruction-weight.mjs`)가 셉니다. git을 쓰면 커밋할 때마다 경고합니다(막지는 않습니다).
- 개발 저장소·영상 작업 폴더는 옮기지 않고 「연결 폴더」로 등록합니다. 점검이 그 폴더들의 커밋 이력까지 읽어 「일은 했는데 기록이 없는 폴더」를 찾습니다(아래 「연결 폴더」).
- 설치할 때 자동 점검을 고르면 Claude 데스크톱 앱의 예약 작업이 매주 점검할 때인지 확인하고 혼자 점검합니다(아래 「자동 점검」).

설계 결정과 이유는 [docs/self-review-loop.md](docs/self-review-loop.md)에 있습니다.

## 무엇이 다른가요?

- “어떤 폴더를 원하세요?” 대신 최근 실제 업무가 어떻게 시작하고 수금으로 끝났는지 묻습니다.
- 질문지를 나열하지 않습니다. 홈페이지·소개 자료를 먼저 읽고, 자료에 없는 것만 묻습니다.
- AI는 인터뷰와 분류를 담당하고, 결정론적 생성기가 폴더를 만듭니다.
- 같은 인터뷰 JSON은 같은 프리셋·모듈 구조를 만듭니다.
- 생성 직후 고객·상품 필수 온보딩을 완료하기 전에는 홈페이지·콘텐츠·마케팅·영업 실행을 차단합니다.
- Codex나 Claude Code로 세팅하고 씁니다. 둘 중 어느 쪽을 써도 같은 규칙과 스킬을 읽습니다.
- 계약·고객·재무 등 민감 정보가 공개 예제에 포함되지 않도록 설계합니다.

## 프리셋

| 프리셋 | 대상 | 핵심 구조 |
|---|---|---|
| `management-agency` | 여러 1인 사업자를 육성하는 조직 | 영역: 고객·멤버·지원 서비스·영업·재무·계약 |
| `solo-founder` | 자신의 상품·고객·콘텐츠를 운영하는 1인 창업자 | 영역: 고객·상품·콘텐츠·재무 |
| `freelancer` | 여러 고객 프로젝트를 수행하는 프리랜서 | 영역: 고객·서비스·영업·콘텐츠·재무 |

프리셋은 `영역/` 아래만 다릅니다. 맨 위 폴더는 모두 같습니다.

선택 모듈: `automation`, `brand`, `community`, `content`, `ir`, `lecture`, `ventures`, `website`.

`ventures`는 따로 폴더를 만들지 않습니다. 실험도 끝나는 날이 있는 일이라 `프로젝트/`에 둡니다.

## 폴더는 네 가지로만 나눕니다

티아고 포르테가 「세컨드 브레인」에서 정리한 PARA 방식을 따릅니다. 주제가 아니라 **언제까지 쓰는가**로 나누기 때문에, 파일을 받았을 때 둘 곳을 고민하는 시간이 줄어듭니다.

```text
<워크스페이스>/
├── 프로젝트/   끝나는 날이 있는 일. 폴더 하나 = 일 하나 (2026-11-가나상사-홈페이지)
├── IR/         ir 모듈을 고르면 생김. 투자 라운드마다 폴더 하나
├── 영역/       끝나지 않고 계속 맡는 일. 고객·영업·콘텐츠·재무·운영
├── 기업자료/   회사 사실의 정본. 가격·연락처·핵심지표·결정기록과 받은 자료
│   ├── 제공자료/     새 자료를 일단 넣는 곳
│   ├── 원본보고서/   외부 분석 보고서 PDF
│   └── BM/<사업>/    사업별 분석
└── 보관/       끝난 프로젝트를 통째로 옮겨 두는 곳
```

- 둘 곳을 모르겠으면 `기업자료/제공자료/`에 넣습니다. 정리는 AI가 합니다.
- 폴더마다 목차 문서(`index.md`)를 두지 않습니다. 지도는 루트 `README.md` 한 장입니다.
- 끝난 프로젝트는 지우지 않고 `보관/`으로 옮깁니다. 검색은 되고 눈앞에서는 사라집니다.

## 기록은 요약 문서가 아니라 표에 쌓습니다

가격·연락처·고객 목록처럼 같은 형태로 반복되는 기록은 처음부터 빈 표로 생성됩니다. 한 줄씩 더하면 되고, AI는 표를 그대로 읽습니다. AI가 요약 문서를 계속 고쳐 쓰는 위키 방식보다 비용이 적고, 금액·조건 같은 원래 값이 바뀌지 않습니다.

숫자는 `기업자료/핵심지표.md`에 기준일을 달아 줄을 더하므로 추이가 남습니다. 「점검」 때 AI가 지표마다 직전 값과 비교해 `영역/운영/점검기록.md`에 한 줄씩 남기고, 달라진 이유는 추측하지 않고 묻습니다. 주기(기본 격주, 인터뷰에서 고른 주기)는 생성된 `AGENTS.md`의 「점검 주기」 한 줄에서 바꿉니다.

## IR 모듈

`ir` 모듈을 고르면 맨 위에 `IR/` 폴더가 생깁니다. 투자 라운드마다 `IR/<라운드>/` 폴더 하나를 쓰고, 그 안을 셋으로 나눕니다.

| 폴더 | 담는 것 |
|---|---|
| `작업/` | 팩트시트·원고·구성안·숫자 확인 기록 |
| `최종/` | 투자자에게 보낼 파일 |
| `자료/` | 회사가 확인해 준 서류 |

IR 제작 도구는 `기업자료/`에서 회사 사실을 읽고 `IR/<라운드>/`에 씁니다. 숫자는 모든 워크스페이스에 생기는 `기업자료/핵심지표.md` 한 곳에서 가져오므로, 수치가 바뀌어도 그 표만 고치면 됩니다. 시장·경쟁·자금 계획은 미리 표로 만들지 않습니다. 라운드마다 회사가 정하는 값이라 IR을 만들 때 팩트시트에 적습니다.

## 브랜드 모듈

`brand` 모듈을 선택하면 두 개의 파일이 함께 생성됩니다.

| 파일 | 읽는 대상 |
|---|---|
| `기업자료/브랜드/브랜드_규격.md` | 사람. 처음 값을 채우는 안내판 |
| `.agents/skills/<이름>-brand/SKILL.md` | Codex·Claude Code. 값의 정본 (`.claude/skills/`에는 이곳을 가리키는 포인터) |

인터뷰에서 홈페이지·소개 자료의 실제 색과 서체를 뽑아 두 파일에 채웁니다. 그다음부터는 "소개서 만들어줘"라고만 해도 자기 브랜드 색으로 나옵니다. 매번 색을 다시 불러줄 필요가 없습니다.

정해진 브랜드가 아직 없으면 값을 비운 채 생성됩니다. 이때 스킬은 **스스로 적용을 중단하고** 사용자에게 색을 묻도록 쓰여 있습니다. AI가 임의로 색을 고르지 않게 하기 위한 장치입니다.

스킬 폴더 이름은 ASCII로 만들어집니다. 한글 워크스페이스 이름은 `workspace-brand`로 떨어지므로 원하는 이름으로 바꿔 쓰면 됩니다.

## 시작하는 두 가지 방법

설치하기 전에 한 가지를 먼저 정합니다. 생성기를 인자 없이 실행하면 이 질문부터 나옵니다.

```
노션 템플릿을 먼저 만들까요? 설치 없이 노션에서 바로 씁니다. [Y/n]
```

| 방법 | 누구에게 | 무엇이 생기나 |
|---|---|---|
| **노션 템플릿** (기본) | 터미널을 쓰지 않는 1인 창업자 | 표 4개와 페이지 3개. 매일 「오늘 시작」 한마디로 돌아갑니다 |
| **파일 워크스페이스** | 코드 도구를 함께 쓰는 사용자 | 프리셋 기반 폴더 구조와 온보딩 관문 |

노션으로 시작하려면 [`docs/notion/template.md`](docs/notion/template.md)를 노션에서 `가져오기 > Markdown`으로 올리고, 표를 데이터베이스로 전환한 뒤, 「클로드 지시문」 페이지를 AI 도구의 지시문에 붙입니다. 설치할 것이 없습니다.

5명 이하 팀이 클로드에게 시킨 일을 빠짐없이 기록하려면 [`docs/notion/team-template.md`](docs/notion/team-template.md)를 같은 방법으로 씁니다. 표 2개(업무 기록·고객사)와 지시문으로 되어 있습니다.

두 양식 모두 일을 끝낼 때 「소요 시간」을 적습니다. 다음 견적의 근거를 쌓기 위한 칸입니다. Claude Code나 Codex로 한 일은 [`scripts/session-time.mjs`](scripts/session-time.mjs)가 세션 기록의 시각으로 재 줍니다(`node scripts/session-time.mjs --session <세션 id>`).

두 방법 모두 온보딩을 먼저 통과해야 홈페이지·콘텐츠·마케팅·영업으로 넘어갑니다.

## 빠른 시작 (파일 워크스페이스)

Node.js 20 이상이 필요합니다. 생성기는 `npm install` 없이 바로 돌아갑니다. `--preset`을 주면 노션 템플릿 질문을 건너뛰고, 노션 연동 여부만 한 번 묻습니다(아래 「노션 연동」).

> 터미널이 낯설면 Codex나 Claude Code에 이 README 주소를 주고 「이대로 설치해 줘」라고 하면 됩니다. Node.js 설치부터 워크스페이스 생성까지 대신 진행합니다.

저장소를 받지 않고 한 줄로 만들 수 있습니다. 깃허브에서 바로 받아 실행합니다.

```bash
npx github:soloandco/soloandco-os --preset solo-founder --target ./my-business-os --name "My Business"
```

코드를 고치거나 인터뷰로 만들려면 저장소를 받습니다.

```bash
git clone https://github.com/soloandco/soloandco-os.git
cd soloandco-os
npm test

node ./bin/create-soloandco-os.mjs --preset solo-founder --modules automation,brand,content,website --target ../my-business-os --name "My Business"
```

생성된 워크스페이스는 `onboarding.md`가 `blocked`인 상태로 시작합니다. 필수는 네 가지입니다. 가장 먼저 데려올 고객, 판매 상품, 팔지 않는 고객, 실제로 결과를 낸 적 있는 일. 이 넷을 운영자와 확인해 채우고 `status: active`로 바꾼 뒤 검사합니다. 구매 계기·반론·증거 같은 나머지 항목은 비워 두고 시작해도 됩니다.

```bash
cd ../my-business-os
node .soloandco/onboarding-check.mjs
```

`OK: onboarding complete`가 나온 뒤 홈페이지·콘텐츠·마케팅·영업 업무를 시작합니다. 규칙은 생성된 `AGENTS.md` 한 곳에 있고, `CLAUDE.md`는 그 파일을 가리키는 포인터입니다. `AGENTS.md`를 읽는 다른 AI 도구도 같은 규칙을 따릅니다.

### 노션 연동

파일 워크스페이스를 만들 때 한 번 묻습니다.

```
노션과 연동할까요? 맡긴 일이 노션 표에 기록되고, 사업 자료는 이 폴더에 남습니다. [y/N]
```

| 답 | 생기는 것 | AI가 하는 일 |
|---|---|---|
| **예** | `영역/운영/노션_업무기록표.md`(노션으로 가져올 업무 기록 표), `.soloandco/session-time.mjs`(소요 시간 측정), `AGENTS.md`의 노션 기록 규칙 | 일을 시작하기 전에 노션 표에 한 줄을 만들고, 끝나면 완료·결과·소요 시간을 적습니다. 답 끝에 「노션 기록:」 한 줄 |
| **아니요** (기본) | `AGENTS.md`에 노션을 쓰지 않는다는 한 줄 | 노션이 연결돼 있어도 노션에 쓰지 않습니다 |

질문 없이 정하려면 `--notion yes` 또는 `--notion no`를 붙입니다. 인터뷰 프로필에서는 `"notion": true`로 정합니다. 답할 수 없는 환경(자동 실행)에서는 `no`입니다. 선택은 `.soloandco/config.json`의 `notion`에 남고, 노션 표 주소도 그 자리(`notion.workLogUrl`)에 적습니다.

나중에 바꾸려면 `AGENTS.md`의 「노션 연동」 절과 `config.json`의 `notion` 값을 함께 고칩니다.

### 자동 점검 (Claude)

이어서 한 번 더 묻습니다.

```
점검을 주기마다 자동으로 돌릴까요? Claude 데스크톱 앱의 예약 작업으로 등록하는 안내를 함께 만듭니다. [Y/n]
```

| 답 | 생기는 것 | 이후 |
|---|---|---|
| **예** (기본) | `영역/운영/자동점검_설정.md`(설정 안내), `.soloandco/scheduled-review.md`(예약 작업이 따르는 절차), `.claude/settings.json`(점검에 필요한 명령만 허용), `AGENTS.md`의 승인 대기 규칙 | 안내대로 Claude 데스크톱 앱 Code 탭에 예약 작업을 한 번 등록합니다. 매주 점검할 때인지 확인하고, 때가 되면 혼자 점검해 개선안을 `제안`으로, 리포트를 `영역/운영/점검리포트/`에 남깁니다. 다음에 세션을 열면 AI가 리포트를 보여 주며 승인을 묻습니다 |
| **아니요** | 없음 | 「점검」이라고 말할 때만 점검합니다 |

- 예약 작업에는 `.soloandco/scheduled-review.md`를 읽으라는 한 줄만 넣습니다. 절차나 주기를 바꿔도 예약을 다시 만들 필요가 없습니다.
- 앱이 켜져 있고 컴퓨터가 깨어 있을 때만 돕니다. 클라우드 예약(`/schedule`)은 이 컴퓨터의 폴더를 읽지 못해 쓰지 않습니다. 앱을 켜 두기 어려우면 안내 문서의 「고급」 절대로 `claude -p`를 운영체제 예약에 걸 수 있습니다.
- 질문 없이 정하려면 `--auto-review yes` 또는 `--auto-review no`, 인터뷰 프로필에서는 `"autoReview": true`. 답할 수 없는 환경에서는 `no`입니다.

### 연결 폴더 (개발·영상)

코드 저장소와 영상 작업 폴더는 워크스페이스 안으로 옮기지 않습니다. 자기 이력·원격·공개 범위와 큰 파일이 있기 때문입니다. 대신 워크스페이스의 `영역/운영/연결폴더.md`에 한 줄씩 등록하고, 기록과 점검을 한 곳으로 모읍니다.

```bash
node .soloandco/folders.mjs link ../my-app --kind 개발
node .soloandco/folders.mjs link ../launch-video --kind 영상 --output "드라이브 주소"
```

- 등록하면 그 폴더에 `CLAUDE.local.md` 안내를 남깁니다. 그 폴더에서 Claude Code를 열어도 「일을 끝내거나 지적을 받으면 워크스페이스 오늘 기록에 한 줄」 규칙이 붙습니다. 이 파일은 그 저장소의 `.git/info/exclude`에 올라가 커밋되지 않으므로, 공개 저장소에 비공개 워크스페이스 경로가 나가지 않습니다. 저장소의 `AGENTS.md`는 건드리지 않습니다.
- 오늘 기록에는 「폴더」 칸이 있어 어디서 한 일인지 남습니다.
- 점검 때 `node .soloandco/folders.mjs activity`가 연결 폴더마다 지난 점검 뒤 커밋 수와 기록 줄 수를 세고, 커밋은 있는데 기록이 없으면 「기록 누락 의심」으로 표시합니다. 읽기만 합니다.
- 영상 완성본은 「완성본 위치」에 주소만 적고 파일은 옮기지 않습니다.
- 인터뷰로 설치하면 연결할 폴더를 물어 프로필의 `linkedFolders`에 담고, 설치 뒤 `link --all`로 안내를 남깁니다.
- Codex는 같은 폴더의 `AGENTS.md`를 대신하는 파일(`AGENTS.override.md`)만 있어서 안내 파일을 남기지 않습니다. Codex로 연결 폴더에서 일할 때는 첫 지시에 워크스페이스 경로를 알려 줍니다.

생성 전에 구조만 확인할 수도 있습니다.

```bash
node ./bin/create-soloandco-os.mjs --preset management-agency --target ../preview --dry-run
```

## 인터뷰로 생성하기 (Codex·Claude Code)

1. 이 저장소 폴더에서 Codex나 Claude Code를 엽니다.
2. 「`prompts/interview.md`를 읽고 인터뷰를 진행해 줘」라고 말합니다. 질문 형식은 [`schemas/interview-profile.schema.json`](schemas/interview-profile.schema.json)을 따릅니다.
3. 인터뷰가 끝나면 AI가 요약을 보여 주고 확인을 받습니다.
4. AI가 `interview-profile.json`을 저장하고 생성기를 실행합니다. 손으로 할 때는 아래 명령입니다.

```bash
node ./bin/create-soloandco-os.mjs --profile interview-profile.json --target ../my-business-os
```

인터뷰 없이 예시로 먼저 보려면 예시 프로필을 씁니다.

```bash
node ./bin/create-soloandco-os.mjs --profile ./examples/interview-profile.json --target ../sample-business-os
```

API 키는 필요하지 않습니다. 생성된 워크스페이스는 맨 위 폴더에서 Codex나 Claude Code로 엽니다. 두 도구 모두 `AGENTS.md`를 규칙으로 읽고(Claude Code는 `CLAUDE.md` 포인터를 거침), 스킬은 `.agents/skills/`(Codex)와 그곳을 가리키는 `.claude/skills/`(Claude Code)에 생깁니다.

## 검증

```bash
npm test
npm pack --dry-run
```

GitHub Actions가 모든 push와 pull request에서 Windows·macOS·Linux 및
Node.js 20·22 조합을 자동 검사합니다.

## 안전 원칙

- 생성기는 기존 파일이 있는 폴더를 덮어쓰지 않습니다.
- 드라이브 루트와 사용자 홈 디렉터리에는 생성하지 않습니다.
- 비밀번호·토큰·은행 인증정보·불필요한 개인정보를 인터뷰하지 않습니다.
- 실제 수치가 없으면 `0`이 아니라 `unknown`을 사용합니다.
- 고객·상품 온보딩이 끝나기 전에는 AI가 빈 값을 추정해 다음 산출물을 만들지 않습니다.
- 실제 운영 저장소를 공개판으로 직접 복제하지 않습니다.

## 프로젝트 구조

```text
bin/        CLI
src/        프리셋과 생성 로직
schemas/    인터뷰 출력 계약
prompts/    모델별 인터뷰 프롬프트
docs/       아키텍처와 운영 문서
examples/   완전히 가상화된 예제
test/       생성·검증·안전 테스트
```

## 로드맵

- 실제 사용자 15명 문제 인터뷰
- Windows·macOS·Linux 호환성 테스트
- 대화형 CLI
- 익명화 검사와 공개 내보내기 도구
- 프리셋 업데이트·마이그레이션
- npm `create-soloandco-os` 배포(사용자가 늘면. 지금은 깃허브에서 바로 설치)

## 지원과 기여 범위

- 1인이 유지보수하는 프로젝트입니다. 이슈는 읽지만 응답 기한을 보장하지 않습니다.
- 환영하는 기여: 템플릿 개선, 번역, 문서 수정, 프리셋 다듬기.
- 메인테이너가 결정하는 영역: 폴더 구조, 스키마, 검사 규칙, 생성기 안전 동작, 라이선스. 구현 전에 이슈로 먼저 제안해 주세요.

## 기여와 보안

- 기여: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- 보안 제보: [`SECURITY.md`](SECURITY.md)
- 행동 강령: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)

Apache-2.0으로 공개됩니다. Solo & Co 명칭과 로고는 [상표 정책](TRADEMARKS.md)을 따릅니다.
