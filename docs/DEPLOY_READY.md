# SEE 可一键部署包清单（DEPLOY_READY）

- 任务来源：`docs/tasks/deploy4.md` —— 按 `docs/DEPLOY_FINAL.md` 执行部署前最后核查，生成可一键部署包清单；只写本文件，不正式提交。
- 清单冻结时点：**2026-12-24 00:15:22（本地时间）/ 2026-12-23T16:15:22Z**；00:31:40 复核无漂移（`public/` 无新改动，聚合哈希一致）。
- 发布候选物：`C:\Users\35436\Desktop\代码\SEE\public\`，**25 个文件，1,992,781 字节（1.90 MiB）**，无构建步骤（不需要 `npm install` / 打包器）。
- 聚合指纹：`49da6bd1e43004ee2de9433bf118db9471755cb8636bb771330d070bde2680e1`
- 部署状态：**未部署、未提交**；`config/site.json` 的 `siteUrl` 仍为空，`data/connected.json` 仍为 `[]`。
- 判定：**可打包（READY-TO-PACKAGE）**。代码与静态资源满足静态托管上线条件；正式公开提交前仍须处理 §6 的 4 个人工开关。

> ⚠️ 时效声明：`public/` 在 00:13:17–00:14:40 期间被并行任务改过 3 个文件（`app.js`、`index.html`、`styles.css`），本清单为改动**之后**重新采集并重新验证的版本。`docs/DEPLOY_FINAL.md` §2.1 记录的是 00:11 时点的旧哈希与旧大小（且当时大小合计写成了约 1.46 MB，实际为 1.90 MiB），**以本文件 §3 为准**。打包前请先跑 §4.2 的漂移校验。

---

## 1. 相对 DEPLOY_FINAL 的复核结果（00:14–00:31）

| 复核项 | 结果 | 证据 |
|---|---|---|
| 文件数 / 体积 / 聚合哈希 | 通过 | 25 文件 / 1,992,781 B / `49da6bd1…80e1`；00:15:22 冻结，00:31:40 复算一致 |
| `index.html` 相对引用（6 个） | 通过 | `styles.css`、`./`、`data/stations-inline.js`、`data/stations-bootstrap.js`、`data/diff-inline.js`、`app.js` 全部存在 |
| `styles.css` 外链 | 仅 Google Fonts | 1 个 `@import`（`fonts.googleapis.com`）；无本地图片/字体依赖 |
| `app.js` 运行时数据 | 通过 | `stations.json`、`diff.json`、`preview.json`、`relations.json`、`corrections.json`、`patrol-history.json` 存在；资料卡 10 份存在 |
| HTTP 探测（本地 8139） | 通过 | `index.html` 200、`data/stations.json` 200、`data/profiles/topic-616505.json` 200、不存在的 profile 返回 404 |
| 本地绝对路径扫描 | 通过 | 25 文件：盘符/`file://`/`localhost`/`AppData` 真实命中 0；`桌面` 54 处仍全部是论坛正文（误报） |
| 语法检查 | 通过 | `app.js`、`lib/gate.js`、`lib/map-layout.js`、`lib/route.js` 均 `node --check` 通过 |
| 数据契约 `scripts/validate.mjs` | 通过 | `契约校验通过：59 站（indexed 59 / connected 0，降级 否）` |
| 地图布局单测 | 通过 | `tests/map-layout.test.mjs` 2/2 |
| 全量测试 | 65/66 | 已知运行器层失败：`tests/collect.test.mjs` 并发反序列化（单独运行 8/8）；`npm test` 在 Node v22.23.4 下因 `--test-isolation=none` 不可用（工程债，未改脚本） |
| 浏览器终检（1440 宽，00:14:44–00:14:56） | 全绿 | hero `59 站 · connected 0`；tooltip 可见 0；轨道图 59 节点；关系图 59 节点 / 147 边 / 越界 0；对照 13 行、页面无横溢；纠错下载 786 B、`state:not-submitted`；`console / pageErrors / badResponses / failedRequests` 均 `[]` |
| 移动端（00:14） | 通过 | 390：关系图 540 高、无横溢；375 探针：`scrollWidth 375`、溢出 0、tooltip 0 |

