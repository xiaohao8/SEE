# JUDGE_FINAL · 裁判终验收（SEE · 公开作品群岛）

- 验收时间：2026-12-24 17:26–17:58（UTC+8）。期间 `public/` 仍被并行会话写入（见 §7 时间线），本报告的每个结论都绑定在下方哈希快照上。
- 验收方式：桌面 1440×900、移动 390×844、极限 320×700 各完整走一遍；点击地图节点、翻观察舱、开盲盒、提交一条本机作品、切地图双视图、切 GitHub/论坛刷新；线上链接与本地最新构建分别实测。
- 只读代码：本轮只新增本文件与 `.screenshots/jf-*.png` 证据截图，未改 `public/`、`scripts/`、`tests/`、`config/`、`dist/`。

## 0. 判定

**58 / 100 —— 打回（7 条 P0）。**

一句话：线上能逛、能回原帖，但**选不了、对不了、读不清**；本地最新构建还把唯一能看见"线"的关系视图点没了，并新增一条 console 报错。按现状不可发布，也不可按现有材料提交。

| 被测对象 | 快照 |
| --- | --- |
| 线上（裁判实际打开的那份） | `https://37ric3wm347dgeuvcxc.traesite.cn/` → 200；`app.js` 120,918 B `?v=b9789ee1`；`styles.css ?v=d8337670`；`index.html` 11,643 B |
| 本地最新（下一版候选） | `index.html` 16,708 B `991D2815B501`（17:43:41，`?v=7c742638`）；`app.js` 117,904 B `9F86367C4A66`（17:43:27）；`styles.css` 105,213 B `A294667397F3`（17:29:27，`?v=66424c71`）；`motion.js` 33,507 B `3B01AB6BC8DD`；`styles-immersive.css` 26,805 B `DE27D627C25F` |
| 数据 | `generatedAt 2026-12-24T06:48:28Z`（北京 14:48:28）；100 站；`connected 0`；候选边 246、有共词证据 8；预览 24；档案 100 份 |

## 1. 逐项打分

| 维度 | 得分 | 判定依据（实测） |
| --- | ---: | --- |
| 首屏 | **13 / 20** | 标题两句有情绪、有对象，"不排名 / 可回原帖 / 可自己加人"三件事一句说清；数字与快照行（14:48:28、100 站、24 预览）建立了可核对感。但第三格是**"0 发现记录"**（真实含义是"已核实互链 0，尚未核验"），第四格是**"看见作品 1"**（首访即 1），副文案又写**"100 个和你一样的人"**（档案里只有 42 份带作者）——首屏最显眼的位置在自伤诚实叙事。 |
| UI 图形 | **13 / 20** | 轨道群岛是全场最强资产：100 节点、3 条轨道、135 条主线、按分层的线宽/明暗、入场动效；320/390/1440 无横向溢出。但**观察舱背面档案对比度 1.40:1，几乎看不见**；`ride-grid` 右列 399 px 全空；390 宽地图退化成 100 行目录（标题 12 px 截断、meta 被裁），"群岛"只在桌面成立；发现卡标题与正文首句重复。 |
| 理念 | **12 / 15** | "让小作品出现，让认真做的东西被看见"有辨识度，不是又一个作品榜；诚实标记（单向公开收录、connected 0 未核验、未人工核验、24 站预览不计入）都在，票根能回原帖。扣分在于**支撑"诚实"的证据机器（差异 / 健康 / 术语 / 纠错 / 对照）已从页面消失或成死件**，理念只剩文案，缺少可玩的证据。 |
| 数据体现 | **12 / 20** | 硬数据干净：100 个唯一 topicId / URL、无重复标题、巡检 100/100 ok、246 条候选边、8 条有共词证据、100 份档案、字段覆盖 55/54/57/54/44/32、时间戳一致；线上关系视图能摊开 246 条、滑杆默认 72/246。但**没有数据屏 / 差异 / 健康看板**；"主线 135 条"与 246 候选边在页面上无对照解释；发现流摘要是抓取正文前 120 字（"1.个人介绍 大家好…"）；作者 42/100；24 站预览没有任何入口。 |
| 筛选对照 | **2 / 15** | 页面上**可见的 `select` = 0、`checkbox` = 0**；`#compare-panel` 不存在；`app.js` 里 1497–1961 行的对照机器全部空转；`motion.js` 仍指向已删除的 `#compare-panel`（被过滤掉）。只剩标题分桶图例（31/21/7/5/1/35）与"盲盒"算粗筛。 |
| 部署链接 | **6 / 10** | 链接 200、100 站、`styles/app/data/og-cover` 均可取、线上关系视图与强度筛选可用。但**线上是旧构建**（120,918 B vs 本地 117,904 B），`/lib/map-scene.js` 与 `/data/github-works.json` 均 404，`siteUrl` 为空导致无 canonical / og:url、`og:image` 是相对路径；`dist` 17:30 早于 `public` 17:43。**若把当前 public 全量覆盖上去，会同时丢失关系视图并带上 console 报错。** |

