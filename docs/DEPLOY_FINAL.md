# SEE 部署前终检报告（DEPLOY_FINAL）

- 终检时间：2026-12-24 00:11（本地时间；UTC 2026-12-23T16:11Z）
- 任务来源：`docs/tasks/deploy3.md`
- 终检对象：`C:\Users\35436\Desktop\代码\SEE\public\`（纯静态站点，25 个文件，约 1.46 MB）
- 终检方式：只读检查 + 本地临时 HTTP 服务（`127.0.0.1:8139`，`python -m http.server --directory public`）+ Playwright 1.48.2（Chromium headless）实测
- 本轮边界：**未修改 `public/` 下任何文件，未正式部署，未提交任何平台材料**
- 结论：**本地可部署性通过（READY-LOCAL）**。代码与静态资源可整包上线；上线前仍须由人确认 3 项外部配置：`siteUrl`、纠错渠道、演示视频/Session ID（见 §8、§9）。

---

## 1. 判定摘要

| 检查项 | 结果 | 说明 |
|---|---|---|
| 静态文件完整 | 通过 | `index.html` 引用的 5 个相对资源全部存在；`app.js` 运行时读取的 6 个 data JSON 全部存在；10 个 profile JSON 存在 |
| 相对路径 | 通过 | 全部为 `./` 或同目录相对引用，无根路径 `/xxx` 引用；支持根目录或子目录部署（子目录需带尾斜杠访问） |
| 无本地绝对路径 | 通过 | 25 个文件扫描：`file://`、`C:\`/`D:\`、`localhost`/`127.0.0.1`、`/Users/`、`AppData` 命中 0；54 处「桌面」命中全部为论坛正文/标题中的中文词（如「桌面管式炉」「桌面计划便签」），非路径 |
| 外部依赖 | 需知悉（不阻断） | 仅 2 类：`styles.css` 第 1 行 Google Fonts `@import`；数据中的原帖外链（`forum.trae.cn` 等）。字体不可达时回退系统字体，页面可用 |
| 自动化测试 | 部分通过 | `validate.mjs` 通过（59 站契约）；`map-layout` 2/2；`node --check` 4 个脚本通过；全量 66 项 65 通过 / 1 项测试运行器反序列化失败（非断言失败）；`npm test` 在本机 Node v22.23.4 下因 `--test-isolation=none` 参数直接报错（见 §5） |
| 浏览器实测（1440 宽） | 通过 | 首屏、轨道图、关系图、对照、纠错 5 条链路均无控制台错误/页面异常/失败请求；关系图 59 节点 147 边全部落在画布内 |
| 浏览器实测（390 / 375 宽） | 通过 | 390 与 375 均无横向溢出（`scrollWidth == innerWidth`）；关系图 540px 高正常渲染；无始终可见的 tooltip |
| 截图清单 | 已更新 | 新增 `.screenshots/final/` 7 张（00:11 生成），其余目录保留并标注用途/时效（见 §7） |
| 部署状态 | 未部署 | `config/site.json` 的 `siteUrl` 仍为空字符串；`data/connected.json` entries 为 `[]`；未生成任何公网链接 |

---

## 2. 静态文件完整性

### 2.1 `public/` 文件清单（终检时点，含 SHA-256 前 12 位）

| 文件 | 大小 (B) | SHA-256 前缀 | 作用 |
|---|---:|---|---|
| `index.html` | 14597 | `774cb14ff1fb` | 页面骨架、内联首屏回退文案、静态回退数据脚本 |
| `styles.css` | 66840 | `5d4888a9561d` | 全站样式（含 MAP V2 地图样式） |
| `app.js` | 84663 | `075db8d869d2` | 主逻辑（ES module）；渲染、对照、纠错下载、地图 |
| `lib/gate.js` | 1926 | `13937fca4f1d` | 访问/状态判定 |
| `lib/map-layout.js` | 6819 | `c2e5420de9a1` | 确定性力导向布局（轨道/关系图共用） |
| `lib/route.js` | 2651 | `3c40b488eb9c` | 路线生成 |
| `data/stations.json` | 99649 | `9f29dc0e8d1c` | 59 站主数据（`generatedAt 2026-12-23T14:46:43.262Z`） |
| `data/stations-inline.js` | 99679 | `0e6287fc40c4` | 首屏内联回退（与 stations.json 同步生成） |
| `data/stations-bootstrap.js` | 99675 | `c15736f7570e` | 首屏引导数据 |
| `data/relations.json` | 496247 | `a4eb7a577fab` | 关系图数据（`entries` 147 条，`algorithm tfidf-text-v1`） |
| `data/diff.json` | 441948 | `2814838272d8` | 快照差异（新增 1 / 变化 58 / 移除 1 / 状态变化 0） |
| `data/diff-inline.js` | 441974 | `b88c36bc93c0` | 差异内联回退 |
| `data/patrol-history.json` | 34369 | `2d04e6bc4bb2` | 巡检历史 |
| `data/preview.json` | 220 | `3b1beadd6b20` | 预览/降级状态 |
| `data/corrections.json` | 786 | `54899559862c` | 公开纠错配置（`configured:false`，`entries:0`） |
| `data/profiles/topic-*.json` × 10 | 3084–18400 | 见目录 | 10 站独立资料卡：616505 / 617037 / 617039 / 617040 / 617044 / 617045 / 617046 / 617056 / 617102 / 617107 |

