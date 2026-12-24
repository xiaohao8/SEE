# SEE 部署执行与投稿证据（DEPLOY_EVIDENCE）

- 生成时间：2026-12-23 23:52（GMT+8）
- 任务来源：`docs/tasks/deploy2.md`；前置阅读：`docs/DEPLOY_CHECKLIST.md`、`docs/JUDGE_ACCEPTANCE.md`
- 执行范围：**本地静态托管 `public/` + 真实浏览器（Playwright Chromium）实测首屏 / 关系 / 对照 / 纠错**，截图存 `.screenshots/deploy/`，并整理投稿缺口与可粘贴字段。
- 边界声明：**没有做任何公网部署**，没有购买/绑定域名，没有修改 `config/site.json`、`public/data/corrections.json` 或任何代码。本次只新增本文件与 `.screenshots/deploy/*.png`。
- 并发提示：测试期间其他任务仍在改 `public/`（`index.html` 23:39、`app.js` 23:36、`styles.css` 23:46）。本报告只对下表指纹对应的文件快照负责；测试开始与结束指纹一致。

---

## 0. 结论先行

| 项目 | 本轮实测结论 |
| --- | --- |
| 本地托管加载 | **通过**：`python -m http.server 8137 --bind 127.0.0.1 --directory public` 后首页 200；Playwright 捕获 **0 个 pageerror**，首屏加载 **0 个失败资源请求、0 个 404**（对比 `JUDGE_ACCEPTANCE.md` 的旧版"首屏即报错"已消除） |
| 首屏 | **数据全对，但视觉有 P0 遮挡**：59 / 59-59 / 0、快照时间 22:46:43、变化报告真实数字、看板 5 项 KPI、轨道 59 节点、发现流 8 卡全部渲染；**但 4 个口径 tooltip 在首屏常驻显示，压住大数字与护照区**，导致首屏截图不可直接投稿 |
| 关系视图 | **通过**：59 节点、147 条边、1 个连通分量、0 孤立站；节点 0 个逃出地图容器，`mapOverflowX=0`；点击节点可切换（NO.00 → NO.02）。点击后触发 1 个 404（`profile 617103` 缺失，已知 49/59 无 profile 文件） |
| 对照 | **桌面通过 / 移动端有溢出**：桌面 3 站对照 13 行完整渲染、表格容器不裁切；6 个档案字段仍全部「未说明」、差异点 0；移动端表格靠 `#compare-output` 横滑查看，且 375px 整页横向溢出 24px（排序下拉 label 过宽） |
| 纠错 | **下载链路通过 / 治理闭环仍未配置**：下拉 59 个作品选项；实测下载 `see-correction-616505-correction.json`（836B），`submission.state="not-submitted"`、`contactConfigured=false`；`contact.configured=false`、`entries=[]` 未变。另发现状态说明第①步仍显示上一个当前站，与下拉所选不一致（文案小瑕疵） |
| 能否投稿 | **还不能**：公网 URL 仍空（`config/site.json.siteUrl=""`），首屏截图被 tooltip 遮挡，截图数量不足 3 张，视频未录，Session ID 未取得 |

---

## 1. 被测对象指纹与环境

### 1.1 被测文件（本轮测试时 SHA-256 前 16 位 / 修改时间）

| 文件 | SHA-256 前 16 位 | 修改时间（GMT+8） |
| --- | --- | --- |
| `public/index.html` | `6c6985f49c6d8ea5` | 23:39:14 |
| `public/app.js` | `d2bcb8d33ecd292e` | 23:36:16 |
| `public/styles.css` | `4bcdb9b635539ebe` | 23:46:16 |
| `public/lib/map-layout.js` | `7d388d60b67ddb6f` | 22:53 |
| `public/data/stations.json` | `9f29dc0e8d1c94eb` | 22:47:38 |
| `public/data/relations.json` | `a4eb7a577fabb67a` | 22:47 |
| `public/data/diff.json` | `2814838272d8109c` | 22:47 |
| `public/data/corrections.json` | `54899559862c30e9` | 22:55:27 |
| `config/site.json` | `783a20236b1282ad` | 22:21:06（`siteUrl` 仍为空） |

