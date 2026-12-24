# SEE 第 3 轮（HARNESS）改动清单与验收记录

记录时间：2026-12-24（Asia/Shanghai）

分工边界：本轮只改 `scripts/` 与 `tests/`，并补写本验收文档；`public/` 前端文件由另一个 IDE 会话负责，本轮未触碰。按约定**未执行任何 git 提交**；文中的提交号由环境的自动提交机制（SEE Bot）产生，非本轮手动提交。

## 一、本轮改动清单

| 文件 | 类别 | 改动内容 | 提交 |
| --- | --- | --- | --- |
| `scripts/patrol.mjs` | 数据模型 / 状态机 | 巡检失败由瞬时事件改为耐久记录：站点级新增 `patrolFailure`（`state`/`httpStatus`/`reason`，仅失败时非空，成功为 `null`）；快照级新增 `diagnostics.patrolFailures[]`，保留可解释原因；重试耗尽后仍写入，不再静默丢弃 | `56561e4` |
| `scripts/refresh.mjs` | 编排 / 报告 | `patrol-history.json` 每次巡检新增 `patrolFailures` 计数；巡检失败站点数 > 0 时输出告警，明确“失败记录已写入快照，已发布快照仍保留完整站点” | `56561e4` |
| `scripts/lib/snapshot.mjs` | 数据模型 | `emptyDiagnostics()` 补 `patrolFailures: []`，保证新建快照诊断结构完整 | `56561e4` |
| `scripts/lib/diff.mjs` | 差异报告 | `CONTENT_FIELDS` 增加 `patrolFailure`，巡检失败变化与 `check.state` 一并出现在 diff 条目中 | `56561e4` |
| `scripts/validate.mjs` | 契约校验 | `patrolFailure` 纳入站点字段白名单并校验（状态枚举、`reason` 非空、`httpStatus` 范围、与 `check.state=ok` 互斥）；`patrolFailures` 纳入诊断字段白名单并校验；**缺省处理**：`patrolFailure` 缺省/`null` 视为无失败，诊断列表 `patrolFailures` 缺省/`null` 视为空列表，均不报错；CLI 改为读取 `config/site.json` 的 `siteUrl` 进入严格模式，空 `siteUrl` 时拒绝 `connected` | `56561e4` |
| `scripts/collect.mjs` | 采集写盘 | 降级快照不再覆盖已有有效 `stations.json`：存在历史快照时仅告警并返回 `{ ok:false, degraded:true }`，保留原文件；仅在无历史时写入带 `degraded=true` 的降级记录，且返回中显式带 `degraded:true`，不伪装成功 | `1f46413` |
| `tests/patrol.test.mjs` | 回归测试 | 新增“巡检失败写入 durable patrolFailure，成功站点不受影响”：失败站记录 `patrolFailure`、诊断列表含该站、成功站 `patrolFailure=null`、契约校验通过 | `1f46413` |
| `tests/refresh.test.mjs` | 回归测试 | 新增“部分巡检失败时发布快照并保留 durable 失败记录”：`degraded=false`、失败站 `check.state=timeout` 且有 `patrolFailure`、成功站仍为 `ok`、历史记录 `patrolFailures=1` | `1f46413` |
| `tests/diff.test.mjs` | 回归测试 | 新增“patrolFailure 变化被记录为内容变化”：`changed=1`，条目字段含 `patrolFailure` 与 `check.state` | `1f46413` |
| `tests/collect.test.mjs` | 回归测试 | 改造既有“失败路径保留历史池”断言：降级采集返回 `ok:false, degraded:true` 且文件保留；新增“无历史时写入带失败标记的降级快照，不伪装成成功” | `1f46413` |
| `tests/snapshot.test.mjs` | 回归测试 | `buildSnapshot` 诊断对象期望补 `patrolFailures: []` | `56561e4` |
| `package.json` | 测试脚本 | `test` 改为 `node --test --test-concurrency=1 "tests/*.test.mjs"`（原 `--test-isolation=none` 在 Node 22 不可用） | `56561e4` |
| `docs/PRODUCT_ACCEPTANCE.md` | 文档 | 新增“第 3 步代码级验收：数据可信度”表，并将验证记录中的测试数更新为 69 | `1f46413` |

