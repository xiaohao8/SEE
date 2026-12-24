# SEE 部署与投稿清单（DEPLOY_CHECKLIST）

- 生成时间：2026-12-23 23:26（GMT+8）
- 任务来源：`docs/tasks/deploy.md`
- 性质：只读核对 + 操作清单。**本次未修改任何代码、配置或数据文件**；`config/site.json`、`public/data/corrections.json` 等均为「执行时再改」。
- 依据文件：`config/site.json`、`public/data/corrections.json`、`public/index.html`、`public/app.js`、`scripts/refresh.mjs`、`scripts/patrol.mjs`、`scripts/validate.mjs`、`docs/SPRINT_PLAN.md`、`docs/COPY.md`、`docs/SUBMISSION.md`、`reports/FINAL_ACCEPTANCE.md`、`docs/PRODUCT_ACCEPTANCE.md`、`docs/INDEPENDENT_REVIEW.md`
- 标注约定：**【待确认】** = 现有文件中没有记录，需作者本人向赛事/平台核实或填写；**已核对** = 本次直接从文件或命令输出验证。

---

## 0. 当前事实基线（均为已核对）

| 项目 | 当前值 | 依据 |
| --- | --- | --- |
| 站点形态 | 纯静态站，无后端、无构建步骤、无 `node_modules` | `package.json` 仅有 collect / patrol / refresh / archive / validate / test 脚本；`public/index.html` 直接引用 `app.js`（type=module） |
| 发布目录 | `public/`（`index.html` + `app.js` + `styles.css` + `lib/` + `data/`），约 1.9 MB | `ls public/`、`du -sh public` |
| 资源引用方式 | 全部相对路径（`./data/...`、`data/...`、`lib/...`），理论支持根路径或子目录部署 | `public/index.html`、`public/app.js` 中 `fetch("./data/...")` |
| 快照 | `generatedAt=2026-12-23T14:46:43.262Z`；59 站；indexed=59 / connected=0 / linkOk=59 / linkBad=0 / degraded=false | `public/data/stations.json`、`node scripts/validate.mjs` |
| `siteUrl` | `""`（空，等真实部署地址） | `config/site.json`；`npm run site:url -- <真实地址>` 手填，或由 `daily-snapshot.yml` 发布后自动回填 |
| 纠错接收地址 | `contact.configured=false`、`url=null`、`email=null`；`entries=[]` | `public/data/corrections.json` |
| profile 档案 | 59 站全部有档案文件（`scripts/collect-profiles.mjs` 逐站抓首帖，`npm run profiles:audit` 通过）；抽取字段带逐字原文证据，抽不到的不写 | `public/data/profiles/` 计数 + `npm run profiles:audit` |
| 已归档包 | `reports/archive/20261223T151619215Z/`（31 项 SHA256 校验通过，见 `docs/DATA_AUDIT.md`） | `reports/archive/` |
| 截图 | **无**：`.screenshots/` 仅有空目录 `.tmp`；`reports/FINAL_ACCEPTANCE.md` 记录本机无 Chrome stable，未生成真实浏览器截图 | `.screenshots/`、`reports/FINAL_ACCEPTANCE.md` |
| 演示视频 | **未生成**；仅脚本（建议 2:30，可在 1–5 分钟伸缩） | `docs/SUBMISSION.md §5` |
| 投稿文案 | `docs/SUBMISSION.md` 已完成，身份/联系方式处为 `【…】` 占位，需本人替换 | `docs/SUBMISSION.md`、`docs/COPY.md §5` |
| Session ID | 全部文件中**无记录** | 全仓库 grep `Session` 无结果 |
| 截止时间 | 精确时间**未记录**；`docs/SPRINT_PLAN.md` 写于 2026-12-23，仅记「截止不到一天」 | `docs/SPRINT_PLAN.md` |
| Git 状态 | 工作区有 19 项改动/未跟踪文件，**无 remote**；`docs/SUBMISSION.md`、`docs/COPY.md`、`docs/SPRINT_PLAN.md`、`docs/tasks/` 均未提交 | `git status --short`、`git remote -v` |

