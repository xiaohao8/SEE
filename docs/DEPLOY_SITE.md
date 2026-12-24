# SEE 部署记录

- 执行任务：`docs/tasks/deploy-now.md`
- 部署时间：2026-12-24
- 目标站点：[SEE](https://37ric3wm347dgeuvcxc.traesite.cn/)
- Site ID：`37ric3wm347dgeuvcxc`
- Deployment ID：`dep_6b2d06ca2a0daa3a57ea08bb`
- 终态：成功，站点在线
- 可见性：所有人可见

## 发布前检查

- `node scripts/check-versions.mjs --fix`：已执行
- `npm test`：通过，292 项通过，0 项失败
- 完整 `public/` 发布包：已准备并上传
- 未创建新站点，复用现有站点

## 上传大小

显示单位使用 1024 进制换算。

| 上传类别 | 实际大小 | 限制 |
| --- | ---: | ---: |
| Server package（ZIP） | 87.23 KB | 250 MB |
| 静态资源 | 4.04 MB | 1 GB |

## 文件部署位置

| 部署部分 | 包含文件 |
| --- | --- |
| 静态资源 | `public/index.html`、CSS、JavaScript、图片与其他浏览器资源；通过 `/assets/`、`/data/`、`/lib/` 原始 URL 路径提供 |
| Server package（ZIP） | 运行时入口 `server.mjs`、`run.sh`、`build.sh`、`package.json`、`package-lock.json`、静态路由配置与部署清单 |

## 线上验收

- 对照面板：通过。页面可见“两站对照”，选择两部作品后成功生成对照表，包含收录状态、可达性、体验入口和原始证据链接。
- 首屏统计：通过读取线上页面确认实际显示 `100`、`100/100`、`0`。
- 控制台：未发现 error 或 warn；读取到 1 条普通日志 `operateTypeoperateType setConfig`。
- 关系视图：未完成复验。切换操作时浏览器桥接连续超时，因此不将该项报告为通过。