> 说明：`data/profiles/` 仅部署 10/59 站资料卡。其余 49 站在读取详情时按 `app.js` 的候选路径回退（不阻塞页面、不产生首屏错误）；个别字段会显示「未说明」。这是已知内容缺口，见 §8 R4。

### 2.2 `index.html` 静态引用逐项核对

| 引用 | 类型 | 状态 |
|---|---|---|
| `styles.css` | 样式 | 存在 |
| `./` | 站内根链接 | 存在（指向 `index.html`） |
| `data/stations-inline.js` | 数据脚本 | 存在 |
| `data/stations-bootstrap.js` | 数据脚本 | 存在 |
| `data/diff-inline.js` | 数据脚本 | 存在 |
| `app.js` | ES module | 存在 |
| `data:...`（favicon `data:,`） | 内联 | 合法，无外链请求 |

`index.html` 已含 `meta description`、`og:title/description/type`、`twitter:card`、`theme-color`、`lang="zh-CN"`；无 `og:url`（因 `siteUrl` 未确定，属预期）。

### 2.3 运行时数据引用

`app.js` 显式读取的 `data/` 文件：`stations.json`、`diff.json`、`preview.json`、`relations.json`、`corrections.json`、`patrol-history.json`，全部存在。
资料卡按 `station.profilePath` 拼装 `./data/profiles/topic-<id>.json`，现有 10 份与 `config/site.json` 的 `profileTopicIds` 完全一致。

### 2.4 数据基线复核（与 `stations.json` / `corrections.json` 一致）

- `stats`: `{ total: 59, indexed: 59, connected: 0, linkOk: 59, linkBad: 0 }`，`degraded: false`
- `relations.stats`: `candidateLinks 177 / uniqueEdges 147 / evidenceEdges 147`，算法 `tfidf-text-v1`
- `diff.summary`: `added 1 / changed 58 / removed 1 / statusChanged 0`；关系差异 `added 10 / changed 25 / removed 11`
- `corrections.contact`: `configured:false, url:null, email:null`，`entries:0`
- `config/site.json`: `siteUrl:""`；`data/connected.json`: `[]`（`connected` 不虚报）

---

## 3. 相对路径核查

- `index.html`：6 个相对引用，全部不以 `/` 开头（`styles.css`、`./`、三个 `data/*.js`、`app.js`）。
- `styles.css`：仅 1 个 `url()`，为 Google Fonts `https://fonts.googleapis.com/css2?...`；无本地图片/字体路径依赖（图标、星点、节点均为 CSS/内联 SVG）。
- `app.js`：data 引用为 `./data/...`；资源路径统一 `./` 前缀，未出现 `fetch("/data/...")` 这类根绝对路径。
- 部署推论：可直接放在域名根目录；若放子目录（如 `https://host/see/`），须保证访问地址带尾斜杠，且 `config/site.json` 的 `siteUrl` 与之一致。

---

## 4. 本地绝对路径 / 敏感环境扫描

对 `public/` 全部 25 个文件逐行扫描 4 类模式：

| 模式 | 命中数 | 结论 |
|---|---:|---|
| `(?:^\|[^A-Za-z])[A-Za-z]:[\\/]`（盘符路径） | 0 | 通过 |
| `file://` | 0 | 通过 |
| `localhost` / `127.0.0.1` | 0 | 通过 |
| `/Users/`、`/home/`、`AppData`、`桌面`、`WorkBuddy` | 54（全部 `桌面`） | 误报：均为论坛帖子标题/正文中的中文名词（「桌面管式炉」「桌面计划便签」「常驻 Windows 桌面」等），位于 `diff.json`、`diff-inline.js`、`profiles/topic-*.json` 的数据内容中，非文件路径、非构建机信息 |

