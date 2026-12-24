# SEE 整包部署准备与冻结清单（DEPLOY_FINAL2）

- 对应任务：`docs/tasks/deploy-final2.md`（原文：「等public停写5分钟后：check-versions --fix、npm test、standalone、submission pack，生成manifest并写docs/DEPLOY_FINAL2.md。不要新建站点，线上地址https://37ric3wm347dgeuvcxc.traesite.cn/。」）
- 指定线上地址：**https://37ric3wm347dgeuvcxc.traesite.cn/**（Site ID：`37ric3wm347dgeuvcxc`）
- 执行时间窗口：**2026-12-24 18:47:44 – 2026/12/24 18:50:18（UTC+8）**
- 流水线完成后的 `public/` 冻结聚合 SHA-256：

  `91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8`

---

## 0. 执行边界与结论速览

1. **严格未新建站点**：未创建任何 Site，未改动站点绑定；目标站点固定为任务指定的 `https://37ric3wm347dgeuvcxc.traesite.cn/`（Site ID `37ric3wm347dgeuvcxc`）。
2. **本任务未执行部署（只执行部署准备）**：没有调用任何 `deployments create` / `deployments rollback` 或上传接口。但在 18:48:55 做只读线上复核时发现：**并行部署任务已在 18:33:05–18:48:55 之间把同一版本 `public/` 部署到了指定线上地址**。随后全量 128 文件只读比对确认：**线上当前 128/128 文件 SHA-256 与本任务生成的冻结 manifest 完全一致（线上聚合哈希同为 `91d4f3e3…`）**。
3. **「等 public 停写 5 分钟」前置条件已实测满足（无需空等）**：`public/` 最后一次写入为 **2026-12-24 18:33:05**（`public/index.html`），本任务开始核验时（约 18:48:06）已连续 **15.03 分钟**无任何写入，超过 5 分钟门槛。
4. **四步流水线全部成功**：`check-versions.mjs --fix`（exit 0）→ `npm test`（**292/292 通过，0 fail**）→ `npm run standalone`（exit 0，`dist` 975,255 B、selfCheck 通过）→ `npm run submission:pack`（exit 0，ZIP 7,378,960 B、15 个成员）。从 `--fix` 到 manifest 生成全程 `public/` 聚合哈希保持 `91d4f3e3…` 不变（未发生外部并发写入）。

---

## 1. public 停写 5 分钟核验记录

| 核验项 | 实测值 | 判定 |
| --- | --- | --- |
| 最后修改文件 | `public/index.html` | — |
| 最后修改时间 | **2026-12-24 18:33:05**（Unix 毫秒精度一致） | — |
| 流水线启动前核验时刻 | 2026-12-24 18:48:06（UTC+8） | — |
| 启动前无写入时长 | **15.03 分钟（约 902 秒）** | ✅ 远超「停写 5 分钟」要求 |
| 启动前 public/ 指纹 | 128 个文件 / 4,547,126 B / agg `91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8` | — |
| `--fix` 前后 index.html 变化 | 前后 SHA-256 均为 `9ac354a002f51e250495300851acccda78b018199e88dd28b0c63138b9c78eba`（17,759 B） | ✅ `?v=` 本已一致，`--fix` 未改写任何字节 |
| `npm test` / `standalone` / `submission:pack` / manifest 生成后 public/ 复核 | 均为 128 文件 / 4,547,126 B / agg `91d4f3e3…`（manifest 生成时刻 2026/12/24 18:48:55；写本文档时刻 2026/12/24 18:50:18 再次复算仍一致） | ✅ 全程无外部并发写入 |

> 背景说明：18:46:38 / 18:46:48 曾有并行任务重打过一次 `dist` 与 ZIP。为保证绑定到 18:33:05 后已停写的这份 `public/`，本任务按任务书顺序完整重跑了 `check-versions --fix`、`npm test`、`standalone`、`submission pack`，没有沿用 18:46 的外部产物。

---

## 2. 四步流水线与验证门禁结果汇总

| 步骤 | 实际执行命令 | 退出码 | 结果与关键指标 |
| --- | --- | ---: | --- |
| 1. 版本号对齐 | `node scripts/check-versions.mjs --fix` | **0** | 输出「版本号自检通过：styles.css / app.js 的 ?v= 与内容哈希一致」；随后再跑只读 `node scripts/check-versions.mjs` 也为 **exit 0**。当前 `styles.css?v=60f430d2`、`app.js?v=01beeb03` |
| 2. 单元/契约测试 | `npm test`（`node --test --test-concurrency=1 "tests/*.test.mjs"`） | **0** | **tests 292 / pass 292 / fail 0 / cancelled 0 / skipped 0**，duration_ms = **7252.1644** |
| 3. 离线独立版构建 | `npm run standalone`（`node scripts/build-standalone.mjs`） | **0** | 输出 `dist/see-standalone.html`：**975,255 B**（952 KiB，上限 1,500,000 B）；`stationCount:100`、`linkOk:100`、`connected:0`、`candidateEdges:246`、`inlineProfiles:100`、`inlineFiles:103`；`selfCheck.ok: true`、`externalResources: []` |
| 4. 提交打包 | `npm run submission:pack`（`node scripts/submission-pack.mjs`） | **0** | 输出 `submit/see-submission.zip`：**7,378,960 B**，**15 个成员**（原始总字节 7,376,900 B）；同步更新 `docs/PACK_MANIFEST.md` |
| 5. 静态数据门禁复核 | `node scripts/validate.mjs`、`node scripts/apply-profile-fields.mjs --audit` | **0 / 0** | 契约校验通过：100 站（indexed 100 / connected 0）；档案体检 100 份、296 字段全部通过 |

