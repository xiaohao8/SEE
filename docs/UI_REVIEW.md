# SEE · 界面回归复核（发布前收口）

**复核方式**：只读静态核对（源码 + `public/data/*.json` + `config/site.json` + `.github/workflows` + `git log/status/diff`）+ 离线包实测。**未修改 `public/app.js`、`public/styles.css`、`public/index.html`**（另一路正在改这三份），未做 git commit。浏览器实测未做，见第五节逐条列明。

## 复核对象

| 文件 | 字节数 | SHA-256 前 12 位 |
|---|---|---|
| `public/app.js` | 88,063 | `FD68A8C05E31` |
| `public/styles.css` | 85,774 | `7A756DF8700E` |
| `public/index.html` | 15,139 | `04FE14331F9E` |

- Git HEAD `ef9e373`；复核时间 2026-12-24 10:2x（UTC+8）。
- 基线：`docs/JUDGE2.md` 的「修复记录」与「未修（仍在待办）」两节。
- 旁证文件：`public/styles-legibility.css`（4,561B，`5FC72F12E14E`）；`public/lib/compare.js`、`public/lib/highlight.js` 为并行落地但尚未接线的模块（见 P2-3）。

## 结论摘要

| 严重度 | 条数 | 一句话 |
|---|---|---|
| P0 | 1 | 「未说明」占位仍随源码下发，只是运行时被 `setField()` 藏起来；JS 没跑起来就露一墙 |
| P1 | 3 | 赛道筛选拿标题关键词桶冒充赛道字段；字号与触控仍有 7.5–11px 档；长区块未折叠 |
| P2 | 9 | 双层横滑嵌套、死 CSS、未接线模块、口号重复、装饰圆靠全局裁剪兜底等 |

上一轮 12 个修复项逐条回归：**18 项成立、11 项部分成立、2 项不成立**，另 3 项属「新批次是否引入硬回归」的扫描结论（未发现硬回归）。

**最关键的一条**：`dist/see-standalone.html`（真正投出去的那个单文件）此前根本没内联档案，离线打开时车票背面是空的、文案显示「档案 0/59」。本次已修并在离线包层面验证，见第三节。

---

## 一、上一轮修复项回归核对

