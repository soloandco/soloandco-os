import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import zlib from "node:zlib";

import { canReadZstd, collect, endsWithQuestion, excerpt, isCorrection } from "../scripts/history.mjs";

const scriptPath = path.join(import.meta.dirname, "..", "scripts", "history.mjs");

const pad = (value) => String(value).padStart(2, "0");
const day = (offset) => {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
// Local noon on that day, as the ISO timestamp the tools write.
const at = (offset, minutes = 0) => {
  const date = new Date(`${day(offset)}T12:00:00`);
  date.setMinutes(date.getMinutes() + minutes);
  return date.toISOString();
};
const encode = (folder) => fs.realpathSync.native(folder).replace(/[^A-Za-z0-9]/g, "-");
const jsonl = (entries) => `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`;

test("text rules: corrections, questions, and masked excerpts", () => {
  assert(isCorrection("아니, 제목이 틀렸어"));
  assert(isCorrection("대본 다시 써줘"));
  assert(isCorrection("캐릭터가 빠졌네"));
  assert(!isCorrection("블로그 글 써줘"));
  assert(endsWithQuestion("이대로 올릴까요?"));
  assert(endsWithQuestion("커밋할까요"));
  assert(!endsWithQuestion("끝냈습니다."));
  const masked = excerpt("키 sk-abcdefghijklmnop1234 메일 test@example.com 그리고 아주 긴 문장".repeat(3));
  assert(!masked.includes("sk-abc") && !masked.includes("test@example.com"));
  assert(masked.includes("[토큰]") && masked.includes("[메일]"));
  assert([...masked].length <= 81);
  const cases = [
    ["비밀번호는 Hunter2!@ 야", "Hunter2"],
    ["주민 900101-1234567", "1234567"],
    ["전화 010-1234-5678", "5678"],
    ["계좌 110-123-456789", "456789"],
    ["카드 1234-5678-9012-3456", "9012"],
    ["DB_PASSWORD=mypass123", "mypass123"],
    ["postgres://admin:S3cret@localhost:5432/db", "S3cret"],
    ["https://x.io/?token=abc123def456", "abc123def456"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc", "eyJzdWIi"],
  ];
  for (const [input, secret] of cases) assert(!excerpt(input).includes(secret), `${input} -> ${excerpt(input)}`);
  for (const plain of ["2026-12-06 skill-review 정리", "C:/Users/me/project/soloandco/ops/marketing/threads"]) assert.equal(excerpt(plain), plain);
});

test("collect: reads the operator's own sessions only and counts corrections, waits, repeats, and gaps", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-history-"));
  try {
    const old = path.join(base, "old");
    const lookalike = path.join(base, "old-os");
    const workspace = path.join(base, "ws");
    for (const folder of [old, lookalike, workspace]) fs.mkdirSync(folder);
    const claudeRoot = path.join(base, ".claude", "projects");
    const codexRoot = path.join(base, ".codex", "sessions");
    const archiveRoot = path.join(base, ".codex", "archived_sessions");
    const write = (file, text) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    const claude = (folder, name, entries) => write(path.join(claudeRoot, encode(folder), `${name}.jsonl`), jsonl(entries.map((entry) => ({ cwd: folder, ...entry }))));
    const user = (offset, minutes, content, extra = {}) => ({ type: "user", timestamp: at(offset, minutes), message: { content }, ...extra });
    const ai = (offset, minutes, content) => ({ type: "assistant", timestamp: at(offset, minutes), message: { content } });

    claude(old, "aaaaaaaa-1", [
      user(5, 0, "블로그 글 써줘", { uuid: "u-blog" }),
      ai(5, 1, [{ type: "text", text: "초안입니다. 이대로 올릴까요?" }]),
      user(5, 20, "아니, 제목이 틀렸어. 다시 써줘 sk-abcdefghijklmnop1234 test@example.com"),
      ai(5, 21, [{ type: "tool_use", name: "AskUserQuestion", input: {} }]),
      user(5, 22, [{ type: "tool_result", content: "The user doesn't want to proceed with this tool use." }]),
      user(5, 23, "보조 에이전트가 쓴 말: 아니 다시", { isSidechain: true }),
      user(5, 24, "<command-name>/model</command-name>"),
      user(5, 30, "세션 작업 모두 끝났나요? 종료해도 되나요"),
    ]);
    claude(old, "bbbbbbbb-2", [
      user(3, 0, "세션 작업 모두 끝났나요? 종료해도 되나요?"),
      ai(3, 1, [{ type: "tool_use", id: "ask-1", name: "AskUserQuestion", input: {} }]),
      user(3, 2, [{ type: "tool_result", tool_use_id: "ask-1", content: "User picked: 권장안" }]),
      user(3, 40, "좋아요 진행"),
      ai(3, 41, [{ type: "text", text: "뭐가 문제일까요?" }]),
      user(3, 42, [{ type: "tool_result", tool_use_id: "bash-1", content: "git@github.com: Permission denied (publickey)." }]),
      ai(3, 43, [{ type: "text", text: "고쳤습니다." }]),
      // The operator moved to another project in the same session: not this folder's work.
      { ...user(3, 50, "다른 회사 일 다시 해줘"), cwd: lookalike },
    ]);
    // A resumed session copies an earlier message with the same uuid into a new file.
    claude(old, "eeeeeeee-5", [user(5, 0, "블로그 글 써줘", { uuid: "u-blog" }), user(5, 100, "이어서 갑니다")]);
    claude(old, "ffffffff-6", [user(5, 0, "블로그 글 써줘", { uuid: "u-blog" })]);
    // A scheduled task opened this one: no operator in it, even if the prompt looks like a correction.
    claude(old, "cccccccc-3", [user(3, 0, "<scheduled-task name=\"daily\">아니 다시 해</scheduled-task>"), user(3, 5, "아니 다시 해")]);
    // Same name prefix as the folder, different folder: Claude Code would name it old-os.
    claude(lookalike, "dddddddd-4", [user(3, 0, "다른 폴더 일은 세지 않음")]);

    const codexMeta = (file, offset, payload) => write(file, jsonl([
      { type: "session_meta", timestamp: at(offset), payload: { cwd: old, thread_source: "user", source: "vscode", ...payload } },
      { type: "response_item", timestamp: at(offset, 1), payload: { type: "message", role: "user", content: [{ type: "input_text", text: "세션 작업 모두 끝났나요? 종료해도 되나요" }] } },
      { type: "response_item", timestamp: at(offset, 2), payload: { type: "message", role: "user", content: [{ type: "input_text", text: "# AGENTS.md instructions for this folder" }] } },
      { type: "event_msg", timestamp: at(offset, 3), payload: { type: "task_complete", last_agent_message: "끝냈습니다. 커밋할까요?" } },
    ]));
    const dated = (offset) => day(offset).split("-");
    const [y, m, d] = dated(2);
    codexMeta(path.join(codexRoot, y, m, d, `rollout-${day(2)}T12-00-00-0000-codexuser1.jsonl`), 2, {});
    codexMeta(path.join(codexRoot, y, m, d, `rollout-${day(2)}T13-00-00-0000-guardian1.jsonl`), 2, { thread_source: "guardian_review", parent_thread_id: "x" });
    codexMeta(path.join(codexRoot, y, m, d, `rollout-${day(2)}T14-00-00-0000-execcall1.jsonl`), 2, { source: "exec", originator: "codex_exec" });
    // Outside the range: read the folder name only, never counted.
    codexMeta(path.join(codexRoot, "2000", "01", "01", "rollout-2000-01-01T00-00-00-0000-ancient01.jsonl"), 9000, {});

    // A broken archive is reported, never skipped silently (on old Node every archive lands here).
    write(path.join(archiveRoot, `rollout-${day(4)}T13-00-00-0000-broken01.jsonl.zst`), "not zstd");
    if (canReadZstd) {
      const archived = jsonl([
        { type: "session_meta", timestamp: at(4), payload: { cwd: old, thread_source: "user", source: "vscode" } },
        { type: "response_item", timestamp: at(4, 1), payload: { type: "message", role: "user", content: [{ type: "input_text", text: "썸네일에 캐릭터가 빠졌네" }] } },
      ]);
      write(path.join(archiveRoot, `rollout-${day(4)}T12-00-00-0000-archive01.jsonl.zst`), zlib.zstdCompressSync(Buffer.from(archived)));
    }

    const logFile = path.join(workspace, "오늘기록.md");
    write(logFile, `| 날짜 | 폴더 | 종류 | 내용 | 근거 |\n|---|---|---|---|---|\n| ${day(4)} | 워크스페이스 | 했다 | 기록 시작 | |\n| ${day(2)} | 워크스페이스 | 했다 | 이틀 전 | |\n`);

    const result = collect({ folders: [old], since: day(10), until: day(0), logFile, logRoots: [claudeRoot, codexRoot, archiveRoot] });
    const archivedCount = canReadZstd ? 1 : 0;
    assert.equal(result.sessions.total, 4 + archivedCount, "three Claude sessions and one Codex session (plus the archive); the pure copy adds none");
    assert.equal(result.sessions.automated, 3, "scheduled task, approval reviewer, codex exec");
    assert.equal(result.sessions.operatorMessages, 7 + archivedCount, "no sidechain, no command echo, no injected AGENTS.md, no look-alike folder, no copy, no message after cd elsewhere");
    assert.equal(result.unreadable.length, 1);
    assert.match(result.unreadable[0], /broken01/);

    assert.equal(result.corrections.count, 1 + archivedCount);
    assert.match(result.corrections.excerpts[0].text, /^아니, 제목이 틀렸어/);
    assert(!JSON.stringify(result).includes("sk-abcdefghijklmnop1234"));
    assert(!JSON.stringify(result).includes("test@example.com"));
    assert(!JSON.stringify(result).includes("다른 폴더 일"));
    assert(!JSON.stringify(result).includes("다른 회사 일"));

    assert.equal(result.waits.refusals, 1, "git's Permission denied is tool output, not the operator refusing");
    const picked = result.waits.excerpts.find((wait) => wait.day === day(3) && wait.text === "(선택지로 질문)");
    assert.equal(picked.minutes, 1, "a picked option ends the wait");
    assert(!result.waits.excerpts.some((wait) => wait.text.includes("뭐가 문제일까요")), "the AI kept working past this question");
    const question = result.waits.excerpts.find((wait) => wait.text.startsWith("초안입니다"));
    assert.equal(question.minutes, 19);
    assert(result.waits.excerpts.some((wait) => wait.tool === "Codex" && wait.text.includes("커밋할까요")));
    // The AskUserQuestion right before the refusal is one wait, not two.
    assert.equal(result.waits.excerpts.filter((wait) => wait.day === day(5)).length, 2);

    assert.equal(result.repeats.length, 1);
    assert.equal(result.repeats[0].count, 3);
    assert.equal(result.repeats[0].sessions, 3);

    // The log starts four days ago, so the session five days ago is not a gap; three days ago is.
    assert.equal(result.days.logStart, day(4));
    assert.deepEqual(result.days.unlogged, [day(3)]);
    assert.equal(result.days.commits, null, "not a git folder");
    assert.deepEqual(result.byMonth.map((entry) => entry.operatorMessages).reduce((a, b) => a + b, 0), result.sessions.operatorMessages);

    // A workspace made today with an empty log is not compared, and the CLI says so.
    write(path.join(workspace, "영역", "운영", "오늘기록.md"), "| 날짜 | 폴더 | 종류 | 내용 | 근거 |\n|---|---|---|---|---|\n");
    const cli = spawnSync(process.execPath, [scriptPath, "--root", workspace, "--folder", old, "--since", day(10), "--logs", [claudeRoot, codexRoot, archiveRoot].join(",")], { encoding: "utf8" });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, new RegExp(`대화 ${4 + archivedCount}회 읽음`));
    assert.match(cli.stdout, /작업 기록: 비어 있어 대조하지 않음/);
    assert.match(cli.stdout, /예약 작업·보조 에이전트 대화 3회는 운영자 말이 없어 뺌/);
    assert.match(cli.stdout, /읽은 폴더: /);
    const badDate = spawnSync(process.execPath, [scriptPath, "--root", workspace, "--since", "2026-1-5", "--logs", claudeRoot], { encoding: "utf8" });
    assert.equal(badDate.status, 0);
    assert.match(badDate.stdout, /검사 실패: --since 형식/);
    const wide = spawnSync(process.execPath, [scriptPath, "--root", workspace, "--folder", os.homedir(), "--logs", claudeRoot], { encoding: "utf8" });
    assert.match(wide.stdout, /폴더가 너무 넓음/);
    const none = JSON.parse(spawnSync(process.execPath, [scriptPath, "--root", workspace, "--folder", old, "--since", day(10), "--excerpts", "0", "--json", "--logs", claudeRoot], { encoding: "utf8" }).stdout);
    assert.equal(none.corrections.excerpts.length, 0);

    // Without --folder the workspace itself is read, and it has no sessions.
    const own = JSON.parse(spawnSync(process.execPath, [scriptPath, "--root", workspace, "--json", "--logs", claudeRoot], { encoding: "utf8" }).stdout);
    assert.equal(own.sessions.total, 0);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