## 二、真实命令输出

### `node scripts/validate.mjs`（退出码 0）

```text
契约校验通过：59 站（indexed 59 / connected 0，降级 否）
```

### `npm test`（退出码 0）

```text

> see-relay-stations@0.1.0 test
> node --test --test-concurrency=1 "tests/*.test.mjs"

✔ createArchive copies inputs, derives relations, and writes verifiable checksums (62.5404ms)
✔ 采集分页、去重并生成通过契约校验的快照 (5.3947ms)
✔ 超过最大页数时停止翻页 (0.4396ms)
✔ 采集 HTTP 失败且无历史时降级为仅含 0 号站 (0.3914ms)
✔ 采集超时或网络异常明确记录原因 (0.5743ms)
✔ 分类页返回空列表时按空池降级 (0.3013ms)
✔ 响应不是合法 JSON 时降级 (0.3336ms)
✔ 采集失败但有历史快照时保留原站点池并标记降级 (0.9804ms)
已写入快照：2 站（indexed 2 / connected 0），跳过索引条目 0
采集降级，未写入 stations.json：采集失败：HTTP 502（保留既有站点池；历史站点不受影响）
✔ main 只在契约校验通过后原子写入 stations.json，失败路径保留历史池 (17.9141ms)
已写入降级快照：采集失败：HTTP 502（站点 1 个）
✔ main 在无历史时写入带失败标记的降级快照，不伪装成成功 (10.9525ms)
✔ 正式快照：59 站来源、状态和巡检记录可复核 (5.5522ms)
✔ 正式快照、离线快照和差异报告版本一致 (3.3855ms)
✔ 双向证据为空时不会伪造 connected (1.6536ms)
✔ canonical comparison ignores sequence, derived scores and patrol timestamps (0.6227ms)
✔ buildDiff records additions, content changes, status changes and removals (0.7727ms)
✔ computeDiff accepts previous,current order and is stable for equal snapshots (0.1753ms)
✔ patrolFailure 变化被记录为内容变化 (0.1443ms)
✔ 链接合法且巡检状态为 ok 时允许新开跳转 (0.9589ms)
✔ 非法协议一律兜底到分类页并给出原因 (0.2762ms)
✔ 巡检失败状态对应原因并兜底 (0.1145ms)
✔ 缺少或未知巡检状态按未校验兜底 (0.1069ms)
✔ 允许使用自定义兜底地址，非法兜底地址回落常量 (0.0776ms)
✔ 任何兜底结果都指向安全的 http/https 地址 (0.0929ms)
✔ TF-IDF 相关站点最多三个、排除自身并稳定排序 (2.5647ms)
✔ TF-IDF 不编造站点，只输出输入中存在的 topicId (0.1561ms)
✔ visibilityScore 只基于公开时间与标题/摘要/标签覆盖度 (0.1822ms)
✔ enrichStations 同时生成相似度、发现优先级和异构候选字段 (0.3195ms)
✔ 同题异构只连接不同海域，并保留可回看的文本证据 (0.44ms)
✔ map layout is deterministic, uses only valid relation edges, and retains isolated nodes (2.7202ms)
✔ empty relation data places every station as an isolated island (0.1473ms)
✔ patrol 将公开可达站点更新为 ok (4.9834ms)
✔ patrol 为成功读取的原帖保存响应文本 SHA-256 证据 (0.7424ms)
✔ 正文读取失败时保留 HTTP 巡检状态但不生成伪造证据 (0.4084ms)
✔ patrol 记录超时、连接失败和非法重定向 (0.4168ms)
✔ 公开证据同时包含徽章文案和回链才升级 connected (0.9314ms)
✔ 证据页缺徽章或回链时保持 indexed 并写顶层诊断 (0.4126ms)
✔ patrol 识别 HTML 转义回链并在临时限流后重试 (0.5314ms)
✔ patrol 将证据限流、超时和非法重定向写入可解释诊断 (0.4082ms)
✔ 证据页仅在 href 属性中包含回链且徽章位于可见文本时升级 connected (0.6965ms)
✔ 空 siteUrl 时保留合法登记为 pending，不伪造 connected (0.395ms)
✔ 巡检失败写入 durable patrolFailure，成功站点不受影响 (0.3402ms)
✔ runRefresh 成功发布 stations 与同批 diff (48.0021ms)
✔ runRefresh 采集降级时保留既有 stations 与 diff (41.1783ms)
✔ runRefresh 部分巡检失败时发布快照并保留 durable 失败记录 (50.9009ms)
✔ buildRelationEvidence records algorithm, shared terms, evidence, and source URLs (6.632ms)
✔ buildRelationDiff reports add, change, and remove (0.2792ms)
✔ route 只接受已收录的正整数 topicId，去重并限制三站 (0.7845ms)
✔ routeLabel 按分享顺序生成可读标题 (0.0992ms)
✔ buildRouteExport 导出所选站点、来源、快照和仅路线内部关系 (0.8251ms)
✔ buildSnapshot：seed 固定 0 号位、帖子去重且稳定排序 (5.2291ms)
✔ 文本清洗：去标签、解码实体并截断到 120 字 (0.1341ms)
✔ normalizeForumTopic：非法 id 返回 null，脏标题与标签被清洗 (0.1478ms)
✔ 置顶公告与非法条目被跳过并计入 skippedIndexEntries (0.2875ms)
✔ connected 登记在本步只进入待核验或降级诊断，不写入 connection (0.9631ms)
✔ 相同输入重复构建结果完全一致 (0.8128ms)
✔ 已有快照的巡检状态与发现时间被沿用，非法旧状态回落为未巡检 (1.0482ms)
✔ 同一 topicId 的 URL 变化时不沿用旧巡检状态 (0.3306ms)
✔ 降级快照：无历史时只保留 0 号站并标明失败原因 (0.309ms)
✔ 降级快照：有历史时保留原站点池并更新降级标记 (0.4138ms)
✔ 契约校验捕获各类违规，包括把降级原因写错位置 (1.4988ms)
✔ 回退地址固定指向 45 分类页且协议合法 (1.0656ms)
✔ 放行合法的 http/https 链接 (0.1185ms)
✔ 拒绝非 http/https 协议 (0.09ms)
✔ 拒绝协议相对链接与相对路径 (0.0737ms)
✔ 拒绝携带账号密码的链接 (0.0822ms)
✔ 拒绝空白字符与控制字符 (0.0731ms)
✔ 拒绝非字符串与空值 (0.0614ms)
✔ 从论坛帖子链接归一化出 topicId (0.183ms)
✔ 非帖子链接或异常输入返回 null (0.1445ms)
ℹ tests 69
ℹ suites 0
ℹ pass 69
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1418.0839
```

## 三、结论与边界

- `npm test`：**69 项通过、0 项失败**（`ℹ tests 69 / pass 69 / fail 0`），`node --test --test-concurrency=1` 在当前 Node 22 环境下可正常执行。
- `node scripts/validate.mjs`：**契约校验通过**，退出码 0，输出 `契约校验通过：59 站（indexed 59 / connected 0，降级 否）`。当前正式快照尚未生成 `patrolFailure`/`patrolFailures`，校验按可选字段缺省处理，仍通过。
- 本轮改动全部落在 `scripts/`、`tests/`、`docs/`，未修改 `public/`；`public/` 的前端改动由另一 IDE 会话负责。
- 两个提交（`56561e4`、`1f46413`）由环境自动提交机制产生，本轮未手动执行 `git commit`/`git push`。
- 部署前置项不变：`config/site.json.siteUrl` 与 `data/connected.json.entries` 当前为空，`connected=0` 是配置事实；部署前需回填正式 `siteUrl` 后再执行严格双向核验。