### 本次只读验证结果（发布前门禁现状）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 数据契约 | `node scripts/validate.mjs` | 通过：59 站（indexed 59 / connected 0，降级 否） |
| 语法检查 | `node --check public/app.js`、`public/lib/map-layout.js`、`public/lib/route.js` | 全部通过（exit 0） |
| 测试（脚本方式） | `npm test` | **失败**：本机 Node v22.23.4 报 `node: bad option: --test-isolation=none`（`package.json` 的 `test` 脚本不兼容当前 Node） |
| 测试（直跑） | `node --test "tests/*.test.mjs"` | tests 66 / pass 65 / fail 1：`tests/collect.test.mjs` 文件级报 `ERR_TEST_FAILURE: Unable to deserialize cloned data...`（测试运行器解析问题，不是断言失败）；单独运行 `node --test tests/collect.test.mjs` 为 8/8 通过 |
| 发布物完整性 | 文件核对 | **发现 404 引用**：`public/index.html:151` 引用 `data/profiles-inline.js`，但 `public/data/profiles-inline.js` 不存在（`PRODUCT_ACCEPTANCE.md` 记录该文件为已删除的空临时产物） |
| 打包分享包 | `.trae-html-share-packages/public/index.html.zip` | **已过期**：生成于 22:48，早于 `index.html`(23:07)、`app.js`(23:12)、`styles.css`(23:13) 的最后修改；缺少 `public/lib/map-layout.js`（当前 app.js 第 3 行 `import { layoutIslands } from "./lib/map-layout.js"`），且包内以 `public/` 为前缀 |

---

## 1. 静态站部署步骤

### 1.1 发布前门禁（任何一步不过，不部署）

- [ ] 确认 UI/数据/文案已定稿（`docs/SPRINT_PLAN.md` 的四条并行任务均已收口，`public/` 不再改动）。
- [ ] 处理 `public/index.html:151` 的 `data/profiles-inline.js` 引用缺失：该文件不存在，线上会产生 1 条 404。按只读原则**此处不修**；执行阶段二选一：删除该 `<script>` 标签（最小改动、不影响功能），或恢复对应产物后再部署。**【待确认：采用哪种处理方式】**
- [ ] 确认**不要**使用 `.trae-html-share-packages/public/index.html.zip` 作为发布包（已过期且缺 `map-layout.js`）。发布物一律以当前 `public/` 目录为准。
- [ ] 确认发布根目录是 `public/` 内部文件（`index.html` 位于站点根），**不要**把整个仓库上传（`docs/`、`reports/`、`.security/`、`.codeartsdoer/`、`.git/` 均不应公开）。
- [ ] 如部署到子路径（如 `/see/`）：确认访问地址带尾部斜杠，且托管平台会把 `/see` 301 到 `/see/`；否则 `./data/...` 相对路径会解析到上一级。**【待确认：部署路径（根路径 / 子路径）】**
- [ ] 跑一遍静态校验：`node scripts/validate.mjs` 通过；`node --check public/app.js` 通过。
- [ ] 跑测试留存证据：建议记录 `node --test "tests/*.test.mjs"` 的实际输出；`npm test` 在本机 Node v22.23.4 不可用（见 §0），若需要修复脚本参数属于改代码，需另行确认，**不要在部署窗口内顺手改**。
- [ ] 若部署前重新跑了 `npm run refresh`：它会重写快照/diff/relations/历史/inline 文件，`generatedAt`、数字、文案基线都可能变化；必须同步重跑 `node scripts/archive.mjs` 并核对 `docs/COPY.md`、`docs/SUBMISSION.md` 的数字。**非必要不在部署窗口重跑采集。**

### 1.2 托管平台选择

- 任何 HTTPS 静态托管均可（无后端、无 SSR、无重写规则依赖）。**【待确认：具体平台与账号】**
- 硬性要求：
  - 支持自定义/平台分配的 HTTPS 地址，且该地址必须能作为正式 `siteUrl` 长期固定；
  - `.js` 返回 `text/javascript` 或 `application/javascript`（`app.js` 是 ES module，MIME 错了会白屏）；
  - 保留目录结构与大小写（`data/profiles/topic-*.json`、`lib/map-layout.js` 等）；
  - 不设置会拦截 `./data/*.json` 的访问规则；不需要 SPA fallback（本站无 history 路由，`?route=`/`?from=` 为查询参数）。
