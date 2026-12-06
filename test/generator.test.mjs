import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { buildPlan, generateWorkspace, loadProfile, localDate, reviewCycle } from "../src/generator.mjs";
import { kinds as statsKinds } from "../scripts/review-stats.mjs";

test("management preset contains member management structure", () => {
  const plan = buildPlan({ preset: "management-agency", target: "generated-test" });
  const paths = new Set(plan.directories.map((entry) => entry.path));
  assert(paths.has("영역/멤버"));
  assert(paths.has("영역/서비스"));
  assert(paths.has("영역/영업"));
  assert(paths.has("영역/재무"));
  assert(!paths.has("영역/마케팅"));
});

test("community and lecture modules add their folders", () => {
  const plan = buildPlan({
    preset: "solo-founder",
    modules: ["community", "lecture"],
    target: "generated-test",
  });
  const paths = plan.directories.map((entry) => entry.path);
  assert(paths.includes("영역/커뮤니티"));
  assert(paths.includes("영역/강의"));
});

test("optional modules are added without duplicate folders", () => {
  const plan = buildPlan({
    preset: "solo-founder",
    modules: ["automation", "ventures", "content"],
    target: "generated-test",
  });
  const paths = plan.directories.map((entry) => entry.path);
  assert(paths.includes("영역/운영/자동화"));
  assert.equal(paths.filter((entry) => entry === "영역/콘텐츠").length, 1);
});

