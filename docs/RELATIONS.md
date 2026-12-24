# 关系候选边数据分析

## 数据范围与口径

本报告只分析以下仓库数据和生成逻辑：

- `public/data/relations.json`
- `public/data/stations.json`
- `scripts/lib/relations.mjs`
- `scripts/lib/intelligence.mjs`
- `scripts/lib/snapshot.mjs`
- `scripts/patrol.mjs`
- `scripts/refresh.mjs`
- `config/site.json`
- `data/connected.json`

本次快照有 59 个站点、147 条唯一无向候选边、177 个有向候选选择。关系边和站点连接状态是两条独立的数据流。

## 1. 为什么 `connected` 一直是 0

### `connected` 的定义

站点统计里的 `connected` 由 `scripts/lib/snapshot.mjs` 的 `computeStats()` 计算：只有 `stations[*].status === "connected"` 的站点才计入 `stats.connected`。它不是关系边的数量，也不读取 `relations.entries[*].score` 或 `reviewStatus`。

站点只有在 `scripts/patrol.mjs` 的巡检分支通过后，才会从 `status: "indexed"` 晋升为 `status: "connected"`。`refresh.mjs` 传入配置时启用严格模式，必须同时满足：

1. `data/connected.json` 有该站的登记项；
2. 该站原帖请求成功；
3. `config/site.json` 有合法且非空的 `siteUrl`；
4. 证据页可见 `markerText`，并且有指向登记回链和原帖 URL 的真实 `href`；
5. 原帖中有指向正式 `siteUrl` 的真实 `href`；
6. 登记项的 `backLink` 规范化后等于 `config.siteUrl`。

全套条件通过后，脚本才写入 `status: "connected"`、`connectionStatus: "connected"` 和 `connection` 证据对象。

### 当前快照的精确原因

当前为 0 的原因是连接登记和正式地址都没有进入巡检条件，而不是关系分数或关系边的阈值：

- `data/connected.json` 的 `entries` 是空数组，所以 59 个站点都找不到可匹配的连接登记项，巡检不会进入晋升分支。
- `config/site.json` 的 `siteUrl` 是空字符串。严格模式下，即使有登记项，也只能记录为待核验，不能晋升为 `connected`。
- `public/data/stations.json` 中 59 个站点的 `status` 都是 `indexed`，`connectionStatus` 都是 `unverified`，`connection` 都是 `null`。
- 快照统计为 `total: 59`、`indexed: 59`、`connected: 0`、`linkOk: 59`、`linkBad: 0`。

因此，147 条关系边没有“进入 connected”这一过程：`refresh.mjs` 先做站点巡检，再单独调用 `buildRelationEvidence()` 生成关系候选；`scripts/lib/relations.mjs` 既不读取连接登记，也不修改站点 `status`。

### `candidate`、双向选择和阈值分别说明什么

- 147 条边的 `reviewStatus` 全部是 `candidate`。这是 `buildRelationEvidence()` 固定写入的状态，表示文本相似算法建议人工复核，不能直接当作已核验航线。
- 关系生成只取每站 `similarity.relatedTopicIds` 中的方向性建议。`scripts/lib/intelligence.mjs` 的筛选条件是相似度 `score > 0`，再按分数取每站最多 3 个建议；这里没有把某个分数阈值作为晋升条件。
- 147 条唯一边中，`selectedBy.length === 1` 的有 117 条，`selectedBy.length === 2` 的有 30 条。后者是两端都把对方选进算法建议的互选边，但仍然只是算法互选，不是两篇原帖之间存在公开互链的证据。

结论：`connected = 0` 的直接原因是 `data/connected.json` 为空且 `siteUrl` 为空，导致严格巡检没有任何站点通过连接证据门槛。147 条边全部为 `candidate` 是另一个问题；缺少算法互选会影响候选边质量，但不是 `connected` 为 0 的触发条件。

## 2. 147 条边的分布

### 关系类型、候选方向和证据

| 指标 | 数量 |
| --- | ---: |
| `relations.entries` 唯一边 | 147 |
| `directedCandidates` / `stats.candidateLinks` | 177 |
| `stats.evidenceEdges` | 147 |
| `relationType = shared-topic` | 147 |
| `reviewStatus = candidate` | 147 |
| `selectedBy.length = 1` | 117 |
| `selectedBy.length = 2` | 30 |

`evidenceEdges = 147` 只表示每条边都有算法生成的两端文本证据和共同词，不表示通过了 SEE 站点互链巡检。

### `score`

对 147 个 `entries[*].score` 排序后：

| 统计量 | 值 |
| --- | ---: |
| 最小值 | 0.0266 |
| 中位数 | 0.2172 |
| 最大值 | 0.3557 |

### `sharedTerms` 数量

| `sharedTerms.length` | 边数 |
| ---: | ---: |
| 1 | 3 |
| 7 | 1 |
| 8 | 143 |

`scripts/lib/relations.mjs` 的 `chooseSharedTerms()` 最后使用 `.slice(0, 8)`，所以 8 是对外展示的上限，不能解释为两篇文本实际只有 8 个共同词。

### 每站平均边数与度数分布

按无向边的端点计数，每条边给两个站点各贡献 1 条边：

`2 × 147 ÷ 59 = 4.983050847457627`

所以每站平均约 **4.98 条边**。没有度数为 0 的站点。完整度数分布如下：

| 每站边数 | 站点数 |
| ---: | ---: |
| 3 | 19 |
| 4 | 17 |
| 5 | 8 |
| 6 | 4 |
| 7 | 2 |
| 8 | 1 |
| 9 | 3 |
| 10 | 1 |
| 11 | 2 |
| 12 | 2 |

