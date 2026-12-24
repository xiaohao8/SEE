import test from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_URL,
  isSafeHttpUrl,
  topicIdFromUrl
} from "../scripts/lib/url.mjs";

test("回退地址固定指向 45 分类页且协议合法", () => {
  assert.equal(FALLBACK_URL, "https://forum.trae.cn/c/45-category/45");
  assert.equal(isSafeHttpUrl(FALLBACK_URL), true);
});

test("放行合法的 http/https 链接", () => {
  const allowed = [
    "https://forum.trae.cn/t/topic/616505",
    "http://example.com/path?a=1#frag",
    "https://forum.trae.cn/t/xxx/616505?page=2"
  ];
  for (const url of allowed) {
    assert.equal(isSafeHttpUrl(url), true, `应放行: ${url}`);
  }
});

test("拒绝非 http/https 协议", () => {
  const rejected = [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///C:/Windows/win.ini",
    "ftp://forum.trae.cn/file",
    "mailto:someone@example.com"
  ];
  for (const url of rejected) {
    assert.equal(isSafeHttpUrl(url), false, `应拒绝: ${url}`);
  }
});

test("拒绝协议相对链接与相对路径", () => {
  assert.equal(isSafeHttpUrl("//evil.example/t/topic/1"), false);
  assert.equal(isSafeHttpUrl("/t/topic/616505"), false);
});

test("拒绝携带账号密码的链接", () => {
  assert.equal(isSafeHttpUrl("https://user:pass@forum.trae.cn/t/topic/616505"), false);
  assert.equal(isSafeHttpUrl("https://user@forum.trae.cn/t/topic/616505"), false);
});

test("拒绝空白字符与控制字符", () => {
  const rejected = [
    " https://forum.trae.cn/t/topic/616505",
    "https://forum.trae.cn/t/topic/616505 ",
    "https://forum.trae.cn/t/topic/616505\n",
    "https://forum.trae.cn/t/topic/\t616505",
    "https://forum.trae.cn/t/topic/616505\u0000",
    "https://forum.trae.cn/t/topic/616\u007f505"
  ];
  for (const url of rejected) {
    assert.equal(isSafeHttpUrl(url), false, `应拒绝: ${JSON.stringify(url)}`);
  }
});

test("拒绝非字符串与空值", () => {
  for (const value of [null, undefined, 123, {}, [], ""]) {
    assert.equal(isSafeHttpUrl(value), false, `应拒绝: ${String(value)}`);
  }
});

test("从论坛帖子链接归一化出 topicId", () => {
  const cases = [
    ["/t/topic/616505", 616505],
    ["/t/xxx/616505?page=2#a", 616505],
    ["https://forum.trae.cn/t/xxx/616505?page=2#a", 616505],
    ["https://forum.trae.cn/t/topic/616505", 616505],
    ["https://forum.trae.cn/t/topic/616505.json", 616505],
    ["https://forum.trae.cn/t/616505", 616505],
    ["https://forum.trae.cn/t/xxx/616505/12", 616505]
  ];
  for (const [url, expected] of cases) {
    assert.equal(topicIdFromUrl(url), expected, url);
  }
});

test("非帖子链接或异常输入返回 null", () => {
  const rejected = [
    "/c/45-category/45",
    "https://forum.trae.cn/c/45-category/45",
    "https://evil.example/t/topic/616505",
    "http://forum.trae.cn/t/topic/616505",
    "https://forum.trae.cn/t/topic/abc",
    "https://forum.trae.cn/t/topic/0",
    "https://forum.trae.cn/t/topic/616505\n",
    "javascript:alert(1)",
    "",
    null
  ];
  for (const url of rejected) {
    assert.equal(topicIdFromUrl(url), null, `应返回 null: ${JSON.stringify(url)}`);
  }
});
