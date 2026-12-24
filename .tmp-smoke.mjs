import { readFileSync, readdirSync } from "node:fs";

const cache = new Map();
function element(selector = "") {
  if (cache.has(selector)) return cache.get(selector);
  const node = {
    selector,
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    dataset: {},
    style: {},
    classList: {
      _set: new Set(),
      add(...names) { names.forEach((name) => this._set.add(name)); },
      remove(...names) { names.forEach((name) => this._set.delete(name)); },
      toggle(name, force) { const next = force === undefined ? !this._set.has(name) : force; if (next) this._set.add(name); else this._set.delete(name); return next; },
      contains(name) { return this._set.has(name); }
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild() {},
    replaceChildren() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    setAttribute() {},
    getAttribute() { return null; },
    scrollIntoView() {},
    focus() {},
    click() {}
  };
  cache.set(selector, node);
  return node;
}

globalThis.localStorage = { getItem() { return "[]"; }, setItem() {}, removeItem() {} };
globalThis.window = {
  location: { search: "", origin: "http://localhost", pathname: "/", href: "http://localhost/" },
  open() {},
  print() {},
  addEventListener() {}
};
Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => {} } }, configurable: true });
globalThis.document = {
  body: element("body"),
  head: element("head"),
  documentElement: element("documentElement"),
  querySelector(selector) { return element(selector); },
  querySelectorAll() { return []; },
  addEventListener() {},
  createElement(tag) { return element(`created-${tag}`); },
  createTextNode(text) { return { textContent: String(text) }; },
  getElementById(id) { return element(`#${id}`); }
};

const root = "public/data/";
const fileMap = new Map();
for (const file of ["stations.json", "diff.json", "preview.json", "relations.json", "corrections.json", "patrol-history.json"]) {
  fileMap.set(`./data/${file}`, readFileSync(`${root}${file}`, "utf8"));
}
for (const file of readdirSync(`${root}profiles`)) {
  fileMap.set(`./data/profiles/${file}`, readFileSync(`${root}profiles/${file}`, "utf8"));
}
globalThis.fetch = async (url) => {
  const key = String(url).replace(/^.*?(\.\/data\/)/, "./data/");
  const body = fileMap.get(key);
  return { ok: Boolean(body), status: body ? 200 : 404, async json() { return JSON.parse(body); } };
};

await import("./public/app.js");
await new Promise((resolve) => setTimeout(resolve, 1200));
const status = element("#snapshot-status").textContent;
const toast = element("#toast").textContent;
const screen = element("#data-screen").innerHTML;
const compareTools = element("#compare-tools").innerHTML;
const outputs = {
  track: element("#track-bars").innerHTML,
  check: element("#check-bars").innerHTML,
  connection: element("#connection-copy").innerHTML,
  diff: element("#diff-summary").innerHTML,
  ticketReason: element("#ticket-reason").innerHTML,
  correction: element("#correction-status").innerHTML,
  picker: element("#compare-picker").innerHTML,
  orbit: element("#line-map").innerHTML,
  terms: element("#term-list").innerHTML
};
console.log("STATUS:", status);
console.log("TOAST:", toast);
console.log("DATA_SCREEN_BYTES:", screen.length);
console.log("COMPARE_TOOLS_BYTES:", compareTools.length);
console.log("HAS_147:", screen.includes("147"));
console.log("HAS_0VERIFIED:", screen.includes("人工核验 0"));
console.log("HAS_59:", screen.includes("59"));
console.log("DIFF_HAS_1_58_1:", outputs.diff.includes(">1<") && outputs.diff.includes(">58<") && outputs.diff.includes(">1<"));
console.log("CONNECTION_COPY:", outputs.connection.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
console.log("TRACK_COPY:", outputs.track.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200));
console.log("CHECK_COPY:", outputs.check.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
console.log("TICKET_REASON:", outputs.ticketReason.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 260));
console.log("CORRECTION:", outputs.correction.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 260));
console.log("PICKER_HAS_59:", outputs.picker.includes("NO. 00"));
console.log("ORBIT_HAS_CAPTION:", outputs.orbit.includes("轨道布局仅表示浏览顺序"));
console.log("TERMS_HAS_CONNECTED_0:", outputs.terms.includes("当前 0 条 = 尚未核验"));
console.log("FORBIDDEN_WORDS:", ["已连接网络", "真实关系网络", "官方推荐", "权威榜单", "已经连接了"].filter((word) => (screen + outputs.connection + outputs.ticketReason).includes(word)));
if (!status || status.startsWith("快照读取失败") || toast.includes("Error") || toast.includes("error")) {
  console.error("SMOKE FAILED");
  process.exitCode = 1;
} else {
  console.log("SMOKE OK");
}