### 最孤立的 5 站

最低度数是 3，共有 19 站并列。下面按 `topicId` 升序列出其中 5 站：

| topicId | 作品 | 边数 |
| ---: | --- | ---: |
| 614667 | 学习科研｜ScopeDoctor 示波诊室 · 选框挪了 0.1 秒，这份滤波报告你还签吗？ | 3 |
| 615547 | ClassControl班宝-班级事务一屏包含，触手可达 | 3 |
| 616447 | 校园生活\| 跟着东坡吃美食，跟着放翁越关山（宋朝的吃货地图） | 3 |
| 616505 | 社会公益\|安家 · 基于AIGC与Three.js及3D建模的居家适老化设计改造工具 | 3 |
| 616655 | 楼上！你家掉下来了！校园生活紧张刺激pvp游戏 | 3 |

### 最热门的 5 站

| topicId | 作品 | 边数 |
| ---: | --- | ---: |
| 617006 | 校园生活赛道 + 校园信息雷达：让每条有价值的通知不再被错过 | 12 |
| 617022 | 健康同行智能助手（AI 公益健康服务网站） | 12 |
| 617043 | 学习科研 + JobPrep 求职审校与备面工作台 | 11 |
| 617048 | 流浪动物救助公益平台 | 11 |
| 617025 | 社会公益 \| 遇事——大学生遇事参谋助手 | 10 |

## 3. 把候选边变成双向航线的 3 条判定规则建议

下面的规则只用于建立人工复核队列或提出产品规则建议，不直接改代码，也不把文本相似自动当成已核验航线。

### 规则一：高精度互选预筛

同时满足：

- `selectedBy.length === 2`；
- `score >= 0.30`；
- `sharedTerms.length >= 8`。

按本次 147 条边的快照，这个组合会得到 6 条候选。风险是召回率低：两端没有互选、但确实有关系的边会被挡掉；同时 TF-IDF 只看站点标题、简介和标签，中文分词会产生单字和二字片段，模板词也可能把无关作品推高。`sharedTerms` 还受 8 个词的展示上限影响。

### 规则二：标题证据加互选的平衡预筛

同时满足：

- `selectedBy.length === 2`；
- `score >= 0.25`；
- `evidenceA` 和 `evidenceB` 都至少有一条 `field === "title"` 的证据。

按本次快照会得到 4 条候选。进入人工复核后，再要求两端各自至少有 1 个去掉“校园生活、平台、公益”等模板词后的具体主题词，才能进入双向航线候选。风险是标题模板仍可能制造误连；只在简介中写清主题的真实关系也可能被漏掉。

### 规则三：人工核验后才晋升

先用以下条件建立人工队列：

- `selectedBy.length === 2`；
- `score >= 0.2172`，即本快照的关系分数中位数；
- 两端至少各有 2 个共同词，并且 `evidenceA/evidenceB` 能回到 `sourceUrls`。

只有人工逐条核对两端原帖，确认有明确的同主题或互相指向的公开关系证据，并把 `reviewStatus` 明确改为已核验状态后，才允许建立双向航线。若产品还要求 SEE 站点互链作为前置，两端还要分别通过 `siteUrl`、徽章文案、回链、原帖地址等严格巡检条件。

风险是人工成本和判断一致性；外链变化后需要重新巡检。两个站点都通过各自与 SEE 的连接核验，也只能说明它们分别与 SEE 有公开证据，不能单独证明这两个站点彼此存在航线关系。

## 复算命令

工作区当前数据可能已扩展到 100 站。本报告固定使用仓库 `HEAD` 中本次分析对应的 59 站、147 边快照。下面的 PowerShell 命令从 `HEAD` 读取两份 JSON，再将它们传给 Node；输出关系类型、分数三数、共同词数量分布、平均边数、度数分布和两条预筛规则的数量：

```powershell
$rText = git -c core.fsmonitor=false show HEAD:public/data/relations.json
$sText = git -c core.fsmonitor=false show HEAD:public/data/stations.json
$r = ($rText -join "`n") | ConvertFrom-Json
$s = ($sText -join "`n") | ConvertFrom-Json
@{relations=$r;stations=$s} | ConvertTo-Json -Depth 100 -Compress | node --input-type=module -e "import fs from 'node:fs'; const {relations:R,stations:S}=JSON.parse(fs.readFileSync(0,'utf8')); const E=R.entries; const a=E.map(e=>e.score).sort((x,y)=>x-y); const med=a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2; const count=v=>Object.fromEntries([...new Set(v)].sort((x,y)=>x-y).map(k=>[k,v.filter(x=>x===k).length])); const d=new Map(S.stations.map(s=>[s.topicId,0])); for(const e of E){d.set(e.fromTopicId,d.get(e.fromTopicId)+1);d.set(e.toTopicId,d.get(e.toTopicId)+1)} console.log({stations:S.stations.length,entries:E.length,types:count(E.map(e=>e.relationType)),score:[a[0],med,a.at(-1)],sharedTerms:count(E.map(e=>e.sharedTerms.length)),average:2*E.length/S.stations.length,degree:Object.fromEntries(d),rule1:E.filter(e=>e.selectedBy?.length===2&&e.score>=0.30&&e.sharedTerms.length>=8).length,rule2:E.filter(e=>e.selectedBy?.length===2&&e.score>=0.25&&e.evidenceA?.some(x=>x.field==='title')&&e.evidenceB?.some(x=>x.field==='title')).length});"
```
