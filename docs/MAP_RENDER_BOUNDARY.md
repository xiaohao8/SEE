# SEE 地图渲染边界与渲染接口说明

- 任务目标：先确认现有地图与业务逻辑之间的边界，建立地图渲染接口；**不修改 `public/data/` 原有数据**。
- 落地时间：2026-12-24（当前工作区存在多个并行任务同时修改 `app.js` / `index.html` / `lib/`，本文行号以 17:08 前后快照为准，后续请以函数名为准检索）。
- 数据完整性：`public/data/` 全目录 **109 个文件 SHA-256 前后逐一比对，changed = 0、removed = 0、新增 = 0**。本次未改任何数据文件，未执行任何正式部署或提交。
- 离线包：已用 `node scripts/build-standalone.mjs` 重新内联生成 `dist/see-standalone.html`，自检通过（体积约 924 KB，低于 1.5 MB 上限，`map-scene.js` 随 `app.js` 静态导入自动内联）。

---

## 1. 一句话边界定义

> **业务层拥有数据、状态、口径文案与业务动作；地图接口层只把「只读输入快照」编译为「声明式场景描述（纯数据）」；宿主 DOM 适配层负责把场景转成 HTML、挂载节点，并把用户交互翻译回业务回调。**

禁止反向依赖：

1. 地图纯接口层（`public/lib/map-scene.js`）**不得**读取 `state`、修改 `state.currentIndex`、访问页面节点、读写 `localStorage`、发起网络请求。
2. 地图渲染器**不得**自行决定「收录/可达/互链」等业务口径规则——这类文案由业务层通过 `input.labels` 纯函数注入。
3. 业务动作（打开车票抽屉、按需加载 `profiles/*.json`、记浏览护照、刷新纠错表单）只发生在 `selectStation` 等宿主业务函数中，地图场景层对此完全无感知。

---

## 2. 改造前：地图与业务逻辑的 5 类强耦合（边界确认结论）

原 `renderRelationMap()` / `renderOrbitMap()` 同时扮演了「取数、算几何、拼文案、挂 DOM、改业务状态」五种角色：

| 耦合类别 | 原表现（`public/app.js`） | 改造后归属 |
| --- | --- | --- |
| 1. 输入状态耦合 | 直接读全局 `state.stations`、`state.relations`、`state.mapView`、`state.visited`、`state.route`、`currentStation()`；`relationDegreeMap()` 内部也直接读 `state.relations` | 宿主适配器 `buildMapRenderInput()`（`app.js` 约 775 行）统一提取为 `MapRenderInput`；纯层只读入参 |
| 2. 业务口径文案耦合 | 节点 aria/tooltip 内部直接调 `archiveStatus(station)`、`connectionStatus(station)`、`checkText(station)`；空态用 `EMPTY.relation`，说明里嵌 `infoMark("similar")` | 状态类文案由 `input.labels.{archiveStatus,connectionStatus,checkText}` 注入；`EMPTY.relation` 与 `infoMark("similar")` 留在宿主 HTML 模板 |
| 3. 选中与业务副作用反向耦合 | 地图内 `click` 硬编码调 `selectStation(id)`，而 `selectStation` 又反向 `querySelectorAll("#line-map .mini-station")` 改 `.current`/`aria-*`，并触发 `loadProfile`/`renderTicket`/`markVisited`/`openTicketDrawer` | 交互输出仍桥接到 `selectStation` / `onSelect`（见 §4 保留原因），`selectStation` 就地更新 `.current`/`aria-*` 不重绘整图的行为保持不变（满足 `a11y` 性能契约） |
| 4. 横切渲染副作用混入 | `applySearchHitHighlight()`（读搜索状态改 class）、`queueMapEntrance()`（入场动画定时器）、`mountMapBatches` + 全局 `relationRenderToken`（分批挂载与竞态令牌）、`renderTrackLegend` 额外写 `#map-track-legend` | 分批调度、入场动画、邻域 rAF 高亮属于**宿主挂载调度**，保留在 `renderRelationMap`/`renderOrbitMap` 适配壳内；图例改为纯数据 `scene.trackLegend` 由宿主 `mountMapTrackLegend()` 输出 |
| 5. 外部控制入口散落 | `[data-map-view]` click 改 `state.mapView` 后调 `renderMap()`；`.mode-button` click 改 `state.mode` 后调 `renderMap()`；`reset-passport` 调 `refreshVisitedMapMarks()` | 外部入口仍统一收口到宿主 `renderMap()`（`app.js` 约 958 行），由 `renderMap()` 调纯接口 `buildMapScene()` 分派场景 |