| 编号 | 项 | 结论 | 证据（文件:行号） |
|---|---|---|---|
| 1a | `compareValue()` 缺值返回空串 | 成立 | `app.js:970-982`；档案字段分支 `raw && raw !== NOT_STATED ? raw : ""`（`app.js:981`） |
| 1b | `comparePayload()` 只留双方都有值的字段 | 成立 | `app.js:993-999` `if (!row.every((value) => typeof value === "string" && value.trim())) { omitted.push(label); continue; }` |
| 1c | 零共同字段出空态而非空表 | 成立 | `app.js:1275-1279` |
| 1d | 档案背面空字段逐行隐藏 | 部分成立 | `app.js:334-343` `setField()` 对 `archive-list` 行 `row.hidden = !text`；但静态占位仍在 HTML 里下发，见 P0-1 |
| 1e | `NOT_STATED` /「未说明」清除 | **不成立** | `app.js:38` 常量仍在；`app.js:164` `fieldValue()` 回哨兵；`app.js:303/310` 两条兜底文案会渲染「未说明」；`app.js:394-396` `formatDate()` 坏日期回哨兵；`index.html:83/84/91` 共 11 处静态占位 |
| 2a | `loadProfile()` 仅 fetch 成功才置 `profileLoaded` | 成立 | `app.js:226-234`，`loaded` 只在 `response.ok` 后为 `true` |
| 2b | 失败记 `profileMissing` 且不重试 | 成立 | `app.js:235`；补档队列 `app.js:1170` 排除已失败站 |
| 2c | 统计文案用真实计数 | 成立 | `app.js:1215-1221` `档案 ${loaded}/${total} 站已整理`；无硬编码 59 |
| 3a | 翻面改 grid 叠放 + display 切换 | 成立 | `styles.css:1267-1281` `.ticket{display:grid;grid-template-areas:"face"}`；`styles.css:1306-1308` 三条显隐规则 |
| 3b | 无 3D 残留 | 成立 | 全量检索无 `preserve-3d`/`matrix3d`/`rotateY`/`perspective`；仅 `styles.css:1292-1293` `transform:none!important` + `backface-visibility:visible` |
| 3c | `.ticket-back` 不再内部滚动 | 部分成立 | 卡体 `styles.css:1283` `overflow:visible`；残留 `styles.css:1370` `.profile-detail > p{max-height:132px;overflow:auto}`（摘要段滚动，非整卡） |
| 3d | 无断点把 `display:none` 覆盖回来 | 成立 | `.ticket-front`/`.ticket-back` 显隐只在这三行，无媒体查询覆盖 |
| 4a | `h1` 字号字距收敛 | 部分成立 | 基础 `styles.css:525` `clamp(32px,4.2vw,56px)`；被 `styles.css:1913-1919` 覆盖为 `clamp(30px,2.92vw,42px)!important` → 桌面上限 42px，非 48px |
| 4b | 统计三格 `nowrap` | 成立 | `styles.css:628/1955/2067`、`styles-legibility.css:130/138` |
| 4c | hero 右栏与护照条排布 | 部分成立（静态推断） | 栅格 `styles.css:1901-1906`；实际留白需实测 |
| 5a | 工程黑话清除 | 成立 | `public/` 四源文件检索 `原子发布`/`临时预览站`/`未标注` 命中 0 |
| 5b | 快照说明口径 | 部分成立 | 正常分支 `app.js:1511-1515` 已是读者口径；静态默认 `index.html:52` 仍写「定期快照」，离线/降级分支不重写，见 P2-6 |
| 6a | `titlePrefixBucket()` 无匹配返回空串 | 成立 | `app.js:84` `return "";`；下拉里已无「未标注」 |
| 6b | 筛选项与数据口径一致 | **不成立** | `app.js:1203` 赛道下拉保留四桶、标签写「赛道」，实际按 `titlePrefixBucket()` 过滤（`app.js:1135`）；数据侧 `track` 全为「校园生活」、`officialTrack` 全空，见 P1-1 |
| 6c | 「有体验入口」筛选 | 部分成立 | `experienceUrl` 全空，入口全靠 profile（`app.js:187-189`）；档案未加载前必空且只在切换筛选时才补档（`app.js:1411`），见 P2-9 |
| 7a | 对照表首列 sticky | 成立 | `styles.css:1524-1525` |
| 7b | 窄屏横滑提示 | 成立 | `styles.css:1534-1545` `::after`「← 左右滑动查看全部对照 →」 |
| 7c | sticky 背景不压穿 | 成立（静态） | 首列背景不透明 `--surface-well`/`#182130`，z-index 2/3 分层 |
| 8a | 正文 ≥14px / 辅助 ≥12px | 部分成立 | 共 51 条 `font-size<12px` 规则，最小 7.5px（`styles.css:1731`）；legibility 层只兜到 12px（`styles-legibility.css:9-11`），见 P1-2 |
| 8b | 可点目标 ≥40px | 部分成立 | 基础按钮 `min-height:36px`（`styles.css:237`）；legibility 把主按钮抬到 40px（`styles-legibility.css:45-52`）；车票操作钮桌面仍 36px（`styles.css:1382`） |
| 8c | 地图节点 / ⓘ 尺寸 | 部分成立 | 视觉点 5–19px、`--hit-size:32px`（`app.js:533/559/645/667`）；ⓘ 视觉 15×15px、热区经 `::after` 扩到 40px（`styles-legibility.css:35-43`） |
| 9a | 横向溢出来源 | 成立（静态） | 无 `100vw`；唯一负边距 `styles.css:2116` `-2px`；固定宽都在滚动容器内 |
| 9b | 页头 sticky | 成立 | `styles.css:179-182`、`styles-legibility.css:55-62` |
| 9c | 长区块默认折叠 | 部分成立 | 仅 `index.html:159`、`app.js:318`、`app.js:1061-1064` 三处 `<details>`；发现流 8 卡、健康条全展开，见 P1-3 |
| 10a | `siteUrl` 是否仍空 | 成立（仍为空） | `config/site.json:4` `"siteUrl": ""` |
| 10b | 是否有 workflow 支撑「定期快照」 | 部分成立 | `.github/workflows/ci.yml`、`daily-snapshot.yml` 都已入库且有 `cron: "17 19 * * *"`（`daily-snapshot.yml:8`）——**JUDGE2 里「仓库内无 GitHub Actions」这句已过时**；缺的是 `siteUrl` 与页面口径 |
| 11a | JS 引用 id 在 HTML 中存在 | 无悬空 | 见下方清单 |
| 11b | `data-*` 与事件绑定对得上 | 成立 | `mounted/termMount/topicId/from/to/discoveryId/seeMediaTarget/seeTopicId/seeTarget/mapView/mode/compareFilter/compareId/compareAction` 全部有对应 |
| 11c | CSS 选择器悬空 / 变量未定义 | 无硬回归（有死规则） | 未定义 `var(--…)` 均为 `app.js` 内联写入；死规则见 P2-2 |