## 2. P0（打回项，必须清零）

### P0-1 最新构建「关系视图」是死键，246 条候选边看不见

- 证据：1440×900 下点击 `[data-map-view="relation"]`，5 秒后 `#line-map` class 仍是 `orbit-islands`，`.relation-link` = 0，caption 仍是"主线 135 条"。同一操作在线上旧版 → `relation-islands` / 246 条 / caption 246。
- 根因：`public/` 全量检索 `data-map-view` **没有任何点击绑定**；`state.mapView` 只在 `app.js:41` 初始化为 `"orbit"`，之后只有读取（1066/1073），没有赋值。线上 `app.js`（120,918 B）里仍有这段绑定，本地 17:43 版在 `bindEvents`（`app.js:2130`）重写时丢了。
- 改法：在 `bindEvents` 恢复 `document.querySelectorAll("[data-map-view]")` → 更新 `state.mapView` → `renderMap` → 同步 `.active`/`aria-selected`；切回轨道时恢复 135 主线。
- 验收：点击后 `.relation-link` = 246、节点 100、caption 246；再点轨道 → 135 主线；补一条浏览器级自动断言（单测看不见这个）。

### P0-2 数据屏 `renderDataScreen` 运行时 ReferenceError

- 证据：`node scripts/visual-check.mjs http://127.0.0.1:8124/ 1440x900` 直接报：
  `console.error: [SEE] render renderDataScreen failed ReferenceError: sourceCounts is not defined at renderDataScreen (app.js?v=7c742638:1205:68)`。
- 根因：`const sourceCounts` 定义在 `renderHealth` 内（`app.js:1142`），`renderDataScreen` 从 1179 行开始，却在 1205 行引用它。并行重构把变量留在了上一个函数作用域。
- 改法：把 `sourceCounts` 的计算移进 `renderDataScreen`，或作为参数传入。
- 验收：首页 console error = 0；`#data-screen` 正常生成 KPI 卡片；`npm test` 之外补一条浏览器冒烟（当前 292 条测试对此完全盲）。

### P0-3 「筛选 / 对照」整块缺位，而材料有两套互相打脸的说法

- 证据：页面可见 `select`/`checkbox` 均为 0；`#compare-panel` 不存在；`#legacy-dom-compat`（`index.html:160`）带 `hidden`，里面才是 `#compare-count`、`#compare-output`、`#compare-picker` 等壳；`app.js` 的 `renderCompare`/筛选逻辑（1497–1961）仍在跑空。
- 材料冲突：
  - `docs/DEMO_SCRIPT_V2.md` 段 4：滚到「换乘对照票根」区、盲盒抽 2 座岛、导出对照 JSON；`docs/ONE_PAGER.md:21`：2 站对照 13 行 + 导出。
  - `docs/SUBMISSION_READY.md:91` 又说"对照面板已经收起来了，不要演示页面上看不见的功能"；但同文 `:51` 仍写"页面上有纠错与提交入口"——实测 `#correction-panel` 不存在。
- 改法：二选一，不能骑墙。A. 恢复入口：`<section id="compare-panel">` + `#compare-picker` 复选框 + 结果表 + 导出，并在启动时补齐档案；B. 彻底删除：删 `motion.js` 的 `#compare-panel`、`app.js` 的空转分支，并把 DEMO / ONE_PAGER / SUBMISSION_READY / FAQ 里"对照、纠错、健康看板、13 行"的承诺全部删掉。
- 验收：页面能选 2 站并出共有字段表（至少 4 行有值）；或者全仓投稿材料里"对照/纠错"承诺 = 0 处，演示脚本每一步都能在页面上点到。

### P0-4 观察舱背面的档案正文基本不可读（线上同病）