### 2.1 dist 产物哈希与可复现性（关键）

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `dist/see-standalone.html`（流水线产出） | 975,255 | `c95ea18fe40f6b528bc1379d05ece531891bfabb7d9d9b11cc494216a91f7d9c` |
| 同一冻结 `public/` 在仓库外临时目录独立重建的 `see-standalone.html` | 975,255 | `c95ea18fe40f6b528bc1379d05ece531891bfabb7d9d9b11cc494216a91f7d9c` |

- **结论：`distMatchesFresh = true`**——仓库 `dist/see-standalone.html` 与冻结 `public/` 逐字节可复现，不存在「打包后又改源码导致的 dist 滞后」。

### 2.2 提交 ZIP 完整性与 PACK_MANIFEST 一致性

- `submit/see-submission.zip`：**7,378,960 B**，mtime `2026/12/24 18:48:35`，SHA-256：
  `e3352ca68b6b3dcd704d9f8c670438a93f594ee88a55a75ae15f059afaead474`
- 与 `docs/PACK_MANIFEST.md` 核对：`PACK_MANIFEST.md` 中记录的 ZIP SHA-256 与磁盘实际文件 **完全一致**（`zipMatchesPackManifest: true`），成员行数 **15** 与实际一致。
- Python 标准库 `zipfile` 交叉校验（独立实现，非打包脚本自检）：
  - `ZipFile.testzip()` 返回 **`None`**（15 个成员的 CRC32 与解压数据全部校验通过，历史上的 ZIP local header 多写 `u16(0)` 错位问题未复现）；
  - 逐个读取 ZIP 内成员字节计算 SHA-256，与磁盘原文件对比：`mismatch_vs_disk: []`（**15/15 完全一致**）。

### 2.3 提交 ZIP 成员明细（15/15）

| # | 成员路径 | 字节数 | SHA-256 |
|---:|---|---:|---|
| 1 | `.screenshots/final/01-hero.png` | 1538170 | `83db422b121978c624dfc0596fdba11d7d7a2ca9ef58b1ccdb1fb3b9497a9725` |
| 2 | `.screenshots/final/02-orbit-map.png` | 1481302 | `2ace62561521bc1c9987a4f05761ac76ffd7b33399cfcf0f3cf5fd14ff6c3bf7` |
| 3 | `.screenshots/final/03-relation-view.png` | 1650312 | `9d328dcc9f80d0ffab6ac28a868144f2bfa6e8fd58934efc7843cab0ae0e4559` |
| 4 | `.screenshots/final/04-compare.png` | 227075 | `4e280b453dccb18d664b1ba9cf9a5e85fd8b769d4929c394e113c8e4762bce9a` |
| 5 | `.screenshots/final/05-correction.png` | 447213 | `c1ed1e947f1a058b01067668a3718621b611f2a365b2ba8b33d0c31d40302127` |
| 6 | `.screenshots/final/06-mobile-hero.png` | 546102 | `437c8aa1257e02a155515f199fbdd5d8f6a22cd11c29ba3a8e4f6882da139cee` |
| 7 | `.screenshots/final/07-mobile-relation.png` | 449329 | `b47adb539858aaf0880a872b7e2db0338ce7ac2043b020d7212c76f047bf9623` |
| 8 | `dist/see-standalone.html` | 975255 | `c95ea18fe40f6b528bc1379d05ece531891bfabb7d9d9b11cc494216a91f7d9c` |
| 9 | `docs/SUBMISSION_CHECKLIST.md` | 7617 | `aae670c5a879029f5fd4d38592c762df3bf66f41238679b5445de9862b5adffe` |
| 10 | `docs/SUBMISSION_FINAL.md` | 2884 | `cabe9e4d0eddf473247998a9fcc2a55b791240c232778ad714ecb76e92790c60` |
| 11 | `docs/SUBMISSION_FORM_COPY.md` | 3574 | `d28652f784b6f0774a23cca2db0258e4045ccb39d2dc06f9dbcaa68c7b3ce452` |
| 12 | `docs/SUBMISSION_POST_V2.md` | 11261 | `f27aabdb5286471c704e22b2a21566c850951b198a39c5681f9a974195fc0276` |
| 13 | `docs/SUBMISSION_POST.md` | 7367 | `292362db3f2a81d49595063ba7222757347c694184758ce64d13b4af02575fbe` |
| 14 | `docs/SUBMISSION_READY.md` | 15103 | `9a3e087a0e2f577315d1373e98a6ed0ebf7c289a3cbb60335cfd8ca0c0c5538c` |
| 15 | `docs/SUBMISSION_V2.md` | 14336 | `f9ba3e0eaf37c6e36f7e62e1944e45cf86566aab41805aaeb9aef6e325ea7471` |

