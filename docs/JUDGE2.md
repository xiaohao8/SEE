# JUDGE2 · 第二轮裁判验收

**被测版本**：`public/app.js` 84,712B（SHA-256 前 12 位 `B89483F8C9AA`，00:13:17）、`public/styles.css` 67,332B（`B4187553EF73`，00:14:40）、`public/index.html` 14,738B（`E495EF48F709`，00:13:40）；git 仍只有基线 `6a9d039`，工作区 49 项未提交改动。
**数据**：`generatedAt 2026-12-23T14:46:43Z`（本地 22:46:43），59 站 / linkOk 59 / connected 0 / 关系边 147 / 候选边 177 / `diff` +1·58·-1。
**判定**：**61 / 100 —— 可投，但两处“数据可信度”硬伤会被一眼戳穿。建议先修 P0-1、P0-2 再投稿。**

| 维度 | 得分 | 说明 |
|---|---|---|
| 首屏理念传达 | 14 / 20 | 一句话定位能看懂，但被工程黑话与排版缺陷稀释 |
| 数据可信度 | 10 / 25 | “59/59 已加载”是假数；对照字段全空仍展示 |
| UI 完成度 | 13 / 20 | 桌面 hero 排版塌、车票 3D 全面失效 |
| 移动端 | 8 / 10 | 横向溢出已彻底消除，但总高 8305px、触控目标过小 |
| 诚实口径 | 9 / 15 | 变化报告、connected 0、候选边标注做对了，“定期快照”无实现 |
| 工程可复现 | 7 / 10 | `npm test` 按 package.json 跑不起来 |

## P0（阻断投稿）

### P0-1　对照页是一整墙“未说明”

- **证据**：勾选 NO.00 + NO.01 后，对照表 6 行（解决的问题 / 面向对象 / 交互形态 / 使用门槛 / 技术与部署 / 功能边界）两侧全为“未说明”；“差异点”区块直接渲染出“未说明”两个字；表格底部再列一列“未说明”字段名。车票背面 `ARCHIVE / 档案背面` 同样 7 行“未说明”（官方赛道 + 六字段 + 标签）。
- **根因**：`app.js:38` `const NOT_STATED = "未说明"`；`app.js:906-944` `compareValue()` / `comparePayload()` 的 `unknown` 分支与 `different` 兜底。
- **改法**：删除 `NOT_STATED`；“对照只渲染双方都有值”的字段，缺一侧整行不出现；零共同字段时不渲染表格，只给空态“这两个作品目前没有可对照的共同字段”＋两个原帖链接；“差异点”为空时整块不渲染；档案背面空字段一律不出行。
- **验收**：任一对照组合里，页面文本中不出现“未说明”三个字。

### P0-2　“59/59 站已加载”是假数

- **证据**：`public/data/profiles/` 实际 10 个 JSON，`stations.json` 多数 `profilePath` 404；同版本截图 `04-compare.png` 该处为“1/59”，现测为“59/59”——数字随加载时序漂移。而文案写“体验入口依据已加载档案判定：59/59 站已加载，其余记为未判定，不编造”。
- **根因**：`app.js:290-307` `loadProfile()` 在 fetch 全失败后仍无条件 `station.profileLoaded = true`。
- **改法**：仅在 fetch 成功时置 `true`；文案改用真实计数，或改成“档案 10/59 已整理，其余仅展示标题与原帖链接”。这一句不改，整站“诚实”叙事会被它反噬。

### P0-3　车票翻面全面失效：用户直接看到镜像的背面

- **证据**：1280 宽与 510 宽均复现——页面加载后车票显示的是 `ARCHIVE / 档案背面`，且**文字整体水平镜像**。同时实测：`#ticket` `transform: none`（未翻转）、`transform-style: preserve-3d`；`.ticket-front` 存在、`display:block`、`backface-visibility:hidden`；`.ticket-back` `transform: matrix3d(-1,0,0,0,…)`（= rotateY 180°）、`backface-visibility:hidden`、`overflow-y:auto`。`elementFromPoint` 判前台面在最上层，视觉上却是背面具名其妙地压在前台面上——即 `backface-visibility` 在当前合成状态下失效，前台面被背面盖住。
- **根因**：`styles.css:17` 建立了 3D 舞台，`styles.css:308-316` 又给两面加了圆角、渐变、阴影，`styles.css:390/409-415` 在窄屏继续改写 `.ticket` 与面的尺寸；`.ticket-back` 同时是滚动容器。四代规则叠加 + 滚动容器 + 3D 变换，`backface-visibility` 不再可靠。
- **改法**：不再依赖 `backface-visibility`。改为显式可见性控制：两面同处一个 grid 单元，默认只显示 front，`.ticket.flipped` 时只显示 back，用 200ms 透明度淡入替代 3D 翻转；`.ticket-back` 去掉内部滚动，让整张卡随内容增高。
- **验收**：320 / 375 / 510 / 768 / 1280 五档，首屏车票必须是正读的正面；点一次出背面，再点回正面，无镜像文字、无内部滚动条。

### P0-4　测试证据不成立

- **证据**：`package.json` 的 `test` 为 `node --test --test-isolation=none "tests/*.test.mjs"`，Node 22.23.2 不支持该 flag，`npm test` 直接失败。改用 `node --test "tests/*.test.mjs"`：**65 pass / 1 fail**，唯一失败为 `tests/collect.test.mjs` 的 runner 级 `uncaughtException: Unable to deserialize cloned data`（单跑 8/8 通过）。而 `docs/tasks/ui-evidence.md` 写“npm test → 65 passed / 0 failed”。
- **改法**：改用可跑的命令；修 collect 用例的序列化异常；把真实命令与原始输出贴回证据文件。