- 数据中的外链主机均为原帖/作者公开链接：`forum.trae.cn`（3629 次）、`trae-forum-cdn.trae.com.cn`（150）、`classcontrol.traesite.cn`（29）、`www.bilibili.com`（5）及其他少量（traesite.cn 子域、github.com、netlify.app）。无内网地址、无密钥、无统计/埋点脚本。
- 源文件与数据文件均为合法 UTF-8（Node 读取替换字符数 0），无 BOM 乱码风险。

---

## 5. 自动化测试结果

环境：Node v22.23.4（win32）。原始命令均在仓库根目录执行。

| 命令 | 结果 | 备注 |
|---|---|---|
| `node --check public/app.js`（及 `lib/gate.js`、`lib/map-layout.js`、`lib/route.js`） | 通过 | 4 个脚本语法均 OK |
| `node scripts/validate.mjs` | 通过 | 输出：`契约校验通过：59 站（indexed 59 / connected 0，降级 否）` |
| `node --test tests/map-layout.test.mjs` | 2/2 通过 | 布局确定性、边界约束（padding 内） |
| `node --test "tests/*.test.mjs"` | 66 项：65 通过 / 1 失败 | 失败项在 `tests/collect.test.mjs` 测试运行器层：`ERR_TEST_FAILURE: Unable to deserialize cloned data`（非断言失败）；该文件单独运行时 8/8 通过 |
| `npm test` | **无法运行** | 本机 Node v22.23.4 报 `node: bad option: --test-isolation=none`（脚本参数与 Node 版本不兼容，未修改脚本） |

结论：与站点可用性直接相关的校验（数据契约、地图布局、语法）全部通过；测试入口问题属仓库工程债，不阻断静态部署，但建议上线前修复 `npm test` 脚本或锁定 Node 版本，见 §8 R3。

---

## 6. 浏览器实测（终检轮）

测试脚本：`%TEMP%\see-deploy-test\final-check.mjs`，结果 JSON：`final-check.json`。服务：`http://127.0.0.1:8139/index.html`。

### 6.1 桌面端（1440×900，页面高 620 地图区）

| 流程 | 观测值 | 判定 |
|---|---|---|
| 首屏 hero | 标题正确；状态条 `59 站公开快照 · connected 0（尚未核验）`；总数 59；`59 / 59`；connected 0；快照时间 `2026/12/23 22:46:43`；差异条 `1新增0字段变化1移除0状态变化 · 关系新增 10 · 变化 25 · 移除 11`；发现卡 8 张 | 通过 |
| tooltip 回归（此前 P0：4 个提示常显） | 可见 tooltip 数 = **0** | 通过（`styles.css` 已追加 `.term-pop[hidden]{display:none !important}`） |
| 轨道图（默认视图） | 节点 59 个；容器 class `line-map orbit-islands`；高度 620；页面 `scrollWidth 1440 = innerWidth 1440` | 通过 |
| 关系图（切换视图） | 容器 class `line-map relation-islands`；节点 59；连线 147；越界节点 0；说明文案含「相似边 ≠ 合作、≠ 互相引用」；横向溢出 0 | 通过 |
| 对照 | 选项 59；选 2 站后表格 13 行；表格宽 799 < 容器 1138，容器 `overflow-x:auto`，页面无横向溢出 | 通过 |
| 纠错 | 选项 59；选中 616505 时步骤 ① 文案同步为「社会公益\|安家 …（616505）」；处理记录 0 条；下载文件名 `see-correction-616505-correction.json`，786 B，内容 `submission.state = "not-submitted"`、`contactConfigured=false` | 通过（未声称已提交） |
| 控制台/网络 | `console: []`、`pageErrors: []`、`badResponses: []`、`failedRequests: []` | 通过 |

### 6.2 移动端

| 视口 | 观测值 | 判定 |
|---|---|---|
| 390×844 首页 + 关系图 | 关系图 class `line-map relation-islands`，59 节点 / 147 边，地图高 540；`scrollWidth 390 = innerWidth 390` | 通过 |
| 375×812 探针 | `scrollWidth 375 = innerWidth 375`，`overflowX 0`，越界元素 `[]`，可见 tooltip 0 | 通过（此前 +24px 溢出已消除） |

### 6.3 截图产出（本轮到 `.screenshots/final/`，2026-12-24 00:11 生成）

