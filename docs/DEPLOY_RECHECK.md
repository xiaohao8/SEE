# SEE 部署复验与整包重新部署手册（DEPLOY_RECHECK）

- 对应任务：`docs/tasks/fix-deploy.md`（原文：「只写docs/DEPLOY_RECHECK.md。核线上与本地哈希差异、siteUrl/canonical/og、lib与data同源200清单，给出停写后整包重新部署的逐步清单与验收命令。不要部署。」）
- 目标线上站点：`https://37ric3wm347dgeuvcxc.traesite.cn/`（Site ID：`37ric3wm347dgeuvcxc`）
- **绑定测试快照**：本地 `public/` 在 **2026/12/24 18:29:11** 一次性读入内存的快照，共 **128 个文件 / 4,544,542 B**，聚合 SHA-256：
  `f7ea989ec1633457caad8994ac776f3fcf72efd37782e0463c7fc15e006d1d8e`
  本报告所有浏览器测试、隔离构建复现、线上哈希比对与脚本自测均严格针对这份内存快照（线上 HTTP 拉取在 **18:29–18:30** 完成，窗口结束 **2026/12/24 18:30:26**）。
- 生成与写入时间：**2026/12/24 18:33:48**（UTC+8）。

---

## 0. 执行边界与一页结论

### 0.1 本轮执行边界（做了什么 / 严格没做什么）

- **本轮对 SEE 仓库只写了一个文件：`docs/DEPLOY_RECHECK.md`（本文件）。** 未修改 `public/`、`config/`、`scripts/`、`dist/`、`package-lock.json`、`tests/`，未运行 git commit。
- **本轮未执行部署**：未调用 `deployments create`、`deployments rollback`、`sites refresh-screenshot`，未向线上上传任何字节。对 Trae CLI 只做了只读 `--help`、`check`、`sites get` 探测。
- **本轮未在仓库内运行写入型命令**：未跑 `check-versions.mjs --fix`、未在仓库内跑 `npm run standalone`、未跑 `submission-pack.mjs`。所有构建复现均在**操作系统临时目录（仓库外）**的副本上进行，用完即删。
- **诚实口径声明（为什么报告里同时出现绑定快照指纹与写入时实时指纹）**：复验期间，仓库的 `public/` 仍被并行任务（数据线 `fix-p0`、UI 线、构建线 `fix-build`、meta 线 `fix-site` 等）持续修改，**尚未停写**。本报告把「测试绑定的内存快照结果」与「写入时工作区实时状态」分栏如实列出，绝不用后一个状态冒充测试过的状态。仓库内 `app.js`、`index.html`、`styles.css`、`dist/see-standalone.html`、`submit/see-submission.zip`、`docs/PACK_MANIFEST.md`、`docs/SITE_FINAL.md` 的变化均为并行任务写入。

### 0.2 核心结论速览

| # | 结论 | 关键证据（实测） | 发布前动作 |
| --- | --- | --- | --- |
| 1 | **线上当前仍是 17:43 坏版，必须整包重新部署才能修复** | 线上 `app.js` 仍为 117,904 B（`?v=7c742638`，SHA 前 12 位 `9f86367c4a66`）；线上浏览器实测 6 项失败：关系视图 0 条边、数据屏 KPI = 0、JS `ReferenceError: sourceCounts is not defined`、外部 raw github 404、GitHub 状态显示「暂不可用」、F12 红错合计 4 条（1 console.error + 3 Log） | 停写后按第 5 节整包部署到**现有** Site ID `37ric3wm347dgeuvcxc`（不要新建替代站点） |
| 2 | 线上 128 个路径全部 HTTP 200，与绑定快照差异精确收敛在 **4 个文件** | HTTP 200 = **128/128**；SHA-256 与绑定快照一致 = **124/128**；DIFF 仅为 `app.js`、`index.html`、`motion.js`、`styles-immersive.css` | 整包部署后用 `verify-online.mjs` 比对停写后新生成的 manifest，要求 128/128 全一致 |
| 3 | `lib` 与 `data` 同源资源线上已全量就绪 | `lib/` **11/11**、`data/` 顶层 **10/10**、`data/profiles/` **100/100**，合计 **121/121 HTTP 200 且 SHA-256 与本地一致** | 数据与模块层无需单独补传；部署后仍须用脚本全量复验 |
| 4 | **本地工作区尚未停写，且当前版本号门禁未过（新发现的实时阻断）** | 绑定窗口 75 秒内 `app.js` 从 118,533 B 被改为 120,913 B；写入本文件时（2026/12/24 18:33:48）实时聚合已变为 `91d4f3e308502756…`，实时 `check-versions.mjs` **exit 0**（`?v=` 与最新内容哈希不一致）；npm test 在并发改动期间实测 **291/292**（仅挂 `perf-assert.test.mjs:117` 的 ?v= 哈希断言） | **必须先正式停写所有并行线**，再由部署负责人在停写后执行 `check-versions.mjs --fix` 并跑通门禁，**之后**才能冻结 manifest |
| 5 | `siteUrl` / `canonical` / `og` 本地已修好、线上未同步 | 本地 `siteUrl` 已于 18:12 被 `fix-site` 设为 `https://37ric3wm347dgeuvcxc.traesite.cn/`，本地 HTML 有 canonical(1)、og:url(1) 与绝对 og:image；线上 HTML 三者均未生效（og:image 仍为相对路径） | 保留当前非空 `siteUrl`（无需重跑 set-site-url）；部署后按 §5 阶段 6 线上复核 meta |
| 6 | 离线打包 canonical 自检冲突**已于 18:17:18 被并行线修复**，但仓库 dist 落后于持续变动的源码 | 18:16 隔离构建曾因 canonical 报外链自检失败；18:17:18 `build-standalone.mjs:107-108` 豁免 canonical 后，绑定快照在仓库外临时构建 **exit 0**（972,671 B，selfCheck.ok=true）。但仓库现有 `dist/see-standalone.html`（972,901 B，mtime 2026/12/24 18:26:29）与绑定快照复现产物不一致（因 `app.js`/`styles.css` 在打包后又被改） | 停写并通过阶段 1 门禁后，重新执行 `npm run standalone` 与提交包打包，确保 dist、ZIP、public/ 同源一致 |
| 7 | **部署上下文与路由模式硬约束** | 普通 shell 下 `trae-deploy.exe check` / `sites get` 返回 `MISSING_RUNTIME_CONTEXT`（退出码却是 0，须解析 JSON `ok`）；`public/` 128 文件 > 官方 StaticWeb 99 文件上限（4.54 MB 远低于 50 MiB） | 必须在具备 Trae 部署上下文的会话/官方部署技能中执行，并走 `prepare-static-function.mjs` 适配器（`function-web`），详见 §4 |
| 8 | **严格 F12 红错口径本地未全过（论坛 CORS Log）** | 绑定快照功能断言全过（KPI 6、关系 246、轨道 100、GitHub 同源、移动端溢出 0），但首屏自动 `refreshLiveWorks(false)` 跨域拉论坛 `latest.json` 产生 **2 条 `Log.entryAdded` CORS 红错**，严格模式 `smoke-browser.mjs` exit 1（诊断 `SMOKE_STRICT_LOG=0` 为 exit 0） | 若上线硬门禁要求 F12 红字 = 0，须由代码线在停写前处理该自动跨域请求；或由负责人书面批准 CORS 豁免并在验收记录中写明 |
| 9 | UI 裁判剩余 P0 未清 | `docs/JUDGE_RECHECK.md` 综合 61/100（本地 65 / 线上 55），剩 P0-3（对照可选入口：绑定快照实测可见 select/checkbox 均为 0）、P0-4（抽屉档案对比度 1.40:1 / 1.23:1）、P0-5（首屏数字与文案口径）；docs/BUILD_FINAL.md 截至写入时尚未生成 | 负责人决定「清完剩余 P0 再发」或「先替换线上坏版止损、如实记录剩余 UI 已知项」 |

---

## 1. 线上与本地哈希差异

### 1.1 哈希聚合算法与总体对比

聚合算法与 `docs/DEPLOY_READY.md` §4.2 一致：遍历目录内所有文件，按 **POSIX 相对路径**（正斜杠分隔）JS 默认字典序 `sort()` 排序，每行拼接 `"<64位小写sha256>  <相对路径>"`（哈希与路径之间为**两个空格**），以 `\n` 连接（**末尾无换行**），对整体 UTF-8 字符串再取 SHA-256。

| 指标 | 本地绑定快照 public/（2026/12/24 18:29:11） | 线上 https://37ric3wm347dgeuvcxc.traesite.cn（18:29–18:30 实测） | 对比结论 |
| --- | --- | --- | --- |
| 统计文件数 | 128 | 128（按本地 128 个相对路径逐一请求） | 相对路径集合无线上缺失 |
| 文件总字节数 | 4,544,542 B | 4,539,454 B（同 128 路径线上字节合计） | 本地比线上多 5,088 B，来自下表 4 个差异文件 |
| 聚合 SHA-256 | `f7ea989ec1633457caad8994ac776f3fcf72efd37782e0463c7fc15e006d1d8e` | `5a53fd40e70e8881ffb168af37fbdce73e9bef5c0cdee48f5061231f7adb526d` | **不一致** |
| HTTP 200 数量 | 本地文件均可读 | **128/128** | 线上 128 个路径全部 HTTP 200 |
| SHA-256 与本地一致数量 | — | **124/128** | 4 个文件字节级不同，其余 124 个完全相同 |
| 首页不带参数 `GET /` | 对应本地 index.html（17,759 B） | HTTP 200，16,708 B，SHA-256 `991d2815b5016bce5aac85b76ec9c96e2878b9230eef2c8f2a58c58407bb2ba5` | 线上首页与线上 index.html 一致（旧版） |

> 重要更正（勿沿用旧报告「线上是好的」结论）：`docs/JUDGE_FINAL.md`（17:26–17:58）曾记录线上关系视图正常；但 17:48–18:07 之间线上被替换成了 17:43 的坏版（`app.js?v=7c742638`、SHA 前 12 位 `9f86367c4a66`）。本报告线上数据均为 18:29–18:30 实时拉取的实测值。

### 1.2 绑定快照与线上的 4 个哈希差异文件（完整 SHA-256）

