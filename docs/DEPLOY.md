# SEE 部署手册

本文面向负责部署与仓库基建的同事，说明本地预览、校验构建、Trae 在线发布、`siteUrl` 回填规则与回滚流程。

命令执行状态约定：除明确标注「已执行」的命令外，本文其余命令在本批基建改动中均**未执行**。标注「未执行」的命令请在确认工作区与 `dist/` 无并行冲突后再运行。

## 1. 当前状态与前置条件

| 项目 | 当前事实 |
| --- | --- |
| 站点形态 | 纯静态站点，无后端、无服务端运行时 |
| 线上发布内容 | 完整 `public/` 目录（StaticWeb，`index.html` 在根路径） |
| 离线单文件 | `dist/see-standalone.html`，仅作离线交付物，不替代线上完整 `public/` |
| 运行时要求 | Node.js `>=22`（见 `package.json` `engines`）；本地预览可用 Python 3 |
| `siteUrl` 当前值 | `""`（空字符串，本批保持不变） |
| 当前已验证线上地址 | `https://37ric3wm347dgeuvcxc.traesite.cn/`（本批实测首页 HTTP `200`） |
| `package-lock.json` | 当前仓库根目录不存在；CI 中的 `npm ci` 需要提交该文件后才能成功执行 |

## 2. 本地运行与构建校验

本地预览 `public/`（已执行验证，首页返回 `200` 且标题为 `SEE · ARCHIPELAGO`，服务验证后已关闭）：

```powershell
python -m http.server 8124 --bind 127.0.0.1 --directory public
```

CI 门禁顺序与 `package.json` 中的真实脚本对应关系（本批未执行完整链条）：

1. `npm ci`（未执行；需先补齐并提交 `package-lock.json`，生成命令 `npm install --package-lock-only` 同样未执行）
2. `node scripts/check-versions.mjs`（未执行；加 `--fix` 会写文件）
3. `npm test`（未执行）
4. `node scripts/validate.mjs`（未执行）
5. `npm run profiles:audit`（未执行）
6. `npm run standalone`（未执行，会重建 `dist/see-standalone.html`）
7. 单文件体积不超过 `1572864` 字节（1.5MB）的显式检查：

```bash
node -e "const fs=require('node:fs');const n=fs.statSync('dist/see-standalone.html').size;if(n>1572864){console.error('dist/see-standalone.html 体积 '+n+' 字节，超过上限 1572864 字节');process.exit(1);}console.log('dist/see-standalone.html 体积校验通过：'+n);"
```

上述体积检查命令本批已执行（只读统计文件大小，不重建 `dist/`）：当前 `dist/see-standalone.html` 为 `1478141` 字节，检查通过。注意 `scripts/build-standalone.mjs` 内部另有 `STANDALONE_MAX_BYTES` 常量定义，CI 步骤按本手册的 `1572864` 字节做独立显式校验。

## 3. Trae 在线部署流程

1. 确认本次发布的 `public/` 已与其他前端负责人对齐，没有半完成的修改。
2. 在系统临时目录新建部署源目录，将完整 `public/` 内容复制到 `<source-dir>/public/`，并写入内容为 `{}` 的 `execution.json`（不修改仓库 `public/`）。
3. 部署到现有 Trae 站点（Site ID：`37ric3wm347dgeuvcxc`）。本机历史部署流程中使用过 bundled `trae-deploy` CLI 的 `deployments create --type static-web` 与 `deployments wait` 子命令（这些子命令此前已执行过，本批基建改动中未再次执行部署）。
4. 等待 Deployment 到达终态成功（status `9`）后，做线上验收：
   - 首页 HTTP `200`；
   - 网络请求 404 数为 `0`；
   - console error 数为 `0`；
   - 首屏三数字为 `59 / 59-59 / 0`；
   - 岛屿图节点数 `59`、候选边数 `147`。

## 4. siteUrl 现状与 canonical / og:url 规则

`config/site.json` 中的 `siteUrl` 当前为 `""`。

代码现状（依据 `scripts/lib/site-meta.mjs` 的 `applySiteMeta()` 与 `scripts/build-standalone.mjs` 的 `applySiteMetaToHtml()`）：