- 证据：`#ticket-problem` 计算样式 `rgb(36,50,58)`，抽屉底 `rgba(15,20,28,.96)`，对比度 **1.40:1**，字号 12 px；"解决的问题 / 面向对象 / 交互形态"三行在截图里几乎消失（`.screenshots/jf-v2-drawer-back.png`）。线上同色。
- 根因：`styles.css:1391` `.archive-list strong { color: #24323a; font-size: 12px }`，这是浅色票根时代的遗留。
- 改法：改用 `var(--text-2)`（或 `#dfe6f2`），字号 ≥13 px；`.ticket-back h3`（"原帖来源与发现相近作品"）同步提亮。
- 验收：正文对比度 ≥4.5:1，1440 与 390 截图都能读清三个字段；`profile` 缺失字段仍按现状不出现。

### P0-5 首屏三个数字在拆自己的台

- 证据：
  - `index.html:51` 第三格静态写 `发现记录`，绑定 `connected=0`。而 `app.js:248` 的术语表里这一项正确叫"公开互链 / connected"，并注明"0 表示尚未核实"。
  - `index.html:41`："这里已经有 100 个和你一样的人"——`stations` 的 `author` 全为 null，`profiles` 仅 42/100 带 `author`。
  - 首访（全新 profile）第四格即显示"看见作品 1"；实测 `stats` 第四个数字 = 1，说明 boot 时把 NO.00 标成了已看。
- 改法：标签改"已核实互链 0（尚未核验）"；文案改"100 件公开作品"；首访计数从 0 开始，只有真正打开票根才 +1。
- 验收：首屏不再出现"0 发现记录"与"100 个人"；首次进入"看见作品 0"；打开一个票根后变 1。

### P0-6 GitHub 通路是空壳：索引 404、模板不在远端、仓库只有 39 B

- 证据：
  - `https://raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json` → **404**；本地 `public/data/github-works.json` 95 B、`works: []`；页面 `#github-status` 实测"GitHub 索引暂不可用，继续显示最近作品"。
  - 远端 `main` 的 `README.md` 只有 **39 B**；`public/index.html`、`.github/ISSUE_TEMPLATE/work.yml` 全部 404。页面"提交作品到 GitHub"指向 `issues/new?template=work.yml`，远端没有模板，带不出表单。
  - 线上 `/data/github-works.json` 也是 404。
- 改法：把 `public/`、`.github/`、`data/` 推到仓库并确认 Pages/raw 可读；或前端改同源 `./data/github-works.json` 并随站部署；在通路打通前，不要保留"提交到 GitHub"主按钮与"暂不可用"状态，改成"本机投稿 + 邮件/issue（待开放）"。
- 验收：同源/raw 均 200；状态显示"已同步 0 条"或"N 条"；模板 URL 打开就是表单。

### P0-7 发布一致性：线上旧构建、dist 落后、siteUrl 空，且当前 public 不可直接发

- 证据：线上 `app.js` 120,918 B / 本地 117,904 B；线上 `styles.css d8337670` / 本地 `66424c71`；线上 `index.html` 11.6 KB / 本地 16.7 KB。本地 `dist/see-standalone.html` 956,087 B（17:30:15）早于 `public` 的 17:43 改动；`config/site.json:4` `siteUrl` 为空，页面因此没有 canonical / og:url，`og:image` 是相对 `assets/og-cover.png`。线上缺 `/lib/map-scene.js`（本地新版依赖它）。
- 改法：先修 P0-1/2/3，停写后 `npm run build` → `node scripts/check-versions.mjs` → `npm run standalone` → 整包部署（含 `lib/`、`data/`）；外部网络验证域名后 `node scripts/set-site-url.mjs https://…`。
- 验收：线上与本地 `?v=`/哈希逐一相等；`/lib/map-scene.js`、`/data/github-works.json` 200；分享卡能看到标题、描述、绝对图；`file://` 离线包同样无 console error。

## 3. P1（不阻塞，但会被评委看见）