test("interview profile validates and drives generation", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-profile-test-"));
  const profilePath = path.join(temporaryRoot, "profile.json");
  try {
    fs.writeFileSync(
      profilePath,
      JSON.stringify({
        schemaVersion: "0.1.0",
        workspaceName: "Sample Studio",
        preset: "solo-founder",
        modules: ["automation"],
      }),
    );
    const profile = loadProfile(profilePath);
    assert.equal(profile.preset, "solo-founder");
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("brand module adds the brand folder", () => {
  const plan = buildPlan({ preset: "freelancer", modules: ["brand"], target: "generated-test" });
  const paths = plan.directories.map((entry) => entry.path);
  assert(paths.includes("기업자료/브랜드"));
});

test("profiles from the previous schema version still load", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-migration-test-"));
  const profilePath = path.join(temporaryRoot, "profile.json");
  try {
    fs.writeFileSync(
      profilePath,
      JSON.stringify({
        schemaVersion: "0.2.0",
        workspaceName: "Sample Studio",
        preset: "solo-founder",
        modules: ["brand"],
        brand: {
          colors: [{ name: "주요", hex: "#1A2B3C", usage: "강조", textHex: "#1A2B3C" }],
          fonts: { heading: "Test Sans", body: "Test Sans" },
        },
      }),
    );
    assert.equal(loadProfile(profilePath).schemaVersion, "0.2.0");
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("malformed brand colors are rejected", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-brand-invalid-test-"));
  const profilePath = path.join(temporaryRoot, "profile.json");
  try {
    fs.writeFileSync(
      profilePath,
      JSON.stringify({
        schemaVersion: "0.2.0",
        workspaceName: "Sample Studio",
        preset: "solo-founder",
        modules: ["brand"],
        brand: { colors: [{ name: "주요", hex: "blue" }] },
      }),
    );
    assert.throws(() => loadProfile(profilePath), /brand\.colors\[0\]\.hex/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("brand module writes guidelines and an agent skill carrying the profile values", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-brand-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({
      preset: "solo-founder",
      target,
      name: "Sample Studio",
      modules: ["brand"],
      profile: {
        schemaVersion: "0.2.0",
        workspaceName: "Sample Studio",
        preset: "solo-founder",
        modules: ["brand"],
        brand: {
          colors: [
            { name: "주요", hex: "#1A2B3C", usage: "강조와 링크" },
            { name: "보조", hex: "#4D8F5A", usage: "면과 막대", textHex: "#2C6438" },
          ],
          fonts: { heading: "Test Sans", body: "Test Sans", mono: "Test Mono" },
          tone: "담백하고 과장하지 않는다",
          avoid: ["경쟁사 색 재사용"],
        },
      },
    });

    const guidelines = fs.readFileSync(path.join(target, "기업자료", "브랜드", "브랜드_규격.md"), "utf8");
    assert(guidelines.includes("#1A2B3C"));
    assert(guidelines.includes("Test Sans"));
    // the skill file is the single source of truth for brand values
    assert(guidelines.includes(".agents/skills/sample-studio-brand/SKILL.md"));

    // CLAUDE.md must exist as a pointer to AGENTS.md (Claude Code auto-loads CLAUDE.md only)
    const claudePointer = fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8");
    assert(claudePointer.includes("AGENTS.md"));

    // Codex reads .agents/skills/ (canonical); Claude Code reads a pointer in .claude/skills/
    const skillPath = path.join(target, ".agents", "skills", "sample-studio-brand", "SKILL.md");
    const skill = fs.readFileSync(skillPath, "utf8");
    const pointer = fs.readFileSync(path.join(target, ".claude", "skills", "sample-studio-brand", "SKILL.md"), "utf8");
    assert(pointer.includes("name: sample-studio-brand"));
    assert(pointer.includes(".agents/skills/sample-studio-brand/SKILL.md"));
    assert(!pointer.includes("#1A2B3C"));
    assert(skill.includes("name: sample-studio-brand"));
    assert(skill.includes("#1A2B3C"));
    assert(skill.includes("#2C6438"));
    assert(skill.includes("경쟁사 색 재사용"));
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("brand files stay blank and self-disabling when the profile has no brand values", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-brand-empty-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "freelancer", target, name: "Blank Co", modules: ["brand"] });
    const skill = fs.readFileSync(path.join(target, ".agents", "skills", "blank-co-brand", "SKILL.md"), "utf8");
    assert(skill.includes("아직 채워지지 않았다"));
    assert(!skill.includes("#1A2B3C"));
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("interview profile is checked against the schema rules", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-profile-rules-"));
  const profilePath = path.join(temporaryRoot, "profile.json");
  const base = { schemaVersion: "0.2.0", workspaceName: "Rule Co", preset: "freelancer", modules: [] };
  const check = (extra) => {
    fs.writeFileSync(profilePath, JSON.stringify({ ...base, ...extra }));
    return () => loadProfile(profilePath);
  };
  try {
    assert.doesNotThrow(check({ notion: true, source: { provider: "openai", model: "unknown" } }));
    assert.throws(check({ notion: "true" }), /notion must be true or false/);
    assert.throws(check({ modules: undefined }), /modules is required/);
    assert.throws(check({ modules: ["brand", "brand"] }), /must not repeat/);
    assert.throws(check({ reviewCadence: { weekly: "yes" } }), /reviewCadence\.weekly/);
    assert.throws(check({ reviewCadence: { biweekly: "yes" } }), /reviewCadence\.biweekly/);
    assert.throws(check({ coreEntities: "고객" }), /coreEntities must be an array/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("review cycle: biweekly by default, shortest selected wins, old all-off profiles stay off", () => {
  assert.equal(reviewCycle(undefined), "격주");
  assert.equal(reviewCycle({ reviewCadence: {} }), "격주");
  assert.equal(reviewCycle({ reviewCadence: { weekly: true, monthly: true } }), "주간");
  assert.equal(reviewCycle({ reviewCadence: { biweekly: true, monthly: true } }), "격주");
  assert.equal(reviewCycle({ reviewCadence: { monthly: true } }), "월간");
  assert.equal(reviewCycle({ reviewCadence: { quarterly: true } }), "분기");
  assert.equal(reviewCycle({ reviewCadence: { weekly: false, monthly: false, quarterly: false } }), "없음");
  assert.equal(reviewCycle({ reviewCadence: { weekly: false, biweekly: false, monthly: false, quarterly: false } }), "없음");
  assert.equal(reviewCycle({ reviewCadence: { biweekly: false } }), "월간");
});

test("self-review loop: daily log, rubric outside AGENTS.md, three review tables", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-review-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "solo-founder", target, name: "Review Co", modules: [] });
    const read = (...parts) => fs.readFileSync(path.join(target, ...parts), "utf8");

    const log = read("영역", "운영", "점검기록.md");
    assert(log.includes("| 점검일 | 지표 | 직전 기준일 | 지금 기준일 | 변화 | 이유 |"));
    assert(log.includes("| 점검일 | 항목 | 신호 | 근거 |"));
    assert(log.includes("| 점검일 | 개선안 | 형태 | 뺄 후보 | 상태 | 효과 |"));

    const daily = read("영역", "운영", "오늘기록.md");
    assert(daily.includes("| 날짜 | 폴더 | 종류 | 내용 | 근거 |"));
    for (const kind of statsKinds) assert(daily.includes(`- \`${kind}\``), kind);
    assert(fs.existsSync(path.join(target, "영역", "운영", "점검리포트", ".gitkeep")));

    const rubric = read("영역", "운영", "자가평가_기준.md");
    for (const item of ["기록 연속성", "반복 지적", "사람 대기", "규칙의 형태", "검사의 정직성", "정본 읽기", "자동화 상태", "손 반복", "군살", "지침 무게"]) {
      assert(rubric.includes(`| ${item} |`), item);
    }
    assert.match(rubric, /새 자료 없음/);
    assert.match(rubric, /뺄 후보/);

    // The rubric is read only during a review; AGENTS.md keeps a pointer, not the rules themselves.
    const agents = read("AGENTS.md");
    assert.match(agents, /점검 주기: 격주/);
    assert(agents.includes("영역/운영/자가평가_기준.md"));
    assert(agents.includes("영역/운영/오늘기록.md"));
    assert.match(agents, /`영역\/운영\/위임목록.md`에 있는 일은 적힌 범위 안에서 묻지 않고/);
    assert.match(agents, /예약 작업·스크립트·훅을 만들거나 끄면 `영역\/운영\/자동화목록.md`를 고칩니다/);
    assert.match(agents, /운영자 답을 기다리며 멈췄을 때/);
    assert.doesNotMatch(agents, /새 자료 없음/);
    assert.doesNotMatch(agents, /기록 연속성/);

    const readme = read("README.md");
    assert(readme.includes("영역/운영/점검기록.md"));
    assert(readme.includes("영역/운영/오늘기록.md"));
    assert(readme.includes("git config core.hooksPath .soloandco/hooks"));
    assert(readme.includes("git add --chmod=+x .soloandco/hooks/pre-commit"));
    assert.match(read(".soloandco", "hooks", "pre-commit"), /node \.soloandco\/instruction-weight\.mjs\nexit 0/);
    if (process.platform !== "win32") {
      assert.notEqual(fs.statSync(path.join(target, ".soloandco", "hooks", "pre-commit")).mode & 0o111, 0, "hook is executable");
    }
    assert.match(agents, /일을 끝냈을 때/);

    // With Notion on, finished tasks go only to the Notion board, not to the daily log as well.
    const notionTarget = path.join(temporaryRoot, "notion-workspace");
    generateWorkspace({ preset: "solo-founder", target: notionTarget, name: "Notion Co", modules: [], notion: true });
    const notionAgents = fs.readFileSync(path.join(notionTarget, "AGENTS.md"), "utf8");
    assert.doesNotMatch(notionAgents, /일을 끝냈을 때/);
    assert.match(notionAgents, /끝낸 일은 노션 업무 기록 표에만 적습니다/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("instruction weight: a fresh workspace is clean, growth and duplicates warn without failing", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-weight-test-"));
  const target = path.join(temporaryRoot, "workspace");
  const script = path.join(target, ".soloandco", "instruction-weight.mjs");
  const run = () => {
    const result = spawnSync(process.execPath, [script, "--json"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  try {
    generateWorkspace({ preset: "freelancer", target, name: "Weight Co", modules: ["brand"] });
    const config = JSON.parse(fs.readFileSync(path.join(target, ".soloandco", "config.json"), "utf8"));
    const fresh = run();
    assert.equal(fresh.size, config.instructionBaseline.chars);
    assert.equal(fresh.limit, config.instructionBaseline.chars * 2);
    assert.equal(fresh.overLimit, false);
    assert(fresh.filesChecked >= 4, "AGENTS, CLAUDE, rubric and the brand skill are read");
    assert(fresh.sentencesChecked > 0);
    assert.deepEqual(fresh.duplicates, []);

    // An operator pastes a rule that the rubric already has, then keeps adding rules.
    const agentsPath = path.join(target, "AGENTS.md");
    const repeated = "같은 지표·같은 단위의 실적끼리만 비교합니다.";
    const padding = "- 새 규칙 한 줄을 더했습니다. ".repeat(Math.ceil((config.instructionBaseline.chars * 1.2) / 16));
    fs.appendFileSync(agentsPath, `\n- ${repeated}\n${padding}\n`, "utf8");
    const grown = run();
    assert.equal(grown.overLimit, true);
    const pair = grown.duplicates.find((entry) => [entry.a.file, entry.b.file].includes("AGENTS.md")
      && [entry.a.file, entry.b.file].includes("영역/운영/자가평가_기준.md"));
    assert(pair, "the pasted rule is reported against the rubric");

    // A BOM before the frontmatter must not turn frontmatter lines into counted sentences.
    const rubricPath = path.join(target, "영역", "운영", "자가평가_기준.md");
    const before = run().sentencesChecked;
    fs.writeFileSync(rubricPath, String.fromCharCode(0xfeff) + fs.readFileSync(rubricPath, "utf8"), "utf8");
    assert.equal(run().sentencesChecked, before);

    // A broken workspace still exits 0, but says the check failed instead of looking clean.
    fs.rmSync(agentsPath);
    fs.mkdirSync(path.join(target, ".agents", "skills", "broken", "SKILL.md"), { recursive: true });
    fs.mkdirSync(agentsPath);
    const broken = run();
    assert.equal(broken.error, undefined, "folders named like rule files are skipped, not read");
    assert(broken.filesChecked >= 3);
    fs.writeFileSync(path.join(target, ".soloandco", "config.json"), "{not json", "utf8");
    assert.equal(run().limit, null);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("generator creates starter files and refuses overwrite", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-os-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "management-agency", target, name: "Test Agency", modules: [] });
    assert(fs.existsSync(path.join(target, ".soloandco", "config.json")));
    assert(fs.existsSync(path.join(target, ".soloandco", "onboarding-check.mjs")));
    assert(fs.existsSync(path.join(target, "onboarding.md")));
    assert(fs.existsSync(path.join(target, "영역", "멤버", "_양식", "멤버_프로필.md")));
    assert(fs.existsSync(path.join(target, "기업자료", "결정기록.md")));
    assert(fs.existsSync(path.join(target, "기업자료", "핵심지표.md")));
    assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /필수 온보딩 관문/);
    assert.doesNotMatch(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /Claude와 Codex에 동일하게 적용/);
    assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /\.agents\/skills/);
    assert.match(fs.readFileSync(path.join(target, "README.md"), "utf8"), /codex -C/);
    assert.match(fs.readFileSync(path.join(target, "CLAUDE.md"), "utf8"), /AGENTS\.md/);
    assert.match(fs.readFileSync(path.join(target, "README.md"), "utf8"), /`영역\/영업\/` \| [^|]+ \| 온보딩 후 \|/);
    assert(!fs.existsSync(path.join(target, "영역", "영업", "index.md")));
    assert.throws(
      () => generateWorkspace({ preset: "management-agency", target, name: "Again", modules: [] }),
      /Target must be empty or absent/,
    );
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("generated workspace blocks downstream work until required onboarding is complete", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-onboarding-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "solo-founder", target, name: "Test Founder", modules: ["content"] });
    const checker = path.join(target, ".soloandco", "onboarding-check.mjs");

    const blocked = spawnSync(process.execPath, [checker], { cwd: target, encoding: "utf8" });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /BLOCKED: required onboarding is incomplete/);
    assert.match(blocked.stderr, /missing: primary_customer/);

    const onboardingPath = path.join(target, "onboarding.md");
    let onboarding = fs.readFileSync(onboardingPath, "utf8");
    const fill = (values) => {
      for (const [field, value] of Object.entries(values)) {
        onboarding = onboarding.replace(new RegExp(`^${field}:.*$`, "m"), `${field}: ${JSON.stringify(value)}`);
      }
      fs.writeFileSync(onboardingPath, onboarding, "utf8");
    };

    // Only four fields are required; the rest may stay empty and fill in over time.
    fill({
      status: "active",
      primary_customer: "반복 업무가 막힌 1인 사업자",
      offer: "업무 자동화 구축 서비스",
      excluded_customer: "직접 구축 방법만 배우려는 사람",
    });
    const stillBlocked = spawnSync(process.execPath, [checker], { cwd: target, encoding: "utf8" });
    assert.equal(stillBlocked.status, 1);
    assert.match(stillBlocked.stderr, /missing: strengths/);
    assert.doesNotMatch(stillBlocked.stderr, /missing: (purchase_trigger|evidence)/);

    fill({ strengths: "반복 업무를 자동화해 실제로 시간을 줄여 준 일" });

    const completed = spawnSync(process.execPath, [checker], { cwd: target, encoding: "utf8" });
    assert.equal(completed.status, 0);
    assert.match(completed.stdout, /OK: onboarding complete/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

const cliPath = path.join(import.meta.dirname, "..", "bin", "create-soloandco-os.mjs");

test("--start notion prints the Notion template guide and creates nothing", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-notion-"));
  fs.rmSync(target, { recursive: true, force: true });
  const result = spawnSync(process.execPath, [cliPath, "--start", "notion"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /docs\/notion\/template\.md/);
  assert.match(result.stdout, /--start folder/);
  // The template requires four onboarding fields, so the guide must not ask for all eleven.
  assert.match(result.stdout, /필수 4칸/);
  assert.doesNotMatch(result.stdout, /11칸/);
  assert.equal(fs.existsSync(target), false);
});

test("--start rejects unknown values", () => {
  const result = spawnSync(process.execPath, [cliPath, "--start", "bogus"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown --start value/);
});

test("a preset run is never interrupted by the Notion question", () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-folder-"));
  fs.rmSync(target, { recursive: true, force: true });
  const result = spawnSync(
    process.execPath,
    [cliPath, "--preset", "solo-founder", "--target", target, "--name", "Test"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.stdout, /노션 템플릿을 먼저 만들까요/);
  assert(fs.existsSync(path.join(target, "onboarding.md")));
  fs.rmSync(target, { recursive: true, force: true });
});

test("the shipped Notion template carries every table and page", () => {
  const template = fs.readFileSync(
    path.join(import.meta.dirname, "..", "docs", "notion", "template.md"),
    "utf8",
  );
  assert.equal((template.match(/^## 표 /gm) ?? []).length, 4);
  assert.equal((template.match(/^## 페이지 /gm) ?? []).length, 4);
  assert.match(template, /온보딩/);
  assert.match(template, /오늘 기록/);
});

test("folders follow PARA: projects, areas, company facts, archive", () => {
  for (const preset of ["solo-founder", "freelancer", "management-agency"]) {
    const plan = buildPlan({ preset, modules: ["ventures"], target: "generated-test" });
    const tops = [...new Set(plan.directories.map((entry) => entry.path.split("/")[0]))];
    assert.deepEqual(tops, ["프로젝트", "영역", "기업자료", "보관"], preset);
    assert(plan.directories.some((entry) => entry.path === "기업자료/제공자료"));
  }
});

test("localDate uses the local calendar day, not UTC", () => {
  // 00:30 local time is still the previous day in UTC for any zone east of Greenwich.
  assert.equal(localDate(new Date(2026, 10, 7, 0, 30)), "2026-11-07");
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

for (const preset of ["solo-founder", "freelancer", "management-agency"]) {
  const [pricing, contacts, pipeline, counterpartyDir] = ["기업자료/가격.md", "기업자료/연락처.md", "영역/고객/고객목록.md", "영역/고객"];
  test(`${preset} workspace ships record tables and a doc-mcp config that point at them`, async () => {
    const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-tables-test-"));
    const target = path.join(temporaryRoot, "workspace");
    try {
      generateWorkspace({ preset, target, name: "Table Co", modules: [] });
      const configPath = path.join(target, ".soloandco", "doc-mcp.config.json");
      const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
      assert.equal(config.pricing.path, pricing);
      assert.equal(config.contacts.path, contacts);
      assert.equal(config.counterparties.path, pipeline);
      assert.equal(config.counterparties.dir, counterpartyDir);
      assert.equal(config.issuer.display_name, "Table Co");

      // the doc-mcp loader and table reader accept the generated files as they are
      const { loadConfig } = await import("../packages/doc-mcp/src/config.mjs");
      const { readPricing, readIssuer, readCounterparty } = await import("../packages/doc-mcp/src/workspace.mjs");
      const loaded = loadConfig(configPath);
      assert.deepEqual(readPricing(loaded), []);
      assert.throws(() => readIssuer(loaded), /「담당」 값이 없다/);
      assert.throws(() => readCounterparty(loaded, "없는 고객"), /상대를 찾지 못했다/);

      // no per-folder index stubs; empty folders keep a .gitkeep instead
      assert(!fs.existsSync(path.join(target, "기업자료", "index.md")));
      assert(fs.existsSync(path.join(target, "기업자료", "제공자료", ".gitkeep")));

      // the quote tool keeps working after the workspace folder is moved
      assert.equal(config.workspace_root, "..");
      const moved = path.join(temporaryRoot, "moved");
      fs.renameSync(target, moved);
      const reloaded = loadConfig(path.join(moved, ".soloandco", "doc-mcp.config.json"));
      assert.equal(reloaded.workspace_root, moved);
      fs.renameSync(moved, target);
    } finally {
      fs.rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
}

test("ir module reserves IR/ for the IR tool, gates it, and adds its placement rule", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-ir-test-"));
  const target = path.join(temporaryRoot, "workspace");
  try {
    generateWorkspace({ preset: "solo-founder", target, name: "IR Co", modules: ["ir"] });
    assert(fs.existsSync(path.join(target, "IR", ".gitkeep")));
    assert.deepEqual(fs.readdirSync(path.join(target, "IR")), [".gitkeep"]);
    assert(fs.readdirSync(target).includes("IR"));
    const metrics = fs.readFileSync(path.join(target, "기업자료", "핵심지표.md"), "utf8");
    assert.match(metrics, /\| 지표 \| 값 \| 단위 \| 기준일 \| 출처 \| 비고 \|/);
    assert.doesNotMatch(metrics, /\| 0 \|/);
    const readme = fs.readFileSync(path.join(target, "README.md"), "utf8");
    assert.match(readme, /`IR\/` \| [^|]+ \| 온보딩 후 \|/);
    const agents = fs.readFileSync(path.join(target, "AGENTS.md"), "utf8");
    assert.match(agents, /IR\/<라운드>\//);
    assert.match(agents, /`최종\/`/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
  const without = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-noir-test-"));
  try {
    const plain = path.join(without, "workspace");
    generateWorkspace({ preset: "freelancer", target: plain, name: "No IR", modules: [] });
    assert(!fs.existsSync(path.join(plain, "IR")));
    assert.doesNotMatch(fs.readFileSync(path.join(plain, "AGENTS.md"), "utf8"), /IR\/<라운드>/);
  } finally {
    fs.rmSync(without, { recursive: true, force: true });
  }
});

test("--notion yes sets up the Notion task board; --notion no tells agents to stay off Notion", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-notion-choice-"));
  try {
    const on = path.join(temporaryRoot, "on");
    const onRun = spawnSync(
      process.execPath,
      [cliPath, "--preset", "solo-founder", "--target", on, "--name", "On Co", "--notion", "yes"],
      { encoding: "utf8" },
    );
    assert.equal(onRun.status, 0, onRun.stderr);
    assert.match(onRun.stdout, /Notion: on/);
    const onConfig = JSON.parse(fs.readFileSync(path.join(on, ".soloandco", "config.json"), "utf8"));
    assert.deepEqual(onConfig.notion, { enabled: true, workLogUrl: null });
    const workLog = fs.readFileSync(path.join(on, "영역", "운영", "노션_업무기록표.md"), "utf8");
    assert.match(workLog, /\| 업무 \| 상태 \| 영역 \| 관련 대상 \| 메모 \| 결과 위치 \| 기한 \| 완료일 \| 소요 시간 \|/);
    assert.match(workLog, /영역\/고객\/가나상사\//);
    assert(fs.existsSync(path.join(on, ".soloandco", "session-time.mjs")));
    const onAgents = fs.readFileSync(path.join(on, "AGENTS.md"), "utf8");
    assert.match(onAgents, /작업을 시작하기 전에/);
    assert.match(onAgents, /노션 기록: <업무> · <상태>/);
    assert.match(fs.readFileSync(path.join(on, "README.md"), "utf8"), /## 노션 연동/);
    // the copied timer runs inside the generated workspace
    const timer = spawnSync(process.execPath, [path.join(on, ".soloandco", "session-time.mjs"), "--help"], {
      encoding: "utf8",
    });
    assert.notEqual(timer.error?.code, "ENOENT");

    const off = path.join(temporaryRoot, "off");
    const offRun = spawnSync(
      process.execPath,
      [cliPath, "--preset", "solo-founder", "--target", off, "--notion", "no"],
      { encoding: "utf8" },
    );
    assert.equal(offRun.status, 0, offRun.stderr);
    assert.match(offRun.stdout, /Notion: off/);
    const offConfig = JSON.parse(fs.readFileSync(path.join(off, ".soloandco", "config.json"), "utf8"));
    assert.deepEqual(offConfig.notion, { enabled: false });
    assert(!fs.existsSync(path.join(off, "영역", "운영", "노션_업무기록표.md")));
    assert(!fs.existsSync(path.join(off, ".soloandco", "session-time.mjs")));
    assert.match(fs.readFileSync(path.join(off, "AGENTS.md"), "utf8"), /노션을 쓰지 않습니다/);
    assert.doesNotMatch(fs.readFileSync(path.join(off, "README.md"), "utf8"), /## 노션 연동/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("without a terminal and without --notion, Notion stays off", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-notion-default-"));
  try {
    const target = path.join(temporaryRoot, "workspace");
    const run = spawnSync(process.execPath, [cliPath, "--preset", "freelancer", "--target", target], {
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    const config = JSON.parse(fs.readFileSync(path.join(target, ".soloandco", "config.json"), "utf8"));
    assert.equal(config.notion.enabled, false);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("--notion rejects unknown values and a profile answer is used", () => {
  const bad = spawnSync(process.execPath, [cliPath, "--preset", "freelancer", "--target", "x", "--notion", "maybe"], {
    encoding: "utf8",
  });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Unknown --notion value/);

  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-notion-profile-"));
  try {
    const profilePath = path.join(temporaryRoot, "profile.json");
    fs.writeFileSync(
      profilePath,
      JSON.stringify({ schemaVersion: "0.2.0", workspaceName: "Profile Co", preset: "freelancer", modules: [], notion: true }),
    );
    const target = path.join(temporaryRoot, "workspace");
    const run = spawnSync(process.execPath, [cliPath, "--profile", profilePath, "--target", target], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert(fs.existsSync(path.join(target, "영역", "운영", "노션_업무기록표.md")));
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("auto review: yes ships the procedure, the Claude setup guide and the approval rule; no ships none", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-auto-review-"));
  try {
    const on = path.join(temporaryRoot, "on");
    const run = spawnSync(process.execPath, [cliPath, "--preset", "solo-founder", "--target", on, "--auto-review", "yes"], {
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Auto review: on/);
    const read = (...parts) => fs.readFileSync(path.join(on, ...parts), "utf8");
    assert.deepEqual(JSON.parse(read(".soloandco", "config.json")).autoReview, { enabled: true, tool: "claude-desktop" });

    const procedure = read(".soloandco", "scheduled-review.md");
    assert.match(procedure, /격주 13일/);
    assert.match(procedure, /순서 6\(반영\)은 하지 않는다/);
    assert.match(procedure, /상태를 `제안`으로/);
    assert(procedure.includes("영역/운영/자가평가_기준.md"));

    // The task holds one line that points at the procedure, the same line in every place it is shown.
    const guide = read("영역", "운영", "자동점검_설정.md");
    const instruction = "이 폴더의 .soloandco/scheduled-review.md 파일을 읽고 그대로 따른다.";
    assert(guide.split(instruction).length - 1 >= 3, "paste-in request, manual steps and headless command");
    assert.match(guide, /Only on this computer/);
    assert.match(guide, /Accept edits/);
    assert.match(guide, /Run now/);
    // Inside double quotes a POSIX shell would run backticks as a command and drop the path.
    const headless = guide.split("\n").find((line) => line.startsWith("claude -p "));
    assert(headless && !headless.includes("`"), headless);
    assert.doesNotMatch(headless, /Bash\(node \*\)/);

    // The unattended run must never wait on a permission prompt, and may run nothing else.
    const allow = JSON.parse(read(".claude", "settings.json")).permissions.allow;
    assert.deepEqual(allow, [
      "Bash(node .soloandco/onboarding-check.mjs)",
      "Bash(node .soloandco/review-stats.mjs *)",
      "Bash(node .soloandco/instruction-weight.mjs)",
      "Bash(node .soloandco/folders.mjs activity *)",
      "Bash(git log *)",
    ]);
    for (const rule of allow) assert(headless.includes(`"${rule}"`), rule);
    assert.match(procedure, /세션 시작 안내와 질문.*하지 않는다/);
    assert.match(procedure, /`제안`인 줄이 이미 있으면 새 개선안을 만들지 않는다/);
    assert.match(procedure, /generatedAt/);

    const agentsOn = read("AGENTS.md");
    assert.match(agentsOn, /상태가 `제안`인 줄이 있으면 `영역\/운영\/점검리포트\/`의 가장 최근 리포트를 보여 주고 승인을 묻습니다/);
    // Every run stamps its own automation row, so a stopped schedule shows up at the next review.
    assert.match(procedure, /「예약 점검」 줄에서 「마지막 실행」을 오늘 날짜로/);
    assert.match(procedure, /점검할 때가 아니어도 고친다/);
    assert.match(procedure, /순서 1~5\(리포트까지\)/);
    assert.match(read("영역", "운영", "자동화목록.md"), /\| 예약 점검 \| 예약 작업 \| 매주 \|/);
    assert.match(agentsOn, /순서 6대로 처리합니다/);
    assert.match(agentsOn, /「예약 점검」 줄이 `켜짐`인데 마지막 실행이 8일보다 오래됐으면/);
    assert.match(agentsOn, /예약 점검 실행 중에는 이 안내를 하지 않고/);
    assert(read("README.md").includes("영역/운영/자동점검_설정.md"));

    const weight = spawnSync(process.execPath, [path.join(on, ".soloandco", "instruction-weight.mjs"), "--json"], { encoding: "utf8" });
    assert.deepEqual(JSON.parse(weight.stdout).duplicates, []);

    const off = path.join(temporaryRoot, "off");
    const quiet = spawnSync(process.execPath, [cliPath, "--preset", "solo-founder", "--target", off], { encoding: "utf8" });
    assert.equal(quiet.status, 0, quiet.stderr);
    assert.match(quiet.stdout, /Auto review: off/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(off, ".soloandco", "config.json"), "utf8")).autoReview.enabled, false);
    assert(!fs.existsSync(path.join(off, ".soloandco", "scheduled-review.md")));
    assert(!fs.existsSync(path.join(off, "영역", "운영", "자동점검_설정.md")));
    assert(!fs.existsSync(path.join(off, ".claude", "settings.json")));
    assert.doesNotMatch(fs.readFileSync(path.join(off, "AGENTS.md"), "utf8"), /예약 점검/);
    assert.doesNotMatch(fs.readFileSync(path.join(off, "영역", "운영", "자동화목록.md"), "utf8"), /예약 점검/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("--auto-review rejects unknown values and a profile answer is used", () => {
  const bad = spawnSync(process.execPath, [cliPath, "--preset", "freelancer", "--target", "x", "--auto-review", "maybe"], {
    encoding: "utf8",
  });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Unknown --auto-review value/);

  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-auto-review-profile-"));
  try {
    const profilePath = path.join(temporaryRoot, "profile.json");
    const base = { schemaVersion: "0.2.0", workspaceName: "Profile Co", preset: "freelancer", modules: [] };
    fs.writeFileSync(profilePath, JSON.stringify({ ...base, autoReview: "true" }));
    assert.throws(() => loadProfile(profilePath), /autoReview must be true or false/);

    fs.writeFileSync(profilePath, JSON.stringify({ ...base, autoReview: true }));
    const target = path.join(temporaryRoot, "workspace");
    const run = spawnSync(process.execPath, [cliPath, "--profile", profilePath, "--target", target], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert(fs.existsSync(path.join(target, ".soloandco", "scheduled-review.md")));
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("linked folders: profile rows at install, link leaves an uncommitted note, activity flags unlogged work", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-linked-"));
  const git = (cwd, ...args) => {
    const result = spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  try {
    // A code repository with one commit and a remote URL that carries a token.
    const repo = path.join(temporaryRoot, "app-code");
    fs.mkdirSync(repo);
    git(repo, "init", "-q");
    fs.writeFileSync(path.join(repo, "AGENTS.md"), "# repo rules\n");
    git(repo, "add", "-A");
    git(repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "init");
    git(repo, "remote", "add", "origin", "https://someone:secret-token@github.com/example/app-code.git");
    const video = path.join(temporaryRoot, "launch-video");
    fs.mkdirSync(video);

    const profilePath = path.join(temporaryRoot, "profile.json");
    fs.writeFileSync(profilePath, JSON.stringify({
      schemaVersion: "0.2.0", workspaceName: "Linked Co", preset: "solo-founder", modules: [],
      linkedFolders: [{ name: "launch-video", kind: "video", path: video, output: "drive: launch/final", public: false }],
    }));
    const target = path.join(temporaryRoot, "workspace");
    const install = spawnSync(process.execPath, [cliPath, "--profile", profilePath, "--target", target], { encoding: "utf8" });
    assert.equal(install.status, 0, install.stderr);
    assert.match(install.stdout, /Linked folders: 1 listed/);
    const tablePath = path.join(target, "영역", "운영", "연결폴더.md");
    assert.match(fs.readFileSync(tablePath, "utf8"), /\| launch-video \| 영상 \| .+ \| \| 비공개 \| drive: launch\/final \| 안 함 \|/);
    assert(fs.readFileSync(path.join(target, "README.md"), "utf8").includes("영역/운영/연결폴더.md"));
    assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /연결폴더\.md/);

    const folders = path.join(target, ".soloandco", "folders.mjs");
    const run = (...args) => spawnSync(process.execPath, [folders, ...args], { encoding: "utf8" });
    assert.equal(run("link", "--all").status, 0);
    assert.match(fs.readFileSync(path.join(video, "CLAUDE.local.md"), "utf8"), /launch-video/);

    const linked = run("link", repo, "--kind", "개발");
    assert.equal(linked.status, 0, linked.stderr);
    const table = fs.readFileSync(tablePath, "utf8");
    assert.match(table, /\| app-code \| 개발 \|/);
    assert(table.includes("https://github.com/example/app-code.git"));
    assert(!table.includes("secret-token"), "tokens in remote URLs are never copied into the table");
    assert.match(table, /\| launch-video \| 영상 \| .+ \| 설치됨 \|/);

    // The note is loaded by Claude Code there, but never committed, and the repo's own rules stay.
    const note = fs.readFileSync(path.join(repo, "CLAUDE.local.md"), "utf8");
    assert(note.includes(target.split(path.sep).join("/")));
    assert.equal(git(repo, "status", "--porcelain"), "");
    assert.equal(fs.readFileSync(path.join(repo, "AGENTS.md"), "utf8"), "# repo rules\n");
    // Linking again replaces the block instead of stacking a second one.
    assert.equal(run("link", repo).status, 0);
    assert.equal(fs.readFileSync(path.join(repo, "CLAUDE.local.md"), "utf8").split("soloandco-os:linked-folder start").length, 2);
    assert.equal((fs.readFileSync(tablePath, "utf8").match(/\| app-code \|/g) ?? []).length, 1);

    assert.notEqual(run("link", target).status, 0, "the workspace itself is never linked");
    assert.notEqual(run("link", path.join(temporaryRoot, "missing")).status, 0);

    const activity = () => JSON.parse(run("activity", "--since", "2000-01-01", "--json").stdout);
    const before = activity();
    assert.equal(before.folders, 2);
    const code = before.results.find((entry) => entry.name === "app-code");
    assert.equal(code.commits, 1);
    assert.equal(code.status, "기록 누락 의심");
    assert.equal(before.results.find((entry) => entry.name === "launch-video").status, "확인 못 함(git 아님)");

    fs.appendFileSync(path.join(target, "영역", "운영", "오늘기록.md"), "| 2026-12-01 | app-code | 했다 | 로그인 화면 고침 | |\n");
    const after = activity().results.find((entry) => entry.name === "app-code");
    assert.equal(after.status, "기록 있음");
    assert.equal(after.logged, 1);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("linked folders: helpers handle other drives, credentials, and keep user text", async () => {
  const { isSameOrInside, safeRemoteUrl } = await import("../scripts/folders.mjs");
  // A folder on D: is neither inside nor above a workspace on C:.
  assert.equal(isSameOrInside("D:\\videos\\launch", "C:\\ws", path.win32), false);
  assert.equal(isSameOrInside("C:\\ws", "D:\\videos\\launch", path.win32), false);
  assert.equal(isSameOrInside("C:\\ws\\sub", "C:\\ws", path.win32), true);
  assert.equal(isSameOrInside("C:\\ws", "C:\\", path.win32), true);
  assert.equal(isSameOrInside("C:\\ws", "C:\\ws", path.win32), true);

  for (const url of [
    "https://u:secret@github.com/a/b.git",
    "HTTPS://u:secret@github.com/a/b.git",
    "ssh://u:secret@host/a/b.git",
    "git+https://u:secret@host/a/b.git",
    "https://u:se/cret@host/a/b.git",
    "https://host/a/b.git?access_token=secret",
  ]) {
    assert(!safeRemoteUrl(url).includes("secret"), url);
  }
  assert.equal(safeRemoteUrl("git@github.com:a/b.git"), "git@github.com:a/b.git");
  assert.equal(safeRemoteUrl("https://github.com/a/b.git"), "https://github.com/a/b.git");
  assert.equal(safeRemoteUrl("not a url"), "");

  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-linked-edge-"));
  try {
    const target = path.join(temporaryRoot, "workspace");
    generateWorkspace({ preset: "solo-founder", target, name: "Edge Co", modules: [] });
    const folders = path.join(target, ".soloandco", "folders.mjs");
    const run = (...args) => spawnSync(process.execPath, [folders, ...args], { encoding: "utf8" });

    // Existing personal notes in CLAUDE.local.md survive linking and relinking.
    const notes = path.join(temporaryRoot, "notes");
    fs.mkdirSync(notes);
    fs.writeFileSync(path.join(notes, "CLAUDE.local.md"), "my own note\r\n");
    assert.equal(run("link", notes).status, 0);
    assert.equal(run("link", notes).status, 0);
    const note = fs.readFileSync(path.join(notes, "CLAUDE.local.md"), "utf8");
    assert(note.startsWith("my own note"));
    assert.equal(note.split("linked-folder start").length, 2);

    // A tracked CLAUDE.local.md is never touched: the private path would show up in that repo.
    const tracked = path.join(temporaryRoot, "tracked");
    fs.mkdirSync(tracked);
    spawnSync("git", ["init", "-q"], { cwd: tracked });
    fs.writeFileSync(path.join(tracked, "CLAUDE.local.md"), "shared\n");
    spawnSync("git", ["add", "-A"], { cwd: tracked });
    assert.equal(run("link", tracked).status, 0);
    assert.equal(fs.readFileSync(path.join(tracked, "CLAUDE.local.md"), "utf8"), "shared\n");
    const tablePath = path.join(target, "영역", "운영", "연결폴더.md");
    assert.match(fs.readFileSync(tablePath, "utf8"), /\| tracked \|.*커밋돼 있어 안 함 \|/);

    // A hand-typed relative row is skipped instead of writing into the workspace.
    fs.appendFileSync(tablePath, "| typed | 기타 | ../somewhere | | 모름 | | |\n");
    assert.equal(run("link", "--all").status, 0);
    assert(!fs.existsSync(path.join(target, "CLAUDE.local.md")));
    assert.match(fs.readFileSync(tablePath, "utf8"), /\| typed \|.*경로 확인 필요 \|/);

    // Run through a linked path, like macOS where /var points to /private/var. The script must still
    // notice it was started as a command.
    const alias = path.join(temporaryRoot, "alias");
    fs.symlinkSync(target, alias, process.platform === "win32" ? "junction" : "dir");
    const viaAlias = spawnSync(process.execPath, [path.join(alias, ".soloandco", "folders.mjs"), "activity"], { encoding: "utf8" });
    assert.match(viaAlias.stdout, /연결 폴더 \d+개/);

    // The default start date skips today's rows: they belong to the review in progress.
    fs.appendFileSync(path.join(target, "영역", "운영", "점검기록.md"), `| 2026-01-05 | 월 매출 | | | 첫 측정 | |\n| ${localDate()} | 월 매출 | | | 같음 | |\n`);
    assert.equal(JSON.parse(run("activity", "--json").stdout).since, "2026-01-05");
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("linked folders in a profile are validated", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soloandco-linked-profile-"));
  const profilePath = path.join(temporaryRoot, "profile.json");
  const base = { schemaVersion: "0.2.0", workspaceName: "P", preset: "freelancer", modules: [] };
  const check = (linkedFolders) => {
    fs.writeFileSync(profilePath, JSON.stringify({ ...base, linkedFolders }));
    return () => loadProfile(profilePath);
  };
  const absolute = path.join(temporaryRoot, "repo");
  try {
    assert.doesNotThrow(check([{ name: "repo", path: absolute, kind: "development" }]));
    assert.throws(check("repo"), /linkedFolders must be an array/);
    assert.throws(check([{ name: "repo" }]), /linkedFolders\[0\]\.path is required/);
    assert.throws(check([{ name: "repo", path: "relative/repo" }]), /must be an absolute path/);
    assert.throws(check([{ name: "repo", path: absolute, kind: "code" }]), /kind must be one of/);
    assert.throws(check([{ name: "a|b", path: absolute }]), /must not contain \|/);
    assert.throws(check([{ name: "r", path: absolute }, { name: "r", path: absolute }]), /name must not repeat/);
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("cli rejects a misspelled option instead of ignoring it", () => {
  const cli = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "bin", "create-soloandco-os.mjs");
  const result = spawnSync(process.execPath, [cli, "--notoin", "yes", "--preset", "solo-founder", "--target", "unused"], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown option: --notoin/);
});
