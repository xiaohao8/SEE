# SEE public/lib API 契约

- 生成时间：2026-12-24T12:18:38.687Z
- 扫描范围：public/lib/*.js（10 个模块，43 个导出）
- 检查规则：每个导出必须有紧邻的 JSDoc；函数参数必须具名。缺少即判定不通过。

## 汇总

| 指标 | 数值 |
| --- | ---: |
| 模块数 | 10 |
| 导出总数 | 43 |
| 函数 | 38 |
| 常量 | 5 |
| JSDoc 缺失 | 15 |
| 参数无名 | 0 |
| 判定 | 不通过 |

## API 契约表

| 模块 | 导出名 | 参数 | 返回 | JSDoc 首行 |
| --- | --- | --- | --- | --- |
| blindbox.js | blindboxPool | stations | 未标注 | （缺失） |
| blindbox.js | pickNextBlindbox | stations, drawn, rand | {{ picked: object\|null, drawn: number[], restarted: boolean, total: number }} | （缺失） |
| blindbox.js | blindboxSummary | station, limit | 未标注 | 结果卡摘要：原帖没摘要时给一句实话，不拿标题硬凑成摘要。 |
| blindbox.js | blindboxProgress | drawnCount, total | 未标注 | 本轮进度文案，两侧一致（面板徽章与 aria 播报都用它）。 |
| gate.js | FALLBACK_URL | — | 常量（string） | （缺失） |
| gate.js | parseSafeHttpUrl | raw | 未标注 | （缺失） |
| gate.js | isSafeHttpUrl | raw | 未标注 | （缺失） |
| gate.js | decideJump | rawUrl, check, fallbackUrl | 未标注 | （缺失） |
| graph-stats.js | computeGraphStats | adjacency | {{ nodeCount: number, edgeCount: number, degrees: Map<number, number>, distribution: obje… | 计算邻接图统计。 |
| highlight.js | highlightNeighborhood | topicId, adjacency, option | {{highlighted: Set<number>, deemphasized: Set<number>}} 未知 id 返回两个空集，不抛异常。 | 计算关系图高亮结果。 |
| intake.js | loadSubmissions | storage | 未标注 | （缺失） |
| intake.js | saveSubmissions | storage, list | 未标注 | （缺失） |
| intake.js | safeHttpUrl | raw | 未标注 | （缺失） |
| intake.js | normalizeTags | raw | 未标注 | （缺失） |
| intake.js | validateEntry | raw, index | 未标注 | 校验单条投稿；返回 { ok, entry, problems } |
| intake.js | parseBatchText | text | 未标注 | 批量文本：先按 JSON 解析，失败再按「标题 \| 链接 \| 简介 \| 标签」逐行解析 |
| intake.js | toStation | entry, {topicId, seq} | 未标注 | 把自荐条目转成与快照站点同构的记录 |
| intake.js | mergeIntake | stations, submissions | 未标注 | 合并：不重复、seq 接着快照往后排、topicId 从 900001 起 |
| intake.js | commitSubmissions | existing, incoming | 未标注 | 提交/导入后写回：合并去重 + 补齐 topicId，供下次启动复用同一编号 |
| intake.js | buildExport | submissions, stations | 未标注 | （缺失） |
| map-interact.js | buildAdjacency | nodes, edges | 未标注 | 构建无向邻接表：对称写入、去重、过滤自环与非法边。 |
| map-interact.js | neighborsOf | topicId, nodes, edges | 未标注 | 返回某节点的直接邻居 topicId 数组（升序去重）；未知节点返回空数组。 |
| map-interact.js | tabTopicIds | nodes, edges | 未标注 | Tab 遍历顺序：degree 降序 → seq 升序 → topicId 升序。 |
| map-interact.js | handleKeyDown | event, context | 未标注 | 处理键盘语义事件： |
| map-interact.js | adjacentEdgeIds | topicId, edges | 未标注 | 返回与某节点相邻的边 id 列表（去重、按 edgeId 字典序稳定排序）。 |
| map-interact.js | clearHighlight | — | 未标注 | 点击空白时返回全新的空高亮状态（纯函数、幂等、不改入参）。 |
| map-layout.js | layoutIslands | stations, relations, {width, height, iterations, padding} | 未标注 | Deterministic force-directed placement from the supplied, real relation edges. |
| map-scene.js | MAP_VIEWS | — | 常量（object） | 支持的地图视图常量（冻结数组）：orbit 为轨道视图，relation 为关系图视图。 |
| map-scene.js | normalizeMapInput | raw | {object} 归一化后的只读输入结构 | 归一化地图渲染输入：过滤非法 topicId、兼容 relations 数组或 { entries } 快照结构， |
| map-scene.js | buildMapScene | raw | {object} 声明式地图场景描述 | 地图渲染主接口：把业务输入快照编译为纯数据的地图场景描述（节点、边、轨道、刻度、图例与统计）。 |
| map-scene.js | computeMapHighlight | topicId, edges, options | {object} { activeTopicId, nodeIds, edgeKeys }（均为数组或 null） | 计算某节点的一跳邻域高亮集合（纯函数）：返回高亮节点 id 与相关边 key 列表。 |
| map-scene.js | computeSearchHitIds | stations, query, edges | {Array<number>} 升序去重的命中 topicId 数组 | 纯函数计算搜索命中节点集合：query 匹配 title 或 summary（不区分大小写）， |
| map-scene.js | resolveMapKeyAction | key, topicId | {object\|null} 意图对象 { type: "select", topicId } / { type: "close-drawer" }，未识别返回 null | 将键盘按键解析为地图交互意图（纯函数）：Enter/Space 触发 select，Escape 触发 close-drawer。 |
| route.js | parseRoute | search, knownIds | 未标注 | （缺失） |
| route.js | buildRouteExport | {route, stations, snapshotGeneratedAt, relations, generatedAt} | 未标注 | Build a portable route archive from the current snapshot. |
| route.js | routeLabel | route, stationById | 未标注 | （缺失） |
| search.js | SEARCH_FIELD_WEIGHTS | — | 常量（object） | （缺失） |
| search.js | SUGGESTION_MAX_DISTANCE | — | 常量（number） | （缺失） |
| search.js | MAX_SUGGESTIONS | — | 常量（number） | （缺失） |
| search.js | parseSearchQuery | raw | 未标注 | 解析字段过滤语法： |
| search.js | editDistance | left, right | 未标注 | 按 Unicode 码点计算两个字符串的编辑距离（先忽略大小写与空白）。 |
| search.js | suggestTitles | stations, rawQuery, maxDistance | 未标注 | 无结果时的标题建议：标题（或标题片段）与查询的编辑距离 ≤ maxDistance。 |
| search.js | searchStations | stations, rawQuery | 未标注 | 站点搜索入口。 |

## 契约缺口

- blindbox.js · blindboxPool：缺少 JSDoc
- gate.js · FALLBACK_URL：缺少 JSDoc
- gate.js · parseSafeHttpUrl：缺少 JSDoc
- gate.js · isSafeHttpUrl：缺少 JSDoc
- gate.js · decideJump：缺少 JSDoc
- intake.js · loadSubmissions：缺少 JSDoc
- intake.js · saveSubmissions：缺少 JSDoc
- intake.js · safeHttpUrl：缺少 JSDoc
- intake.js · normalizeTags：缺少 JSDoc
- intake.js · buildExport：缺少 JSDoc
- route.js · parseRoute：缺少 JSDoc
- route.js · routeLabel：缺少 JSDoc
- search.js · SEARCH_FIELD_WEIGHTS：缺少 JSDoc
- search.js · SUGGESTION_MAX_DISTANCE：缺少 JSDoc
- search.js · MAX_SUGGESTIONS：缺少 JSDoc

## 扫描说明

- 仅静态扫描 `public/lib/*.js` 的 `export function` 与 `export const/let/var`，不执行模块代码。
- `参数` 取函数签名中的参数名；对象解构参数会列出属性名，空解构视为无名参数。
- `返回` 取 JSDoc 的 `@returns` 文本；未标注时显示「未标注」，不单独作为失败项。
- 复跑命令：`node scripts/api-contract.mjs`。
