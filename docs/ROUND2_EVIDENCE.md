# SEE Round 2 · A 线证据

## 执行范围

依据 [docs/tasks/round2.md](file:///c:/Users/35436/Desktop/代码/SEE/docs/tasks/round2.md)，本轮只执行 A 线：

- 修改 [public/index.html](file:///c:/Users/35436/Desktop/代码/SEE/public/index.html)
- 修改 [public/styles.css](file:///c:/Users/35436/Desktop/代码/SEE/public/styles.css)
- 不修改 `public/app.js`、数据文件、构建脚本或测试文件

## P0-2 · 关系视图节点逃逸

处理：

- `#line-map.relation-islands` 增加 `overflow: hidden`；
- 保留父级定位和地图内部节点层级；
- 对 SVG 关系图保持地图容器内渲染。

浏览器实测：

- 关系地图边界：`x=351..1489`
- 地图父面板边界：`x=324..1516`
- 页面总宽度：`1841px`
- 视口宽度：`1854px`
- 关系地图处于父面板内部，页面无横向溢出。

## P0-4 · 静态兜底数字

处理：

- 快照生成时间静态值改为 `读取中…`；
- 最近巡检时间静态值改为 `读取中…`；
- diff 静态值改为 `读取中…` 和 `等待读取`；
- 健康看板静态关系值改为 `—` 和 `正在读取快照中的收录、航线和可达性统计……`；
- 保留真实且稳定的首页摘要：`59 indexed`、`59 / 59 linkOk`、`connected 0`。

这样初始 HTML 不再同时出现旧时间、首次 59 项新增和健康 0/0；动态数据仍由现有 `app.js` 在快照读取后更新。

## P1 · 对照表横向滚动

`compare-output` 增加：

- `max-width: 100%`
- `overflow-x: auto`
- `overflow-y: hidden`
- 移动端横向滚动支持
- 对照表保持可读最小宽度，不撑破外层页面

## P1 · Meta / OG / favicon

在 [public/index.html](file:///c:/Users/35436/Desktop/代码/SEE/public/index.html) 增加：

- `description`
- `og:title`
- `og:description`
- `og:type`
- `twitter:card`
- `data:,` favicon

浏览器实测：

- 元数据存在；
- favicon 使用内联 data URI；
- 没有 favicon 404；
- 控制台没有错误。

## 测试

执行：

```text
npm test
```

结果：

```text
65 passed
0 failed
```

执行：

```text
npm run validate
```

结果：

```text
契约校验通过：59 站（indexed 59 / connected 0，降级 否）
```

## 浏览器截图

- [Round2 P0-2/P0-4 桌面截图](computer:///c:/Users/35436/Desktop/代码/SEE/.screenshots/round2/see-p0-2-p0-4-desktop.jpg)

截图验证内容：

- Hero 显示 `59 indexed`；
- Hero 显示 `59 / 59 linkOk`；
- Hero 显示 `connected 0`；
- 关系视图正常显示；
- 页面无横向溢出；
- 元数据和 favicon 处理正常。

## 诚实口径

本轮没有把 `connected=0` 表达成生态健康度，也没有把文本相似候选表达成作者合作。`0` 仍表示当前快照尚未核验到双向航线证据。

---

# SEE Round 2 · B 线证据（public/app.js）

- 生成时间：2026-12-24 00:25（GMT+8）
- 执行范围：**仅 `public/app.js`**（B 线）。未修改 `public/styles.css`、`public/index.html`、`public/lib/*` 或任何数据文件；A 线对 index.html/styles.css 的并行改动见上节 A 线证据。
- 被测文件指纹：`public/app.js` SHA-256 前 16 位 `b89483f8c9aa2e38`，修改时间 2026-12-24 00:13（GMT+8）。
- 测试环境：Windows 11，Node v26.7.0，Microsoft Edge 159.0.4402.72（headless + CDP 控制），`python -m http.server 8123 --bind 127.0.0.1 --directory public`。
- 数据快照：`stations.json` generatedAt `2026-12-23T14:46:43.262Z`（59 站 / indexed 59 / connected 0 / linkOk 59 / linkBad 0）。

## 0. 结论先行

| 项目 | 实测结论 |
| --- | --- |
| P0-1 首屏渲染 | **通过**：控制台 0 个 pageerror、0 个 console error，无英文异常 toast；状态行「59 站公开快照 · connected 0（尚未核验）」；生成时间 2026/12/23 22:46:43；轨道节点 59 个；发现流 8 张卡；健康看板 59/59 可达、147 候选边 |
| P0-3 关系数据契约 | **通过**：`state.relations` 装载 147 条；关系视图 147 条连线 / 59 节点 / 1 个连通分量 / 0 站无候选边；说明栏含「相似边 ≠ 合作、≠ 互相引用」；连线 title 含 `evidenceA/evidenceB` 真实来源 URL |
| P0-5 纠错闭环 | **通过**：作品下拉 59 个选项并预选 NO.00；缺说明时中文提示；补全后真实下载 `see-correction-616505-update.json`（含 topicId / requestType / claim / submission.state） |
| 搜索/筛选/排序 | **通过**：搜索实时过滤；4 个 `select[data-compare-filter]` + `#compare-sort` 真实渲染；标题/发布时间排序与站序结果不同；体验入口筛选 7/59 且列表一致；空结果 0/59 空态；已选隐藏提示出现 |
| 变化报告 | **通过**：显示「新增 1 / 字段变化 0 / 移除 1 / 状态变化 0」+ 对比上一版 2026/12/23 22:26:18；58 条 changed 全部标注「内部字段·不计公开变化」；数据口径卡同口径 |

## 1. 改动清单（全部在 `public/app.js`）

| 需求 | 函数 / 位置（最终行号） | 改动 |
| --- | --- | --- |
| P0-1 渲染隔离 | `safeRender`（1228）、`renderAll`（1238）、`boot()`（1367）、`boot().catch`（1453） | 新增安全渲染包装与清单式编排；`boot()` 的 11 个渲染入口改为 `renderAll`，单视图异常仅该块降级；`boot().catch` 只显示中性中文，诊断走 `console.error`，不再 `showToast(error.message)` |
| P0-1 轨道地图 | `renderOrbitMap`（571）、`renderMap`（616） | 存量实现保留（59 节点、三轨道、选中/已访问态），本轮回归验证 |
| P0-3 关系契约 | `renderRelationMap`（478） | 新增 `evidenceByPair`（按两端 topicId 索引 `state.relations`）；连线 title 改用 `evidenceA/evidenceB` 的安全 URL；caption 补「相似边 ≠ 合作、≠ 互相引用」 |
| 变化口径 | `INTERNAL_DIFF_FIELDS`（39）、`computePublicDiff`（946）、`renderDiffEntries`（987）、`renderDiff`（1024）、`renderDataScreen`（702） | 新增内部字段集合与纯函数；`renderDiff` 显示公开口径并新增 `<details>` 明细（内部字段标注「内部字段·不计公开变化」）；`renderDataScreen` 复用同一口径 |
| 搜索/筛选/排序 | `buildFilterSelect`（1123）、`buildSortSelect`（1127）、`buildCompareToolbarHtml`（1131） | 新增控件构建函数，产出与既有 change 监听契约对齐的 4 个 `select[data-compare-filter]` 与 `#compare-sort` |
| P0-5 纠错 | `renderCorrectionForm`（827）、`exportCorrectionRequest`（854）、`requestCorrection`（844） | 存量 59 选项/本机下载保留；`requestCorrection` 增加 `.correction-panel` 兜底定位（index.html 的 section 无 `id="correction-panel"`） |

## 2. 自动化测试

```text
npm test
# node --test --test-isolation=none "tests/*.test.mjs"
tests 65 / pass 65 / fail 0
```

`computePublicDiff` 纯函数断言（临时脚本从 app.js 提取函数执行，断言后删除）：

- 58 条 `changed` 全部仅含 `profilePath` → `changedPublic=0`、`internalOnlyChanged=58`、`added=1`、`removed=1`、`statusChanged=0`、`entriesPublic.length=60`；
- changed 含公开字段 `title` → 计入 `changedPublic=1`；
- 2 条内部字段 + 1 条公开字段混合 → `changedPublic=1`、`internalOnlyChanged=2`；
- 空入参 → 全 0、`entriesPublic=[]`；
- 无 entries 时保留 `summary.changed` 作为兜底（5）。

结果：**全部通过**。

## 3. E2E 实测明细（Edge headless，730×553；移动端 375×812）

| 场景 | 实测值 |
| --- | --- |
| 首屏状态行 | `59 站公开快照 · connected 0（尚未核验）` |
| 首屏生成时间 | `2026/12/23 22:46:43`（与 `stations.json` generatedAt 一致） |
| 首屏大数字 | hero-total `59`、hero-pages `59 / 59`、hero-connected `0` |
| 轨道视图 | `.mini-station` 节点 = **59**；地图容器 653×480 |
| 发现流 | `.discovery-card` = 8 |
| 健康看板 | 已登图 59、候选边 147、人工核验 0、可达 59/59 |
| 首屏异常 | `pageerror` = 0、`console.error` = 0、toast 为空且未显示 |
| 关系视图 | 连线 `147`、节点 `59`、说明栏 `147 条边 · 1 个连通分量 · 0 站无候选边` |
| 关系文案 | `文本相似候选（算法观察，全部未人工核验）· 相似边 ≠ 合作、≠ 互相引用` |
| 关系连线来源 | `text-similarity · tfidf-text-v1 · score 0.1561 · 共同词：… · 相似边 ≠ 合作 · https://forum.trae.cn/t/topic/604812 ↔ https://forum.trae.cn/t/topic/616984` |
| 变化报告 chips | `1 新增 / 0 字段变化 / 1 移除 / 0 状态变化`；关系 `新增 10 · 变化 25 · 移除 11` |
| 变化报告时间 | `对比 2026/12/23 22:26:18`（`diff.previousGeneratedAt`） |
| 变化报告明细 | 新增 1 条、字段变化 0 条（另 58 条仅内部字段，不计公开变化）、移除 1 条；每条列出字段名，`profilePath` 标注「内部字段·不计公开变化」 |
| 数据口径卡 | `+1 · 0 · -1`，与变化报告区一致 |
| 筛选控件 | `select[data-compare-filter]` = 4、`#compare-sort` 存在、选择器共 59 项 |
| 搜索空态 | 输入不存在关键词 → `符合筛选 0 / 59 站`，显示空态 |
| 标题排序 | 首项 `《60!》游戏开发项目`（与站序首项不同，排序生效） |
| 发布时间排序 | 首项 `《60!》游戏开发项目`（与站序不同，排序生效） |
| 体验入口筛选 | `符合筛选 7 / 59 站`，列表可见 7 项，档案已加载 59/59 |
| 已选隐藏提示 | 已选 2 站后筛选至 0 结果 → `已选 2 站不在当前筛选，仍保留参与对照 移除这些已选` |
| 纠错下拉 | option = 59，默认选中 `NO. 00 · 社会公益|安家…`（topicId 616505） |
| 纠错参数校验 | 缺说明 → `请确认作品、请求类型和请求说明；如填写证据链接，需为有效 HTTP(S) URL。` |
| 纠错下载 | 生成文件 `see-correction-616505-update.json`（真实落盘） |
| 移动端 375px | `scrollWidth=375`、`innerWidth=375`（无横向溢出）；地图高 430px、59 节点、节点在容器内 |

## 4. 截图与证据文件（`.screenshots/round2/`）

- `01-home.png`（730×553 首屏）
- `01b-home-map.png`（首屏轨道地图，59 节点）
- `02-relation.png`（关系视图切换后页面，视图入口）
- `02b-relation-map.png`（关系网络：147 条连线）
- `03-diff.png`（变化报告与明细）
- `04-compare.png`（搜索 + 四类筛选 + 排序控件）
- `05-correction.png`（纠错下载 toast）
- `05b-correction-panel.png`（纠错面板与 59 选项下拉）
- `06-mobile-home.png`（375×812 首屏）
- `06b-mobile-map.png`（375×812 轨道地图）
- `downloads/see-correction-616505-update.json`（纠错请求 JSON 实体）
- `e2e-extra-summary.json`（排序/体验筛选/已选隐藏/下载的补充实测值）

## 5. 未核验与边界（诚实标注）

1. **P0-2 关系节点逃逸、P0-4 静态兜底、P1 对照横向滚动与 meta/OG**：属 A 线 `styles.css`/`index.html`，B 线未改，见上方 A 线证据。
2. **P0-6 档案六字段**：属数据生产侧，10 份 profile 仍缺 `problem/audience/…` 六字段，B 线只按已加载数据展示「未说明」，未推断。
3. **候选边排序**：本快照 59 站 `similarity.relatedTopicIds` 均为 3 条，候选边多→少排序无区分度，结果与站序一致；排序功能已由标题/发布时间排序实测证明生效。
4. **移动端**：375×812 为 CDP 设备模拟，未在真实手机/iOS Safari 上测试。
5. **下载授权**：headless 下文件真实落盘；真实浏览器可能弹出 `multiple_downloads` 下载授权提示（浏览器行为，非代码缺陷）。
6. **并发提示**：测试期间 A 线仍在修改 `public/index.html`、`public/styles.css`（mtime 00:13/00:14），本报告结论对 `public/app.js` 指纹 `b89483f8c9aa2e38` 与当时页面快照负责。
