#!/usr/bin/env node
// Past-record signals for a first review, from what already exists before the daily log does.
//
// A new workspace has an empty daily log, so the first review would have nothing to read. Most people
// already have months of AI sessions, commits, and notes. This script reads them, read-only and on this
// computer only, and prints candidates for the review items that need the log:
//
//   - correction candidates: operator messages that ask to redo or fix a result (반복 지적)
//   - waits: AI turns that ended on a question or a refused permission (사람 대기)
//   - repeated instructions: near-identical requests across sessions (손 반복)
//   - days with sessions or commits but no log line (기록 연속성)
//
// The keyword match is only a candidate list; the agent reads the excerpts and decides. Nothing is
// written anywhere, conversation text is never saved, excerpts are cut to 80 characters with keys,
// passwords, e-mail addresses, and Korean personal numbers (resident, phone, card, account) masked.
// Names of people and companies cannot be masked by pattern; the rubric tells the agent to replace them.
// Always exits 0 and says what it could not read.
//
// Usage: node .soloandco/history.mjs [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--log <path>]
//        [--folder <where you worked,...>] [--root <workspace>] [--logs <dir,dir>] [--excerpts 15] [--json]
//
// --folder defaults to the workspace. A workspace created today has no past sessions of its own, so
// point it at the folders where you worked with AI before (comma-separated).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const pad = (value) => String(value).padStart(2, "0");
const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const daysAgo = (days) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDay(date);
};

// ---------- text rules ----------

