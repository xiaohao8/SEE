# SEE 产品深度方案：作品档案、对照系统与票根

> 视角：产品设计
> 范围：59 站统一作品档案、2/3 站对照、变化报告、轨道车票/票根、断网与降级体验。
> 依据：当前 public/data/stations.json、scripts/lib/snapshot.mjs、scripts/validate.mjs、public/index.html、public/app.js。

## 一、事实基线与设计边界

### 已观察事实

- 当前快照包含 59 站：stats.total=59、indexed=59、connected=0、linkOk=59。
- 站点字段目前由校验器固定为 id/topicId/title/url/source/status/track/summary/author/publishedAt/tags/discoveredAt/lastCheckedAt/check/connection/seq/similarity/visibilityScore；没有 profile、体验入口或变更历史字段。
- indexed 表示公开索引收录，connected 表示已有公开证据同时包含徽章标记和回链；两者都不表示作者授权、质量认证或推荐。
- 前端已有：单站翻面车票、?route=id1,id2,id3 专列、2～3 站对照表、对照 JSON 导出、打印对照票根、单站 PNG 车票。
- 当前实际数据只有“校园生活”赛道；前端其他赛道是空态/分组展示，不应在产品文案中把它们写成已有数据。

### 设计边界

1. 不改变现有状态语义，也不把推断字段写回 stations.json。
2. 公开原帖没有写明的内容统一显示“未说明”，不从标题猜作者、学校、功能或部署方式。
3. 变化报告只描述两个快照之间的可观察差异，不给作品打分、不判断优劣。
4. 所有外链显示来源域名和最近巡检时间；链接失败时仍保留原始证据入口和离线档案。

## 二、59 站统一作品档案

### 2.1 面向用户的档案卡

每站卡片固定显示以下分区，字段顺序在 59 站保持一致：

| 分区 | 字段 | 数据来源/空态 | 展示规则 |
|---|---|---|---|
| 身份 | 站序、题目、topicId、赛道 | 快照基础字段 | 站序使用 NO. 00 格式；topicId 可复制 |
| 一句话 | 摘要 | summary | 空值显示“未说明”，不自动生成事实摘要 |
| 问题 | 解决的问题 | 原帖公开文本或未来人工档案字段 | 仅在有证据时显示；附原帖证据链接 |
| 人群 | 面向对象 | 同上 | 显示原文短句，不把学校/专业当用户群体 |
| 体验 | 交互形态、公开体验入口 | 公开字段/人工档案 | 入口仅在合法 HTTP(S) 且巡检允许时启用 |
| 边界 | 使用门槛、功能边界、技术与部署 | 同上 | 未说明不补全；长文本折叠，保留原文链接 |
| 证据 | 原帖、徽章证据、来源 | url、connection、check | 区分“原帖来源”“双向证据”“可达性巡检” |
| 时间 | 发布时间、发现时间、最近检查 | publishedAt/discoveredAt/lastCheckedAt | 使用本地化时间，并提供 ISO 值到复制菜单 |
| 关系 | 相似站点、可见度分 | similarity/visibilityScore | “相关”只是文本相似，不是推荐；可见度只说明排序信号 |

### 2.2 建议的展示层 profile 适配对象

不直接修改核心快照契约。前端或构建步骤可把公开文本/人工维护的扩展档案合并成展示层对象。建议对象字段如下：

- schemaVersion、topicId。
- profile.problem、audience、interaction、barrier、technology、boundary；每项都包含 value、source、evidenceUrl。
- experience.url、experience.source、experience.check(state、reason)。

source 建议枚举：forum-text（原帖可见）、manual（人工整理且有证据）、not-stated（原帖未说明）。manual 记录必须附 evidenceUrl 和更新时间；仅用于展示层，不能把它转换成 connected。

### 2.3 档案页原型

    SEE / NO. 07                         [公开收录] [可达·200]
    作品标题
    摘要；赛道；发布时间
    ------------------------------------------------------------
    解决的问题       面向对象              交互形态
    未说明           未说明                未说明
    ------------------------------------------------------------
    使用门槛 / 技术与部署 / 功能边界（原帖没有说明则保留空态）
    ------------------------------------------------------------
    证据：原帖 ↗   双向证据：未核验   最近检查：2026-…
    [打开原帖] [加入对照] [导出 JSON] [打印/保存 PDF]

