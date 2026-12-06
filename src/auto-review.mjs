// ---------- Scheduled self-review (Claude Code desktop) ----------
// A review that waits for someone to say 「점검」 slips whenever nobody opens a session. With this on,
// a Claude Code desktop scheduled task runs once a week, checks whether a review is due, and if so
// runs steps 1-5 of the rubric (up to the report) unattended. Proposals stay `제안`; applying them still needs the
// operator, who is asked at the start of the next session.
//
// No project file can declare a desktop scheduled task, so the generator ships the procedure and a
// setup guide, and the task itself holds one line that points at the procedure. Changing the
// procedure never means editing the task.

import fs from "node:fs";
import path from "node:path";

import { frontmatter } from "./markdown.mjs";
import { selfReviewPaths } from "./self-review.mjs";

export const autoReviewPaths = {
  procedure: ".soloandco/scheduled-review.md",
  guide: "영역/운영/자동점검_설정.md",
  claudeSettings: ".claude/settings.json",
};

export const autoReviewTaskName = "soloandco-review";
// No backticks: inside double quotes a POSIX shell (cron, launchd) would run them as a command.
export const autoReviewInstruction = `이 폴더의 ${autoReviewPaths.procedure} 파일을 읽고 그대로 따른다.`;

// The only commands the unattended run needs. Written to the workspace's .claude/settings.json so a
// run never waits on a permission prompt, and reused as the headless --allowedTools list so the
// shell cannot run anything else (a bare "node *" would allow node -e with arbitrary code).
export const autoReviewAllowedCommands = [
  "Bash(node .soloandco/onboarding-check.mjs)",
  "Bash(node .soloandco/review-stats.mjs *)",
  "Bash(node .soloandco/instruction-weight.mjs)",
  "Bash(node .soloandco/folders.mjs activity *)",
  "Bash(git log *)",
];

// The task fires weekly, so a due date can be missed by up to six days. These thresholds keep each
// cycle close to its length without skipping a week.
const dueDays = { 주간: 6, 격주: 13, 월간: 27, 분기: 84 };

export function autoReviewAgentsLine(plan) {
  if (!plan.autoReview) return "";
  return `- 예약 점검이 켜져 있습니다(\`${autoReviewPaths.guide}\`). 세션을 시작할 때 \`영역/운영/점검기록.md\` 개선안 표에 상태가 \`제안\`인 줄이 있으면 \`${selfReviewPaths.reports}/\`의 가장 최근 리포트를 보여 주고 승인을 묻습니다. 예약 점검이 \`unknown\`으로 남긴 이유도 함께 묻습니다. 답을 받으면 \`${selfReviewPaths.rubric}\`의 순서 6대로 처리합니다. \`${selfReviewPaths.automations}\`의 「예약 점검」 줄이 \`켜짐\`인데 마지막 실행이 8일보다 오래됐으면 「예약 점검이 멈춘 것 같습니다. Claude 앱이 켜져 있었는지 확인해 주세요」라고 한 번 말합니다. 예약 점검 실행 중에는 이 안내를 하지 않고 \`${autoReviewPaths.procedure}\`만 따릅니다.\n`;
}