复核所用临时产物均在 `%TEMP%\see-deploy-test\`（`final-check4.mjs`、`final-check4.json`、`final4/`、`manifest4.txt`），未写入仓库；本地服务 8139 已关闭。

---

## 2. 部署包规格（包内结构）

```
see-public-20261224-0015.zip
├── index.html                 ← 必须位于压缩包根目录（不能多套一层 public/）
├── app.js
├── styles.css
├── lib/
│   ├── gate.js
│   ├── map-layout.js
│   └── route.js
└── data/
    ├── stations.json / stations-inline.js / stations-bootstrap.js
    ├── relations.json / diff.json / diff-inline.js
    ├── patrol-history.json / preview.json / corrections.json
    └── profiles/topic-*.json（10 份）
```

- 建议包名：`see-public-20261224-0015.zip`（时间戳取清单冻结时点，避免与旧包混淆）。
- 期望压缩包：25 个条目、未压缩 1,992,781 B；无目录条目以外的多余文件。
- 托管根要求：根目录直接可访问 `index.html`；若放子目录（如 `https://host/see/`），访问地址必须带尾斜杠，且后续 `siteUrl` 与之保持一致。
- **禁止**把仓库根目录整体压缩：会带上 `config/`（含内部配置）、`data/` 源数据、`scripts/`、`tests/`、`reports/`、`docs/`、`.screenshots/`、`.trae-html-share-packages/`（旧包已过期）、`.security/`、`.tmp-*`、`.workbuddy/`、`node_modules/`。

---

## 3. 一键部署包文件清单（25 项，SHA-256 全量）

> 路径相对于 `public/`；哈希为小写十六进制全量值。

| # | 路径 | 大小 (B) | SHA-256 |
|---:|---|---:|---|
| 1 | `index.html` | 14738 | `e495ef48f70902c77c2cf0a12fa5df46d4440c42262d0da54398fa53b3c0bb9a` |
| 2 | `app.js` | 84712 | `b89483f8c9aa2e38d5e6f3e99e8d009c1885c6209b803302c5c18f8d7e0a94b6` |
| 3 | `styles.css` | 67332 | `b4187553ef739f0c12d8fed8d2d946d213aaab89de872904a6117883a83a26ab` |
| 4 | `lib/gate.js` | 1926 | `13937fca4f1d73328aedf5056ec0a9bf6b8ef181cf3870ed4c0c7b9d46f810b0` |
| 5 | `lib/map-layout.js` | 6819 | `c2e5420de9a13611d2b019995bd68cf4d0bd943e9f533b0056d630f025ccc2bd` |
| 6 | `lib/route.js` | 2651 | `3c40b488eb9cfe46c6849fbe7c878b4b81cb46221fb732a5e2793f0aa7839a7c` |
| 7 | `data/stations.json` | 99649 | `9f29dc0e8d1c94eb5979a80b25ff0cac14f18f20ba0b9b9a7b36e3b3221d6a5e` |
| 8 | `data/stations-inline.js` | 99679 | `0e6287fc40c4c7948209588432d76a4e4406111a1ffd317897789485c70f57f1` |
| 9 | `data/stations-bootstrap.js` | 99675 | `c15736f7570e8a2cf7d530805ef89c677af02d80e444d3a08026a6acfd0f59f4` |
| 10 | `data/relations.json` | 496247 | `a4eb7a577fabb67a41df9ae116126973ac7dfcbf4e87c5d34b49b0805a73633c` |
| 11 | `data/diff.json` | 441948 | `2814838272d8109ca5bd6c9b3175af861824e9f8e7490d0ddd23d92f10e26681` |
| 12 | `data/diff-inline.js` | 441974 | `b88c36bc93c0090060e71c22cbdcbb8e6f636b06dcb42242732565bf0845fe52` |
| 13 | `data/patrol-history.json` | 34369 | `2d04e6bc4bb242ac39f7957329a0b7342dd3291d6a91b2473a5e7061430aa28a` |
| 14 | `data/preview.json` | 220 | `3b1beadd6b207ba4473aebbaaa0ff9c5978023873c8e2579608731f72cba18f3` |
| 15 | `data/corrections.json` | 786 | `54899559862c30e95136c7d2c6914ca77dd8ad244d294f835951963ddf4f375f` |
| 16 | `data/profiles/topic-616505.json` | 15672 | `41565c573af9d4b6f66d0e3129a8a4206d21c9c5fdbc1134a8f113febffd8129` |
| 17 | `data/profiles/topic-617037.json` | 12781 | `e6077b518b5307b3cf0ce4e7583882f6e5d804edc53890617570164b001faa3e` |
| 18 | `data/profiles/topic-617039.json` | 18400 | `871ed84625c55c8c56630f6ba12185bb9c1fc439501c393df86ca3731dcb60fb` |
| 19 | `data/profiles/topic-617040.json` | 4592 | `0abd96c0ad6c91b875d706e5a117b4981414c6fa52e290dadcb59eb219983239` |
| 20 | `data/profiles/topic-617044.json` | 11033 | `9c20ce7be4ce6a084ba85d162b390c920c1b0392c1d3ed31b2cb798248ae05c1` |
| 21 | `data/profiles/topic-617045.json` | 5393 | `f58a30e02fb7bdec44bc8d6fb63a990cb51906087236100d973487ac1ba48ce6` |
| 22 | `data/profiles/topic-617046.json` | 11556 | `bb8c4b74cd190b9fea4b748946f671070b000c927bc45a77ba11b53f17b0ad3c` |
| 23 | `data/profiles/topic-617056.json` | 3084 | `766edbd9856153a4e31a5462cb032291a0713f81bf6c2b9e20f6f12347e0596e` |
| 24 | `data/profiles/topic-617102.json` | 10189 | `a8cf812168d3ffb6c3bb17b1524c7866699d77ce9ca203ea22b4d5d2eb7e4659` |
| 25 | `data/profiles/topic-617107.json` | 7356 | `8550f57bb0b891c183c16e113587f5947e0b3ab17aa3896beb22e50c3f966397` |

