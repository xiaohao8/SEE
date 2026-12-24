# JUDGE_RECHECK · 7 条 P0 复验

- 复验时间：2026-12-24 18:04–18:16（UTC+8）。
- 复验对象：**当前本地构建**（`http://127.0.0.1:8124/`），并对照线上 `https://37ric3wm347dgeuvcxc.traesite.cn/` 做部署一致性核查。
- 快照：`index.html` 16,708 B `E3F5664329E9`（18:02:46，`app.js?v=c76d11c3`）；`app.js` 118,669 B `F3898C5E720A`（18:02:17）；`styles.css` 105,213 B `A294667397F3`（17:29:27，`?v=66424c71`）；`motion.js` 33,870 B `F898A9ACEABD`；`styles-immersive.css` 29,850 B `057AA70CA452`；`dist/see-standalone.html` 971,756 B `27C93360D6C5`（18:04:04）。
- 本轮只新增本文件与 `.screenshots/rc-*.png`，未改代码。

## 0. 结论

**新分：61 / 100（较 JUDGE_FINAL 的 58 分 +3）。3 条 P0 已修，4 条 P0 仍在。**

- **已修**：P0-1 关系视图、P0-2 数据屏 console 报错、P0-6 GitHub 同源。
- **剩余**：P0-3 对照不可选、P0-4 档案对比度、P0-5 首屏数字、P0-7 部署一致性。
- 分差说明：只看本地构建 **65**（部署项按 dist 自洽给 8/10）；只看线上链接 **55**（关系视图与 console 都是坏的）；综合 **61**。

| # | 复验项 | 结果 | 关键实测 |
| ---: | --- | --- | --- |
| 1 | 关系视图 246 | ✅ 通过 | 点击后 `relation-islands`、`.relation-link` **246**、caption "246 条候选边 · 1 个连通分量 · 0 站无候选边"；切回轨道 **135** 条主线 |
| 2 | console 0 | ✅ 通过 | `visual-check` 无异常；CDP 捕获 console.error / 未捕获异常 **0**；网络 ≥400 响应 **0**；`npm test` 292/292 |
| 3 | 对照可选 2 站 | ❌ 未通过 | `#compare-panel` = false；可见 `select` **0**、`checkbox` **0**；页面只有"换乘"二字；`app.js` 的 compare 代码（1497–1961）继续空转 |
| 4 | 对比度 | ❌ 未通过 | 档案值 `rgb(36,50,58)` on `rgba(15,20,28,.96)` = **1.40:1**，12 px；小标题 `rgb(35,39,43)` = **1.23:1** |
| 5 | 首屏数字 | ❌ 未通过 | 四数字 **100 / 100/100 / 0 / 1**；第三格标签仍是"发现记录"；副文案仍是"100 个和你一样的人"；首访"看见作品 1" |
| 6 | GitHub 同源 | ✅ 通过 | `app.js:20` = `./data/github-works.json`；状态"已从 GitHub 发现 0 件作品"；本地文件 403 B、`works: []`；0 个 404 |
| 7 | 部署一致性 | ❌ 未通过 | 线上仍是 `app.js?v=7c742638`（17:43 版），本地已 `c76d11c3`；线上点关系 **0 条**并报 `sourceCounts is not defined`；`siteUrl` 仍为空；`dist` 已更新（18:04，含修复） |

## 1. 逐条证据

### 1.1 关系 246（P0-1）——已修

- 代码：`app.js:2138` 已恢复 `document.querySelectorAll("[data-map-view]").forEach(...)` 绑定，`state.mapView` 会随点击更新。
- 浏览器：1440×900 点击「关系视图」→ `#line-map.line-map.relation-islands`，`.relation-link` = **246**；caption = "线 = 算法文本相似分（未人工核验） · 三条椭圆轨道 · 中心 SEE · 246 条候选边 · 1 个连通分量 · 0 站无候选边"；再点「轨道视图」→ `.orbit-edge` = **135**，caption 回到"主线 135 条"。
- 证据图：`.screenshots/rc-relation.png`。

### 1.2 console 0（P0-2）——已修

- 代码：`sourceCounts` 改为 `stationSourceCounts(state.stations)`，`renderHealth`（`app.js:1154`）与 `renderDataScreen`（`app.js:1210`）各自在函数内取数，不再跨作用域引用。
- 浏览器：`node scripts/visual-check.mjs http://127.0.0.1:8124/ 1440x900` 输出无"页面异常"；CDP 采集 `Runtime.exceptionThrown` / `console.error` 均为 `[]`；`Network.responseReceived >= 400` 为 `[]`。
- 门禁：`npm test` 292/292；`check-versions` 通过（`styles.css / app.js` 的 `?v=` 与内容哈希一致）。

