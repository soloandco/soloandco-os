// ---------- Linked folders ----------
// Code repositories and video projects keep their own folders (own history, remotes, visibility,
// large files). The workspace lists them in one table and the self-review reads their commit history,
// so work done elsewhere still shows up in the review. scripts/folders.mjs (copied to
// .soloandco/folders.mjs) adds folders later and leaves a local note inside each one.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { frontmatter } from "./markdown.mjs";

export const linkedFoldersPath = "영역/운영/연결폴더.md";
export const foldersScriptPath = ".soloandco/folders.mjs";
const foldersScriptSource = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "folders.mjs");

// Profiles are written in English by the interview; the table is Korean.
const kindNames = { development: "개발", video: "영상", content: "콘텐츠", other: "기타" };

export function linkedFolderErrors(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return ["linkedFolders must be an array"];
  const errors = [];
  const names = new Set();
  value.forEach((folder, index) => {
    const at = `linkedFolders[${index}]`;
    if (!folder || typeof folder !== "object" || Array.isArray(folder)) {
      errors.push(`${at} must be an object`);
      return;
    }
    for (const field of ["name", "path"]) {
      if (typeof folder[field] !== "string" || !folder[field].trim()) errors.push(`${at}.${field} is required`);
      else if (folder[field].includes("|")) errors.push(`${at}.${field} must not contain |`);
    }
    if (typeof folder.path === "string" && folder.path && !path.isAbsolute(folder.path) && !/^[A-Za-z]:[\\/]/.test(folder.path)) {
      errors.push(`${at}.path must be an absolute path`);
    }
    if (folder.kind !== undefined && !kindNames[folder.kind]) errors.push(`${at}.kind must be one of ${Object.keys(kindNames).join(", ")}`);
    if (folder.output !== undefined && typeof folder.output !== "string") errors.push(`${at}.output must be a string`);
    if (folder.public !== undefined && typeof folder.public !== "boolean") errors.push(`${at}.public must be true or false`);
    if (typeof folder.name === "string") {
      if (names.has(folder.name)) errors.push(`${at}.name must not repeat`);
      names.add(folder.name);
    }
  });
  return errors;
}

function rowFor(folder) {
  const visibility = folder.public === true ? "공개" : folder.public === false ? "비공개" : "모름";
  const location = folder.path.replace(/\\/g, "/");
  return `| ${folder.name} | ${kindNames[folder.kind ?? "other"]} | ${location} | | ${visibility} | ${folder.output ?? ""} | 안 함 |`;
}

function tableMarkdown(date, folders) {
  return `${frontmatter({ type: "Table", title: "연결 폴더", description: "이 워크스페이스 밖에서 하는 개발·영상·콘텐츠 작업 폴더", date })}
# 연결 폴더

개발 저장소·영상 작업 폴더처럼 이 워크스페이스 밖에 두는 폴더를 한 줄씩 적는다. 폴더 자체는 옮기거나 복사하지 않는다. 점검은 이 표의 폴더들의 커밋 이력을 읽기만 한다.

- 추가: \`node ${foldersScriptPath} link <경로> --kind 개발\` (종류: 개발·영상·콘텐츠·기타). 그 폴더에 이 워크스페이스를 가리키는 안내 파일(\`CLAUDE.local.md\`, 커밋되지 않음)을 남긴다
- 표에만 적힌 폴더에 안내를 남기려면: \`node ${foldersScriptPath} link --all\`
- 영상처럼 큰 결과물은 「완성본 위치」에 드라이브 주소 등을 적고 파일은 옮기지 않는다
- 「공개」는 그 저장소가 공개인지다. 공개 저장소에는 이 워크스페이스의 내용을 옮겨 적지 않는다

| 이름 | 종류 | 위치 | 원격 | 공개 | 완성본 위치 | 안내 |
|---|---|---|---|---|---|---|
${folders.map(rowFor).map((line) => `${line}\n`).join("")}`;
}

export function writeLinkedFolderFiles(target, plan, date) {
  for (const relative of [linkedFoldersPath, foldersScriptPath]) fs.mkdirSync(path.dirname(path.join(target, relative)), { recursive: true });
  fs.writeFileSync(path.join(target, linkedFoldersPath), tableMarkdown(date, plan.profile?.linkedFolders ?? []), "utf8");
  fs.copyFileSync(foldersScriptSource, path.join(target, foldersScriptPath));
}