**聚合指纹计算规则**：取上表 25 行按相对路径字典序排列（顺序为 `app.js`、`data/*`、`index.html`、`lib/*`、`styles.css`；`index.html` 因 `d < i` 排在 `data/*` 之后），每行拼成 `"<sha256>  <相对路径>"`（两个空格），以 `\n` 连接，再对整个字符串取 SHA-256，得到 `49da6bd1e43004ee2de9433bf118db9471755cb8636bb771330d070bde2680e1`。§4.2 的校验脚本已按此规则实测输出 `MATCH`。

---

## 4. 一键打包与自检

### 4.1 打包（二选一，均在仓库根目录执行）

PowerShell（Windows 自带）：

```powershell
New-Item -ItemType Directory -Force .\dist | Out-Null
Compress-Archive -Path .\public\* -DestinationPath .\dist\see-public-20261224-0015.zip -Force
```

或 tar（Windows 10+ / Git Bash 均可）：

```powershell
New-Item -ItemType Directory -Force .\dist | Out-Null
tar -a -c -f .\dist\see-public-20261224-0015.zip -C public .
```

> `dist/` 属新增目录，若不想留仓库，可把输出路径改到 `%TEMP%\see-release\`。两种方式都保证 `index.html` 位于压缩包根。
>
> 实测记录（2026-12-24 00:35，仅在临时目录试打，仓库内未生成 zip）：`tar -a -c -f` 打出的 zip 为 2,017,280 B，条目含 `./index.html` 等 25 个文件与目录项；解压到临时目录后 §4.2 校验输出 `files=25 bytes=1992781 agg=49da6bd1…80e1`、`MATCH`。`Compress-Archive` 命令未在本轮实测（Windows 自带，产物同为 zip，打包后请以 §4.2 校验为准）。

### 4.2 打包前 / 解压后统一校验（漂移检测）

把下面脚本存为 `%TEMP%\verify-public.mjs`（或任意临时目录），对 `public/` 或解压目录运行：

```js
// node verify-public.mjs <目录>
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const EXPECT = "49da6bd1e43004ee2de9433bf118db9471755cb8636bb771330d070bde2680e1";
const root = process.argv[2] || "public";
const files = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name).replace(/\\/g, "/");
    e.isDirectory() ? walk(p) : files.push(p);
  }
})(root);
files.sort();
const rows = files.map((f) => {
  const b = readFileSync(f);
  return { p: f.slice(root.length).replace(/^\/+/, ""), h: createHash("sha256").update(b).digest("hex"), n: b.length };
});
const agg = createHash("sha256").update(rows.map((r) => r.h + "  " + r.p).join("\n")).digest("hex");
const total = rows.reduce((s, r) => s + r.n, 0);
console.log(root, "files=" + rows.length, "bytes=" + total, "agg=" + agg);
console.log(agg === EXPECT ? "MATCH 清单一致，可打包/可发布" : "DRIFT 与清单不一致：拒绝打包，先重跑 DEPLOY_FINAL 验证并更新清单");
process.exit(agg === EXPECT ? 0 : 1);
```

期望输出（对 `public\` 或解压后的包目录）：

```
files=25 bytes=1992781 agg=49da6bd1e43004ee2de9433bf118db9471755cb8636bb771330d070bde2680e1
MATCH 清单一致，可打包/可发布
```

若输出 `DRIFT`：说明 `public/` 在清单冻结后被再次改动 —— 停止打包，重跑 §7 的验证，并重新生成本清单。

解压检查（PowerShell）：

```powershell
Expand-Archive .\dist\see-public-20261224-0015.zip -DestinationPath "$env:TEMP\see-release-check" -Force
node "$env:TEMP\verify-public.mjs" "$env:TEMP\see-release-check"
```

---

## 5. 一键部署与上线冒烟

### 5.1 部署（任选其一，均属静态托管，无服务端依赖）

| 方式 | 操作 | 注意 |
|---|---|---|
| 拖拽类平台（Netlify Drop / Cloudflare Pages 等） | 把 `public/` 目录或 zip 拖入发布区 | 发布根目录即站点根；拿到 URL 后回填 `siteUrl` |
| 自有服务器 / 宝塔 / nginx | 解压到站点目录，确保 `index.html` 在站点根 | 子目录部署需带尾斜杠访问；无需 rewrite 规则（无前端路由） |
| 对象存储静态网站（COS/OSS + CDN） | 上传 `public/` 内 25 个文件，开启静态网站首页 `index.html` | 确认 `.json`/`.js` 的 Content-Type 正确（`application/json`、`text/javascript`） |

一键上传示例（站点目录已就绪时）：

```powershell
# 仅示意：目标目录按实际平台替换
$dest = "D:\www\see"
if (Test-Path $dest) { Remove-Item "$dest\*" -Recurse -Force }
Copy-Item .\public\* $dest -Recurse -Force
```

> `Remove-Item` 仅作用于你指定的站点目录，执行前请确认路径；首次部署可跳过清理行。

### 5.2 上线后冒烟（把 BASE 换成正式地址）

```bash
BASE="https://your-domain.example/see"   # 子目录部署保留尾斜杠；根部署去掉 /see
for p in index.html app.js styles.css lib/gate.js lib/map-layout.js lib/route.js \
  data/stations.json data/stations-inline.js data/stations-bootstrap.js data/relations.json \
  data/diff.json data/diff-inline.js data/patrol-history.json data/preview.json data/corrections.json \
  data/profiles/topic-616505.json data/profiles/topic-617037.json data/profiles/topic-617039.json \
  data/profiles/topic-617040.json data/profiles/topic-617044.json data/profiles/topic-617045.json \
  data/profiles/topic-617046.json data/profiles/topic-617056.json data/profiles/topic-617102.json \
  data/profiles/topic-617107.json; do
  printf "%-40s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/$p")"
