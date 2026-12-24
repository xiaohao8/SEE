import { writeFile } from "node:fs/promises";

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

function parseSection(body, heading) {
  const source = String(body || "");
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`^###\\s+${escaped}\\s*$([\\s\\S]*?)(?=^###\\s+|$)`, "im"));
  return match ? match[1].trim() : "";
}

function parseTags(raw) {
  return [...new Set(String(raw || "").split(/[、,，;；\s]+/).map((tag) => tag.trim()).filter(Boolean))].slice(0, 8);
}

function parseIssue(issue) {
  const title = parseSection(issue.body, "作品标题") || String(issue.title || "").replace(/^\[作品\]\s*/i, "").trim();
  const sourceUrl = parseSection(issue.body, "原帖或体验入口");
  const demoUrl = parseSection(issue.body, "体验入口");
  return {
    number: issue.number,
    title,
    html_url: issue.html_url,
    created_at: issue.created_at,
    updated_at: issue.updated_at,
    summary: parseSection(issue.body, "一句话简介"),
    url: issue.html_url,
    sourceUrl,
    author: parseSection(issue.body, "作者") || issue.user?.login || "",
    tags: parseTags(parseSection(issue.body, "标签")),
    demoUrl,
    source: "github-issue",
    status: issue.state || "open"
  };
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

const works = issues.map(parseIssue).filter((work) => work.title && work.url);
const output = {
  generatedAt: new Date().toISOString(),
  repository,
  works
};
await writeFile("public/data/github-works.json", `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Synced ${works.length} GitHub works from ${repository}`);