// Operator messages that send a result back. Broad on purpose: the agent filters the excerpts.
export const correctionPatterns = [
  /^(아니|아냐|아뇨|아닌데|그게 아니|그거 말고|no[,. ]|nope)/i,
  /다시 ?(해|만들|써|작성|확인|봐|정리)/,
  /틀렸|틀린|잘못|엉뚱|이상해|이상한데|안 ?맞/,
  /왜 .{0,30}(했|안 ?했|없|빠졌|넣었|바꿨)/,
  /빠졌|빠뜨|누락|놓쳤/,
  /(하지 ?말|쓰지 ?말|넣지 ?말|말라고|하지 말라)/,
  /^(wrong|that's not|not what i)/i,
];

const questionEnding = /(\?|？|까요|할까|나요|습니까|인가요|주세요\?|할지)\s*$/;

export function isCorrection(text) {
  return correctionPatterns.some((pattern) => pattern.test(text));
}

export function endsWithQuestion(text) {
  return questionEnding.test(text.trim());
}

// Order matters: keyword-anchored secrets first, then numbers, then generic long strings.
// Every pattern is ASCII or keyword-anchored, so ordinary Korean text and YYYY-MM-DD dates pass through.
const maskPatterns = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[개인키]"],
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:@/]+:[^\s@/]+@/gi, "$1[계정]@"],
  [/([?&#](?:access_token|token|api_?key|key|secret|sig|signature|password|pw|code|auth)=)[^&\s]+/gi, "$1[가림]"],
  [/\b([A-Z0-9_]*(?:PASSWORD|PASSWD|PWD|SECRET|TOKEN|API_?KEY)[A-Z0-9_]*\s*[=:]\s*)\S+/g, "$1[가림]"],
  [/(비밀번호|비번|패스워드|암호|password|passwd)(\s*(?:는|은|가|이|:|=)\s*)\S+/gi, "$1$2[가림]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[메일]"],
  [/\b(?:sk|rk)[-_][A-Za-z0-9_-]{16,}|\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{16,}|\bxox[abpsr]-[A-Za-z0-9-]{8,}|\bAKIA[0-9A-Z]{16}/g, "[토큰]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, "[토큰]"],
  [/\b\d{6}\s?-\s?[1-8]\d{6}\b/g, "[주민번호]"],
  [/(?:\+82[- ]?|\b0)1[016789][- .]?\d{3,4}[- .]?\d{4}\b/g, "[전화]"],
  [/\b0\d{1,2}-\d{3,4}-\d{4}\b/g, "[전화]"],
  [/\b\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}\b/g, "[카드]"],
  [/\b\d{3,6}-\d{2,6}-\d{3,8}(?:-\d{1,3})?\b/g, "[계좌]"],
  [/\b\d{10,16}\b/g, "[번호]"],
  // Long opaque strings (keys, hashes). A path like C:/Users/me/project has slashes but no digits: kept.
  [/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, (match) => (match.includes("/") && !/\d/.test(match) ? match : "[긴 문자열]")],
];

export function excerpt(text, limit = 80) {
  let clean = text.replace(/\s+/g, " ").trim();
  for (const [pattern, replacement] of maskPatterns) clean = clean.replace(pattern, replacement);
  const chars = [...clean];
  return chars.length > limit ? `${chars.slice(0, limit).join("")}…` : clean;
}

// Messages the tools add on the operator's behalf: reminders, command echoes, injected rules.
function isOperatorText(text) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^(<|\[Request interrupted|Caveat:|# AGENTS\.md|# Context from my IDE|Base directory for this skill|Stop hook feedback)/.test(trimmed)) return false;
  if (/^(This session is being continued from a previous conversation|Another Claude session sent a message)/.test(trimmed)) return false;
  return true;
}

// A session a scheduled task opened has no operator in it; its first prompt is the task itself.
const isScheduledPrompt = (text) => /^\s*<scheduled-task/.test(text);

// Character bigrams of a message with spaces and punctuation removed, for near-duplicate grouping.
const squeeze = (text) => text.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
function bigrams(text) {
  const set = new Map();
  for (let index = 0; index < text.length - 1; index += 1) {
    const pair = text.slice(index, index + 2);
    set.set(pair, (set.get(pair) ?? 0) + 1);
  }
  return set;
}
function dice(a, b) {
  let overlap = 0;
  let total = 0;
  for (const [pair, count] of a) {
    overlap += Math.min(count, b.get(pair) ?? 0);
    total += count;
  }
  for (const count of b.values()) total += count;
  return total ? (2 * overlap) / total : 0;
}

// ---------- paths ----------

const realPath = (value) => {
  try {
    return fs.realpathSync.native(value);
  } catch {
    return path.resolve(value);
  }
};
// Every session entry carries its cwd, so the same few paths are asked again and again: resolve each once.
const comparableCache = new Map();
const comparable = (value) => {
  if (!comparableCache.has(value)) comparableCache.set(value, process.platform === "win32" ? realPath(value).toLowerCase() : realPath(value));
  return comparableCache.get(value);
};
const insideAny = (folder, roots) => roots.some((root) => isInside(folder, root));
function isInside(folder, root) {
  if (!folder) return false;
  const relative = path.relative(comparable(root), comparable(folder));
  return relative === "" || (relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative));
}

// Claude Code names a project folder after its path with every non-alphanumeric character replaced.
const encodeProject = (folder) => folder.replace(/[^A-Za-z0-9]/g, "-");

function listFiles(dir, accept) {
  const found = [];
  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (accept(full)) found.push(full);
    }
  };
  walk(dir);
  return found;
}

// Codex moves old sessions to archived_sessions/ compressed with zstd. Node gained zstd in 22.15;
// on older versions those files are reported as unreadable instead of silently skipped.
export const canReadZstd = typeof zlib.zstdDecompressSync === "function";
function readSessionText(file) {
  if (file.endsWith(".zst")) {
    if (!canReadZstd) throw new Error("zstd 압축을 풀 수 없음(Node 22.15 이상 필요)");
    // The archives are Codex's own files in the home folder; the cap only stops a runaway allocation.
    return zlib.zstdDecompressSync(fs.readFileSync(file), { maxOutputLength: 256 * 1024 * 1024 }).toString("utf8");
  }
  return fs.readFileSync(file, "utf8");
}

