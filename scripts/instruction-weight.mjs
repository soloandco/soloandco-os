#!/usr/bin/env node
// Instruction weight check for a Solo & Co OS workspace.
//
// AI tools read AGENTS.md / CLAUDE.md at the start of every session, so every line added there is
// paid for again in every session: slower answers and more tokens. The self-review loop adds rules
// each cycle, so this check is its counterweight. It counts two things a script can count without
// judgement:
//   1. size: characters in the always-loaded files, against the size at generation
//      (.soloandco/config.json → instructionBaseline.chars). Over 2x is a warning.
//   2. duplicates: near-identical sentences across the rule files (bigram Dice >= 0.8 on sentences
//      of 15+ characters after removing spaces and punctuation).
// It only warns and always exits 0, so it never blocks a commit.
//
// Usage: node .soloandco/instruction-weight.mjs [--root <workspace>] [--json]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const root = path.resolve(option("root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const asJson = args.includes("--json");

const alwaysLoaded = ["AGENTS.md", "CLAUDE.md"];
const limitRatio = 2;
const minLength = 15;
const threshold = 0.8;

function ruleFiles() {
  const files = [...alwaysLoaded, "영역/운영/자가평가_기준.md"];
  const skills = path.join(root, ".agents", "skills");
  if (isDirectory(skills)) {
    for (const name of fs.readdirSync(skills).sort()) {
      files.push(`.agents/skills/${name}/SKILL.md`);
    }
  }
  return files.filter((file) => isFile(path.join(root, file)));
}

const isFile = (absolute) => fs.statSync(absolute, { throwIfNoEntry: false })?.isFile() ?? false;
const isDirectory = (absolute) => fs.statSync(absolute, { throwIfNoEntry: false })?.isDirectory() ?? false;
// A BOM would hide the opening frontmatter fence and inflate the count.
const readText = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(new RegExp(`^${String.fromCharCode(0xfeff)}`), "");
const characters = (text) => [...text].length;

function readBaseline() {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(root, ".soloandco", "config.json"), "utf8"));
    const chars = config?.instructionBaseline?.chars;
    return Number.isFinite(chars) && chars > 0 ? chars : null;
  } catch {
    return null;
  }
}

// Sentences worth comparing: prose lines only. Frontmatter, code blocks, tables and headings are
// structure, and repeat on purpose.
function sentences(file) {
  const lines = readText(file).split(/\r?\n/);
  const found = [];
  let inFrontmatter = lines[0] === "---";
  let inCode = false;
  lines.forEach((line, index) => {
    if (inFrontmatter) {
      if (index > 0 && line === "---") inFrontmatter = false;
      return;
    }
    if (line.trimStart().startsWith("```")) {
      inCode = !inCode;
      return;
    }
    const trimmed = line.trim();
    if (inCode || !trimmed || trimmed.startsWith("|") || trimmed.startsWith("#")) return;
    for (const part of trimmed.split(/(?<=[.!?。])\s+/)) {
      const normalized = part.replace(/[\s\p{P}\p{S}]/gu, "");
      if (characters(normalized) >= minLength) found.push({ file, line: index + 1, text: part, normalized });
    }
  });
  return found;
}

function bigrams(text) {
  const chars = [...text];
  const set = new Set();
  for (let i = 0; i < chars.length - 1; i += 1) set.add(chars[i] + chars[i + 1]);
  return set;
}

function dice(a, b) {
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared += 1;
  return (2 * shared) / (a.size + b.size);
}

function measure() {
  const size = alwaysLoaded
    .filter((file) => isFile(path.join(root, file)))
    .reduce((sum, file) => sum + characters(readText(file)), 0);
  const baseline = readBaseline();
  const limit = baseline ? baseline * limitRatio : null;

  const files = ruleFiles();
  const all = files.flatMap(sentences).map((entry) => ({ ...entry, grams: bigrams(entry.normalized) }));
  const duplicates = [];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const score = dice(all[i].grams, all[j].grams);
      if (score >= threshold) {
        duplicates.push({
          a: { file: all[i].file, line: all[i].line, text: all[i].text },
          b: { file: all[j].file, line: all[j].line, text: all[j].text },
          score: Math.round(score * 100) / 100,
        });
      }
    }
  }
  return { size, baseline, limit, overLimit: limit !== null && size > limit, filesChecked: files.length, sentencesChecked: all.length, duplicates };
}

let result;
try {
  result = measure();
} catch (error) {
  // Warn-only even when the check itself breaks, but say so: a silent pass would read as "clean".
  if (asJson) process.stdout.write(`${JSON.stringify({ error: error.message })}\n`);
  else process.stdout.write(`검사 실패: ${error.message}\n`);
  process.exit(0);
}
if (asJson) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  const sizeLine = result.limit
    ? `지침 분량: ${result.size}자 (생성 때 ${result.baseline}자, 한도 ${result.limit}자)`
    : `지침 분량: ${result.size}자 (생성 때 기준값이 없어 한도를 계산하지 않음)`;
  process.stdout.write(`${sizeLine}\n`);
  // Say what was checked, so "0 duplicates" can be told apart from "nothing was read".
  process.stdout.write(`중복 검사: 파일 ${result.filesChecked}개, 문장 ${result.sentencesChecked}개, 중복 ${result.duplicates.length}쌍\n`);
  if (result.overLimit) {
    process.stdout.write(`경고: 매 세션 읽히는 지침이 한도를 넘었습니다. 다음 점검에서 빼기·합치기·옮기기 개선안을 냅니다.\n`);
  }
  for (const pair of result.duplicates) {
    process.stdout.write(`경고: 거의 같은 문장 (${pair.score})\n  ${pair.a.file}:${pair.a.line} ${pair.a.text}\n  ${pair.b.file}:${pair.b.line} ${pair.b.text}\n`);
  }
}