| 文件 | 大小 | 内容 |
|---|---:|---|
| `01-hero.png` | 424 KB | 1440 桌面首屏（hero 文案、统计、差异条） |
| `02-orbit-map.png` | 558 KB | 轨道群岛视图（59 站、三层环、核心） |
| `03-relation-view.png` | 638 KB | 关系图视图（147 条候选边、图例、边界） |
| `04-compare.png` | 78 KB | 对照视图（13 行对照表） |
| `05-correction.png` | 41 KB | 纠错流程（选站、说明、下载按钮、未提交声明） |
| `06-mobile-hero.png` | 139 KB | 390 宽移动端首屏 |
| `07-mobile-relation.png` | 214 KB | 390 宽移动端关系图（540 高） |

---

## 7. 截图清单更新（全仓库）

| 目录 | 数量 | 生成时间 | 状态 / 用途 |
|---|---:|---|---|
| `.screenshots/final/` | 7 | 2026-12-24 00:11 | **最新、可作为提交材料主选**；覆盖桌面 5 条链路 + 移动端 2 张 |
| `.screenshots/map-v2/` | 6 | 2026-12-24 00:0x | 地图改版专项：`orbit-panel / orbit-hover / orbit-mobile / relation-panel / relation-hover / relation-mobile`；可作补充 |
| `.screenshots/deploy/` | 12（含 3 个 `.miora` 占位文件） | 2026-12-23 23:5x | 上一轮证据截图（`01-hero`、`01b-home-full`、`02-relation-view`、`02b-relation-panel`、`03-compare`、`04-correction`、`04b-correction-panel`、`05-mobile-hero`、`06-mobile-relation`、`07-mobile-compare`）；其中关系图/首页为旧版视觉，仅作历史留档 |
| `.screenshots/judge/` | 3 | 更早 | 旧问题留档（hero 报错、旧关系图、对照裁切），**不可用作提交材料** |
| `.screenshots/round2/` | 5 图 + 下载/日志 | 更早 | 旧轮次留档，仅作对比，不建议提交 |

建议提交（微信/平台要求 ≥3 张）：优先 `final/01-hero`、`final/02-orbit-map`、`final/03-relation-view`、`final/04-compare`、`final/05-correction`，移动端补 `final/06-mobile-hero`、`final/07-mobile-relation`。仍缺：**1–5 分钟演示视频、Session ID、正式部署链接（含 `siteUrl`）**，见 §9。

---

## 8. 风险与不阻断项

