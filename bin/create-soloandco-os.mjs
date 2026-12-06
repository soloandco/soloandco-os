#!/usr/bin/env node

import { createInterface } from "node:readline/promises";

import { buildPlan, generateWorkspace, loadManifest, loadProfile } from "../src/generator.mjs";

const STARTS = ["notion", "folder"];

function usage() {
  const manifest = loadManifest();
  return `Solo & Co OS workspace generator\n\nUsage:\n  create-soloandco-os --preset <name> --target <path> [--name <workspace>] [--modules a,b] [--notion yes|no] [--auto-review yes|no] [--dry-run]\n  create-soloandco-os --profile <interview-profile.json> --target <path> [--notion yes|no] [--auto-review yes|no] [--dry-run]\n  create-soloandco-os --start notion|folder\n  create-soloandco-os --list\n\nStart:\n  notion             노션 템플릿으로 시작합니다. 설치가 필요 없습니다\n  folder             파일 기반 워크스페이스를 생성합니다\n\nNotion (파일 기반일 때):\n  yes                업무를 노션 표에 기록하고, 사업 자료는 폴더에 둡니다\n  no                 노션을 쓰지 않습니다\n  생략하면 터미널에서 한 번 묻고, 답할 수 없는 환경에서는 no 입니다\n\nAuto review (파일 기반일 때):\n  yes                Claude 데스크톱 예약 작업으로 점검을 자동 실행하는 절차와 설정 안내를 만듭니다\n  no                 「점검」이라고 말할 때만 점검합니다\n  생략하면 터미널에서 한 번 묻고(기본 yes), 답할 수 없는 환경에서는 no 입니다\n\nPresets:\n${Object.entries(manifest.presets)
    .map(([name, value]) => `  ${name.padEnd(18)} ${value.description}`)
    .join("\n")}\n\nModules:\n  ${Object.keys(manifest.modules).join(", ")}\n`;
}

function notionGuide() {
  return [
    "노션 템플릿으로 시작합니다. 설치할 것이 없습니다.",
    "",
    "1. docs/notion/template.md 를 노션에서 가져오기 > Markdown 으로 올립니다.",
    "2. 표 4개를 각각 데이터베이스로 전환하고, 파일에 적힌 선택지를 넣습니다.",
    "3. 클로드나 ChatGPT에 이 노션 워크스페이스를 연결합니다.",
    "4. 「클로드 지시문」 페이지를 복사해 프로젝트 지시문에 붙입니다.",
    "5. 「오늘 시작」이라고 말합니다.",
    "",
    "온보딩 표의 필수 4칸(주 고객·상품·팔지 않는 고객·잘하는 것)을 채우고 상태를 active 로 바꾸기 전에는 홈페이지·콘텐츠·마케팅·영업을 시작하지 않습니다. 나머지 칸은 나중에 채워도 됩니다.",
    "파일 기반으로 시작하려면 --start folder 를 붙여 다시 실행합니다.",
    "",
  ].join("\n");
}

async function resolveStart(explicit, presetChosen) {
  if (explicit !== undefined) {
    if (!STARTS.includes(explicit)) throw new Error(`Unknown --start value: ${explicit}`);
    return explicit;
  }
  if (presetChosen) return "folder";
  if (!process.stdin.isTTY || !process.stdout.isTTY) return "folder";
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question("노션 템플릿을 먼저 만들까요? 설치 없이 노션에서 바로 씁니다. [Y/n] ");
    const normalized = answer.trim().toLowerCase();
    return normalized === "" || normalized === "y" || normalized === "yes" ? "notion" : "folder";
  } finally {
    rl.close();
  }
}

// Asked once at install: Notion as the task board, or folder only. The profile answer wins, then the flag.
async function resolveNotion(explicit, profileValue, dryRun) {
  if (typeof profileValue === "boolean" && explicit === undefined) return profileValue;
  if (explicit !== undefined) {
    if (explicit !== "yes" && explicit !== "no") throw new Error(`Unknown --notion value: ${explicit}`);
    return explicit === "yes";
  }
  if (dryRun || !process.stdin.isTTY || !process.stdout.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      "노션과 연동할까요? 맡긴 일이 노션 표에 기록되고, 사업 자료는 이 폴더에 남습니다. [y/N] ",
    );
    const normalized = answer.trim().toLowerCase();
    return normalized === "y" || normalized === "yes";
  } finally {
    rl.close();
  }
}