function readFirstLine(file) {
  const handle = fs.openSync(file, "r");
  try {
    const chunks = [];
    const buffer = Buffer.alloc(65536);
    let position = 0;
    while (position < 4 * 1024 * 1024) {
      const read = fs.readSync(handle, buffer, 0, buffer.length, position);
      if (read === 0) break;
      const newline = buffer.subarray(0, read).indexOf(10);
      if (newline >= 0) {
        chunks.push(Buffer.from(buffer.subarray(0, newline)));
        break;
      }
      chunks.push(Buffer.from(buffer.subarray(0, read)));
      position += read;
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    fs.closeSync(handle);
  }
}

// ---------- session readers ----------
// Each reader returns { tool, id, messages: [{ at, role: "operator" | "ai", text, question, refused }] }.

// Claude Code's own text when the operator refuses a permission. Ordinary tool output such as
// "Permission denied (publickey)" from git is not the operator saying no.
const refusalText = /doesn't want to proceed|tool use was rejected/i;

// seen: entry uuids already counted. A resumed or forked session copies earlier entries into a new
// file; without this, one instruction would count twice and look like a repeat.
function readClaudeSession(file, roots, seen = new Set()) {
  const messages = [];
  let anyInside = false;
  let cwdInside = false;
  let scheduled = false;
  let firstPrompt = true;
  const asks = new Set();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.startsWith("{")) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.isSidechain || (entry.type !== "user" && entry.type !== "assistant")) continue;
    // The working folder can change mid-session (cd into another project); each entry is judged by its own.
    if (entry.cwd) cwdInside = insideAny(entry.cwd, roots);
    if (!cwdInside) continue;
    anyInside = true;
    if (entry.uuid) {
      if (seen.has(entry.uuid)) continue;
      seen.add(entry.uuid);
    }
    const at = entry.timestamp;
    const content = entry.message?.content;
    if (entry.type === "user") {
      if (entry.isMeta) continue;
      if (typeof content === "string") {
        if (firstPrompt) {
          firstPrompt = false;
          if (isScheduledPrompt(content)) scheduled = true;
        }
        if (isOperatorText(content)) messages.push({ at, role: "operator", text: content });
        continue;
      }
      if (!Array.isArray(content)) continue;
      const results = content.filter((part) => part.type === "tool_result");
      const refused = results.some((part) => refusalText.test(JSON.stringify(part.content ?? "")));
      if (refused) messages.push({ at, role: "ai", text: "", refused: true });
      // A picked option in AskUserQuestion is the operator's answer: it ends the wait, but is not typed text.
      else if (results.some((part) => asks.has(part.tool_use_id))) messages.push({ at, role: "answer", text: "" });
      const text = content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
      if (isOperatorText(text)) messages.push({ at, role: "operator", text });
      continue;
    }
    if (!Array.isArray(content)) continue;
    const askParts = content.filter((part) => part.type === "tool_use" && part.name === "AskUserQuestion");
    for (const part of askParts) asks.add(part.id);
    const text = content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
    if (askParts.length || text) messages.push({ at, role: "ai", text: text || "(선택지로 질문)", question: askParts.length > 0 || endsWithQuestion(text) });
  }
  if (!anyInside) return null;
  return { tool: "Claude Code", id: path.basename(file, ".jsonl").slice(0, 8), automated: scheduled, startedAt: messages[0]?.at, messages };
}

function readCodexSession(file, roots) {
  // Decompress once; a file that cannot be read or parsed throws and is reported as unreadable.
  const text = file.endsWith(".zst") ? readSessionText(file) : null;
  const meta = JSON.parse(text ? text.split("\n", 1)[0] : readFirstLine(file));
  if (meta.type !== "session_meta" || !insideAny(meta.payload?.cwd, roots)) return null;
  // Approval reviewers and sub-agents carry the parent's history as their input; counting them would
  // repeat the operator's words and add messages the operator never typed.
  const source = meta.payload.thread_source;
  const id = path.basename(file).replace(/\.jsonl(\.zst)?$/, "").slice(-8);
  // `codex exec` runs come from scripts and skills (image generation, reviews), not from a person typing.
  const scripted = meta.payload.source === "exec" || meta.payload.originator === "codex_exec";
  if (scripted || meta.payload.parent_thread_id || (source && source !== "user")) return { tool: "Codex", id, automated: true, startedAt: meta.payload.timestamp ?? meta.timestamp, messages: [] };
  const messages = [];
  for (const line of (text ?? readSessionText(file)).split("\n")) {
    if (!line.startsWith("{")) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const payload = entry.payload ?? {};
    if (entry.type === "response_item" && payload.type === "message" && payload.role === "user") {
      const text = (payload.content ?? []).filter((part) => part.type === "input_text").map((part) => part.text).join("\n");
      if (isOperatorText(text)) messages.push({ at: entry.timestamp, role: "operator", text });
    } else if (entry.type === "event_msg" && payload.type === "task_complete" && payload.last_agent_message) {
      messages.push({ at: entry.timestamp, role: "ai", text: payload.last_agent_message, question: endsWithQuestion(payload.last_agent_message) });
    }
  }
  return { tool: "Codex", id, automated: false, messages };
}

