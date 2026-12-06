import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { generateWorkspace } from "../src/generator.mjs";
import { automationCycles, selfReviewPaths } from "../src/self-review.mjs";
import { staleDays } from "../scripts/review-stats.mjs";

const daysAgo = (days) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

test("the stats script and the automation table agree on cycle words", () => {
  assert.deepEqual(staleDays, automationCycles);
});

test("review stats: counts the daily log since the review, flags stale automations and a hook that is really on", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-stats-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "solo-founder", target, name: "Stats Co", modules: [], autoReview: true });
    const file = (relative) => path.join(target, relative);
    const run = (...args) => {
      const result = spawnSync(process.execPath, [file(selfReviewPaths.statsScript), ...args], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    const stats = (...args) => JSON.parse(run("--json", ...args));

    // A fresh workspace: nothing logged, nothing delegated, both automations not switched on yet.
    const fresh = stats();
    assert.equal(fresh.dailyLog.rows, 0);
    assert.equal(fresh.delegation.rows, 0);
    assert.equal(fresh.instructions.ratio, 1);
    assert.deepEqual(fresh.automations.results.map((entry) => entry.name), ["커밋 전 검사", "예약 점검"]);
    assert.equal(fresh.automations.results[1].flag, "켜기 전");
    // Without git the hook cannot run; it is noted, not flagged at every review.
    assert.equal(fresh.automations.results[0].flag, null);
    assert.match(fresh.automations.results[0].note, /^해당 없음/);

    const since = daysAgo(10);
    fs.appendFileSync(file(selfReviewPaths.dailyLog), [
      `| ${daysAgo(20)} | 워크스페이스 | 기다렸다 | 지난 점검 전의 일 | |`,
      `| ${daysAgo(5)} | 워크스페이스 | 기다렸다 | 견적서 보내도 되는지 확인 | |`,
      `| ${daysAgo(3)} | app | 기다렸다 | 배포 승인 | |`,
      `| ${daysAgo(3)} | 워크스페이스 | 지적 | 가격을 옛 값으로 씀 | |`,
      `| ${daysAgo(2)} | 워크스페이스 | 메모 | 종류 밖 | |`,
      "",
      "AI가 표 밖에 남긴 메모",
      `| ${daysAgo(1)} | 워크스페이스 | 기다렸다 | 빈 줄 뒤에 더한 줄 | |`,
      "| 2026-12-6 | 워크스페이스 | 지적 | 날짜 형식이 다름 | |",
      "",
    ].join("\n"));
    fs.appendFileSync(file(selfReviewPaths.delegation), `| 고객 목록 정리 | 줄 추가·오타 수정까지 | 했다로 한 줄 | ${daysAgo(1)} |\n`);
    const automations = fs.readFileSync(file(selfReviewPaths.automations), "utf8")
      .replace(/(\| 예약 점검 \|.*\| )아직 없음( \|.*\| )켜기 전 \|/, `$1${daysAgo(20)}$2켜짐 |`);
    fs.writeFileSync(file(selfReviewPaths.automations), automations);

    const after = stats("--since", since);
    assert.equal(after.dailyLog.rows, 5, "the row before the review date is left out, the one after a blank line is kept");
    assert.equal(after.dailyLog.unreadable, 2, "the stray note and the bad date are counted, not dropped");
    assert.equal(after.dailyLog.byKind["기다렸다"], 3);
    assert.equal(after.dailyLog.byKind["지적"], 1);
    assert.equal(after.dailyLog.otherKinds, 1);
    assert.deepEqual(after.dailyLog.waits.map((entry) => entry.folder), ["워크스페이스", "app", "워크스페이스"]);
    assert.equal(after.delegation.rows, 1);
    assert.equal(after.automations.results[1].flag, "멈춤 의심(20일 전)");

    // A run that stamps today clears the flag.
    fs.writeFileSync(file(selfReviewPaths.automations), automations.replace(daysAgo(20), daysAgo(0)));
    assert.equal(stats().automations.results[1].flag, null);

    // The hook row is checked against git config, not taken from the table.
    const git = (...args) => spawnSync("git", ["-C", target, ...args], { encoding: "utf8" });
    // A workspace inside a bigger repository: a relative hooksPath points at the parent, so it is not judged.
    const parentGit = spawnSync("git", ["-C", temporaryRoot, "init", "-q"], { encoding: "utf8" });
    if (parentGit.status === 0) {
      spawnSync("git", ["-C", temporaryRoot, "config", "core.hooksPath", ".soloandco/hooks"]);
      assert.equal(stats().automations.hookEnabled, "상위 저장소 안");
      fs.rmSync(path.join(temporaryRoot, ".git"), { recursive: true, force: true });
    }
    if (git("init", "-q").status === 0) {
      assert.equal(stats().automations.hookEnabled, false);
      git("config", "core.hooksPath", ".soloandco/hooks");
      const hooked = stats().automations;
      assert.equal(hooked.hookEnabled, true);
      assert.equal(hooked.results[0].flag, "실제로는 켜져 있음(표를 켜짐으로)");
      // An absolute path to the same folder is the same hook.
      git("config", "core.hooksPath", path.join(target, ".soloandco", "hooks"));
      assert.equal(stats().automations.hookEnabled, true);
    }

    const text = run("--since", since);
    assert.match(text, /오늘 기록 5줄 읽음: .*기다렸다 3/);
    assert.match(text, /읽지 못한 줄 2개/);
    assert.match(text, /- 기다림 .* \[app\] 배포 승인/);
    assert.match(text, /지침 분량 \d+자 \(생성 때 \d+자의 1배\)/);

    // A missing table is reported, not counted as zero.
    fs.rmSync(file(selfReviewPaths.delegation));
    assert.match(stats().delegation.error, /표를 찾지 못함/);
    assert.match(run(), /위임 목록: 확인 못 함/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});
