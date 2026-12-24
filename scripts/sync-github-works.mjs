import { readFile, writeFile } from "node:fs/promises";
import { dedupeGitHubWorks, normalizeGitHubWork, summarizeGitHubWorks } from "./lib/github-works.mjs";

const token = String(process.env.GITHUB_TOKEN || "").trim();
const repository = String(process.env.GITHUB_REPOSITORY || "").trim();

if (!token) {
  console.error("GITHUB_TOKEN is required");
  process.exit(1);
}
if (!repository || !/^[^/]+\/[^/]+$/.test(repository)) {
  console.error("GITHUB_REPOSITORY must be in owner/name format");
  process.exit(1);
}

async function githubFetch(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "SEE-github-works-sync"
    }
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${url}`);
  return response.json();
}

const issues = [];
for (let page = 1; ; page += 1) {
  const url = `https://api.github.com/repos/${repository}/issues?state=open&labels=work-submission&per_page=100&page=${page}`;
  const batch = await githubFetch(url);
  if (!Array.isArray(batch)) throw new Error("GitHub issues response is not an array");
  issues.push(...batch.filter((issue) => !issue.pull_request && issue.labels?.some((label) => label.name === "work-submission")));
  if (batch.length < 100) break;
}

let stations = [];
try {
  const snapshot = JSON.parse(await readFile("public/data/stations.json", "utf8"));
  stations = Array.isArray(snapshot?.stations) ? snapshot.stations : [];
} catch {
  stations = [];
}
const normalized = issues.map((issue) => normalizeGitHubWork(issue, { repository }));
const works = dedupeGitHubWorks(normalized, stations);
const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  repository,
  summary: summarizeGitHubWorks(works, stations),
  works
};
await writeFile("public/data/github-works.json", `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Synced ${works.length} GitHub works from ${repository}; valid ${output.summary.valid}`);
