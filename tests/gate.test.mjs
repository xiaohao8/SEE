import test from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_URL,
  decideJump,
  isSafeHttpUrl
} from "../public/lib/gate.js";

const OK_CHECK = { state: "ok", httpStatus: 200, reason: null };

test("链接合法且巡检状态为 ok 时允许新开跳转", () => {
  const httpsResult = decideJump("https://forum.trae.cn/t/topic/616505", OK_CHECK);
  assert.deepEqual(httpsResult, {
    action: "open",
    url: "https://forum.trae.cn/t/topic/616505",
    reason: null,
    message: ""
  });

  const httpResult = decideJump("http://example.com", { state: "ok", httpStatus: 200, reason: null });
  assert.equal(httpResult.action, "open");
  assert.equal(httpResult.url, "http://example.com/");
});

test("非法协议一律兜底到分类页并给出原因", () => {
  const badUrls = [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://forum.trae.cn/t/topic/1",
    "//evil.example/t/topic/1",
    "/t/topic/616505",
    "https://user:pass@forum.trae.cn/t/topic/616505",
    "https://forum.trae.cn/t/topic/616505\n"
  ];
  for (const url of badUrls) {
    const result = decideJump(url, OK_CHECK);
    assert.equal(result.action, "fallback", url);
    assert.equal(result.reason, "invalid-protocol", url);
    assert.equal(result.url, FALLBACK_URL, url);
    assert.ok(result.message.includes("45 分类"), url);
  }
});

test("巡检失败状态对应原因并兜底", () => {
  for (const state of ["timeout", "unreachable", "invalid"]) {
    const result = decideJump("https://forum.trae.cn/t/topic/616505", { state });
    assert.equal(result.action, "fallback", state);
    assert.equal(result.reason, state, state);
    assert.equal(result.url, FALLBACK_URL, state);
    assert.ok(result.message.length > 0, state);
  }
});

test("缺少或未知巡检状态按未校验兜底", () => {
  const cases = [undefined, null, {}, { state: "pending" }, { state: "unknown" }];
  for (const check of cases) {
    const result = decideJump("https://forum.trae.cn/t/topic/616505", check);
    assert.equal(result.action, "fallback", JSON.stringify(check));
    assert.equal(result.reason, "unverified", JSON.stringify(check));
    assert.equal(result.url, FALLBACK_URL, JSON.stringify(check));
  }
});

test("允许使用自定义兜底地址，非法兜底地址回落常量", () => {
  const custom = "https://forum.trae.cn/c/45-category/45?from=see";
  const result = decideJump("https://example.com", { state: "timeout" }, custom);
  assert.equal(result.action, "fallback");
  assert.equal(result.url, custom);

  const brokenFallback = decideJump(
    "https://example.com",
    { state: "timeout" },
    "javascript:alert(1)"
  );
  assert.equal(brokenFallback.url, FALLBACK_URL);
});

test("任何兜底结果都指向安全的 http/https 地址", () => {
  const inputs = [
    ["javascript:alert(1)", OK_CHECK],
    ["https://forum.trae.cn/t/topic/616505", { state: "timeout" }],
    ["https://forum.trae.cn/t/topic/616505", undefined],
    ["https://forum.trae.cn/t/topic/616505", OK_CHECK]
  ];
  for (const [url, check] of inputs) {
    const result = decideJump(url, check);
    assert.equal(isSafeHttpUrl(result.url), true, `${url} -> ${result.url}`);
  }
});
