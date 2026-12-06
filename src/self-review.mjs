// ---------- Self-review loop ----------
// The core of the OS: on a fixed cycle the agent reads the work records, rates how the work runs on
// fixed items, proposes at most three changes, applies only what the operator approves, checks at the
// next review whether the change worked, and leaves a one-page report the operator can decide from.
// See docs/self-review-loop.md.
//
// The rules an agent needs every session stay in AGENTS.md (a few lines). The full rubric lives in
// 영역/운영/자가평가_기준.md and is read only when a review runs, so the loop does not itself make the
// always-loaded instructions heavier.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { frontmatter } from "./markdown.mjs";

export const selfReviewPaths = {
  dailyLog: "영역/운영/오늘기록.md",
  rubric: "영역/운영/자가평가_기준.md",
  delegation: "영역/운영/위임목록.md",
  automations: "영역/운영/자동화목록.md",
  reports: "영역/운영/점검리포트",
  weightScript: ".soloandco/instruction-weight.mjs",
  statsScript: ".soloandco/review-stats.mjs",
  historyScript: ".soloandco/history.mjs",
  hook: ".soloandco/hooks/pre-commit",
};

// Checked in this order; the first one set to true wins, so the shortest selected cycle is used.
const cycleNames = { weekly: "주간", biweekly: "격주", monthly: "월간", quarterly: "분기" };
export const cadenceKeys = Object.keys(cycleNames);
const defaultCycle = "격주";

export function reviewCycle(profile) {
  const cadence = profile?.reviewCadence;
  if (!cadence || typeof cadence !== "object") return defaultCycle;
  for (const key of cadenceKeys) {
    if (cadence[key] === true) return cycleNames[key];
  }
  // Profiles written before 격주 existed turned reviews off with these three set to false.
  const allOff = ["weekly", "monthly", "quarterly"].every((key) => cadence[key] === false);
  if (allOff) return "없음";
  // A profile that declined 격주 should not get it as the default.
  return cadence.biweekly === false ? cycleNames.monthly : defaultCycle;
}

export function reviewAgentsSection(plan) {
  const cycle = reviewCycle(plan.profile);
  const choices = Object.values(cycleNames).join("·");
  const timing = cycle === "없음"
    ? `- 점검 주기: 없음. 운영자가 「점검」이라고 할 때만 합니다. 이 줄을 ${choices} 중 하나로 바꾸면 주기 안내가 켜집니다.`
    : `- 점검 주기: ${cycle}. 바꾸려면 이 줄만 고칩니다(${choices}·없음).
- 온보딩을 통과한 뒤, 세션을 시작할 때 \`영역/운영/점검기록.md\`의 마지막 점검일이 주기보다 오래됐으면 「점검할 때가 됐습니다」라고 한 번만 말합니다. 다른 일을 막지 않습니다.`;
  // With Notion on, finished tasks already get a Notion row; logging them twice costs tokens and one
  // copy gets skipped. The file keeps what Notion does not record.
  const dailyLogRule = plan.notion
    ? `- 막혔을 때, 운영자 답을 기다리며 멈췄을 때, 운영자가 결과를 고치라고 했을 때, 새 방법을 써 봤을 때, 값을 쟀을 때 \`${selfReviewPaths.dailyLog}\`에 한 줄을 더합니다. 끝낸 일은 노션 업무 기록 표에만 적습니다. 점검은 두 기록으로 합니다.`
    : `- 일을 끝냈을 때, 막혔을 때, 운영자 답을 기다리며 멈췄을 때, 운영자가 결과를 고치라고 했을 때, 새 방법을 써 봤을 때 \`${selfReviewPaths.dailyLog}\`에 한 줄을 더합니다. 점검은 이 기록으로 합니다.`;
  return `## 오늘 기록

${dailyLogRule} 「폴더」 칸에는 일한 곳을 적습니다(이 폴더면 \`워크스페이스\`).
- \`${selfReviewPaths.delegation}\`에 있는 일은 적힌 범위 안에서 묻지 않고 하고, 끝나면 보고합니다.
- 개발 저장소·영상 작업 폴더는 이 워크스페이스로 옮기지 않고 \`영역/운영/연결폴더.md\`에 등록합니다(\`node .soloandco/folders.mjs link <경로>\`).
- 예약 작업·스크립트·훅을 만들거나 끄면 \`${selfReviewPaths.automations}\`를 고칩니다.
- 규칙 파일(\`AGENTS.md\`·스킬)을 고친 뒤 \`node ${selfReviewPaths.weightScript}\`를 실행하고 경고가 나오면 운영자에게 알립니다.

## 점검

${timing}
- 운영자가 「점검」이라고 하면 \`${selfReviewPaths.rubric}\` 문서를 읽고 그 순서대로 합니다. 이 문서는 점검할 때만 읽습니다.
- 개선안은 운영자가 승인한 것만 반영합니다. 규칙을 하나 더하는 개선안에는 뺄 규칙 후보를 하나 함께 냅니다.
`;
}