---

## 3. 生成的部署 Manifest

- **落盘路径**：`dist/deploy-final2-manifest.json`（绝对路径 `C:\Users\35436\Desktop\代码\SEE\dist\deploy-final2-manifest.json`）
- **为什么放在 `dist/` 而不是 `public/` 或 `docs/`**：放在 `public/` 会改变线上部署源的文件数与聚合哈希（128 会变成 129）；放在 `docs/` 若命名为 `SUBMISSION_*` 还会混入提交 ZIP。放在 `dist/` 既方便部署负责人直接读取，又完全不污染 `public/` 与提交包成员（`submission-pack` 只收固定模式的 `SUBMISSION_*.md`）。

| Manifest 属性 | 值 |
| --- | --- |
| 文件自身 SHA-256 | `0554174d488068074e0761142157e2baf39249ef1d6396c68a2637788019d3df` |
| `count`（文件数） | **128** |
| `bytes`（总字节数） | **4,547,126 B** |
| `agg`（聚合 SHA-256） | `91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8` |
| `siteUrl` / `siteId` | `https://37ric3wm347dgeuvcxc.traesite.cn/` / `37ric3wm347dgeuvcxc` |
| 生成时间 `generatedAtLocal` | `2026/12/24 18:48:55`（ISO：`2026-12-24T10:48:55.772Z`） |
| 行数组字段 | `rows: [{ "p": "<POSIX相对路径>", "n": <字节数>, "h": "<64位小写SHA-256>" }]`，共 128 行 |

聚合算法（与文档第 5 节内嵌校验代码一致）：按 `p`（POSIX 相对路径）JS 默认字典序排序，拼接 ``<sha256>  <相对路径>``（两空格分隔）后每一行，以换行符 `\n` 连接（末尾无换行），对整体 UTF-8 字符串取 SHA-256。

**兼容性**：该 JSON 结构与 `docs/DEPLOY_RECHECK.md` §5.9-D 内嵌的 `verify-online.mjs` 完全兼容（其读取 `manifest.rows` 中的 `p`、`n`、`h`）。验收命令（只读，本轮已按同算法全量实跑核对）：

```powershell
node verify-online.mjs "C:\Users\35436\Desktop\代码\SEE\dist\deploy-final2-manifest.json" --origin=https://37ric3wm347dgeuvcxc.traesite.cn
```

---

## 4. siteUrl / canonical / og 与线上只读比对结果

### 4.1 siteUrl 与本地 meta

- `config/site.json`：`siteUrl = "https://37ric3wm347dgeuvcxc.traesite.cn/"`（与任务指定线上地址逐字一致），`officialTrack = null`。
- 本地 `public/index.html`：`title` 为 `SEE · ARCHIPELAGO`；canonical 计数 **1**、og:url 计数 **1**；og:image 为 `<meta property="og:image" content="https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png">`。

### 4.2 线上只读复核（本任务未部署，仅核查现状）

比对时刻 **2026/12/24 18:49:14**，请求带 `?recheck=` 时间戳防缓存，方法为逐文件拉取线上字节计算 SHA-256 与 manifest 比对：

| 核查项 | 线上实测结果 | 对比结论 |
| --- | --- | --- |
| 线上首页 `GET /` | HTTP 200，17,759 B，SHA-256 `9ac354a002f51e250495300851acccda78b018199e88dd28b0c63138b9c78eba`，Cache-Control `private, no-store` | **与本地 index.html 逐字节一致** |
| 线上 canonical 标签 | `<link rel="canonical" href="https://37ric3wm347dgeuvcxc.traesite.cn/">` | 已在线上生效，指向指定线上地址 |
| 线上 og:url 标签 | `<meta property="og:url" content="https://37ric3wm347dgeuvcxc.traesite.cn/">` | 已在线上生效 |
| 线上 `app.js` | HTTP 200，120,913 B，SHA-256 `61a05453137bd0f97f6f0dca5cc8f346910a80660a61920d85886597eebb18c8` | **与本地 app.js 逐字节一致**（两边 `?v=01beeb03`） |
| 线上 `GET /index.html` | HTTP 200，SHA-256 `9ac354a002f51e250495300851acccda78b018199e88dd28b0c63138b9c78eba` | 与首页及本地一致（无 CDN 路径分叉） |
| **全量 128 文件线上核对** | HTTP 200 = **128/128**；SHA-256 匹配 = **128/128**；`badList = []` | ✅ **全部一致** |
| **线上 128 文件聚合 SHA-256** | `91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8` | ✅ **与 manifest `agg` 完全相同（`matchesManifestAgg = true`）** |