此外，页面上的并行交互模块 **`public/motion.js` 的「强度筛选」滑块** 属于地图的外部直接 DOM 消费者：它通过 `.relation-link` 的 `data-norm` 属性过滤 `display`（本次截图验证 `72/246` 正常生效）。因此 `.mini-station`、`data-topic-id`、`.relation-link`、`data-from`/`data-to`/`data-norm`/`data-score`、`.orbit-edge`、`.island-nodes`、`--node-x`/`--node-y` 等类名与自定义属性是**地图与样式/动效层共享的稳定 DOM 契约**，接口重构必须原样保留。

---

## 3. 地图渲染接口（`public/lib/map-scene.js`）

### 3.1 设计性质

- 纯 ES Module，唯一依赖为 `./map-layout.js` 的 `layoutIslands`（支持通过 `input.layout` 注入宿主缓存布局，避免重复力导向计算）。
- 确定性：相同输入多次调用输出 `deepEqual`；输入对象/数组**即使被 `Object.freeze` 深冻结也可正常运行**，不原地 `sort`/`splice`/`push` 入参数组，不修改任何 `station` 对象。
- 输出为**纯数据场景描述**（不含 DOM 节点、不含回调函数），HTML 转义与模板拼装由宿主层完成。

### 3.2 导出契约（共 6 个，已登记 `tests/lib-parity.test.mjs`）

| 导出 | 类型 | 输入 → 输出 | 说明 |
| --- | --- | --- | --- |
| `MAP_VIEWS` | 冻结常量 | `Object.freeze(["orbit", "relation"])` | 合法地图视图枚举 |
| `normalizeMapInput(raw)` | 纯函数 | 原始输入 → 归一化输入 | 视图非 `"relation"` 归为 `"orbit"`；`relations` 兼容数组或 `{ entries }`；过滤非正整数 `topicId` 站；视口最小 320×320；`compact = mapWidth < 700`；`usableHeight = max(240, mapHeight - (compact ? 96 : 46))`；`visitedTopicIds`/`routeTopicIds` 归一为 `Set`；默认 `demoTopicId = 616505` |
| `buildMapScene(raw)` | 纯函数 | `MapRenderInput` → `MapScene` | 主接口。内部先 `normalizeMapInput`，再按 `view` 生成轨道场景或关系场景 |
| `computeMapHighlight(topicId, edges, options)` | 纯函数 | 节点 id + 边列表 → `{ activeTopicId, nodeIds, edgeKeys }` | 一跳邻域计算（`options.active !== false` 且 id 合法时生效），供外部宿主或测试复用 |
| `computeSearchHitIds(stations, query, edges)` | 纯函数 | 站点 + 关键词 + 边列表 → 升序 topicId 数组 | `query` trim + 小写后匹配 `title`/`summary`，命中站自身及沿传入 `edges` 的一跳邻居；空 query 返回 `[]` |
| `resolveMapKeyAction(key, topicId)` | 纯函数 | 键名 + topicId → `{ type: "select", topicId }` / `{ type: "close-drawer" }` / `null` | 纯意图解析：Enter/Space/Spacebar/Space → `select`（topicId 须正整数），Escape → `close-drawer` |