### 1.3 对照可选 2 站（P0-3）——未修

- DOM：`#compare-panel` 不存在；可见 `select` = 0、`checkbox` = 0；页面可搜到的相关文案只有胶囊导航的"04 换乘"。
- 代码：`app.js` 仍保留 `renderCompareTools` / `renderComparePicker` / `renderCompareResult` / `renderCompare`（1850–1961），但宿主在 `hidden` 的 `#legacy-dom-compat` 里，永远不会被触发。
- 材料：`docs/` 里"对照"仍有 14 处命中（DEMO_SCRIPT 7、DEMO_SCRIPT_V2 3、ONE_PAGER 2、SUBMISSION_READY 2），与页面能力不一致的问题没有消失，只是从"演示会翻车"变成"文档自说自话"。
- 复验动作：尝试在页面上找任意两个作品的勾选/比较入口——没有可点的控件，无法完成"选 2 站"。

### 1.4 对比度（P0-4）——未修

- 打开 NO.00 票根并翻面：`#ticket-problem` 计算色 `rgb(36,50,58)`，抽屉底 `rgba(15,20,28,.96)`，字号 12 px → **1.40:1**；"原帖来源与发现相近作品"小标题 `rgb(35,39,43)` → **1.23:1**。
- 截图里"解决的问题 / 面向对象 / 交互形态"三行值仍然几乎不可见（`.screenshots/rc-drawer-back.png`），与 JUDGE_FINAL 的 P0-4 完全一致，`styles.css:1391` 的 `#24323a` 未被改动。
- 对照：同一抽屉里 `--text-2` 级别的 `#9aa7ba` 对比度 7.57:1、`#dfe6f2` 14.72:1，说明只是取错了颜色变量，不是设计意图。

### 1.5 首屏数字（P0-5）——未修

- `.hero-stats strong` = `["100","100/100","0","1"]`；第三格标签仍是 **"发现记录"**（`index.html:51`），而 `app.js:248` 的术语表写的是"公开互链 / connected"。
- `.hero-lede` 仍是 **"这里已经有 100 个和你一样的人"**（`index.html:41`）；`stations.author` 全为 null、`profiles` 仅 42/100 带作者。
- 全新 profile 首访第四格仍是 **"看见作品 1"**，启动即把 NO.00 计为已看（与 JUDGE_FINAL 一致）。

### 1.6 GitHub 同源（P0-6）——已修

- 代码：`app.js:20` `const GITHUB_WORKS_URL = "./data/github-works.json";`，`app.js:592` 用同源 fetch。
- 浏览器：状态栏 **"已从 GitHub 发现 0 件作品"**；`Network` 无 404；本地 `public/data/github-works.json` 403 B（`issues 0 / valid 0 / works []`）。
- 说明：`works: []` 是真实结果（远端仓库仍只有 39 B README、无 issue），不是加载失败；页面不再显示"暂不可用"。

### 1.7 部署一致性（P0-7）——未修，且线上回退

- 本地：`dist/see-standalone.html` 971,756 B（18:04:04，晚于 `public` 18:02），内联包含 `data-map-view`（3 处）、`stationSourceCounts`（3 处）、`./data/github-works.json`（1 处）；`file://` 实测关系视图 **246 条**、console **0**（离线包本身是好的）。
- 线上：`index.html` 16,708 B，仍引用 `app.js?v=7c742638`（17:43 版，117,904 B）与 `styles.css?v=66424c71`；本地已是 `c76d11c3`（118,669 B）。线上点「关系视图」→ **0 条**、class 仍 `orbit-islands`，console 报 `ReferenceError: sourceCounts is not defined`。
- 也就是说：**线上现在跑的是 17:43 的中间构建**（`app.js?v=7c742638`），关系视图失效 + console 报错一起上线；本地 18:02 已修，但还没部署。线上 `/data/github-works.json` 与 `/lib/map-scene.js` 现在都是 200，看起来是整包上传，只是版本旧。
- 元数据：`config/site.json:4` `siteUrl` 仍为 `""`，`index.html` 只有 `og:image` 相对路径，没有 `<link rel="canonical">` / `og:url`；分享卡仍拿不到正式地址。

## 2. 新分