## P1（投稿前应修）

1. **桌面 hero 排版塌**：`59 / 59` 被挤成两行；ⓘ 图标掉到标签下方单独成行；hero 大卡片右侧大片空白；护照块奶白底与深色面板割裂。
2. **首屏工程黑话**：“原子发布”“0 个临时预览站等待下一次成功快照确认”，对裁判零信息量，应改成“本期公开变化：新增 1、下线 1”。
3. **赛道口径混乱**：`stations.json` 59 站 `track` 全是“校园生活”、`officialTrack` 全空，筛选却提供 校园生活 / 学习科研 / 社会公益 / AI硬件 / 未标注；选“校园生活”会把标题写着“学习科研”的作品筛进来。赛道只认一个来源，没有就删该筛选维度，不留“未标注”。
4. **触控与字号**：`main` 内 312 个元素 `font-size < 12px`（最小 9px）；地图节点 22×22、ⓘ 按钮 14×10。正文 ≥14px、辅助 ≥12px、可点目标 ≥40px。
5. **对照表横滑无提示**：510 宽下 `.compare-table` 792px vs 容器 434px，可横滑但无提示、首列未冻结。
6. **“有体验入口”筛选几乎必空**：`stations[].experienceUrl` 全为空，判定依赖 10 份 profile。无数据就删该筛选项。
7. **“定期公开快照”无实现**：仓库内无 GitHub Actions / cron 配置，`config/site.json.siteUrl` 仍为空。补 workflow，或把文案改成“手动发布快照”。
8. **移动端总高**：510 宽 8305px、320 宽 10073px，页头 64px 非 sticky。长区块默认折叠、页头 sticky。

## 已核实通过（不必再改）

- 轨道图 `renderOrbitMap()` 已定义（`app.js:571`）并调用（`app.js:627`），59 节点全渲染；关系视图 147 边；发现流 8 卡；健康看板 5 项 KPI；纠错下拉 59 项；快照时间 22:46:43 与数据一致；控制台 0 error。
- 移动端 320 / 375 / 414 / 768 四档 `docScroll ≤ innerWidth`，无横向溢出、无越界元素（`overlappingPairs = 0`）。
- 筛选不是死控件：`data-compare-filter` 四个下拉只作用于对照候选列表（社会公益 6 项 / 学习科研 15 项 / 全部 59 项），空结果有诚实空态。
- 变化报告已剔除内部字段（58 条 changed 仅内部路径迁移，不计入公开变化）；`connected 0` 标注“尚未核验”；候选 147 条标注“人工核验 0”。

## 与第一轮的关系

`docs/JUDGE_ACCEPTANCE.md`（43 分）的四条硬伤中，地图 0 节点、关系 0 边、首屏报错已修复，`npm test` 仍未修。**本轮新增的两条硬伤都属“数据诚实性”**——对照占位墙与 59/59 假数，恰好打在 SEE 唯一的卖点上，性质比渲染 bug 更严重。

## 复现方式

```powershell
cd C:\Users\35436\Desktop\代码\SEE\public
python -m http.server 8124
# http://127.0.0.1:8124/index.html
```

对照：选 NO.00 + NO.01 → 观察 6 行字段；车票：滚动到 `#ticket` → 观察是否镜像；测试：`npm test` → 观察 flag 报错。

---

## 修复记录（验收之后立即执行，2026-12-24 01:0x）

上文 61 分是对 `B89483F8C9AA / B4187553EF73 / E495EF48F709` 那一版的判定。随后按用户口径“不知道的就删掉，别留占位”做了修复，改动只在 `public/` 与 `index.html`，未动数据。

**已修**

| 项 | 改法 | 验证 |
|---|---|---|
| P0-1 对照“未说明”墙 | `compareValue()` 缺值返回空串；`renderCompareResult()` 只保留每张票都有值的行，整行缺失即不渲染；删掉“差异点/未说明”兜底与底部“未说明”列；档案背面用 `setField()` 逐行隐藏空字段 | 页面全文 `未说明` 出现 **0 次**；NO.00+NO.01 只剩 4 行真实字段 |
| P0-3 车票镜像 | 放弃 `backface-visibility` 3D 翻面，改 grid 叠放 + 显式 `display` 切换；`overflow` 不再截断背面 | 1280/510 均正读；点击可正反切换，背面 1070px 自然增高、无内部滚动 |
| P0-2 59/59 假数 | `loadProfile()` 只在 fetch 成功时置 `profileLoaded`，失败记 `profileMissing` 且不再重试；文案改为“档案 N/59 站已整理，其余只展示标题与原帖链接” | 现显示“档案 1/59 站已整理”，与磁盘上 10 个 JSON、可解析 1 个的实际情况一致 |
| P1-1 首屏排版 | h1 由 82px 降到 clamp(32,3.6vw,48)，字距 -.09em → -.01em；统计三格 `nowrap`，`59 / 59` 不再断行；ⓘ 跟标同行；护照条改 grid 单行；删掉与 h1 重复的口号句 | 1280 下 stats 378px 与文案并排、无换行；320/375/768 无横向溢出（scrollW ≤ vw） |
| P1-2 工程黑话 | 快照说明改成“这是 59 站的公开快照……”；删除“原子发布 / 临时预览站”句式 | 首屏已无该文案 |
| P1-2 赛道口径 | `titlePrefixBucket()` 无匹配返回空串，不再产生“未标注”；健康面板不再画假的官方赛道分布，改为一句事实说明 | 页面 `未标注` 0 次；分布只剩 4 个真实标题桶 |
| P1-4 对照横滑 | 首列 `position:sticky`，窄屏追加“← 左右滑动查看全部对照 →”提示 | 510 宽下首列冻结、提示可见 |