### id 对照（`app.js` → `index.html`）

- **静态存在**：`ticket`、`ride-button`、`source-button`、`skip-button`、`copy-badge`、`export-ticket`、`request-correction`、`copy-route`、`export-route`、`export-compare`、`print-compare`、`reset-passport`、`share-page`、`export-correction`、`correction-topic/type/claim/evidence/note`、`snapshot-status`、`route-status`、`hero-total/pages/connected`、`visited-count`、`passport-stamps`、`snapshot-generated/scope/checked/note`、`diff-time/summary/note`、`line-map`、`discovery-count/feed`、`ticket-*` 全套档案字段、`profile-excerpt/media/links`、`action-hint`、`route-list`、`compare-panel/title/count/tools/picker/output/meta`、`data-screen`、`track-bars`、`check-bars`、`connection-donut/copy`、`correction-count/status`、`term-panel/list`、`toast`。
- **有兜底**：`correction-panel` 只有 class，`app.js:913` 用 `$("#correction-panel") || document.querySelector(".correction-panel")` 兜住（另见 P2-8）。
- **动态生成**：`diff-detail`（`app.js:1059-1064`）、`compare-filter-count/exp-note/selection-warn/search/sort`（`app.js:1197/1203` 注入 `#compare-tools`）。

### 09:50–10:01 这批改动有没有引入硬回归

提交链 `6a9d039 → … → 6067b9e → 65dd4ea → ef9e373`。`6067b9e` 相对上一版：`app.js` 只动了 5 处星图视觉（标签避让 `app.js:451`、关系边透明度 `app.js:521`、配色与刻度线 `app.js:615/642/671`），`styles.css` +383 行、新增 `styles-legibility.css`。**未发现**「规则互相覆盖导致失效、选择器指向已删 DOM、事件绑定对不上 id/data-*、CSS 变量未定义」中的任何一类硬回归。`ef9e373` 新增 `public/lib/compare.js` 但 `app.js:1-3` 没有 import 它（P2-3）。

---

## 二、新发现问题

### P0-1　「未说明」占位仍随源码下发，JS 一挂就露一墙

**现象**：上一轮修好的是运行时渲染路径（空字段整行隐藏），占位文案本身没从源码清掉。`index.html` 车票正面/背面默认值直接写着「未说明」，`app.js` 仍保留 `NOT_STATED` 常量与两条兜底文案。JS 未执行、模块加载失败或运行抛错时，首屏就是一面「未说明」；这与验收口径「页面文本中不出现『未说明』三个字」不一致，也与"缺就不写"的立身说法打架。

**证据**：

```html
index.html:83  <p id="ticket-author" class="ticket-author">创作者公开身份：未说明</p>
index.html:84  <span id="ticket-track">赛道未说明</span>
index.html:91  <strong id="ticket-track-official">未说明</strong> …共 8 个 <strong>未说明</strong>（problem/audience/interaction/barrier/technology/boundary/tags）
```