## 三、两站及三站作品对照

### 3.1 选择与约束

- 选择器最多 3 站，至少 2 站才生成表格。
- 选择顺序即列顺序；允许拖拽或上移/下移调整，以便用户控制叙述顺序。
- 同时提供“同点 / 差异 / 未说明”摘要，但摘要只引用字段值，不做排名。
- 对照页固定显示快照时间、站点 topicId、每个字段的来源标签。
- 站点状态使用原语义文案：公开收录（indexed）、双向链接已核验（connected）；巡检状态单独显示。

### 3.2 对照维度

推荐顺序：解决的问题、面向对象、交互形态、使用门槛、技术与部署、功能边界、赛道、收录状态、可达性巡检、发布时间、公开体验入口、原始证据。

表格单元格规则：

- 字符串为空：未说明，并给出“为什么为空”的 tooltip：原帖/档案未提供。
- 链接：显示短域名和打开图标，避免长 URL 撑破表格；导出 JSON 保留完整 URL。
- check.state=unverified 不渲染为失败；timeout/unreachable/invalid 显示实际巡检状态和原因。
- connected 只展示证据 URL、标记文字和验证时间，不显示推荐、可信等措辞。

### 3.3 对照 JSON 票根契约（展示层）

必需字段：schemaVersion=1、kind=see-comparison-ticket、generatedAt、snapshotGeneratedAt、topicIds、stations、comparison、disclaimer。

stations 每项至少包含 topicId、seq、title、sourceUrl、status、check 和 fields（六个档案字段）。comparison 包含 same、different（field 和 values）、unknown。disclaimer 固定说明“结论仅描述可观察字段，不代表质量排名、作者授权或推荐”。

## 四、新增、变化、状态变化报告

### 4.1 报告类型

1. 新增站点：当前快照存在、基准快照不存在，按 topicId 去重。
2. 字段变化：同一 topicId 的 title、summary、tags、track、publishedAt、url 或展示层 profile 值变化。
3. 状态变化：indexed ↔ connected、check.state 变化、degraded 变化。
4. 消失/恢复：基准存在而当前不存在标为“暂未出现在本次索引”，不直接判定删除；后续快照再次出现标为“恢复”。

### 4.2 报告输出

报告固定包含 schemaVersion、kind=see-snapshot-diff、from/to（generatedAt 与 total）、summary（added、removed、changed、statusChanged）、items 和 disclaimer。items 的 kind 使用 added、field-changed、status-changed、missing、restored。

### 4.3 UI 交互

- 主页顶部显示“本次快照：新增 0 / 变化 0 / 状态变化 0”；点击进入报告抽屉。
- 每行提供“查看前后值”“打开原帖”“加入对照”。
- 对 degraded=true 快照，报告标题加“基于上次可用快照的降级结果”，并隐藏“新增/消失”的强结论，避免把采集失败误判成内容删除。
- 报告保留 from/to 时间和快照来源，支持导出 JSON。

## 五、轨道车票与 PDF/JSON 票根

### 5.1 单站车票

正面：SEE 标识、NO. 序号、标题、摘要、赛道、收录状态。

背面：topicId、六个档案字段、巡检状态/原因、最近检查、原帖证据、双向证据（若存在）、免责声明。

按钮：打开原帖、打开体验（仅有公开入口且通过安全门禁时）、加入对照、导出 PNG、保存 PDF、导出 JSON。

### 5.2 PDF 票根

- 使用浏览器打印 CSS 生成 A6 横向单页（210×148mm），另提供 A4 三联打印布局。
- @media print 隐藏导航、交互按钮和地图，只保留票根正反信息；翻面内容在第二页。
- 页脚必须包含：快照时间、原帖 URL、indexed/connected 状态解释、unverified 不是异常的说明。
- 生成失败时保留“打印此页”入口，不伪造已生成 PDF。

### 5.3 JSON 票根

- 文件名：see-ticket-<topicId>-<snapshotTimestamp>.json；对照文件名：see-compare-<id>-<id>[-<id>]-<timestamp>.json。
- 导出内容必须包含完整 URL、topicId、快照时间和免责声明；不包含 localStorage 的访问历史。
- JSON 导出前在客户端校验必需字段，失败时提示具体字段，不下载不完整文件。

## 六、断网演示与降级体验