// ---------- other records ----------

// Returns { days, failed }: days is null when no folder could be read; failed lists the folders git could not read.
function commitDays(roots, since, until) {
  const days = new Map();
  const failed = [];
  for (const root of roots) {
    const one = commitDaysOf(root, since, until);
    if (!one) {
      failed.push(root);
      continue;
    }
    for (const [day, count] of one) days.set(day, (days.get(day) ?? 0) + count);
  }
  return { days: failed.length === roots.length ? null : days, failed };
}

// Local branches only (remote branches carry other people's work) and the author date (a rebase moves
// the committer date of many old commits onto one day).
function commitDaysOf(root, since, until) {
  try {
    const out = execFileSync("git", ["-C", root, "log", "--branches", `--since=${since} 00:00:00`, `--until=${until} 23:59:59`, "--format=%as", "--", "."], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    const days = new Map();
    for (const day of out.split(/\r?\n/).filter(Boolean)) days.set(day, (days.get(day) ?? 0) + 1);
    return days;
  } catch {
    return null;
  }
}

// Dates that start a table row (| 2026-12-01 |) or a line (2026-12-01 했다 ...).
function logDays(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const days = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\|?\s*(\d{4}-\d{2}-\d{2})\b/);
    if (match) days.set(match[1], (days.get(match[1]) ?? 0) + 1);
  }
  return days;
}

// ---------- collect ----------

