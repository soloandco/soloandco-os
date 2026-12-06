#!/usr/bin/env node
// Linked folders for a Solo & Co OS workspace.
//
// Code repositories and video projects stay in their own folders: they have their own history,
// remotes, visibility, and large files. The workspace keeps the business facts and the record of how
// work went. This script ties the two together:
//
//   link <path> [--name <name>] [--kind 개발|영상|콘텐츠|기타] [--output <where finished files live>]
//       Adds the folder to 영역/운영/연결폴더.md and leaves a short local note inside it, so a session
//       opened there knows which workspace it belongs to and where to log. The note is never
//       committed: it is listed in that repository's .git/info/exclude.
//   link --all
//       Leaves the note in every folder already listed in the table (rows written at install).
//   activity [--since YYYY-MM-DD] [--json]
//       Read-only. For each linked folder, counts commits since the last review and the daily-log
//       rows that name it, and flags folders where work happened but nothing was logged.
//
// activity always exits 0 and says what it could not check, so "nothing flagged" can be told apart
// from "nothing was read".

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

const tablePath = "영역/운영/연결폴더.md";
const dailyLogPath = "영역/운영/오늘기록.md";
const reviewLogPath = "영역/운영/점검기록.md";
const kinds = ["개발", "영상", "콘텐츠", "기타"];
const columns = ["이름", "종류", "위치", "원격", "공개", "완성본 위치", "안내"];
// Claude Code loads CLAUDE.local.md from the folder it opens. Kept out of git by .git/info/exclude.
const noteFile = "CLAUDE.local.md";
const markerStart = "<!-- soloandco-os:linked-folder start -->";
const markerEnd = "<!-- soloandco-os:linked-folder end -->";

const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const isDirectory = (absolute) => fs.statSync(absolute, { throwIfNoEntry: false })?.isDirectory() ?? false;

function git(folder, gitArgs) {
  try {
    return execFileSync("git", ["-C", folder, ...gitArgs], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

// ---------- table ----------

function parseRows(text) {
  const lines = text.split(/\r?\n/);
  const header = lines.findIndex((line) => line.startsWith("| 이름 |"));
  if (header < 0) throw new Error(`${tablePath}에서 표 머리줄을 찾지 못했습니다`);
  const rows = [];
  for (let index = header + 2; index < lines.length && lines[index].startsWith("|"); index += 1) {
    const cells = lines[index].split("|").slice(1, -1).map((cell) => cell.trim());
    rows.push({ line: index, values: Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ""])) });
  }
  return { lines, header, rows };
}

const rowLine = (values) => `| ${columns.map((column) => values[column] ?? "").join(" | ")} |`;

function writeRows(table, rows) {
  const { lines, header } = table;
  const end = header + 2 + table.rows.length;
  const next = [...lines.slice(0, header + 2), ...rows.map(rowLine), ...lines.slice(end)];
  fs.writeFileSync(path.join(root, tablePath), next.join("\n"), "utf8");
}

