# SEE 部署终检与哈希重新冻结（DEPLOY_READY_FINAL）

- 任务来源：`docs/tasks/final-deploy.md` —— 「只写 docs/DEPLOY_READY_FINAL.md，核构建/dist/siteUrl/公开链接可打开/投稿清单，缺项列P0。」
- 仓库根目录：`C:\Users\35436\Desktop\代码\SEE`
- 最终冻结与终检完成时间：**2026/12/24 17:47:26.774（本地时间，UTC+8）**
- 本轮写入边界：**本轮对仓库的唯一写入是本文件 `docs/DEPLOY_READY_FINAL.md`**。未改 `public/`、`dist/`、`config/`、`tests/`、`scripts/`、`package.json`；未执行 `check-versions --fix`；未覆盖仓库 `dist/see-standalone.html`；未正式部署；未执行 `git add` / `git commit`。所有离线构建均在 `%TEMP%` 下的隔离副本中执行，临时 HTTP 服务、Chromium 实例与临时构建目录用后即关闭/删除。

## 总体结论：⛔ BLOCKED —— 当前不可正式部署，也不可直接提交投稿材料

1. **工作区仍在被并行任务高频写入，冻结后几十秒内即发生漂移**：从 17:32:55 到本轮最后一次写入，已实测到 `public/` 聚合指纹至少 6 次不同取值（见 §7.1 时间线），`public/app.js` 在 17:30–17:45 间被连续改写（114,088 B → 115,856 B → 117,904 B，后续又重排 `?v=`）。因此任何冻结清单都必须配合**停写确认**与打包前的即时校验（§7.3）。
2. **本次重新冻结指纹（最新稳定窗口快照）**：`public/` 共 **128 个文件 / 4,539,146 B（4.33 MiB）**，聚合 SHA-256：
   `5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6`
   - 稳定采样窗口：2026/12/24 17:46:47.085 与 2026/12/24 17:46:53.149 两次独立全量哈希采样一致（间隔 6.06 秒）。
   - 终检后续步骤（隔离构建、测试门禁、浏览器实测）结束于 2026/12/24 17:47:26.774，当时复算 live `public/` 聚合指纹为 `5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6`：**仍完全一致（无漂移）**。冻结与尾段复算之间无文件内容差异。
3. **本轮实测发现当前代码存在 3 个浏览器级硬故障 + CI 阻断 + 材料缺项，共 12 项 P0**：
   - `P0-01`：点击「关系视图」无反应（`[data-map-view]` 事件绑定丢失，`state.mapView` 恒为 `"orbit"`）。
   - `P0-02`：`renderDataScreen` 运行时抛 `ReferenceError: sourceCounts is not defined`，数据屏渲染被中断并产生 console error（并行重构把变量定义留在了上一个函数作用域）。
   - `P0-03`：启动自动 fetch 外部不存在的 `github-works.json` 导致 **HTTP 404** 与 404 console error；另有外部论坛 `latest.json` 跨域 CORS console error。
   - `P0-04`：缺 `package-lock.json` 阻断 CI `npm ci`；当前 `?v=` 版本自检通过（但并行写入下随时可能再漂移）。
   - 同时注意：尽管 `npm test` 本轮跑通 **292/292**，上述 3 个浏览器级故障**全部被单测漏检**。
4. **不要现在覆盖线上**：线上现网（`https://37ric3wm347dgeuvcxc.traesite.cn/`）目前跑的是约 16:55 的旧前端，点击关系视图仍能正常显示 246 条候选边、且不触发上述新代码错误；如果现在把本地 `public/` 推上去，会造成明确的功能回退。线上数据快照本身已是 100 站 / 246 边。

---

## 1. P0 缺项总表（缺项全部列 P0）

