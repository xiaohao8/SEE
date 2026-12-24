import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync as pathExists } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { STANDALONE_MAX_BYTES, validateStandaloneHtml } from "../scripts/build-standalone.mjs";

const snapshot = {
  stats: { total: 59, linkOk: 59, connected: 0 },
  stations: Array.from({ length: 59 }, (_, index) => ({ topicId: index + 1 }))
};
const relations = {
  stats: { uniqueEdges: 147 },
  entries: Array.from({ length: 147 }, (_, index) => ({ id: index + 1 }))
};
const markers = "离线快照 · 59站 · 59/59 · connected 0 · 147 条候选边";

test("standalone 自检接受完整离线快照并验证所有计数", () => {
  const result = validateStandaloneHtml(`<html><body><noscript>${markers}</noscript></body></html>`, { snapshot, relations });
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.bytes > 0, true);
  assert.equal(result.maxBytes, STANDALONE_MAX_BYTES);
  assert.deepEqual(result.externalResources, []);
});

test("standalone 自检拒绝遗漏的快照标记", () => {
  const result = validateStandaloneHtml("<html>离线快照 · 59站 · 59/59 · connected 0</html>", { snapshot, relations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("147 条候选边")));
});

test("standalone 自检拒绝 CDN 资源引用", () => {
  const html = `<html><head><script src="https://cdn.jsdelivr.net/npm/example.js"></script></head><body>${markers}</body></html>`;
  const result = validateStandaloneHtml(html, { snapshot, relations });
  assert.equal(result.ok, false);
  assert.match(result.externalResources[0], /cdn\.jsdelivr\.net/);
});

test("standalone 自检拒绝 protocol-relative CSS CDN 资源", () => {
  const html = `<html><head><style>@import url(//cdn.example.org/font.css)</style></head><body>${markers}</body></html>`;
  const result = validateStandaloneHtml(html, { snapshot, relations });
  assert.equal(result.ok, false);
  assert.ok(result.externalResources.some((url) => url.includes("cdn.example.org")));
});

test("standalone 自检拒绝超过 1.5MB 的产物", () => {
  const result = validateStandaloneHtml(`<html>${markers}${"x".repeat(64)}</html>`, { snapshot, relations, maxBytes: 64 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("超过上限")));
});

test("standalone 自检拒绝源快照计数不一致", () => {
  const result = validateStandaloneHtml(`<html>${markers}</html>`, { snapshot: { ...snapshot, stats: { ...snapshot.stats, connected: 1 } }, relations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("connected 必须为 0")));
});