// A remote URL can carry a token in its user part or query (https://user:token@host/x?access_token=).
// Keep scheme, host and path only. scp-style git@host:path has no secret and stays as is; anything
// that cannot be parsed is left out rather than copied.
export function safeRemoteUrl(url) {
  if (!url) return "";
  if (/^[\w.-]+@[\w.-]+:[^/]/.test(url) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.username = "";
    parsed.password = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

const safeRemote = (folder) => safeRemoteUrl(git(folder, ["remote", "get-url", "origin"]));

// True when `inner` is `outer` or sits inside it. Works across drives on Windows, where
// path.relative returns an absolute path instead of one starting with "..".
export function isSameOrInside(inner, outer, pathImpl = path) {
  const relative = pathImpl.relative(outer, inner);
  return relative === "" || (!relative.startsWith("..") && !pathImpl.isAbsolute(relative));
}

// Windows paths are case-insensitive and may reach the same folder through a junction.
function canonical(folder) {
  let resolved = path.resolve(folder);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {}
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

// ---------- link ----------

function workspaceName() {
  try {
    return JSON.parse(read(".soloandco/config.json")).name ?? path.basename(root);
  } catch {
    return path.basename(root);
  }
}

function noteBlock(name) {
  const workspace = root.split(path.sep).join("/");
  return `${markerStart}
## 이 폴더는 「${workspaceName()}」 워크스페이스에 연결돼 있습니다

- 워크스페이스: \`${workspace}\`
- 이 폴더의 연결 이름: \`${name}\`
- 일을 끝냈을 때, 막혔을 때, 운영자가 결과를 고치라고 했을 때, 새 방법을 써 봤을 때 \`${workspace}/${dailyLogPath}\`에 한 줄을 더합니다. 「폴더」 칸에는 \`${name}\`을 적습니다.
- 가격·고객·결정 같은 회사 사실은 \`${workspace}/기업자료/\`가 정본입니다. 이 폴더에 베껴 적지 않습니다.
- 이 파일은 커밋하지 않습니다. 워크스페이스 경로가 공개 저장소에 올라가지 않게 하기 위해서입니다.
${markerEnd}
`;
}

// Returns the value for the table's 안내 column. Writes nothing when the note could end up in a
// commit or would overwrite text the user wrote.
function writeNote(folder, name) {
  const notePath = path.join(folder, noteFile);
  const hasGit = fs.existsSync(path.join(folder, ".git"));
  const excludeRelative = git(folder, ["rev-parse", "--git-path", "info/exclude"]);
  if (hasGit && excludeRelative === null) return "git 실행 실패로 안 함";
  // info/exclude does nothing for a file the repository already tracks.
  if (excludeRelative !== null && git(folder, ["ls-files", "--error-unmatch", noteFile]) !== null) {
    return "CLAUDE.local.md가 커밋돼 있어 안 함";
  }

  const existing = fs.existsSync(notePath) ? fs.readFileSync(notePath, "utf8") : "";
  const block = noteBlock(name);
  const start = existing.indexOf(markerStart);
  const end = start >= 0 ? existing.indexOf(markerEnd, start) : -1;
  if (start >= 0 && end < 0) return "안내 표시가 깨져 있어 안 함";
  const next = start >= 0
    ? existing.slice(0, start) + block + existing.slice(end + markerEnd.length).replace(/^\r?\n/, "")
    : `${existing}${existing && !existing.endsWith("\n") ? "\n" : ""}${existing ? "\n" : ""}${block}`;
  fs.writeFileSync(notePath, next, "utf8");

  // Not a git folder (video projects often are not): there is no commit to keep it out of.
  if (excludeRelative === null) return "설치됨";
  // Keep the note out of commits without touching the tracked .gitignore.
  const excludePath = path.resolve(folder, excludeRelative);
  const current = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, "utf8") : "";
  if (!current.split(/\r?\n/).includes(noteFile)) {
    fs.mkdirSync(path.dirname(excludePath), { recursive: true });
    fs.writeFileSync(excludePath, `${current}${current && !current.endsWith("\n") ? "\n" : ""}${noteFile}\n`, "utf8");
  }
  return "설치됨";
}

// A parent folder is the dangerous case: Claude Code also loads CLAUDE.local.md from parent
// folders, so a note there would apply to the workspace and every sibling project.
function checkFolder(folder) {
  if (!isDirectory(folder)) throw new Error(`폴더가 없습니다: ${folder}`);
  const inner = canonical(folder);
  const workspace = canonical(root);
  if (isSameOrInside(inner, workspace) || isSameOrInside(workspace, inner)) {
    throw new Error(`워크스페이스 자신이나 그 안·위의 폴더는 연결하지 않습니다: ${folder}`);
  }
  if (folder.includes("|")) throw new Error(`경로에 | 문자가 있으면 표에 적을 수 없습니다: ${folder}`);
}

const isAbsoluteLocation = (value) => Boolean(value) && (path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value));

function link() {
  const table = parseRows(read(tablePath));
  const rows = table.rows.map((row) => ({ ...row.values }));
  if (args.includes("--all")) {
    if (!rows.length) throw new Error(`${tablePath}에 연결된 폴더가 없습니다`);
    for (const row of rows) {
      // Rows can be typed by hand; a relative or empty 위치 would resolve to the workspace itself.
      if (!isAbsoluteLocation(row["위치"])) {
        row["안내"] = "경로 확인 필요";
        continue;
      }
      const folder = path.resolve(row["위치"]);
      try {
        checkFolder(folder);
      } catch {
        row["안내"] = isDirectory(folder) ? "경로 확인 필요" : "폴더 없음";
        continue;
      }
      row["안내"] = writeNote(folder, row["이름"]);
    }
    writeRows(table, rows);
    for (const row of rows) process.stdout.write(`${row["이름"]}: ${row["안내"]}\n`);
    return;
  }

  const target = args[1];
  if (!target || target.startsWith("--")) throw new Error("연결할 폴더 경로를 주세요: node .soloandco/folders.mjs link <경로>");
  const folder = path.resolve(target);
  checkFolder(folder);
  const kind = option("kind") ?? "기타";
  if (!kinds.includes(kind)) throw new Error(`--kind 는 ${kinds.join("·")} 중 하나입니다`);
  const location = folder.split(path.sep).join("/");
  let row = rows.find((entry) => isAbsoluteLocation(entry["위치"]) && canonical(entry["위치"]) === canonical(folder));
  if (!row) {
    row = {
      이름: option("name") ?? path.basename(folder),
      종류: kind,
      위치: location,
      원격: safeRemote(folder),
      공개: "모름",
      "완성본 위치": option("output") ?? "",
    };
    if (rows.some((entry) => entry["이름"] === row["이름"])) throw new Error(`같은 이름이 이미 있습니다: ${row["이름"]}. --name 으로 다른 이름을 주세요`);
    rows.push(row);
  }
  row["안내"] = writeNote(folder, row["이름"]);
  writeRows(table, rows);
  process.stdout.write(`연결함: ${row["이름"]} (${row["종류"]}) ${location}\n안내 파일: ${path.join(folder, noteFile)} (${row["안내"]})\n`);
}

// ---------- activity ----------

function localToday() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The review writes today's metric rows before it runs this check, so today's rows are the review in
// progress, not the previous one. Taking them would make every folder look idle.
function lastReviewDate() {
  const today = localToday();
  try {
    const dates = read(reviewLogPath).match(/^\| (\d{4}-\d{2}-\d{2}) \|/gm) ?? [];
    const latest = dates.map((match) => match.slice(2, 12)).filter((date) => date < today).sort().pop();
    if (latest) return latest;
  } catch {}
  try {
    return JSON.parse(read(".soloandco/config.json")).generatedAt ?? null;
  } catch {
    return null;
  }
}

function logCounts(since) {
  const counts = new Map();
  let text = "";
  try {
    text = read(dailyLogPath);
  } catch {
    return counts;
  }
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cells[0] ?? "")) continue;
    if (since && cells[0] < since) continue;
    counts.set(cells[1], (counts.get(cells[1]) ?? 0) + 1);
  }
  return counts;
}