| 编号 | 核查域 | 缺项与实测证据 | 影响 | 责任方建议 | 解阻验收标准 |
|---|---|---|---|---|---|
| **P0-01** | 构建 / 核心交互 | **关系视图切换绑定丢失**：`public/` 下所有 JS（含 `app.js`、`motion.js`、`lib/*.js`）检索 `data-map-view` 为 **0 处**；`state.mapView` 仅在 `app.js:41` 初始化为 `"orbit"`，后续只有读取（行号 883、1066、1067、1068、1073）无赋值；而 `public/index.html` 仍有 `data-map-view="relation"` 按钮（存在、未 disabled、无遮挡）。Playwright 对冻结快照本地 HTTP 与新鲜隔离离线包（`file://`）实测：点击关系按钮 5 秒后 `.relation-link` = 0，按钮 class 为 `map-view-button`，地图 `data-entrance-view` 仍为 `orbit`。原生 `.click()` 同样无效。 | 本地新版与离线包核心视图不可切换；直接部署会把线上目前正常的关系视图（246 条候选边）打回退。 | 前端负责会话 | 恢复 `[data-map-view]` 点击监听与 `state.mapView` 更新；补充点击切换的自动化测试；浏览器实测点击后渲染 246 条 `.relation-link`、切回轨道正常。 |
| **P0-02** | 构建 / 运行时渲染 | **数据屏 `renderDataScreen` 越界引用变量抛 `ReferenceError`**：最新 `app.js` 中 `const sourceCounts` 定义在第 **1142** 行（位于前一个函数体内），而 `function renderDataScreen(snapshot, diff)` 从第 **1179** 行才开始，并在第 **1205** 行模板字符串中引用 `sourceCounts["forum-index"]`。Playwright 实测冻结快照与新鲜离线包 console error 均含：`[SEE] render renderDataScreen failed ReferenceError: sourceCounts is not defined at renderDataScreen (.../app.js:1205:68)`（被业务层 try/catch 捕获记为 console.error，故 `pageErrors` 虽为 0，数据屏仍渲染失败并产生 console error）。 | 核心「数据口径/状态屏」区块无法正常渲染；触发 console error，违反上线冒烟 console error = 0 门禁；录屏/截图会拍到残缺区块或报错。 | 前端负责会话 | 将 `sourceCounts` 的计算移入 `renderDataScreen` 函数体内（或改为参数/纯函数传入）；实测 `#data-screen` 正常生成 6 张 `.data-kpi` 卡片，console 无 `renderDataScreen failed`。 |
| **P0-03** | 构建 / 网络门禁 | **自动拉取不存在的外部 JSON（HTTP 404）+ 跨域 CORS 报错**：`app.js:20` `GITHUB_WORKS_URL` 指向 `https://raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json`（该仓库 `main`/`master` 分支均无此文件）；`app.js:2298` 在 `requestIdleCallback` 中自动调用 `loadGithubWorks(false)`。Playwright 实测该 URL 返回 **HTTP 404** 并产生 `Failed to load resource: the server responded with a status of 404 ()`。本地已有 95 B 同源 `public/data/github-works.json`，但线上同源 `/data/github-works.json` 实测也是 404（未部署且前端未走同源）。此外启动还会跨域 fetch 论坛 `https://forum.trae.cn/c/45-category/45/l/latest.json?...` 被 CORS 拒绝（`net::ERR_FAILED` 及 CORS console error，本地 HTTP 与 `file://` 均复现；线上现网此前实测也有 2 条同类 CORS console error）。 | 直接违反 `docs/DEPLOY.md` 上线验收门禁「404 请求数 = 0、console error 数 = 0」。 | 前端负责会话 | 改为同源 `./data/github-works.json` 并确保文件随站部署（或移除默认自动拉取、改为用户手动触发且处理 404）；评估论坛 `latest.json` 默认自动跨域请求改为按需触发或静默降级，确保正式域名下 404=0 且 console error=0。 |
| **P0-04** | 构建 / CI 门禁 | **CI 前置条件不满足**：① 根目录缺少 `package-lock.json`，而 `.github/workflows/ci.yml` 第一步 `npm ci` 强制要求 lock（文件注释亦明确写出）；尽管 `package.json` 的 `dependencies`/`devDependencies` 均为 `{}`，`npm ci` 仍会因无 lock 直接报错。② 当前 `?v=` 版本自检只读结果：ok: true，problems: []（styles.css → ?v=66424c71，app.js → ?v=7c742638）（CI 第二步 `node scripts/check-versions.mjs` 不带 `--fix`，失败即中断）。③ 工作区持续被并行写入（见 P0-06 与 §7.1），`?v=` 刚对齐就因 `app.js` 再改而失效。 | GitHub Actions 在 `npm ci` 或 `check-versions` 阶段必败。 | 工程 / CI 负责会话 | 生成合规 `package-lock.json` 并通过本地 `npm ci`；在停写后由前端负责人生成/对齐 `?v=`，只读 `node scripts/check-versions.mjs` 退出码 0。 |
| **P0-05** | dist 同步 | **仓库 `dist/`、分享 zip、提交包内 dist 均未同步到本次冻结快照，且都带缺陷**：仓库现有 `dist/see-standalone.html` 为 **956,087 B**（mtime 2026/12/24 17:30:15，SHA-256 `6cc6e20442cab6a8fa9db97b5dbbac619919730c2a89ff06568320ca809d6b00`）；按本次冻结快照内存快照隔离新鲜构建为 **967,583 B（945 KiB）**（SHA-256 `2da0dcdb2033964a70481486e414802cbd9fdffb779c3f5f2d82027d8bcffb3f`），两者相差 11,496 B。该仓库 dist 是 17:30:15 构建的旧快照产物，未包含之后多次 `app.js` 改动，且我们实测它同样存在关系切换失效与外部 404。`.trae-html-share-packages/public/index.html.zip` 为 1,237,457 B（mtime 2026/12/24 17:02:34），更加陈旧。 | 离线评审、录屏或分享拿到的不是本次冻结版本，且核心功能残缺。 | 离线包负责会话 | 修完 P0-01～03 并停写后重新 `npm run standalone`，仓库 `dist` 与冻结源码新鲜构建一致，并通过离线 `file://` 浏览器实测（关系 246 边、数据屏正常、0 404、0 console error）。 |
| **P0-06** | 公开链接 / 并发与版本一致性 | **线上前端代码与本地冻结不一致，且工作区并发未收敛**：线上首页 200，但线上 `app.js` 约 129,927 B（约 16:55 旧版），本地冻结为 117,904 B；线上 `/lib/map-scene.js` 实测 HTTP 404（本地存在），线上 `/data/github-works.json` 实测 HTTP 404。同时 17:32 之后 `public/` 至少发生 5 次可测漂移（见 §7.1），说明尚无「停写窗口」。另外仓库根目录无 `execution.json`（Trae 部署源临时目录需自行放置内容为 `{}` 的 `execution.json`）。 | 现在直接全量覆盖 `public/` 会把 P0-01/02/03 引入线上；不停写则无法保证上传的是已验证的那一份代码。 | 发布负责会话 | 先由协调人确认所有并行会话停写；修完代码缺陷后重新冻结并部署完整 `public/`（根含 `index.html`），部署临时源目录含 `{}` 的 `execution.json`，目标 Site ID `37ric3wm347dgeuvcxc`。 |
| **P0-07** | siteUrl | **`siteUrl` 为空，且未完成外部网络环境验证**：`config/site.json` 第 4 行 `"siteUrl": ""`，`"officialTrack": null`；`public/index.html` 因此未输出 `<link rel="canonical">` 与 `og:url`，`og:image` 为相对路径 `assets/og-cover.png`（线上绝对地址实测 HTTP 200）。本机 DNS 可将 `37ric3wm347dgeuvcxc.traesite.cn` 解析为 `61.184.11.92`，但 `docs/DEPLOY.md` §5 要求回填前在**外部网络环境**验证域名可解析 + 首页 200 且为 SEE 内容；本轮未完成外部网络环境复测，故按规则不擅自回填。错误拼写 `37ric3wm347dgeuvoxc.trae.site.cn` 实测 `ENOTFOUND`，严禁使用。 | 分享元数据缺正式 URL；盲目回填未验证域名有污染正式地址的风险。 | 发布负责人（本人确认公开域名） | 外部网络环境验证最终公开域名通过后，执行 `node scripts/set-site-url.mjs <https://正式地址>`，重跑 `validate`、离线构建并同步线上头部。 |
| **P0-08** | 投稿包 / ZIP 格式与内容 | **`submit/see-submission.zip` 为非标准 ZIP（打包脚本写错 header），且 7/14 成员过期**：ZIP 大小 7,784,163 B（mtime 2026/12/24 11:01:45），SHA-256 `2eec8de04a46c723cc66a938e53c9d3080ddefa838e832f67da6ac0e611a5f0e`（与 `docs/PACK_MANIFEST.md` 自洽）。但 `scripts/submission-pack.mjs:36` 与 `:44` 在写入 `stamp.time` 前各多写了一个 `u16(0)`，使本地文件头前缀变为 32 B（标准 30 B）、中央目录头前缀变为 48 B（标准 46 B），文件名长度字段与额外字段长度错位。实测 Python 标准库 `zipfile.ZipFile` 直接抛 `BadZipFile: Corrupt extra field 682d (size=29285)`，`tar -tf` 也不识别。按真实偏移解析 14 个成员：**7 个 DIFF** —— 包内 `dist/see-standalone.html` 为 **1,395,900 B** 旧产物（59 站时代），仓库现为 956,087 B（新鲜构建 967,583 B）；6 个 `docs/SUBMISSION*.md` 字节数均与仓库当前文件不同。7 张 10:00 PNG 字节未变。 | 标准解压工具可能打不开或报错；即使解开也是旧离线包与旧文案。`PACK_MANIFEST.md` 只核对「ZIP 整体哈希与清单自洽」，完全没发现格式非法与内容过期。 | 打包脚本负责会话 + 投稿负责人 | 修正 `submission-pack.mjs` 多余的 `u16(0)`（优先改用成熟 ZIP 库），在代码与材料定稿后重打 ZIP；用系统/Python 标准 `zipfile` 实际解压成功，且解压后 14+ 个文件 SHA-256 与当时仓库逐一一致。 |
| **P0-09** | 投稿清单 / 截图 | **V2 要求的 12 张 `sub-*.png` 为 0/12，现有 7 张截图未重拍**：`docs/SUBMISSION_POST_V2.md` 要求 `sub-01-hero.png` … `sub-12-caliber.png` 共 12 张；全仓检索 `sub-*.png` 为 **0 个**。`.screenshots/final/` 只有 10:00 生成的 7 张旧图（`01-hero.png`…`07-mobile-relation.png`），既不符合命名/数量要求，也早于 17:00 后的多轮 UI 与地图改造。 | 投稿证据链缺项；且 P0-01/02 未修前，关系视图与数据屏截图必然是不合格画面。 | 投稿 / 截图负责会话 | 在代码修复并上线稳定后，按 V2 清单重拍全部 12 张 `sub-*.png`（含关系视图 100 节点/246 候选边、边证据、票根正反、对照与导出 JSON、纠错未提交口径、护照、移动端、数据口径屏），逐张人工核对无报错。 |
| **P0-10** | 投稿清单 / 录屏 | **1–5 分钟演示录屏未录制**：全仓检索 `*.mp4` / `*.webm` / `*.mov` 为 **0 个**；`docs/SUBMISSION_POST_V2.md` 自评项也写明「演示视频（1–5 分钟）→ 未录制」。现有 `docs/DEMO_SCRIPT.md` 仅为文字脚本。 | 演示视频为投稿材料明确组成项，缺项不可提交。 | 投稿负责人（本人录制） | 按 `docs/DEMO_SCRIPT.md` 在最终稳定环境录制 1–5 分钟视频，演示过程关系视图可切、数据屏正常、无 404 或报错提示。 |
| **P0-11** | 投稿清单 / 身份占位 | **Session ID 与作者/联系方式占位未替换**：仍含占位的位置包括 `docs/SUBMISSION_POST_V2.md:92`（`<在此填入 TRAE 工程 / 会话 ID>`，另 `:6`、`:103` 有 `Session ID=<填写>` 字样）、`docs/SUBMISSION_POST.md:76`（另 `:4`、`:103`）、`docs/SUBMISSION_READY.md:70`（`〈Session ID 占位…〉`），以及 `docs/SUBMISSION_FORM_COPY.md:54-57` 连续 4 处 `<待填>`（作者/昵称、联系方式、TRAE 主页/ID、Session ID）。 | 正式投稿帖和表单残留模板占位，缺证明 TRAE 内开发的关键 Session ID。 | 投稿负责人（本人信息） | 用真实信息替换上述占位，复检 `<待填>`、`<在此填入`、`〈Session ID` 在待提交文案中的实际值为 0。 |
| **P0-12** | 投稿清单 / 表单与诚实口径 | **赛道/标签表单勾选与纠错接收口径待本人确认**：`config/site.json` 为 `seeTheme: "校园生活"`、`officialTrack: null`，TRAE 表单的赛道勾选与标签填写无法由文件代办。`public/data/corrections.json` 实测 `contact.configured: false`（`url: null, email: null`），页面当前如实将纠错下载标为 `not-submitted`（未提交、未受理）。此外 `docs/SUBMISSION_POST_V2.md:89` 仍写离线包 `801 KiB`，旧清单文档仍写「线上 59 站 / 276 测试」，均需更正。 | 表单漏选影响归类；文案若写成「纠错已提交/官方受理」或「线上 59 站/离线 801 KiB」则与事实冲突。 | 投稿负责人（本人决策） | 本人确认勾选「校园生活」赛道与标签；确认纠错策略（配置真实渠道，或明确保持「仅本地下载 JSON、未提交未受理」的诚实表述）；提交前统一更新所有过时数字。 |