1. `ride-grid` 右列 399 px 全空（`styles.css:1294` 两列，观察舱移走后第二列没内容），1440 下"作品发现"整段像没做完。
2. 390 宽群岛退化为 100 行目录：标题 12 px 截断、meta 行被裁，桌面那套"群岛"叙事在手机上不成立。
3. 发现流摘要是原帖正文前 120 字：8 张卡都以"1.个人介绍 大家好…"开头，且标题与正文首句重复；这是"抓来的"，不是"写出来的"。
4. "主线 135 条"（轨道图注）与 246 条候选边（关系视图/文档）没有对照解释，评委会问"到底几条"。
5. 观察舱"发现相近作品"3 条全部落在"词表未记录"，却仍写"公开文本有相近用词"——证据缺位时不该下结论。
6. 24 站预览只在注脚一句，页面没有任何入口能看见它们。
7. 交互小字：`ⓘ` 是 9 px 的 `button`（触控目标不足 24 px）；移动端顶栏 4 个按钮挤成两行。
8. 本机投稿后 hero 变 101，而区块眉仍是"100 WORKS / INDEXED"、快照仍是 100 站，两个口径同屏。
9. `README.md` 的部署自检仍写"首屏三数字 59 / 59-59 / 0"（71、90 行），与 100 站现状冲突。

## 4. 已核实通过（这些不用再改）

- 门禁：`npm test` 292/292；`node scripts/validate.mjs` 100/100；`node scripts/check-versions.mjs` 通过（17:53 快照）。
- 数据：100 个唯一 topicId/URL、无重复标题、巡检 100/100 ok、`generatedAt`/`lastChecked` 一致；246 条候选边、8 条有共词证据、24 条预览、100 份档案。
- 线上关系视图：246 条 `.relation-link`、滑杆默认 72/246、点"全部"可全显。
- 交互：票根正反翻转、关闭、连续点下一座岛；盲盒（NO.38 / NO.60 / NO.63）；本机投稿（1 条 → 101 节点，localStorage `see.intake.v1`）；分享链接生成。
- 版式：320/390/1440 均无横向溢出；占位词 0 处；13 个 <12 px 文本节点全部是装饰性标签（编号 / 印章 / 眉题 / 图注），其中 2 个 `ⓘ` 是交互控件（见 P1-7）。
- 除 P0-2 外，首页无其他 console error / 未捕获异常。

## 5. 复现

```powershell
cd C:\Users\35436\Desktop\代码\SEE
python -m http.server 8124 --bind 127.0.0.1 --directory public
node scripts/visual-check.mjs http://127.0.0.1:8124/ 1440x900
node scripts/visual-check.mjs http://127.0.0.1:8124/ 390x844
node scripts/visual-check.mjs http://127.0.0.1:8124/ 320x700
npm test
node scripts/check-versions.mjs
```

证据截图（均在本轮生成）：`.screenshots/jf-v2-top.png`、`jf-v2-s2-line-map-panel.png`（100 节点轨道）、`jf-live-relation.png`（线上 246 边 + 72/246）、`jf-v2-drawer-back.png`（1.40:1 档案）、`jf-v2-s5-ride-grid.png`（399 px 空洞）、`jf-v2m-s2-line-map-panel.png`（390 列表）、`jf-320.png`、`jf-live-s4-intake-panel.png`。

## 6. 为什么不是"再打磨一下"

- 评委实际会做的三件事——**点一座岛、切一次关系、找两件作品对比**——现在只有第一件完全成立；第二件在线上成立、在最新构建失效；第三件两个版本都不成立。
- 材料同时在说两种产品：`SUBMISSION_READY` 说"对照已收起、别演示"，`DEMO_SCRIPT_V2` 与 `ONE_PAGER` 还在教人"滚到换乘对照票根、导出 JSON"；`SUBMISSION_READY` 说有纠错入口，页面没有。评委照脚本走，第一步就会卡住。
- 首屏把"0"和"100 个人"放在最显眼处，等于主动邀请评委质疑数据；而真正能解释 0 的术语与数据屏又被收进了 `hidden`。

## 7. 时间线与判定边界

- 17:26 `app.js` 114,090 B → 17:33 114,088 B → 17:43 117,904 B；`index.html` 17:34 → 17:43；`styles.css` 17:27 → 17:29；`dist` 17:30:15；`docs/DATA_FINAL.md` 17:52、`docs/DEPLOY_READY_FINAL.md` 17:48 由并行会话写入。
- 本报告以 **17:43 本地快照 + 17:56 线上快照** 为准；若继续改代码，用 §5 的命令复跑，重点看三项：关系视图 246 条、console error 0、观察舱档案可读。
- 与 `docs/DEPLOY_READY_FINAL.md` 的 BLOCKED 结论一致；本报告额外给出"按维度打分 + 线上/本地差异"的裁判视角。