### 1.2 运行环境

| 项目 | 值 |
| --- | --- |
| 托管命令 | `python -m http.server 8137 --bind 127.0.0.1 --directory public`（Python 3.13.14） |
| 浏览器 | Playwright 1.48.2 自带 Chromium（headless），`--no-sandbox` |
| 桌面视口 | 1440×900，`locale=zh-CN` |
| 移动视口 | 390×844、`isMobile=true`、`deviceScaleFactor=1`；另做 375×844 溢出探针 |
| 测试时间 | 2026-12-23 23:48–23:51 |
| 被测地址 | `http://127.0.0.1:8137/index.html`（仅本机） |

### 1.3 已核对的数据事实（来自文件，未改写）

- `stations.json`：`stats = { total: 59, indexed: 59, connected: 0, linkOk: 59, linkBad: 0 }`，`generatedAt = 2026-12-23T14:46:43.262Z`。
- `relations.json`：顶层键含 `entries`（147 条）、`stats = { candidateLinks: 177, uniqueEdges: 147, evidenceEdges: 147 }`、`algorithm = tfidf-text-v1`。
- `diff.json`：`summary = { added: 1, changed: 58, removed: 1, statusChanged: 0, unknown: 0 }`；`relations = { added: 10, changed: 25, removed: 11 }`。
- `corrections.json`：`contact.configured = false`、`entries = []`。
- `public/data/profiles/`：10 个 `topic-*.json`；59 站中 49 站缺对应 profile 文件。

---

## 2. 首屏实测（桌面 1440×900）

**截图**：`.screenshots/deploy/01-hero.png`（1440×900，首屏视口）、`.screenshots/deploy/01b-home-full.png`（1440×5501 全页）

| 观察项 | 实测值 | 判定 |
| --- | --- | --- |
| 标题 `h1` | `SEE 是一座诚实的公开作品群岛。每一个作品，都值得被看见。` | 与 `COPY.md` 方向一致，有"是什么"直给句 |
| 首屏状态行 `#snapshot-status` | `59 站公开快照 · connected 0（尚未核验）` | **不再是**旧版"快照读取失败"或 toast 报错 |
| 大数字 | `59` 公开作品 · indexed / `59 / 59` 巡检可达 · linkOk / `0` 双向航线 · connected | **通过**（`JUDGE_ACCEPTANCE` 指出的"缺 59/59 可达"已修） |
| 快照时间 | `已发布快照 2026/12/23 22:46:43`、`最近成功巡检 2026/12/23 22:46:43` | 与 `generatedAt` 一致（旧版静态 20:35 已被 JS 覆盖） |
| 扫描范围 | `公开赛区前 2 页 · 59 站` | 通过 |
| 变化报告 | `对比 2026/12/23 22:26:18`；`1 新增 / 58 字段变化 / 1 移除 / 0 状态变化 / 关系 新增 10 · 变化 25 · 移除 11` | 与 `diff.json` 一致，**旧版"59 首次收录"已纠正** |
| 数据大屏 `#data-screen` | indexed 59 / linkOk 59/59（linkBad 0）/ connected 0 / edges 147（人工核验 0、177 定向候选、tfidf-text-v1）/ diff +1·58·-1、关系 diff 10·25·11 | 全部渲染，口径提示随行 |
| 生态看板 | `作品海域分布` 8 条、`巡检状态` 5 条、`收录关系` 显示 `已登图 indexed 59 · 双向航线 connected 0 · 候选边 147 · 人工核验 0 · 可达 59/59` | 旧版 `已登图 0 · 可达 0/0` 已消除 |
| 轨道地图 | 59 个 `.mini-station` 节点，卡片高 600px，说明 `59 站 · 3 条轨道 · 中心 SEE 核心` | 通过（旧版 0 节点已修） |
| 发现流 | 8 张 `.discovery-card`，标题 `59 站公开收录 · 0 双向航线` | 通过 |
| 对照/纠错初值 | 对照选择器 59 个复选框；纠错下拉 59 个选项 | 通过（旧版 0 选项已修） |
| 运行时错误 | `pageerror = 0`；首屏 `console.error = 0`；首屏 `badResponses = 0`；`failedRequests = 0` | 通过 |
| **首屏视觉** | **4 个 `.term-pop` 提示框同时可见**，分别压住"公开作品 / 巡检可达 / 双向航线 / 换乘护照"区域（见 01-hero.png） | **不通过（新发现 P0，见 §5 N1）** |