**未修（仍在待办）**

- P0-4：`package.json` 的 `--test-isolation=none` 未改；实测仍是 **65 pass / 1 fail**（`collect.test.mjs` 的 runner 级 `Unable to deserialize cloned data`，非断言失败）。
- P1-3：字号与触控目标仍偏小（地图节点 22×22、ⓘ 15×15）。
- P1-6：`siteUrl` 为空、“定期快照”仍无 GitHub Actions 支撑。
- 移动端总高仍 9000px 量级，页头未 sticky。

**并行改动说明**：`styles.css` 里 `MAP V3 / V3.1 / V3.2` 三个分节是另一路并行进行的星图重做，不属于本次修复；本次改动集中在文件末尾的 `v4 · 视觉定稿层`（约 656–900 行）。两路规则互不覆盖，控制台 0 error。

---

# 复验（2026-12-24 10:1x · 发布前收口）

复验对象：`public/app.js` 88,063B `FD68A8C05E31`、`public/styles.css` 85,774B `7A756DF8700E`、`public/index.html` 15,139B `04FE14331F9E`；Node v22.23.2 / npm 10.9.8；HEAD `ef9e373`。

复验过程中 `index.html` 被并行改动过一次（只改了两处缓存版本号 `styles.css?v=` / `app.js?v=`，15,135B → 15,139B，`6B7620DD3079` → `04FE14331F9E`）。这两个版本号所在的标签在打包时会被整体替换成内联 `<style>` 与内联 module，因此改动前后打出来的 `dist` 字节完全一致（`1,391,037B` / `B6695C0A858A`），不存在离线包落后于线上页面的问题。

## 一、离线单文件 `dist/see-standalone.html`

`npm run standalone` 原始输出：

```json
{
  "output": "C:\\Users\\35436\\Desktop\\代码\\SEE\\dist\\see-standalone.html",
  "bytes": 1391037,
  "kb": 1358,
  "stationCount": 59,
  "linkOk": 59,
  "connected": 0,
  "candidateEdges": 147,
  "inlineRelations": true,
  "inlineProfiles": 59,
  "inlineFiles": 62,
  "selfCheck": { "ok": true, "maxBytes": 1500000, "externalResources": [] }
}
```

产物 `1,391,037B`（`B6695C0A858A`），距离 1.5MB 上限还剩 108,963B；自检项全部通过：59 站 / 59 可达 / connected 0 / 147 候选边 / `离线快照` 标记齐、零外链、体积未越线。

**复验中发现并已修掉的真问题：离线包原本不带档案。** 旧版 `build-standalone.mjs` 只内联了 `stations-inline.js` / `stations-bootstrap.js` / `diff-inline.js` / `relations`，`public/data/profiles/*.json` 一个都没进去。因为 `stations.json` 里没有任何内联 profile 对象，而 `app.js:214 loadProfile()` 只走 `fetch()`，所以用 `file://` 打开离线包时 59 次 fetch 全失败 → 车票背面六个字段整行隐藏、只留收录状态与标签，文案也会显示「档案 0/59 站已整理」。也就是说：**投出去的那个单文件，恰恰是档案最空的那个形态。**

改法（只动 `scripts/build-standalone.mjs`，未碰 `public/` 三个文件）：

- 新增 `collectInlineFiles()`：把 `data/profiles/*.json` 裁成页面真正读到的字段后内联（`PROFILE_FIELDS` 六项 + `content.excerpt/title/postUrl` + `media.images/videos/experienceLinks`），丢掉 `content.text`（220KB）与 `extraction`（34KB）这类页面不读的原始大字段；顺带内联 `corrections.json` / `preview.json` / `patrol-history.json`。键统一成相对 `data/` 的路径（`profiles/topic-616505.json`），只存一份，避免体积翻倍。
- 新增离线 fetch 兜底：在 `app.js` 之前注入 `window.SEE_INLINE_FILES` 与一段 `window.fetch` 包装，命中内联表就返回 200 JSON，未命中交还原生 fetch（在线打开时行为不变）。
- 新增两条用例锁住它（`tests/standalone.test.mjs`）：档案必须内联且不得带 `content.text`；`data/profiles` 缺失时打包仍要成功，只是不内联档案。

验证（node 里把 dist 的内联脚本真跑起来，按 `loadProfile()` 的真实 URL 形式请求）：

```text
inlineKeys 62 / profileKeys 59 / corrections+preview+patrolAll=true / inlineRelations=true
./data/profiles/topic-616505.json  -> ok=true  命中（problem 字段可读）
./profiles/topic-616505.json       -> ok=true  命中
./data/corrections.json            -> ok=true
./data/patrol-history.json         -> ok=true
./data/stations.json               -> ok=false 回落到原生 fetch（原有 inline 快照兜底不受影响）
```

**局限**：本机没有可用的浏览器自动化，`file://` 下的真实渲染、点击翻面、控制台是否干净没有实测。上面证明的是"数据与取值链路打通"，不是"界面跑通"。

## 二、测试：P0-4 已解决

`package.json` 的 test 脚本已换成 `node --test --test-concurrency=1 "tests/*.test.mjs"`，`--test-isolation=none` 那句删掉了；JUDGE2 记录的那个 `collect.test.mjs` runner 级 `Unable to deserialize cloned data` 也不再出现。`npm test` 真实尾部输出（本次复验收尾时）：