test("CLI 自检失败时以非零退出且不写 dist 产物", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "see-standalone-negative-"));
  try {
    const scriptDir = path.join(root, "scripts");
    const pub = path.join(root, "public");
    await mkdir(scriptDir, { recursive: true });
    await mkdir(path.join(pub, "lib"), { recursive: true });
    await mkdir(path.join(pub, "data"), { recursive: true });
    const builder = await readFile(new URL("../scripts/build-standalone.mjs", import.meta.url), "utf8");
    await writeFile(path.join(scriptDir, "build-standalone.mjs"), builder, "utf8");
    await writeFile(path.join(pub, "index.html"), [
      "<html>",
      "<head><link rel=\"stylesheet\" href=\"styles.css\"></head>",
      "<body>",
      "<script src=\"data/stations-inline.js\"></script>",
      "<script type=\"module\" src=\"app.js\"></script>",
      "</body>",
      "</html>"
    ].join("\n"), "utf8");
    await writeFile(path.join(pub, "styles.css"), "body { color: black; }", "utf8");
    await writeFile(path.join(pub, "app.js"), "let relations = [];\n  let relationsMeta = null;", "utf8");
    for (const name of ["gate.js", "route.js", "map-layout.js"]) await writeFile(path.join(pub, "lib", name), "", "utf8");
    await writeFile(path.join(pub, "data", "stations.json"), JSON.stringify({ stats: { total: 1, linkOk: 1, connected: 0 }, stations: [{ topicId: 1 }] }), "utf8");
    await writeFile(path.join(pub, "data", "relations.json"), JSON.stringify({ stats: { uniqueEdges: 1 }, entries: [{}] }), "utf8");
    await writeFile(path.join(pub, "data", "stations-inline.js"), "window.SEE_INLINE_SNAPSHOT = {};", "utf8");
    const child = spawnSync(process.execPath, [path.join(scriptDir, "build-standalone.mjs")], { encoding: "utf8" });
    assert.equal(child.status, 1, child.stdout + child.stderr);
    assert.match(child.stderr, /自检失败/);
    assert.equal(pathExists(path.join(root, "dist", "see-standalone.html")), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// 构造一个正好满足自检计数的最小工程；withProfiles 决定是否放 data/profiles。
async function makeProject(root, { withProfiles }) {
  const scriptDir = path.join(root, "scripts");
  const pub = path.join(root, "public");
  await mkdir(scriptDir, { recursive: true });
  await mkdir(path.join(pub, "lib"), { recursive: true });
  await mkdir(path.join(pub, "data"), { recursive: true });
  const builder = await readFile(new URL("../scripts/build-standalone.mjs", import.meta.url), "utf8");
  await writeFile(path.join(scriptDir, "build-standalone.mjs"), builder, "utf8");
  await writeFile(path.join(pub, "index.html"), [
    "<html>",
    "<head><link rel=\"stylesheet\" href=\"styles.css\"></head>",
    "<body>",
    "<script src=\"data/stations-inline.js\"></script>",
    "<script type=\"module\" src=\"app.js\"></script>",
    "</body>",
    "</html>"
  ].join("\n"), "utf8");
  await writeFile(path.join(pub, "styles.css"), "body { color: black; }", "utf8");
  await writeFile(path.join(pub, "app.js"), "let relations = [];\n  let relationsMeta = null;", "utf8");
  for (const name of ["gate.js", "route.js", "map-layout.js"]) await writeFile(path.join(pub, "lib", name), "", "utf8");
  const stations = Array.from({ length: 59 }, (_, index) => ({ topicId: index + 1, profilePath: `./data/profiles/topic-${index + 1}.json` }));
  await writeFile(path.join(pub, "data", "stations.json"), JSON.stringify({ stats: { total: 59, linkOk: 59, connected: 0 }, stations }), "utf8");
  await writeFile(path.join(pub, "data", "relations.json"), JSON.stringify({ stats: { uniqueEdges: 147 }, entries: Array.from({ length: 147 }, (_, index) => ({ id: index + 1 })) }), "utf8");
  await writeFile(path.join(pub, "data", "stations-inline.js"), "window.SEE_INLINE_SNAPSHOT = {};", "utf8");
  if (withProfiles) {
    const profileDir = path.join(pub, "data", "profiles");
    await mkdir(profileDir, { recursive: true });
    for (const station of stations) {
      const body = {
        topicId: station.topicId,
        collectionStatus: "ok",
        problem: `问题 ${station.topicId}`,
        content: { excerpt: "摘要", text: "不该被内联的原始正文".repeat(50) },
        media: { images: ["https://example.com/a.png"], videos: [], experienceLinks: [] },
        extraction: { raw: "x".repeat(200) }
      };
      await writeFile(path.join(profileDir, `topic-${station.topicId}.json`), JSON.stringify(body), "utf8");
    }
  }
}

test("独立版把档案内联进产物，并挂上离线 fetch 兜底", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "see-standalone-inline-"));
  try {
    await makeProject(root, { withProfiles: true });
    const child = spawnSync(process.execPath, [path.join(root, "scripts", "build-standalone.mjs")], { encoding: "utf8" });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    const html = await readFile(path.join(root, "dist", "see-standalone.html"), "utf8");
    assert.match(html, /window\.SEE_INLINE_FILES = /, "产物缺少内联文件表");
    assert.ok(html.includes('"profiles/topic-1.json"'), "档案没有按 profiles/<name>.json 键内联");
    assert.match(html, /window\.fetch = function/, "产物缺少离线 fetch 兜底");
    assert.ok(!html.includes("不该被内联的原始正文"), "content.text 这类原始大字段不应进离线包");
    assert.ok(!html.includes("\"extraction\""), "extraction 不应进离线包");
    const result = JSON.parse(child.stdout);
    assert.equal(result.inlineProfiles, 59);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("缺少 data/profiles 时独立版仍能打包，只是不内联档案", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "see-standalone-noprofiles-"));
  try {
    await makeProject(root, { withProfiles: false });
    const child = spawnSync(process.execPath, [path.join(root, "scripts", "build-standalone.mjs")], { encoding: "utf8" });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    const result = JSON.parse(child.stdout);
    assert.equal(result.inlineProfiles, 0);
    const html = await readFile(path.join(root, "dist", "see-standalone.html"), "utf8");
    assert.ok(!html.includes('"profiles/topic-1.json"'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