> 静态 HTML 源码里 `#snapshot-generated`、`#snapshot-checked` 仍写着 `2026/12/23 20:35`，`#diff-summary` 仍写 `59 首次收录 / 0 字段变化 / 0 状态变化`；JS 正常执行后会被真实值覆盖（本轮实测值见上表）。若 JS 失败或首屏首次绘制前，仍会短暂露出旧值——与 `round2.md` "禁止静态兜底与真实数据打架"仍有差距，记为遗留风险 N6。

---

## 3. 关系视图实测

**截图**：`.screenshots/deploy/02-relation-view.png`（1440×900 视口）、`.screenshots/deploy/02b-relation-panel.png`（1192×790 面板）

操作：点击 `[data-map-view="relation"]`（"关系视图"）。

| 观察项 | 实测值 | 判定 |
| --- | --- | --- |
| 激活页签 | 关系视图 | 通过 |
| 节点 / 边 / 区域 | 59 节点 / **147 条 `.relation-link`** / 1 个 `.island-region` | 通过（旧版 0 条边已修） |
| Caption | `文本相似候选（算法观察，全部未人工核验）… 147 条边 · 1 个连通分量 · 0 站无候选边` | 与 `relations.json` 一致 |
| 边证据 | 示例 `<title>`：`text-similarity · tfidf-text-v1 · score 0.1561 · 共同词：参赛、大学、科研、赛道、习科、学习、ai、参 · https://forum.trae.cn/t/topic/604812 ↔ https://forum.trae.cn/t/topic/616984` | 可回源证据在 |
| 节点是否逃出容器 | 地图内节点 0 个越界；`#line-map` 600px 高；`mapOverflowX = 0`；`document.scrollWidth = 1440 = innerWidth` | 通过（旧版全页遮挡已修） |
| 点击穿透 | 在关系视图点击第 3 个节点，车票从 `NO. 00` 切到 `NO. 02` | 通过 |
| 副作用 | 切到 NO.02（topicId 617103）后发出 1 个 404：`GET /data/profiles/topic-617103.json` | 已知：49/59 站无 profile JSON；不阻塞主流程，但控制台有 1 条 404 |

---

## 4. 对照实测

**截图**：`.screenshots/deploy/03-compare.png`（1192×1423 面板）

操作：在 `#compare-picker` 勾选前 3 站（NO.00 社会公益｜安家…、NO.01《60!》游戏开发项目、NO.02 【学习科研】Tongzhuo · Vesper（同桌 · 阿念）…）。

