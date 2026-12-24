import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

test("npm test 脚本在 Node 22 上可运行", () => {
  const script = pkg.scripts?.test ?? "";
  assert.ok(script.length > 0, "package.json 缺少 test 脚本");
  assert.ok(
    !script.includes("--test-isolation"),
    "test 脚本含 --test-isolation，Node 22 不支持，会让 npm test 直接 bad option 失败"
  );
  assert.match(script, /--test-concurrency=1/, "test 脚本应串行执行（--test-concurrency=1）");
  assert.match(script, /tests\/\*\.test\.mjs/, "test 脚本应覆盖 tests/*.test.mjs");
});

test("npm run validate 脚本指向存在的文件", () => {
  const script = pkg.scripts?.validate ?? "";
  assert.match(script, /scripts\/validate\.mjs/);
  const files = readdirSync(join(root, "scripts"));
  assert.ok(files.includes("validate.mjs"), "scripts/validate.mjs 不存在");
});

test("tests 目录下的用例文件都能被上面的通配符匹配到", () => {
  const files = readdirSync(join(root, "tests"));
  const mjs = files.filter((f) => f.endsWith(".test.mjs"));
  assert.ok(mjs.length >= 6, `tests/*.test.mjs 只有 ${mjs.length} 个，疑似被误删`);
});