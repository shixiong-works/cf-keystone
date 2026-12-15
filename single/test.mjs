// 本地模拟请求验证：把 cloudflare:sockets 换成本地桩，其余原样跑 _worker.js
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
let src = readFileSync(join(dir, '_worker.js'), 'utf8');
src = src.replace(
  "import { connect } from 'cloudflare:sockets';",
  'const connect = () => { throw new Error("local stub"); };'
);
const tmp = join(dir, '.pages-test-build.mjs');
writeFileSync(tmp, src);
const worker = (await import(tmp)).default;

const env = {
  KEY: '11111111-2222-4333-8444-555555555555',
  PASS: 'testpass',
  SUB: 'mysubpath',
  NAME: 'demo',
  PREF: 'pages.dev,www.shopify.com',
  RELAY: '',
  WSPATH: '/wsdemo',
  TG: '0123456789abcdef0123456789abcdef',
};
const get = (path, headers = {}) =>
  worker.fetch(new Request('https://demo.example.com' + path, { headers }), env);

let fails = 0;
const check = (name, cond) => {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
  if (!cond) fails++;
};

// 无密码 / 错密码：只见状态页，不漏订阅
let body = await (await get('/')).text();
check('无密码状态页', body.includes('服务状态') && !body.includes('mysubpath') && !body.includes('订阅与分享'));
body = await (await get('/wrong')).text();
check('错密码 404', (await get('/wrong')).status === 404);
check('旧 ?password= 不再开门', !(await (await get('/?password=testpass')).text()).includes('订阅与分享'));

// 对密码：订阅页四行齐全
body = await (await get('/testpass')).text();
for (const want of ['订阅与分享', 'V2rayN 订阅', 'Clash 订阅', 'sing-box 订阅',
  'Telegram WebProxy 分享链接', '运行中', 'demo.example.com',
  'https://demo.example.com/mysubpath', 'https://demo.example.com/mysubpath/clash',
  'https://demo.example.com/mysubpath/singbox', 't.me/webproxy?server=demo.example.com']) {
  check('订阅页含 ' + want, body.includes(want));
}
check('订阅页含二维码按钮与本地编码器', body.includes('二维码') && body.includes('qrEncodeText') && body.includes('qrcanvas'));

// 通用订阅：base64 两节点
body = await (await get('/mysubpath')).text();
const decoded = Buffer.from(body, 'base64').toString();
check('通用订阅两节点', decoded.split('\n').length === 2 && decoded.includes('@pages.dev:443') && decoded.includes('sni=demo.example.com'));

// Clash / sing-box / Surge 格式
body = await (await get('/mysubpath/clash')).text();
check('Clash YAML', body.includes('proxies:') && body.includes('server: pages.dev') && body.includes('ws-opts:'));
body = await (await get('/mysubpath/singbox')).text();
const sb = JSON.parse(body);
check('sing-box JSON', sb.outbounds.length === 4 && sb.outbounds[0].server === 'pages.dev');
body = await (await get('/mysubpath/surge')).text();
check('Surge 段', body.includes('= select,') && body.includes('ws=true'));

// UA 自适应
body = await (await get('/mysubpath', { 'user-agent': 'clash-verge/1.0' })).text();
check('UA clash 自适应', body.includes('proxies:'));

// 健康口与 404
check('health', (await (await get('/health')).text()) === '{"ok":true}');
check('未知路径 404', (await get('/nope')).status === 404);
check('订阅下未知后缀 404', (await get('/mysubpath/evil')).status === 404);

// 没配 TG 时不显示那一行
const env2 = { ...env, TG: '' };
body = await (await worker.fetch(new Request('https://demo.example.com/testpass'), env2)).text();
check('无 TG 不显示 WebProxy 行', !body.includes('WebProxy'));

// PREF 不填：自动抽 16 个域名节点，且同一部署稳定
const env3 = { ...env, PREF: '' };
const sub1 = Buffer.from(await (await worker.fetch(new Request('https://demo.example.com/mysubpath'), env3)).text(), 'base64').toString();
const sub2 = Buffer.from(await (await worker.fetch(new Request('https://demo.example.com/mysubpath'), env3)).text(), 'base64').toString();
check('默认 16 个域名节点', sub1.split('\n').length === 16);
check('16 节点同部署稳定', sub1 === sub2);
const sb3 = JSON.parse(await (await worker.fetch(new Request('https://demo.example.com/mysubpath/singbox'), env3)).text());
check('sing-box 默认 16 节点', sb3.outbounds.length === 18);

console.log(fails === 0 ? 'ALL PASS' : fails + ' FAILURES');
process.exit(fails ? 1 : 0);