### 6.1 预置离线包

- 发布包内保留 public/data/stations.json，页面首次加载成功后将快照写入 Cache Storage（缓存键含 generatedAt）。
- Service Worker 只缓存同源静态资源和最近一次合法快照，不缓存外部论坛页面。
- 断网时优先读最近缓存；页眉显示“离线快照 · 生成于 …”，所有外链按钮改为“复制链接/联网后打开”。

### 6.2 degraded=true 降级

- 采集失败但有上一份快照：继续展示上一份站点列表，顶部显示 数据降级：<degradedReason>；不得把旧站点标为新增或消失。
- 首次启动无缓存且无法读取数据：显示 0 号 seed 的最小车票和 fallback 分类页按钮；明确“未取得快照”，不显示虚假的 59 站统计。
- 单站巡检失败：保留原帖和档案；体验按钮根据门禁跳到 fallback 或提示不可达，不删除站点。
- connected 证据页失败：降级为 indexed 并写入诊断；UI 使用“公开收录 / 双向证据暂未核验”，不显示“连接断开”这类过度结论。

### 6.3 断网演示脚本（评审现场）

1. 正常联网打开主页，确认快照时间和 59 站统计。
2. 开发者工具切换 Offline，刷新页面，展示离线快照横幅和仍可操作的车票/对照/JSON 导出。
3. 点击原帖，展示“联网后打开/复制链接”提示；返回后继续浏览。
4. 恢复网络，执行刷新，显示新的快照时间；若采集失败，展示降级原因和上一份内容不变。

## 七、交互验收清单

### 档案

- [ ] 59 站列出相同字段顺序；任何缺失字段显示“未说明”。
- [ ] 站点状态和巡检状态分开展示，indexed 不被写成授权/推荐。
- [ ] 每个可观察字段能追溯到原帖、证据 URL 或明确的 not-stated。
- [ ] 体验入口通过安全 URL 门禁；链接失败仍可查看档案和原帖。

### 对照

- [ ] 只能选择 2～3 站；列顺序可控。
- [ ] 同点/差异/未说明摘要与表格内容一致。
- [ ] 对照 JSON 含快照时间、topicId、完整 URL、免责声明。
- [ ] 打印布局不含导航和按钮，A6/A4 纸张信息完整。

### 变化报告

- [ ] 新增、字段变化、状态变化、暂未出现分别显示。
- [ ] degraded=true 时不作删除/新增强结论。
- [ ] from/to 快照时间和来源可见，报告可导出 JSON。

### 离线/降级

- [ ] 断网仍能读取最近合法快照，横幅标注生成时间。
- [ ] 外链在断网时不伪装成可用；提供复制链接或联网后打开。
- [ ] 无缓存时只展示 seed/fallback，不虚报统计。
- [ ] 采集失败保留旧快照，显示实际 degradedReason。

## 八、集成建议

1. 第一阶段先把本文件中的展示层契约、对照 JSON 和降级文案落到前端；不要扩展 scripts/validate.mjs 的核心站点字段集合。
2. 第二阶段增加独立的 reports/snapshot-diff.json 生成脚本和 node:test，输入为前后两个快照，输出只包含变化报告。
3. 第三阶段再实现 Service Worker 和浏览器打印 PDF；PDF 先走 window.print() 可验证路径，不引入未确认的服务端依赖。
4. 若要引入 profile，建议放在 public/data/profiles.json 或展示层合并对象，并以 topicId 关联；不要把推断字段混入巡检快照。
5. 当前 59 站全为校园生活、connected 为 0，演示文案和验收截图应明确这一事实，不能把空的其他赛道或未来连接写成已有成果。

## 九、未解决问题与潜在副作用

- 当前没有可核验的体验入口字段，六个档案字段也没有结构化来源；在没有人工档案或正文解析前，大量字段合理地保持“未说明”。
- 浏览器 Cache Storage 可能受隐私模式或存储配额影响，必须有无缓存回退。
- “变化”依赖两个快照；只有一份快照时应显示“暂无基准”，不能生成空的变化结论。
- PDF 打印结果受浏览器页眉页脚设置影响，交付时只能保证打印布局和内容，不应承诺像素级相同。
- 公开页面中的作者姓名、学校和原帖内容属于来源页面信息；票根导出只保留公开字段，不增加个人联系信息。