| 编号 | 级别 | 问题 | 现状 | 建议（本轮未执行） |
|---|---|---|---|---|
| R1 | 阻断上线 | `siteUrl` 为空、`connected` 为 0 | `config/site.json` `siteUrl:""`，`public/data/connected.json` `entries:[]`；前端不读取 `siteUrl` | 确定正式域名后在 `config/site.json` 填 `siteUrl` 并重跑 `refresh.mjs`；`patrol.mjs` 严格模式在无有效 `siteUrl` 时拒绝把候选提升为 `connected`（当前 0 属诚实状态，不可手动填数） |
| R2 | 中 | `styles.css` 第 1 行依赖 Google Fonts | 网络受限时字体请求失败，回退系统字体；终检本次无失败记录（字体请求未计入） | 如需境内稳定首屏，可后续改为本地字体或移除 `@import`；**本轮按任务要求未改 public/** |
| R3 | 中（工程债） | `npm test` 在当前 Node v22.23.4 报 `bad option: --test-isolation=none`；全量 `node --test` 65/66，`collect.test.mjs` 在并发运行时反序列化失败（单独跑 8/8） | 不影响静态站点运行 | 调整 `package.json` 的 test 脚本（去掉不兼容参数或固定 Node 版本），或排查 `collect.test.mjs` 的并发子进程输出 |
| R4 | 中 | 资料卡仅 10/59 站有独立 JSON | 其余 49 站走回退，无首屏阻塞，但个别字段显示「未说明」；若逐站点击详情可能触发 404（只在请求该 profile 时） | 补抓其余 49 站 profile，或在 UI 明示「资料卡覆盖 10/59」；提交前决定口径 |
| R5 | 高（合规口径） | 纠错渠道未配置 | `corrections.json` `configured:false`、`entries:0`；页面只能下载 JSON（`not-submitted`） | 提交材料与演示中不得声称「已提交/已受理」；如要真提交，需配置公开渠道（邮箱/表单）后重新生成并更新 `contactConfigured` |
| R6 | 低 | `index.html` 内联回退文案为静态值（如统计 59、时间 `2026/12/23 20:35`） | JS 正常启动后会被真实数据覆盖；纯无 JS 环境看到的是静态回退快照 | 可在下次数据刷新时同步回退文案，或接受其为「无 JS 兜底」 |
| R7 | 低 | 旧分享包 `.trae-html-share-packages/public/index.html.zip` 已过期（git 显示 modified，但内容早于地图改版） | 与当前 `public/` 不一致 | **不要分发该旧 zip**；如需离线包，从当前 `public/` 重新打包 |
| R8 | 低 | 工作区存在大量并行改动/未跟踪产物（`.tmp-*`、`.security/`、其他 docs/reports） | 属其他工作流产物 | 正式发布前由负责人决定哪些文件入库/清理；本轮只新增本文件 |
| R9 | 信息 | 数据中数量口径须与文档一致 | `candidateLinks 177`（候选对）与 `uniqueEdges 147`（去重边）不同；页面文案已写「147 条边」 | 材料中引用时注明「147 条去重候选边 / 177 条候选链接」 |
| R10 | 低 | 外链指向论坛原帖，可能随原帖状态变化 | 属「可回源」设计本意 | 演示/截图中避免承诺长期可达 |

---

## 9. 待确认（需人工提供，本轮无法代填）

| 项 | 当前值 | 需要谁确认 |
|---|---|---|
| 正式部署平台与 URL（`siteUrl`） | 未确定；`siteUrl:""` | 负责人 |
| 提交截止时间（精确到日/时） | 文档未给出，仍为「待确认」 | 负责人 |
| Session ID | 未生成/未提供 | 平台侧 |
| 演示视频（1–5 分钟） | 未录制（`docs/DEMO_SCRIPT.md` 仅有脚本） | 负责人 |
| 公开纠错渠道（邮箱或表单 URL） | 未配置 | 负责人/比赛方 |
| 其余 49 站资料卡是否补齐 | 未定 | 负责人 |
| 提交入口与材料格式（是否要求 PDF/网盘链接等） | 未确认 | 平台公告 |

---

## 10. 本轮未做的事（边界声明）

1. 未修改 `public/index.html`、`public/styles.css`、`public/app.js`、`public/lib/*`、`public/data/*` 任何字节（§2.1 为终检时点哈希，可用于复核）。
2. 未执行任何正式部署、未上传平台、未生成公网链接、未提交 Session ID。
3. 未补录数据、未修改 `config/site.json`、未配置纠错渠道。
4. 未修复 `npm test` 脚本与 `R2` 字体依赖（均涉及代码/配置改动，超出「只读终检」范围）。

---

## 11. 上线执行顺序（终检通过后的最短路径）

1. 负责人确定域名与部署方式（整包上传 `public/` 或静态托管）；子目录部署确保尾斜杠。
2. 在 `config/site.json` 填入 `siteUrl` → 重新执行数据刷新流程（`refresh.mjs`，勿单独跑 `patrol.mjs`）→ 确认 `data/connected.json` 仍为 0（除非有真实双向确认）。
3. 按 `docs/DEPLOY_CHECKLIST.md` 的 curl 循环逐项验证首页、`data/*.json`、`profiles/*.json`（应返回 200）与 `siteUrl` 可达性。
4. 用公网地址重拍或复核截图（至少首屏、关系图、对照/纠错各 1 张，加上移动端 1 张）。
5. 录制 1–5 分钟演示视频（按 `docs/DEMO_SCRIPT.md`），演示中如实说明「收录≠授权、候选关系≠合作、纠错仅下载 JSON」。
6. 按 `docs/SUBMISSION*.md` 与平台要求填表，Session ID 以平台页面实出为准。

---

## 12. 复现命令（供复核）

```bash
# 语法与数据契约
cd C:/Users/35436/Desktop/代码/SEE
node --check public/app.js
node --check public/lib/map-layout.js
node scripts/validate.mjs
node --test tests/map-layout.test.mjs

# 本地静态服务（只读）
python -m http.server 8139 --bind 127.0.0.1 --directory public

# 终检脚本（Playwright；路径在 %TEMP%\see-deploy-test\final-check.mjs）
node "C:/Users/35436/AppData/Local/Temp/see-deploy-test/final-check.mjs"
```

> 终检临时脚本与结果位于 `%TEMP%\see-deploy-test\`（`final-check.mjs`、`final-check.json`），属本机临时产物，不随仓库发布。终检期间启动的本地服务（端口 8139）已在本报告落盘后关闭。