`input.labels` 注入约定：`{ archiveStatus(station), connectionStatus(station), checkText(station) }` 均为同步纯函数，未传时默认返回空字符串（地图层自身不含任何赛道/巡检/互链判定规则；赛道色仅从标题前缀 `学习科研|校园生活|社会公益|AI硬件|健康同行` 机械提取，与改造前 `declaredTrack` 完全一致，不猜分类）。

### 3.3 `MapScene` 输出结构（两种视图字段同构）

- 视图与视口：`view`、`isEmpty`、`compact`、`mapWidth`、`mapHeight`、`usableHeight`、`svgHeightPx`、`viewBox: { width, height }`、`svgAriaLabel`。
- 节点 `nodes[]`：
  - 标识与数据：`topicId`、`station`（原只读站点对象引用，便于宿主复用 `nodeTip`/`nodeListCopy`）、`title`、`degree`、`orbitIndex`。
  - 几何与外观：`leftPct`/`topPct`（数值）与 `leftPctText`/`topPctText`（`.toFixed(3)`）、`dotPx`、`tone: { core, glow }`、`delayMs`、`tipPlace`。
  - 业务/交互状态布尔：`selected`、`visited`、`inRoute`、`isDemo`、`hub`。
  - 标签与无障碍文本：`label: { text, cls, style }`、`labelVisible`、`labelExtraClass`、`labelTitle`、`ariaLabel`、`tipMeta`、`titleAttr`。
- 边 `edges[]`：`fromTopicId`、`toTopicId`、`d`（SVG 二次贝塞尔路径）、`tier`（1/2/3）、`normAttr`、`scoreAttr`、`termsText`、`title`、`delayMs`、`color`、`styleText`（CSS 变量串）。
- 装饰骨架：`rings[]`、`gradients[]`、`ticks[]`、`reticles[]`、`stars[]`（固定种子星空，确定性）。
- 中心核与图例：`core: { topPctText, stationCount, label, title }`、`trackLegend[]`（`{ track, label, color, count, muted }`）。
- 统计 `stats`：`{ stationCount, nodeCount, edgeCount, relationTotal, componentCount, isolatedCount, orbitCount, mainEdgeCount }`。

---

## 4. 宿主适配层与保留的测试锚点（重要工程约束）

`app.js` 中的桥接结构：

- `mountMapTrackLegend(chips)`（约 764 行）：把 `scene.trackLegend` 写入 `#map-track-legend`。
- `buildMapRenderInput(container, overrides)`（约 775 行）：**唯一**从 `state` 提取地图输入的地方；关系视图额外调用宿主缓存 `getCachedIslandLayout` 作为 `layout` 注入纯接口。
- `renderRelationMap()`（约 811 行）/ `renderOrbitMap(container, stations, options)`（约 905 行）：调 `buildMapScene` 拿场景 → 用宿主 `escapeHtml`/`labelHtml`/`nodeTip`/`nodeListCopy` 拼 HTML → 分批挂载与事件桥接。
- `renderMap()`（约 958 行）：保留原有视图切换分派与容器 class（`relation-islands`/`orbit-islands`/`data-entrance-view`）管理。
- `applySearchHitHighlight()`（约 1753 行）：宿主从 DOM 收集已挂载 `.relation-link` 端点，交 `computeSearchHitIds` 计算后统一 `classList.toggle("search-hit", ...)`。

**为什么没有把 DOM 模板和事件监听也完全搬出 `app.js`？** 因为仓库现有测试与离线打包器对 `app.js` 有硬性源码锚点，激进外移会直接破坏它们：

