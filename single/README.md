# 单文件版（Pages）：部署出来就是一个网页

> 如果这个单文件版对你有帮助，点个 ⭐ Star 收藏一下，就是最大的感谢。

不用前端面板，也不用添加域名。一个 `_worker.js` 文件部署到 Cloudflare Pages，
自带 `*.pages.dev` 地址，打开地址后面加 /密码，就是订阅页：
V2rayN / Clash / sing-box 三条订阅、Telegram WebProxy 分享链接（配了才显示）、
服务状态、主机地址，点击任意条目复制，每条订阅旁有二维码按钮，手机扫码导入。不带密码或密码错，只见普通状态页，
不漏订阅地址。

为什么用 Pages 不用 Workers：Workers 要绑自己的域名才好用，Pages 部署完
直接给一个 `你的项目名.pages.dev` 地址，拿来就能用，少一步。

适合：只想自己用、不想维护面板的人。配置全走环境变量，改配置改变量重新部署。
要面板管理（改入口、备注、回滚、链式订阅），用 cf-keystone 后端 + 面板那条路。

## 文件

- `_worker.js` —— 全部就这一个文件（Pages 高级模式，文件名必须是 `_worker.js`）
- `wrangler.toml.example` —— 配置样例，复制成 `wrangler.toml` 改
- `test.mjs` —— 本地模拟请求验证（`node test.mjs`，不联网）

## 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `KEY` | 是 | 填一个 UUID（自己生成一串，设置后不要变） |
| `PASS` | 是 | 填你自己定的密码。打开订阅页：`https://你的项目名.pages.dev/你的密码` |
| `SUB` | 否 | 订阅路径，默认用 KEY；建议填一串随机字符，订阅地址就是 `https://你的项目名.pages.dev/SUB` |
| `NAME` | 否 | 节点名前缀，默认 ks |
| `PREF` | 否 | 入口清单，逗号分隔的优选域名/IP；不填自动从优选域名池抽 16 个域名节点 |
| `RELAY` | 否 | 备用线路（反代），不填自带三条；自己填就逗号分隔多值，支持 `{colo}` 占位符；填 `off` 关掉 |
| `WSPATH` | 否 | 连接路径，如 `/wsdemo`；留空任意路径可连 |
| `TG` | 否 | Telegram WebProxy 密钥；填了订阅页才显示那一行 |
| `GUARD` | 否 | CPU 保护开关，填 `1` 开启，默认关。开启后单条连接转满约 384KB 主动断开、客户端自动重连，防免费套餐 CPU 超限；大文件下载可能受影响，下载时不建议开 |

## 部署方法一：Cloudflare 后台上传（最简单）

1. Cloudflare 后台 → Workers 和 Pages → 创建 → Pages → 上传资产。
2. 项目名字随便起（这个名字就是你的地址：`名字.pages.dev`）。
3. 把 `_worker.js` 这一个文件拖进去上传，部署。
4. 进这个 Pages 项目的 Settings → Variables and Secrets（变量和机密），
   在 Production（生产）环境逐个添加上表变量（KEY、PASS 必填）。
5. **加完变量要重新部署一次才生效**：Deployments（部署）页找到最新一条，
   点重试部署；或者把 `_worker.js` 再上传一遍。
6. 浏览器打开 `https://你的项目名.pages.dev/你的密码`，看到订阅页即成功；
   不带密码打开应只见状态页。两样都对，才算部署完成。

不用添加域名、不用绑域名，`pages.dev` 地址直接用。想用自己的域名是可选的，
在项目 Custom domains 里加，不加不影响使用。

## 部署方法二：wrangler 命令行

```bash
cp wrangler.toml.example wrangler.toml   # 改项目名和变量
npx wrangler pages deploy .
```

密钥类变量（KEY、PASS、TG）也可以用
`npx wrangler pages secret put KEY --project-name 你的项目名` 逐个设置，
不写进配置文件。改完变量同样要重新部署一次才生效。

## 订阅地址长什么样

- 通用（V2rayN / 小火箭等）：`https://你的项目名.pages.dev/SUB`
- Clash：`https://你的项目名.pages.dev/SUB/clash`
- sing-box：`https://你的项目名.pages.dev/SUB/singbox`
- Surge：`https://你的项目名.pages.dev/SUB/surge`

通用地址还会按客户端自报的名号自动换格式，认不出的给通用格式。

## 注意

- 页面密码和订阅路径是两道不同的门：密码管看页面，SUB 管拉订阅。两个都别用弱口令，
  也别把带密码的地址发到公开地方。
- 改入口清单、备用线路就是改 `PREF` / `RELAY` 变量再重新部署，没有面板热改。
- 本地验证：`node --check _worker.js` 查语法，`node test.mjs` 跑模拟请求
  （页面、密码门、四种订阅格式、UA 自适应、404）。

---

致谢前人见[主仓致谢节](https://github.com/shixiong-works/cf-keystone#致谢前人)：我们是踩着前人的路走到这里的，后人记得你们。