| 相对路径 | 本地绑定快照字节 | 线上字节 | 本地快照 SHA-256 | 线上 SHA-256 | 线上 HTTP |
| --- | ---: | ---: | --- | --- | ---: |
| `app.js` | 118,533 | 117,904 | `31aa3280ad47327d085551e9db9acb12d4eeb79d2d7c88a9218606840abdc319` | `9f86367c4a66df5cf176a809b1041b3ec3071a86d60751434bd4c4397c7b5f7d` | 200 |
| `index.html` | 17,759 | 16,708 | `2c698c050fefb004c33aff86e10a2cf05620cdfb91a1c0a5ecda704c8ada02bb` | `991d2815b5016bce5aac85b76ec9c96e2878b9230eef2c8f2a58c58407bb2ba5` | 200 |
| `motion.js` | 33,870 | 33,507 | `f898a9aceabdb5d84fc2457a504f465be8b3624bd48d22ea9b2df3b81af2e927` | `3b01ab6bc8dd4cd3f9f750e17f429a065b4f8c64ce7e88019cef088e233cd825` | 200 |
| `styles-immersive.css` | 29,850 | 26,805 | `057aa70ca4526b2c841585d7ad66a1e0fc081c6bf08686a8845b564c38ea6875` | `de27d627c25fad3223d69eb1ec77bcb1fb0ebfc9511a2a02c1443ad3a16d1863` | 200 |

差异原因定位：

- `app.js`：本地绑定快照为 18:29 修复版（118,533 B，且快照后并行线还在改它）：第 20 行 `GITHUB_WORKS_URL = "./data/github-works.json"` 已改同源；数据屏已用局部站点来源计数消除 `sourceCounts` ReferenceError；已恢复 `data-map-view` 点击绑定。线上仍是 17:43 未修复版（117,904 B）。
- `index.html`：本地绑定快照 17,759 B（18:25:30 并行 UI/meta 更新版），含 `app.js?v=c76d11c3` 以及 18:12 注入的 canonical / og:url / 绝对 og:image；线上 16,708 B，引用 `app.js?v=7c742638` 且无上述三项绝对 meta。
- `motion.js`：本地 33,870 B vs 线上 33,507 B（两边 HTML 均写 `motion.js?v=5`，手工整数 `?v=` 未随内容变化递增）。
- `styles-immersive.css`：本地 29,850 B vs 线上 26,805 B（两边 HTML 均写 `styles-immersive.css?v=5`）。

### 1.3 测试窗口内工作区漂移与写入时实时状态（实证「未停写」）

这部分专门记录「为什么部署前必须停写」，全部为只读复算实测：

| 采样时刻 | public/ 文件数 | 总字节数 | 聚合 SHA-256 | 说明 |
| --- | ---: | ---: | --- | --- |
| 绑定快照 2026/12/24 18:29:11 | 128 | 4,544,542 | `f7ea989ec1633457caad8994ac776f3fcf72efd37782e0463c7fc15e006d1d8e` | 本报告浏览器/构建测试的唯一绑定基准 |
| 测试窗口结束 2026/12/24 18:30:26 | 128 | 4,546,922 | `1af9c713bf434a239f07bb85740f75b9c7730a85eb24222b247ef3f3ef83f042` | 窗口约 75 秒内发生 1 个文件变动：`app.js`（118,533 B → 120,913 B）（`unchangedAtEnd=false`） |
| 本文件写入时 2026/12/24 18:33:48 | 128 | 4,547,126 | `91d4f3e3085027562e5efa2f5c9d18d558ac7b4785bd14ab0795dfcaf2c063c8` | 相对绑定快照变化的文件：`app.js（118533→120913 B）`、`index.html（17759→17759 B）`、`styles.css（105213→105417 B）` |

写入时实时只读门禁状态（2026/12/24 18:33:48）：

- `node scripts/check-versions.mjs`（只读，不带 --fix）：**exit 0**。输出：`exit 0`。
- 原因：并行任务持续改写 `app.js` 与 `styles.css`，但还没同步刷新 `index.html` 中对应的 `?v=`（每次改动内容哈希都变，本窗口内实测期望值从 c76d11c3 先后变为 4aa53b15、4e7b3930、01beeb03 等）。
- 对 `npm test` 的影响：并行改动前（18:16 基线）实测 **292/292 通过**；并行改写 `app.js` 期间实测 **291 pass / 1 fail**，唯一失败为 `tests/perf-assert.test.mjs:117` 的「index.html 受 check-versions 管理的 ?v= 均为内容哈希」（断言 `app.js ?v=` 与内容 SHA-1 前 8 位一致）。停写后由部署负责人跑 `check-versions.mjs --fix` 即可同步修复这两项门禁，**但绝不能在并行还在改文件时提前 --fix 或冻结 manifest**。
- 其余只读门禁：`node scripts/validate.mjs` 通过（100 站）；`node scripts/apply-profile-fields.mjs --audit` 通过（100 份档案，296 字段）；临时目录 `npm ci --dry-run --ignore-scripts` exit 0（`package-lock.json` 已于 18:07 补齐，lockfileVersion 3）。

### 1.4 浏览器级实测对照（同一 `smoke-browser.mjs` 脚本，原文见 §5.9-C）

脚本在页面加载前同时开启 CDP `Runtime.enable`、`Log.enable`、`Network.enable`，同时抓 JS 主动 `console.error`（`Runtime.consoleAPICalled`）、未捕获异常、浏览器原生网络层红错（`Log.entryAdded`，如 CORS 拦截、`net::ERR_FAILED`、404 resource）以及 HTTP >=400 响应。

