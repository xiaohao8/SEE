# SEE 第三轮 P0 数据与 P1 关系审计

审计对象：public/data/stations.json、public/data/diff.json、public/data/relations.json、public/data/patrol-history.json、data/connected.json、config/site.json。

## 当前快照

- 快照时间：2026-12-23T14:46:43.262Z
- 站点：59；indexed=59；connected=0；linkOk=59；linkBad=0；degraded=false
- 来源：seed=1、forum-index=58；扫描公开赛区前 2 页。
- 原帖 URL：59/59 为合法 HTTP(S)，且 URL 中 topicId 与记录一致。
- 发布时间：58/59 有值；seed topicId 616505 未提供公开发布时间，保留 null。
- 作者身份：0/59 有公开作者字段；页面显示“未说明”，没有从正文猜测身份。
- 巡检：59/59 check.state=ok，lastCheckedAt 均存在。
- 正文响应哈希：59/59 有 sourceEvidence；每条含 requestedUrl、finalUrl、fetchedAt、HTTP 状态和 textSha256。

## 状态语义

| 字段 | 当前值 | 含义 |
| --- | ---: | --- |
| indexed | 59 | 公开分类索引发现并写入快照；不代表作者授权、推荐或背书。 |
| connected | 0 | 原帖与正式 SEE 之间的双向公开证据未完成严格核验。siteUrl 为空且 connected.json.entries 为空。 |
| linkOk | 59 | 最近一次原帖 HTTP 请求返回 2xx–3xx 且最终 URL 安全；只表示 URL 可达。 |
| linkBad | 0 | 当前没有巡检为不可达、超时或非法重定向的站点。 |
| sourceEvidence.textSha256 | 59 条 | 对实际读取的 Response.text() 字符串以 UTF-8 计算 SHA-256；不是原始 HTTP 字节哈希，也不保存正文。不能单独证明字段提取正确。 |

## 关系和变化

- similarity.relatedTopicIds 有 177 个定向候选，均指向已收录站点，无自环或重复项。
- relations.json 将这些候选归并成 147 条唯一无向 text-similarity 边；每边带 tfidf-text-v1、score、sharedTerms、标题/摘要/标签证据片段、两端 source URL 和 selectedBy。
- text-similarity 是算法观察，不代表作者关系、合作、认同或公开互链。读者应回到 sourceUrls 复核。
- 当前所有站点的 track/SEE 主题均为“校园生活”，heterogeneous=0；没有真实跨主题案例，所以没有生成异构边。
- 当前 diff 的站点字段变化为 added=1、changed=58、removed=1；站点内容包含新增的 profilePath 来源链接字段，另有 1 个新收录项和 1 个暂未出现项。关系 diff 为 added=10、changed=25、removed=11，具体边有变化并可逐条复核；removed 只表示索引未出现，不代表作品被删除。
- diff 中 removed 只表示站点本次未出现在成功索引结果中，不表示作品被删除。

## 静态归档

归档路径：reports/archive/20261223T151619215Z/。该归档包含静态页面、快照、关系证据、diff、巡检历史、预览数据、profiles、配置和输入文件、纠错登记、source-manifest.json、README.md、LICENSE.md、SHA256SUMS.json。31 个 checksum 项逐项核验通过。归档没有完整论坛正文；许可证说明当前项目没有明确许可证，且不授予第三方帖子再发布权限。

## 尚未通过项

1. 创作者纠错入口可以在本机生成 request JSON，但联系地址未配置，请求未提交，公开处理记录为空。
2. 正式 siteUrl 未配置，因此没有 connected 案例。
3. Response.text 哈希不等同于正文归档或字段级来源证明。
4. 归档可保存静态快照和导出的路线，但浏览器护照仍只保存在 localStorage。

## 2026-12-24 档案补全（profiles）

- 档案文件：**59/59**（此前 10 份）。此前 49 站 `profilePath` 指向不存在的文件，详情只能退化；现由 `scripts/collect-profiles.mjs` 逐站抓 `forum.trae.cn/t/topic/<id>.json` 的首帖补齐。
- 正文口径：只取首帖 cooked → 纯文本，不再混入页头、页脚、Discourse 提示和 session id 噪声（此前整页 HTML 抓取遗留的噪声已消除）。每份档案带 `contentHash`、`previousVersion`、`mediaStatus`、`source.method=public-json-first-post`。
- 抽取字段：problem / audience / interaction / technology 四项，值 + `confidence` + 逐字 `evidence` 存在 `extraction` 里；抽不到依据的字段**不建 key**，档案里不存在「未说明 / 暂无」占位。
- 机械校验：`npm run profiles:audit` 逐条回查 evidence 是否在首帖正文里逐字出现（忽略空白与全角差异），并拦截占位词、超长值、非法 confidence。任一不合规即退出码 1，CI 与定时快照都会红。
- 作者字段：档案里的 `author` 改为接口返回的论坛用户名；`stations.json` 的 `author` 仍为 null，页面口径不变（不把用户名当身份背书）。
- 缺口：逐站缺哪几个字段、为什么缺，记在 `docs/PROFILE_GAPS.md`；原帖已删、纯更新日志、模板草稿这类站点会明显缺字段，属原文缺失而非抽取失败。