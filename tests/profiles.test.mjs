import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { failedProfile, parseFirstPost, EXTRACTED_FIELD_KEYS } from "../scripts/collect-profiles.mjs";
import { applyEntries, auditProfiles, checkField, evidenceInText } from "../scripts/apply-profile-fields.mjs";
import { normalizeSiteUrl } from "../scripts/set-site-url.mjs";
import { buildGaps } from "../scripts/profile-gaps.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));

const stationsDoc = readJson("public/data/stations.json");
const stations = stationsDoc.stations;
const siteConfig = readJson("config/site.json");
const profileDir = join(root, "public/data/profiles");
const profileFiles = readdirSync(profileDir).filter((name) => /^topic-\d+\.json$/.test(name));

test("每站 profilePath 都有对应档案文件（不再有 49 站空指针）", () => {
  const missing = stations.filter((station) => !existsSync(join(root, "public", station.profilePath.replace(/^\.\//, ""))));
  assert.deepEqual(missing.map((station) => station.topicId), [], "以下站点 profilePath 指向的文件不存在");
  assert.equal(profileFiles.length, stations.length, "档案文件数与站点数不一致");
});

test("config.profileTopicIds 覆盖全部站点（refresh 才能复现 59 份档案）", () => {
  const configured = new Set((siteConfig.profileTopicIds || []).map(Number));
  const absent = stations.map((station) => station.topicId).filter((id) => !configured.has(id));
  assert.deepEqual(absent, [], "config/site.json 的 profileTopicIds 漏了站点");
});

test("parseFirstPost 只读首帖：回帖内容、页面壳都不进正文", () => {
  const page = {
    title: "测试作品",
    last_posted_at: "2026-12-20T02:00:00.000Z",
    details: { created_by: { username: "作者A" } },
    post_stream: {
      posts: [
        { cooked: "<p>解决的问题：住酒店怕被偷拍。</p><p>技术：ESP32-C5 双频被动嗅探。</p><img src=\"https://example.com/a.png\">" },
        { cooked: "<p>这是回帖，不许进档案。</p>" }
      ]
    }
  };
  const station = { topicId: 616917, url: "https://forum.trae.cn/t/x/616917", title: "口袋哨兵" };
  const profile = parseFirstPost({ station, page, collectedAt: "2026-12-24T00:00:00.000Z" });
  assert.match(profile.content.text, /怕被偷拍/);
  assert.doesNotMatch(profile.content.text, /回帖/);
  assert.equal(profile.author, "作者A");
  assert.equal(profile.media.images.length, 1);
  assert.equal(profile.collectionStatus, "ok");
  assert.equal(profile.source.method, "public-json-first-post");
});

test("parseFirstPost 重抓时保留已抽取字段（抓取不覆盖人工核验结果）", () => {
  const previous = {
    collectedAt: "2026-12-23T00:00:00.000Z",
    contentHash: "old",
    problem: "住酒店怕被偷拍",
    extraction: { problem: { confidence: "strong", evidence: "怕被偷拍" } }
  };
  const page = { post_stream: { posts: [{ cooked: "<p>正文</p>" }] } };
  const profile = parseFirstPost({ station: { topicId: 1, url: "https://forum.trae.cn/t/x/1" }, page, collectedAt: "2026-12-24T00:00:00.000Z", previous });
  assert.equal(profile.problem, "住酒店怕被偷拍");
  assert.equal(profile.extraction.problem.evidence, "怕被偷拍");
  assert.equal(profile.previousVersion, previous.collectedAt);
});

test("首帖被删（没有 posts）时抛错，而不是写一份空档案", () => {
  assert.throws(() => parseFirstPost({
    station: { topicId: 2, url: "https://forum.trae.cn/t/x/2" },
    page: { post_stream: { posts: [] } },
    collectedAt: "2026-12-24T00:00:00.000Z"
  }), /没有首帖/);
});

test("failedProfile 明确标记 unreachable，不冒充成功", () => {
  const profile = failedProfile({ station: { topicId: 3, url: "https://forum.trae.cn/t/x/3", title: "标题" }, collectedAt: "2026-12-24T00:00:00.000Z", reason: "HTTP 404" });
  assert.equal(profile.collectionStatus, "unreachable");
  assert.equal(profile.collectionError, "HTTP 404");
  assert.equal(profile.content.text, "");
});

test("字段校验：占位词、省略号引文、对不上原文的引文一律拒收", () => {
  const text = "我们宿舍没电梯。搬宿舍那天，来来回回跑了好几趟。";
  assert.equal(checkField("problem", { value: "未说明", confidence: "strong", evidence: "我们宿舍没电梯" }, text).ok, false);
  assert.equal(checkField("problem", { value: "宿舍没电梯，搬宿舍来回跑", confidence: "strong", evidence: "我们宿舍没电梯……跑了好几趟" }, text).ok, false);
  assert.equal(checkField("problem", { value: "宿舍没电梯，搬宿舍来回跑", confidence: "strong", evidence: "这句话原文里没有" }, text).ok, false);
  assert.equal(checkField("problem", { value: "宿舍没电梯，搬宿舍来回跑", confidence: "strong", evidence: "我们宿舍没电梯" }, text).ok, true);
  assert.equal(checkField("problem", { value: "宿舍没电梯", confidence: "very-happy", evidence: "我们宿舍没电梯" }, text).ok, false);
  assert.equal(checkField("barrier", { value: "需要联网", confidence: "strong", evidence: "原文里根本没有这句" }, text).ok, false);
  assert.equal(checkField("mood", { value: "有点焦虑", confidence: "strong", evidence: "我们宿舍没电梯" }, text).ok, false);
});

test("evidenceInText 忽略空白与全角差异，但不容忍改写", () => {
  assert.equal(evidenceInText("ESP32-C5 双频", "一枚 ESP32-C5　双频 被动嗅探"), true);
  assert.equal(evidenceInText("ESP32C6 双频", "一枚 ESP32-C5 双频 被动嗅探"), false);
});

test("applyEntries：编造的引文被拒收，真实引文被写入（dry-run 不落盘）", async () => {
  const station = stations[0];
  const profile = readJson(`public/data/profiles/topic-${station.topicId}.json`);
  const quote = profile.content.text.slice(0, 20);
  const stationIds = new Set(stations.map((row) => Number(row.topicId)));
  const { accepted, rejected } = await applyEntries({
    entries: [{
      topicId: station.topicId,
      fields: {
        problem: { value: quote.slice(0, 12), confidence: "medium", evidence: quote },
        technology: { value: "编造的技术栈", confidence: "strong", evidence: "这句原文里绝对没有出现过的话" }
      }
    }],
    profileDir,
    stationIds,
    dryRun: true
  });
  assert.deepEqual(accepted.map((row) => row.key), ["problem"]);
  assert.deepEqual(rejected.map((row) => row.key), ["technology"]);
});

test("现有 59 份档案全部通过体检（无占位词、引文逐字命中）", async () => {
  const { problems, stats } = await auditProfiles({ profileDir, stationIds: new Set(stations.map((row) => Number(row.topicId))) });
  assert.deepEqual(problems, [], "档案体检有问题");
  assert.equal(stats.profiles, stations.length);
  for (const key of EXTRACTED_FIELD_KEYS) {
    assert.ok((stats.byKey[key] || 0) > 0, `字段 ${key} 一个都没写，疑似抽取丢失`);
  }
});

test("档案里不出现「未说明」这类占位值", () => {
  const offenders = [];
  for (const name of profileFiles) {
    const profile = JSON.parse(readFileSync(join(profileDir, name), "utf8"));
    for (const key of EXTRACTED_FIELD_KEYS) {
      const value = profile[key];
      if (typeof value === "string" && /未说明|暂无|未知|n\/a/i.test(value)) offenders.push(`${name}#${key}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("normalizeSiteUrl 补尾斜杠并拒绝非 http(s)", () => {
  assert.equal(normalizeSiteUrl("https://user.github.io/SEE"), "https://user.github.io/SEE/");
  assert.equal(normalizeSiteUrl("https://user.github.io/SEE/"), "https://user.github.io/SEE/");
  assert.equal(normalizeSiteUrl("ftp://x/y"), null);
  assert.equal(normalizeSiteUrl(""), null);
});

test("siteUrl 要么为空、要么是合法 http(s) 地址（不许写假地址）", () => {
  const raw = siteConfig.siteUrl;
  if (raw === "") return;
  const normalized = normalizeSiteUrl(raw);
  assert.ok(normalized, `siteUrl 不是合法地址：${raw}`);
  assert.equal(raw, normalized, "siteUrl 应带尾斜杠，且与规范化结果一致");
});

test("档案缺口表与档案数据一致：354 格写入 296 格", async () => {
  const report = await buildGaps({ rootDir: root });
  assert.equal(report.stations, stations.length);
  assert.equal(report.total, stations.length * EXTRACTED_FIELD_KEYS.length);
  assert.equal(report.written, 296, "写入格子数变了，先确认是重新抽取还是数据被误删");
  assert.equal(report.missing.length, report.total - report.written);
  const markdown = readFileSync(join(root, "docs/PROFILE_GAPS.md"), "utf8");
  assert.match(markdown, /写入 296 格/, "docs/PROFILE_GAPS.md 没跟着数据更新，跑一次 npm run gaps");
  assert.match(markdown, /616996/, "原帖已删除的站应出现在缺口表里");
});

test("定时快照工作流存在：每日 cron + 采集 + 档案 + 校验 + 测试 + 发布", () => {
  const workflowPath = join(root, ".github/workflows/daily-snapshot.yml");
  assert.ok(existsSync(workflowPath), "缺少 .github/workflows/daily-snapshot.yml");
  const yml = readFileSync(workflowPath, "utf8");
  assert.match(yml, /cron:\s*"[^"]+"/, "定时快照缺少 cron 表达式");
  for (const command of ["npm run collect", "npm run collect:profiles", "npm run profiles:audit", "npm run validate", "npm test"]) {
    assert.ok(yml.includes(command), `定时快照缺少步骤：${command}`);
  }
  assert.match(yml, /actions\/deploy-pages@v4/, "定时快照没有发布到 Pages 的步骤");
  assert.match(yml, /scripts\/set-site-url\.mjs/, "发布后应回填真实 siteUrl");
});