```js
app.js:38    const NOT_STATED = "未说明";
app.js:164   return NOT_STATED;                        // fieldValue() 缺值
app.js:303   return `公开来源 ${station.source || "未说明"}`;
app.js:310   : "原帖地址未说明";
app.js:394-396  return Number.isNaN(date.getTime()) ? NOT_STATED : …  // formatDate()
```

打包后的 `dist/see-standalone.html` 全文 `未说明` 出现 **16 次**。

**根因**：只在 `setField()` / `compareValue()` 出口做空值隐藏，静态默认值与兜底分支没一起清；哨兵值本身就是可见文案。

**改法**（`public/` 三份文件由另一路负责，这里是给那一线的具体指令）：

1. `index.html:83/84/91` 把所有占位清空成空节点（`<strong id="ticket-problem"></strong>`），空行交给 `setField()` 隐藏。
2. `app.js:38` 删 `NOT_STATED`；`app.js:164` 返回 `""`；`app.js:394-396` 坏日期返回 `""`。
3. `app.js:303` 改 `return \`公开来源 ${station.source || ""}\`;`；`app.js:310` 无 URL 时返回空串。
4. `app.js:977` 发布时间分支同样对 `""` 处理，避免坏日期把哨兵漏进对照表。

**验收**：禁用 JS 打开 `index.html`、以及 `app.js` 抛错两种状态下，可见文本不含「未说明」；源码检索命中 0 次（注释除外）。

### P1-1　赛道筛选拿标题关键词桶冒充赛道字段

**现象**：下拉标签写「赛道」，但 `stations.json` 59 站 `track` 全是「校园生活」、`officialTrack` 全空；筛选实际按 `titlePrefixBucket(station.title)` 分桶，下拉却保留 AI硬件 / 学习科研 / 社会公益 / 校园生活 四项。选「学习科研」会把 `track` 仍是「校园生活」的作品筛进来。健康面板已注明「按标题关键词观察，非官方赛道归类」，对照筛选没做同样标注。

**证据**：`app.js:1203`（下拉四项）、`app.js:1135`（按标题桶过滤）、`app.js:735-745`（健康面板带「非官方」备注）。实测数据：`track={"校园生活":59}`、`officialTrack={}`、`experienceUrl=0`；标题桶分布 AI硬件 4 / 学习科研 15 / 校园生活 14 / 社会公益 6 / 无匹配 20。

**改法**：二选一——① 删掉「赛道」下拉，只留 巡检 / 候选边 / 体验入口 / 搜索；② 保留下拉但标签改成「标题关键词」，并在下拉旁与候选列表小标（`app.js:1245`）同步注明「按标题前缀归类，非官方赛道，可能误判」。

**验收**：筛选标签与实际字段来源一致，不再用 `track` 语义解释标题桶结果。

### P1-2　字号与触控仍低于基线：51 条 <12px 规则，最小 7.5px

**现象**：`styles.css` + `styles-legibility.css` 共 51 条 `font-size < 12px` 规则（10px×14、11px×19、9px×7、8.5px×1、7.5px×1 等），最小 7.5px；legibility 层用 `max(12px,1em)` 只兜到 12px；票券正文 13px；ⓘ 视觉仅 15×15px。

**证据**：`styles.css:1731`（7.5px）、`styles.css:938`（8.5px）、`styles.css:1792/1870`（9px）、`styles.css:449-453`（ⓘ 15px / `font-size:9px`）、`styles.css:1331`（`--fs-13`）、`styles-legibility.css:9-11`（12px 下限）。

**改法**：正文选择器（`.ticket-front p`、`.hero-lede`、卡片正文）抬到 ≥14px；辅助/标签统一 ≥12px；删掉 7.5/8.5/9px 那几条；`.stamp` 下限 10.5px→12px；`.orbit-core b/small` 并入 12px 兜底；ⓘ 视觉尺寸提到 20px 以上（40px 热区保留）。

**验收**：除打印样式外源码无 `<12px` 的 `font-size`；375px 视口下地图节点与 ⓘ 可点中。

### P1-3　长区块未默认折叠，移动端总高未收口