> **历史文档时效声明**：`docs/DEPLOY_READY.md` 的「READY-TO-PACKAGE」结论与 25 文件聚合哈希 `49da6bd1…80e1` 仅对应 **00:15** 的 59 站旧快照，现已完全失效。`DEPLOY_VERIFY.md`、`SUBMISSION_CHECKLIST.md`、`SUBMISSION_POST_V2.md` 中「线上 59 站 / 147 边」「离线包 801 KiB」「`npm test` 276/276」等描述均与本轮实测不符（实测线上数据已是 100 站 / 246 边、新鲜离线包 945 KiB、`npm test` 为 292/292）。**一切以本文件实测为准。**

---

## 2. 核查一：构建

### 2.1 构建形态与门禁结果

- 站点本体为纯静态目录 `public/`（根含 `index.html`），无打包器、`package.json` 中 `dependencies`/`devDependencies` 均为 `{}`。**正式网站部署目标必须是完整 `public/`**，不是 `dist/`。
- 离线单文件 `dist/see-standalone.html` 由 `scripts/build-standalone.mjs`（`npm run standalone`）把 `public/` 中资源与 100 份档案内联生成；脚本自检上限 `STANDALONE_MAX_BYTES = 1,500,000`（十进制字节），CI 另有 1.5 MiB（1,572,864 B）检查。

| 门禁 / 命令 | 本轮实测结果 | 证据与备注 |
|---|---|---|
| `npm test`（等价于 `node --test --test-concurrency=1` 全部 `tests/*.test.mjs`） | **✅ 通过（但有盲区）** | tests 292 / pass 292 / fail 0，duration 6358.651 ms（本轮终检尾段在 shell/Node 下重跑实测）。**重大盲区**：测试全绿但完全漏检 P0-01、P0-02、P0-03 三个浏览器级故障。 |
| `node --check public/app.js` 语法检查 | ✅ 通过 | 最新 `public/app.js` 语法解析 |
| `node scripts/validate.mjs` | ✅ 通过 | `契约校验通过：100 站（indexed 100 / connected 0，降级 否）` |
| `npm run profiles:audit` | ✅ 通过（17:3x 实测） | 100 份档案，58 份含抽取字段、共 296 字段（`problem=55 · audience=54 · interaction=57 · technology=54 · barrier=44 · boundary=32`）；该命令不带 `--fix`/`--apply` 时不改数据 |
| `verifyVersionRefs`（只读 `check-versions`，未加 `--fix`） | ✅ 当前通过（期间多次漂移） | ok: true，problems: []（styles.css → ?v=66424c71，app.js → ?v=7c742638） |
| CI `npm ci`（GitHub Actions） | ❌ P0-04 阻断 | 根目录缺 `package-lock.json` |

### 2.2 隔离新鲜构建（不触碰仓库 `dist/`）

在临时目录 `see-final-v2-1798105613149` 中写入**内存一次性读取的冻结快照**（每个文件在冻结采样时只读一次，确保构建输入与下方冻结哈希表 100% 同源），并复制 `config/site.json` 与 `scripts/build-standalone.mjs`，用 `node scripts/build-standalone.mjs` 构建（未使用 `fs.cpSync`）。构建后临时目录已删除。

| 自检字段 | 实测值 |
|---|---|
| 产物字节数 / 约合 KiB | **967,583 B / 945 KiB**（低于 1,500,000 B 脚本上限约 532,417 B） |
| 产物 SHA-256 | **`2da0dcdb2033964a70481486e414802cbd9fdffb779c3f5f2d82027d8bcffb3f`** |
| `stationCount` / `linkOk` / `connected` | `100` / `100` / `0` |
| `candidateEdges` / `inlineRelations` | `246` / `true` |
| `inlineProfiles` / `inlineFiles` | `100` / `103` |
| `selfCheck.ok` / `maxBytes` / `externalResources` | `true` / `1500000` / `[]`（注意：`externalResources` 只检查静态标签外链，**不含运行期 fetch**，见下表实测） |

### 2.3 浏览器运行实测（Playwright Chromium，1440×900，同一份冻结快照）