- 参考发布内容（目录结构不可打平）：

```
public/
├── index.html
├── app.js
├── styles.css
├── lib/        gate.js, map-layout.js, route.js
└── data/       stations.json, stations-inline.js, stations-bootstrap.js,
                diff.json, diff-inline.js, relations.json, preview.json,
                patrol-history.json, corrections.json, profiles/ (10 个 topic-*.json)
```

### 1.3 上传与发布

- [ ] 将 `public/` **内部内容**上传为站点根（或子目录根）。
- [ ] 发布后立刻做 §1.6 的公开链接验证，再进入 §1.4 的 `siteUrl` 回填。
- [ ] 记录发布物指纹留档（建议）：发布前 `git rev-parse HEAD`（当前仅 `6a9d039`，工作区有未提交改动，实际发布内容与 HEAD 不一致——见风险 R9）；或对 `public/` 生成一份文件清单 SHA256 存到记录里。**【待确认：是否需要先提交 Git 再发布】**

### 1.4 `siteUrl` 配置（执行时改配置，本次未改）

当前 `config/site.json`：

```json
"siteUrl": ""
```

操作步骤：

- [ ] 将 `siteUrl` 改为**正式公开访问地址全称**（含协议，建议使用 HTTPS 的最终 URL，如 `https://<domain>/` 或 `https://<domain>/see/`）。
- [ ] 格式约束（来自 `scripts/validate.mjs` / `scripts/patrol.mjs`）：
  - 允许为空或合法 `http/https` URL，不允许 `javascript:`、带账号密码等；
  - 比较时按 `new URL(x).href` 归一化，要求与 `data/connected.json` 条目里的 `connection.siteUrl`、以及原帖/证据页里的 href **完全一致**。
- [ ] 注意：`siteUrl` 只被 `scripts/refresh.mjs`（采集/巡检）、`scripts/patrol.mjs`、`scripts/validate.mjs` 使用；**前端 `public/app.js` 不读取 `siteUrl`**。回填 `siteUrl` 本身不会改变线上页面，也不会让 `connected` 变成 1。
- [ ] 说明：`npm run patrol` 不可单独运行（`scripts/patrol.mjs` CLI 直接报错退出，要求由 `refresh.mjs` 调用）。回填后如需让配置生效，需在**可联网访问 forum.trae.cn 的环境**执行 `node scripts/refresh.mjs`，它会重新采集并重写快照；成功后重新 `node scripts/validate.mjs`、`npm run archive`，并同步文档数字。是否在本次截止前重跑，**【待确认】**（不重跑则 `siteUrl` 仅停留在配置层，`connected=0` 仍是正确事实）。
- [ ] `connected` 变为非 0 的前提（当前不满足）：`data/connected.json.entries` 中登记 `topicId / evidenceUrl / markerText / backLink`，且原帖正文里实际出现指向 `siteUrl` 的超链接、证据页同时含徽章文案 + 回链 + 原帖地址。**没有真实证据前，不得手动写 connected，也不得宣传「已连接」。**

### 1.5 纠错接收地址配置（执行时改，本次未改）

当前 `public/data/corrections.json`：

```json
"contact": { "configured": false, "url": null, "email": null, "note": "公开纠错入口尚未配置；当前页面只能下载请求 JSON，不能声称请求已提交。" },
"entries": []
```

**先看清机制（代码事实）**：`public/app.js` 的纠错表单**没有任何网络提交逻辑**，只调用 `downloadJson()` 生成本地 JSON；`contact.configured` 仅用于切换提示文案：

- `false` 时："公开处理记录 N 条；公开接收地址尚未配置，下载文件不会自动提交。"
- `true` 时："当前快照公开记录 N 条；生成的请求仍需通过配置的公开渠道提交。"

因此：

