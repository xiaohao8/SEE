# SEE 云端部署验证

## 最终结论

- **在线目标：`public/` 完整目录**，包含页面脚本、样式、数据 JSON、profile 数据和全部运行时依赖资源。
- **离线交付物：`dist/see-standalone.html` 单文件**，用于离线打开或归档，不作为在线目标。
- `dist/see-standalone.html` 已核对为 `1,391,037` 字节；它仍会请求未打包的 `./data/*.json`，因此不承担线上部署职责。

## 最终在线部署

最终部署 URL：

https://37ric3wm347dgeuvcxc.traesite.cn/

最终 Deployment ID：`dep_6b2c8444bdb5535c44b9ef3f`

最终部署状态：成功

在线源目录：`public/`

在线发布资源大小：`2,760,722` bytes

## 线上 5 项自检

验证地址：

https://37ric3wm347dgeuvcxc.traesite.cn/?verify=public-final

验证方式：浏览器打开最终在线地址，等待完整 `public/` 数据加载完成后读取首屏、关系图节点、车票状态、控制台消息和网络请求。

| 检查项 | 实际结果 | 证据 |
| --- | --- | --- |
| 首屏三个数字 | **`59` / `59 / 59` / `0`** | 页面首屏分别显示公开作品、巡检可达、双向航线 |
| 关系图节点数 | **`59`** | `#line-map` 渲染 59 个站点按钮，包含 59 个 `.mini-station` 和 1 个 SVG，地图高度 620px |
| 车票翻面 | **通过** | 点击作品观察舱后，`#ticket` class 变为 `ticket flipped` |
| console error 数 | **`0`** | 未发现 error、exception、uncaught 或 SyntaxError |
| 404 数 | **`0`** | `stations.json`、`diff.json`、`preview.json`、`relations.json`、`corrections.json`、`patrol-history.json` 和 profile 请求均返回 200；未发现 404、not found 或 failed 请求 |

## 部署资源大小

显示单位使用 1024 进制换算。

| 上传类别 | 实际大小 | 限制 |
| --- | ---: | ---: |
| 静态资源 | 2.63 MiB | 1 GiB |

## 离线交付物

`dist/see-standalone.html` 保留为离线单文件交付物。它可以依靠内嵌快照渲染核心页面，但由于仍会请求 `./data/stations.json`、`./data/diff.json`、`./data/relations.json` 等外部数据路径，不用于最终在线部署。

## 约束确认

本轮没有修改 `package.json`、`scripts/` 或 `tests/`。验证文档写入 `docs/DEPLOY_VERIFY.md`。