> 结论：截至 2026/12/24 18:49:14，线上站点 `https://37ric3wm347dgeuvcxc.traesite.cn/` 的部署源文件已与本地冻结 manifest 对齐，无需为「线上文件版本落后」重复部署。**若此后其他并行线再次修改 `public/` 并触发新部署，线上就会偏离本 manifest**，届时以本 manifest 或最新停写后 manifest 复核为准。

> 口径提醒：本节验证的是「静态文件字节级一致性 + meta 已生效 + 单元/契约门禁通过」。本任务未重新运行浏览器交互 smoke；如需对当前线上做功能级终验（关系视图 246 边、KPI 6、F12 红错等），可直接运行 `docs/DEPLOY_RECHECK.md` §5.9-C 内嵌的 `smoke-browser.mjs https://37ric3wm347dgeuvcxc.traesite.cn/`（注意其中包含对论坛 CORS 的 Log 红错严格判定，用法与豁免口径见其文档说明）。

---

## 5. 冻结 Manifest 全量清单（128/128 文件）

以下是 `dist/deploy-final2-manifest.json` 中全部 `rows` 的可读副本（共 128 行，与文件内容一致）。附一键从当前仓库 `public/` 复算 `agg` 并比对的只读脚本：

```javascript
// 用法：在仓库根目录执行 node verify-public.mjs（临时文件名自取），预期输出 MATCH 且 exit 0
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
const root = path.resolve("public");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(root);
const rows = files.map((f) => ({ p: path.relative(root, f).replace(/\\/g, "/"), h: sha(readFileSync(f)) })).sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
const agg = sha(rows.map((r) => r.h + "  " + r.p).join("\n"));
const expect = "91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8";
console.log(agg === expect ? "MATCH " + agg : "MISMATCH got=" + agg + " expect=" + expect);
process.exit(agg === expect ? 0 : 1);
```