```text
1..224
# tests 224
# suites 0
# pass 224
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 3559.8275
```

224 个用例全绿（复验开始时是 196，期间并行工序继续追加了用例；本次复验新增 2 条 standalone 用例）。`docs/tasks/ui-evidence.md` 里"65 passed / 0 failed"那句口径已经过时，已在该文件内替换。

## 三、数据契约与档案体检

```text
$ node scripts/validate.mjs
契约校验通过：59 站（indexed 59 / connected 0，降级 否）    # exit 0

$ npm run profiles:audit
体检：59 份档案，58 份有抽取字段，共 220 个字段
分布：problem=55 · audience=54 · interaction=57 · technology=54
全部档案通过校验。                                          # exit 0
```

档案从 JUDGE2 那次记录的 10 份涨到 59 份，P0-2 的「59/59 假数」现在有了真实底座。但要注意两件事：

1. **`barrier`（使用门槛）与 `boundary`（功能边界）全 59 份都没有**，`titlePrefixBucket` 之外也没有别的来源。按"只渲染双方都有值"的口径，对照表实际最多只能出 4 行（解决的问题 / 面向对象 / 交互形态 / 技术与部署）。所以 P0-1 的验收标准要从"'6 行都有值'"改成"页面不出现'未说明'"，否则这条永远过不了。
2. `stations.json` 仍是 59 站 `track` 全为"校园生活"、`officialTrack` 全空、`experienceUrl` 全空 —— P1-3 的赛道筛选项与 P1-6 的"有体验入口"筛选，数据侧没有变化。

## 四、仍未通过 / 需要人过一眼

逐条清单（含行号、根因、可粘贴改法、验收标准）见 `docs/UI_REVIEW.md`；下表只列结论。

| 项 | 现状 | 证据 |
|---|---|---|
| P0-1 残留占位 | `app.js:38` 仍定义 `NOT_STATED = "未说明"`；`index.html:83/84/91` 仍是 13 处静态"未说明"占位；dist 全文 `未说明` 出现 16 次。运行时靠 `setField()`（`app.js:334-343`）把空值行 `hidden` 掉才看不见 | 首屏 JS 执行前、或 JS 抛错时会露出占位墙，而这个页面恰好是靠"诚实"立身的 |
| P0-1 边界文案 | `app.js:303` `公开来源 ${station.source \|\| "未说明"}`、`app.js:310` `原帖地址未说明` 仍会渲染这三个字（当前 59 站都有 url/source，实测不触发，属潜在） | 同上 |
| P1-3 / P1-6 | 赛道筛选维度与数据不符（`track` 全为"校园生活"、`officialTrack` 全空，筛选却按标题关键词分桶）；`siteUrl` 仍空。**更正**：`.github/workflows/ci.yml` 与 `daily-snapshot.yml`（含 `cron: "17 19 * * *"`）其实已入库，原文"无 GitHub Actions 支撑"这句已过时 | `public/data/stations.json`、`config/site.json:4`、`.github/workflows/daily-snapshot.yml:8` |
| 移动端 | 总高与 sticky 页头未处理 | 需浏览器实测 |
| 打包耦合风险 | `build-standalone.mjs:164-166` 依赖 `app.js` 里 `let relations = [];` 这一行的**精确文本**做字符串替换，`app.js` 一旦重排这行，打包会直接抛错 | 抛错是好事（不会静默出错），但改 `app.js` 的人得知道有这层耦合 |

**打包时序提醒**：`dist/` 是 `public/` 的产物。上面这个 dist 对应 `FD68A8C05E31 / 7A756DF8700E / 04FE14331F9E` 三个哈希；`public/` 再被改动后必须重跑 `npm run standalone`，否则离线包会悄悄落后于线上页面。
---

# 第三轮收口（12:19–12:5x，只动 public/ 与 scripts/）

这一轮把上一节「仍未通过」里能自己拍板的部分全部做掉了，逐条留证据。

## 1. 占位词清零（P0-1 结案）

- `index.html` 里 13 处静态「—」（车票正面作者行 / `赛道：—` / 档案背面 7 个字段 / 标签 / 原帖详情占位句）全部清空，改为空元素；空值由 `setField()` 判定后**整行 `hidden`**，不再有占位兜底。
- `NOT_STATED` 现已改为 `"—"` 且只作为内部哨兵，下游一律转空串；`未说明` 三字在 `public/app.js`、`public/index.html`、`dist/see-standalone.html` 中出现次数均为 **0**。
- 校验方式：`dist` 用无头 Edge `--dump-dom` 渲染后剥掉 `<script>/<style>`，可见文本里 `未说明` = 0；`—` 仅出现在作品标题与摘要的自然语言里（如「云上观展 —— 一座能走进去的数字博物馆」），不是占位。

## 2. 「赛道」口径改为不撒谎（P1-3 结案）

- 对照筛选下拉的标签由 `赛道` 改为 **`标题关键词（非官方）`**，选项改为从 `TITLE_TRACK_KEYS` 动态生成，不再硬编码 5 个假赛道。
- 对照表里 `["赛道","track"]` 改为 `["赛道字段（原帖采集）","track"]`；对照口径说明由「同赛道不等于同类作品」改为「同标题关键词不等于同类作品」。
- `officialTrack` 全空的事实保持不变，页面照旧不画官方赛道分布、不替站点补分类。

## 3. 两个真实功能缺陷（本轮新发现并修掉）