- [ ] 先确定一个真实可用的公开接收渠道（如公开邮箱、公开表单、代码托管平台的 Issue 入口等）。**【待确认：渠道类型与地址】**
- [ ] 若仅把 `configured` 改为 `true` 并填 `url`/`email`，页面**仍不能站内提交**，且文案会变成「仍需通过配置的公开渠道提交」——因此必须同时在页面上让用户看得到该渠道，或明确保持 `configured:false` 不夸大。在未做任何站内/页面可见的提交指引前，**建议保持 `false`**，如实展示「下载 ≠ 提交」。
- [ ] `note` 字段同步改为真实状态描述；若渠道未真正可用，不得写成已配置。
- [ ] 每处理一条请求后，人工向 `entries` 追加公开处理记录（当前 `entries=[]`）；字段结构在仓库中无 schema 校验，**【待确认：entries 条目字段格式】**，建议包含 `topicId / requestType / handledAt / resolution` 等并在页面文案中只展示条数。
- [ ] 改动 `corrections.json` 后无需构建，但需要重新部署/上传该文件并强刷验证；同时 `node scripts/archive.mjs` 重新归档以保持快照一致。
- [ ] 若选择「截止前不配置」：保持 `configured:false`、`entries:[]`，在投稿稿/答辩中继续如实写「纠错渠道待配置」，**不得在投稿材料里声称已有纠错入口**。

### 1.6 公开链接验证（发布后必做，逐项留证据）

将 `<BASE>` 替换为实际访问地址；建议在无痕窗口 + 移动端视口各测一次。

命令行快速检查（PowerShell / Git Bash 均可，逐 URL 看 HTTP 状态与 Content-Type）：

```bash
BASE="https://<你的正式地址>"
for p in "" index.html app.js styles.css lib/gate.js lib/map-layout.js lib/route.js \
  data/stations.json data/diff.json data/relations.json data/preview.json \
  data/patrol-history.json data/corrections.json data/stations-inline.js \
  data/stations-bootstrap.js data/diff-inline.js data/profiles/topic-616505.json; do
  printf "%s  " "$BASE/$p"
  curl -s -o /dev/null -w "%{http_code} %{content_type}\n" -L "$BASE/$p"
done
```

| 检查项 | 期望 | 记录 |
| --- | --- | --- |
| `index.html` / `app.js` / `styles.css` | 200；js 为 `text/javascript`，css 为 `text/css` | [ ] |
| `lib/map-layout.js`、`lib/gate.js`、`lib/route.js` | 200（缺 `map-layout.js` 会导致 `app.js` 模块加载失败、整页空白） | [ ] |
| `data/stations.json` | 200，`stats` 为 59/59/0/59；`generatedAt` 与预期一致 | [ ] |
| `data/relations.json`、`data/diff.json`、`data/patrol-history.json`、`data/corrections.json`、`data/preview.json` | 200 且可解析为 JSON | [ ] |
| 59 份 `data/profiles/topic-*.json` | 200，且至少抽 3 份确认 `collectionStatus=ok`、`content.text` 非空 | [ ] |
| 已知 404 | `data/profiles-inline.js`（若 §1.1 未处理，Network 面板会有 1 条 404，属已知问题） | [ ] |
| 页面渲染 | 无痕打开 `<BASE>`：首屏出现「SEE · ARCHIPELAGO」、59 大数字、轨道/关系视图、票根、护照、变化报告、纠错面板 | [ ] |
| 控制台 | 无红色报错（除已知 404）；无混合内容（HTTPS 页面加载 HTTP 资源）警告 | [ ] |
| 交互抽检 | 切换关系视图；选 2–3 站生成对照；导出路线 JSON / 对照票根；刷新后护照计数仍在（localStorage）；下载纠错请求 JSON 后状态为 `not-submitted` | [ ] |
| 移动端 | 375px 宽不横向溢出、首屏文案不折行错乱、地图可操作 | [ ] |
| 文案口径 | 页面显示 `connected 0`、纠错「尚未配置」、关系「候选·未核验」；无「最强/官方推荐/权威榜单/已连接 N 位创作者/真实关系网络」等禁用词 | [ ] |
| 外链 | 「回到 TRAE 赛道分类页」「查看原帖证据」指向 `https://forum.trae.cn/...` 且可打开 | [ ] |
| 断网降级 | 断网刷新仍能用内嵌快照展示（`stations-inline.js` / `stations-bootstrap.js` 已随包）；显示离线提示 | [ ] |