done
# 期望：25 行全部 200；另测一个不存在的资料卡应 404：
# curl -s -o /dev/null -w '%{http_code}\n' "$BASE/data/profiles/topic-999999.json"
```

上线后浏览器人工确认 4 点：① 首屏统计显示 `59 / 59`、`connected 0`、无 4 个常驻 tooltip；② 地图切到关系图可见 59 节点 / 147 边且说明条写「相似边 ≠ 合作、≠ 互相引用」；③ 对照可选 2 站出一致性表格；④ 纠错流程只下载 JSON、页面写明「未提交、未受理」（786 B，`state:not-submitted`）。

---

## 6. 正式提交前必须人工打开的 4 个开关

| # | 开关 | 当前值 | 动作 | 不做的后果 |
|---:|---|---|---|---|
| 1 | `config/site.json` → `siteUrl` | `""` | 部署拿到正式 URL 后填入并重跑刷新流程 | `patrol` 严格模式不会提升 `connected`；材料里的地址栏空缺 |
| 2 | `public/data/corrections.json` → `contact` | `configured:false, url:null, email:null` | 如要真收纠错请求，配置公开邮箱/表单后重新生成 | 只能下载 JSON；材料与演示不得声称「已提交/已受理」 |
| 3 | 演示视频（1–5 分钟）+ Session ID | 未录制 / 未生成 | 按 `docs/DEMO_SCRIPT.md` 录制；Session ID 以平台页面实出为准 | 无法完成提交表单 |
| 4 | 截图重拍（可选但建议） | `.screenshots/final/` 7 张为 00:11 版本 | 00:13–00:14 的并行改动涉及 `index.html`、`app.js`、`styles.css`，**冻结后建议用上线地址重拍**这 7 张或至少首屏/关系图/对照/纠错各 1 张 | 截图与最终代码/线上文案可能存在细微出入 |

已知非阻断项（沿用 DEPLOY_FINAL §8，本轮未改）：Google Fonts `@import`（断网回退系统字体）、资料卡 10/59、`npm test` 参数与 Node v22 不兼容、`collect.test.mjs` 并发运行器失败、仓库根目录旧分享包 `.trae-html-share-packages/public/index.html.zip` 已过期（**不要分发**，如需离线包请按 §4.1 用当前 `public/` 重打）。

---

## 7. 发布前门禁（按序执行，全部通过才允许打包/上线）

```bash
cd C:/Users/35436/Desktop/代码/SEE

 # G0 缓存版本号（先于所有发布检查执行）
 node scripts/check-versions.mjs
 # 期望：版本号自检通过；失败时会打印当前 ?v=、应有的 SHA-1 前 8 位，并以非 0 退出。
 # 该检查只读 public/index.html、public/styles.css、public/app.js；本轮不要用 --fix，
 # 应先确认前端文件已冻结，再由负责前端的会话更新 index.html 的 ?v=。

 # G1 语法
