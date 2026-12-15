# cf-keystone · 拾雄

拾雄的自用 Cloudflare Workers 转发微内核，配套本地部署工具和前端面板。代码全公开，每一行都知道在干什么。

- 拾雄导航：https://shixiong.is-a.si
- shixiong手记：https://github.com/shixiong-works/shixiong-blog
- GitHub：https://github.com/shixiong-works

> **不想装面板？看 [single 单文件版](single/)**：不用面板、不用 KV、不用添加域名，一个 `_worker.js` 部署到 Cloudflare Pages 就是订阅页，自带 `pages.dev` 地址，带密码打开就能拿订阅。适合只想快速起一个节点的人；要在线改配置、批量管优选地址，再用下面的完整版 + 前端面板。

## 为什么再造一个

市面上的同类项目功能多，但有三个我们受不了的点：

1. 网页一键部署要把 Cloudflare API Token 交给别人的服务器，等于把整个账号的钥匙给出去；
2. 自动优选、自动换 IP，出口跳来跳去，很多网站要二次连接；
3. 代码是黑箱，出了问题不知道从哪查。

cf-keystone 的取舍正好反过来：

- **本地一键部署工具（已完成，真机演练通过）**：Windows 本地程序，九步自动部署——填 Token、验账号、查域名、建 KV、种子配置、上传 Worker、绑子域名、健康检查、本地清单；Token 只存在自己电脑上（加密保存）、只发给 Cloudflare 官方接口，不出机、不经任何第三方服务器；也可以全手动部署；部署完成订阅一次性下发，随机抽 10 个优选域名、预填备用线路，不用再手工拼节点；
- **配置分工**：环境变量只放入口标识（一经设置不再变更）；其余运行配置全部存放在 KV 里，改配置不用重新部署代码；
- **优选地址自己掌控**，用自己测过好用的，不自动乱跳，出口稳；
- **代码极简**，一个文件就是全部内核，出问题能自己看懂。

## 功能（v4 内核 + 本地部署工具 + 前端面板）

- VLESS over WebSocket + TLS（Cloudflare 终止），支持 WebSocket early data
- 运行配置存 KV：入口路径、优选地址、节点名、备用线路、订阅路径，都可在线修改、立即生效
- 内置订阅生成：访问 `/<订阅路径>` 得到 base64 订阅（v2rayNG / Shadowrocket / sing-box 等通用格式），另支持 Clash / sing-box / Surge 格式；节点名可带备注（entryNotes）
- **前端面板**（独立仓 cf-keystone-panel）：在线改优选地址/备注/备用线路，批量导入，随机优选域名至少 10 个，保存有提示并延迟复读确认；订阅二维码在面板本地生成、不经第三方接口（订阅链接含钥匙，绝不外发）
- 备用线路（可选）：直连回程无数据时自动改走备用线路重连，支持多值、支持 `{colo}` 占位符
- 根路径 `/` 是普通状态页，`/health` 返回健康检查 JSON，不暴露服务信息
- 仅 TCP；UDP 在后续版本考虑（客户端请使用远程 DNS / DoH）

## 部署

### 单文件版（不用面板）

见 [`single/`](single/)：Pages 版，一个 `_worker.js` 就是全部，不用添加域名，部署完自带 `pages.dev` 地址，打开就是订阅页，填对密码显示 V2rayN / Clash / sing-box 订阅，不用面板、不用 KV，配置全走环境变量。部署方法和变量表都在 [`single/README.md`](single/README.md)。

### 本地一键部署（推荐，已完成）

运行本地部署工具，按九步走：填 Cloudflare API Token（工具内附十步大白话获取教程）→ 验证 → 选账号 → 查域名 → 建 KV → 种子配置（随机 10 个优选域名 + 预填备用线路）→ 上传 Worker → 绑子域名 → 健康检查。完成后订阅一次性下发，导入客户端即可；订阅路径在本地清单里可显示找回。

### 手动部署（约 5 分钟）

1. **建 KV**：Cloudflare 控制台 → 存储和数据库 → KV → 创建命名空间，名字随意（如 `keystone-config`）。
2. **建 Worker**：Workers 和 Pages → 创建 Worker，随便起个名；把 `src/worker.js` 的全部内容粘贴进在线编辑器，保存并部署。
3. **设入口标识**：Worker → 设置 → 变量和机密 → 添加环境变量：
   - `KEY`：必填，自己生成一个 UUID（可用任意在线工具或 `uuidgen`）。它就是入口钥匙，设置后不要再改。
4. **绑 KV**：Worker → 设置 → 绑定 → 添加 KV 命名空间绑定，**变量名必须填 `KV`**，命名空间选第 1 步建的那个。
5. **写运行配置**：回到 KV 命名空间 → KV 对 → 添加键 `config`，值是一段 JSON：

   ```json
   {
     "wsPath": "/ws",
     "prefIps": "",
     "subName": "node",
     "relay": "",
     "subPath": "sub"
   }
   ```

   | 字段 | 说明 |
   | --- | --- |
   | `wsPath` | 入口路径。客户端连接的 path 要填同一个；留空则任意路径都可连接（不推荐） |
   | `prefIps` | 优选地址，逗号分隔，生成订阅时每个地址出一条节点；留空则只用你访问订阅的域名本身 |
   | `subName` | 节点名前缀 |
   | `relay` | 备用线路，逗号分隔，可留空；支持 `host`、`host:port`、`[ipv6]:port`，及 `{colo}` 占位符 |
   | `subPath` | 订阅路径；留空则用 `KEY` 本身作订阅路径 |

6. （推荐）**绑自己的域名**：Worker → 设置 → 域和路由 → 添加自定义域。没有域名用 `*.workers.dev` 也能跑，但国内直连体验一般。
7. **订阅地址**就是 `https://<你的域名>/<subPath>`，导入客户端即可。

之后改任何运行配置，只改 KV 里 `config` 的值，立即生效，不用重新部署。改之前先把旧值另存一份到键 `config_prev`，出问题把旧值粘回 `config` 就是回滚。

命令行部署也可以：仓库里有 `wrangler.toml.example`，复制成 `wrangler.toml`，按里面的注释先建好 KV 并填入 id，再 `npx wrangler deploy`。这条路同样不需要把 Token 交给任何第三方程序，wrangler 登录走 Cloudflare 官方授权。

## 安全说明

- `KEY` 就是密码，泄露了就换一个（改环境变量 + 相应更新客户端配置）；
- 订阅地址 `/<subPath>` 谁拿到谁能用，别外传；`subPath` 设得长一点、随机一点；
- 走备用线路时，备用线路的运营者能看到目标地址与流量元数据（TLS 正文仍是端到端加密），用谁的线路是部署者自己的决定；
- 本项目仅供个人自用与学习交流，请遵守当地法律法规和 Cloudflare 服务条款。

## 路线图

- Trojan 支持
- 多入口标识（不同设备分开）
- UDP / DNS 转发评估

## 许可

MIT