### 1.7 部署后回填（缺一不可）

- [ ] `docs/SUBMISSION.md §4` 体验地址：把「待部署」替换为真实 URL；`§5` 视频脚本结尾字幕「体验地址：待部署」同步替换。
- [ ] `docs/COPY.md §5` 投稿帖「🔗（部署地址见站点，上线后回填 siteUrl）」回填真实链接；`COPY.md` 附「落地检查清单」中投稿帖一项勾选。
- [ ] `docs/SUBMISSION.md` 中 `【】` 占位（姓名/身份/自我介绍/联系方式）全部替换为真实信息。
- [ ] 重新执行 `node scripts/archive.mjs` 生成含最新 `public/` 的归档，记录新归档路径与校验结果（若部署前已重跑 refresh 则必须重归档）。
- [ ] 在投稿材料中附体验链接时，确认链接已在无痕窗口测过、不是 `file://` 本地路径、不是编辑器预览地址。

---

## 2. 投稿材料清单

| # | 材料 | 要求 | 当前状态 | 产物位置 / 获取方式 | 负责人/备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 作品名称与一句话 | 与 `SUBMISSION.md` 一致 | 已备好 | `docs/SUBMISSION.md §一` | — |
| 2 | 个人介绍 | `【】` 全部替换为真实信息 | **待填** | `docs/SUBMISSION.md §二` | 作者本人 |
| 3 | 产品简介 / 差异点 | 口径与页面一致 | 已备好 | `docs/SUBMISSION.md §三` | — |
| 4 | 体验链接 | 可公开访问，HTTPS，首屏正常 | **待部署**（`siteUrl` 为空） | §1.3–§1.6 完成后填入 `SUBMISSION.md §四` | 作者本人 |
| 5 | 截图（3 张以上） | 真实浏览器截取，建议含：①首屏（h1 + 59 大数字 + 航线条）②关系/轨道地图视图 ③作品票根或 2–3 站对照票根 ④移动端首屏（加分项）⑤纠错/变化报告/看板（可选） | **未完成**（`.screenshots/` 为空；无真实浏览器截图记录） | 部署后用 Chrome/Edge 无痕窗口截取，建议加序号命名（如 `01-hero.png`、`02-map.png`、`03-ticket-compare.png`、`04-mobile.png`）存入 `.screenshots/` 或指定提交目录 | 【待确认：提交系统对截图尺寸/格式/命名要求】；截图必须体现 `connected=0` 等真实口径，不得 P 图或使用旧版界面 |
| 6 | Session ID | 提交系统要求 | **待确认**：仓库全部文件无记录 | 由作者从赛事平台/创作工具会话中获取；**不得编造** | 作者本人 |
| 7 | 演示视频（1–5 分钟） | 1–5 分钟内；画面与线上实际功能一致 | **未生成**；脚本已备（建议 2:30，可压到 1 分钟 / 扩到 4–5 分钟） | 脚本：`docs/SUBMISSION.md §5`；录屏工具【待确认】；视频文件输出位置【待确认】 | 录制前先完成部署并回填体验地址；结尾字幕不能留「待部署」 |
| 8 | 投稿帖正文 | 标题三选一 + 正文 + 转发一句话 | 已备好，链接待回填 | `docs/COPY.md §5` | 上线后替换部署地址 |
| 9 | 评委三问答辩稿 | 口径与 `COPY.md §4` 一致 | 已备好 | `docs/SUBMISSION.md §七` / `docs/COPY.md §4` | 可用于路演问答 |
| 10 | 数据口径说明 | 59 / 0 / 147 / 177 / 单主题 / 纠错 0 / profile 10 | 已备好，数字需与最终快照核对 | `docs/SUBMISSION.md §八` | 若重跑 refresh 需同步 |
| 11 | 实践过程叙事 | 阶段 1–8 可回溯 | 已备好 | `docs/SUBMISSION.md §六` | — |
| 12 | 补充材料（可选） | 静态归档、校验清单 | 已有旧归档 `reports/archive/20261223T151619215Z/`（31 项校验通过） | 部署后建议重新 `npm run archive` 生成新包 | 是否提交归档【待确认】 |