node --check public/app.js && node --check public/lib/gate.js && node --check public/lib/map-layout.js && node --check public/lib/route.js

 # G2 数据契约
node scripts/validate.mjs            # 期望：契约校验通过：59 站（indexed 59 / connected 0，降级 否）

# G3 布局单测
node --test tests/map-layout.test.mjs   # 期望：# pass 2 / # fail 0

# G4 清单漂移（§4.2 脚本）
node "$TEMP/verify-public.mjs" public  # 期望：files=25 bytes=1992781 agg=49da6bd1… MATCH

# G5 本地浏览器终检（脚本在临时目录，结果不落仓库）
python -m http.server 8139 --bind 127.0.0.1 --directory public
node "C:/Users/35436/AppData/Local/Temp/see-deploy-test/final-check4.mjs"
# 期望：exit 0；console/pageErrors/badResponses/failedRequests 均为 []；visibleTips 0；relation 59/147/outside 0

# G6 关服务
netstat -ano | grep ":8139" | grep LISTENING   # 取 PID 后 taskkill //PID <pid> //F
```

> 说明：G5 的 `final-check4.mjs` 把截图写到 `%TEMP%\see-deploy-test\final4\`，不会覆盖仓库截图；如找不到该临时脚本，可按 DEPLOY_FINAL §6 的观测项手工复核。

---

## 8. 通过签名（本轮）

| 项 | 状态 |
|---|---|
| 静态文件完整（25/25） | ✅ |
| 相对路径 / 可子目录部署 | ✅（子目录需尾斜杠） |
| 无真实本地绝对路径 | ✅（54 处中文「桌面」为数据正文，误报） |
| 语法 / 数据契约 / 布局单测 | ✅ |
| 浏览器桌面 + 移动终检（00:14 轮） | ✅ 全绿 |
| 全量测试 65/66、`npm test` 不可用 | ⚠️ 已记录工程债，不阻断静态部署 |
| 一键部署包清单（25 文件哈希 + 聚合指纹） | ✅ 本文件 §3–§4 |
| 打包 + 解压 + 校验实测（临时目录 tar） | ✅ 解压后 25 文件 / 1,992,781 B / `MATCH` |
| 正式部署 / 平台提交 | ⛔ 未执行（按任务要求） |
| 人工开关（`siteUrl` / 纠错渠道 / 视频 / Session ID） | ⏳ 待负责人处理，见 §6 |

**一句话**：`public/` 已冻结为 25 个文件、聚合哈希 `49da6bd1…80e1`，§4.1 一条命令即可打出可上传的 zip；上线后按 §5.2 冒烟；在 §6 的 4 个开关处理完之前，不进行正式提交。