**① 对照面板根本没预载档案 —— 选两站只剩 3 行**
`ensureCompareProfiles()` 原本只在「体验入口」筛选被改动时触发（`app.js` 旧 `:1509`），勾选站点时只渲染结构字段。实测离线包选 NO.00+NO.01 只出 `收录状态 / 可达性巡检 / 原始证据` 三行，`#compare-exp-note` 显示「档案 1/59 站已整理」。
修法：新增 `ensureSelectedProfiles()`，勾选后按需拉取所选站点档案，回来后重渲染结果与工具条。修后同样操作得到 **7 行**（解决的问题 / 面向对象 / 交互形态 / 技术与部署 / 收录状态 / 可达性巡检 / 原始证据），`档案 2/59 站已整理`，手机 390 宽同样 7 行且 `scrollWidth` = 390。

**② 11 个 ⓘ 气泡虽然 `hidden` 却一直在渲染**
主题层给 `.term-pop` 设了 `display: flex`，压过 `.term-pop[hidden] { display: none }`，于是每个 ⓘ 都拖着一块 280×38.8px 的残块挂在统计格底部（首屏三格各露一角）。
修法：`styles-legibility.css` 追加 `.term-wrap .term-pop[hidden], [hidden].term-pop, [hidden][role="tooltip"] { display: none !important }`。修后 11 个气泡 computed `display` 全部为 `none`，裁图确认鬼影消失。

## 4. 字号下限（P1-2 基本结案）

- `--fs-11: 11px → 12px`；把非地图区域的字面 `10/10.5/11/11.5px` 共 **35 行**统一抬到 12px（地图节点标签、印章 `.stamp`、打印样式保留原尺寸，因为它们是图形元素不是正文）。
- `.hero-stats span:not(.stamp-label)` 10px → 12px（首屏三格标签）。
- 12px 抬升带来的连带问题：对照候选卡原 `height: 84px; overflow: hidden` 会裁掉换成两行的元信息，已改为 `height: auto; min-height: 84px`，实测卡片高度统一 106.375px、无裁字。
- 复测（390 / 768 / 1440 三档）：小于 12px 的文本节点从 **78 个降到 4 个**，剩下的 3 个是印章数字（`span.stamp` 9px）、1 个是地图中心 `b`（10px），都属图形元素；三档 `scrollWidth` 等于视口宽，**零横向溢出**。

## 5. 门禁与产物

```
npm test                    # 255 pass / 0 fail (3.8s)
node scripts/validate.mjs   # 契约校验通过：59 站（indexed 59 / connected 0，降级 否）
npm run profiles:audit      # 59 份档案，58 份有抽取字段，共 220 字段，全部通过
node scripts/check-versions.mjs  # ?v= 与内容 SHA-1 前 8 位一致
npm run standalone          # 1,408,950B，59 站 / 147 候选边 / 内联档案 59 / 零外链 / 自检 ok
```

`dist/see-standalone.html` 现为 **1,408,950B / SHA-256 前 12 位 `212380484187`**，1.5MB 上限还剩 91KB。

## 6. 新增运维脚本 `scripts/visual-check.mjs`

Edge `--window-size=390,844` 并不可信：headless 会把布局视口钳到 504 宽再把图裁成 390，看上去像「移动端横向溢出」，其实是测量假象。新脚本走 CDP：

```
node scripts/visual-check.mjs <fileOrUrl> 390x844 --shot out.png [--full] [--js "<表达式>"]
```

输出视口宽 / `scrollWidth` / 横向溢出元素清单 / 占位词命中数 / 小于 12px 的文本节点分布，可选注入任意 JS 表达式（本轮靠它验了对照 7 行、气泡 `display:none`、卡片高度）。已在其内部把地图节点与抽屉这类"本来就该溢出"的元素排除。

## 7. 仍未解决（需要人拍板或需要外部条件）

1. `config/site.json` 的 `siteUrl` 仍空 —— 没有真实域名就不填，等推仓库后由 Pages 回填。
2. `barrier`（使用门槛）、`boundary`（功能边界）59 份全空，对照表因此最多 4 行档案字段；这是数据侧真实缺口，页面已按"缺就不显示"处理。
3. 桌面上其他 AI agent（千问办公 / Trae / CodeArts / DeepSeek Harness）**当前不可接管**：`listWindows` 对这些应用全部返回 0，`Get-Process` 里也没有它们的进程，属未启动或不在同一会话，不是权限被占。

---

## 第四轮：投稿直收 / 关系可见 / 动效 / 离线包真修（12-24 下午）

### 1. 投稿与批量导入：页面自己处理，不再等构建

- 新增 `public/lib/intake.js`：`validateEntry`（标题 2–120 字、链接必须 http(s)、简介 ≤400、标签 ≤8 个 × ≤16 字、体验入口校验）、`parseBatchText`（先 JSON 数组或 `{stations|entries}`，失败再按每行 `标题|链接|简介|标签`）、`toStation`（`origin:"self"`、`source:"self-submitted"`、`track:"自荐投稿"`、`check.state:"unverified"`）、`mergeIntake`（按 URL 去重、seq 接续、自荐 id 从 900001 起）、`commitSubmissions`、`buildExport`（`see-intake-1`）。
- 存储不写死在 lib 里：`loadSubmissions(storage)` / `saveSubmissions(storage, list)` 由 `app.js` 传 `window.localStorage`，这样 `lib` 保持纯净（契约测试禁止 lib 出现 DOM 全局）。存储键 `see.intake.v1`。
- `index.html` 新增 `#intake-panel`：单条表单（标题/链接/简介/标签/作者/体验入口）、批量粘贴、选择本地 JSON、预览（可导入/被拒原因）、本机列表、导出 JSON、全部清空；顶栏加「投稿 / 导入」跳转。
- `app.js` 启动时 `mergeIntake(snapshot.stations, state.intake)`，自荐站直接进群岛、进发现流，带「自荐」角标与「自荐收录 · 未经巡检」状态。