| 相对路径 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `app.js` | 120,913 | `61a05453137bd0f97f6f0dca5cc8f346910a80660a61920d85886597eebb18c8` |
| `assets/og-cover.png` | 281,259 | `a3c011a3f296c044f4e6d13a2b0ff37473cd669d78f1d5e7700f79206f194180` |
| `data/corrections.json` | 786 | `54899559862c30e95136c7d2c6914ca77dd8ad244d294f835951963ddf4f375f` |
| `data/diff-inline.js` | 19,812 | `35c3830eba85ffe967ecfa555ee8f6bedcf9612c4c28d29cc4dd9e6e52d83904` |
| `data/diff.json` | 1,734,027 | `bae5ef7761f18231c80e1a5cb086fff43c4c042b798906ce818d646ca44501dd` |
| `data/github-works.json` | 403 | `6c5b7492eb089a4294ea37dbb7e506642f4f89bf68a28d9a62ad329fc2e3ec44` |
| `data/patrol-history.json` | 45,847 | `0d314526648f06cba312de5c4885454c0cc474ad9dd0f54c30ae18a58ee16cca` |
| `data/preview.json` | 32,432 | `2c8f7738d49dda234d2616497df6ac24ba39a5901c493e2e1001bed89c18b82c` |
| `data/profiles/topic-604812.json` | 28,273 | `f6ed476982b7b33a000cdfe044194e2ea76312dbeb1f841444f57d3fbe53eab5` |
| `data/profiles/topic-613848.json` | 31,678 | `687c1492723abb9256e43b4c9bdd2d2a340d5cc59945f7b038cae6d119c3bacd` |
| `data/profiles/topic-613929.json` | 22,147 | `e8424f304ce5d4570ad9a957e4d7eded74a5f31d60d91e4c50c0b382ca4ab39c` |
| `data/profiles/topic-614667.json` | 24,292 | `d2dc2862af2e9ba30cd08495dbde567699c4698e44fee2e94a799aa29826187b` |
| `data/profiles/topic-615433.json` | 10,450 | `9d79113c71f2529e271f4af2054638720e8d7f1f2917cebd8cabe688561f6867` |
| `data/profiles/topic-615547.json` | 24,695 | `41e3d5134ee9f7f97c1221e36dbaec94bd85027d3a9c3d95e094cb9557bbd1c4` |
| `data/profiles/topic-616447.json` | 21,415 | `1328ae3b11b558d8c21c95a0eaee21f5ae94f2f5ac3209d5b92babfa4216837c` |
| `data/profiles/topic-616505.json` | 18,168 | `d15a752783f1cc1de4abf0227d5a8358b22cc98a9f97e2b36e4996cd3101996b` |
| `data/profiles/topic-616655.json` | 10,076 | `7bae6d0ebb8cb0f854615665606243819c7cd6da86f4a9c5ae20a556de4dd90f` |
| `data/profiles/topic-616917.json` | 29,954 | `65989445b72acfda123bbcd8bae4846445bca7a2685b9ee93dc10821ea849dc0` |
| `data/profiles/topic-616983.json` | 22,392 | `64cf5f33da25dd563aef0594829f6e694f762a4e6411027a16026efd489000e0` |
| `data/profiles/topic-616984.json` | 21,556 | `436993eda60d7b38455a2a2f1df6726028eedbd336a86cbd76424a498bb2d3b1` |
| `data/profiles/topic-616996.json` | 1,705 | `23651839d4790fb26f642d8b3c75ebd3fd7d6208b07ccb6941f09e66b12ee5bf` |
| `data/profiles/topic-616997.json` | 15,927 | `fd41bcaae081e3a9c03b0ca6e935c75f84ddd18aea4cee73ccd46db31a890d96` |
| `data/profiles/topic-616998.json` | 11,027 | `ef1cb8d4e3d680137e02f5af3d0fa98ddac616878c76061031f1c4d3b63cb90f` |
| `data/profiles/topic-617000.json` | 11,996 | `e16e1708ef7f1d06954695650f76a52c49221839c03041ab62cd6b8e86d422dd` |
| `data/profiles/topic-617001.json` | 11,433 | `a13e38a9e083430acaac03abe57302e43b571d7315ed6f61fa826c5790a5f6f2` |
| `data/profiles/topic-617002.json` | 11,442 | `163cfd53b3398cfaae0b6001f2fc6256cd1ccfffdae7e575d1de5b9395e99f1d` |
| `data/profiles/topic-617005.json` | 9,361 | `5fb92fe74d6d9095a2fbd4b88dbfb6cb81d46af3cade37cd07c428cb5607e665` |
| `data/profiles/topic-617006.json` | 13,354 | `76aabb5be39a7112f2e35dfb74d4fc6bfff96d0bbdfc0ee094e7e55aad3e25b8` |
| `data/profiles/topic-617008.json` | 5,539 | `cb6643df61f7c50f8df799ee3d097913bb7629d45f4a447ac56642088e12f5d1` |
| `data/profiles/topic-617009.json` | 10,609 | `802e8d1818cafd942d175873e334fbce1b32c1dc88edee85386cf63ea8c676b3` |
| `data/profiles/topic-617010.json` | 7,258 | `b049a75c113d3883b69e203db02479fcf75bf91c68cf9f4ac1df2d42f2739bcd` |
| `data/profiles/topic-617015.json` | 10,366 | `e375189734a8e6d9d43e553bb768b07b70362457019e9fe6f41886f3afbf93e8` |
| `data/profiles/topic-617017.json` | 9,506 | `477c6f7af5b57b287f018300d279ef6600cc799d5c01b3faa0dbaae371d1555c` |
| `data/profiles/topic-617021.json` | 12,673 | `ec10378a6d6806b11eec917db0a4bc0281f198b338708fface80017fe7a74824` |
| `data/profiles/topic-617022.json` | 7,517 | `d3ed1e497af641ea5e67bed58cf356b115f4f8b98be9f1ccb711090d68f2ac80` |
| `data/profiles/topic-617024.json` | 8,447 | `902bd1c8a0495e08f15400d74df39c393fd2909f32003ea51e777f09b81683b5` |
| `data/profiles/topic-617025.json` | 13,012 | `00660c38dfc87de70b1170f36d448036ed247ad2a5a3e8db1d2fffd4417bc956` |
| `data/profiles/topic-617037.json` | 15,012 | `7ce19e7ca46470d871a8fa52b7173ccd1f251ecc271b2ddc79ec520b4c64a668` |
| `data/profiles/topic-617038.json` | 13,806 | `c7f26a06c7dd5e04012763789c2892c49ffe7e36c17ba6a2483dc3d849a8da1c` |
| `data/profiles/topic-617039.json` | 20,547 | `c8f9557eb9278c0f14c073fc1b1ee45aa55b1eb625dcac9aa29cc8a9b353fae2` |
| `data/profiles/topic-617040.json` | 5,617 | `113e8094239b02014f7bb996237aa326ddfb1f2272a2108987957ce4ea0debbf` |
| `data/profiles/topic-617041.json` | 8,008 | `1ff7cfccfd67ed76a190a116cd21b8e521d822864c6ae461604a6a57e06efc71` |
| `data/profiles/topic-617042.json` | 13,548 | `114ea84a505fa0da2dd7b1fc54e35e38897c69e95ba0341b03d0c1b9f7715f07` |
| `data/profiles/topic-617043.json` | 16,094 | `934ff174a813544785f87dc7099cf714b25727e2653de171c877f1ad9b8bf9ff` |
| `data/profiles/topic-617044.json` | 13,197 | `86d6158bd24df65993e3cc3cd29cb1309e06a3973beba8d30e8b2c12a02b60d0` |
| `data/profiles/topic-617045.json` | 7,191 | `3e1acfa12ffaa41c10391abdf989341a380fbf3364e10dea4902e7edc0845ca1` |
| `data/profiles/topic-617046.json` | 13,492 | `94a5f0d39013233ae525fdfebb269234362530523e88338982712959656f7bc8` |
| `data/profiles/topic-617048.json` | 13,790 | `bacee37a739827ffb5fe4b76df56143abbedde6eca161786219e07acecd964a0` |
| `data/profiles/topic-617050.json` | 22,382 | `df7fa7454e749781ec60a439a91487d6f6c370814729f70be4baf7344d94ad1c` |
| `data/profiles/topic-617052.json` | 10,936 | `606da048ea405deb469b5a3e4c224fa7aacff85fe9ce90b0518db4dd81d3525a` |
| `data/profiles/topic-617054.json` | 14,904 | `230c08bd30347e91a1f0ec7e17bee16d10b6677cf73706fd52dc307ee8d15681` |
| `data/profiles/topic-617056.json` | 3,402 | `ee10f4f013b4164a1d1d477174be6af4a06adbbe7f8100f4cdd5789684c3d016` |
| `data/profiles/topic-617061.json` | 27,101 | `35db79c595ad0d569315c34f3c44c54e3d7bbab4f1aae7a3c1c9b9e7ff89e069` |
| `data/profiles/topic-617064.json` | 13,729 | `098736f74dbf8e95cc444497372e9e78856d8a40297f992537e8d6939be56fd7` |
| `data/profiles/topic-617065.json` | 13,146 | `9234342789bbac35e9328205d835838384ceda2c7c5d673e960b0835d1151e6b` |
| `data/profiles/topic-617069.json` | 22,295 | `6b9317a369f5b294e768aa689f729e2e2f8b66e20393eebb0d9855949a99581c` |
| `data/profiles/topic-617077.json` | 19,278 | `aaf88d1a80ff12a3af68f52fc0da8ecb4556dc3f4692aef7abd73f4eeafabdbc` |
| `data/profiles/topic-617078.json` | 15,354 | `a175e1bc111a8d2cdd7c76d08cf5bc25442fd783eb712380f2b245e3a87a9740` |
| `data/profiles/topic-617081.json` | 9,555 | `ce036bfb8ed9d45da4692341bfdb6965be5a088db6d12ecc8c4eaf53c9f66f02` |
| `data/profiles/topic-617082.json` | 11,148 | `1bcb747a9bbf090541fd428d0d1bf2d4562be48cc163d0ea2fcd47b15d0f94c9` |
| `data/profiles/topic-617088.json` | 29,715 | `f7e434204864d59afd28781746b886b947d59604eee0c1df929c6771ec88ed30` |
| `data/profiles/topic-617092.json` | 15,702 | `3ea95908871c168a0da71fc5c087e4656919de15a677aa82b35bd293c635beb7` |
| `data/profiles/topic-617093.json` | 23,467 | `496a546130b88651a9a9c82bdc3bbdd39b39f877b3d6cc1cab1addff0f676d60` |
| `data/profiles/topic-617095.json` | 12,084 | `69e51b03c470d67e4cdf8d3a1550857018f2f743b1307e9dd51177032a8335cf` |
| `data/profiles/topic-617102.json` | 12,081 | `b8dcceb98275d5ca1b24b6bcffd778da998b5de9a04dd88473ffb2e65e6bdc92` |
| `data/profiles/topic-617103.json` | 10,755 | `ac457d8f794799643fd6368ee2167dbae726653e736fd405731d70c4c7d0f550` |
| `data/profiles/topic-617107.json` | 9,480 | `6bf38b87af78ed5e8b501b5765a3652b448e8ad002527d00c4bedb656c3c4d32` |
| `data/profiles/topic-617434.json` | 8,150 | `83a22dd660e22ac675524e1d9950c98b2aecc9fc4c3738f4085dd1d4a26bb2d2` |
| `data/profiles/topic-617436.json` | 8,849 | `b3a65b70f16e78c6b645236c558f332798ff4e7cb5257388e1877f4c263bbc63` |
| `data/profiles/topic-617437.json` | 6,916 | `81b91f702efb6b6a7af62c6d48fbe1c6666ea7b4425369299688ab51cb8dfc24` |
| `data/profiles/topic-617438.json` | 10,129 | `d314e5be642d3c678d2e6d9645ca0acadc5fe3d4b4b8f4fae2d485d318961978` |
| `data/profiles/topic-617439.json` | 10,539 | `6ab5b1de31afda82d9b0ae1be7cc81e0bbef8c03a515a5260e01ff922c5c6d57` |
| `data/profiles/topic-617440.json` | 12,369 | `22539e6d00ec32edefaa73ae11c43390fdfd2b8e8a247ca46207700434726f12` |
| `data/profiles/topic-617441.json` | 7,913 | `5d5f9ecdedc97da313c84618757ba79c49e3a6c45a74bcbaf4f5311d2ab35fd4` |
| `data/profiles/topic-617442.json` | 31,071 | `91a373e6d2d27fce2513d06d70bfe0b1abb080e578adadc8b58077e5b1d7c200` |
| `data/profiles/topic-617443.json` | 9,999 | `77704ddaac4924bc7953bf4ca6c90aceba450d621411ef1d4f502b15056fa40b` |
| `data/profiles/topic-617446.json` | 5,429 | `e72058d491818b3e00c4f3e8a26948e526b89b60b431bf01bb8c6a2bde61279c` |
| `data/profiles/topic-617447.json` | 3,946 | `dd186e7acb53ffa4535e0ee8a672a08e7bce4d84bc9cb49347b4923aad7d0c71` |
| `data/profiles/topic-617448.json` | 7,826 | `de6bec7bbe4edd846e1188f126915f0ae968076f6851daea3784c7364f0fb26a` |
| `data/profiles/topic-617450.json` | 10,971 | `6fbe4e46ff308499c5933b793185b9e172a1e388758cd4e222c18c6c80c734d4` |
| `data/profiles/topic-617451.json` | 6,847 | `d86050485b0a66c8ec05308844eaeb3ac79dfdbd2a1d89ff96081982c1d1b492` |
| `data/profiles/topic-617453.json` | 8,998 | `fb234d2394240488ca1af472d7666d9d9945557a9ff2b951e685296cbe4bd463` |
| `data/profiles/topic-617455.json` | 8,982 | `4dd2b6fc3cf48924940f608e97736c2d1631248e9cee98a71e749b2abadb985d` |
| `data/profiles/topic-617456.json` | 9,577 | `25fe7d955aceb9e7998b8cbbd2aead47be55be273cfb9b1cefd308bc6ed5f1e1` |
| `data/profiles/topic-617458.json` | 6,323 | `0d721743e1c1f81277452c04f24cbfbf2ffb4127f418ca51adcd33b3c0d4d984` |
| `data/profiles/topic-617459.json` | 16,963 | `74a62ce711823da35573914c6b4320331189d44ad6a1ac18eac68302eb24e95c` |
| `data/profiles/topic-617463.json` | 15,777 | `afa02337a697260c75bca2f133cb32dee753aa751b889b634c8310035afb047e` |
| `data/profiles/topic-617465.json` | 8,043 | `cd91679910478d6a5ff80500c7926f9df371184a1ee29169ddff50a2dac15f54` |
| `data/profiles/topic-617466.json` | 9,600 | `55bb24be08b56c644f44231ee40be1251f66a039d3b39053abe5d155fd3fd71c` |
| `data/profiles/topic-617469.json` | 8,100 | `3863102df3febd892f60c7a5fff241ce87540f8c989f1e0255ccf39ac69fd6a7` |
| `data/profiles/topic-617470.json` | 2,955 | `aff12aefc322a668bede1ed04a8b08b32c37bd3a43f12e999dc4b33722eadb42` |
| `data/profiles/topic-617472.json` | 10,212 | `708290e306d1b3259244c324ea35024d2a6fb925940ec91fa31b724e15ee3ce7` |
| `data/profiles/topic-617473.json` | 17,199 | `31551086f776530cb40e73fa0e4825ea7313a8392cc2a3089830b2a92d18e302` |
| `data/profiles/topic-617474.json` | 17,595 | `49f421907d0d9cfcddcc681c05e0109742dc7fe1a0af63bc8ef1b55a44e0ba64` |
| `data/profiles/topic-617475.json` | 10,311 | `800a94379aac41f556c2c700a26054fa6da3e97fe8004657c66daf424695e927` |
| `data/profiles/topic-617485.json` | 11,033 | `558d581261e058adea945413958fe05b066cea95b052627027ce785ce6550e31` |
| `data/profiles/topic-617487.json` | 16,135 | `c5698bc6e4cab60c10a9fc908ba251a3cb2a32240062f4ec3d3273ede9663703` |
| `data/profiles/topic-617488.json` | 10,139 | `5107139839388476bc3afda89e5485e76dfbe2448ed8266e60c91f5f3edbd9fc` |
| `data/profiles/topic-617489.json` | 8,143 | `25da0d2ccbad75b78bdbf413baeb315683bdf27af9ffeb4a17f2a6cc4360c3bc` |
| `data/profiles/topic-617491.json` | 37,388 | `3e0bd7763bc46093b66950ae9c25fd0f16b2bf145e837d4293e9dc3ea0e5ec30` |
| `data/profiles/topic-617492.json` | 7,480 | `4cf01ef9be8e2f48e0200aa1a52a1a066431b7b72d5bfffc8a94b41edff3f979` |
| `data/profiles/topic-617494.json` | 27,530 | `9ece981b237290c940cc22049df1463dad44f329120591f23211fff92b1a443f` |
| `data/profiles/topic-617496.json` | 5,298 | `86c1029010f17b356a9b7be0836eca2947c771909b29110c1bde5bb616ee3fd4` |
| `data/profiles/topic-617497.json` | 14,194 | `036399cfa631ab7a72eaba7f0f33d8a7328297502d51916bb5d97e0ed9e36bea` |
| `data/profiles/topic-617498.json` | 7,214 | `0db4936b6859183c9b2ab096405eaad7af4f4750f9558f07c7913f3457cff4ad` |
| `data/profiles/topic-617499.json` | 7,888 | `10aca682a29eff533e35b4e5ae0c33bddf96177695d3a0ff613e12b452413fc1` |
| `data/profiles/topic-617500.json` | 8,889 | `eb6dd7ee5dcfde375ef9e934efec508e220f38e4de3dc0af957e51d7ff88105f` |
| `data/profiles/topic-617508.json` | 16,913 | `27c980a7a8e79a62cc01623a203ba2406de3ab18ab7d47b62796721908cbb395` |
| `data/relations.json` | 171,755 | `e66419d5a59d0ff1e9455c15b3c8a6e701d76e5aceb40b31389f68edb54cad58` |
| `data/stations-bootstrap.js` | 172,739 | `df72546bbfaea4a5d022838841603f3d6a92a6cbccd201621da5b49e0f29a46f` |
| `data/stations-inline.js` | 172,743 | `08cf4458f7710fe299252e5dbfea382931f9b39fe7ebff88f1d96a8193bcb67b` |
| `data/stations.json` | 172,713 | `4e7e0542b04fd0ca19caa467932c9e63cab41351bf36a04578ceca52f46cd803` |
| `index.html` | 17,759 | `9ac354a002f51e250495300851acccda78b018199e88dd28b0c63138b9c78eba` |
| `lib/blindbox.js` | 2,330 | `5070158242751de6b8d89c55891ebb2410c667dcb6369e65b9f9ab4075f0aff0` |
| `lib/compare.js` | 4,517 | `63d37e1d714ad6edd6ff832a88206627a8d3c59456c4c95b4c14cbd7df5fb491` |
| `lib/gate.js` | 1,926 | `13937fca4f1d73328aedf5056ec0a9bf6b8ef181cf3870ed4c0c7b9d46f810b0` |
| `lib/graph-stats.js` | 3,544 | `b3fcd2c5c3bdc6407a333d2d678dd43772e233c9260a27664d74b5d12545ba4c` |
| `lib/highlight.js` | 3,647 | `e8db4fa0acd67d1ac3177a18f517730f53614f39574e70bf28a9307b00a87fd6` |
| `lib/intake.js` | 8,844 | `163da0f174dfec742e45b4d124af1ffdff5d5ecb4974dba9cd415ed33e4c97bc` |
| `lib/map-interact.js` | 7,305 | `efae174b246f0d24a4bc5dfa95beced1483cbd9179275d7e62bd41f3b0d0e5ee` |
| `lib/map-layout.js` | 7,714 | `6fcf1e53ad7a55c7350b3b70f2abaa592f5418b067d77628e8c0cc4557a14b65` |
| `lib/map-scene.js` | 36,548 | `254baa470215e1b5afaefaf9feae113206ea054a99cd16727ac3d2cd7eaf1e4e` |
| `lib/route.js` | 2,651 | `3c40b488eb9cfe46c6849fbe7c878b4b81cb46221fb732a5e2793f0aa7839a7c` |
| `lib/search.js` | 7,641 | `018c7b638d77d03c6b38ffab6e690525da8d6e54b4de2eee1c5118fa511bd5de` |
| `motion.js` | 33,870 | `f898a9aceabdb5d84fc2457a504f465be8b3624bd48d22ea9b2df3b81af2e927` |
| `styles-immersive.css` | 29,850 | `057aa70ca4526b2c841585d7ad66a1e0fc081c6bf08686a8845b564c38ea6875` |
| `styles-legibility.css` | 5,217 | `cbc257d6bba461f67ab7eb2b286683295c9e33ea2257e9e69f6b3f43dd4fe617` |
| `styles.css` | 105,417 | `e246a68196d105c8bc318958456909b3ac31819519d3607e51592dd951d1ba7f` |