export function dailyLogMarkdown(date) {
  return `${frontmatter({ type: "Table", title: "오늘 기록", description: "자가 평가의 재료. 일이 어떻게 돌았는지 한 줄씩", date })}
# 오늘 기록

일이 어떻게 돌았는지 한 줄씩 더한다. 최신이 아래. 고치거나 지우지 않는다. 점검은 이 표를 읽고 일하는 방식을 평가한다.

종류는 아래 중 하나다.

- \`했다\`: 끝낸 일
- \`막혔다\`: 멈춘 곳과 이유
- \`기다렸다\`: 운영자 답(권한·확인·검토)을 기다리며 일이 멈춘 것. 무엇을 기다렸는지
- \`지적\`: 운영자가 AI의 결과를 고치라고 한 것. 무엇을 왜 고쳤는지
- \`새로 해 봤다\`: 처음 써 본 방법·도구
- \`숫자\`: 잰 값. 회사 숫자는 \`기업자료/핵심지표.md\`에도 적는다

「폴더」는 일한 곳이다. 이 워크스페이스면 \`워크스페이스\`, 연결한 개발·영상 폴더면 [연결 폴더](연결폴더.md)의 이름을 적는다.

| 날짜 | 폴더 | 종류 | 내용 | 근거 |
|---|---|---|---|---|
`;
}

export function reviewLogMarkdown(date) {
  return `${frontmatter({ type: "Table", title: "점검기록", description: "지표 비교, 일하는 방식 자가 평가, 개선안의 기록", date })}
# 점검기록

점검할 때마다 줄을 더한다. 고치거나 지우지 않는다. 다만 개선안의 「상태」와 「효과」 칸은 그 줄에서 고친다. 순서와 판정 기준은 [자가평가_기준](자가평가_기준.md)에 있고, 점검마다 운영자가 읽을 한 장은 [점검리포트](점검리포트/)에 남는다.

## 지표 비교

| 점검일 | 지표 | 직전 기준일 | 지금 기준일 | 변화 | 이유 |
|---|---|---|---|---|---|

## 자가 평가

| 점검일 | 항목 | 신호 | 근거 |
|---|---|---|---|

## 개선안

| 점검일 | 개선안 | 형태 | 뺄 후보 | 상태 | 효과 |
|---|---|---|---|---|---|
`;
}

// Kinds of work that stay with the operator even when a delegation row seems to cover them.
const alwaysAsk = "밖으로 보내기(메일·메시지·게시), 돈(결제·송금·청구), 지우기, 계약·가격 확정";

export function delegationMarkdown(date) {
  return `${frontmatter({ type: "Table", title: "위임 목록", description: "AI가 묻지 않고 해도 되는 일과 그 범위", date })}
# 위임 목록

AI가 운영자에게 묻지 않고 해도 되는 일이다. 여기 없는 일은 묻는다. 묻고 기다린 일은 [오늘 기록](오늘기록.md)에 \`기다렸다\`로 남고, 같은 종류가 쌓이면 점검이 이 표에 줄을 더하자는 개선안(형태 \`위임\`)을 낸다.

- 줄은 운영자가 승인한 것만 더한다. AI가 스스로 더하거나 범위를 넓히지 않는다.
- 이 표에 있어도 매번 묻는 일: ${alwaysAsk}.
- 범위는 「무엇까지」를 적는다. 「알아서」는 범위가 아니다.

| 일의 종류 | 묻지 않고 해도 되는 범위 | 끝나면 보고 | 승인일 |
|---|---|---|---|
`;
}

// Cycle words the stats script understands; anything else is not checked for staleness.
export const automationCycles = { 매일: 2, 매주: 8, 격주: 15, 매월: 32 };