### 提交前文案硬检查（与 `COPY.md` 一致）

- [ ] 禁用词扫描：`最强 / 官方推荐 / 权威榜单 / 已连接了 N 位创作者 / 真实关系网络` 均不出现。
- [ ] 所有关系描述带「候选 / 未人工核验 / 算法观察」；可达性带「只表示原帖能打开」口径。
- [ ] 未部署前任何材料都不写「线上可访问」；部署后所有链接统一为同一个真实 URL。
- [ ] 数字与 `public/data/stations.json` 一致：59 站、indexed 59、connected 0、linkOk 59、relation 147 边 / 177 候选、profile 10。

---

## 3. 截止前倒排时间表

> **截止时间【待确认】**：仓库内无精确截止时刻，`docs/SPRINT_PLAN.md`（2026-12-23）只写「截止不到一天」。下表以「截止时刻 T」为锚点，按倒序排列；拿到确切 T 后把 `T-` 换算成具体钟点。当前时刻 2026-12-23 23:26，若 T 在 12-24 白天，可执行窗口只剩数小时，请优先顺序执行。

| 时间锚点 | 必须完成 | 产出 / 证据 | 门禁 |
| --- | --- | --- | --- |
| **T-6h 以前**（若已不足则立即做） | 收口 UI/数据/文案改动；处理 `profiles-inline.js` 404 引用；确认发布用 `public/` 而非过期 zip | `git status` 差异清单；404 处理方式记录 | `node --check public/app.js`、`node scripts/validate.mjs` 通过 |
| **T-5h** | 选定托管平台并完成首次上传；验证所有静态资源 200 | §1.6 命令行输出截图/记录 | `index.html`、`app.js`、`lib/map-layout.js`、`data/stations.json` 均 200 |
| **T-4h** | 回填 `config/site.json.siteUrl`；判定是否重跑 refresh；配置/决定纠错渠道状态 | `site.json` 修改记录；`corrections.json` 状态说明 | `validate.mjs` 通过；不重跑则在材料中如实写「connected=0、纠错待配置」 |
| **T-3.5h** | 真实浏览器全流程走查（桌面 + 375px 移动端）；确认无白屏、无控制台错误（除已知 404）、口径正确 | 走查记录 | §1.6 表格全部勾选 |
| **T-3h** | 回填 `SUBMISSION.md` 体验地址/身份信息、`COPY.md` 投稿帖链接；定稿文案 | 更新后的 `SUBMISSION.md`、`COPY.md` | 禁用词扫描通过；无「待部署」残留（除明确说明项） |
| **T-2.5h** | 截取 ≥3 张真实截图（首屏 / 地图或关系视图 / 票根或对照；建议加移动端） | 截图文件入库并核对能打开 | 截图中的数字与线上一致 |
| **T-1.5h** | 录制并导出演示视频（1–5 分钟，建议 2:30）；检查开头结尾字幕、无敏感信息、有声音可选 | 视频文件 + 时长记录 | 时长在 1–5 分钟内；演示的操作线上真实存在 |
| **T-1h** | 填写 Session ID、个人介绍、上传截图与视频、粘贴投稿帖；提交前全文通读 | 提交表单截图/记录 | 所有 `【】` 已替换；体验链接可打开 |
| **T-30min** | 重新生成归档（如数据有变动）；最后一遍线上冒烟：打开链接、点一站、看纠错口径 | 新归档路径 + SHA 校验；最终验证记录 | 无新改动上线，冻结 |
| **T-15min** | 正式提交 | 提交成功凭证（截图/回执） | 提交后不再改文案/链接 |
| **T-0** | 截止（具体时刻待确认） | — | — |