实测（CDP 真机，1440×900）：填表提交后 `localStorage` 1 条、`topicId=900001`、地图节点 59→60、角标 1 个、列表 1 条，状态行「已收录 1 条自荐作品；刷新页面依然在」。

### 2. 群岛图：让联系真的看得见

原来静止态 147 条 `.relation-link` 只有 `opacity:.12 / 1px`，等于看不见。改成按共有词强度分三档：

| 档位 | 判定 | 透明度 | 线宽 | 动效 |
| --- | --- | --- | --- | --- |
| 3 | norm > 0.76 | 0.70 | 2.6px | 金色虚线流动 |
| 2 | norm > 0.45 | 0.34 | 1.6px | 虚线流动 |
| 1 | 其余 | 0.22 | 0.9px | 静止 |

- 窄屏（画布 < 520px）只保留 2/3 档，手机端线条 147→110，避免糊成一团。
- 中心留白由固定 104px 改成 `layout.width * 0.12`，桌面/手机都不再出现节点压在 SEE 核心上。
- 视图切换按钮的 `active` 与 `state.mapView` 初值原本不一致（HTML 默认写「轨道视图」），启动时对齐一次。
- 观察舱新增「最强关联」：列出该站共用词最多的 3 站，点一条即把两站塞进对照并滚过去（实测点击后对照 2 站、出 4 行真字段）。

### 3. 星海与轨道动效加强

- 星点 `see-twinkle`（4n/4n+1/7n 分档、周期 4.4–12.4s，负延迟错峰，不再整齐同步闪）。
- 三条椭圆轨道虚线 `see-rail-flow`（26s / 34s 反向 / 20s）。
- 节点 `see-dot-breath` 透明度呼吸；关系边 `see-edge-flow` + `see-edge-breath`。
- 全部动效只用 `opacity` / `stroke-dashoffset`（不碰 `transform`，避免和 hover 位移打架），`prefers-reduced-motion` 下整体停用。

### 4. 去掉授权免责话术

用户口径：每个人都希望被展示，我们没有抄袭，不需要「作者同意」这套。`public/` 里 `≠`、`背书`、`授权` 命中数：**0**。

- 车票「收录 ≠ 作者授权 / 推荐 / 背书」整行删除；「收录依据与边界」改名「收录与核验的细节」，只说事实（公开赛区帖、巡检只验链接可达）。
- 地图说明改成正向表述：「线 = 两站原帖的共用词（算法观察，未人工核验）」。
- 对照导出 `disclaimer` 改为「结论只描述两边都有值的字段；字段留空的不参与比较」。

### 5. 离线单文件的两个真 bug（这轮才暴露）

1. **`stripModule` 只删单行 import**：这轮 `intake.js` 用了多行 `import { buildExport as buildIntakeExport, … }`，残留的中间行留在产物里 → `SyntaxError: Unexpected identifier 'as'`，整页白屏。已改成能识别跨行 import（`from "…";` 收尾才结束）。
2. **lib 模块只内联了 3 个**（gate/route/map-layout），`compare.js`、`highlight.js`、`intake.js` 没进产物 → 独立版里 `buildComparison` / `highlightNeighborhood` / `loadSubmissions` 全是未定义。已改为**从 app.js 的 import 自动反推** lib 清单，缺的模块自动跳过（顺带修好两个 fixture 打包用例）。

另：`public/{index.html,app.js,styles.css}` 这轮被工具写回过 CRLF，导致打包锚点 `let relations = [];\n  let relationsMeta` 匹配失败。三份文件已统一为 LF，打包脚本也加了换行归一，以后 CRLF 不会再打断打包。

### 6. 门禁与实测（真实输出）

| 项目 | 结果 |
| --- | --- |
| `npm test` | 258 pass / 0 fail（3.6s） |
| `node scripts/validate.mjs` | 契约校验通过：59 站（indexed 59 / connected 0，降级 否） |
| `npm run profiles:audit` | 59 份，58 份有抽取字段，**296 个字段**（problem 55 / audience 54 / interaction 57 / technology 54 / barrier 44 / boundary 32），全部通过 |
| `npm run gaps` | 写入 296/354 格，留空 58 格 |
| `check-versions` | styles.css / app.js 的 `?v=` 与内容哈希一致 |
| `npm run standalone` | `dist/see-standalone.html` **1,457,559B**，SHA-256 前 12 位 `1A8AE015DA09` |
| `file://` 实测 | 59 站 / 147 条关系边 / 观察舱关联 3 条 / 占位词 0 / 横向溢出 0 |
| 390×844 | scrollWidth 390，无横向溢出；投稿表单单列 |

档案字段从 220 涨到 296（CodeArts 把 `barrier` / `boundary` 抽出来了），所以两个数据用例的口径同步更新：`220 → 296`，`barrier` 校验用例改为「未知字段名」与「编造 evidence」两条。

### 7. 仍然没解决的

- `barrier`（44/59）与 `boundary`（32/59）没铺满，对照最多出 6 行中的 5–6 行，取决于选哪两站。
- `config/site.json` 的 `siteUrl` 仍空，canonical/og:url 不输出，等真实域名。
- CodeArts 侧两条长任务队列（a11y 两条红用例、`compare.js`/`highlight.js` 接线、head og、车票焦点陷阱）因华为云登录会话过期未执行；这轮接线与 og 由我手工补掉，a11y 与焦点陷阱仍欠。