| 维度 | JUDGE_FINAL | 本次 | 变化 | 理由 |
| --- | ---: | ---: | ---: | --- |
| 首屏 | 13 / 20 | **13 / 20** | 0 | 0 发现记录 / 100 个人 / 首访 1 均未改 |
| UI 图形 | 13 / 20 | **15 / 20** | +2 | 关系视图 246 条恢复，双视图可玩；档案对比度、右列空洞、移动端列表仍在 |
| 理念 | 12 / 15 | **13 / 15** | +1 | "线从共用词来"重新可见；但对照/纠错/健康仍缺位 |
| 数据体现 | 12 / 20 | **14 / 20** | +2 | 246 边可看、GitHub 同源 0 条、数据屏不再报错；对照/差异仍无 |
| 筛选对照 | 2 / 15 | **2 / 15** | 0 | 可见 select/checkbox 仍为 0 |
| 部署链接 | 6 / 10 | **4 / 10** | −2 | 线上回退到 17:43 坏构建；siteUrl 仍空；dist 已好 |
| **合计** | **58 / 100** | **61 / 100** | **+3** | 3 条 P0 已修，4 条仍在 |

## 3. 剩余 P0（按修复成本排序）

### P0-4 档案对比度（10 分钟）

- 改 `styles.css:1391`：`color: #24323a` → `var(--text-2)`（`#9aa7ba` 或更亮），`font-size: 12px` → `13px`；`.ticket-back h3` 的 `#23272b` 同步改亮。
- 验收：`#ticket-problem` 对比度 ≥4.5:1；桌面与 390 宽截图都能读清"解决的问题 / 面向对象 / 交互形态"。

### P0-5 首屏数字（30 分钟）

- 第三格标签改"已核实互链 0（尚未核验）"；副文案"100 个和你一样的人"改"100 件公开作品"；首访计数从 0 起，只有打开票根才 +1。
- 验收：首屏四数字为 `100 / 100/100 / 0（已核实互链） / 0（看见作品）`；文案不再声称"100 个人"。

### P0-7 部署一致性（30 分钟）

- 把当前 `public/`（含 `lib/`、`data/`）整包重新部署；确认线上 `app.js?v=c76d11c3`、关系视图 246、console 0。
- 外部网络验证域名后回填 `siteUrl`，重生成 canonical / `og:url` / 绝对 `og:image`。
- 验收：线上与本地 `?v=` 一致；线上关系 246 + console 0；分享卡有标题、描述、绝对图；`/lib/map-scene.js`、`/data/github-works.json` 200。

### P0-3 对照（需产品决策：恢复或全删）

- A. 恢复：把 `#compare-panel` 从 `hidden` 移回主叙事，绑定 `#compare-picker` 复选（上限 2）、结果表、导出 JSON，启动时补齐档案。
- B. 全删：删 `app.js` 的 compare 分支与 `motion.js` 的 `#compare-panel`，把 DEMO_SCRIPT / DEMO_SCRIPT_V2 / ONE_PAGER / SUBMISSION_READY / FAQ 里 14 处"对照"承诺统一改为"不提供两站对照"。
- 验收：页面上能选 2 站并出 ≥4 行共有字段；或全仓材料"对照"承诺 = 0 且演示脚本每一步都能点到。

## 4. 复验命令

```powershell
cd C:\Users\35436\Desktop\代码\SEE
python -m http.server 8124 --bind 127.0.0.1 --directory public
node scripts/visual-check.mjs http://127.0.0.1:8124/ 1440x900
node scripts/check-versions.mjs
npm test
```

- 关系：点「关系视图」→ `.relation-link` 246；再点「轨道视图」→ `.orbit-edge` 135。
- 对照：`document.querySelectorAll('input[type=checkbox]')` 可见数、`#compare-panel` 是否存在。
- 对比度：`getComputedStyle(document.querySelector('#ticket-problem')).color` 与抽屉底色。
- 首屏：`.hero-stats strong` 四个数与第三格标签。
- GitHub：状态栏应为"已从 GitHub 发现 N 件作品"。
- 部署：线上 `app.js?v=` 是否等于本地、线上关系是否 246、console 是否 0。

证据图：`.screenshots/rc-relation.png`（246 条）、`rc-drawer-back.png`（1.23–1.40:1 档案）、`rc-drawer-front.png`。

## 5. 一句话

**这轮把"能不能看线"修好了，也把 console 清干净了；但评委最容易看见的三处——"0 发现记录"、翻面读不清、没有对照——一个都没动，而且线上现在跑的还是修之前的坏版本。先部署当前构建，再花一小时收掉 P0-4/5，最后决定 P0-3 是恢复还是删承诺。**