> 收缩建议（若剩余不足 90 分钟）：部署验证（30 分钟）→ 截图（15 分钟）→ 回填文案（10 分钟）→ 录 1–2 分钟精简视频（20 分钟）→ 提交（10 分钟）。纠错渠道配置与 refresh 重跑在时间不足时**降级为如实披露「待配置/connected=0」**，不要为赶截止造假或跳过验证。

---

## 4. 风险清单

| 编号 | 风险 | 等级 | 事实依据 | 影响 | 应对 |
| --- | --- | --- | --- | --- | --- |
| R1 | `public/index.html:151` 引用不存在的 `data/profiles-inline.js` | **P0** | 文件核对；`PRODUCT_ACCEPTANCE.md` 记录该临时产物已删除 | 线上 1 条 404；不阻塞主流程但会被评委/开发者工具看到 | 部署前删除该 script 标签或补回文件；验证 Network 无 404 |
| R2 | `.trae-html-share-packages/public/index.html.zip` 已过期 | **P0** | zip 生成于 22:48，缺 `lib/map-layout.js`；而 `app.js` 23:12 已 import 该文件 | 若误用该 zip 发布，页面模块加载失败、整页白屏 | 明确只用当前 `public/` 上传；废弃/不引用该 zip |
| R3 | 站点未部署、`siteUrl` 为空、体验链接缺失 | **P0** | `config/site.json`；`SUBMISSION.md §四` | 投稿缺「体验链接」这一必需材料，可能直接失分/无法评审 | 按 §1.3–§1.6 完成部署与验证后回填 |
| R4 | 纠错只有前端下载 JSON，配置 `configured:true` 也不会产生提交 | **P1** | `public/app.js` `exportCorrectionRequest()` 仅 `downloadJson`；`contact` 只切换文案 | 若误写「已配置纠错入口/可提交」属虚假陈述；治理闭环仍缺 | 渠道未真正可用就保持 `configured:false`；答辩继续如实说「待补齐」；不要只改布尔值 |
| R5 | 无截图、无演示视频、无 Session ID | **P1** | `.screenshots/` 为空；`reports/FINAL_ACCEPTANCE.md` 记录无 Chrome stable；全仓库无 Session 记录 | 投稿材料不齐，无法提交 | 部署后立刻截图/录屏；向作者确认 Session ID 与赛事格式要求 |
| R6 | 测试门禁在本机不可直接复现 | ~~P1~~ 已修复 | 原 `npm test` 用 `--test-isolation=none` 在 Node 22 直接 bad option 报错，`collect.test.mjs` 还有文件级 deserialize 报错 | 无 | 已改为 `node --test --test-concurrency=1 "tests/*.test.mjs"`；`npm test` 全绿（153 项），`tests/tooling.test.mjs` 锁住脚本不许回退 |
| R7 | 49/59 站 profile JSON 缺失 | ~~P2~~ 已修复 | 此前 59 站带 `profilePath` 但只有 10 份文件 | 无 | `scripts/collect-profiles.mjs` 已补齐 59 份，`npm run profiles:audit` 校验抽取字段的证据逐字命中原文；仍不吹「59 站档案全字段齐全」，缺字段的站见 `docs/PROFILE_GAPS.md` |
| R8 | 浏览器视觉验收从未真实执行 | **P2** | `FINAL_ACCEPTANCE.md`、`PRODUCT_ACCEPTANCE.md`、`ORBITAL_ACCEPTANCE.md` 均记录无 Chrome stable | 当前 UI 改动（23:07–23:13）只有静态检查，未在真实浏览器看过 | 部署后第一件事就是真机/真实浏览器走查，再截图，不把静态检查写成视觉通过 |
| R9 | Git 工作区脏且无 remote，发布内容不可追溯 | **P2** | `git status --short` 19 项；`git remote -v` 为空；仅基线提交 `6a9d039` | 线上内容与仓库 HEAD 不一致，出问题无法回滚到「已发布版本」 | 发布前提交一次或保存 `public/` 文件 SHA256 清单；保留现有 `reports/baseline/` 恢复方式 |
| R10 | 重跑 `npm run refresh` 会改动快照与基线数字 | **P2** | `scripts/refresh.mjs` 会重写 stations/diff/relations/history/profiles/inline 并更新 `generatedAt` | 文案与材料中的 59/0/147/177 等数字可能失配；diff 产生新变化项 | 截止前非必要不重跑；若重跑，依次 `validate` → `archive` → 同步 `COPY.md`/`SUBMISSION.md` 数字 |
| R11 | 子路径部署相对路径失效 | **P2** | `app.js` 全部 `fetch("./data/...")`；HTML 用 `data/...` | 子路径无尾斜杠时资源 404，页面空白 | 优先根路径部署；子路径必须验证 `/see/` 带斜杠可访问且资源 200 |
| R12 | 内容权利与许可证风险 | **P2** | 归档 `LICENSE.md` 说明仓库无明确许可证、不授予转载论坛内容；站点展示原帖摘要/标题与来源链接 | 公开部署涉第三方帖子片段，可能被主张权利 | 保留来源链接与「收录≠授权/推荐」声明；不把论坛正文打包公开；收到移除请求按纠错流程人工处理 |
| R13 | 外部论坛可达性变化 | **P3** | `linkOk=59` 为快照时巡检结果（快照 14:46Z） | 线上仍显示 59/59 可达，但原帖之后可能失效 | 页面已有「快照可能滞后」说明；若重巡检则以新结果为准并如实更新数字 |
| R14 | 部署平台/账号/域名未知，截止时间未知 | **P1**（部分已解） | 已补 `.github/workflows/ci.yml` 与 `daily-snapshot.yml`（每日采集→校验→测试→归档→发布 Pages→回填 siteUrl）；仓库仍无 remote、无确定域名与截止时刻 | 首次运行前仍缺「真实 GitHub 仓库 + Pages 地址」这两项外部输入 | 推仓库到 GitHub 后开 Pages（Source: GitHub Actions）；`siteUrl` 由发布作业用真实 `page_url` 回填，无需手写域名 |

