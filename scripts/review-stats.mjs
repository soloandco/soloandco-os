#!/usr/bin/env node
// Review numbers for a Solo & Co OS workspace.
//
// The review report quotes numbers, and numbers an agent estimates drift from the records. This script
// counts them from the files instead: daily-log rows since the last review by kind, every 기다렸다 row
// (the operator was the bottleneck), the automation list with stale or never-enabled rows flagged,
// whether the pre-commit hook is actually switched on, delegation rows, and instruction size against
// the size at generation.
//
// Read-only. Always exits 0 and says what it read, so "nothing flagged" can be told apart from
// "nothing was read".
//
// Usage: node .soloandco/review-stats.mjs [--since YYYY-MM-DD] [--root <workspace>] [--json]

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const root = path.resolve(option("root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));

const paths = {
  dailyLog: "영역/운영/오늘기록.md",
  reviewLog: "영역/운영/점검기록.md",
  delegation: "영역/운영/위임목록.md",
  automations: "영역/운영/자동화목록.md",
  config: ".soloandco/config.json",
};
// Same words as the daily log template (checked by test/review-stats.test.mjs).
export const kinds = ["했다", "막혔다", "기다렸다", "지적", "새로 해 봤다", "숫자"];
// Days after which an enabled automation with this cycle counts as stopped. Same words as the table.
export const staleDays = { 매일: 2, 매주: 8, 격주: 15, 매월: 32 };
const leadingBom = new RegExp(`^${String.fromCharCode(0xfeff)}`);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const readText = (relative) => {
  try {
    return fs.readFileSync(path.join(root, relative), "utf8").replace(leadingBom, "");
  } catch {
    return null;
  }
};

function localToday() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

// Rows of the markdown table whose header starts with the given cell, as objects. Agents sometimes
// append after a blank line or a stray note, so the scan keeps going until the next heading and
// counts the non-table lines it passed instead of stopping at them.
function tableRows(text, firstHeader) {
  if (text === null) return null;
  const lines = text.split(/\r?\n/);
  const header = lines.findIndex((line) => line.startsWith(`| ${firstHeader} |`));
  if (header < 0) return null;
  const cells = (line) => line.split("|").slice(1, -1).map((cell) => cell.trim());
  const names = cells(lines[header]);
  const rows = [];
  let skipped = 0;
  for (const line of lines.slice(header + 2)) {
    if (line.startsWith("#")) break;
    if (!line.trim()) continue;
    if (!line.trimStart().startsWith("|")) {
      skipped += 1;
      continue;
    }
    const values = cells(line.trimStart());
    rows.push(Object.fromEntries(names.map((name, index) => [name, values[index] ?? ""])));
  }
  rows.skipped = skipped;
  return rows;
}

// Same rule as folders.mjs: today's rows belong to the review in progress, not the previous one.
function lastReviewDate(config) {
  const today = localToday();
  const dates = (readText(paths.reviewLog) ?? "").match(/^\| (\d{4}-\d{2}-\d{2}) \|/gm) ?? [];
  const latest = dates.map((match) => match.slice(2, 12)).filter((date) => date < today).sort().pop();
  return latest ?? config?.generatedAt ?? null;
}

function dailyLog(since) {
  const rows = tableRows(readText(paths.dailyLog), "날짜");
  if (rows === null) return { error: `${paths.dailyLog}의 표를 찾지 못함` };
  // Rows on the review day itself are counted again at the next review: overlap is safer than losing
  // rows logged after that review finished.
  const badDates = rows.filter((row) => !datePattern.test(row["날짜"])).length;
  const recent = rows.filter((row) => datePattern.test(row["날짜"]) && (!since || row["날짜"] >= since));
  const byKind = Object.fromEntries(kinds.map((kind) => [kind, 0]));
  let other = 0;
  for (const row of recent) {
    if (row["종류"] in byKind) byKind[row["종류"]] += 1;
    else other += 1;
  }
  const pick = (kind) => recent.filter((row) => row["종류"] === kind).map((row) => ({ date: row["날짜"], folder: row["폴더"], text: row["내용"] }));
  return { rows: recent.length, unreadable: rows.skipped + badDates, byKind, otherKinds: other, waits: pick("기다렸다"), corrections: pick("지적"), blocked: pick("막혔다") };
}

const runGit = (gitArgs) => {
  try {
    return execFileSync("git", ["-C", root, ...gitArgs], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
// The native realpath also expands Windows short names (C:\Users\RUNNER~1), which git never prints.
const samePath = (a, b) => {
  const real = (value) => {
    try {
      return fs.realpathSync.native(value);
    } catch {
      return path.resolve(value);
    }
  };
  const normalize = (value) => (process.platform === "win32" ? real(value).toLowerCase() : real(value));
  return normalize(a) === normalize(b);
};

// true / false when git says so for this workspace; a string when it cannot be judged.
function hookState() {
  // Empty prefix means the workspace is the top of its repository. Asking git avoids comparing two
  // spellings of the same path.
  const prefix = runGit(["rev-parse", "--show-prefix"]);
  if (prefix === null) return "git 아님";
  // A relative core.hooksPath is resolved against the top of the repository git is in. When that is
  // a parent folder, the workspace's own hook folder is not what runs.
  if (prefix !== "") return "상위 저장소 안";
  const value = runGit(["config", "--get", "core.hooksPath"]);
  if (!value) return false;
  if (!path.isAbsolute(value)) return path.posix.normalize(value.replace(/\\/g, "/")).replace(/\/$/, "") === ".soloandco/hooks";
  return samePath(value, path.join(root, ".soloandco", "hooks"));
}

function automations(today) {
  const rows = tableRows(readText(paths.automations), "이름");
  if (rows === null) return { error: `${paths.automations}의 표를 찾지 못함` };
  const hook = hookState();
  const results = rows.map((row) => {
    const base = { name: row["이름"], kind: row["종류"], cycle: row["주기"], status: row["상태"], lastRun: row["마지막 실행"] };
    // The table says what the operator meant; git config says whether the hook really runs.
    if (row["종류"] === "훅" && row["이름"] === "커밋 전 검사") {
      // Without git the hook cannot run at all; that is not something to fix at every review.
      if (typeof hook === "string") return { ...base, flag: null, note: `해당 없음(${hook})` };
      if (hook && row["상태"] !== "켜짐") return { ...base, flag: "실제로는 켜져 있음(표를 켜짐으로)" };
      if (!hook && row["상태"] === "켜짐") return { ...base, flag: "표는 켜짐인데 git 설정이 없음" };
    }
    if (row["상태"] === "켜기 전") return { ...base, flag: "켜기 전" };
    if (row["상태"] === "꺼짐") return { ...base, flag: "꺼짐" };
    if (row["상태"] !== "켜짐") return { ...base, flag: `상태 확인 필요(${row["상태"] || "빈칸"})` };
    const limit = staleDays[row["주기"]];
    if (!limit) return { ...base, flag: null };
    if (!datePattern.test(row["마지막 실행"])) return { ...base, flag: "마지막 실행 기록 없음" };
    const age = daysBetween(row["마지막 실행"], today);
    return { ...base, flag: age > limit ? `멈춤 의심(${age}일 전)` : null };
  });
  return { rows: results.length, unreadable: rows.skipped, flagged: results.filter((entry) => entry.flag).length, hookEnabled: hook, results };
}

function delegation() {
  const rows = tableRows(readText(paths.delegation), "일의 종류");
  if (rows === null) return { error: `${paths.delegation}의 표를 찾지 못함` };
  return { rows: rows.length };
}

function instructionSize(config) {
  const baseline = config?.instructionBaseline;
  if (!baseline?.chars || !Array.isArray(baseline.files)) return { error: "config.json에 instructionBaseline 없음" };
  let chars = 0;
  for (const file of baseline.files) {
    const text = readText(file);
    if (text === null) return { error: `${file}을 읽지 못함` };
    chars += [...text].length;
  }
  return { chars, baseline: baseline.chars, ratio: Math.round((chars / baseline.chars) * 100) / 100 };
}

export function collectStats() {
  const configText = readText(paths.config);
  let config = null;
  try {
    config = configText === null ? null : JSON.parse(configText);
  } catch {}
  const today = localToday();
  const since = option("since") ?? lastReviewDate(config);
  return {
    today,
    since,
    notion: config?.notion?.enabled === true,
    dailyLog: dailyLog(since),
    automations: automations(today),
    delegation: delegation(),
    instructions: instructionSize(config),
  };
}

function print(stats) {
  const out = [];
  out.push(`기준일 ${stats.since ?? "없음"} 이후 (오늘 ${stats.today})`);
  const log = stats.dailyLog;
  if (log.error) out.push(`오늘 기록: 확인 못 함(${log.error})`);
  else {
    const counts = Object.entries(log.byKind).map(([kind, count]) => `${kind} ${count}`).join(" · ");
    out.push(`오늘 기록 ${log.rows}줄 읽음: ${counts}${log.otherKinds ? ` · 종류 밖 ${log.otherKinds}` : ""}`);
    if (log.unreadable) out.push(`- 읽지 못한 줄 ${log.unreadable}개(표 밖 글이나 날짜 형식이 YYYY-MM-DD가 아님). 위 숫자에 빠져 있음`);
    if (stats.notion) out.push("- 노션 연동이 켜져 있어 끝낸 일(했다)은 노션 표에 있음");
    for (const [label, list] of [["기다림", log.waits], ["지적", log.corrections], ["막힘", log.blocked]]) {
      for (const entry of list) out.push(`- ${label} ${entry.date} [${entry.folder}] ${entry.text}`);
    }
  }
  const auto = stats.automations;
  if (auto.error) out.push(`자동화 목록: 확인 못 함(${auto.error})`);
  else {
    out.push(`자동화 ${auto.rows}개 확인, 살펴볼 것 ${auto.flagged}개${auto.unreadable ? `, 읽지 못한 줄 ${auto.unreadable}개` : ""}`);
    for (const entry of auto.results.filter((item) => item.flag || item.note)) out.push(`- ${entry.name} (${entry.kind}, ${entry.cycle}): ${entry.flag ?? entry.note}`);
  }
  out.push(stats.delegation.error ? `위임 목록: 확인 못 함(${stats.delegation.error})` : `위임 ${stats.delegation.rows}줄`);
  const size = stats.instructions;
  out.push(size.error ? `지침 분량: 확인 못 함(${size.error})` : `지침 분량 ${size.chars}자 (생성 때 ${size.baseline}자의 ${size.ratio}배)`);
  process.stdout.write(`${out.join("\n")}\n`);
}

const realPath = (value) => {
  try {
    return fs.realpathSync(value);
  } catch {
    return path.resolve(value);
  }
};
const isMain = Boolean(process.argv[1]) && realPath(process.argv[1]) === realPath(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const stats = collectStats();
    if (args.includes("--json")) process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`);
    else print(stats);
  } catch (error) {
    process.stdout.write(args.includes("--json") ? `${JSON.stringify({ error: error.message })}\n` : `검사 실패: ${error.message}\n`);
  }
}