| 检查项 | 本地绑定快照 f7ea989e（严格模式） | 线上 https://37ric3wm347dgeuvcxc.traesite.cn（严格模式） |
| --- | --- | --- |
| 脚本退出码 | **1**（严格）；诊断 `SMOKE_STRICT_LOG=0` 时 **0** | **1**（失败 6 项） |
| 首页 HTTP | 200 | 200 |
| 首屏三数字 (#hero-total/pages/connected) | `["100","100/100","0"]` | `["100","100/100","0"]` |
| .hero-stats strong 四数字 | `["100","100/100","0","0"]` | `["100","100/100","0","1"]` |
| HTTP >=400 响应数 (httpBad) | 0 | 1（raw github-works.json 404） |
| 未捕获异常 (exceptions / pageErrors) | 0 / 0 | 0 / 0 |
| JS console.error (Runtime.consoleAPICalled) | 0 | 1（renderDataScreen sourceCounts ReferenceError） |
| 浏览器 Log 红错 (Log.entryAdded) | **2**（CORS + ERR_FAILED） | **3**（CORS + ERR_FAILED + 404 resource） |
| F12 打开 DevTools 可见红错条目口径 | **2 条 Log/Console error 事件**（同一 CORS 请求伴随 policy 与 ERR_FAILED 两条） | **4 条红错事件**（1 条 JS console.error + 3 条 Log） |
| 数据屏 KPI 卡数 (#data-screen .data-kpi) | **6**（期望 6） | **0**（期望 6） |
| 关系视图 .relation-link 总数 / 默认可见 / relation-islands / 按钮 active | **246** / 72 / true / true | **0** / 0 / false / false |
| 切回轨道节点数 / .orbit-edge 数 | 100 / 135 | 100 / 135 |
| #github-status 文案 | 「已从 GitHub 发现 0 件作品」 | 「GitHub 索引暂不可用，继续显示最近作品」 |
| 移动端 390×844 横向溢出 | 0 px | 0 px |
| 可见 select / checkbox 数（信息项） | 0 / 0 | 0 / 0 |

线上严格模式完整 6 条 failures 实测原文：

```text
1. HTTP >=400 响应应为 0，实测 1：[{"status":404,"url":"https://raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json"}]
2. JS console.error(Runtime.consoleAPICalled) 应为 0，实测 1：[SEE] render renderDataScreen failed ReferenceError: sourceCounts is not defined
    at renderDataScreen (https://37ric3wm347dgeuvcxc.traesite.cn/app.js?v=7c742638:1205:68)
    at 
3. 浏览器 Console 红色条目(Log.entryAdded) 应为 0，实测 3：[{"source":"javascript","text":"Access to fetch at 'https://forum.trae.cn/c/45-category/45/l/latest.json?filter=default&page=0&per_page=50' from origin 'https://37ric3wm347dgeuvcxc.traesite.cn' has been blocked b"},{"source":"network","text":"Failed to load resource: net::ERR_FAILED"},{"source":"network","text":"Failed to load resource: the server responded with a status of 404 ()"}]
4. 数据屏 KPI 卡应为 6，实测 0
5. 关系视图切换失败：{"relLinks":0,"visibleRelLinks":0,"lineMapClass":"line-map orbit-islands map-reveal-run map-entrance-complete","btnActive":false}（注意默认强度滑块下可见边数小于 246 属产品设计，断言看 .relation-link 总数）
6. GitHub 索引状态异常：GitHub 索引暂不可用，继续显示最近作品
```

口径说明（为什么 `JUDGE_RECHECK.md` 报「console 0」但 F12 有红字）：

- `JUDGE_RECHECK.md` §1.2 的证据是 CDP `Runtime.exceptionThrown` / `console.error` 为 `[]` 且无 HTTP >=400，未计入 `Log.entryAdded`。人工按 F12 或 Playwright `page.on("console")` 看到的红色条目**包含** `Log.entryAdded`。
- 跨域 fetch 被 CORS 拦截会产生一条 `Access to fetch ... has been blocked by CORS policy` 与一条 `Failed to load resource: net::ERR_FAILED`。JS 的 `try/catch` 能吞掉 Promise rejection，却**无法消除浏览器原生 CORS 日志**。

### 1.5 缓存与 `?v=` 版本参数机制（实测响应头与行为）

- 线上实测响应头：HTML 首页 `Cache-Control: private, no-store`；顶层 `app.js` / `styles.css` 为 `private, no-cache`；多数 `data/*-inline.js` 与部分 `lib/*.js` 为 `public, max-age=0, s-maxage=120, must-revalidate`（另有部分模块如 `map-scene.js` 实测为 `private, max-age=0, must-revalidate`）。共享 CDN 的 `s-maxage=120` 决定部署后验收建议等 **130–180 秒**。
- `?v=` 只是 URL 缓存键，服务端不存历史版本：实测线上 `/app.js?v=c76d11c3` 与 `/app.js?v=7c742638` 返回**相同旧版字节**。
- `scripts/check-versions.mjs` **只覆盖 `styles.css` 和 `app.js`**；`motion.js?v=5`、`styles-immersive.css?v=5`、`styles-legibility.css?v=7` 为手工整数 `?v=`，不在门禁内。本次 `motion.js` 与 `styles-immersive.css` 内容已变但 `?v=5` 未变，建议停写后同步递增手工 `?v=`（改了 index.html 后须重跑 standalone 并重新生成冻结 manifest）。

---

## 2. siteUrl / canonical / og 核查

### 2.1 当前值对比（本地源码 vs 线上实际返回 HTML）

| 项目 | 本地 config/site.json / public/index.html | 线上实际 HTML（GET /） | 状态 |
| --- | --- | --- | --- |
| `config/site.json` `siteUrl` | `"https://37ric3wm347dgeuvcxc.traesite.cn/"`（mtime 2026-12-24 18:12:09，并行 `fix-site` 回填） | 不对外暴露（部署源仅为 `public/`） | 本地已配置非空值 |
| 其他 site.json 字段 | `officialTrack: null`，`seeTheme: "校园生活"` | — | 如实记录 |
| `<title>` | `SEE · ARCHIPELAGO` | `SEE · ARCHIPELAGO` | 一致 |
| `description` | SEE 是一座诚实的公开作品群岛：收录可回源的公开作品，保留快照、巡检和证据边界。 | SEE 是一座诚实的公开作品群岛：收录可回源的公开作品，保留快照、巡检和证据边界。 | 一致 |
| `<link rel="canonical">` | `<link rel="canonical" href="https://37ric3wm347dgeuvcxc.traesite.cn/">`（计数 1） | 无（null，计数 0） | **本地已修，线上未同步** |
| `<meta property="og:url">` | `<meta property="og:url" content="https://37ric3wm347dgeuvcxc.traesite.cn/">`（计数 1） | 无（null，计数 0） | **本地已修，线上未同步** |
| `<meta property="og:image">` content | `https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png`（绝对地址） | `assets/og-cover.png`（相对地址） | **本地已改绝对，线上仍为相对** |
| og:image 图片本身可达性 | 本地文件存在 | GET `/assets/og-cover.png` 线上实测 **200**，281,259 B，SHA-256 与本地一致，Content-Type `image/png` | 图片线上 200，只差 HTML 写成绝对 URL |
| `<link rel="icon" href="data:,">` | 已存在 | 已存在（浏览器实测未发起 /favicon.ico 请求） | 一致 |

### 2.2 代码与构建机制核实（只读源码结论）

1. `scripts/lib/site-meta.mjs` 与 `scripts/set-site-url.mjs`：`siteUrl` 为空或非法时移除 `canonical` / `og:url` 并保持 `og:image` 相对；为合法 http(s) 时自动补尾斜杠并注入绝对 canonical、og:url，把 og:image 改为 `<siteUrl>assets/og-cover.png`。`set-site-url.mjs` 原子更新 `config/site.json` 与 `public/index.html`，**已有非空值时需加 `--force` 才覆盖**。
2. `scripts/build-standalone.mjs` 第 12–37 行内部也有一份 `applySiteMetaToHtml(html, siteUrl)`（第 380 行附近调用），离线独立版同样会带 canonical / og:url / 绝对 og:image。
3. **canonical 与离线外链自检冲突始末（已闭环）**：
   - `externalResourceReferences(html)`（原第 98–163 行）用标签正则匹配 `<script|link|img|...>` 的 `src/href`，凡远程 URL 即判为外链；`<link rel="canonical" href="https://...">` 也命中了 `<link>`。
   - 因此 18:12 回填 siteUrl 后，18:16 隔离构建曾真实报错：`独立版自检失败：- 产物包含外链资源（独立版禁止 CDN/远程资源）：https://37ric3wm347dgeuvcxc.traesite.cn/`。
   - **18:17:18** 并行构建线在 `scripts/build-standalone.mjs:107-108` 加入 `if (/rel\s*=\s*["']canonical["']/i.test(tag[0])) continue;`（canonical 只声明规范地址，浏览器不为其发起资源加载）。
   - 在 18:29:11 绑定快照上重新做仓库外临时隔离构建（同时复制当时的 scripts 全目录与 config/site.json）：**exit 0**，自检通过：

```json
{
  "output": "C:\\Users\\35436\\AppData\\Local\\Temp\\see-recheck-bld-1798108151582\\dist\\see-standalone.html",
  "bytes": 972671,
  "kb": 950,
  "stationCount": 100,
  "linkOk": 100,
  "connected": 0,
  "candidateEdges": 246,
  "inlineRelations": true,
  "inlineProfiles": 100,
  "inlineFiles": 103,
  "selfCheck": {
    "ok": true,
    "maxBytes": 1500000,
    "externalResources": []
  }
}
```

   - 该豁免**只针对 canonical**：真实 `<script src="https://...">`、`<link rel="stylesheet" href="https://...">`、`<img src="https://...">` 与内联 `<style>` 里的远程 `url()`/@import 仍会被严格拦截（正确且必要的门禁）。绝对 `og:image` 在 `<meta>` 上，不在资源标签检测列表内，不会误报（上面 `externalResources: []` 已实证）。
   - **仓库当前 dist 与最新源码不同步**：由于打包后 `app.js`、`styles.css`、`index.html` 又被并行任务修改，仓库 `dist/see-standalone.html`（写入时实测 972,901 B，SHA-256 `8fd167b9b20bc4d49ca46c0b977b36f98f17ff3a38d7495751cab8a46804880b`，mtime 2026/12/24 18:26:29）与绑定快照在临时目录复现的 972,671 B 不一致（`distEqualsFresh=false`，差异来自源码后续变动而非打包失败）。停写后必须重新构建一次让三者对齐。
4. **外部网络环境验证提醒**：仓库 `DEPLOY.md` §5 要求回填 siteUrl 前在「外部网络环境」验证 DNS 可解析、首页 200 且为 SEE 内容。当前本机实测 DNS 解析到 `61.184.11.92`、首页 200 且标题为 SEE，`docs/SITE_FINAL.md` 也只附当前网络验证；若严格按「外部网络环境」口径，建议负责人在部署前用手机蜂窝网络打开一次 `https://37ric3wm347dgeuvcxc.traesite.cn/` 确认（人工确认项，非代码阻断）。
5. **CI 覆盖风险排查**：`.github/workflows/daily-snapshot.yml:139` 调用 `scripts/set-site-url.mjs` 传入 Pages URL（**不带 `--force`**），而 set-site-url 对非空 siteUrl 默认拒绝覆盖，因此 GitHub Pages 自动任务不会把当前 Trae URL 改写成 Pages 地址（第 41–44 行仅做空值告警）。
6. **线上生效条件**：canonical / og:url / 绝对 og:image 都在 `index.html` 内（4 个 DIFF 文件之一），只有整包重新部署后线上 HTML 才会更新；部署后用 §5 阶段 6 的 meta 校验命令复核。

---

## 3. lib 与 data 同源 200 清单

### 3.1 汇总（线上实测 HTTP 状态 + 逐字节 SHA-256 双核对）

| 分组 | 文件数 | 线上 HTTP 200 | 与本地 SHA-256 完全一致 | 字节规模 | 结论 |
| --- | ---: | ---: | ---: | --- | --- |
| `lib/*.js` | 11 | **11/11** | **11/11** | 单文件见下表 | 全部同源 200 且与本地逐字节一致 |
| `data/` 顶层（不含 profiles） | 10 | **10/10** | **10/10** | 单文件见下表 | 全部同源 200 且与本地逐字节一致 |
| `data/profiles/topic-*.json` | 100 | **100/100** | **100/100** | 总 1,342,917 B；单文件 1,705–37,388 B | 100 份档案全部同源 200 且哈希一致 |
| **lib + data 合计** | **121** | **121/121** | **121/121** | — | **同源数据/模块层无缺失、无旧版问题** |

> 稳定性与限流实测备注：在对线上做多次高频突发全量扫描时，平台曾短暂对个别 profile URL 返回 **HTTP 429**（25 B 限流响应体，而非 404/内容变更）；单发复测与降低并发（并发 6 + 每项 60ms 错峰 + 429 退避重试）后，100 个 profile 与全部 121 个 lib/data 文件均恢复稳定 **200 且 SHA-256 与本地一致**。因此 §5.9-D 的 `verify-online.mjs` 已内置 429/5xx 按 `Retry-After` 退避重试机制，避免部署后验收把限流误判为文件缺失。

> Content-Type 说明：线上 `.js` 返回 `text/javascript` 或 `application/javascript`（带 `; hecate-site=...; etrc=main` 参数），`.json` 返回 `application/json`（带同类参数），ES module 与 JSON 解析均正常。

### 3.2 11 个 lib/*.js 明细（SHA-256 列已校验本地=线上完全相同）

| 文件路径 | HTTP | Content-Type（主类型） | 字节数 | SHA-256（本地 = 线上） | 首屏静态引用链是否加载 |
| --- | ---: | --- | ---: | --- | --- |
| `lib/blindbox.js` | 200 | `application/javascript` | 2,330 | `5070158242751de6b8d89c55891ebb2410c667dcb6369e65b9f9ab4075f0aff0` | 是（`app.js` 第1–16行静态 import） |
| `lib/compare.js` | 200 | `application/javascript` | 4,517 | `63d37e1d714ad6edd6ff832a88206627a8d3c59456c4c95b4c14cbd7df5fb491` | 是（`app.js` 第1–16行静态 import） |
| `lib/gate.js` | 200 | `application/javascript` | 1,926 | `13937fca4f1d73328aedf5056ec0a9bf6b8ef181cf3870ed4c0c7b9d46f810b0` | 是（`app.js` 第1–16行静态 import） |
| `lib/graph-stats.js` | 200 | `application/javascript` | 3,544 | `b3fcd2c5c3bdc6407a333d2d678dd43772e233c9260a27664d74b5d12545ba4c` | 否（首屏未请求，已同源可达） |
| `lib/highlight.js` | 200 | `application/javascript` | 3,647 | `e8db4fa0acd67d1ac3177a18f517730f53614f39574e70bf28a9307b00a87fd6` | 是（`app.js` 第1–16行静态 import） |
| `lib/intake.js` | 200 | `application/javascript` | 8,844 | `163da0f174dfec742e45b4d124af1ffdff5d5ecb4974dba9cd415ed33e4c97bc` | 是（`app.js` 第1–16行静态 import） |
| `lib/map-interact.js` | 200 | `application/javascript` | 7,305 | `efae174b246f0d24a4bc5dfa95beced1483cbd9179275d7e62bd41f3b0d0e5ee` | 否（首屏未请求，已同源可达） |
| `lib/map-layout.js` | 200 | `application/javascript` | 7,714 | `6fcf1e53ad7a55c7350b3b70f2abaa592f5418b067d77628e8c0cc4557a14b65` | 是（`app.js` 第1–16行静态 import） |
| `lib/map-scene.js` | 200 | `application/javascript` | 36,548 | `254baa470215e1b5afaefaf9feae113206ea054a99cd16727ac3d2cd7eaf1e4e` | 是（`app.js` 第1–16行静态 import） |
| `lib/route.js` | 200 | `application/javascript` | 2,651 | `3c40b488eb9cfe46c6849fbe7c878b4b81cb46221fb732a5e2793f0aa7839a7c` | 是（`app.js` 第1–16行静态 import） |
| `lib/search.js` | 200 | `application/javascript` | 7,641 | `018c7b638d77d03c6b38ffab6e690525da8d6e54b4de2eee1c5118fa511bd5de` | 否（首屏未请求，已同源可达） |

- 8 个静态 import 与 `app.js` 顶部 import 块（第 1–16 行）逐一核对一致：`gate.js`、`blindbox.js`、`compare.js`、`highlight.js`、`route.js`、`map-layout.js`、`map-scene.js`、`intake.js`。
- 另外 3 个（`graph-stats.js`、`map-interact.js`、`search.js`）未被 `app.js` 静态 import、首屏未请求，但同源 URL 已实测 200 且哈希与本地一致。

### 3.3 10 个 data/ 顶层文件明细（SHA-256 列已校验本地=线上完全相同）

| 文件路径 | HTTP | Content-Type（主类型） | 字节数 | SHA-256（本地 = 线上） | 用途 / 加载方式 |
| --- | ---: | --- | ---: | --- | --- |
| `data/corrections.json` | 200 | `application/json` | 786 | `54899559862c30e95136c7d2c6914ca77dd8ad244d294f835951963ddf4f375f` | 纠错说明数据 |
| `data/diff-inline.js` | 200 | `application/javascript` | 19,812 | `35c3830eba85ffe967ecfa555ee8f6bedcf9612c4c28d29cc4dd9e6e52d83904` | HTML `<script src>` 直接加载（index.html:202） |
| `data/diff.json` | 200 | `application/json` | 1,734,027 | `bae5ef7761f18231c80e1a5cb086fff43c4c042b798906ce818d646ca44501dd` | 快照差异数据 |
| `data/github-works.json` | 200 | `application/json` | 403 | `6c5b7492eb089a4294ea37dbb7e506642f4f89bf68a28d9a62ad329fc2e3ec44` | GitHub 索引同源文件（app.js 顶部 GITHUB_WORKS_URL 引用，替代原外部 raw URL；实测线上 403 B 且哈希与本地一致） |
| `data/patrol-history.json` | 200 | `application/json` | 45,847 | `0d314526648f06cba312de5c4885454c0cc474ad9dd0f54c30ae18a58ee16cca` | 巡检历史记录 |
| `data/preview.json` | 200 | `application/json` | 32,432 | `2c8f7738d49dda234d2616497df6ac24ba39a5901c493e2e1001bed89c18b82c` | 预览元数据 |
| `data/relations.json` | 200 | `application/json` | 171,755 | `e66419d5a59d0ff1e9455c15b3c8a6e701d76e5aceb40b31389f68edb54cad58` | 候选关系数据（文本相似，未人工核验） |
| `data/stations-bootstrap.js` | 200 | `application/javascript` | 172,739 | `df72546bbfaea4a5d022838841603f3d6a92a6cbccd201621da5b49e0f29a46f` | 站点引导数据（当前未在 index.html / app.js 直接引用） |
| `data/stations-inline.js` | 200 | `application/javascript` | 172,743 | `08cf4458f7710fe299252e5dbfea382931f9b39fe7ebff88f1d96a8193bcb67b` | HTML `<script src>` 直接加载（index.html:200） |
| `data/stations.json` | 200 | `application/json` | 172,713 | `4e7e0542b04fd0ca19caa467932c9e63cab41351bf36a04578ceca52f46cd803` | 100 站主快照数据 |

> 注：`data/github-works.json` 线上已是 **403 B** 且 SHA-256 与本地一致——但线上旧版 `app.js`（17:43 坏版）里写死的仍是外部 `https://raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json`，所以线上运行仍去拉 raw 并 404；只有部署本地新版 `app.js` 后才会改为请求这个已 200 的同源 JSON。

### 3.4 100 个 data/profiles/topic-*.json 全量清单

- URL 规则：`https://37ric3wm347dgeuvcxc.traesite.cn/data/profiles/<下方文件名>`。
- 实测结果：**100/100 HTTP 200，100/100 与本地文件 SHA-256 完全一致**。
- 全部 100 个文件名（排序后每行 10 个，共 10 行）：

```text
topic-604812.json  topic-613848.json  topic-613929.json  topic-614667.json  topic-615433.json  topic-615547.json  topic-616447.json  topic-616505.json  topic-616655.json  topic-616917.json
topic-616983.json  topic-616984.json  topic-616996.json  topic-616997.json  topic-616998.json  topic-617000.json  topic-617001.json  topic-617002.json  topic-617005.json  topic-617006.json
topic-617008.json  topic-617009.json  topic-617010.json  topic-617015.json  topic-617017.json  topic-617021.json  topic-617022.json  topic-617024.json  topic-617025.json  topic-617037.json
topic-617038.json  topic-617039.json  topic-617040.json  topic-617041.json  topic-617042.json  topic-617043.json  topic-617044.json  topic-617045.json  topic-617046.json  topic-617048.json
topic-617050.json  topic-617052.json  topic-617054.json  topic-617056.json  topic-617061.json  topic-617064.json  topic-617065.json  topic-617069.json  topic-617077.json  topic-617078.json
topic-617081.json  topic-617082.json  topic-617088.json  topic-617092.json  topic-617093.json  topic-617095.json  topic-617102.json  topic-617103.json  topic-617107.json  topic-617434.json
topic-617436.json  topic-617437.json  topic-617438.json  topic-617439.json  topic-617440.json  topic-617441.json  topic-617442.json  topic-617443.json  topic-617446.json  topic-617447.json
topic-617448.json  topic-617450.json  topic-617451.json  topic-617453.json  topic-617455.json  topic-617456.json  topic-617458.json  topic-617459.json  topic-617463.json  topic-617465.json
topic-617466.json  topic-617469.json  topic-617470.json  topic-617472.json  topic-617473.json  topic-617474.json  topic-617475.json  topic-617485.json  topic-617487.json  topic-617488.json
topic-617489.json  topic-617491.json  topic-617492.json  topic-617494.json  topic-617496.json  topic-617497.json  topic-617498.json  topic-617499.json  topic-617500.json  topic-617508.json
```

- 每个 profile 的完整 64 位 SHA-256 由 §5.9-D 的 `verify-online.mjs` 自动逐个拉取核对，无需手抄；本报告自测已验证它输出 `dataProfiles: { total: 100, http200: 100, shaMatch: 100, bad: [] }`。

### 3.5 边界路径探测说明（避免误判）

- `GET /data/connected.json`：线上 **404**，本地 `public/data/connected.json` 也不存在——页面显示 `connected 0` 是真实数据口径（0 个已核验互链站点），不是缺文件。
- `GET /lib/`：线上 **404**（静态托管不开放目录索引，属正常安全配置）。
- `GET /favicon.ico`：手动直接请求线上返回 **404**，但 HTML 带 `<link rel="icon" href="data:,">`，浏览器实测**不会**发起该请求，不产生 favicon 404 红错。

---

## 4. 部署前置与官方规则核实（均已只读核实）

### 4.1 当前 shell 缺少 Trae 部署运行时上下文（最重要阻断）

在本机普通 Git Bash / PowerShell 中直接调用 `trae-deploy.exe check` 或 `trae-deploy.exe sites get --site-id 37ric3wm347dgeuvcxc`，进程**退出码为 0**，但 stdout 输出 JSON：

```json
{"ok":false,"error":{"code":"MISSING_RUNTIME_CONTEXT","message":"TRAE_PROJECT_ID is required; restart the deployment from Trae","retryable":false}}
```

推论与硬规则：
- 所有 CLI 包装脚本**必须解析返回 JSON 的 `ok` 字段**，绝不能只看 `$LASTEXITCODE` 或 shell `$?`。
- 遇到 `MISSING_RUNTIME_CONTEXT` 时，官方规则要求**停止裸调 CLI**，改在具备 Trae 部署运行时上下文的会话（官方部署 Skill 会话、或 Trae 内置「一键部署」插件）中执行。

### 4.2 本机已核实的 CLI 与官方适配器路径（文件均存在）

| 用途 | 绝对路径 |
| --- | --- |
| 官方部署 Skill 根目录 | `C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment` |
| 部署 CLI（v0.0.58） | `C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment\bin\win32-x64\trae-deploy.exe` |
| Static 超限适配器脚本 | `C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment\scripts\prepare-static-function.mjs` |
| 官方规则文档 | 同目录下 `SKILL.md`（§3、§7–§9）与 `references\static-web.md` |

### 4.3 StaticWeb 99 文件阈值与适配器原理（决定 deployment type 与 execution-config）

| public/ 停写后的规模 | 部署方式（--type） | --source-dir | --execution-config |
| --- | --- | --- | --- |
| **文件数 <= 99 且 总大小 <= 50 MiB（52,428,800 B）** | `static-web` | os.tmpdir() 下含 public/index.html 的专用源目录（按官方部署技能要求传值） | 指向一个内容为 `{}` 的 JSON 文件 |
| **文件数 > 99**（本项目当前 **128 个**，4.54 MB << 50 MiB） | **`function-web`**（由适配器决定） | **必须原样使用适配器返回的 `data.source_dir`**（不是你自己最初传入的目录） | **必须原样使用适配器返回的 `data.execution_config`**（绝不能替换成 `{}`） |

适配器（已读 `prepare-static-function.mjs` 与静态服务器模板源码确认）行为：
- 强制要求 `--source-dir` 位于 `os.tmpdir()` 之下（否则报 `SOURCE_DIR_OUTSIDE_TEMP`），且其中存在非空 `public/index.html`。
- 把不含 HTML 的顶级静态目录（本项目的 `data/`、`lib/`、`assets/` 等）原样映射到 `static_routes.directories`（URL 前缀不变，`/data/...`、`/lib/...` 保持同源路径不变）；根级 HTML/JS/CSS 放入 `html/` 由生成的 `server.mjs` 按原 URL 路径提供。
- 生成 Node.js 20 运行时配置（`runtime_key: 'nodejs20'`，`port: 8000`，环境变量 `PORT: '8000'`，监听 `0.0.0.0`）；缺失资源返回 **404**（不回退到 index.html，避免 HTML 被当 JS 加载的 MIME 错误）。
- 成功 stdout 输出形如 `{"ok":true,"data":{"source_dir":"...","execution_config":"...","deploy_type":"function-web","file_count":...}}`（stderr 会单独打印一条 `static_function_assets_prepared` 进度事件，解析 stdout 时**不要加 `2>&1`**，以免破坏 JSON 解析）。
- 若运行后文件已减少到 <=99，适配器以 `STATIC_WITHIN_LIMITS` 拒绝，此时回退纯 `static-web` + `{}` 配置即可。
- 复制部署源注意：本机 Node 沙箱曾出现 `fs.cpSync(..., { recursive: true })` 静默 exit 127，下文 PowerShell 模板统一使用系统原生命令 `Copy-Item -Recurse`。

### 4.4 关键 CLI 参数（由 v0.0.58 `--help` 或官方 SKILL.md 核实）

| 命令 | 关键参数与说明 |
| --- | --- |
| `deployments list` | `--site-id <ID>`（可选 `--status ...`）。创建前必查是否已有进行中的 Deployment；有则不重复 create（官方 SKILL §7） |
| `deployments create` | 必填：`--site-id <ID>`、`--type <static-web或function-web>`、`--source-dir <DIR>`、`--execution-config <FILE>`。官方 SKILL §8 要求始终传：`--title <标题，<=256字符>`、`--description <说明，<=2048字符，含来源/范围/变更目的>`；以及 `--app-tags <逗号分隔整数>`（本地分类元数据，CLI 校验取值合法性、不向控制面发送；具体标签取值由官方部署技能按其内置分类表选择，本文不展开内部标签表） |
| `deployments wait` | `--deployment-id <ID>`（可选 `--timeout-seconds <秒>`、`--status ...`）。官方 0.0.58 SKILL：CLI 自管轮询与退避，默认到终态或 60 秒返回一次，包含 `wait_reason` 与最新 Deployment（`data.deployment`）；若仍 active 且需等完成，再次运行同一命令。不要靠固定 sleep 推断完成 |
| `deployments get` | `--deployment-id <ID>`（查单个 Deployment 详情、时间、状态） |
| `deployments rollback` | `--site-id <ID> --deployment-id <目标历史ID>`（参数名已由 `--help` 确认） |

> 状态值口径提示：当前官方 SKILL 与 v0.0.58 CLI 使用字符串状态（成功终态 `succeeded`，失败 `failed`）；仓库早期文档中写的数字状态 `9` 属历史口径，执行时以 CLI 实际返回 JSON 的字符串字段为准。

---

## 5. 停写后整包重新部署逐步清单与验收命令

> **总声明**：本节除「只读门禁与本地临时测试」外的**所有写文件、--fix、打包、部署、回滚命令均为可复制模板，本轮一律未执行**。
> 执行顺序不可跳步：所有会改写 `public/` 或 `dist/` 的步骤（阶段 1 的 `--fix`、手工 `?v=` 调整、`npm run standalone`）都必须在**阶段 3 生成冻结 manifest 之前**完成。本报告 §1.3 已实测未停写时 `?v=` 门禁会在几分钟内反复失效。

### 阶段 0：人工停写与发布决策（负责人确认）

1. **正式停写**：通知数据线（`fix-p0`）、构建线（`fix-build`）、UI 线、文案线、meta 线（`fix-site`）全部停止写入；确认没有后台脚本、watch 进程或定时任务正在改 `public/`。
2. **决定两个放行口径**（二选一，写入发布记录）：
   - **严格放行（推荐）**：代码线先处理首屏自动跨域刷新（当前在 `public/app.js` 中通过 `scheduleLiveRefresh(() => { refreshLiveWorks(false); })` 自动调用 `refreshLiveWorks(false)` → `collectLiveWorks()` → fetch `https://forum.trae.cn/c/45-category/45/l/latest.json?...`；18:30 实测行号约为 515/519/2370，随并行改动浮动，请按函数名定位），并决定 P0-3/4/5 是否修完，然后再进入阶段 1。
     - 注意：仅把自动改为「点击 #intake-sync 手动同步」可避免**首屏加载时**出现 CORS 红错，但用户点击时浏览器仍会产生 CORS Log；若要求彻底消除跨域失败红错，只能去掉该跨域拉取或改走同源代理/后端转发。
   - **带病先替换线上坏版（务实过渡方案）**：鉴于线上当前是功能残缺的 17:43 坏版，负责人可决定先把通过功能断言的版本发上去止损，剩余「论坛 CORS Log 2 条」与「UI P0-3/4/5」作为已知问题记录在发布说明中；此时本地与线上浏览器验收显式使用 `SMOKE_STRICT_LOG=0`（仅豁免 Log 通道，仍然硬校验 JS console.error、未捕获异常、HTTP>=400、关系/轨道/KPI/GitHub/移动端功能断言）。
3. **siteUrl 决策**：当前 `config/site.json` 已为 `"https://37ric3wm347dgeuvcxc.traesite.cn/"`，**保持不动即可**。只有换正式域名时才执行 `node scripts/set-site-url.mjs <新URL> --force`（先在外部网络验证新 URL 200 且为 SEE），随后必须重跑阶段 1–3。

### 阶段 1：本地门禁、版本号与离线包核对（仓库根目录，PowerShell）

```powershell
# 1) 停写后先修 ?v=（这是写 public/index.html 的操作，必须在冻结 manifest 之前执行！本轮未执行）
node scripts/check-versions.mjs --fix
node scripts/check-versions.mjs         # 必须 exit 0
# 可选但建议：同步递增 index.html 中 motion.js / styles-immersive.css / styles-legibility.css 的手工整数 ?v=
# 若改了 index.html 的手工 ?v=，下面 npm test 与 standalone 需在改完之后再跑。

# 2) 依赖与只读门禁（全部必须 exit 0）
npm ci --ignore-scripts                 # package-lock.json 已存在（lockfileVersion 3）
npm test                                # 必须 0 fail（当前基线 292 项测试；?v= 对齐后应恢复全过）
node scripts/validate.mjs               # 100 站
node scripts/apply-profile-fields.mjs --audit  # 100 份档案 296 字段

# 3)【停写后执行·本轮未在仓库内执行】正式重建离线包
npm run standalone
# 核对标准：输出 selfCheck.ok == true，bytes <= 1500000，stationCount == 100，candidateEdges == 246，externalResources: []。
# 若重建后 dist/see-standalone.html 变化，由构建负责人重跑 submission-pack 并更新 docs/PACK_MANIFEST.md，使 ZIP、dist、public/ 三者一致。
```

本地浏览器预检（**开两个终端**，不要在与 HTTP 服务同一 Node 进程里用 spawnSync 跑浏览器测试，以免阻塞服务器事件循环导致 page.goto 超时）：

先把 §5.9-B 的 `serve-public.mjs` 原文保存为 `$env:TEMP\see-serve-public.mjs`，把 §5.9-C 的 `smoke-browser.mjs` 原文保存为 `$env:TEMP\smoke-browser.mjs`。

```powershell
# 终端 A（常驻，按 Ctrl+C 结束）：
node $env:TEMP\see-serve-public.mjs "C:\Users\35436\Desktop\代码\SEE\public" 8124

# 终端 B（另开窗口执行）：
# 严格模式（要求 F12 红错 0；若未处理 app.js 论坛跨域自动刷新，预期因 2 条 CORS Log 返回 exit 1）：
node $env:TEMP\smoke-browser.mjs http://127.0.0.1:8124/
# 若阶段 0 已书面批准 CORS 豁免，改用诊断口径（其余功能断言仍全部硬校验）：
$env:SMOKE_STRICT_LOG = "0"; node $env:TEMP\smoke-browser.mjs http://127.0.0.1:8124/; Remove-Item Env:\SMOKE_STRICT_LOG
```

### 阶段 2：验证 public/ 已停写稳定（间隔 15 秒两次聚合哈希一致）

把 §5.9-A 的 `make-manifest.mjs` 原文保存为 `$env:TEMP\see-make-manifest.mjs`，然后执行：

```powershell
cd "C:\Users\35436\Desktop\代码\SEE"
node $env:TEMP\see-make-manifest.mjs public $env:TEMP\see-m1.json
Start-Sleep -Seconds 15
node $env:TEMP\see-make-manifest.mjs public $env:TEMP\see-m2.json
$m1 = Get-Content -Raw -Encoding UTF8 $env:TEMP\see-m1.json | ConvertFrom-Json
$m2 = Get-Content -Raw -Encoding UTF8 $env:TEMP\see-m2.json | ConvertFrom-Json
if ($m1.agg -ne $m2.agg -or $m1.bytes -ne $m2.bytes -or $m1.count -ne $m2.count) { throw "public/ 仍在被写入，回到阶段 0 停写！" }
node scripts/check-versions.mjs
if ($LASTEXITCODE -ne 0) { throw "?v= 门禁未过，先执行 check-versions.mjs --fix 后重新跑本阶段" }
Write-Host "public/ 已稳定 15 秒：count=$($m2.count) bytes=$($m2.bytes) agg=$($m2.agg)"
```

> 说明：15 秒无变化是必要条件而非充分条件；从阶段 3 到阶段 6 线上验收完成期间，所有并行任务不得再碰 `public/`（若发现又变了，以最后重新生成的 manifest 为准并补做对应测试）。

### 阶段 3：在 public/ 最后一次写入之后，生成正式冻结 manifest

上面阶段 2 第二次生成的 `$env:TEMP\see-m2.json` 即为最终冻结清单；复制为正式验收基准文件并记录哈希：

```powershell
Copy-Item $env:TEMP\see-m2.json $env:TEMP\see-frozen-manifest.json -Force
Get-Content -Raw -Encoding UTF8 $env:TEMP\see-frozen-manifest.json | ConvertFrom-Json | Select-Object count, bytes, agg
```

该文件格式为 `{ "agg": "...", "count": 128, "bytes": ..., "generatedAt": "...", "rows": [{ "p": "app.js", "n": ..., "h": "<64位sha256>" }, ...] }`，与 `verify-online.mjs` 读取的 `manifest.rows / r.p / r.h` 完全匹配（本轮已用同结构 manifest 实测）。

### 阶段 4：准备 os.tmpdir() 下的干净部署源并运行官方适配器（模板·本轮未执行部署）

以下命令只在系统临时目录准备副本，**不修改仓库**：

```powershell
$ErrorActionPreference = "Stop"
cd "C:\Users\35436\Desktop\代码\SEE"

# 1) 在 os.tmpdir() 下创建唯一源目录（适配器强制要求 SOURCE_DIR 在临时根下）
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("see-deploy-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -Path "public" -Destination (Join-Path $stage "public") -Recurse -Force

# 2) 校验临时副本与冻结 manifest 哈希完全一致
node $env:TEMP\see-make-manifest.mjs (Join-Path $stage "public") (Join-Path $stage "copy-manifest.json")
$mCopy = Get-Content -Raw -Encoding UTF8 (Join-Path $stage "copy-manifest.json") | ConvertFrom-Json
$mFroz = Get-Content -Raw -Encoding UTF8 $env:TEMP\see-frozen-manifest.json | ConvertFrom-Json
if ($mCopy.agg -ne $mFroz.agg) { throw "临时副本哈希与冻结 manifest 不一致，禁止部署！" }

# 3) 准备空 execution-config（仅在纯 static-web 回退分支使用）
Set-Content -Path (Join-Path $stage "empty-exec.json") -Value "{}" -Encoding ASCII

# 4) 运行官方适配器（注意：不要加 2>&1，适配器会向 stderr 输出进度事件）
$skillDir = "C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment"
$rawAdapter = node "$skillDir\scripts\prepare-static-function.mjs" --source-dir $stage
$adapterExit = $LASTEXITCODE

if ($adapterExit -eq 0 -and $rawAdapter) {
  $ad = $rawAdapter | ConvertFrom-Json
  if (-not $ad.ok) { throw "适配器返回失败：$rawAdapter" }
  $deployType   = [string]$ad.data.deploy_type      # function-web
  $deploySource = [string]$ad.data.source_dir       # 适配器生成的新源目录，必须用它
  $execConfig   = [string]$ad.data.execution_config # 适配器生成的配置，必须原样用
  Write-Host "适配器成功：deploy_type=$deployType source_dir=$deploySource"
} else {
  # 仅当停写后 public/ 文件数确实 <=99 且 <=50MiB 时，才允许回退纯 static-web
  $allPub = Get-ChildItem -Path (Join-Path $stage "public") -Recurse -File
  $totalBytes = ($allPub | Measure-Object -Property Length -Sum).Sum
  if ($allPub.Count -le 99 -and $totalBytes -le 52428800) {
    $deployType   = "static-web"
    $deploySource = $stage
    $execConfig   = Join-Path $stage "empty-exec.json"
    Write-Host "文件数 <=99，回退纯 static-web（文件数=$($allPub.Count)）"
  } else {
    throw "适配器失败且文件数超过 StaticWeb 限制，禁止继续部署。适配器输出：$rawAdapter"
  }
}
```

> 若适配器报 `SOURCE_DIR_OUTSIDE_TEMP`（例如手工改了 $stage 路径），必须丢弃该目录、从系统临时根新建目录重新复制并重试一次，不要绕过校验。

### 阶段 5：在具备 Trae 部署上下文的环境执行部署（模板·本轮未执行）

#### 方式 A：当前会话本身具备 Trae 部署运行时上下文（官方部署 Skill 会话）

```powershell
$exe = "C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment\bin\win32-x64\trae-deploy.exe"

# 1) 上下文与站点核对（退出码 0 不代表成功，必须检查 JSON ok 字段）
$chk = (& $exe check | ConvertFrom-Json)
if (-not $chk.ok) { throw "无 Trae 部署上下文（$($chk.error.code)），停止裸调，改用方式 B。" }
$site = (& $exe sites get --site-id "37ric3wm347dgeuvcxc" | ConvertFrom-Json)
if (-not $site.ok) { throw "站点查询失败：$($site | ConvertTo-Json -Compress)" }

# 2) 检查是否已有进行中的 Deployment（有则不重复 create）
& $exe deployments list --site-id "37ric3wm347dgeuvcxc"

# 3) 创建部署（--app-tags 由官方部署技能按其分类表填入逗号分隔整数到 $appTags；不手工编造数字）
$appTags = "<由官方部署技能填入，执行前替换为纯数字逗号列表>"
$createArgs = @(
  "deployments", "create",
  "--site-id", "37ric3wm347dgeuvcxc",
  "--type", $deployType,
  "--source-dir", $deploySource,
  "--execution-config", $execConfig,
  "--title", "SEE 群岛整包复验修复发布",
  "--description", "来源：SEE 仓库停写冻结 public/ 目录。范围：全站静态资源整包更新。目的：修复线上 17:43 坏版导致的数据屏 sourceCounts 报错、关系视图失效与 GitHub 外部 raw 404，同步最新动效样式与 canonical/og 元数据。",
  "--app-tags", $appTags
)
$createRaw = & $exe @createArgs
Write-Host $createRaw
$createObj = $createRaw | ConvertFrom-Json
if (-not $createObj.ok) { throw "创建部署失败，请先 deployments list 查历史确认未创建成功，勿盲目重试。" }
$d = $createObj.data
$deploymentId = $null
if ($d.deployment_id) { $deploymentId = [string]$d.deployment_id }
elseif ($d.deployment -and $d.deployment.deployment_id) { $deploymentId = [string]$d.deployment.deployment_id }
elseif ($d.id) { $deploymentId = [string]$d.id }
if (-not $deploymentId) { throw "未能从返回 JSON 解析 deployment_id，请手动检查上方输出" }

# 4) 等待终态（CLI 自管轮询；若返回时仍 active 且需等完成，再次运行同一 wait 命令）
& $exe deployments wait --deployment-id "$deploymentId" --timeout-seconds 600
```

（若部署技能的规范流程由其内部处理 `--app-tags`，可按技能规范调整该参数；上面的 ID 提取写法兼容 Windows PowerShell 5.1，不使用 ?? 运算符。）

#### 方式 B：当前不在 Trae 上下文（普通终端看到 MISSING_RUNTIME_CONTEXT 时的首选路径）

在 Trae 中打开具备部署运行时上下文的新会话 / 使用内置「一键部署」插件，把下面提示词发给部署助手（先把尖括号占位替换为阶段 3 的真实值）：

```text
请将本机 C:\Users\35436\Desktop\代码\SEE 仓库已完成停写冻结的 public/ 目录（冻结聚合 SHA-256：<填入阶段3的agg>，共 <填入count> 个文件）重新部署到【现有线上站点】https://37ric3wm347dgeuvcxc.traesite.cn/（Site ID：37ric3wm347dgeuvcxc），严禁新建替代站点。
要求：
1. 部署前先核对源目录副本的聚合 SHA-256 与上述冻结值一致（算法：按 POSIX 相对路径字典序，拼接 "<sha256>  <相对路径>" 用 \n 连接取 SHA-256），且本地 node scripts/check-versions.mjs（不带 --fix）与 npm test 均通过。
2. 当前 public/ 为 128 个文件，超过 StaticWeb 99 文件上限，请按官方部署技能在 os.tmpdir() 下建干净目录并运行 prepare-static-function.mjs 适配器，以 function-web 及适配器返回的 source_dir、execution_config 原样部署（若停写后文件数 <=99 才可用纯 static-web + {} 配置）。
3. 若已存在进行中的 Deployment 不要重复创建；用 deployments wait 等待终态 succeeded，并返回本次 Deployment ID。
4. 部署完成后不要改本地仓库文件，由我在外部用 verify-online.mjs 和 smoke-browser.mjs 独立验收线上哈希与功能。
```

### 阶段 6：线上验收命令（部署后必跑，全部为只读检查）

先把 §5.9-D 的 `verify-online.mjs` 原文保存为 `$env:TEMP\verify-online.mjs`（smoke 脚本沿用阶段 1 已保存的 `$env:TEMP\smoke-browser.mjs`）。注意 PowerShell 环境变量写法为 `$env:TEMP\...`（CMD 才是 %TEMP%）。

```powershell
$origin = "https://37ric3wm347dgeuvcxc.traesite.cn"

# 0) 等 CDN 边缘缓存（部分 lib/data 路径 s-maxage=120）传播完成
Start-Sleep -Seconds 150

# 1) 线上整包哈希与 lib/data 同源 200 验收（必须 exit 0）
node $env:TEMP\verify-online.mjs $env:TEMP\see-frozen-manifest.json --origin=$origin --json=$env:TEMP\see-verify-report.json
if ($LASTEXITCODE -ne 0) {
  Write-Warning "verify-online 未全过：若 plainBad 非空而带 query 一致，说明 CDN 未刷新，等 60 秒再重跑一次；若 shaMatch 仍不等于 total 则部署内容不对。"
}
```

`verify-online.mjs` 通过标准（exit 0 且报告文件满足）：
- `pass: true`；`buckets.all.total == 冻结count（当前 128）` 且 `http200 == shaMatch == total`、`bad: []`；
- `buckets.lib` = 11/11、`buckets.dataAll` = 110/110（其中 `dataTop` 10/10、`dataProfiles` 100/100），`bad` 均为 `[]`；
- `liveAgg` 与阶段 3 冻结的 `agg` **完全相同**；`plainBad: []`（不带 query 的 7 个关键入口 app.js / index.html / styles.css / motion.js / stations.json / github-works.json / map-scene.js 也都是新版字节）；`retriedRequests` 仅表示过程中遇到限流并自动重试的次数，不影响 pass 判定（脚本已确认最终拿到 200 响应后才参与哈希比对）。

再跑线上浏览器与 meta 验收：

```powershell
# 2) 线上浏览器验收（严格模式要求 exit 0；若阶段 0 批准了 CORS 豁免则用 SMOKE_STRICT_LOG=0 并记录）
node $env:TEMP\smoke-browser.mjs "$origin/"
if ($LASTEXITCODE -ne 0) { Write-Error "线上浏览器验收未通过！请查看输出 failures 与 counts" }

# 3) 线上 siteUrl / canonical / og:url / og:image 检查（确认线上 HTML 已同步新版 meta）
$expectedBase = "https://37ric3wm347dgeuvcxc.traesite.cn/"
$html = (Invoke-WebRequest -UseBasicParsing -Uri ($expectedBase + "?meta_check=" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -TimeoutSec 30).Content
$cCanon = [regex]::Matches($html, '<link\s+rel="canonical"\s+href="([^"]+)"')
$cOgUrl = [regex]::Matches($html, '<meta\s+property="og:url"\s+content="([^"]+)"')
$mOgImg = [regex]::Match($html, '<meta\s+property="og:image"\s+content="([^"]+)"')
[pscustomobject]@{
  canonicalCount = $cCanon.Count
  canonical      = $(if ($cCanon.Count) { $cCanon[0].Groups[1].Value } else { $null })
  ogUrlCount     = $cOgUrl.Count
  ogUrl          = $(if ($cOgUrl.Count) { $cOgUrl[0].Groups[1].Value } else { $null })
  ogImage        = $mOgImg.Groups[1].Value
} | Format-List
if ($cCanon.Count -ne 1 -or $cCanon[0].Groups[1].Value -ne $expectedBase -or $cOgUrl.Count -ne 1 -or $cOgUrl[0].Groups[1].Value -ne $expectedBase -or $mOgImg.Groups[1].Value -ne ($expectedBase + "assets/og-cover.png")) {
  throw "线上 canonical/og:url/og:image 未同步为期望值！"
}
$ogResp = Invoke-WebRequest -UseBasicParsing -Uri ($expectedBase + "assets/og-cover.png") -TimeoutSec 30
if ($ogResp.StatusCode -ne 200) { throw "og-cover.png 不可达" }
Write-Host "线上 meta 与 og-cover.png 验收通过"

# 4) 抽查线上 app.js 已切到同源 github-works（且不含旧版外部 raw 路径）
$appJs = (Invoke-WebRequest -UseBasicParsing -Uri ($expectedBase + "app.js") -TimeoutSec 30).Content
if ($appJs -notmatch '\./data/github-works\.json') { throw "线上 app.js 未包含同源 github-works.json 引用" }
if ($appJs -match 'raw\.githubusercontent\.com/xiaohao8/SEE/main/public/data/github-works\.json') { throw "线上 app.js 仍残留外部 raw github-works URL" }
Write-Host "线上 app.js 同源引用检查通过"
```

版本一致性收尾确认（人工核对三点一致）：
1. 线上 128 个文件聚合哈希 = 阶段 3 冻结 manifest 的 `agg`；
2. 该 `agg` 与当前仓库实时 `public/` 聚合哈希一致（若部署后仓库 public/ 又被人改了，线上代表的是冻结时刻版本，后续改动需再发一次才上线）；
3. 仓库 `dist/see-standalone.html` 与提交 ZIP 已基于同一版 `public/` 构建。

### 阶段 7：回滚预案（模板·本轮未执行；非必要不回滚）

**重大警告：当前线上版本（`app.js` SHA 前 12 位 `9f86367c4a66`、页面引用 `app.js?v=7c742638`）本身就是坏版，绝对不要「回滚到当前线上」！** 同样不要把 17:43–17:48 之间创建的那批坏版 Deployment 当作良好历史目标。

安全回滚步骤（仅在本次新部署上线后出现更严重问题、且无法快速重发正确包时考虑）：

1. 只读列出历史 Deployment，筛出**创建时间明显早于 2026-12-24 17:43** 的候选，用 `deployments get` 核实时间与来源（并仍需经浏览器复验，不能盲信历史报告）：

```powershell
$exe = "C:\Users\35436\.trae-cn\plugins\trae-remote-official\deployment\0.0.58\skills\deployment\bin\win32-x64\trae-deploy.exe"
& $exe deployments list --site-id "37ric3wm347dgeuvcxc"
& $exe deployments get --deployment-id "<候选历史DEPLOYMENT_ID>"
```

2. 如果找不到能明确确认「早于坏版且功能正常」的历史 Deployment，**不要回滚**；直接修复本地并在阶段 4–6 重新发一个新 Deployment 覆盖线上坏版更安全。
3. 确认历史目标 ID 后执行回滚（会改变线上，须在具备 Trae 上下文的环境执行）：

```powershell
& $exe deployments rollback --site-id "37ric3wm347dgeuvcxc" --deployment-id "<已确认良好的历史DEPLOYMENT_ID>"
```

4. 回滚后重新执行阶段 6 的浏览器 smoke 与 meta 检查。注意：回滚到的历史包早于 18:12 `siteUrl` 修复时，canonical/og:url 缺失或 og:image 相对属回滚预期，但功能断言（关系 246、KPI 6、GitHub 同源）必须达标，否则继续换包。

---

## 5.9 附录：已实跑自测的验收脚本原文（复制保存为对应 .mjs 文件名即可运行）

> 以下 4 份脚本均为本轮真实写盘并运行过的原文件逐字嵌入（其中 `verify-online.mjs` 在加入 429/5xx 退避重试后又完整实跑了一次 §5.9 自测）。运行环境要求 **Node >= 22**（`verify-online.mjs` 与 `make-manifest.mjs` 仅用 Node 内置模块；`smoke-browser.mjs` 额外需要可用的 `playwright`，会自动尝试模块解析、环境变量 `PLAYWRIGHT_PATH`、以及本机已安装的 `C:/Users/35436/Desktop/代码/safety-home/node_modules/playwright` 三个路径，找不到时以 exit 2 明确报错）。

### A. make-manifest.mjs（停写后生成冻结 manifest；本轮实测 exit 0，生成 128 行且 agg 与独立复算完全一致）

```javascript
// make-manifest.mjs — 停写后生成线上验收用的冻结清单（与 verify-online.mjs 的 rows/p/h 格式严格一致）
// 用法：node make-manifest.mjs <public目录> <输出manifest.json>
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || "public");
const out = process.argv[3];
if (!out) { console.error("缺少输出路径：node make-manifest.mjs public manifest.json"); process.exit(2); }
const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    e.isDirectory() ? walk(p) : files.push(p);
  }
})(root);
const rows = files.map((f) => {
  const b = readFileSync(f);
  return { p: path.relative(root, f).replace(/\\/g, "/"), n: b.length, h: sha(b) };
}).sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
const bytes = rows.reduce((s, r) => s + r.n, 0);
const agg = sha(rows.map((r) => r.h + "  " + r.p).join("\n"));
writeFileSync(out, JSON.stringify({ agg, count: rows.length, bytes, generatedAt: new Date().toISOString(), rows }, null, 2));
console.log(JSON.stringify({ count: rows.length, bytes, agg }));
```

### B. serve-public.mjs（本地静态服务；本轮已实测 / 与 .json MIME 正确）

```javascript
// serve-public.mjs — 本地静态服务（供 smoke-browser.mjs 本地验收使用，独立于测试进程运行）
// 用法：node serve-public.mjs <public目录> [端口，默认8124]
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || "public");
const port = Number(process.argv[3] || 8124);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
};
http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || "/").split("?")[0]);
  let p = path.normalize(path.join(root, u));
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (existsSync(p) && statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!existsSync(p)) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, {
    "Content-Type": mime[path.extname(p).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  res.end(readFileSync(p));
}).listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
```

### C. smoke-browser.mjs（浏览器功能 + 双 CDP 通道红错 + HTTP 状态 + 移动端横溢验收）

```javascript
// smoke-browser.mjs — 浏览器级上线验收（同时监听 CDP Runtime 与 Log 通道，杜绝「脚本 0、F12 见红」）
// 用法：node smoke-browser.mjs http://127.0.0.1:8124/
//      node smoke-browser.mjs https://37ric3wm347dgeuvcxc.traesite.cn/
// 诊断模式（仅用于定位剩余问题，不作正式验收）：SMOKE_STRICT_LOG=0 node smoke-browser.mjs <url>
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium = null;
for (const candidate of ["playwright", process.env.PLAYWRIGHT_PATH, "C:/Users/35436/Desktop/代码/safety-home/node_modules/playwright"].filter(Boolean)) {
  try { ({ chromium } = require(candidate)); break; } catch {}
}
if (!chromium) { console.error("未找到 playwright，请设置环境变量 PLAYWRIGHT_PATH 指向已安装的 playwright 目录"); process.exit(2); }

const url = process.argv[2] || "http://127.0.0.1:8124/";
const strictLog = process.env.SMOKE_STRICT_LOG !== "0";
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const failures = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Network.enable");

  const rcErrors = [], exceptions = [], logErrors = [], httpBad = [], pageErrors = [];
  cdp.on("Runtime.consoleAPICalled", (e) => { if (e.type === "error") rcErrors.push(e.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 180)); });
  cdp.on("Runtime.exceptionThrown", (e) => exceptions.push(JSON.stringify(e.exceptionDetails).slice(0, 180)));
  cdp.on("Log.entryAdded", (e) => { if (e.entry.level === "error") logErrors.push({ source: e.entry.source, text: (e.entry.text || "").slice(0, 180) }); });
  cdp.on("Network.responseReceived", (e) => { if (e.response.status >= 400) httpBad.push({ status: e.response.status, url: e.response.url }); });
  page.on("pageerror", (e) => pageErrors.push(String(e.message || e).slice(0, 180)));

  const nav = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  const navStatus = nav ? nav.status() : -1;
  await page.waitForTimeout(8000); // 等首屏计数动画与 requestIdleCallback 自动任务全部触发

  const base = await page.evaluate(() => ({
    title: document.title,
    hero: [document.querySelector("#hero-total")?.textContent, document.querySelector("#hero-pages")?.textContent, document.querySelector("#hero-connected")?.textContent],
    heroStrong: [...document.querySelectorAll(".hero-stats strong")].map((x) => x.textContent.trim()),
    kpiCount: document.querySelectorAll("#data-screen .data-kpi").length,
    githubStatus: document.querySelector("#github-status")?.textContent || null,
    visibleSelects: [...document.querySelectorAll("select")].filter((el) => el.offsetParent !== null).length,
    visibleCheckboxes: [...document.querySelectorAll('input[type="checkbox"]')].filter((el) => el.offsetParent !== null).length,
  }));

  const relBtn = page.locator('[data-map-view="relation"]');
  let relation = null;
  if (await relBtn.count()) {
    await relBtn.first().click();
    await page.waitForTimeout(5000);
    relation = await page.evaluate(() => ({
      relLinks: document.querySelectorAll(".relation-link").length,
      visibleRelLinks: [...document.querySelectorAll(".relation-link")].filter((p) => getComputedStyle(p).display !== "none").length,
      lineMapClass: document.querySelector("#line-map")?.className || "",
      btnActive: document.querySelector('[data-map-view="relation"]')?.classList.contains("active") || false,
    }));
  }
  const orbitBtn = page.locator('[data-map-view="orbit"]');
  let orbit = null;
  if (await orbitBtn.count()) {
    await orbitBtn.first().click();
    await page.waitForTimeout(2500);
    orbit = await page.evaluate(() => ({
      nodes: document.querySelectorAll("#line-map [data-topic-id]").length,
      orbitEdges: document.querySelectorAll("#line-map .orbit-edge").length,
      lineMapClass: document.querySelector("#line-map")?.className || "",
    }));
  }
  await context.close();

  // 移动端 390×844 横溢检查
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mCtx.newPage();
  const mPageErrors = [];
  mp.on("pageerror", (e) => mPageErrors.push(String(e.message || e)));
  await mp.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await mp.waitForTimeout(4000);
  const mobile = await mp.evaluate(() => ({ innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth, overflow: document.documentElement.scrollWidth - window.innerWidth }));
  await mCtx.close();

  const check = (cond, msg) => { if (!cond) failures.push(msg); };
  check(navStatus === 200, `首页 HTTP 状态应为 200，实测 ${navStatus}`);
  check(httpBad.length === 0, `HTTP >=400 响应应为 0，实测 ${httpBad.length}：${JSON.stringify(httpBad.slice(0, 3))}`);
  check(exceptions.length === 0 && pageErrors.length === 0 && mPageErrors.length === 0, `存在未捕获异常：${JSON.stringify({ exceptions: exceptions.slice(0, 2), pageErrors: pageErrors.slice(0, 2) })}`);
  check(rcErrors.length === 0, `JS console.error(Runtime.consoleAPICalled) 应为 0，实测 ${rcErrors.length}：${rcErrors[0] || ""}`);
  if (strictLog) check(logErrors.length === 0, `浏览器 Console 红色条目(Log.entryAdded) 应为 0，实测 ${logErrors.length}：${JSON.stringify(logErrors)}`);
  check(JSON.stringify(base.hero) === JSON.stringify(["100", "100/100", "0"]), `首屏三数字异常：${JSON.stringify(base.hero)}`);
  check(base.kpiCount === 6, `数据屏 KPI 卡应为 6，实测 ${base.kpiCount}`);
  check(!!relation && relation.relLinks === 246 && relation.lineMapClass.includes("relation-islands"), `关系视图切换失败：${JSON.stringify(relation)}（注意默认强度滑块下可见边数小于 246 属产品设计，断言看 .relation-link 总数）`);
  check(!!orbit && orbit.nodes === 100 && orbit.lineMapClass.includes("orbit-islands"), `切回轨道失败：${JSON.stringify(orbit)}`);
  check(!(base.githubStatus && base.githubStatus.includes("暂不可用")), `GitHub 索引状态异常：${base.githubStatus}`);
  check(mobile.overflow <= 0, `移动端 390 横向溢出 ${mobile.overflow}px`);

  const summary = {
    pass: failures.length === 0, strictLog, url, navStatus,
    base, relation, orbit, mobile,
    counts: { httpBad: httpBad.length, exceptions: exceptions.length, pageErrors: pageErrors.length, rcConsoleError: rcErrors.length, logEntryError: logErrors.length },
    errorsSample: { httpBad: httpBad.slice(0, 3), rcErrors: rcErrors.slice(0, 3), logErrors: logErrors.slice(0, 4), exceptions: exceptions.slice(0, 2) },
    failures,
  };
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
  process.exit(failures.length ? 1 : 0);
} catch (e) {
  try { await browser.close(); } catch {}
  console.error("smoke-browser 执行异常：", e);
  process.exit(2);
}
```

### D. verify-online.mjs（线上全量 SHA-256、lib/data 同源 200、429/5xx 退避重试、关键入口无 query 复查）

```javascript
// verify-online.mjs — 线上整包哈希与 lib/data 同源 200 验收（纯 Node >=22，只读）
// 用法 A（用本地目录作基准）：node verify-online.mjs public
// 用法 B（用停写时保存的冻结清单 JSON 作基准，推荐）：node verify-online.mjs %TEMP%\see-frozen-manifest.json
// 可选参数：--origin=https://37ric3wm347dgeuvcxc.traesite.cn  --json=<报告输出路径>
// 说明：带 ?recheck= 防缓存拉取全部文件；遇到 CDN 限流 429 或 5xx 自动按 Retry-After/退避重试，避免把限流误判为部署缺失。
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const origin = (args.find((a) => a.startsWith("--origin="))?.slice("--origin=".length) || "https://37ric3wm347dgeuvcxc.traesite.cn").replace(/\/+$/, "");
const jsonOut = args.find((a) => a.startsWith("--json="))?.slice("--json=".length);
const target = args.find((a) => !a.startsWith("--")) || "public";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let manifest;
if (target.endsWith(".json") && existsSync(target) && statSync(target).isFile()) {
  manifest = JSON.parse(readFileSync(target, "utf8"));
} else {
  const root = path.resolve(target);
  const files = [];
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      e.isDirectory() ? walk(p) : files.push(p);
    }
  })(root);
  const rows = files.map((f) => {
    const b = readFileSync(f);
    return { p: path.relative(root, f).replace(/\\/g, "/"), n: b.length, h: sha(b) };
  }).sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
  manifest = { rows };
}
const aggOf = (rows, key) => sha(rows.map((r) => r[key] + "  " + r.p).join("\n"));

let retriedCount = 0;
async function fetchOnce(url) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000), headers: { "Cache-Control": "no-cache" } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, retryAfter: res.headers.get("retry-after"), ctype: res.headers.get("content-type") || "", n: buf.length, h: sha(buf) };
}
async function fetchOne(url) {
  let last = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const r = await fetchOnce(url);
      if ((r.status === 429 || r.status >= 500) && attempt < 5) {
        last = r;
        retriedCount++;
        const ra = Number(r.retryAfter);
        const waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 20000) : [1500, 3000, 6000, 10000, 15000][attempt];
        await sleep(waitMs);
        continue;
      }
      return r;
    } catch (e) {
      last = { error: String(e.message || e) };
      if (attempt < 5) { retriedCount++; await sleep([1500, 3000, 6000, 10000, 15000][attempt]); continue; }
      throw e;
    }
  }
  return { status: last && last.status || -1, ctype: "", n: 0, h: "" };
}

const rows = [...manifest.rows].sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
const results = new Array(rows.length);
let cursor = 0;
async function worker() {
  while (cursor < rows.length) {
    const i = cursor++;
    const r = rows[i];
    await sleep(60); // 轻微错峰，降低平台 429 限流概率
    const url = `${origin}/${r.p.split("/").map(encodeURIComponent).join("/")}?recheck=${Date.now()}_${i}`;
    try {
      const live = await fetchOne(url);
      results[i] = { p: r.p, expectH: r.h, expectN: r.n, status: live.status, ctype: live.ctype, n: live.n, h: live.h, ok: live.status === 200 && live.h === r.h };
    } catch (e) {
      results[i] = { p: r.p, expectH: r.h, expectN: r.n, status: -1, error: String(e.message || e), ok: false };
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

const statOf = (filter) => {
  const arr = results.filter(filter);
  return { total: arr.length, http200: arr.filter((r) => r.status === 200).length, shaMatch: arr.filter((r) => r.ok).length, bad: arr.filter((r) => !r.ok).map((r) => r.p) };
};
const buckets = {
  all: statOf(() => true),
  lib: statOf((r) => r.p.startsWith("lib/")),
  dataAll: statOf((r) => r.p.startsWith("data/")),
  dataProfiles: statOf((r) => r.p.startsWith("data/profiles/")),
  dataTop: statOf((r) => r.p.startsWith("data/") && !r.p.startsWith("data/profiles/")),
};

// 不带 query 的关键入口复查（检测 CDN 未刷新）
const plainChecks = [];
for (const p of ["index.html", "app.js", "styles.css", "motion.js", "data/stations.json", "data/github-works.json", "lib/map-scene.js"]) {
  const local = rows.find((r) => r.p === p);
  if (!local) continue;
  try {
    const live = await fetchOne(`${origin}/${p}`);
    plainChecks.push({ p, status: live.status, match: live.status === 200 && live.h === local.h, liveN: live.n, expectN: local.n });
  } catch (e) {
    plainChecks.push({ p, status: -1, match: false, error: String(e.message || e) });
  }
}

const liveSorted = [...results].sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0)).map((r) => ({ p: r.p, h: r.h || "", n: r.n || 0 }));
const liveAgg = liveSorted.every((r) => r.h) ? aggOf(liveSorted, "h") : null;
const badList = results.filter((r) => !r.ok).map((r) => ({ p: r.p, status: r.status, expectBytes: r.expectN, liveBytes: r.n, expectSha12: r.expectH.slice(0, 12), liveSha12: (r.h || "").slice(0, 12) }));
const plainBad = plainChecks.filter((r) => !r.match);
const allPass = buckets.all.shaMatch === buckets.all.total && liveAgg === aggOf(rows, "h") && plainBad.length === 0;

const report = { origin, at: new Date().toISOString(), pass: allPass, retriedRequests: retriedCount, buckets, liveAgg, plainChecks, badList };
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: allPass, origin, retriedRequests: retriedCount, buckets, liveAgg, plainBad, badList }, null, 2));
if (!allPass && plainBad.length) console.error("提示：带 ?recheck 请求与不带 query 请求结果不一致时，通常是 CDN 尚未刷新（实测部分模块 s-maxage=120），请等待 130~180 秒后重跑。");
process.exit(allPass ? 0 : 1);
```

### 四份内嵌脚本的本轮真实自测记录

| 自测对象 | 运行方式 | 真实退出码 | 关键实测结果 |
| --- | --- | ---: | --- |
| `verify-online.mjs`（当前含退避重试版） | 用 f7ea989e 绑定快照的 manifest JSON 比对线上（当前线上尚未重部署） | **1**（准确判失败） | `retriedRequests = 0`；`all={total:128,http200:128,shaMatch:124}`；`lib={11,11,11}`；`dataAll={110,110,110}`；`dataProfiles={100,100,100}`；`dataTop={10,10,10}`；`liveAgg = 5a53fd40e70e8881ffb168af37fbdce73e9bef5c0cdee48f5061231f7adb526d`（与绑定复算线上聚合一致）；`badList` 精确列出 4 个 DIFF 文件；`plainBad` 列出 index.html / app.js / motion.js 三项不带 query 旧版 |
| `smoke-browser.mjs` | 跑线上（默认严格模式） | **1** | 精确报出 6 条线上 failures（见 §1.4），counts = httpBad:1, rcConsoleError:1, logEntryError:3, exceptions:0, pageErrors:0 |
| `smoke-browser.mjs` | 跑本地 f7ea989e 绑定快照（默认严格模式） | **1** | 唯一失败项是 2 条论坛 CORS `Log.entryAdded`，其余（KPI 6、关系 246、轨道 100、hero 数字、GitHub 状态、HTTP 200、无异常、移动端 0 横溢）全部通过 |
| `smoke-browser.mjs` | 跑本地 f7ea989e 绑定快照（诊断 `SMOKE_STRICT_LOG=0`） | **0** | `pass: true, failures: []`（其余所有硬断言未放宽） |
| `make-manifest.mjs` | 对仓库 `public/` 生成临时 manifest | **0** | 输出 count/bytes/agg 与当时独立 SHA 聚合完全一致；rows 每项含 `p, n, h` |
| `serve-public.mjs` | 启动本地服务后 fetch `/` 与 `/data/github-works.json` | — | 分别返回 200 `text/html; charset=utf-8` 与 200 `application/json; charset=utf-8`，测试后进程已关闭 |

---

## 6. 与仓库内其他并行文档的关系及已知差异说明

1. **`docs/DEPLOY_READY_FINAL.md`（17:48 前序产出）**：其冻结指纹为 128 文件 / 4,539,146 B / 聚合 SHA `5fbc967d75abf582…`。此后 app.js 修复、siteUrl 回填、index.html 与样式持续更新已使该指纹过期，**切勿再用它作为本次部署验收基准**——以停写后阶段 3 重新生成的 manifest 为准。
2. **`docs/JUDGE_RECHECK.md`（18:09）**：其「P0-1 关系、P0-2 数据屏、P0-6 GitHub 已修」指本地源码状态（本报告本地绑定快照浏览器实测确认这三项在本地确实已修复）；其「console 0」未计入 CDP `Log.entryAdded` 的 2 条 CORS 红错；其「P0-7 线上回退」与本报告 §1「线上当前是坏版」结论一致。
3. **`docs/SITE_FINAL.md`（18:13）**：与本报告 §2 一致——siteUrl/canonical/og 只改了本地源码与 config，未部署，线上 meta 未生效。
4. **提交 ZIP 与 PACK_MANIFEST（写入时实时核查）**：仓库 `submit/see-submission.zip`（mtime 2026/12/24 18:26:30）实测 **7,376,606 B**，SHA-256 `03daee930198ed3be73d8bcb1a8b4b5086eafdcc08f54a096ad17990e8fbe8c2`（18:19:36 与 18:20:50 曾各生成一次同尺寸不同头部时间戳的 ZIP，SHA 分别为 e156fa99… 与 cfca7b59…，说明并行构建线在持续重打包）。由于打包后 public/ 源码继续被改，停写后应按构建线规范重新生成一次 dist 与提交 ZIP，并核对 PACK_MANIFEST 内 ZIP 哈希与磁盘文件一致。 另外 `docs/BUILD_FINAL.md` 截至写入时尚未生成。
5. **本轮边界确认**：严格遵守 `fix-deploy.md` 约束——**未部署、未改任何代码或配置、未运行 --fix 或仓库内打包，仓库内唯一新增/写入文件为 `docs/DEPLOY_RECHECK.md`**。