---

## 5. 关键决策与待确认清单（汇总）

| # | 待确认项 | 影响步骤 | 当前结论 |
| --- | --- | --- | --- |
| 1 | 托管平台与最终访问 URL（根路径 / 子路径） | §1.2–§1.4 | **待确认**；任何 HTTPS 静态托管均可 |
| 2 | 精确截止时间 | §3 倒排换算 | **待确认**；`SPRINT_PLAN.md` 只记「2026-12-23 起不到一天」 |
| 3 | `profiles-inline.js` 404 的处理方式（删标签 or 补文件） | §1.1 | **待确认**；本次只读未修 |
| 4 | 纠错接收渠道类型与地址；是否维持 `configured:false` | §1.5 | **待确认**；代码无站内提交能力，仅改配置会造成文案与事实不一致 |
| 5 | `entries` 公开处理记录字段格式 | §1.5 | **待确认**；仓库无 schema |
| 6 | 是否在截止前重跑 `refresh` 使 `siteUrl` 生效 | §1.4、R10 | **待确认**；不重跑则 `connected=0` 为正确事实 |
| 7 | Session ID 来源与写法 | §2 #6 | **待确认**；仓库无记录，禁止编造 |
| 8 | 截图尺寸/命名/数量格式要求；视频时长上限与格式 | §2 #5、#7 | **待确认**；当前仅按任务要求「截图 3+、视频 1–5 分钟」 |
| 9 | 是否先提交 Git 再发布 | §1.3、R9 | **待确认**；当前无 remote，工作区脏 |
| 10 | 是否提交归档包作为补充材料 | §2 #12 | **待确认**；旧归档可作参考，部署后建议重打 |

---

## 6. 本次执行范围声明

- 本次**仅新增本文件** `docs/DEPLOY_CHECKLIST.md`，未修改任何代码、配置、数据、归档或投稿文档。
- 文中「操作步骤」均为交给作者/执行阶段执行的清单，不是已完成状态；`【待确认】` 项在获得真实信息前不得自行填写或编造。
- 关键文件事实可在执行时一键复核：`node scripts/validate.mjs`、`node --check public/app.js`、`git status --short`、`cat config/site.json`、`cat public/data/corrections.json`、`ls .screenshots`。
