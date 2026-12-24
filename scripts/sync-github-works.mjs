#!/usr/bin/env node
// 同步 GitHub Issues 里的作品投稿，生成前端可消费的 public/data/github-works.json。
// 只做公开数据归一、去重与问题标记；不修改公开快照，也不把无效投稿伪装成有效作品。
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  dedupeGitHubWorks,
  normalizeGitHubWork,
  summarizeGitHubWorks
} from "./lib/github-works.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readJsonSync(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function parseArgValue(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
}

async function githubFetch(url, token) {
  const headers = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "SEE-github-works-sync"
  };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${url}`);
  return response.json();
}

export async function main({
  rootDir = ROOT,
  repository = process.env.GITHUB_REPOSITORY || "xiaohao8/SEE",
  token = process.env.GITHUB_TOKEN || "",
  now = new Date().toISOString()
} = {}) {
  repository = String(repository || "").trim();
  token = String(token || "").trim();
  if (!/^[^/]+\/[^/]+$/.test(repository)) {
    throw new Error("GITHUB_REPOSITORY 必须是 owner/name 格式");
  }

  const issues = [];
  for (let page = 1; ; page += 1) {
    const url = `https://api.github.com/repos/${repository}/issues?state=all&labels=work-submission&per_page=100&page=${page}`;
    const batch = await githubFetch(url, token);
    if (!Array.isArray(batch)) throw new Error("GitHub issues response is not array");
    issues.push(...batch.filter((issue) => !issue.pull_request && issue.labels?.some((label) => label.name === "work-submission")));
    if (batch.length < 100) break;
  }

  const snapshotPath = path.join(rootDir, "public/data/stations.json");
  const snapshot = readJsonSync(snapshotPath);
  const stations = Array.isArray(snapshot?.stations) ? snapshot.stations : [];
  const works = dedupeGitHubWorks(
    issues.map((issue) => normalizeGitHubWork(issue, { repository })),
    stations
  );
  const totals = summarizeGitHubWorks(works, stations);
  const output = {
    schemaVersion: 1,
    generatedAt: now,
    repository,
    source: "github-issues",
    labels: ["work-submission"],
    totals,
    works
  };

  const outputDir = path.join(rootDir, "public/data");
  await mkdir(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, "github-works.json");
  const tempPath = `${outputPath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  await rename(tempPath, outputPath);

  console.log(`GitHub works: ${totals.issues} records / ${totals.valid} valid / ${totals.invalid} invalid`);
  console.log(`Snapshot overlap: ${totals.snapshotUrlOverlaps}; duplicate source URLs: ${totals.duplicateSourceUrls}`);
  return output;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const args = process.argv.slice(2);
  const repository = parseArgValue(args, "--repo") || process.env.GITHUB_REPOSITORY || "xiaohao8/SEE";
  const token = parseArgValue(args, "--token") || process.env.GITHUB_TOKEN || "";
  main({ repository, token })
    .then((output) => {
      process.exitCode = 0;
      return output;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