---

## 第五轮：从「拾光秘境」学到的三件事，落成沉浸层（12-24 下午）

看了同赛区 https://forum.trae.cn/t/topic/617140（拾光秘境）。它能打的地方不是某个动效，而是三件结构性的事：**加载被做成叙事**（自研加载算法、粒子旋起）、**页面收拢成一条镜头线**（几十页收成几个层级 + 胶囊导航）、**每个细节单独打磨**（一个图标七个版本、点击轮换）。它的 3D 体量学不来，但前两件是纯前端可做的，于是给 SEE 加了一层独立动效层。

| 新文件 | 作用 |
| --- | --- |
| `public/motion.js`（约 210 行） | 观察者式动效：胶囊导航 + 滚动侦察、数字滚动、视角切换镜头感、星轨、车票翻面 |
| `public/styles-immersive.css`（约 200 行） | 上述动效的样式；全部 gate 在 `html[data-motion="on"]` 上，JS 挂了不隐藏任何内容 |

要点：
- **胶囊导航**：底部四段「群岛 / 发现 / 对照 / 投稿」，IntersectionObserver 做 scroll spy；<720px 自动收起。
- **数字滚动**：`59 / 59` 这类混排也支持，缓动 720ms；用 MutationObserver 跟随 app.js 的重渲染，不抢状态。
- **镜头切换**：轨道 ↔ 关系视图切换时给面板一次 `blur→clear + scale 1.022→1`，620ms。
- **星轨**：`#line-map` 内随机划一颗，2.2s 消失，`aria-hidden`，不影响点击。
- **车票翻面**：抽屉打开时 `perspective(1400px) rotateY(-7deg)` 收拢，520ms。
- **降级**：`prefers-reduced-motion` 下全部静止；动效任何一步抛错就 `html.removeAttribute('data-motion')`，页面回到纯静态可读。

顺带修的两处：
1. 窄屏（<520px）不再画 59 个节点标签——原来会飘出地图被裁成半个词；节点本身有 `aria-label` 与 `title`，信息不丢。
2. 核心「SEE · 59 站」提到 `z-index:3`，不被节点压住。

打包容错：`motion.js` 不是 app.js 的 import，独立版里用 **IIFE 包裹后并入同一个 module script**，否则 `boot()` 会与 app.js 顶层重名，触发 `SyntaxError: Identifier 'boot' has already been declared`（这条已实测撞到并修掉）。

门禁：`npm test` 276 pass / 0 fail（新增 1 条来自 CodeArts）；`check-versions` 一致；`standalone` 1,478,033B、`externalResources: []`；`file://` 实测 59 站 / 147 边 / motion=on / 导航可见。

## 第七轮：100 站之后的观感收口（本轮）

外部 agent 把收录从 59 站扩到 100 站（同赛区前 4 页，新增 41 站，246 条候选边，100 份档案），本轮只做「数量上去之后暴露出来的观感问题」，不改数据口径。

- **顶部吸顶胶囊坞回到底部**：吸顶时它会压住面板小标题，改回 `bottom` 停靠，并加「下滑收起 / 上滑回来 / 焦点进入立即显示」，正文不再被常驻 44px 遮挡。
- **跨段跳转不再「打开就是灰的」**：滚动揭示的观察器原来 `threshold .08 + rootMargin -10%`，锚点跳转时目标块停留在半透明态；改为提前 320px 预点亮，并在滚动位移超过 0.9 屏时一次性点亮全部段落。
- **92 个标签全隐形 → 4–9 个代表标签真的看得见**：原来只取度数前 6 个候选，密集星点一挡就一个不剩；改为先按 8 个方位各取 1 个保证铺开，再按度数补齐，密度过高时退化为只避开大星点。1440 实测 4 个可读标签。
- **中心核从「SEE 被压成一条线」修好**：`styles-legibility.css` 的 `max(12px, 1em) !important` 会把核内小字顶到 15px，54px 圆装不下；核放大到 84px（窄屏 64px），SEE 16px + 站点数 15px 两行稳定。
- **快照日期不再硬编码**：eyebrow 的 `2026.12.23` 改为由 `stations.generatedAt` 渲染（`#snapshot-day`），现在与页脚「已发布快照」一致。
- **分享卡重做**：旧卡右下角有 `站点：____` 空占位；新卡 1200×630 / 273KB，只写事实（100 个公开作品 · 100 站巡检可达 · 0 双向航线 · 快照 2026-12-24），无免责话术。

门禁：`node scripts/check-versions.mjs` 通过、`npm test` 276/276、`validate` 100 站、`profiles:audit` 100 份 296 字段、`standalone` 1,422,374B（SHA-256 前 12 位 `6D91A0F3FA6D`）且 `externalResources: []`；`file://` 实测 100 节点 / 4 代表标签 / motion=on / 日期 2026.12.24。

### 补充：把「群岛看不出联系」当 bug 修