1. `tests/island-motion.test.mjs`：
   - 必须在 `function renderRelationMap(` 与 `function renderOrbitMap(` 的函数体内找到 `selected ? "current"`（或 `selected`/`is-active`）表达式与 `button.addEventListener("pointerenter"...`。
   - 必须在 `app.js` 源码中找到 `button.addEventListener("click", () => selectStation(id))`。
   - 必须存在 `const handleNodeKey = (event) => {` 且其内部含 `event.key === "Enter"`、`event.key === "Spacebar"/" "`、`event.key === "Escape"` 字面量判断与 `closest(".mini-station")`。
   - 因此键盘入口 `handleNodeKey` 保留在 `bindEvents()`（约 1975 行）内未改，纯函数 `resolveMapKeyAction` 作为对外纯接口提供，并由 `tests/map-scene.test.mjs` 锁定与上述规则语义一致。
2. `tests/a11y-ui.test.mjs`：`selectStation` 内必须保留 `renderTicket()`、`loadProfile(selectedStation)`，且**禁止出现 `renderMap()`**；`saveVisited()` 同样禁止调 `renderMap()`（点站秒响应契约）。本次未改 `selectStation`。
3. `tests/dom-contract.test.mjs`：`#line-map` 等关键 id 必须存在、`$()` 引用的 id 必须存在、禁止内联 `onclick=`。
4. `scripts/build-standalone.mjs`（离线独立包内联机制）：
   - 只扫描 `app.js` 里的静态导入 `from "./lib/xxx.js"`（不支持非 `lib/` 目录的兄弟文件，也不递归追 lib 之间的 import），把文件去掉 `import/export` 后拼进同一函数作用域。
   - 因此新接口放在 `public/lib/map-scene.js` 并由 `app.js` 直接静态导入（离线包自动内联，已实测通过）；模块内部**所有非导出顶层辅助标识符统一加 `ms` 前缀**（如 `msCompactTitle`、`msMakeLabelGeo`），避免与其他 lib 或 `app.js` 顶层符号重名冲突。
5. `tests/lib-parity.test.mjs`：
   - `public/lib/` 下文件清单必须等于 `EXPECTED_EXPORTS` 键清单；导出对象常量必须 `Object.isFrozen`；每个导出必须有紧邻 JSDoc（`api-contract.mjs` 检查参数具名与 JSDoc）。
   - **禁词扫描连注释也算**：`document`、`window`、`localStorage`、`fetch`、`location`、`history`、`navigator` 等整词在源码任意一行（包括注释）出现都会判失败。`map-scene.js` 全文已规避并有单测自证。

---

## 5. 已识别的历史口径差异与边界外溢（本次如实保留，未悄悄改行为）

1. **「度数」在两种视图下口径不同**：
   - 轨道图星体度数沿用原 `relationDegreeMap()` 口径：原始边列表计数，排除自环，但**不排除端点不在当前站点集合内的边**（如外部端点 `99999` 连向 `101` 也会给 `101` 贡献度数）。
   - 关系图节点度数来自 `layoutIslands()`：仅两端均为已知站点的边，去重为无向对后计算度数。
   - 页面轨道图 aria 文案已诚实标注「星体大小仅表示 N 条文本相似候选边，不是推荐评分」。若要统一口径，应在数据契约层明确后再改，本次不混在接口重构里改数字。
2. **轨道图只画「主线」而非全部候选边**：轨道视图为保证可读性，每站保底连向最强关联再按容量上限（桌面 `max(110, round(n*1.35))`、窄屏 `max(60, n)`）筛选，当前 100 站 / 246 候选边下画出 135 条主线。因此轨道视图的悬停连线高亮（`focusEdges`）只在这 135 条主线范围内生效；完整邻域关系请看关系视图。
3. **搜索邻居扩散依赖显式边集合**：原 `applySearchHitHighlight` 只从关系图 `.relation-link` 读边，因此轨道视图下只标直接命中站自身、不做邻居扩散；接口 `computeSearchHitIds` 本身按传入 `edges` 纯计算，宿主适配保持原传参行为。另：当前 `renderCompareTools` 按需渲染，首次加载未触发时 `#compare-search` 不在 DOM 中（属并行任务对对照面板的现状）。
4. **移动端关系图滚动容器**：≤700px 窄屏时 `#line-map.orbit-islands` / 关系容器自身通过 CSS `max-height: min(72vh, 620px); overflow-y: auto` 内部滚动，并非节点被裁切（本次实测 100 节点全部挂载、横向溢出 `overflowX = 0`）。

