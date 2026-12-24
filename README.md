# SEE · ARCHIPELAGO

围绕公开作品构建的可验证静态快照站点。线上发布目录是 `public/`（纯静态、无后端），`dist/see-standalone.html` 是离线单文件交付物。

环境要求：Node.js `>=22`（见 `package.json` `engines`）；本地静态预览使用 Python 3。

命令执行状态约定：本文列出的命令均来自真实脚本定义或已实际运行；除特别标注「已执行」外，其余命令在本批基建改动中均**未执行**（留给后续负责人按需运行）。

## 本地运行

在仓库根目录启动本地静态服务器，直接服务 `public/` 目录：

```powershell
python -m http.server 8124 --bind 127.0.0.1 --directory public
```

浏览器打开 `http://127.0.0.1:8124/`。

- 已执行验证：本批用上述命令启动后，请求首页返回 HTTP `200`，页面标题为 `SEE · ARCHIPELAGO`，验证完成后已停止该本地进程。
- 也可用系统默认 Python 写法 `python -m http.server 8124 -d public`（等价参数写法，本批未单独运行）。
- 离线单文件方式：直接用浏览器打开已有的 `dist/see-standalone.html`（本批未重建该文件）。

## 构建与校验

下表全部来自 `package.json` 的真实 `scripts` 定义，本批均未执行：

| npm 命令 | 实际执行的脚本 | 用途说明 |
| --- | --- | --- |
| `npm run collect` | `node scripts/collect.mjs` | 采集公开赛区索引快照 |
| `npm run collect:profiles` | `node scripts/collect-profiles.mjs` | 逐站抓取首帖档案到 `public/data/profiles/` |
| `npm run profiles:audit` | `node scripts/apply-profile-fields.mjs --audit` | 档案字段体检（占位词、引文原文核对） |
| `npm run coverage` | `node scripts/coverage-report.mjs` | 生成资料卡完整度报告 |
| `npm run gaps` | `node scripts/profile-gaps.mjs` | 生成档案缺口表 |
| `npm run site:url` | `node scripts/set-site-url.mjs` | 查看或回填 `siteUrl`（会写配置与 `public/index.html`） |
| `npm run patrol` | `node scripts/patrol.mjs` | 巡检站点可达性 |
| `npm run refresh` | `node scripts/refresh.mjs` | 重新采集并刷新快照与关系数据 |
| `npm run archive` | `node scripts/archive.mjs` | 归档次快照 |
| `npm run standalone` | `node scripts/build-standalone.mjs` | 把 `public/` 打包为单文件 `dist/see-standalone.html` |
| `npm run validate` | `node scripts/validate.mjs` | 数据契约与红线口径校验 |
| `npm run snapshot` | 串联采集、档案、审计、缺口、覆盖、校验脚本 | 一键更新完整快照 |
| `npm test` | `node --test --test-concurrency=1 "tests/*.test.mjs"` | 运行全部回归测试 |

常用非 npm script 校验命令：

- `node scripts/check-versions.mjs`：只读检查静态资源版本哈希（本批未执行）。
- `node scripts/check-versions.mjs --fix`：写入并同步版本哈希（本批未执行）。
- 离线单文件体积检查（上限 1.5MB，即 `1572864` 字节；本批已执行只读检查，当前文件 `1478141` 字节，未超限）：

```bash
node -e "const fs=require('node:fs');const n=fs.statSync('dist/see-standalone.html').size;if(n>1572864){console.error('dist/see-standalone.html 体积 '+n+' 字节，超过上限 1572864 字节');process.exit(1);}console.log('dist/see-standalone.html 体积校验通过：'+n);"
```

CI（`.github/workflows/ci.yml`）门禁顺序（配置已写入，完整 CI 流程本批未执行）：

1. `npm ci`（要求仓库已提交 `package-lock.json`；当前仓库根目录尚无该文件，需后续执行 `npm install --package-lock-only` 生成并提交，该生成命令本批未执行）
2. `node scripts/check-versions.mjs`
3. `npm test`
4. `node scripts/validate.mjs`
5. `npm run profiles:audit`
6. `npm run standalone`
7. `dist/see-standalone.html` 不超过 `1572864` 字节的显式检查

## 在线部署

### Trae 部署

- 部署形态：StaticWeb，上传完整 `public/` 目录内的全部文件与目录（保证 `index.html` 位于站点根路径，`data/`、`lib/`、`assets/` 等子目录不打平、不遗漏）。
- `dist/see-standalone.html` 仅作离线演示交付物，不作为线上主站的发布内容。
- 当前已验证可正常访问的线上地址：`https://37ric3wm347dgeuvcxc.traesite.cn/`（本批实测首页返回 `200`）。对应现有 Trae Site ID：`37ric3wm347dgeuvcxc`。
- 可通过 Trae 内置部署能力重新发布完整 `public/` 到该现有站点，也可使用本机部署流程中已执行过的 bundled `trae-deploy` 子命令：`deployments create` → `deployments wait`（本批基建阶段未再次执行部署）。
- 部署后线上自检：首页 HTTP `200`、资源 404 数为 `0`、console error 为 `0`、首屏三数字为 `59 / 59-59 / 0`、岛屿图节点 `59` 个与候选边 `147` 条。

### siteUrl 回填

- 当前 `config/site.json` 的 `siteUrl` 值为 `""`（空字符串），按最新要求保持为空，不回填本机无法解析的预览域名。
- 回填前必须在外部网络验证候选地址「公网可解析 + 首页 HTTP 200 + 内容确为 SEE 站点」；任一项不通过就不写 `siteUrl`。
- `siteUrl` 为空时，页面不输出 `canonical` 与 `og:url` 绝对地址；回填后必须执行后续命令并重新发布 `public/` 才会在线上 HTML 生效。完整规则与命令见 `docs/DEPLOY.md`。

回填验证通过后需要他人执行的命令（本批全部未执行）：

1. `node scripts/check-versions.mjs --fix`
2. `npm run standalone`（执行前先确认没有其他同事正在修改 `public/` 或重建 `dist/`，避免互相覆盖）

### 回滚

以下为回滚操作说明，本批未执行回滚：

1. Trae 侧回滚：在 Trae 部署历史中选择上一个已验证成功的 Deployment 重新发布，或将上一次正常发布时的完整 `public/` 快照重新上传部署到现有站点。
2. 若是 `siteUrl` 配置写错：先将 `config/site.json` 的 `siteUrl` 恢复为已验证的正确地址或空字符串 `""`，再协调 `dist/` 写入时机，按上面清单重新执行 `node scripts/check-versions.mjs --fix` 与 `npm run standalone`（后两条命令同样未在本批执行），然后重新部署完整 `public/`。
3. 回滚后重新核对：首页 `200`、404 为 `0`、console error 为 `0`、首屏三数字 `59 / 59-59 / 0`。