function notionEnabled() {
  try {
    return JSON.parse(read(".soloandco/config.json")).notion?.enabled === true;
  } catch {
    return false;
  }
}

function activity() {
  const since = option("since") ?? lastReviewDate();
  const rows = parseRows(read(tablePath)).rows.map((row) => row.values);
  const counts = logCounts(since);
  // With Notion on, finished work is logged only in Notion, which has no folder column.
  const unloggedStatus = notionEnabled() ? "확인 필요(끝낸 일은 노션에 있음)" : "기록 누락 의심";
  // git's --since=<date> means that date at the current time of day; the daily log counts whole days.
  const sinceArgs = since ? [`--since=${since} 00:00:00`] : [];
  const results = rows.map((row) => {
    const base = { name: row["이름"], kind: row["종류"], commits: null, lastCommit: null, logged: counts.get(row["이름"]) ?? 0 };
    if (!isAbsoluteLocation(row["위치"])) return { ...base, status: "확인 못 함(경로 확인 필요)" };
    const folder = path.resolve(row["위치"]);
    if (!isDirectory(folder)) return { ...base, status: "확인 못 함(폴더 없음)" };
    // Every branch, and only this folder when it sits inside a bigger repository. Counting avoids
    // reading the whole history into memory.
    const count = git(folder, ["rev-list", "--count", "--all", ...sinceArgs, "--", "."]);
    if (count === null) return { ...base, status: fs.existsSync(path.join(folder, ".git")) ? "확인 못 함(git 실행 실패)" : "확인 못 함(git 아님)" };
    const commits = Number(count) || 0;
    const lastCommit = git(folder, ["log", "-1", "--all", "--format=%cs", "--", "."]) || null;
    const status = commits === 0 ? "활동 없음" : base.logged === 0 ? unloggedStatus : "기록 있음";
    return { ...base, status, commits, lastCommit };
  });
  return { since, folders: results.length, missing: results.filter((entry) => entry.status === "기록 누락 의심").length, results };
}

function printActivity(result) {
  process.stdout.write(`연결 폴더 ${result.folders}개, 기준일 ${result.since ?? "없음"} 이후, 기록 누락 의심 ${result.missing}개\n`);
  for (const entry of result.results) {
    const commits = entry.commits === null ? "-" : `커밋 ${entry.commits}개`;
    process.stdout.write(`- ${entry.name} (${entry.kind}): ${entry.status} · ${commits} · 오늘 기록 ${entry.logged}줄\n`);
  }
}

// ---------- main ----------

// Run only as a command, so tests can import the path and URL helpers.
// Compare real paths: on macOS the temp folder /var is a link to /private/var, and Node reports the
// resolved path in import.meta.url but the typed one in argv.
const realPath = (value) => {
  try {
    return fs.realpathSync(value);
  } catch {
    return path.resolve(value);
  }
};
const isMain = Boolean(process.argv[1]) && realPath(process.argv[1]) === realPath(fileURLToPath(import.meta.url));
const command = isMain ? args[0] : null;
if (!isMain) {
  // imported
} else if (command === "link") {
  try {
    link();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
} else if (command === "activity") {
  try {
    const result = activity();
    if (args.includes("--json")) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else printActivity(result);
  } catch (error) {
    // Read-only and warn-only: report the failure instead of looking clean.
    process.stdout.write(args.includes("--json") ? `${JSON.stringify({ error: error.message })}\n` : `검사 실패: ${error.message}\n`);
  }
} else {
  process.stderr.write("사용법: node .soloandco/folders.mjs link <경로> [--name 이름] [--kind 개발|영상|콘텐츠|기타] [--output 완성본 위치]\n       node .soloandco/folders.mjs link --all\n       node .soloandco/folders.mjs activity [--since YYYY-MM-DD] [--json]\n");
  process.exitCode = 1;
}