- 当 `siteUrl` 为空字符串，或不是合法的 `http:` / `https:` 地址时，两段逻辑都会先移除页面中已有的 `<link rel="canonical">` 和 `<meta property="og:url">`，随后直接返回，不再写回——即 **canonical / og:url 不输出**。
- 此时 `og:image` 保留相对路径 `assets/og-cover.png`。
- 只有当 `siteUrl` 是非空且合法的 `http/https` URL 时，才会输出绝对地址的 `canonical` 与 `og:url`，并把 `og:image` 转为基于 `siteUrl` 的绝对地址。

## 5. 回填 siteUrl 前的公网验证门禁

### 不可直接回填的预览域名案例

曾收到的候选地址 `https://37ric3wm347dgeuvoxc.trae.site.cn/` 在本机无法解析：

- 浏览器访问报 `DNS_PROBE_FINISHED_NXDOMAIN`（已执行）；
- PowerShell `Invoke-WebRequest -UseBasicParsing -Uri 'https://37ric3wm347dgeuvoxc.trae.site.cn/'` 报「未能解析此远程名称」（已执行）；
- `Resolve-DnsName -Name '37ric3wm347dgeuvoxc.trae.site.cn'` 报 `DNS name does not exist`（已执行）；
- 同期常规外网站点可正常返回 `200`，说明是该预览域名或 `trae.site.cn` 后缀在当前网络下没有公网解析，而不是本机断网。

结论：**Trae 预览域名可能只是预览用途或对外不可达，不能直接写入 `siteUrl`。** `siteUrl` 因此保持 `""` 不变。

### 强制验证规则

回填 `siteUrl` 前，必须先在**外部网络环境**（例如切换手机热点后的外网环境、外部云主机、第三方公网检测服务）同时确认两件事：

1. **公网可解析**：域名 DNS 能正常解析出记录，不出现 `NXDOMAIN` / `DNS name does not exist`。
2. **首页 200 且内容正确**：请求首页返回 HTTP `200`，返回页面确为 SEE 站点（标题含 `SEE`、首屏数据正常）。

验证不通过就不写 `siteUrl`，`config/site.json` 的 `siteUrl` 继续保持 `""`。

参考验证命令：

- `Resolve-DnsName -Name '<候选域名>'`（本机已对两个候选域名执行过：预览域名失败，`37ric3wm347dgeuvcxc.traesite.cn` 解析成功；在外部网络上的复测未执行）。
- `Invoke-WebRequest -UseBasicParsing -Uri '<候选URL>'`（本机已对 `https://37ric3wm347dgeuvcxc.traesite.cn/` 执行过，返回 `200`；对外部候选地址的验证未执行）。
- 外部 Linux 机器可用 `curl -fsSI https://<候选域名>/`（模板命令，本批未执行）。

## 6. 回填 siteUrl 后必须做的事

只有第 5 节的外部网络验证通过后，才允许进入本步骤。

1. 写入 `config/site.json` 的 `siteUrl`（保持其他字段不变、JSON 合法，路径尾斜杠保留，例如 `https://example.com/`）：
   - 方式 A：手动编辑 `config/site.json` 的 `siteUrl` 字段，再自行维护 `public/index.html` 的分享 meta；
   - 方式 B（未执行）：`node scripts/set-site-url.mjs <已验证URL>`（若 `siteUrl` 已有非空值，脚本要求加 `--force` 才覆盖）。注意该脚本除了写 `config/site.json`，还会同步改写 `public/index.html` 的 `canonical`、`og:url` 与 `og:image`。
2. 同步资源版本哈希（未执行）：
   `node scripts/check-versions.mjs --fix`
3. 重新生成离线单文件（未执行）：
   `npm run standalone`
   - 执行前确认没有其他同事正在修改 `public/` 或构建 `dist/`，避免并行覆盖 `dist/see-standalone.html`。
4. 回归与契约校验（未执行）：
   `npm test` 与 `node scripts/validate.mjs`
