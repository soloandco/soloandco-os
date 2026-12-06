// ---------- Self-review loop ----------
// The core of the OS: on a fixed cycle the agent reads the work records, rates how the work runs on
// eight fixed items, proposes at most three changes, applies only what the operator approves, and
// checks at the next review whether the change worked. See docs/self-review-loop.md.
//
// The rules an agent needs every session stay in AGENTS.md (a few lines). The full rubric lives in
// 영역/운영/자가평가_기준.md and is read only when a review runs, so the loop does not itself make the
// always-loaded instructions heavier.

import { frontmatter } from "./markdown.mjs";

export const selfReviewPaths = {
  dailyLog: "영역/운영/오늘기록.md",
  rubric: "영역/운영/자가평가_기준.md",
  weightScript: ".soloandco/instruction-weight.mjs",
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
    ? `- 막혔을 때, 운영자가 결과를 고치라고 했을 때, 새 방법을 써 봤을 때, 값을 쟀을 때 \`${selfReviewPaths.dailyLog}\`에 한 줄을 더합니다. 끝낸 일은 노션 업무 기록 표에만 적습니다. 점검은 두 기록으로 합니다.`
    : `- 일을 끝냈을 때, 막혔을 때, 운영자가 결과를 고치라고 했을 때, 새 방법을 써 봤을 때 \`${selfReviewPaths.dailyLog}\`에 한 줄을 더합니다. 점검은 이 기록으로 합니다.`;
  return `## 오늘 기록

${dailyLogRule} 「폴더」 칸에는 일한 곳을 적습니다(이 폴더면 \`워크스페이스\`).
- 개발 저장소·영상 작업 폴더는 이 워크스페이스로 옮기지 않고 \`영역/운영/연결폴더.md\`에 등록합니다(\`node .soloandco/folders.mjs link <경로>\`).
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

종류는 다섯 가지 중 하나다.

- \`했다\`: 끝낸 일
- \`막혔다\`: 멈춘 곳과 이유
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

점검할 때마다 줄을 더한다. 고치거나 지우지 않는다. 다만 개선안의 「상태」와 「효과」 칸은 그 줄에서 고친다. 순서와 판정 기준은 [자가평가_기준](자가평가_기준.md)에 있다.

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

export function rubricMarkdown(date) {
  return `${frontmatter({ type: "Guide", title: "자가평가 기준", description: "점검의 순서와 8개 항목의 판정 기준. 점검할 때만 읽는다", date })}
# 자가평가 기준

이 문서는 점검할 때만 읽는다. 결과는 [점검기록](점검기록.md)에 적는다.

## 순서

1. **지난 개선안 효과.** 개선안 표에서 상태가 \`반영\`이고 효과가 빈 줄마다, 그 개선안이 고치려던 증상이 지난 점검 뒤 기록에 또 나왔는지 본다. 효과 칸에 \`사라짐\`·\`남음\`·\`모름\` 중 하나를 적는다.
2. **지표 비교.** 아래 「지표 비교」대로 한다.
3. **자가 평가.** \`node .soloandco/instruction-weight.mjs\`와 \`node .soloandco/folders.mjs activity\`를 먼저 실행한다. 그다음 지난 점검일 뒤의 [오늘 기록](오늘기록.md), \`기업자료/결정기록.md\`, \`git log\`(git을 쓸 때만)를 읽고 아래 8개 항목에 한 줄씩 적는다. 노션 연동을 켰으면 끝낸 일(\`했다\`)은 노션 업무 기록 표에서 본다.
4. **개선안.** 최대 3개를 운영자에게 한 번에 보인다. 상태는 \`제안\`으로 적는다.
5. **반영.** 운영자가 승인한 것만 반영하고 상태를 \`반영\`으로 바꾼다. 거절한 것은 \`보류\`. 반영한 것은 \`기업자료/결정기록.md\`에도 적는다.

## 지표 비교

- \`기업자료/핵심지표.md\`의 지표마다 기준일이 가장 최근인 값과 그 직전 값을 비교해 지표당 한 줄을 더한다.
- 같은 지표·같은 단위의 실적끼리만 비교한다. 비고가 \`계획\`·\`추정\`인 줄은 비교하지 않는다.
- 변화가 없어도 적는다. 변화 칸은 \`증가\`·\`감소\`·\`같음\`·\`새 자료 없음\`·\`첫 측정\`·\`unknown\` 중 하나다. 지난 점검 뒤 새 줄이 없으면 \`새 자료 없음\`이다.
- 같은 점검일에 같은 지표를 두 번 적지 않는다.
- 이유는 추측하지 않고 운영자에게 한 번에 묻는다. 답이 없으면 \`unknown\`. 나중에 알게 된 이유는 새 줄로 더한다.

## 8개 항목

신호는 \`빨강\`·\`초록\`·\`모름\` 중 하나다. 근거 칸에는 판정에 쓴 기록 줄(날짜와 내용)이나 검사 결과를 적는다. 근거가 없으면 \`모름\`이다. \`모름\`은 \`초록\`이 아니다.

| 항목 | 빨강 | 근거로 볼 것 |
|---|---|---|
| 기록 연속성 | 일한 날인데 오늘 기록이 빈 날이 있다. 연결 폴더에 커밋은 있는데 그 폴더 이름의 기록이 없다 | 오늘 기록의 날짜·폴더, 커밋 날짜, \`folders.mjs activity\` 결과 |
| 반복 지적 | 같은 종류의 \`지적\`·\`막혔다\`가 두 번 이상 나왔다 | 오늘 기록 |
| 규칙의 형태 | 두 번 이상 반복된 실수가 문서 규칙으로만 있고 자동 검사가 없다 | 반복 지적 항목, \`AGENTS.md\`, \`.soloandco/\` |
| 검사의 정직성 | 「0건」·「이상 없음」이 안 돌아서 나온 것인지 구분되지 않는다 | 검사 결과에 확인한 대상 수가 함께 있는지 |
| 정본 읽기 | 문서·자동화가 정본을 읽지 않고 값을 베껴 들고 있고, 그 값이 정본과 다르다 | 가격·지표가 적힌 다른 문서와 정본 표 |
| 손 반복 | 사람이 같은 손작업을 세 번 이상 했다 | 오늘 기록의 \`했다\` |
| 군살 | 지난 두 번의 점검 동안 한 번도 쓰이지 않은 규칙·스킬·도구가 있다 | \`AGENTS.md\`, \`.agents/skills/\`, 오늘 기록 |
| 지침 무게 | 분량이 한도를 넘었거나 중복 문장이 있다 | \`instruction-weight.mjs\` 결과 |

지침 무게는 스크립트가 센 숫자만으로 판정하지 않는다. 아래 셋도 본다.

- 최근 기록과 한 번도 관련이 없었던 규칙
- 이미 자동 검사가 막고 있어서 문서에서는 빼도 되는 규칙
- 지시 한 줄이면 되는데 경위·사례가 섞여 길어진 규칙

## 개선안

- 한 번에 최대 3개. \`빨강\`부터 고른다.
- 형태는 넷 중 하나다: \`규칙 한 줄\` · \`자동 검사\` · \`자동화\` · \`빼기\`. 빼기에는 합치기와 옮기기(항상 읽히는 규칙을 필요할 때만 읽는 문서로 내리기)가 들어간다.
- 두 번 이상 반복된 실수에는 \`규칙 한 줄\`보다 \`자동 검사\`를 먼저 고려한다. 문서 규칙은 읽히지 않으면 효과가 없다.
- \`규칙 한 줄\`을 더하는 개선안은 「뺄 후보」 칸에 뺄 규칙을 하나 적는다. 없으면 이유를 적는다.
- \`빨강\`이 하나도 없으면 \`초록\` 항목 하나를 골라 그 근거가 정말 그 항목을 재고 있는지 확인한다.
`;
}