**现象**：全站只有三处 `<details>`；发现流一次渲染 8 卡（`app.js:712`）、健康条全量（`app.js:741/749`）、对照候选列表靠 320px 内滚动（`styles.css:1450-1458`）。页头 sticky 已修，但总高 9000px 量级没有代码层收口。

**改法**：发现流默认 4 卡 +「查看更多」；≤640px 把健康条与对照候选折成摘要；对照列表 `max-height` 收到一屏内。

**验收**：375px 首屏不被长列表挤到两屏外；折叠可展开；总高经浏览器实测回落。

### P2 清单

| 编号 | 问题 | 证据 | 改法 |
|---|---|---|---|
| P2-1 | 对照区双层横滑容器嵌套（`.compare-output` 与 `.compare-table-wrap` 都 `overflow-x:auto`） | `styles.css:1517`、`styles.css:1528` | `.compare-output` 改 `overflow-x:visible`，只留内层 |
| P2-2 | 死 CSS（旧星图与不再发射的类名） | `styles.css:1527` `.not-stated`、`908-913` `.arm-*`、`952-954` `.mini-station.ring-*`、`1127` `.island-region`、`1235` `.tag-chip`、`1626` `.data-badge`、`386/1160` `.discovery-count`（HTML 用的是 id） | 删除；`#discovery-count` 需要样式就用 id 选择器 |
| P2-3 | `public/lib/compare.js`、`highlight.js` 已落地但未接线 | `app.js:1-3` 只 import 三个 lib；对照仍走 `app.js:984-1013` 内联版 | 要么接入替换内联实现，要么在模块头标注「待接线」 |
| P2-4 | 首屏口号与 h1 副句重复 | `index.html:32` `<em>每一个作品，都值得被看见。</em>` 与 `index.html:34` `.hero-principle` 同句 | 删或改写其中一句 |
| P2-5 | hero 装饰圆负偏移靠全局 `overflow-x:hidden` 兜底 | `styles.css:505-515`（560px、`right:-140px`） | 给 `.hero-archipelago` 加 `overflow:hidden` 或改 `inset` |
| P2-6 | 静态口径仍写「定期快照」，离线/降级分支不重写 | `index.html:52`；`app.js:1511-1515` | 静态默认改「本次公开快照」，两条降级分支同样补写 |
| P2-7 | `EMPTY.missing` 无引用；`formatDate` 坏日期漏哨兵进对照表 | `app.js:71`、`app.js:394-396`、`app.js:977` | 删死常量；坏日期返回 `""` |
| P2-8 | `aria-controls="correction-panel"` 指向不存在的 id | `index.html:101` vs `index.html:145`（只有 class） | 面板补 `id="correction-panel"` |
| P2-9 | 「有体验入口」筛选在档案未加载前必空 | `app.js:92-96/187-189/1411`；`experienceUrl=0`，59 份档案中 47 份带 `experienceLinks` | 进对照工具时静默预取档案，或空结果时提示「档案读取中」 |

---

## 三、离线单文件专项（本节为实测，含一处已修缺陷）

`npm run standalone` 构建产物 `dist/see-standalone.html` 当前 **1,391,037B**（`B6695C0A858A`），上限 1,500,000B，剩余 108,963B；自检全过：59 站 / 59 可达 / connected 0 / 147 候选边 / `离线快照` 标记齐 / 零外链。

**复验中发现并已修：离线包原本不带任何档案。** 旧 `scripts/build-standalone.mjs` 只内联 `stations-inline.js` / `stations-bootstrap.js` / `diff-inline.js` / `relations`，`public/data/profiles/*.json` 一份都没进去；而 `stations.json` 里没有内联 profile 对象，`app.js:214 loadProfile()` 只走 `fetch()`。后果是 `file://` 打开时 59 次 fetch 全失败 → 车票背面六个字段整行隐藏、只留收录状态与标签，文案显示「档案 0/59 站已整理」。也就是说：**投出去的单文件恰好是档案最空的形态。**

修法（只动 `scripts/build-standalone.mjs`，未碰 `public/` 三个文件，另加两条用例）：