| 观察项 | 实测值 | 判定 |
| --- | --- | --- |
| 选择计数 | `已选 3 / 3 站`；`符合筛选 59 / 59 站` | 通过 |
| 表格 | 13 行数据；表头：观察维度 / NO.00 / NO.01 / NO.02 | 通过 |
| 桌面表格宽度 | 表容器 1138px，`tableOverflowX = 0`，`overflow-x: visible` 但未超出面板 | 通过（旧版右列裁切在 1440 下已复现不了） |
| 6 个档案字段 | `解决的问题 / 面向对象 / 交互形态 / 使用门槛 / 技术与部署 / 功能边界` 三站**全部「未说明」** | **内容仍为空**（JUDGE P0-6 未解决） |
| 相同点 / 差异点 / 未说明 | 相同点 3 项（赛道校园生活、收录状态、可达性巡检）；差异点显示「未说明」（0 条）；未说明 6 项 | 部分通过；"差异点为 0"被显示成「未说明」的语义混淆仍在（JUDGE P2-1） |
| 对照元信息 | `基于快照 2026/12/23 22:46:43 生成；共 59 站，已选 3 站；结论仅描述可观察字段，不代表质量排名。` | 通过 |
| 筛选与搜索 | 搜索框 + 赛道/巡检/候选边/体验入口筛选 + 排序（站序/标题/发布时间/候选边）；实测筛选计数 59/59 | 通过（JUDGE P1-3 已补） |

### 4.1 移动端实测（390×844，`isMobile`）

**截图**：`.screenshots/deploy/07-mobile-compare.png`（362×1852 元素截图）

| 观察项 | 实测值 | 判定 |
| --- | --- | --- |
| 对照表宽 | 760px；容器可见宽 328px；`#compare-output` `overflow-x: auto`（可横滑），表格外层 `overflow-x: visible` | 可用但体验差：首屏只能看到第一列，需横滑看后两站 |
| 375×844 探针 | `document.scrollWidth = 399`，`innerWidth = 375` → **整页横向溢出 +24px**；主要来源 `#compare-tools .compare-selects label`（"排序"下拉 label 宽 352px，right=399），其次地图节点文字 `span` 超出 4px | **不通过（新发现 P1）** |
| 390 `isMobile` 探针 | 浏览器把布局视口撑到 `innerWidth=399` 才使 `scrollWidth=399`、滚动溢出 0 | 说明 375 下溢出真实存在，只是被移动端视口缩放掩盖 |

---

## 5. 纠错实测

**截图**：`.screenshots/deploy/04-correction.png`（1440×900 视口，含 toast）、`.screenshots/deploy/04b-correction-panel.png`（1192×662 面板）

操作：滚动到纠错面板 → 下拉选 `NO. 00 · 社会公益|安家…`（topicId 616505）→ 类型"更正错误信息" → 填写请求说明与证据 URL → 点"下载请求 JSON"。

| 观察项 | 实测值 | 判定 |
| --- | --- | --- |
| 作品下拉 | 59 个 option；首项 `NO. 00 · 社会公益|安家 · 基于AIGC与Three.js及3D建模的居家适老化设计改造工具` | 通过（旧版 0 选项已修） |
| 面板状态文案 | `公开处理记录 0 条：纠错接收渠道尚未配置，下载不等于已提交或已受理。` | 与 `corrections.json` 一致、诚实 |
| 下载文件 | `see-correction-616505-correction.json`，836 字节，落在测试临时目录（未写入仓库） | 通过 |
| 载荷关键字段 | `kind="see-correction-request"`、`requestType="correction"`、`topicId=616505`（与下拉所选一致，不是当前观察舱的 617103）、`snapshotGeneratedAt="2026-12-23T14:46:43.262Z"`、`submission={state:"not-submitted", contactConfigured:false}`、`disclaimer="此文件仅在本机生成，不会自动发送或建立处理记录…"` | 通过 |
| Toast | `请求 JSON 已下载，尚未提交给维护者。` | 通过 |
| 治理闭环 | `contact.configured=false`、`entries=[]`，页面无站内提交 | **仍未闭环**（按 `DEPLOY_CHECKLIST §1.5` 如实披露，不改成"已配置"） |
| 文案小瑕疵 | 下载后步骤①仍显示 `【学习科研】Tongzhuo · Vesper…（617103）`（上一次点击的关系节点），与下拉已选的 NO.00（616505）不一致；下载载荷是对的 | 新发现 P2（N4） |

---

## 6. 本轮新发现问题（不修改代码，只记录）