---

## 6. 使用示例与验证命令

### 纯 Node / 单测中使用接口（无需浏览器）

```js
import { buildMapScene, computeSearchHitIds } from "./public/lib/map-scene.js";

const scene = buildMapScene({
  view: "relation",
  stations,                        // 只读，不会被修改
  relations,                       // 数组或 { entries }
  selectedTopicId: 617496,
  visitedTopicIds: [617442],
  mapWidth: 1280,
  mapHeight: 640,
  labels: {
    archiveStatus: (s) => s.collectionStatus || "",
    connectionStatus: () => "未互链",
    checkText: (s) => (s.check?.state === "ok" ? "可达" : "未巡检")
  }
});
// scene.nodes 共 100 项；scene.edges 含完整 246 条候选边的路径与样式变量
```

### 本次执行过的验证

- 纯接口单测：`node --test tests/map-scene.test.mjs`（13 项断言全过：深冻结入参、确定性、结构/容量/注入文案、邻域高亮、搜索扩散、键盘意图、零 DOM 禁词）。
- 地图与动效回归：`map-layout` / `map-interact` / `island-motion` / `caliber-lock` / `standalone` 共 47 项全绿；`perf-assert` 在版本哈希对齐后通过。
- 离线独立包：`node scripts/build-standalone.mjs` 自检 `ok: true`（924 KB，内联 100 份档案与 `map-scene.js`），`externalResources: []`。
- 数据契约：`node scripts/validate.mjs`（通过：100 站 indexed 100 / connected 0）；`node scripts/api-contract.mjs` 的 `collectContract()` 对 `map-scene.js` 全部 6 个导出 `issues: []`（未重写 `docs/LIB_API.md`，避免混入其他并行模块既有的 JSDoc 缺口噪声）。
- Playwright 真实浏览器（1440×1000 桌面 + 390×844 移动）：
  - 轨道 100 节点 / 135 主线、关系 100 节点 / 246 边、`aria-label="作品节点，共 100 站"`；
  - 关系图悬停邻域高亮（`is-focusing` + `lit` 边 + `is-nbr` 邻岛）生效；
  - 点击节点正确切换唯一 `.current`、`aria-pressed="true"`、`aria-current="true"`、`data-focus-topic-id`，翻车票并打开抽屉，Escape 正常关闭；
  - 轨道↔关系快速来回切换后无竞态残留（节点与边数量精确）；
  - 移动端两种视图横向溢出均为 0，稳定态轨道标签重叠为 0；
  - `pageErrors` 为 0（console 仅出现论坛外部 `latest.json` 的既有 CORS 拦截报错，与地图无关）。
- 证据归档：`.screenshots/map-iface/`（`orbit-desktop.png`、`relation-desktop.png`、`orbit-mobile.png`、`relation-mobile.png`、`browser-report.json`）。
- 并行任务既有失败说明（与地图接口无关）：最终 10 个相关测试文件共 66 项，64 项通过；剩余 2 项失败为并行盲盒/观察舱任务的改动——`a11y-ui` 中 `selectStation` 新增 `{ openDrawer }` 参数后测试定位串 `function selectStation(topicId)` 未同步匹配，`blindbox.js` 第 2 行注释含 `lib-parity` 禁词 `localStorage`。两者均已反馈留由对应任务处理，本次未越权重写对方活跃文件。另：`index.html` 的 `app.js ?v=` 已用 `node scripts/check-versions.mjs --fix` 对齐到最新内容哈希。