// folders: where the past work happened (the workspace itself, or the folders used before it existed).
export function collect({ folders, since, until, logFile, logRoots, excerptLimit = 15 }) {
  const inRange = (at) => {
    if (!at) return false;
    const day = localDay(new Date(at));
    return day >= since && day <= until;
  };
  const sessions = [];
  const unreadable = [];
  const seen = new Set();
  const sinceTime = new Date(`${since}T00:00:00`).getTime();
  let automated = 0;
  for (const logRoot of logRoots) {
    if (!fs.existsSync(logRoot)) continue;
    const isCodex = /[\\/]\.codex[\\/]/.test(`${logRoot}${path.sep}`) || ["sessions", "archived_sessions"].includes(path.basename(logRoot));
    let files;
    if (isCodex) {
      // Codex files sit in sessions/YYYY/MM/DD/ by start date, so months well before the range are skipped
      // unread. One month of margin keeps a session started late last month and still running.
      const start = new Date(`${since}T00:00:00`);
      start.setMonth(start.getMonth() - 1);
      const startMonth = localDay(start).slice(0, 7);
      files = listFiles(logRoot, (file) => /\.jsonl(\.zst)?$/.test(file)).filter((file) => {
        const match = path.basename(file).match(/(\d{4})-(\d{2})-\d{2}T/) ?? file.replace(/\\/g, "/").match(/(\d{4})\/(\d{2})\/\d{2}\/[^/]+$/);
        return !match || `${match[1]}-${match[2]}` >= startMonth;
      });
    } else {
      // Claude Code: only project folders whose name starts like this workspace; the cwd inside decides.
      const prefixes = folders.map((folder) => encodeProject(realPath(folder)).toLowerCase());
      const projectDirs = (() => {
        try {
          return fs.readdirSync(logRoot).filter((name) => prefixes.some((prefix) => name.toLowerCase().startsWith(prefix)));
        } catch {
          return [];
        }
      })();
      // A file last written before the range has nothing in it; skipping it keeps long histories fast.
      files = projectDirs
        .flatMap((name) => listFiles(path.join(logRoot, name), (file) => file.endsWith(".jsonl")))
        .filter((file) => {
          try {
            return fs.statSync(file).mtimeMs >= sinceTime;
          } catch {
            return true;
          }
        })
        .sort();
    }
    for (const file of files) {
      try {
        const session = isCodex ? readCodexSession(file, folders) : readClaudeSession(file, folders, seen);
        if (!session) continue;
        if (session.automated) {
          if (inRange(session.startedAt)) automated += 1;
          continue;
        }
        session.messages = session.messages.filter((message) => inRange(message.at));
        if (session.messages.length) sessions.push(session);
      } catch (error) {
        unreadable.push(`${path.basename(file)}: ${error.message}`);
      }
    }
  }

  const sessionDays = new Map();
  const corrections = [];
  const waits = [];
  const operatorMessages = [];
  let refusals = 0;
  for (const session of sessions) {
    session.messages.sort((a, b) => a.at.localeCompare(b.at));
    for (const [index, message] of session.messages.entries()) {
      const day = localDay(new Date(message.at));
      sessionDays.set(day, (sessionDays.get(day) ?? 0) + 1);
      if (message.role === "operator") {
        operatorMessages.push({ ...message, day, session: session.id, tool: session.tool });
        if (isCorrection(message.text)) corrections.push({ day, tool: session.tool, session: session.id, text: excerpt(message.text) });
        continue;
      }
      if (message.role !== "ai") continue;
      if (message.refused) refusals += 1;
      if (!message.question && !message.refused) continue;
      // A wait ends at the operator's next message or picked option. Only the last AI message before it
      // counts: a question the AI kept working past was not a stop.
      const next = session.messages.slice(index + 1).find((item) => item.role === "operator" || item.role === "answer");
      const between = session.messages.slice(index + 1, next ? session.messages.indexOf(next) : undefined);
      if (between.some((item) => item.role === "ai")) continue;
      const minutes = next ? Math.round((Date.parse(next.at) - Date.parse(message.at)) / 60000) : null;
      waits.push({ day, tool: session.tool, session: session.id, kind: message.refused ? "권한 거절" : "질문", minutes, text: excerpt(message.refused ? "(권한 요청을 거절당함)" : message.text) });
    }
  }

  // Near-identical operator requests (10~200 characters) in at least two sessions.
  // Two texts can only reach 0.8 when the longer has at most 1.5x the bigrams of the shorter, so each
  // message is compared only with later ones of similar length (bucketed by bigram count). The anchor
  // order stays chronological, so the groups are the same as comparing every pair.
  const candidates = operatorMessages
    .map((message) => ({ ...message, squeezed: squeeze(message.text) }))
    .filter((message) => message.squeezed.length >= 10 && message.squeezed.length <= 200)
    .map((message) => ({ ...message, grams: bigrams(message.squeezed), size: message.squeezed.length - 1 }));
  const bySize = new Map();
  for (const [index, candidate] of candidates.entries()) {
    if (!bySize.has(candidate.size)) bySize.set(candidate.size, []);
    bySize.get(candidate.size).push(index);
  }
  const used = new Set();
  const repeats = [];
  for (const [index, first] of candidates.entries()) {
    if (used.has(index)) continue;
    const group = [index];
    const similar = [];
    for (let size = Math.ceil(first.size / 1.5); size <= Math.floor(first.size * 1.5); size += 1) similar.push(...(bySize.get(size) ?? []));
    for (const other of similar.filter((item) => item > index).sort((a, b) => a - b)) {
      if (!used.has(other) && dice(first.grams, candidates[other].grams) >= 0.8) group.push(other);
    }
    const sessionsInGroup = new Set(group.map((member) => candidates[member].session));
    if (group.length >= 3 && sessionsInGroup.size >= 2) {
      for (const member of group) used.add(member);
      repeats.push({ count: group.length, sessions: sessionsInGroup.size, days: [...new Set(group.map((member) => candidates[member].day))].sort(), text: excerpt(first.text) });
    }
  }
  repeats.sort((a, b) => b.count - a.count);

  const { days: commits, failed: gitFailed } = commitDays(folders, since, until);
  const logged = logFile ? logDays(logFile) : null;
  const activeDays = [...new Set([...sessionDays.keys(), ...(commits?.keys() ?? [])])].filter((day) => day >= since && day <= until).sort();
  // Days before the log's first row are not gaps: the log did not exist yet. An empty log (a workspace
  // made today) is not compared at all.
  const logStart = logged?.size ? [...logged.keys()].sort()[0] : null;
  const comparedDays = logStart ? activeDays.filter((day) => day >= logStart) : [];
  const unloggedDays = logStart ? comparedDays.filter((day) => !logged.has(day)) : null;

  // Per month, so a drop can be told apart from a move to another tool or a quiet month.
  const months = new Map();
  const month = (key) => {
    if (!months.has(key)) months.set(key, { month: key, sessions: new Set(), operatorMessages: 0, corrections: 0, waits: 0 });
    return months.get(key);
  };
  for (const message of operatorMessages) {
    const entry = month(message.day.slice(0, 7));
    entry.sessions.add(`${message.tool}:${message.session}`);
    entry.operatorMessages += 1;
  }
  for (const item of corrections) month(item.day.slice(0, 7)).corrections += 1;
  for (const item of waits) month(item.day.slice(0, 7)).waits += 1;
  const byMonth = [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((entry) => ({ ...entry, sessions: entry.sessions.size }));

  const last = (list) => (excerptLimit > 0 ? list.slice(-excerptLimit) : []);
  const waitMinutes = waits.map((wait) => wait.minutes).filter((value) => value !== null).sort((a, b) => a - b);
  return {
    folders,
    since,
    until,
    sessions: { automated, total: sessions.length, claude: sessions.filter((s) => s.tool === "Claude Code").length, codex: sessions.filter((s) => s.tool === "Codex").length, operatorMessages: operatorMessages.length, days: sessionDays.size },
    corrections: { count: corrections.length, excerpts: last(corrections) },
    waits: {
      count: waits.length,
      questions: waits.filter((wait) => wait.kind === "질문").length,
      refusals,
      medianMinutes: waitMinutes.length ? waitMinutes[Math.floor(waitMinutes.length / 2)] : null,
      over30Minutes: waitMinutes.filter((value) => value > 30).length,
      excerpts: last(waits),
    },
    byMonth,
    repeats: repeats.slice(0, excerptLimit),
    days: {
      active: activeDays.length,
      commitDays: commits ? commits.size : null,
      gitFailed,
      commits: commits ? [...commits.values()].reduce((sum, value) => sum + value, 0) : null,
      logDays: logged ? [...logged.keys()].filter((day) => day >= since && day <= until).length : null,
      logStart,
      compared: comparedDays.length,
      unlogged: unloggedDays,
    },
    unreadable,
  };
}

function print(result, logFile) {
  const out = [];
  const s = result.sessions;
  out.push(`과거 기록 ${result.since} ~ ${result.until}`);
  out.push(`읽은 폴더: ${result.folders.join(", ")}`);
  out.push(`대화 ${s.total}회 읽음 (Claude Code ${s.claude} · Codex ${s.codex}), 운영자 메시지 ${s.operatorMessages}개, 대화가 있던 날 ${s.days}일. 예약 작업·보조 에이전트 대화 ${s.automated}회는 운영자 말이 없어 뺌`);
  const d = result.days;
  out.push(d.commits === null ? "커밋: 확인 못 함(git 저장소가 아니거나 git을 실행할 수 없음)" : `커밋 ${d.commits}개, 커밋한 날 ${d.commitDays}일`);
  if (d.commits !== null && d.gitFailed.length) out.push(`- 커밋을 읽지 못한 폴더: ${d.gitFailed.join(", ")}`);
  if (d.logDays === null) out.push(`작업 기록: 확인 못 함(${logFile ?? "--log 없음"})`);
  else if (d.unlogged === null) out.push("작업 기록: 비어 있어 대조하지 않음");
  else out.push(`작업 기록이 있는 날 ${d.logDays}일. 기록을 시작한 ${d.logStart} 뒤 일한 ${d.compared}일 중 기록 없는 날 ${d.unlogged.length}일`);
  if (d.unlogged?.length) out.push(`- 기록 없는 날: ${d.unlogged.join(", ")}`);
  for (const entry of result.byMonth) out.push(`- ${entry.month}: 대화 ${entry.sessions}회 · 운영자 메시지 ${entry.operatorMessages} · 지적 후보 ${entry.corrections} · 기다림 ${entry.waits}`);
  out.push(`지적 후보 ${result.corrections.count}개 (키워드로 고른 후보. 원문을 보고 판정)`);
  for (const item of result.corrections.excerpts) out.push(`- ${item.day} [${item.tool} ${item.session}] ${item.text}`);
  const w = result.waits;
  out.push(`기다림 ${w.count}번 (질문으로 멈춤 ${w.questions} · 권한 거절 ${w.refusals}), 답까지 중간값 ${w.medianMinutes ?? "-"}분, 30분 넘음 ${w.over30Minutes}번`);
  for (const item of w.excerpts) out.push(`- ${item.day} [${item.tool} ${item.session}] ${item.kind}${item.minutes === null ? "" : ` ${item.minutes}분`}: ${item.text}`);
  out.push(`반복 지시 ${result.repeats.length}묶음 (비슷한 지시 3번 이상, 대화 2회 이상)`);
  for (const item of result.repeats) out.push(`- ${item.count}번 · 대화 ${item.sessions}회 · ${item.days[0]}~${item.days[item.days.length - 1]}: ${item.text}`);
  if (result.unreadable.length) {
    out.push(`읽지 못한 대화 파일 ${result.unreadable.length}개`);
    for (const reason of [...new Set(result.unreadable.map((item) => item.slice(item.indexOf(": ") + 2)))].slice(0, 3)) out.push(`- ${reason}`);
  }
  process.stdout.write(`${out.join("\n")}\n`);
}

const isMain = Boolean(process.argv[1]) && realPath(process.argv[1]) === realPath(fileURLToPath(import.meta.url));
if (isMain) {
  const root = path.resolve(option("root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const defaultLog = path.join(root, "영역", "운영", "오늘기록.md");
  const logFile = option("log") ? path.resolve(root, option("log")) : fs.existsSync(defaultLog) ? defaultLog : null;
  const logRoots = (option("logs") ?? [path.join(os.homedir(), ".claude", "projects"), path.join(os.homedir(), ".codex", "sessions"), path.join(os.homedir(), ".codex", "archived_sessions")].join(",")).split(",").filter(Boolean);
  try {
    const folders = (option("folder") ?? root).split(",").filter(Boolean).map((folder) => path.resolve(root, folder));
    const since = option("since") ?? daysAgo(30);
    const until = option("until") ?? localDay(new Date());
    for (const [name, value] of [["since", since], ["until", until]]) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`--${name} 형식은 YYYY-MM-DD (받은 값: ${value})`);
    }
    // The home folder or a drive root would pull in every project on this computer, other work included.
    const tooWide = folders.filter((folder) => {
      const resolved = comparable(folder);
      return resolved === comparable(os.homedir()) || resolved === comparable(path.parse(resolved).root);
    });
    if (tooWide.length && !args.includes("--force")) throw new Error(`폴더가 너무 넓음(${tooWide.join(", ")}). 일한 폴더를 직접 적거나 정말 전부 읽으려면 --force`);
    const excerptValue = Number.parseInt(option("excerpts") ?? "15", 10);
    const result = collect({
      folders,
      since,
      until,
      logFile,
      logRoots,
      excerptLimit: Number.isNaN(excerptValue) ? 15 : Math.min(50, Math.max(0, excerptValue)),
    });
    if (args.includes("--json")) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else print(result, logFile);
  } catch (error) {
    process.stdout.write(args.includes("--json") ? `${JSON.stringify({ error: error.message })}\n` : `검사 실패: ${error.message}\n`);
  }
}