| 编号 | 等级 | 问题 | 证据 | 影响 / 建议方向（供后续修复任务，不在本轮实施） |
| --- | --- | --- | --- | --- |
| **N1** | **P0（视觉）** | 首屏 4 个口径 tooltip 常驻显示，压住大数字和护照区；移动端护照 tooltip 以 `position:fixed` 贴在底部，遮挡地图 caption / 对照面板 | `01-hero.png`、`05-mobile-hero.png`、`06-mobile-relation.png`；DOM 探针 `visiblePops=4`，`.term-pop[hidden]` 的 computed `display:block` | 根因：`public/styles.css:250` `.hero-stats span:not(.stamp-label){display:block;…}` 特异性 (0,2,1) 高于 `public/app.js:196` 注入的 `.term-pop[hidden]{display:none}` (0,2,0)。建议修复方向：`[hidden]` 规则加 `!important`，或把 `.term-pop` 从该选择器排除（如 `.hero-stats span:not(.stamp-label):not(.term-pop)`），或把 `.term-pop[hidden]` 改为 `.hero-stats .term-pop[hidden]{display:none}`。**本轮未改** |
| **N2** | **P1（移动端）** | 375px 视口整页横向溢出 24px（scrollWidth 399） | 探针：`#compare-tools .compare-selects label` 宽 352px、right=399；`.mini-station span` 超 4px | 建议让排序 select/label 可收缩（`max-width:100%; min-width:0`）或工具栏单列换行；移动端对照表当前靠 `#compare-output` 横滑可用但只露一列 |
| **N3** | **P1（内容）** | 3 站对照 6 个档案字段全「未说明」，差异点 0 | `03-compare.png`、DOM 文本 | 根因是 10 份 profile JSON 只有 `content.text/excerpt/title`，缺 `problem/audience/interaction/barrier/technology/boundary`（JUDGE P0-6 仍在）。投稿不要写"完整档案对照" |
| **N4** | **P2（文案）** | 纠错状态步骤①仍显示变更前的当前站（617103），与下拉所选（616505）不同步 | `04b-correction-panel.png` | 状态段依赖 `currentStation()` 而非 `#correction-topic` 的 change 事件；下载文件正确。不阻塞提交 |
| **N5** | **P2（资源）** | 49/59 站无 profile JSON；点击或进入如 NO.02（617103）会产生 1 个 404 | 首屏加载 0 个 404；切到 NO.02 后 `badResponses=[topic-617103.json 404]` | 已知设计缺口，材料不得称"59 站完整档案"；如果时间允许可批量补 profile 或前端跳过不存在路径 |
| **N6** | **P2（静态兜底）** | `index.html` 仍保留旧静态值：`2026/12/23 20:35`、`首次快照 · 59 项新增`、`59 首次收录 / 0 字段变化 / 0 状态变化`；JS 正常时被真实值覆盖 | 源码 + 实测 DOM 值已覆盖 | 首屏闪烁或 JS 失败时会露出错误数字，建议改"加载中/未取得快照"中性占位（不在本轮改） |

> 与 `JUDGE_ACCEPTANCE.md`（43 分，基于 23:07–23:13 旧文件）的对照：旧版 P0-1（`renderOrbitMap` 缺失）、P0-2（关系视图逃逸）、P0-3（`relations.entries` 未读取）、P0-4（关键静态兜底被 JS 覆盖后数值正确）、P0-5 的"下拉 0 选项"在本轮**行为上已修复/通过**；P0-6（档案六字段为空）**仍在**；同时暴露出新的 P0 视觉遮挡 N1。是否把评分上调需另做完整裁判验收，本轮不下新分数。

---

## 7. 截图清单（`.screenshots/deploy/`）