function procedureMarkdown(date) {
  const thresholds = Object.entries(dueDays).map(([cycle, days]) => `${cycle} ${days}일`).join(" · ");
  return `${frontmatter({ type: "Procedure", title: "예약 점검 절차", description: "Claude Code 예약 작업이 매주 읽고 따르는 절차", date })}
# 예약 점검 절차

이 문서는 사람이 없는 상태에서 예약 작업이 실행한다. 운영자에게 질문할 수 없으니 물어야 할 것은 남겨 두고 넘어간다.

- \`AGENTS.md\`의 세션 시작 안내와 질문(온보딩 안내, 점검 알림, \`제안\` 승인 묻기)은 하지 않는다. 이 절차만 따른다.
- 셸 명령은 아래 ${autoReviewAllowedCommands.length}개만 실행한다. 다른 명령이 필요하면 실행하지 않고 그 항목을 \`모름\`으로 적는다. 권한 질문을 띄우면 사람이 없어 멈춘다. 연결 폴더의 커밋 이력은 \`folders.mjs activity\`로만 본다.
  - \`node .soloandco/onboarding-check.mjs\`
  - \`node .soloandco/review-stats.mjs\`
  - \`node .soloandco/instruction-weight.mjs\`
  - \`node .soloandco/folders.mjs activity\`
  - \`git log --oneline --since=<지난 점검일>\`
- 노션 같은 외부 도구는 부르지 않는다. 노션 연동을 켰다면 끝낸 일(\`했다\`)이 필요한 판정은 \`모름\`으로 적는다.

## 점검할 때인지 먼저 본다

1. \`${selfReviewPaths.automations}\`의 「예약 점검」 줄에서 「마지막 실행」을 오늘 날짜로, 상태가 \`켜기 전\`이면 \`켜짐\`으로 고친다. 점검할 때가 아니어도 고친다. 예약이 멈췄는지 다음 점검이 이 칸으로 알아낸다. 줄이 없으면 건너뛴다.
2. \`node .soloandco/onboarding-check.mjs\`를 실행한다. 통과하지 않으면 「온보딩 전이라 점검하지 않음」을 출력하고 끝낸다.
3. \`AGENTS.md\`의 「점검 주기」 줄을 읽는다. \`없음\`이면 「점검 주기 없음」을 출력하고 끝낸다.
4. \`영역/운영/점검기록.md\`에서 가장 최근 점검일을 찾는다. 점검일이 하나도 없으면 \`.soloandco/config.json\`의 \`generatedAt\`을 쓴다. 오늘이 그날부터 아래 일수 이상 지났을 때만 점검한다.
   - ${thresholds}
5. 점검할 때가 아니면 「다음 점검까지 N일」을 출력하고 끝낸다.

## 점검한다

\`${selfReviewPaths.rubric}\`의 순서 1~5(리포트까지)를 따른다. 다만 사람이 없으므로 아래만 다르다.

- 지표 변화의 이유는 묻지 않고 \`unknown\`으로 적는다. 다음 세션에서 운영자에게 묻는다.
- 개선안은 상태를 \`제안\`으로 적고 멈춘다. 순서 6(반영)은 하지 않는다.
- 상태가 \`제안\`인 줄이 이미 있으면 새 개선안을 만들지 않는다. 운영자가 답하기 전에 제안이 쌓이지 않게 하기 위해서다. 자가 평가 표에는 그대로 줄을 더하고, 리포트의 「정할 것」에는 남아 있는 \`제안\`을 다시 적는다.
- git을 쓰는지는 \`git log\`가 실패하는지로만 판단한다. 실패하면 커밋 이력이 필요한 판정은 \`모름\`이다.
- 고치는 파일은 셋이다. \`영역/운영/점검기록.md\`(줄을 더하고 지난 개선안의 「효과」 칸만 채운다), 리포트 \`${selfReviewPaths.reports}/<점검일>.md\`, 자동화 목록의 「예약 점검」 줄. 규칙·스킬·위임 목록·다른 기록은 고치지 않는다.
- 밖으로 아무것도 보내지 않는다. 메일·메시지·게시·결제·외부 저장소 푸시를 하지 않는다.
- 검사 명령을 실행할 수 없으면 그 항목을 \`모름\`으로 적고 이유를 근거 칸에 쓴다.

## 끝낼 때

세 줄로 출력한다: 점검일, \`빨강\` 항목, 리포트 경로.
`;
}

function guideMarkdown(date) {
  return `${frontmatter({ type: "Guide", title: "자동 점검 설정", description: "Claude Code 데스크톱 예약 작업으로 점검을 주기마다 자동 실행하는 방법", date })}
# 자동 점검 설정 (Claude)

점검은 「점검」이라고 말해야 시작합니다. 세션을 열지 않으면 밀립니다. Claude 데스크톱 앱의 예약 작업에 한 번 등록해 두면 매주 한 번 점검할 때인지 확인하고, 때가 됐으면 혼자 점검합니다.

- 점검이 끝나면 \`${selfReviewPaths.reports}/<점검일>.md\`에 정할 것만 모은 한 장이 남습니다.
- 개선안은 \`제안\`으로만 남깁니다. 반영은 다음에 세션을 열면 AI가 리포트를 보여 주며 묻고, 승인한 것만 합니다.
- 절차는 \`${autoReviewPaths.procedure}\`에 있습니다. 예약 작업에는 그 파일을 읽으라는 한 줄만 넣으므로, 절차를 바꿔도 예약을 다시 만들 필요가 없습니다.

## 준비

- Claude 데스크톱 앱(맥·윈도) 최신 버전과 그 안의 **Code** 탭
- 이 폴더를 Code 탭에서 한 번 열어 신뢰(trust)해 둡니다

## 방법 1: Claude에게 만들어 달라고 하기

Code 탭에서 이 폴더를 열고 아래를 그대로 붙여 넣습니다.

\`\`\`text
이 폴더에 로컬 예약 작업을 만들어 줘.
- 이름: ${autoReviewTaskName}
- 설명: Solo & Co OS 자동 점검
- 이 컴퓨터에서만 실행(Only on this computer)
- 일정: 매주 월요일 오전 9시
- 작업 폴더: 지금 이 폴더
- 권한 모드: Accept edits
- 지시문: ${autoReviewInstruction}
만든 뒤 Run now로 한 번 실행해 줘. 실행이 끝나면 영역/운영/자동화목록.md의 예약 점검 줄이 켜짐인지 봐 줘.
\`\`\`

## 방법 2: 직접 만들기

1. Code 탭 왼쪽 사이드바에서 **Scheduled** → **New task**를 누릅니다.
2. **Only on this computer**를 켭니다. 끄면 클라우드 작업이 되어 이 폴더를 읽지 못합니다.
3. 칸을 채웁니다.
   - Name: \`${autoReviewTaskName}\`
   - Description: \`Solo & Co OS 자동 점검\`
   - Instructions: ${autoReviewInstruction}
   - Working folder: 이 폴더
   - Trigger: **Weekly**, 월요일 09:00
4. Instructions 상자 아래 권한 메뉴를 **Accept edits**로 바꿉니다.
5. 만든 뒤 작업 화면에서 **Run now**를 한 번 눌러 끝까지 도는지 봅니다. 온보딩 전이면 「온보딩 전이라 점검하지 않음」이 나오는 것이 정상입니다. 이때도 \`${selfReviewPaths.automations}\`의 「예약 점검」 줄이 \`켜짐\`으로 바뀌어 있어야 합니다.

## 권한

사람이 없을 때 권한 질문이 뜨면 예약 작업은 거기서 멈춥니다. 그래서 점검에 필요한 명령 ${autoReviewAllowedCommands.length}개만 이 폴더의 \`.claude/settings.json\`에 미리 허용해 두었습니다.

${autoReviewAllowedCommands.map((rule) => `- \`${rule}\``).join("\n")}