| 观测项 | 线上现网（约 16:55 旧前端 + 100 站数据） | 本次冻结快照本地 HTTP（精确测试 `5fbc967d…` 快照） | 本次冻结快照新鲜离线包 `file://` |
|---|---|---|---|
| 首页加载 / HTTP 状态 | 200（约 193 ms） | 200 | `file://` 正常打开 |
| 首屏三数字收敛（等待 7s） | `100` / `100/100` / `0` | `["100","100/100","0"]` | `["100","100/100","0"]` |
| 轨道节点 | 100 | 100 | 100 |
| 点击「关系视图」后（等 5s） | **正常切换，渲染 246 条候选边** | ❌ 失败：.relation-link=0，entranceView="orbit" | ❌ 失败：.relation-link=0，entranceView="orbit" |
| 数据屏 `renderDataScreen` | 旧版正常（未出现该新函数报错） | ❌ 渲染失败（#data-screen 下 .data-kpi = 0，报 ReferenceError） | ❌ 渲染失败（.data-kpi = 0） |
| HTTP ≥ 400 响应 | 0 条（早前实测） | ❌ 1 条（404 main/public/data/github-works.json） | ❌ 1 条（同源 GitHub raw JSON 404） |
| `pageErrors`（未捕获异常） | 0 | 0 | 0 |
| console error 条数与构成 | 实测记录 2 条（外部论坛 CORS） | 4 条：1 条 ReferenceError（renderDataScreen: [SEE] render renderDataScreen failed ReferenceError: sourceCounts is not defined
    at renderDataScreen (http…） + 1 条外部论坛 CORS 报错 + 2 条资源加载失败提示（含 404 / ERR_FAILED） | 4 条：1 条 ReferenceError（renderDataScreen: [SEE] render renderDataScreen failed ReferenceError: sourceCounts is not defined
    at renderDataScreen (file…） + 1 条外部论坛 CORS 报错 + 2 条资源加载失败提示（含 404 / ERR_FAILED） |

**构建域结论**：❌ **不通过**。虽然单测、契约校验、语法与离线自身体积检查能通过，但浏览器实测存在关系视图失效（P0-01）、数据屏 `ReferenceError` 渲染失败（P0-02）、外部 404 与 CORS console error（P0-03），且 CI 前置条件不满足（P0-04）。

---

## 3. 核查二：dist

| 产物 | 路径 | 大小 (B) | mtime（本地） | SHA-256 | 判定 |
|---|---|---:|---|---|---|
| 仓库现有离线单文件 | `dist/see-standalone.html` | 956,087 | 2026/12/24 17:30:15 | `6cc6e20442cab6a8fa9db97b5dbbac619919730c2a89ff06568320ca809d6b00` | ❌ 落后于冻结源码（新鲜构建为 967,583 B），且实测带关系切换失效与外部 404 |
| 本次冻结快照新鲜离线构建 | 隔离临时目录构建（已清理，未覆盖仓库） | **967,583** | 2026/12/24 17:47:26.774 窗口 | `2da0dcdb2033964a70481486e414802cbd9fdffb779c3f5f2d82027d8bcffb3f` | ⚠️ 与冻结源码严格对应，但仍带 P0-01/02/03 运行期缺陷，不可作为最终交付 |
| 提交 ZIP 内的离线单文件 | `submit/see-submission.zip` → `dist/see-standalone.html` | 1,395,900 | 11:01:45 打包（2026-12-24） | `5b82d33fdc1696f58647e4aaeb20fff39e6bde950b37e37ae95213a96b48dbe8`（据 `PACK_MANIFEST.md`） | ❌ 59 站时代的旧离线包 |
| Trae 分享 zip | `.trae-html-share-packages/public/index.html.zip` | 1,237,457 | 2026/12/24 17:02:34 | `c2b47255de73f59b8f4e648ca4235a1d728fc96df95348db20f4c8527b9b8f14` | ❌ 旧快照分享包，未同步当前代码 |

补充：
1. 以上现存三个产物**没有一个**对应当前冻结快照；仓库 `dist/` 与新鲜构建相差 11,496 B。
2. `docs/SUBMISSION_POST_V2.md:89` 仍写离线包为 `801 KiB`，与当前仓库 dist（约 934 KiB）和新鲜构建（945 KiB）均不符。
3. 本轮按要求未覆盖仓库 `dist/`；重建须留待 P0-01～03 修复、并行停写后执行。

---

## 4. 核查三：siteUrl

| 检查项 | 实测值 | 判定 |
|---|---|---|
| `config/site.json` → `siteUrl` | `""`（空字符串，第 4 行） | ❌ P0-07：按规则在外部网络验证前未擅自回填 |
| `config/site.json` → `officialTrack` / `seeTheme` | `null` / `"校园生活"` | 表单赛道需本人勾选确认（P0-12） |
| `categoryUrl` / `fallbackUrl` | `https://forum.trae.cn/c/45-category/45` | 实测 HTTP 200 |
| `public/index.html` `canonical` / `og:url` | 均未输出 | `siteUrl` 为空时的预期行为；回填后恢复 |
| `public/index.html` `og:image` | 相对路径 `assets/og-cover.png` | 线上 `https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png` 实测 HTTP 200 |
| 本机 DNS 解析 `37ric3wm347dgeuvcxc.traesite.cn` | 成功解析至 `61.184.11.92` | 本机网络正常 |
| 外部网络环境验证（`docs/DEPLOY.md` §5 前置条件） | **未完成** | ⛔ 阻塞回填：须在外部网络确认 DNS 可解析 + 首页 200 且为 SEE 内容 |
| 误拼域名 `37ric3wm347dgeuvoxc.trae.site.cn` | `ENOTFOUND` | 严禁使用 |

后续授权会话回填方式（本轮未执行）：`node scripts/set-site-url.mjs <https://最终验证通过的地址>`（位置参数传 URL；不带参数或加 `--show` 仅查看；非空地址换绑需显式 `--force`），随后重跑 `node scripts/validate.mjs`、重新生成离线包并同步线上 `<head>`。

---

## 5. 核查四：公开链接可打开

### 5.1 线上站点与静态资源

| URL / 对象 | 实测结果 | 与本地对比 / 说明 |
|---|---|---|
| `https://37ric3wm347dgeuvcxc.traesite.cn/` | **HTTP 200**（早前测得约 193 ms，终检尾段复测仍为 200），标题 `SEE · ARCHIPELAGO` | 线上 `app.js` 约 129,927 B（约 16:55 旧版），本地冻结为 117,904 B |
| 线上 `data/stations.json` | HTTP 200，SHA-256 与本地一致 | 100 站，`generatedAt: 2026-12-24T06:48:28.782Z`（本地 14:48:28），`stats: { total:100, indexed:100, connected:0, linkOk:100, linkBad:0 }` |
| 线上 `data/relations.json` | HTTP 200，SHA-256 与本地一致 | `uniqueEdges` / 条目数 = **246** |
| 线上 `data/corrections.json` / `diff.json` / `data/profiles/topic-616505.json` | HTTP 200，SHA-256 与本地一致 | 线上数据已是 100 站批次，旧文档「线上 59 站」过时 |
| 线上 `assets/og-cover.png` | HTTP 200 | OG 封面可访问 |
| 线上 `/lib/map-scene.js` | **HTTP 404**（curl 复测确认） | 本地存在（`lib/map-scene.js` 36,548 B），线上未部署（旧前端未引用它，故线上未因此报错） |
| 线上 `/data/github-works.json` | **HTTP 404**（curl 复测确认） | 本地有 95 B 空 `works` 文件，但未部署到线上 |

### 5.2 作品原帖与外部链接

| 链接类型 | 实测结果 | 结论 |
|---|---|---|
| 作品原帖 `https://forum.trae.cn/t/topic/<id>` | 快照巡检 `linkOk 100/100`（100 站 `check.state` 全为 `ok`、`httpStatus: 200`）；本轮实时均匀抽样 12 条 **12/12 HTTP 200**（162–457 ms）；Playwright 打开 `topic/616505`、`topic/617492` 均 HTTP 200 且标题为对应中文主题 | ✅ 原帖链接可打开 |
| 论坛分类页 `https://forum.trae.cn/c/45-category/45` | **HTTP 200** | ✅ 页面可打开；但 `l/latest.json` 接口禁止跨源 fetch（本地/离线实测 CORS `net::ERR_FAILED`），前端不应在启动时默认依赖其成功 |
| GitHub 仓库 `https://github.com/xiaohao8/SEE` | Playwright 实测 **HTTP 200**，标题 `xiaohao8/SEE · GitHub` | ✅ 公开仓库可打开 |
| GitHub Issue 模板链接（`index.html:103,104,128,129` 的 `work.yml` / `update.yml`） | 未登录浏览器跳转 `https://github.com/login?return_to=...`，**HTTP 200**（`Sign in to GitHub`） | ✅ 非死链，属 GitHub 正常登录跳转；评审未登录点击会先进入登录页 |
| 前端自动拉取的 `raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json` | Playwright 实测 **HTTP 404**（`/master/` 同名地址亦 404） | ❌ 死链（仓库分支中无此文件），即 P0-03 |

### 5.3 诚实口径核对

- 收录 ≠ 授权背书；候选关系边为文本相似度结果、未经人工逐一核验（当前 **246** 条）；`connected: 0` 如实显示为 **0**。
- 纠错下载 JSON 当前为 `not-submitted`（仅本地下载、未提交未受理），投稿与演示不得表述为「已提交官方 / 已获受理」。
- 线上现网关系视图正常，是因为线上仍跑 16:55 旧前端；**不能用线上现状推断本地新代码可直接安全上线**。

---

## 6. 核查五：投稿清单

| 投稿组成项 | 当前状态 | 关联 P0 |
|---|---|---|
| 线上公开地址 | 有 `https://37ric3wm347dgeuvcxc.traesite.cn/`（HTTP 200），但前端为旧版；现在不能直接用本地代码覆盖（会引入 P0-01/02/03） | P0-01～03、P0-06 |
| 离线备用单文件 `dist/see-standalone.html` | 文件存在、能打开，但落后本次冻结源码，且切不了关系视图、数据屏报错、有外部 404 | P0-01～03、P0-05 |
| 提交 ZIP `submit/see-submission.zip` | ❌ 非标准 ZIP 头（Python `zipfile` 报 `BadZipFile`）且 7/14 成员过期；`PACK_MANIFEST.md` 仅自洽未检出这两类问题 | P0-08 |
| V2 截图（12 张 `sub-01`…`sub-12`） | ❌ **0 / 12**；仅 7 张 10:00 旧图，未重拍 | P0-09 |
| 演示视频（1–5 分钟） | ❌ 0 个视频文件，未录制 | P0-10 |
| Session ID 占位 | ❌ 多个文档仍有 `<在此填入 TRAE 工程 / 会话 ID>` 等占位 | P0-11 |
| 作者/昵称、联系方式、TRAE 主页或 ID | ❌ `SUBMISSION_FORM_COPY.md:54-57` 共 4 处 `<待填>` | P0-11 |
| 赛道（「校园生活」）与标签表单勾选 | ⏳ `seeTheme` 已写「校园生活」，表单端需本人勾选确认 | P0-12 |
| 纠错渠道与口径 | ⏳ `contact.configured: false`（仅本地下载、`not-submitted`），需本人确认最终表述或接收渠道 | P0-12 |
| 文案数字一致性 | ❌ 仍有 59 站 / 147 边 / 276 测试 / 801 KiB 等过时数字散落在旧清单与 V2 文案中 | P0-12 |

---

## 7. 哈希重新冻结（`public/` 全量）

### 7.1 冻结算法、漂移时间线与本次冻结值

算法（与 `DEPLOY_READY.md` §4.2 一致）：递归收集 `public/` 全部文件 → 按 POSIX 相对路径 JS 默认字典序排序 → 每行拼 `"<sha256>  <相对路径>"`（两空格分隔）→ 用 `"\n"` 连接（末尾无换行）→ 整串取 SHA-256。

**本轮观测到的聚合指纹漂移时间线**（证明并行写入未停，冻结值具有严格时点性）：

| 时点 | 文件数 | 总字节 (B) | 聚合 SHA-256 | 备注 |
|---|---:|---:|---|---|
| 00:15:22（`DEPLOY_READY.md` 旧冻结） | 25 | 1,992,781 | `49da6bd1e43004ee2de9433bf118db9471755cb8636bb771330d070bde2680e1` | 旧 59 站快照，早已失效 |
| 17:32:55 | 128 | 4,527,650 | `335e5bf8435233a6902cc5edcf83038cb017da543bb2927c0d322ede56bd1243` | 双采样一致（间隔 103 ms） |
| 约 17:33 | 128 | 4,533,905 | `b83d353f5687afdca7c7294fbaa7b55c0911ec0d9041f332eadc0ba4afdaf16f` | 后续 `index.html`、`motion.js` 被并行改动 |
| 17:35:59.570 / 17:36:07.647 / 17:36:15.700 | 128 | 4,535,330 | `606e4541b3bfc24560f84ec8349a91e77186d7ed31fd380f4f010148b5d8093e` | 三次一致，随后 17:42 前 `app.js` 再改 |
| 17:42:09 | 128 | 4,537,098 | `0d3a01e349c5fa6ee2e3d88176d8e98bb27db7425fdc79280b38815806b4596f` | 仅 `app.js` 变为 115,856 B |
| 17:43:30.398 / 17:43:36.448 | 128 | 4,539,146 | `978d51f3d92f71b6267663a30c19b4f6183a445cef2c04788521e2ba19165f31` | 间隔 6s 一致；随后 `index.html` 的 `?v=` 8 位哈希对齐（`fe6483b9` → `7c742638`），聚合值于 17:44:04 变为下表的 `5fbc967d…` 并稳定保持至 17:47:27 |
| 2026/12/24 17:46:47.085 | 128 | 4,539,146 | `5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6` | 采样起点 |
| 2026/12/24 17:46:53.149 | 128 | 4,539,146 | `5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6` | **本次正式冻结（连续两次一致）** |

**本次正式冻结参数**：
- 文件总数：**128**（其中 `data/profiles/topic-*.json` 100 个，非 profile 文件 28 个）
- 总字节数：**4,539,146 B（4539146 B，4.33 MiB）**
- 聚合 SHA-256：**`5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6`**
- 稳定采样时刻：2026/12/24 17:46:47.085 与 2026/12/24 17:46:53.149（间隔 6.06 秒，内容哈希逐文件一致）
- 终检尾段复算状态：**仍完全一致（无漂移）**；截至文档写入后立即运行 §7.3 校验脚本的结果：见本节末尾实测输出。

### 7.2 全量文件哈希明细（相对 `public/` 的 POSIX 路径，字典序）

| # | 路径 | 大小 (B) | SHA-256 |
|---:|---|---:|---|
| 1 | `app.js` | 117904 | `9f86367c4a66df5cf176a809b1041b3ec3071a86d60751434bd4c4397c7b5f7d` |
| 2 | `assets/og-cover.png` | 281259 | `a3c011a3f296c044f4e6d13a2b0ff37473cd669d78f1d5e7700f79206f194180` |
| 3 | `data/corrections.json` | 786 | `54899559862c30e95136c7d2c6914ca77dd8ad244d294f835951963ddf4f375f` |
| 4 | `data/diff-inline.js` | 19812 | `35c3830eba85ffe967ecfa555ee8f6bedcf9612c4c28d29cc4dd9e6e52d83904` |
| 5 | `data/diff.json` | 1734027 | `bae5ef7761f18231c80e1a5cb086fff43c4c042b798906ce818d646ca44501dd` |
| 6 | `data/github-works.json` | 95 | `e6ebe62a473bea6170e11dddb434735af28c1de56524e8a0f3e3dfab6cdfff1d` |
| 7 | `data/patrol-history.json` | 45847 | `0d314526648f06cba312de5c4885454c0cc474ad9dd0f54c30ae18a58ee16cca` |
| 8 | `data/preview.json` | 32432 | `2c8f7738d49dda234d2616497df6ac24ba39a5901c493e2e1001bed89c18b82c` |
| 9 | `data/profiles/topic-604812.json` | 28273 | `f6ed476982b7b33a000cdfe044194e2ea76312dbeb1f841444f57d3fbe53eab5` |
| 10 | `data/profiles/topic-613848.json` | 31678 | `687c1492723abb9256e43b4c9bdd2d2a340d5cc59945f7b038cae6d119c3bacd` |
| 11 | `data/profiles/topic-613929.json` | 22147 | `e8424f304ce5d4570ad9a957e4d7eded74a5f31d60d91e4c50c0b382ca4ab39c` |
| 12 | `data/profiles/topic-614667.json` | 24292 | `d2dc2862af2e9ba30cd08495dbde567699c4698e44fee2e94a799aa29826187b` |
| 13 | `data/profiles/topic-615433.json` | 10450 | `9d79113c71f2529e271f4af2054638720e8d7f1f2917cebd8cabe688561f6867` |
| 14 | `data/profiles/topic-615547.json` | 24695 | `41e3d5134ee9f7f97c1221e36dbaec94bd85027d3a9c3d95e094cb9557bbd1c4` |
| 15 | `data/profiles/topic-616447.json` | 21415 | `1328ae3b11b558d8c21c95a0eaee21f5ae94f2f5ac3209d5b92babfa4216837c` |
| 16 | `data/profiles/topic-616505.json` | 18168 | `d15a752783f1cc1de4abf0227d5a8358b22cc98a9f97e2b36e4996cd3101996b` |
| 17 | `data/profiles/topic-616655.json` | 10076 | `7bae6d0ebb8cb0f854615665606243819c7cd6da86f4a9c5ae20a556de4dd90f` |
| 18 | `data/profiles/topic-616917.json` | 29954 | `65989445b72acfda123bbcd8bae4846445bca7a2685b9ee93dc10821ea849dc0` |
| 19 | `data/profiles/topic-616983.json` | 22392 | `64cf5f33da25dd563aef0594829f6e694f762a4e6411027a16026efd489000e0` |
| 20 | `data/profiles/topic-616984.json` | 21556 | `436993eda60d7b38455a2a2f1df6726028eedbd336a86cbd76424a498bb2d3b1` |
| 21 | `data/profiles/topic-616996.json` | 1705 | `23651839d4790fb26f642d8b3c75ebd3fd7d6208b07ccb6941f09e66b12ee5bf` |
| 22 | `data/profiles/topic-616997.json` | 15927 | `fd41bcaae081e3a9c03b0ca6e935c75f84ddd18aea4cee73ccd46db31a890d96` |
| 23 | `data/profiles/topic-616998.json` | 11027 | `ef1cb8d4e3d680137e02f5af3d0fa98ddac616878c76061031f1c4d3b63cb90f` |
| 24 | `data/profiles/topic-617000.json` | 11996 | `e16e1708ef7f1d06954695650f76a52c49221839c03041ab62cd6b8e86d422dd` |
| 25 | `data/profiles/topic-617001.json` | 11433 | `a13e38a9e083430acaac03abe57302e43b571d7315ed6f61fa826c5790a5f6f2` |
| 26 | `data/profiles/topic-617002.json` | 11442 | `163cfd53b3398cfaae0b6001f2fc6256cd1ccfffdae7e575d1de5b9395e99f1d` |
| 27 | `data/profiles/topic-617005.json` | 9361 | `5fb92fe74d6d9095a2fbd4b88dbfb6cb81d46af3cade37cd07c428cb5607e665` |
| 28 | `data/profiles/topic-617006.json` | 13354 | `76aabb5be39a7112f2e35dfb74d4fc6bfff96d0bbdfc0ee094e7e55aad3e25b8` |
| 29 | `data/profiles/topic-617008.json` | 5539 | `cb6643df61f7c50f8df799ee3d097913bb7629d45f4a447ac56642088e12f5d1` |
| 30 | `data/profiles/topic-617009.json` | 10609 | `802e8d1818cafd942d175873e334fbce1b32c1dc88edee85386cf63ea8c676b3` |
| 31 | `data/profiles/topic-617010.json` | 7258 | `b049a75c113d3883b69e203db02479fcf75bf91c68cf9f4ac1df2d42f2739bcd` |
| 32 | `data/profiles/topic-617015.json` | 10366 | `e375189734a8e6d9d43e553bb768b07b70362457019e9fe6f41886f3afbf93e8` |
| 33 | `data/profiles/topic-617017.json` | 9506 | `477c6f7af5b57b287f018300d279ef6600cc799d5c01b3faa0dbaae371d1555c` |
| 34 | `data/profiles/topic-617021.json` | 12673 | `ec10378a6d6806b11eec917db0a4bc0281f198b338708fface80017fe7a74824` |
| 35 | `data/profiles/topic-617022.json` | 7517 | `d3ed1e497af641ea5e67bed58cf356b115f4f8b98be9f1ccb711090d68f2ac80` |
| 36 | `data/profiles/topic-617024.json` | 8447 | `902bd1c8a0495e08f15400d74df39c393fd2909f32003ea51e777f09b81683b5` |
| 37 | `data/profiles/topic-617025.json` | 13012 | `00660c38dfc87de70b1170f36d448036ed247ad2a5a3e8db1d2fffd4417bc956` |
| 38 | `data/profiles/topic-617037.json` | 15012 | `7ce19e7ca46470d871a8fa52b7173ccd1f251ecc271b2ddc79ec520b4c64a668` |
| 39 | `data/profiles/topic-617038.json` | 13806 | `c7f26a06c7dd5e04012763789c2892c49ffe7e36c17ba6a2483dc3d849a8da1c` |
| 40 | `data/profiles/topic-617039.json` | 20547 | `c8f9557eb9278c0f14c073fc1b1ee45aa55b1eb625dcac9aa29cc8a9b353fae2` |
| 41 | `data/profiles/topic-617040.json` | 5617 | `113e8094239b02014f7bb996237aa326ddfb1f2272a2108987957ce4ea0debbf` |
| 42 | `data/profiles/topic-617041.json` | 8008 | `1ff7cfccfd67ed76a190a116cd21b8e521d822864c6ae461604a6a57e06efc71` |
| 43 | `data/profiles/topic-617042.json` | 13548 | `114ea84a505fa0da2dd7b1fc54e35e38897c69e95ba0341b03d0c1b9f7715f07` |
| 44 | `data/profiles/topic-617043.json` | 16094 | `934ff174a813544785f87dc7099cf714b25727e2653de171c877f1ad9b8bf9ff` |
| 45 | `data/profiles/topic-617044.json` | 13197 | `86d6158bd24df65993e3cc3cd29cb1309e06a3973beba8d30e8b2c12a02b60d0` |
| 46 | `data/profiles/topic-617045.json` | 7191 | `3e1acfa12ffaa41c10391abdf989341a380fbf3364e10dea4902e7edc0845ca1` |
| 47 | `data/profiles/topic-617046.json` | 13492 | `94a5f0d39013233ae525fdfebb269234362530523e88338982712959656f7bc8` |
| 48 | `data/profiles/topic-617048.json` | 13790 | `bacee37a739827ffb5fe4b76df56143abbedde6eca161786219e07acecd964a0` |
| 49 | `data/profiles/topic-617050.json` | 22382 | `df7fa7454e749781ec60a439a91487d6f6c370814729f70be4baf7344d94ad1c` |
| 50 | `data/profiles/topic-617052.json` | 10936 | `606da048ea405deb469b5a3e4c224fa7aacff85fe9ce90b0518db4dd81d3525a` |
| 51 | `data/profiles/topic-617054.json` | 14904 | `230c08bd30347e91a1f0ec7e17bee16d10b6677cf73706fd52dc307ee8d15681` |
| 52 | `data/profiles/topic-617056.json` | 3402 | `ee10f4f013b4164a1d1d477174be6af4a06adbbe7f8100f4cdd5789684c3d016` |
| 53 | `data/profiles/topic-617061.json` | 27101 | `35db79c595ad0d569315c34f3c44c54e3d7bbab4f1aae7a3c1c9b9e7ff89e069` |
| 54 | `data/profiles/topic-617064.json` | 13729 | `098736f74dbf8e95cc444497372e9e78856d8a40297f992537e8d6939be56fd7` |
| 55 | `data/profiles/topic-617065.json` | 13146 | `9234342789bbac35e9328205d835838384ceda2c7c5d673e960b0835d1151e6b` |
| 56 | `data/profiles/topic-617069.json` | 22295 | `6b9317a369f5b294e768aa689f729e2e2f8b66e20393eebb0d9855949a99581c` |
| 57 | `data/profiles/topic-617077.json` | 19278 | `aaf88d1a80ff12a3af68f52fc0da8ecb4556dc3f4692aef7abd73f4eeafabdbc` |
| 58 | `data/profiles/topic-617078.json` | 15354 | `a175e1bc111a8d2cdd7c76d08cf5bc25442fd783eb712380f2b245e3a87a9740` |
| 59 | `data/profiles/topic-617081.json` | 9555 | `ce036bfb8ed9d45da4692341bfdb6965be5a088db6d12ecc8c4eaf53c9f66f02` |
| 60 | `data/profiles/topic-617082.json` | 11148 | `1bcb747a9bbf090541fd428d0d1bf2d4562be48cc163d0ea2fcd47b15d0f94c9` |
| 61 | `data/profiles/topic-617088.json` | 29715 | `f7e434204864d59afd28781746b886b947d59604eee0c1df929c6771ec88ed30` |
| 62 | `data/profiles/topic-617092.json` | 15702 | `3ea95908871c168a0da71fc5c087e4656919de15a677aa82b35bd293c635beb7` |
| 63 | `data/profiles/topic-617093.json` | 23467 | `496a546130b88651a9a9c82bdc3bbdd39b39f877b3d6cc1cab1addff0f676d60` |
| 64 | `data/profiles/topic-617095.json` | 12084 | `69e51b03c470d67e4cdf8d3a1550857018f2f743b1307e9dd51177032a8335cf` |
| 65 | `data/profiles/topic-617102.json` | 12081 | `b8dcceb98275d5ca1b24b6bcffd778da998b5de9a04dd88473ffb2e65e6bdc92` |
| 66 | `data/profiles/topic-617103.json` | 10755 | `ac457d8f794799643fd6368ee2167dbae726653e736fd405731d70c4c7d0f550` |
| 67 | `data/profiles/topic-617107.json` | 9480 | `6bf38b87af78ed5e8b501b5765a3652b448e8ad002527d00c4bedb656c3c4d32` |
| 68 | `data/profiles/topic-617434.json` | 8150 | `83a22dd660e22ac675524e1d9950c98b2aecc9fc4c3738f4085dd1d4a26bb2d2` |
| 69 | `data/profiles/topic-617436.json` | 8849 | `b3a65b70f16e78c6b645236c558f332798ff4e7cb5257388e1877f4c263bbc63` |
| 70 | `data/profiles/topic-617437.json` | 6916 | `81b91f702efb6b6a7af62c6d48fbe1c6666ea7b4425369299688ab51cb8dfc24` |
| 71 | `data/profiles/topic-617438.json` | 10129 | `d314e5be642d3c678d2e6d9645ca0acadc5fe3d4b4b8f4fae2d485d318961978` |
| 72 | `data/profiles/topic-617439.json` | 10539 | `6ab5b1de31afda82d9b0ae1be7cc81e0bbef8c03a515a5260e01ff922c5c6d57` |
| 73 | `data/profiles/topic-617440.json` | 12369 | `22539e6d00ec32edefaa73ae11c43390fdfd2b8e8a247ca46207700434726f12` |
| 74 | `data/profiles/topic-617441.json` | 7913 | `5d5f9ecdedc97da313c84618757ba79c49e3a6c45a74bcbaf4f5311d2ab35fd4` |
| 75 | `data/profiles/topic-617442.json` | 31071 | `91a373e6d2d27fce2513d06d70bfe0b1abb080e578adadc8b58077e5b1d7c200` |
| 76 | `data/profiles/topic-617443.json` | 9999 | `77704ddaac4924bc7953bf4ca6c90aceba450d621411ef1d4f502b15056fa40b` |
| 77 | `data/profiles/topic-617446.json` | 5429 | `e72058d491818b3e00c4f3e8a26948e526b89b60b431bf01bb8c6a2bde61279c` |
| 78 | `data/profiles/topic-617447.json` | 3946 | `dd186e7acb53ffa4535e0ee8a672a08e7bce4d84bc9cb49347b4923aad7d0c71` |
| 79 | `data/profiles/topic-617448.json` | 7826 | `de6bec7bbe4edd846e1188f126915f0ae968076f6851daea3784c7364f0fb26a` |
| 80 | `data/profiles/topic-617450.json` | 10971 | `6fbe4e46ff308499c5933b793185b9e172a1e388758cd4e222c18c6c80c734d4` |
| 81 | `data/profiles/topic-617451.json` | 6847 | `d86050485b0a66c8ec05308844eaeb3ac79dfdbd2a1d89ff96081982c1d1b492` |
| 82 | `data/profiles/topic-617453.json` | 8998 | `fb234d2394240488ca1af472d7666d9d9945557a9ff2b951e685296cbe4bd463` |
| 83 | `data/profiles/topic-617455.json` | 8982 | `4dd2b6fc3cf48924940f608e97736c2d1631248e9cee98a71e749b2abadb985d` |
| 84 | `data/profiles/topic-617456.json` | 9577 | `25fe7d955aceb9e7998b8cbbd2aead47be55be273cfb9b1cefd308bc6ed5f1e1` |
| 85 | `data/profiles/topic-617458.json` | 6323 | `0d721743e1c1f81277452c04f24cbfbf2ffb4127f418ca51adcd33b3c0d4d984` |
| 86 | `data/profiles/topic-617459.json` | 16963 | `74a62ce711823da35573914c6b4320331189d44ad6a1ac18eac68302eb24e95c` |
| 87 | `data/profiles/topic-617463.json` | 15777 | `afa02337a697260c75bca2f133cb32dee753aa751b889b634c8310035afb047e` |
| 88 | `data/profiles/topic-617465.json` | 8043 | `cd91679910478d6a5ff80500c7926f9df371184a1ee29169ddff50a2dac15f54` |
| 89 | `data/profiles/topic-617466.json` | 9600 | `55bb24be08b56c644f44231ee40be1251f66a039d3b39053abe5d155fd3fd71c` |
| 90 | `data/profiles/topic-617469.json` | 8100 | `3863102df3febd892f60c7a5fff241ce87540f8c989f1e0255ccf39ac69fd6a7` |
| 91 | `data/profiles/topic-617470.json` | 2955 | `aff12aefc322a668bede1ed04a8b08b32c37bd3a43f12e999dc4b33722eadb42` |
| 92 | `data/profiles/topic-617472.json` | 10212 | `708290e306d1b3259244c324ea35024d2a6fb925940ec91fa31b724e15ee3ce7` |
| 93 | `data/profiles/topic-617473.json` | 17199 | `31551086f776530cb40e73fa0e4825ea7313a8392cc2a3089830b2a92d18e302` |
| 94 | `data/profiles/topic-617474.json` | 17595 | `49f421907d0d9cfcddcc681c05e0109742dc7fe1a0af63bc8ef1b55a44e0ba64` |
| 95 | `data/profiles/topic-617475.json` | 10311 | `800a94379aac41f556c2c700a26054fa6da3e97fe8004657c66daf424695e927` |
| 96 | `data/profiles/topic-617485.json` | 11033 | `558d581261e058adea945413958fe05b066cea95b052627027ce785ce6550e31` |
| 97 | `data/profiles/topic-617487.json` | 16135 | `c5698bc6e4cab60c10a9fc908ba251a3cb2a32240062f4ec3d3273ede9663703` |
| 98 | `data/profiles/topic-617488.json` | 10139 | `5107139839388476bc3afda89e5485e76dfbe2448ed8266e60c91f5f3edbd9fc` |
| 99 | `data/profiles/topic-617489.json` | 8143 | `25da0d2ccbad75b78bdbf413baeb315683bdf27af9ffeb4a17f2a6cc4360c3bc` |
| 100 | `data/profiles/topic-617491.json` | 37388 | `3e0bd7763bc46093b66950ae9c25fd0f16b2bf145e837d4293e9dc3ea0e5ec30` |
| 101 | `data/profiles/topic-617492.json` | 7480 | `4cf01ef9be8e2f48e0200aa1a52a1a066431b7b72d5bfffc8a94b41edff3f979` |
| 102 | `data/profiles/topic-617494.json` | 27530 | `9ece981b237290c940cc22049df1463dad44f329120591f23211fff92b1a443f` |
| 103 | `data/profiles/topic-617496.json` | 5298 | `86c1029010f17b356a9b7be0836eca2947c771909b29110c1bde5bb616ee3fd4` |
| 104 | `data/profiles/topic-617497.json` | 14194 | `036399cfa631ab7a72eaba7f0f33d8a7328297502d51916bb5d97e0ed9e36bea` |
| 105 | `data/profiles/topic-617498.json` | 7214 | `0db4936b6859183c9b2ab096405eaad7af4f4750f9558f07c7913f3457cff4ad` |
| 106 | `data/profiles/topic-617499.json` | 7888 | `10aca682a29eff533e35b4e5ae0c33bddf96177695d3a0ff613e12b452413fc1` |
| 107 | `data/profiles/topic-617500.json` | 8889 | `eb6dd7ee5dcfde375ef9e934efec508e220f38e4de3dc0af957e51d7ff88105f` |
| 108 | `data/profiles/topic-617508.json` | 16913 | `27c980a7a8e79a62cc01623a203ba2406de3ab18ab7d47b62796721908cbb395` |
| 109 | `data/relations.json` | 171755 | `e66419d5a59d0ff1e9455c15b3c8a6e701d76e5aceb40b31389f68edb54cad58` |
| 110 | `data/stations-bootstrap.js` | 172739 | `df72546bbfaea4a5d022838841603f3d6a92a6cbccd201621da5b49e0f29a46f` |
| 111 | `data/stations-inline.js` | 172743 | `08cf4458f7710fe299252e5dbfea382931f9b39fe7ebff88f1d96a8193bcb67b` |
| 112 | `data/stations.json` | 172713 | `4e7e0542b04fd0ca19caa467932c9e63cab41351bf36a04578ceca52f46cd803` |
| 113 | `index.html` | 16708 | `991d2815b5016bce5aac85b76ec9c96e2878b9230eef2c8f2a58c58407bb2ba5` |
| 114 | `lib/blindbox.js` | 2330 | `5070158242751de6b8d89c55891ebb2410c667dcb6369e65b9f9ab4075f0aff0` |
| 115 | `lib/compare.js` | 4517 | `63d37e1d714ad6edd6ff832a88206627a8d3c59456c4c95b4c14cbd7df5fb491` |
| 116 | `lib/gate.js` | 1926 | `13937fca4f1d73328aedf5056ec0a9bf6b8ef181cf3870ed4c0c7b9d46f810b0` |
| 117 | `lib/graph-stats.js` | 3544 | `b3fcd2c5c3bdc6407a333d2d678dd43772e233c9260a27664d74b5d12545ba4c` |
| 118 | `lib/highlight.js` | 3647 | `e8db4fa0acd67d1ac3177a18f517730f53614f39574e70bf28a9307b00a87fd6` |
| 119 | `lib/intake.js` | 8844 | `163da0f174dfec742e45b4d124af1ffdff5d5ecb4974dba9cd415ed33e4c97bc` |
| 120 | `lib/map-interact.js` | 7305 | `efae174b246f0d24a4bc5dfa95beced1483cbd9179275d7e62bd41f3b0d0e5ee` |
| 121 | `lib/map-layout.js` | 7714 | `6fcf1e53ad7a55c7350b3b70f2abaa592f5418b067d77628e8c0cc4557a14b65` |
| 122 | `lib/map-scene.js` | 36548 | `254baa470215e1b5afaefaf9feae113206ea054a99cd16727ac3d2cd7eaf1e4e` |
| 123 | `lib/route.js` | 2651 | `3c40b488eb9cfe46c6849fbe7c878b4b81cb46221fb732a5e2793f0aa7839a7c` |
| 124 | `lib/search.js` | 7641 | `018c7b638d77d03c6b38ffab6e690525da8d6e54b4de2eee1c5118fa511bd5de` |
| 125 | `motion.js` | 33507 | `3b01ab6bc8dd4cd3f9f750e17f429a065b4f8c64ce7e88019cef088e233cd825` |
| 126 | `styles-immersive.css` | 26805 | `de27d627c25fad3223d69eb1ec77bcb1fb0ebfc9511a2a02c1443ad3a16d1863` |
| 127 | `styles-legibility.css` | 5217 | `cbc257d6bba461f67ab7eb2b286683295c9e33ea2257e9e69f6b3f43dd4fe617` |
| 128 | `styles.css` | 105213 | `a294667397f306feb745e2d9b651644f0a84ae072f9e6dbccb59981a9874208b` |

### 7.3 打包/部署前必跑的漂移校验脚本（`verify-public.mjs`）

把下面代码原样保存到仓库外（例如 `%TEMP%\verify-public.mjs`），在**确认并行会话已停写**后执行 `node <脚本路径> public`（或指向解压后的发布目录）。同时必须先跑不带 `--fix` 的 `node scripts/check-versions.mjs`：

```js
// node verify-public.mjs <目录>
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const EXPECT = "5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6";
const EXPECT_FILES = 128;
const EXPECT_BYTES = 4539146;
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
const ok = agg === EXPECT && rows.length === EXPECT_FILES && total === EXPECT_BYTES;
console.log(ok ? "MATCH 清单一致，可继续后续流程" : "DRIFT 与冻结清单不一致：禁止打包/部署，先停写并重新冻结");
process.exit(ok ? 0 : 1);
```

**文档写入后立即实跑该校验脚本（对 live `public/`）的真实输出**：

```text
C:\Users\35436\Desktop\代码\SEE\public files=128 bytes=4539146 agg=5fbc967d75abf5825bf4a63cadc05502e10186924d53da3e4a3905cd98c7ccc6
MATCH 清单一致，可继续后续流程
（进程退出码：0；运行时刻 2026/12/24 17:47:27.682）
```

> 若输出 `DRIFT`，说明并行会话在冻结后仍在写文件 —— 必须先协调停写，待代码修复完毕并通过全部测试与浏览器复测后，再生成新的冻结指纹替换本节（当前冻结值将自然失效，这是防误部署保护机制的正常工作方式）。

---

## 8. 建议解阻顺序与上线冒烟门禁（本轮未执行）

1. **协调停写**：先让所有并行修改 `public/` 的会话暂停写入，确认工作区进入可锁定的静止窗口。
2. **修浏览器级缺陷**：
   - P0-02：把 `sourceCounts`（及配套变量）放回 `renderDataScreen` 正确作用域，确认数据屏 6 张 KPI 卡正常渲染。
   - P0-01：恢复 `[data-map-view]` 按钮监听与 `state.mapView` 状态更新，补点击切换测试。
   - P0-03：消除启动自动请求外部 `github-works.json` 的 404，处理论坛 `latest.json` 跨域 CORS 自动请求，目标为正式域名下 HTTP ≥400 = 0、console error = 0。
3. **补 CI 前置并跑全量门禁**：生成 `package-lock.json`（P0-04），在停写状态下对齐 `?v=`（由前端负责人执行 `node scripts/check-versions.mjs --fix`），再只读复跑 `check-versions`、`npm test`、`node scripts/validate.mjs`、`npm run profiles:audit`，并做真实浏览器点击切换与数据屏复测。
4. **重新冻结与重建 dist**：停写后重算 `public/` 聚合哈希（更新 §7 表格），运行 `npm run standalone` 更新 `dist/see-standalone.html`（P0-05），核对仓库 `dist` 与新鲜构建字节级一致，并在 `file://` 下复测无 P0-01/02/03。
5. **部署完整 `public/` 到 Trae 并做线上冒烟**：在部署源临时目录放置 `public/` 内容（`index.html` 在根）与内容为 `{}` 的 `execution.json`，部署至目标 Site ID `37ric3wm347dgeuvcxc`。部署后实测：首页 200、HTTP ≥400 请求 = 0、`pageErrors` = 0、console error = 0、首屏数字 `100`/`100/100`/`0`、轨道 100 节点、点击关系视图出 246 条候选边、数据屏 KPI 正常、点站开抽屉/Escape 关闭、移动端无横溢。
6. **外部网络验证后回填 `siteUrl`**：在外部网络环境确认最终公开域名 DNS 可解析、首页 200 且为 SEE 内容后，执行 `node scripts/set-site-url.mjs <https-url>`（P0-07），重跑 `validate` 与离线构建并视需要再同步线上。
7. **备齐人工材料并重打合规 ZIP**：基于最终版本重拍 12 张 `sub-*.png`（P0-09）、录制 1–5 分钟视频（P0-10）、填齐 Session ID 与作者信息（P0-11）、确认赛道标签与纠错诚实口径并修正过时数字（P0-12）；修复 `submission-pack.mjs` 后重打提交包（P0-08），用 Python 标准 `zipfile` 或系统解压工具实际解压并逐文件比对 SHA-256 通过后，再提交平台。

---

## 9. 本轮边界与清理自证

| 检查项 | 结果 |
|---|---|
| 仓库内本轮写入文件 | **仅 `docs/DEPLOY_READY_FINAL.md`**（未新建其他仓库文件，未改代码/配置/测试/`dist/`） |
| 原始数据保护 | `public/data/` 109 个文件相对地图接口任务前基线哈希内容 `changed=0, missing=0`（地图接口改造未修改原有数据；`public/` 后续变动均来自并行任务侧） |
| `--fix` / 正式部署 / git 提交 | 均未执行（`index.html` 在 17:34 的 `?v=` 变化及之后的变化均来自并行任务侧） |
| 临时服务 / 浏览器 / 临时目录 | 所有本地临时 HTTP 服务均已 `server.close()`、所有 Playwright Chromium 实例均已 `browser.close()`、隔离构建目录均已删除 |