| 文件 | 尺寸 | 内容 | 能否直接投稿 |
| --- | --- | --- | --- |
| `01-hero.png` | 1440×900 | 首屏视口，含 4 个 tooltip 遮挡 | **否**（N1 修复后重截） |
| `01b-home-full.png` | 1440×5501 | 整页长图，用于核对各区块渲染 | 仅内部证据 |
| `02-relation-view.png` | 1440×900 | 关系视图：59 节点 + 147 边 + caption | **可作关系/数据体现截图**（干净，无遮挡、无测试文案） |
| `02b-relation-panel.png` | 1192×790 | 关系面板单独截图 | 可作备选 |
| `03-compare.png` | 1192×1423 | 3 站对照票根（含筛选栏、13 行表、相同/差异/未说明） | **可作对照截图**（干净；注意 6 字段全"未说明"） |
| `04-correction.png` | 1440×900 | 纠错面板 + 下载成功 toast | 仅内部证据（含"本地部署实测：测试请求"文案） |
| `04b-correction-panel.png` | 1192×662 | 纠错面板（59 选项 / 下载 JSON） | 仅内部证据（同上） |
| `05-mobile-hero.png` | 390×844 | 移动端首屏 | **否**（底部护照 tooltip 常驻遮挡，N1） |
| `06-mobile-relation.png` | 390×844 | 移动端关系视图 | **否**（底部 tooltip 压住 caption，N1） |
| `07-mobile-compare.png` | 362×1852 | 移动端对照面板 | **否**（tooltip 叠加 + 只露第一列，需重截） |

> 当前可直接投稿的干净截图只有 **2 张**（`02-relation-view.png`、`03-compare.png`），距离"截图 3+"还差至少 1 张；首屏截图是必需项且当前不可用。

---

## 8. 投稿材料缺口与具体补齐步骤

| 材料 | 当前状态 | 依据 |
| --- | --- | --- |
| 体验链接（公网部署地址） | **缺失**：`config/site.json` `siteUrl=""`；本轮只做本地 `127.0.0.1:8137`，不是公网地址 | `config/site.json`、§1 环境 |
| 修复后的首屏截图（3+） | **不足**：可直接用 2 张；首屏/移动端被 N1 挡住 | §7 |
| 演示视频 1–5 分钟 | **未生成**；只有脚本（建议 2:30） | `docs/SUBMISSION.md §5` |
| Session ID | **缺失 / 待确认**：仓库全部文件无记录 | 全仓库检索 |
| 个人介绍 / 联系方式 | **待作者填写**（`【姓名 / 社区昵称】` 等占位） | `docs/SUBMISSION.md §二` |
| 投稿帖文案 | 已有，链接仍写"上线后回填" | `docs/COPY.md §5` |
| 纠错接收渠道 | **未配置**（应如实披露，不要改 `configured` 假装修好） | `public/data/corrections.json` |

### 8.1 截图补齐（先修 N1，再截）

1. 先由代码任务修 N1（tooltip 隐藏规则被 `.hero-stats span` 覆盖）；修后本地重跑本报告 §10 的托管与探针，确认 `visiblePops=0`、`01-hero` 无遮挡。
2. 用真实浏览器（Chrome/Edge 或 Playwright）打开 `http://127.0.0.1:8137/index.html`（或部署后的线上 URL）：
   - `01-hero.png`：1440×900 首屏，确认 59 / 59-59 / 0 与状态行可见、无 tooltip 遮挡；
   - `02-relation-view.png`：已可用，可直接沿用；
   - `03-compare.png`：已可用，可直接沿用；
   - `04-mobile-hero.png`：390×844 首屏（tooltip 修复后重截）；
   - （可选）`05-correction-clean.png`：清空测试文案后重截纠错面板，或直接用 `04-correction` 类画面但不要含"测试请求"字样。
3. 截图要求：不清数字、不 P 图、不裁掉 `connected 0` / "候选·未核验"口径；统一放提交系统指定目录；按 `01-…` 编号。

### 8.2 演示视频补齐（1–5 分钟）