- 이 허용은 이 폴더를 Code 탭에서 한 번 열어 신뢰(trust)한 뒤에만 적용됩니다. 「준비」의 두 번째 줄을 건너뛰면 허용이 무시되고 첫 실행에서 권한 질문이 뜹니다.
- 파일 수정은 예약 작업의 권한 모드(**Accept edits**)가 맡습니다. 절차가 고치는 파일은 점검기록, 리포트, 자동화 목록의 「예약 점검」 줄입니다.
- 그래도 실행 기록에 권한 질문이 보이면 그 실행에 들어가 **always allow**를 고릅니다. 절차는 위 명령 밖의 것을 실행하지 않고 \`모름\`으로 적게 되어 있으므로, 질문이 떴다면 절차를 고칠 일입니다.

## 알아 둘 것

- **매주 돌지만 점검은 주기가 됐을 때만 합니다.** 주기는 \`AGENTS.md\`의 「점검 주기」 한 줄이고, 그 줄만 바꾸면 예약도 따라갑니다.
- **앱이 켜져 있고 컴퓨터가 깨어 있어야 돕니다.** 잠들어 있던 사이의 실행은 앱을 다시 켜면 최근 7일 안의 것 하나를 이어서 실행합니다. 설정의 **Keep computer awake**를 켜 두면 덜 놓칩니다.
- **클라우드 예약(\`/schedule\`)은 쓰지 않습니다.** 매번 GitHub 저장소를 새로 받아 돌기 때문에 이 컴퓨터의 폴더를 읽지 못합니다.
- 결과는 예약 작업의 실행 기록(History), \`영역/운영/점검기록.md\`, \`${selfReviewPaths.reports}/\`에 남습니다.
- 예약이 멈추면 자동화 목록의 「마지막 실행」이 낡습니다. 8일이 넘으면 세션을 열 때 AI가 알려 주고, 점검 리포트에도 「멈춤 의심」으로 나옵니다.

## 앱을 켜 두기 어려우면 (고급)

터미널의 \`claude\` 명령을 운영체제 예약(윈도 작업 스케줄러, 맥 launchd, 리눅스 cron)으로 매주 이 폴더에서 실행합니다.

\`\`\`text
claude -p "${autoReviewInstruction}" --permission-mode acceptEdits --allowedTools ${autoReviewAllowedCommands.map((rule) => `"${rule}"`).join(" ")}
\`\`\`

이 한 줄은 윈도 PowerShell과 맥·리눅스 셸에서 똑같이 씁니다.

- 예약 작업의 시작 폴더를 이 폴더로 둡니다.
- 허용 명령은 \`--allowedTools\`로 함께 넘기므로 폴더를 신뢰하지 않아도 멈추지 않습니다.
- 로그인 창을 띄울 수 없으므로 \`claude setup-token\`으로 받은 값을 환경 변수 \`CLAUDE_CODE_OAUTH_TOKEN\`에 넣습니다. \`ANTHROPIC_API_KEY\`가 설정돼 있으면 구독 대신 API 요금으로 청구되니 비워 둡니다.
- 처음 한 번은 직접 실행해 끝까지 도는지 확인합니다. 자세한 옵션은 Claude Code 공식 문서의 headless 안내를 봅니다.
`;
}

const claudeSettings = `${JSON.stringify({ permissions: { allow: autoReviewAllowedCommands } }, null, 2)}\n`;

export function writeAutoReviewFiles(target, date) {
  for (const [relativePath, content] of [
    [autoReviewPaths.procedure, procedureMarkdown(date)],
    [autoReviewPaths.guide, guideMarkdown(date)],
    [autoReviewPaths.claudeSettings, claudeSettings],
  ]) {
    const absolute = path.join(target, relativePath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content, "utf8");
  }
}
