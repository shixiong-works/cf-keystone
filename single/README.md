# 单文件版：部署出来就是一个网页

不用前端面板。一个 Worker 文件部署好，打开域名带上密码，就是订阅页：
V2rayN / Clash / sing-box 三条订阅、Telegram WebProxy 分享链接（配了才显示）、
服务状态、主机地址，点击任意条目复制。不带密码或密码错，只见普通状态页，
不漏订阅地址。

适合：只想自己用、不想维护面板的人。配置全走环境变量，改配置改变量重新部署。
要面板管理（改入口、备注、回滚、链式订阅），用 cf-keystone 后端 + 面板那条路。

## 文件

- `worker.js` —— 全部就这一个文件
- `wrangler.toml.example` —— 配置样例，复制成 `wrangler.toml` 改
- `test.mjs` —— 本地模拟请求验证（`node test.mjs`，不联网）

## 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `KEY` | 是 | 入口标识，一个 UUID，自己生成，设置后不要变 |
| `PASS` | 是 | 页面密码，打开订阅页用：`https://你的域名/?password=密码` |
| `SUB` | 否 | 订阅路径，默认用 KEY；建议填一串随机字符，订阅地址就是 `https://你的域名/SUB` |
| `NAME` | 否 | 节点名前缀，默认 ks |
| `PREF` | 否 | 入口清单，逗号分隔的优选域名/IP；留空只用主机地址一条 |
| `RELAY` | 否 | 备用线路，逗号分隔多值，支持 `{colo}` 占位符 |
| `WSPATH` | 否 | 连接路径，如 `/wsdemo`；留空任意路径可连 |
| `TG` | 否 | Telegram WebProxy 密钥；填了订阅页才显示那一行 |

## 部署方法一：Cloudflare 后台粘贴（最简单）

1. Cloudflare 后台 → Workers → 创建 Worker，名字随便起。
2. 点「编辑代码」，把 `worker.js` 全文粘进去，部署。
3. 进这个 Worker 的 Settings → Variables，逐个添加上表变量（KEY、PASS 必填）。
4. Settings → Domains & Routes 绑自己的域名（或先用 workers.dev 地址试）。
5. 浏览器打开 `https://你的域名/?password=你的密码`，看到订阅页即成功；
   不带密码打开应只见状态页。两样都对，才算部署完成。

## 部署方法二：wrangler 命令行

```bash
cp wrangler.toml.example wrangler.toml   # 改名字、域名、变量
npx wrangler deploy
```

密钥类变量（KEY、PASS、TG）也可以用 `npx wrangler secret put KEY` 逐个设置，
不写进配置文件。

## 订阅地址长什么样

- 通用（V2rayN / 小火箭等）：`https://你的域名/SUB`
- Clash：`https://你的域名/SUB/clash`
- sing-box：`https://你的域名/SUB/singbox`
- Surge：`https://你的域名/SUB/surge`

通用地址还会按客户端自报的名号自动换格式，认不出的给通用格式。

## 注意

- 页面密码和订阅路径是两道不同的门：密码管看页面，SUB 管拉订阅。两个都别用弱口令，
  也别把带密码的地址发到公开地方。
- 改入口清单、备用线路就是改 `PREF` / `RELAY` 变量再重新部署，没有面板热改。
- 本地验证：`node --check worker.js` 查语法，`node test.mjs` 跑模拟请求
  （页面、密码门、四种订阅格式、UA 自适应、404）。