- `collectInlineFiles()`：把 `data/profiles/*.json` 裁成页面真正读到的字段后内联（`PROFILE_FIELDS` 六项 + `content.excerpt/title/postUrl` + `media.images/videos/experienceLinks`），丢弃 `content.text`（220KB）与 `extraction`（34KB）这类页面不读的原始字段；顺带内联 `corrections.json` / `preview.json` / `patrol-history.json`。键统一成相对 `data/` 的路径，只存一份，避免体积翻倍。
- 离线 fetch 兜底：在 `app.js` 之前注入 `window.SEE_INLINE_FILES` 与一层 `window.fetch` 包装，命中内联表返回 200 JSON，未命中交还原生 fetch（在线打开行为不变）。
- 用例锁死：档案必须内联且不得带 `content.text`；`data/profiles` 缺失时打包仍成功、只是不内联。

实测（在 node 里把 dist 的内联脚本真跑起来，按 `loadProfile()` 的真实 URL 形式请求）：

```text
inlineKeys 62 / profileKeys 59 / corrections+preview+patrol=true / inlineRelations=true
./data/profiles/topic-616505.json -> ok=true  命中，problem 字段可读
./profiles/topic-616505.json      -> ok=true  命中
./data/corrections.json           -> ok=true
./data/patrol-history.json        -> ok=true
./data/stations.json              -> ok=false 回落原生 fetch（原有 inline 快照兜底不受影响）
```

**局限**：没有浏览器可用，`file://` 下的真实渲染、翻面点击、控制台是否干净仍未实测。上面证明的是"数据与取值链路打通"，不是"界面跑通"。

---

## 四、本次实际跑通的验证

```text
$ npm test
1..224 / # pass 224 / # fail 0 / # duration_ms 3559.8275

$ node scripts/validate.mjs
契约校验通过：59 站（indexed 59 / connected 0，降级 否）        # exit 0

$ npm run profiles:audit
体检：59 份档案，58 份有抽取字段，共 220 个字段
分布：problem=55 · audience=54 · interaction=57 · technology=54
全部档案通过校验。                                            # exit 0
```

`docs/tasks/ui-evidence.md` 里旧的「65 passed / 0 failed」出自一条跑不起来的命令，已在该文件内替换为上面这段真实输出。

---

## 五、必须浏览器实测才能定论的（本次没有冒充已验证）

1. 车票翻面在 320/375/510/768/1280 五档的真实渲染：是否正读、点击切换有无镜像、背面是否自然增高且无内部滚动条。
2. 桌面 hero 右栏留白、护照条对齐、统计三格并排与标签换行、ⓘ 是否与标签同行。
3. 四档视口 `docScroll ≤ innerWidth`、是否仍有越界元素；装饰圆与 sticky 接缝的视觉表现。
4. `border-collapse:collapse` 下对照表 sticky 首列的背景接缝、横滑时文字是否压穿。
5. 触摸设备上地图节点（视觉 5–19px）与 ⓘ（15px）的命中率，40px `::after` 热区是否被相邻节点盖住。
6. 375/320px 整页总高、长区块展开后的长度、页头吸顶在真实滚动下的表现。
7. JS 抛错/禁用脚本时首屏是否真的露出 P0-1 那面占位墙（代码路径已确定，未在浏览器复现）。
8. `dist/see-standalone.html` 在 `file://` 下的运行态（fetch 兜底链路已在 node 中打通，页面渲染未验）。
9. 触控/键盘在纠错表单、对照选择器上的完整可操作性。

第 8 项之外，`npm test` / `validate.mjs` / `profiles:audit` 已在第四节跑过，不属于未覆盖范围。

---

## 六、对 `docs/JUDGE2.md` 的两处事实更正

1. 「仓库内无 GitHub Actions / cron 配置」已不成立：`.github/workflows/ci.yml` 与 `daily-snapshot.yml` 都已入库，后者含 `cron: "17 19 * * *"`（`daily-snapshot.yml:8`）与 Pages 发布步骤。仍缺的是 `config/site.json.siteUrl` 为空、以及页面静态口径仍写「定期快照」。
2. 「`npm test` 按 package.json 跑不起来」已不成立：脚本改为 `node --test --test-concurrency=1 "tests/*.test.mjs"`，224 用例全绿。