- **证据词换成正文抽取**：原来 `sharedTerms` 是标题+摘要的汉字二元切片，出来的词是「1.」「础信」「个人介绍」——那是论坛模板，不是作品信息。改为读 `profiles/*.json` 的 `content.text`，只留 3–5 字、本篇出现 ≥3 次、全库只在 ≤10% 文档里出现的词（`buildEvidenceVocabulary`）。现在能说出的词是「图书馆」「背单词」「实验台」「服务端」这类。
- **线的粗细改成「能解释才加粗」**：`tier` 不再只看 score，而是要求两端真有共同实词；246 条里当前只有 8 条满足，其余 238 条一律细线。宁可承认是弱候选，也不把噪声画成金线。
- **节点颜色改成「标题自报赛道」**：`学习科研 31 / 校园生活 21 / 社会公益 7 / AI硬件 5 / 健康同行 1 / 标题未标赛道 35`，只读标题前缀，不替作者归类；圆点大小仍表示候选边数。图例如实标出「标题未标赛道」。
- **证据可回溯**：有共同词的边会从正文截一句含该词的原文当 `evidence`（`field: content`），点开观察舱能看到出处；`stats.evidenceEdges` 与「真有共同词的边数」严格对齐，口径锁测试同步改成按数据计算，不再写死 246。
- **强度滑块默认 0**：另一个 agent 加的滑块原本默认 58，一进页面 242 条线被藏起来；默认改为显示全部，往右拖只留强线。
- 新增 `scripts/rebuild-relations.mjs`（离线重建，不抓网络）、`scripts/build-docs.mjs`（生成 `docs/RELATIONS.md`、`docs/PROFILE_COVERAGE.md`）。

### 第八轮：五处收尾文案落地 + 观察舱「根本打不开」的真 bug

用户给了四拍情绪（孤独 → 有人在 → 平凡也能很酷 → 你在我眼里特别），要求落成页面文字而不是方案。原句是别人抖音的口播，全部重写，不用原句。

- **首屏副标题**：`你可能觉得自己的东西没人看。这里已经有 <span id="lede-count">100</span> 个和你一样的人，把作品放在了岛上。每条记录都能回到原帖复核：不是排行榜，是一张可以自己加人的地图。` 数字由 `snapshot.stats.total` 驱动，实测 100。
- **加载第三幕**：`平凡的作品，也值得摆出来看看 · N 座岛各归其位`。
- **空状态合并为一处**：只在 EMPTY.relation 里写一次「还没有一条线能说清这里和别处的关系——这不代表没人懂你；也可以切到「轨道视图」逐个看。」，全图空状态和站点关系区都引用这个常量；实测 100 站每站至少一条候选边，站点侧当前不会触发。
- **观察舱收尾语**：`.ticket-keep`「它会一直在这儿，你随时可以回来。」放在按钮之前。
- **分享卡副标题**：`og-cover.png` 重渲，加一句「没有一个是被排名选出来的。」

**顺手挖出的真 bug（不是文案问题）**：观察舱在桌面端根本画不出来。`#ticket-drawer` 原本塞在 `.ride-grid` 里，而 `.ride-grid` 是 `section.reveal`，入场动画给它挂了 `transform` / `will-change`，直接把它变成 `position: fixed` 的包含块——抽屉的矩形算出来是 `top: 20`，实际却渲染在文档流 y≈2431 处（视口外），DOM 在、命中测试在、截图里没有。
修法三步：① `.reveal.is-in` 结束后 `will-change: auto`；② `.ride-grid` 这一节不再带 `transform`，只保留透明度淡入；③ 把抽屉搬出 section，最后落到 `body` 直下（`main.shell` 自带层叠上下文，会被底部胶囊坞盖住最后一行按钮）。
同时补了两个跟着暴露的问题：抽屉原本 `top: 20` 被顶栏压住 → 改 `top: 96`；`.ticket-wrap` 是 flex 列 + `max-height`，默认 `flex-shrink` 把票根压扁、正面内容溢出后压住收尾语和按钮 → 子项 `flex: 0 0 auto`，超出由抽屉自己滚；关闭按钮改成贴顶吸住，滚到底也关得掉。

门禁：`npm test` 276/276、`validate` 100 站（indexed 100 / connected 0）、`profiles:audit` 100 份 296 字段、`standalone` 自检 ok 且 `externalResources: []`。

### 第九轮：把「开盲盒」从跳外链改成页内抽签

原来的盲盒只是 `window.open` 一件随机原帖 + 一条 toast，用户点完就离开页面，抽到了什么、抽过几件全都没有痕迹。改成页内抽签：

- **结果落在面板里**：`#blindbox-panel` 里出结果卡（NO. / 标题关键词赛道 / 标题 / 摘要 / 巡检状态 / 原帖可直达），`aria-live="polite"`，抽到即播报。
- **本轮不重复**：`localStorage` 记 `see-blindbox-drawn`，100 件抽完自动重洗并提示；面板右上角常驻「本轮 n / 100」。
- **不抢观察舱**：抽签只把地图焦点、车票切到这一件（`suppressDrawerOnce` 一次性开关），要看详情按「在观察舱里看」再开抽屉，不再点一下弹一屏。
- **三个入口一套逻辑**：顶栏「开盲盒」、侧栏「随机抽一件作品」、面板「开一盒」都用 `[data-blindbox]` 委托，行为一致。
- **纯逻辑抽出单测**：`public/lib/blindbox.js`（`blindboxPool` / `pickNextBlindbox` / `blindboxSummary` / `blindboxProgress`），`tests/blindbox.test.mjs` 8 条；顺手修掉 `Number(null) === 0` 会被当成合法站点的坑。
- **顺带修**：侧栏「打开当前原帖」与抽屉按钮 id 撞车（两个 `source-button`）→ 侧栏改 `source-button-side`；赛道徽章改用 `titlePrefixBucket`，与群岛配色同口径，不再出现「标题写学习科研、徽章写校园生活」的错位。

门禁：`npm test` 292/292、`validate` 100 站、`profiles:audit` 全通过、`standalone` 945,209B（`96D96A3E4FE4`，无外部资源），`file://` 实测抽签可用。