5. 重新部署完整 `public/` 到现有 Trae 站点（本批未执行）：
   - 原因：`siteUrl` 本身不被前端脚本运行时读取，但第 1 步写入 `public/index.html` 的 `canonical` / `og:url` 必须重新发布完整 `public/` 才会在线上的 HTML 里出现。
   - 发布后再按第 3 节的线上验收项核对一遍。

给后续负责人的最简命令清单（回填前先做第 5 节验证；以下命令本轮全部未执行）：

```bash
# 1. 回填 siteUrl（手动改 config/site.json，或在需要时运行下面脚本）
# node scripts/set-site-url.mjs <已验证的公网URL>

# 2. 同步版本哈希
node scripts/check-versions.mjs --fix

# 3. 重建离线单文件（先确认无人并行改 public/ 或 dist/）
npm run standalone
```

完成以上三步后，再部署更新后的完整 `public/` 并做线上自检。

## 7. GitHub Actions 工作流说明

### ci.yml

- 触发条件：`push` 到 `main`、`pull_request`、手动 `workflow_dispatch`。
- 顺序：`npm ci` → `node scripts/check-versions.mjs` → `npm test` → `node scripts/validate.mjs` → `npm run profiles:audit` → `npm run standalone` → 体积不超过 `1572864` 字节检查。
- 注意：`npm ci` 依赖仓库中的 `package-lock.json`，目前仓库尚无该文件，需补齐提交后 CI 才能完整跑通。

### daily-snapshot.yml

- 触发 cron：`17 19 * * *`，即 UTC 每天 `19:17`，对应北京时间次日 `03:17`（UTC+8），与 workflow 顶部注释一致；同时支持手动 `workflow_dispatch`。
- 实际任务链：采集索引 → 采集档案 → 档案体检 → 覆盖报告 → 缺口表 → 数据契约 → 测试 → 归档 → 打包单文件 → 提交回仓库 → 上传产物 → 发布 GitHub Pages → 用 GitHub Pages 的 `page_url` 回填 `siteUrl`。
- `siteUrl` 为空告警：在快照任务前段通过 `node -e` 读取 `config/site.json`，为空时输出 `::warning`，进程退出码为 `0`，只告警不失败。
- 产物保留 `dist` 且不覆盖旧版本：
  - `upload-artifact@v4` 的 artifact 名是 `see-snapshot-${{ github.run_id }}`，每次运行名称唯一，历史运行产物不会被新运行覆盖；
  - 额外复制一份 `snapshot-artifacts/dist/see-standalone-${GITHUB_RUN_ID}.html` 一起打包进 artifact（该目录不加入 git 提交列表），artifact 内同时保留当前 `dist/see-standalone.html` 和带 `run_id` 的版本副本；
  - 产物保留期 `30` 天。
- `publish` 任务中的 `node scripts/set-site-url.mjs "${{ steps.deployment.outputs.page_url }}"`（本批未修改该行为）会把 GitHub Pages 地址作为候选回填 `siteUrl`（仅在 `siteUrl` 为空时写入，已有非空值时不会静默覆盖）。如果正式对外站点是 Trae 域名而不是 GitHub Pages，请在首次自动回填前确认这个来源符合预期，或手动按第 5、6 节流程维护正式 `siteUrl`。

## 8. 回滚

以下均为操作步骤说明，本批未执行回滚：

1. 线上代码/页面回滚：在 Trae 的 Deployment 历史中找到最近一次已验证正常的版本，重新发布该历史版本；或将当时留存的完整 `public/` 快照重新上传到现有站点。回滚后检查首页 `200`、404 为 `0`、console error 为 `0`、首屏三数字 `59 / 59-59 / 0`。
2. `siteUrl` 配置回滚：如果回填后外部访问异常或地址填错，把 `config/site.json` 的 `siteUrl` 改回正确的公网地址或恢复为 `""`，再在与他人协调后执行 `node scripts/check-versions.mjs --fix` 和 `npm run standalone`（这两条命令本批未执行），随后重新部署完整 `public/`。恢复为空字符串时，页面会按第 4 节规则不再输出 `canonical` 与 `og:url`。