export function automationsMarkdown(plan, date) {
  const rows = [
    `| 커밋 전 검사 | 훅 | 커밋할 때 | 지침 분량·중복 문장 경고(막지 않음) | \`AGENTS.md\`, \`CLAUDE.md\`, \`.agents/skills/\` | 기록 안 함 | 커밋할 때 화면 | 켜기 전 |`,
  ];
  if (plan.autoReview) {
    rows.push(`| 예약 점검 | 예약 작업 | 매주 | 점검할 때인지 보고, 때가 됐으면 점검과 리포트 | 오늘 기록, 점검기록, 핵심지표 | 아직 없음 | \`${selfReviewPaths.reports}/\` | 켜기 전 |`);
  }
  return `${frontmatter({ type: "Table", title: "자동화 목록", description: "사람 없이 도는 예약 작업·스크립트·훅의 목록과 상태", date })}
# 자동화 목록

사람 없이 도는 것의 목록이다. 예약 작업·스크립트·훅을 새로 만들거나 끄면 이 표를 고친다. 점검 리포트가 이 표로 돌고 있는지, 정직한지, 정본을 읽는지, 쓰이는지를 본다.

- 주기는 \`${Object.keys(automationCycles).join("`·`")}\`·\`커밋할 때\`·\`필요할 때\` 중 하나다.
- 상태는 \`켜기 전\`·\`켜짐\`·\`꺼짐\` 중 하나다. 등록을 마치면 \`켜짐\`으로 바꾼다.
- 마지막 실행은 그 자동화가 스스로 고치거나, 결과를 본 사람이 고친다. 모르면 \`기록 안 함\`이다.

| 이름 | 종류 | 주기 | 하는 일 | 읽는 정본 | 마지막 실행 | 결과 확인 위치 | 상태 |
|---|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}

export function rubricMarkdown(date) {
  return `${frontmatter({ type: "Guide", title: "자가평가 기준", description: "점검의 순서, 항목별 판정 기준, 리포트 형식. 점검할 때만 읽는다", date })}
# 자가평가 기준

이 문서는 점검할 때만 읽는다. 결과는 [점검기록](점검기록.md)에 적고, 운영자가 읽을 한 장은 [점검리포트](점검리포트/)에 남긴다.

## 순서

1. **지난 개선안 효과.** 개선안 표에서 상태가 \`반영\`이고 효과가 빈 줄마다, 그 개선안이 고치려던 증상이 지난 점검 뒤 기록에 또 나왔는지 본다. 효과 칸에 \`사라짐\`·\`남음\`·\`모름\` 중 하나를 적는다.
2. **지표 비교.** 아래 「지표 비교」대로 한다.
3. **자가 평가.** \`node .soloandco/review-stats.mjs\`, \`node .soloandco/instruction-weight.mjs\`, \`node .soloandco/folders.mjs activity\`를 먼저 실행한다. 그다음 지난 점검일 뒤의 [오늘 기록](오늘기록.md), [자동화 목록](자동화목록.md), [위임 목록](위임목록.md), \`기업자료/결정기록.md\`, \`git log\`(git을 쓸 때만)를 읽고 아래 항목마다 한 줄씩 적는다. 노션 연동을 켰으면 끝낸 일(\`했다\`)은 노션 업무 기록 표에서 본다.
4. **개선안.** 최대 3개. 상태는 \`제안\`으로 적는다.
5. **리포트.** 아래 「리포트」대로 \`점검리포트/<점검일>.md\` 한 장을 쓰고 운영자에게 보인다. 개선안은 이 리포트로 한 번에 묻는다.
6. **반영.** 운영자가 승인한 것만 반영하고 상태를 \`반영\`으로 바꾼다. 거절한 것은 \`보류\`. 반영한 것은 \`기업자료/결정기록.md\`에도 적는다. 위임을 승인받았으면 [위임 목록](위임목록.md)에 줄을 더하고 승인일을 적는다.

## 과거 기록으로 첫 점검

오늘 기록이 비어 있는 첫 점검, 또는 운영자가 「과거 기록으로 점검」이라고 할 때 한다. 이 폴더에서 이미 쓴 Claude Code·Codex 대화, 커밋, 기존 작업 기록을 읽는다.

1. 운영자에게 한 번에 묻는다: 그동안 AI와 일한 폴더(이 워크스페이스를 만들기 전에 쓰던 폴더), 시작일, 따로 쓰던 작업 기록 파일. 시작일 답이 없으면 30일 전이다.
2. \`node .soloandco/history.mjs --folder <폴더,폴더> --since <시작일>\`을 실행한다. 이 워크스페이스에서만 일했으면 \`--folder\`를 뺀다. 작업 기록이 다른 파일에 있으면 \`--log <경로>\`를 붙인다.
3. 지적 후보는 키워드로 고른 것이다. 스크립트가 출력한 발췌만 보고 실제 지적만 센다. 대화 파일(\`~/.claude\`, \`~/.codex\`)을 직접 열지 않고, [메일]·[토큰]·[가림] 같은 가림 표시를 원래 값으로 되살리지 않는다. 예약 작업과 보조 에이전트 대화는 스크립트가 이미 뺐다.
4. 아래 「항목」대로 판정하고 「리포트」 형식으로 \`점검리포트/<점검일>-과거기록.md\`를 쓴다. 맨 위에 읽은 폴더·대화 수·기간을, 맨 아래에 「이 점검이 못 본 것」을 적는다.
5. 오늘 기록에 과거 줄을 채워 넣지 않는다. 추정한 줄이 기록에 들어가면 다음 점검이 그것을 사실로 읽는다. 점검기록에는 평소처럼 자가 평가와 개선안 줄을 더한다.
6. 인용은 리포트 전체에서 10개 이하, 운영자 말과 AI 말 모두 하나에 80자 이내다. 사람·고객·회사 이름은 역할(고객 A, 멤버)로 바꿔 적는다. 대화 원문을 파일로 남기지 않는다.
7. 발췌는 지금 점검을 돌리는 AI의 회사로 전송된다(Claude로 돌리면 Codex 대화 발췌도 Anthropic으로 간다). 이 리포트는 공개 저장소에 올리지 않는다.

## 지표 비교

- \`기업자료/핵심지표.md\`의 지표마다 기준일이 가장 최근인 값과 그 직전 값을 비교해 지표당 한 줄을 더한다.
- 같은 지표·같은 단위의 실적끼리만 비교한다. 비고가 \`계획\`·\`추정\`인 줄은 비교하지 않는다.
- 변화가 없어도 적는다. 변화 칸은 \`증가\`·\`감소\`·\`같음\`·\`새 자료 없음\`·\`첫 측정\`·\`unknown\` 중 하나다. 지난 점검 뒤 새 줄이 없으면 \`새 자료 없음\`이다.
- 같은 점검일에 같은 지표를 두 번 적지 않는다.
- 이유는 추측하지 않고 운영자에게 한 번에 묻는다. 답이 없으면 \`unknown\`. 나중에 알게 된 이유는 새 줄로 더한다.

## 항목

신호는 \`빨강\`·\`초록\`·\`모름\` 중 하나다. 근거 칸에는 판정에 쓴 기록 줄(날짜와 내용)이나 검사 결과를 적는다. 근거가 없으면 \`모름\`이다. \`모름\`은 \`초록\`이 아니다.

| 항목 | 빨강 | 근거로 볼 것 |
|---|---|---|
| 기록 연속성 | 일한 날인데 오늘 기록이 빈 날이 있다. 연결 폴더에 커밋은 있는데 그 폴더 이름의 기록이 없다 | 오늘 기록의 날짜·폴더, 커밋 날짜, \`folders.mjs activity\` 결과 |
| 반복 지적 | 같은 종류의 \`지적\`·\`막혔다\`가 두 번 이상 나왔다 | 오늘 기록 |
| 사람 대기 | 같은 종류의 \`기다렸다\`가 두 번 이상 나왔다. 위임 목록에 있는 일인데 물었다 | \`review-stats.mjs\`의 기다림 목록, 위임 목록 |
| 규칙의 형태 | 두 번 이상 반복된 실수가 문서 규칙으로만 있고 자동 검사가 없다 | 반복 지적 항목, \`AGENTS.md\`, \`.soloandco/\` |
| 검사의 정직성 | 「0건」·「이상 없음」이 안 돌아서 나온 것인지 구분되지 않는다 | 검사 결과에 확인한 대상 수가 함께 있는지 |
| 정본 읽기 | 문서·자동화가 정본을 읽지 않고 값을 베껴 들고 있고, 그 값이 정본과 다르다 | 가격·지표가 적힌 다른 문서와 정본 표, 자동화 목록의 「읽는 정본」 |
| 자동화 상태 | \`켜짐\`인데 마지막 실행이 주기보다 오래됐다. \`켜기 전\`으로 두 번의 점검을 넘겼다. 결과를 아무도 보지 않는다. 스크립트가 「해당 없음」이라고 한 줄(git을 쓰지 않는 폴더의 커밋 전 검사)은 판정하지 않는다 | \`review-stats.mjs\`의 자동화 줄, 자동화 목록 |
| 손 반복 | 사람이 같은 손작업을 세 번 이상 했다 | 오늘 기록의 \`했다\` |
| 군살 | 지난 두 번의 점검 동안 한 번도 쓰이지 않은 규칙·스킬·도구·자동화가 있다 | \`AGENTS.md\`, \`.agents/skills/\`, 자동화 목록, 오늘 기록 |
| 지침 무게 | 분량이 한도를 넘었거나 중복 문장이 있다 | \`instruction-weight.mjs\` 결과 |

지침 무게는 스크립트가 센 숫자만으로 판정하지 않는다. 아래 셋도 본다.

- 최근 기록과 한 번도 관련이 없었던 규칙
- 이미 자동 검사가 막고 있어서 문서에서는 빼도 되는 규칙
- 지시 한 줄이면 되는데 경위·사례가 섞여 길어진 규칙

## 개선안

- 한 번에 최대 3개. \`빨강\`부터 고른다.
- 형태는 다음 중 하나다: \`규칙 한 줄\` · \`자동 검사\` · \`자동화\` · \`위임\` · \`빼기\`. 빼기에는 합치기와 옮기기(항상 읽히는 규칙을 필요할 때만 읽는 문서로 내리기)가 들어간다.
- 두 번 이상 반복된 실수에는 \`규칙 한 줄\`보다 \`자동 검사\`를 먼저 고려한다. 문서 규칙은 읽히지 않으면 효과가 없다.
- \`사람 대기\`가 빨강이면 \`위임\`을 먼저 고려한다. 위임 개선안에는 일의 종류와 묻지 않고 해도 되는 범위를 적는다. 매번 묻는 일(${alwaysAsk})은 위임하지 않는다.
- \`자동화\`를 더하는 개선안은 자동화 목록에 넣을 한 줄(주기·읽는 정본·결과 확인 위치)을 함께 적는다.
- \`규칙 한 줄\`을 더하는 개선안은 「뺄 후보」 칸에 뺄 규칙을 하나 적는다. 없으면 이유를 적는다.
- \`빨강\`이 하나도 없으면 \`초록\` 항목 하나를 골라 그 근거가 정말 그 항목을 재고 있는지 확인한다.

## 리포트

운영자가 1분 안에 읽고 정할 수 있는 한 장이다. 점검기록의 표를 옮겨 적지 않는다. 표가 근거이고 리포트는 결정용이다.

- 위치: \`점검리포트/<점검일>.md\`. 같은 날 다시 점검하면 그 파일을 고쳐 쓴다.
- 분량: 40줄 이하. 정할 것 하나는 세 줄 이하.
- 숫자는 \`review-stats.mjs\`와 \`instruction-weight.mjs\`가 낸 값만 쓴다. 어림하지 않는다. 스크립트가 실패했으면 \`모름\`과 이유를 적는다.
- 문제가 없는 절은 「이상 없음(확인한 대상 N개)」 한 줄로 줄인다.

순서는 아래와 같다.

1. **정할 것.** 이번 개선안(최대 3개). 하나마다: 무엇이 달라지나 한 줄, 근거가 된 기록 한 줄, 승인·보류 중 무엇을 권하는지. 위임이면 범위를 적는다.
2. **지난 개선안 효과.** \`사라짐\`·\`남음\`·\`모름\`인 것만. \`남음\`이면 다음에 무엇을 할지 한 줄.
3. **자동화 상태.** 멈춤 의심·켜기 전·꺼짐인 것과, 새로 만들면 좋을 자동화(손 반복에서 나온 것)만.
4. **숫자.** 사람 대기(\`기다렸다\` 수), 지적과 막힘 수, 지침 분량(생성 때 대비 배수). 지난 리포트가 있으면 그 값과 나란히 적는다.
`;
}

// ---------- files ----------

const scriptsDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts");

// Warn-only: the check prints and the hook always lets the commit through.
const preCommitHook = `#!/bin/sh
node ${selfReviewPaths.weightScript}
exit 0
`;

export function writeSelfReviewFiles(target, plan, date) {
  const write = (relativePath, content, mode) => {
    const absolute = path.join(target, relativePath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content, mode ? { encoding: "utf8", mode } : "utf8");
  };
  write(selfReviewPaths.dailyLog, dailyLogMarkdown(date));
  write(selfReviewPaths.rubric, rubricMarkdown(date));
  write(selfReviewPaths.delegation, delegationMarkdown(date));
  write(selfReviewPaths.automations, automationsMarkdown(plan, date));
  write(`${selfReviewPaths.reports}/.gitkeep`, "");
  for (const script of [selfReviewPaths.weightScript, selfReviewPaths.statsScript, selfReviewPaths.historyScript]) {
    fs.mkdirSync(path.dirname(path.join(target, script)), { recursive: true });
    fs.copyFileSync(path.join(scriptsDirectory, path.basename(script)), path.join(target, script));
  }
  write(selfReviewPaths.hook, preCommitHook, 0o755);
}