1. 等部署地址可用后录屏（本地录屏会导致"体验地址：待部署"留在画面里，除非明确口播"本地演示"）。
2. 按 `docs/SUBMISSION.md §五` 时间轴：0:00 钩子（首屏 h1 + 大数字）→ 0:20 轨道视图点站 + 车票翻面 + 看原帖证据 → 0:55 切换关系视图（147 边、候选未核验）+ 3 站对照导出 JSON → 1:35 诚实口径（connected 0、人工核验 0、单主题、纠错待配置）→ 2:05 归档/SHA 与收尾。
3. 录制时避开或说明已知点：关系视图点 NO.02 会有 1 条 profile 404（Network 面板可见）；对照六字段为"未说明"要正面解释为"不替作者猜"；纠错面板只演示下载与 `not-submitted` 提示，**不要演示成"已提交"**。
4. 导出后核对：时长 1–5 分钟、首尾无敏感路径（如 `C:\Users\...`）、结尾字幕把"体验地址：待部署"替换为真实链接（未部署就保留"待部署"并口播说明）。
5. 视频文件与格式要求**【待确认：赛事提交系统的视频格式/大小/是否必须上传平台】**。

### 8.3 Session ID 补齐

1. 仓库内无记录，**不能编造**。
2. 从提交入口/赛事平台或使用的 AI 创作工具会话详情中复制 Session ID；先确认平台要求的字段名、长度与格式。
3. 填完后在提交表单预览一次是否为完整 ID（不要截断、不要贴成 URL）。

### 8.4 部署地址补齐（拿到真实 URL 后）

1. 选任一 HTTPS 静态托管，把 `public/` **内部文件**上传为站点根（不要上传整个仓库；不要用已过期的 `.trae-html-share-packages/public/index.html.zip`）。
2. 按 `docs/DEPLOY_CHECKLIST.md §1.6` 用 curl 逐项验 200，并用无痕窗口打开确认首屏（同时确认 N1 已修）。
3. 回填 `config/site.json.siteUrl`（前端不读它，不会让 connected 变 1；如不回填，保持 `connected=0` 如实写）。
4. 同步修改：`docs/SUBMISSION.md §四` 体验地址、`§五` 视频结尾字幕、`docs/COPY.md §5` 投稿帖链接；改完后重跑 `node scripts/archive.mjs`（若数据有变动）。
5. 部署验证通过前，所有材料只写「待部署」，**不得写"线上可访问"**。

---

## 9. 可直接粘贴的投稿字段（草稿，基于当前事实）

> `【】` 为作者本人信息占位，必须替换；体验地址在未部署前保持"待部署"。