// Asked once at install. Default yes when someone can answer: the review loop is the core of the OS.
// Without a terminal it stays off so scripted runs never get files nobody asked for.
async function resolveAutoReview(explicit, profileValue, dryRun) {
  if (typeof profileValue === "boolean" && explicit === undefined) return profileValue;
  if (explicit !== undefined) {
    if (explicit !== "yes" && explicit !== "no") throw new Error(`Unknown --auto-review value: ${explicit}`);
    return explicit === "yes";
  }
  if (dryRun || !process.stdin.isTTY || !process.stdout.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      "점검을 주기마다 자동으로 돌릴까요? Claude 데스크톱 앱의 예약 작업으로 등록하는 안내를 함께 만듭니다. [Y/n] ",
    );
    const normalized = answer.trim().toLowerCase();
    return normalized === "" || normalized === "y" || normalized === "yes";
  } finally {
    rl.close();
  }
}

const valueOptions = new Set(["preset", "target", "name", "modules", "notion", "auto-review", "profile", "start"]);

function parseArguments(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run") result.dryRun = true;
    else if (argument === "--help" || argument === "-h") result.help = true;
    else if (argument === "--list") result.list = true;
    else if (argument.startsWith("--")) {
      const key = argument.slice(2);
      if (!valueOptions.has(key)) throw new Error(`Unknown option: ${argument}. Run with --help to see the options`);
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${argument}`);
      result[key] = value;
      index += 1;
    } else throw new Error(`Unexpected argument: ${argument}`);
  }
  return result;
}

async function main() {
  const arguments_ = parseArguments(process.argv.slice(2));
  if (arguments_.help || arguments_.list) {
    process.stdout.write(usage());
    return;
  }

  const presetChosen = Boolean(arguments_.preset || arguments_.profile);
  const start = await resolveStart(arguments_.start, presetChosen);
  if (start === "notion") {
    process.stdout.write(notionGuide());
    return;
  }

  if (!arguments_.target || (!arguments_.preset && !arguments_.profile)) {
    process.stderr.write(usage());
    process.exitCode = 1;
    return;
  }

  const interviewProfile = arguments_.profile ? loadProfile(arguments_.profile) : undefined;
  const modules = interviewProfile?.modules ?? arguments_.modules?.split(",").filter(Boolean) ?? [];
  const notion = await resolveNotion(arguments_.notion, interviewProfile?.notion, arguments_.dryRun);
  const autoReview = await resolveAutoReview(arguments_["auto-review"], interviewProfile?.autoReview, arguments_.dryRun);
  const options = {
    preset: interviewProfile?.preset ?? arguments_.preset,
    name: interviewProfile?.workspaceName ?? arguments_.name,
    modules,
    profile: interviewProfile,
    notion,
    autoReview,
    target: arguments_.target,
  };

  if (arguments_.dryRun) {
    process.stdout.write(`${JSON.stringify(buildPlan(options), null, 2)}\n`);
    return;
  }
  const plan = generateWorkspace(options);
  process.stdout.write(`Created ${plan.preset} workspace at ${plan.target}\n`);
  process.stdout.write("BLOCKED: complete onboarding.md before homepage, content, marketing, sales, or branding work\n");
  process.stdout.write(`Then run inside the new folder: cd "${plan.target}"  then  node .soloandco/onboarding-check.mjs\n`);
  process.stdout.write(
    plan.notion
      ? "Notion: on. Import 영역/운영/노션_업무기록표.md into Notion, then put the table URL in .soloandco/config.json (notion.workLogUrl)\n"
      : "Notion: off\n",
  );
  process.stdout.write(
    plan.autoReview
      ? "Auto review: on. Register the weekly Claude desktop scheduled task by following 영역/운영/자동점검_설정.md\n"
      : "Auto review: off. Say 「점검」 to run a review\n",
  );
  const linked = interviewProfile?.linkedFolders?.length ?? 0;
  process.stdout.write(
    linked
      ? `Linked folders: ${linked} listed in 영역/운영/연결폴더.md. Run node .soloandco/folders.mjs link --all to leave a note in each\n`
      : "Linked folders: none. Add code or video folders later with node .soloandco/folders.mjs link <path>\n",
  );
  process.stdout.write("First review from past records: after onboarding, say 「과거 기록으로 점검」 (reads past Claude Code and Codex sessions with node .soloandco/history.mjs)\n");
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