```text
作品名：SEE · 公开作品群岛（SEE / Archipelago）

一句话：把 TRAE 赛道里公开可见的作品，收进一份可回源、可复核的群岛快照——不排名、不背书，只帮每个公开作品被看见，并沿真问题找到下一座岛。

赛道 / 主题：校园生活（当前快照唯一主题）

作者：【姓名 / 社区昵称】
身份：【如：TRAE 用户 / 独立开发者 / 学生】
一句话介绍：【如：一个人做的诚实数据小站，偏爱"能查证"胜过"好看"。】
联系方式（可选）：【邮箱或社区主页】

体验地址（未部署时保持此写法）：待部署 —— 部署验证通过后替换为真实 https 地址（同步 SUBMISSION.md §四/§五字幕、COPY.md §5）
当前可运行方式：本地静态预览 public/index.html（纯静态，无后端）

作品简介（150 字内）：
SEE 把 TRAE 赛道公开可见的作品收进一份可回源的群岛快照：59 站全部收录、巡检可达 59/59。作品可逛、可对照、可导出路线；不排名、不背书——收录≠授权，147 条相似边只是算法候选、未经人工核验，双向航线为 0。原帖没说的，标"未说明"。

作品简介（300 字内）：
SEE（公开作品群岛）解决的是"赛道里的公开作品散落、难被发现，也缺一份对数据真实性的交代"。它用一份定期公开快照，把公开作品画成一片群岛：SEE 在中心，作品沿轨道分布，每一站都能点回原帖。
能做的：轨道与关系两种视图；作品票根正反面看档案与核验字段（来源 URL、巡检状态、最近检查时间）；选 2–3 站并排对照，原帖没说的标"未说明"；路线与对照 JSON 可带走；换乘护照只存本机 localStorage。
边界如实说：当前单主题"校园生活"；59 站收录、巡检可达 59/59；双向航线 0、人工核验关系 0；纠错接收渠道尚未配置（下载请求 JSON≠已提交）；已建档案 10 站。

演示视频说明：时长 2 分 30 秒（可在 1–5 分钟内伸缩）。0:00 首屏与大数字；0:20 轨道视图点站、票根翻面、查看原帖；0:55 关系视图（147 条候选边）与 3 站对照导出；1:35 诚实口径（候选未核验、connected 0、纠错待配置）；2:05 归档校验与结尾字幕。全程录真实页面，不改数字。

数据口径一句话：59 站公开收录（indexed 59）≠ 授权/推荐/背书；巡检可达 59/59 只表示原帖能打开；147 条相似边 / 177 个定向候选均为 tfidf-text-v1 算法候选、0 条人工核验；connected=0、跨主题样本 0；变化报告 added 1 / changed 58 / removed 1 / statusChanged 0 只描述公开字段变化；公开纠错记录 0 条；已建档案 10 站。

投稿帖标题（三选一）：
① SEE｜我把 TRAE 赛道的公开作品，做成了一张能回源的群岛地图
② 不打分、不排名，只让每个公开作品被看见 —— SEE 公开作品群岛
③ 59 座岛、0 条假话：一个诚实的 TRAE 作品快照站

投稿帖正文：直接用 docs/COPY.md §5 正文，仅替换末行链接为：
🔗 体验地址：【待部署；部署后替换为真实链接】

转发一句话：SEE 把 TRAE 赛道的公开作品做成一张可回源的群岛地图——不排名、不夸大，收录≠背书。
```

---

## 10. 复现方法（本地）

```bash
cd "C:/Users/35436/Desktop/代码/SEE"
python -m http.server 8137 --bind 127.0.0.1 --directory public
# 浏览器打开 http://127.0.0.1:8137/index.html
# 首屏：确认 59 / 59-59 / 0，状态行"59 站公开快照 · connected 0（尚未核验）"
# 点"关系视图"：147 条边 · 1 个连通分量 · 0 站无候选边；节点不超出地图框
# 对照面板勾选 3 站：13 行；6 档案字段为未说明；桌面无裁切
# 纠错面板：作品下拉 59 项；下载 see-correction-<topicId>-correction.json，submission.state=not-submitted
```

本轮实际使用脚本（临时目录，不在仓库内）：`C:/Users/35436/AppData/Local/Temp/see-deploy-test/run.mjs`。截图与结果 JSON 均已生成；如需复核，可按上表指纹对照。

---

## 11. 未核验事项（不写成通过）

1. **公网部署 / HTTPS / 真实域名 / 真实网络首屏性能**：本轮只测 `127.0.0.1:8137`，未购买或配置托管平台；`siteUrl` 仍为空。
2. **打印 / PDF 对照票根、车票 PNG 落盘**：本轮未测。
3. **真实手机（iOS Safari / 微信内置浏览器）**：仅 Playwright 移动视口模拟（390×844、375 探针）。
4. **无障碍（axe/Lighthouse/读屏）**：未测。
5. **断网 / Service Worker 降级**：未测；代码中暂无 SW。
6. **提交系统要求的截图尺寸/数量、视频格式/时长上限、Session ID 格式、精确截止时刻**：`【待确认】`。
7. **其他并行任务的后续改动**：本报告仅对应 §1.1 指纹；若 `public/` 在此后被修改，需重跑 §10 并重截截图。
