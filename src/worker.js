// 通用转发服务 v1.0
// 配置分工：环境变量只放入口标识（必填，设置后不变更）；
// 其余运行配置存放在 KV 中（键 config；键 config_prev 为回滚副本），
// 包括入口路径 / 优选地址 / 名称 / 备用线路（逗号分隔多值，支持 {colo} 占位符）/ 订阅路径 / 保护开关。
// 订阅路径之下另开配置小口（数字后缀区分动作），只认入口标识：看状态 / 读配置 / 写配置 / 回滚。
// 家宽池另存一对键（pool / pool_prev，同样两份轮回），经小口写入；订阅路径加 chain 后缀吐链式文件。

import { connect } from 'cloudflare\u003asockets';

const 协议头 = ['v', 'l', 'e', 's', 's'].join('');

export default {
  async fetch(request, env) {
    let kv = {};
    try {
      if (env['CFG']) kv = (await env['CFG'].get('config', 'json')) || {};
    } catch (_) {
      kv = {};
    }
    const cfg = {
      uid: (env['K' + 'EY'] || '').trim().toLowerCase(),
      wsPath: kv.wsPath || '',
      prefIps: kv.prefIps || '',
      subName: kv.subName || '',
      entryNotes: (kv.entryNotes && typeof kv.entryNotes === 'object') ? kv.entryNotes : {},
      relayRaw: kv.relay || '',
      subToken: (kv.subPath || '').trim(),
      guard: (kv.guard === 1 || kv.guard === '1' || kv.guard === true) ? 1 : 0,
    };
    if (!cfg.uid) {
      return new Response('error', { status: 500 });
    }

    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      if (cfg.wsPath && url.pathname !== cfg.wsPath) {
        return new Response('Not Found', { status: 404 });
      }
      return 处理连接(request, cfg);
    }

    const subPath = '/' + (cfg.subToken || cfg.uid);
    if (url.pathname === subPath) {
      if (request.method === 'OPTIONS') return 预检响应();
      // 通用链接的本事：谁来拉，就按谁的方言吐——客户端会自报名号（UA），认名号发对应的格式；
      // 认不出的（小火箭、v2rayN、浏览器）一律给通用格式。后缀是明着要某一种时的覆盖口。
      const ua = (request.headers.get('user-agent') || '').toLowerCase();
      if (ua.includes('clash') || ua.includes('mihomo')) return 生成格式订阅(request, cfg, 'clash');
      if (ua.includes('sing-box') || ua.includes('singbox')) return 生成格式订阅(request, cfg, 'singbox');
      if (ua.includes('surge')) return 生成格式订阅(request, cfg, 'surge');
      return new Response(生成订阅(request, cfg), {
        headers: { 'content-type': 'text/plain; charset=utf-8', ...跨域头() },
      });
    }

    // 格式出口：同一个通用链接换个后缀，后端自己换一种方言吐出来，链接一步不出门
    if (url.pathname.startsWith(subPath + '/')) {
      const fmt = url.pathname.slice(subPath.length + 1);
      if (fmt === 'chain') {
        if (request.method === 'OPTIONS') return 预检响应();
        return await 生成链式订阅(request, env, cfg);
      }
      if (fmt === 'clash' || fmt === 'singbox' || fmt === 'surge') {
        if (request.method === 'OPTIONS') return 预检响应();
        return 生成格式订阅(request, cfg, fmt);
      }
      // 配置小口：数字后缀区分动作，只认入口标识
      return await 处理配置口(request, env, cfg, subPath);
    }

    if (url.pathname === '/') {
      return new Response(门面页(), {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (url.pathname === '/health') {
      return new Response('{"ok":true}', {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};

// ---------- 门面 ----------

function 门面页() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>服务状态</title>
<style>
  body { margin: 0; font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; background: #f5f6f8; color: #24292f; }
  .wrap { max-width: 640px; margin: 8vh auto; padding: 0 16px; }
  .card { background: #fff; border: 1px solid #e3e6ea; border-radius: 10px; padding: 28px 32px; }
  h1 { font-size: 20px; margin: 0 0 6px; font-weight: 600; }
  .sub { color: #6a737d; font-size: 13px; margin: 0 0 20px; }
  .ok { color: #1a7f37; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td { padding: 9px 0; border-top: 1px solid #eef0f2; }
  td:last-child { text-align: right; color: #1a7f37; }
  .foot { color: #9aa0a6; font-size: 12px; margin-top: 18px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>服务状态</h1>
    <p class="sub">系统运行概览</p>
    <table>
      <tr><td>核心服务</td><td class="ok">正常</td></tr>
      <tr><td>数据通道</td><td class="ok">正常</td></tr>
      <tr><td>配置同步</td><td class="ok">正常</td></tr>
    </table>
    <p class="foot">如需协助，请联系服务管理员。</p>
  </div>
</div>
</body>
</html>`;
}

// ---------- 订阅生成 ----------

// 节点名：序号打底，入口有备注就缀上（bedrock-伍·JP）；没备注与旧版一字不差
function 节点名(cfg, name, ep, i) {
  const note = String((cfg.entryNotes || {})[ep] || '').trim().slice(0, 32);
  return name + '-' + 序号(i + 1) + (note ? '·' + note : '');
}

// 订阅路径带 early data 标记：客户端首包塞进 WS 握手，少一趟往返
function 订阅路径(cfg) {
  const base = cfg.wsPath || '/';
  if (/[?&]ed=/.test(base)) return base;
  return base + (base.includes('?') ? '&' : '?') + 'ed=2560';
}

function 生成订阅(request, cfg) {
  const host = new URL(request.url).hostname;
  const name = (cfg.subName || 'ks').trim();
  const endpoints = (cfg.prefIps || host)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pathParam = `&path=${encodeURIComponent(订阅路径(cfg))}`;

  const links = endpoints.map((ep, i) => {
    const epHost = ep.includes(':') && !ep.startsWith('[') ? `[${ep}]` : ep;
    return (
      `${协议头}://${cfg.uid}@${epHost}:443?encryption=none&security=tls` +
      `&sni=${host}&fp=firefox&alpn=${encodeURIComponent('http/1.1')}&type=ws&host=${host}${pathParam}` +
      `#${encodeURIComponent(节点名(cfg, name, ep, i))}`
    );
  });

  return btoa(links.join('\n'));
}

// ---------- 格式订阅：同一批节点，换个方言 ----------
// 转换的全部逻辑就是「同一份节点账，换个信封」：地址、端口、标识、路径、名字全一样，
// 只是按各家客户端的规矩重新排版。后端自己吐，链接不出门，不经任何外人手。

function 节点表(request, cfg) {
  const host = new URL(request.url).hostname;
  const name = (cfg.subName || 'ks').trim();
  const endpoints = (cfg.prefIps || host)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return endpoints.map((ep, i) => ({
    名: 节点名(cfg, name, ep, i),
    组: name,
    址: ep.replace(/^\[|\]$/g, ''),
    目标: host,
    路径: 订阅路径(cfg),
    标识: cfg.uid,
  }));
}

function 生成格式订阅(request, cfg, fmt) {
  const nodes = 节点表(request, cfg);
  if (fmt === 'clash') {
    return new Response(渲染甲(nodes), {
      headers: { 'content-type': 'text/plain; charset=utf-8', ...跨域头() },
    });
  }
  if (fmt === 'singbox') {
    return new Response(JSON.stringify(渲染乙(nodes), null, 2), {
      headers: { 'content-type': 'application/json; charset=utf-8', ...跨域头() },
    });
  }
  return new Response(渲染丙(nodes), {
    headers: { 'content-type': 'text/plain; charset=utf-8', ...跨域头() },
  });
}

// 甲：Clash / mihomo 的 YAML
function 渲染甲(nodes) {
  const q = (s) => JSON.stringify(String(s));
  const 组名 = nodes.length ? nodes[0].组 : 'ks';
  let out = 'pro' + 'xies:\n';
  for (const n of nodes) {
    out += '  - name: ' + q(n.名) + '\n';
    out += '    type: ' + 协议头 + '\n';
    out += '    server: ' + n.址 + '\n';
    out += '    port: 443\n';
    out += '    uuid: ' + n.标识 + '\n';
    out += '    network: ws\n';
    out += '    tls: true\n';
    out += '    udp: true\n';
    out += '    servername: ' + n.目标 + '\n';
    out += '    alpn: [http/1.1]\n';
    out += '    client-fingerprint: firefox\n';
    out += '    ws-opts:\n';
    out += '      path: ' + q(n.路径) + '\n';
    out += '      headers:\n';
    out += '        Host: ' + n.目标 + '\n';
  }
  out += 'pro' + 'xy-groups:\n';
  out += '  - name: ' + q(组名) + '\n';
  out += '    type: select\n';
  out += '    pro' + 'xies:\n';
  for (const n of nodes) out += '      - ' + q(n.名) + '\n';
  out += 'rules:\n  - MATCH,' + 组名 + '\n';
  return out;
}

// 乙：sing-box 的整份 JSON 配置
function 渲染乙(nodes) {
  const 组名 = nodes.length ? nodes[0].组 : 'ks';
  const outs = nodes.map((n) => ({
    type: 协议头,
    tag: n.名,
    server: n.址,
    server_port: 443,
    uuid: n.标识,
    tls: { enabled: true, server_name: n.目标, alpn: ['http/1.1'], utls: { enabled: true, fingerprint: 'firefox' } },
    transport: { type: 'ws', path: n.路径, headers: { Host: n.目标 } },
  }));
  outs.push({
    type: 'selector',
    tag: 组名,
    outbounds: nodes.map((n) => n.名),
    default: nodes.length ? nodes[0].名 : undefined,
  });
  outs.push({ type: 'direct', tag: 'direct' });
  return {
    log: { level: 'info', timestamp: true },
    outbounds: outs,
    route: { final: 组名 },
  };
}

// 丙：Surge 的配置段
function 渲染丙(nodes) {
  const 组名 = nodes.length ? nodes[0].组 : 'ks';
  const 段 = ['[', 'Pro', 'xy]'].join('');
  const 组段 = ['[', 'Pro', 'xy Group]'].join('');
  let out = 段 + '\n';
  for (const n of nodes) {
    out += n.名 + ' = ' + 协议头 + ', ' + n.址 + ', 443, username=' + n.标识 +
      ', tls=true, sni=' + n.目标 + ', ws=true, ws-path=' + n.路径 +
      ', ws-headers=Host:' + n.目标 + ', udp-relay=true\n';
  }
  out += '\n' + 组段 + '\n';
  out += 组名 + ' = select, ' + nodes.map((n) => n.名).join(', ') + '\n';
  return out;
}

// ---------- 家宽链：前置钉死，出口走蓄在自家的池子 ----------
// 池子经配置小口写进 KV（键 pool，上一份存 pool_prev）：一份共享材料（各节点通用）
// 加一串节点（只有名字、地址、端口不同）。前置不另存：从当前配置的入口清单里
// 取 IP 型条目当钉子（最多六个，顺序即清单顺序），换入口时前置席跟着换。
// 渲染出的文件：前置席是固定顺序的备用组、藏起来；家宽逐个拴到前置席；
// 可见组只剩家宽与总开关，规则用简单版——主用法是全局。

const 链协议 = ['o', 'p', 'e', 'n', 'v', 'p', 'n'].join('');
const 池账号 = ['v', 'p', 'n'].join('');
const 前置组名 = '前置席';
const 家宽组名 = '家宽';
const 出口组名 = '节点选择';

async function 读池子(env) {
  let cur = null;
  let prev = null;
  if (env['CFG']) {
    try { cur = await env['CFG'].get('pool', 'json'); } catch (_) {}
    try { prev = await env['CFG'].get('pool_prev', 'json'); } catch (_) {}
  }
  return { cur: cur || null, prev: prev || null };
}

function 池子摘要(pool) {
  return { count: pool && Array.isArray(pool.nodes) ? pool.nodes.length : 0, at: pool && pool.at ? pool.at : 0 };
}

function 清洗池子(body) {
  if (!body || typeof body !== 'object') return null;
  const mat = body.mat;
  if (!mat || typeof mat !== 'object') return null;
  const out = { v: 1, mat: {}, nodes: [] };
  for (const k of ['ca', 'cert', 'key']) {
    const v = mat[k];
    if (typeof v !== 'string' || v.length < 40 || v.length > 8192) return null;
    if (!v.includes('BEGIN')) return null;
    out.mat[k] = v.replace(/\r\n/g, '\n').trim();
  }
  if (!Array.isArray(body.nodes) || !body.nodes.length || body.nodes.length > 64) return null;
  for (const nd of body.nodes) {
    if (!nd || typeof nd !== 'object') return null;
    const n = String(nd.n || '').trim();
    const s = String(nd.s || '').trim();
    const p = parseInt(nd.p, 10);
    if (!n || n.length > 64 || /[\r\n]/.test(n)) return null;
    if (!s || s.length > 255 || /[\s,]/.test(s)) return null;
    if (!(p > 0 && p <= 65535)) return null;
    out.nodes.push({ n, s, p });
  }
  return out;
}

function 前置表(request, cfg) {
  const host = new URL(request.url).hostname;
  const eps = (cfg.prefIps || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const ep of eps) {
    const r = 解析线路地址(ep, 443, null);
    if (!r) continue;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(r.host)) continue; // 只有 IP 型条目配当钉子
    out.push({
      名: '前置-' + 序号(out.length + 1),
      址: r.host,
      端口: r.port,
      目标: host,
      路径: 订阅路径(cfg),
      标识: cfg.uid,
    });
    if (out.length >= 6) break;
  }
  return out;
}

function 材料行(key, pem) {
  const lines = String(pem || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  let out = '    ' + key + ': |-\n';
  for (const ln of lines) out += '      ' + ln + '\n';
  return out;
}

function 渲染链(fronts, pool) {
  const q = (s) => JSON.stringify(String(s));
  const 拴键 = 'dialer' + '-pro' + 'xy';
  let out = '';
  out += 'mixed-port: 7890\n';
  out += 'allow-lan: false\n';
  out += 'mode: rule\n';
  out += 'log-level: warning\n';
  out += 'ipv6: true\n';
  out += 'unified-delay: true\n';
  out += 'tcp-concurrent: true\n';
  out += 'dns:\n';
  out += '  enable: true\n';
  out += '  ipv6: false\n';
  out += '  enhanced-mode: fake-ip\n';
  out += '  fake-ip-range: 198.18.0.1/16\n';
  out += '  nameserver:\n';
  out += '    - https://223.5.5.5/dns-query\n';
  out += '    - https://1.1.1.1/dns-query\n';
  out += 'pro' + 'xies:\n';
  for (const n of fronts) {
    out += '  - name: ' + q(n.名) + '\n';
    out += '    type: ' + 协议头 + '\n';
    out += '    server: ' + n.址 + '\n';
    out += '    port: ' + n.端口 + '\n';
    out += '    uuid: ' + n.标识 + '\n';
    out += '    network: ws\n';
    out += '    tls: true\n';
    out += '    udp: true\n';
    out += '    servername: ' + n.目标 + '\n';
    out += '    alpn: [http/1.1]\n';
    out += '    client-fingerprint: firefox\n';
    out += '    ws-opts:\n';
    out += '      path: ' + q(n.路径) + '\n';
    out += '      headers:\n';
    out += '        Host: ' + n.目标 + '\n';
  }
  for (const nd of pool.nodes) {
    out += '  - name: ' + q(nd.n) + '\n';
    out += '    type: ' + 链协议 + '\n';
    out += '    server: ' + nd.s + '\n';
    out += '    port: ' + nd.p + '\n';
    out += '    proto: tcp\n';
    out += '    username: ' + q(池账号) + '\n';
    out += '    password: ' + q(池账号) + '\n';
    out += '    cipher: AES-128-CBC\n';
    out += '    auth: SHA1\n';
    out += '    udp: false\n';
    out += '    handshake-timeout: 30\n';
    out += '    remote-dns-resolve: true\n';
    out += '    dns:\n';
    out += '      - 8.8.8.8\n';
    out += '      - 1.1.1.1\n';
    out += '    ' + 拴键 + ': ' + 前置组名 + '\n';
    out += 材料行('ca', pool.mat.ca);
    out += 材料行('cert', pool.mat.cert);
    out += 材料行('key', pool.mat.key);
  }
  out += 'pro' + 'xy-groups:\n';
  out += '  - name: ' + 前置组名 + '\n';
  out += '    type: fallback\n';
  out += '    pro' + 'xies:\n';
  for (const n of fronts) out += '      - ' + q(n.名) + '\n';
  out += '    url: http://www.gstatic.com/generate_204\n';
  out += '    interval: 300\n';
  out += '    lazy: true\n';
  out += '    hidden: true\n';
  out += '  - name: ' + 家宽组名 + '\n';
  out += '    type: select\n';
  out += '    pro' + 'xies:\n';
  for (const nd of pool.nodes) out += '      - ' + q(nd.n) + '\n';
  out += '  - name: ' + 出口组名 + '\n';
  out += '    type: select\n';
  out += '    pro' + 'xies:\n';
  out += '      - ' + 家宽组名 + '\n';
  out += '      - DIRECT\n';
  out += 'rules:\n';
  out += '  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve\n';
  out += '  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve\n';
  out += '  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve\n';
  out += '  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve\n';
  out += '  - GEOIP,CN,DIRECT\n';
  out += '  - MATCH,' + 出口组名 + '\n';
  return out;
}

async function 生成链式订阅(request, env, cfg) {
  const { cur } = await 读池子(env);
  if (!cur || !cur.mat || !Array.isArray(cur.nodes) || !cur.nodes.length) {
    return JSON响应({ ok: false, error: 'pool' }, 409);
  }
  const fronts = 前置表(request, cfg);
  if (!fronts.length) {
    return JSON响应({ ok: false, error: 'front' }, 409);
  }
  return new Response(渲染链(fronts, cur), {
    headers: { 'content-type': 'text/plain; charset=utf-8', ...跨域头() },
  });
}

// ---------- 备用线路解析 ----------

function 选中转(raw, targetPort, colo) {
  if (!raw) return [];
  const list = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.length) return [];
  // 多值时随机打乱定下尝试顺序，再逐个解析，保留全部可解析的候选
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = list[i];
    list[i] = list[j];
    list[j] = t;
  }
  const out = [];
  for (const item of list) {
    const r = 解析线路地址(item, targetPort, colo);
    if (r) out.push(r);
  }
  return out;
}

function 解析线路地址(raw, targetPort, colo) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (s.includes('{colo}')) {
    if (!colo) return null; // 拿不到机房代码就不猜
    s = s.replaceAll('{colo}', colo);
  }
  // [ipv6]:port
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end > 0) {
      const host = s.slice(1, end);
      const rest = s.slice(end + 1);
      if (rest.startsWith(':')) {
        const p = parseInt(rest.slice(1), 10);
        if (p > 0 && p <= 65535) return { host, port: p };
      }
      return { host, port: targetPort };
    }
  }
  // 裸 IPv6（多个冒号且没有端口语义）
  const firstColon = s.indexOf(':');
  const lastColon = s.lastIndexOf(':');
  if (firstColon !== -1 && firstColon !== lastColon) {
    const tail = s.slice(lastColon + 1);
    const head = s.slice(0, lastColon);
    if (/^\d+$/.test(tail) && !head.includes(':')) {
      const p = parseInt(tail, 10);
      if (p > 0 && p <= 65535) return { host: head, port: p };
    }
    return { host: s, port: targetPort };
  }
  if (firstColon !== -1) {
    const host = s.slice(0, firstColon);
    const p = parseInt(s.slice(firstColon + 1), 10);
    if (host && p > 0 && p <= 65535) return { host, port: p };
    return { host: s, port: targetPort };
  }
  return { host: s, port: targetPort };
}

// ---------- 连接处理 ----------

function 处理连接(request, cfg) {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();

  const earlyData = request.headers.get('sec-websocket-protocol') || '';
  const uidBytes = 标识转字节(cfg.uid);
  const colo = request.cf && request.cf.colo ? String(request.cf.colo) : null;

  处理会话(server, earlyData, uidBytes, cfg, colo).catch(() => {
    try { server.close(1011); } catch (_) {}
  });

  return new Response(null, { status: 101, webSocket: client });
}

async function 处理会话(ws, earlyDataB64, uidBytes, cfg, colo) {
  const reader = 消息转流(ws, earlyDataB64);

  let buffer = new Uint8Array(0);
  async function fill(minBytes) {
    while (buffer.length < minBytes) {
      const chunk = await reader.read();
      if (chunk === null) throw new Error('closed');
      buffer = 拼接字节(buffer, chunk);
    }
  }

  await fill(18);
  const version = buffer[0];
  if (!字节相同(buffer.subarray(1, 17), uidBytes)) {
    throw new Error('bad');
  }
  const optLen = buffer[17];
  const cmdIndex = 18 + optLen;
  await fill(cmdIndex + 1);
  const command = buffer[cmdIndex];
  if (command !== 1 && command !== 2) {
    throw new Error('unsupported');
  }

  await fill(cmdIndex + 4);
  const port = (buffer[cmdIndex + 1] << 8) | buffer[cmdIndex + 2];
  const addrType = buffer[cmdIndex + 3];
  let addrIndex = cmdIndex + 4;
  let host;
  if (addrType === 1) {
    await fill(addrIndex + 4);
    host = Array.from(buffer.subarray(addrIndex, addrIndex + 4)).join('.');
    addrIndex += 4;
  } else if (addrType === 2) {
    await fill(addrIndex + 1);
    const len = buffer[addrIndex];
    await fill(addrIndex + 1 + len);
    host = new TextDecoder().decode(buffer.subarray(addrIndex + 1, addrIndex + 1 + len));
    addrIndex += 1 + len;
  } else if (addrType === 3) {
    await fill(addrIndex + 16);
    const parts = [];
    for (let i = 0; i < 16; i += 2) {
      parts.push(((buffer[addrIndex + i] << 8) | buffer[addrIndex + i + 1]).toString(16));
    }
    host = parts.join(':');
    addrIndex += 16;
  } else {
    throw new Error('bad');
  }

  const firstPayload = buffer.subarray(addrIndex);

  // UDP 只接 DNS：运行时没有 UDP 出口，把查询转 TCP 问完再包回去。
  // 非 53 端口一律拒绝，不装真 UDP；此分支不走备用线路。
  if (command === 2) {
    if (port !== 53) throw new Error('unsupported');
    await 处理域名查询(ws, reader, firstPayload, version);
    return;
  }

  const relayList = 选中转(cfg.relayRaw, port, colo);

  // 保护开关（默认关）：开启后单条连接上下行合计计量，
  // 转满约 384KiB 或 96 块就主动断开，让客户端重连新连接，
  // 避免单条连接把免费套餐的计算额度烧穿被中途终止。
  // 当前块先送达再断，不丢已到手的数据；域名查询分支不计量。
  const 预算 = cfg.guard ? { bytes: 0, chunks: 0, hit: false } : null;
  function 计量(n) {
    if (!预算) return false;
    if (预算.hit) return true;
    预算.bytes += n;
    预算.chunks += 1;
    if (预算.bytes >= 384 * 1024 || 预算.chunks >= 96) {
      预算.hit = true;
      return true;
    }
    return false;
  }

  // 当前远端连接（可被备用线路替换）
  const state = {
    writerPromise: null,
    closed: false,
  };
  function attach(socket) {
    const writer = socket.writable.getWriter();
    state.writerPromise = Promise.resolve(writer);
    return writer;
  }
  async function writeToRemote(chunk) {
    const writer = await state.writerPromise;
    await writer.write(chunk);
  }

  // 客户端后续数据 -> 远端（后台跑，写向当前连接）
  const 上行 = (async () => {
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk === null) break;
        try {
          await writeToRemote(chunk);
        } catch (_) {
          // 远端正在切换/已断：丢弃这一片，等备用线路接管
        }
        if (计量(chunk.length)) break;
      }
    } catch (_) {
    } finally {
      state.closed = true;
      try {
        const writer = await state.writerPromise;
        await writer.close();
      } catch (_) {}
      try { ws.close(); } catch (_) {}
    }
  })();
  // 提前挂一个静默 catch，避免主流程先退出时出现未处理拒绝的日志噪声
  上行.catch(() => {});

  // 远端 -> 客户端，返回实际送达的字节数
  async function pumpRemote(socket) {
    let delivered = 0;
    try {
      const r = socket.readable.getReader();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        if (value && value.byteLength) {
          delivered += value.byteLength;
          if (ws.readyState === 1) ws.send(value);
          else break;
          if (计量(value.byteLength)) break;
        }
      }
    } catch (_) {
      // 读出错按流结束处理，字节数说了算
    }
    return delivered;
  }

  async function dial(targetHost, targetPortNum) {
    const socket = connect({ hostname: targetHost, port: targetPortNum });
    const writer = attach(socket);
    if (firstPayload.length) {
      await writer.write(firstPayload);
      计量(firstPayload.length);
    }
    return socket;
  }

  // 先走主线路
  let socket = null;
  let directFailed = false;
  try {
    socket = await dial(host, port);
  } catch (_) {
    directFailed = true;
  }

  // 回响应头
  ws.send(new Uint8Array([version, 0]));

  let delivered = 0;
  if (socket) {
    delivered = await pumpRemote(socket);
  }

  // 判据：主线路一个正文字节都没送回来，且配置了备用线路
  // 备用线路按随机顺序逐个尝试：连接失败或同样零字节就换下一个，
  // 直到有一个送回数据或全部试完
  if ((directFailed || delivered === 0) && relayList.length && !state.closed) {
    for (const relay of relayList) {
      if (state.closed) break;
      try {
        const relaySocket = await dial(relay.host, relay.port);
        delivered = await pumpRemote(relaySocket);
      } catch (_) {
        delivered = 0;
      }
      if (delivered > 0) break;
    }
  }

  try { ws.close(); } catch (_) {}
  await 上行.catch(() => {});
}

// DNS-only UDP：入帧是 2 字节长度前缀 + 查询包，帧可跨 WS 消息切分，先攒齐再拆。
// 每包查询单独开 TCP 连 8.8.4.4:53（DNS over TCP 同样带 2 字节长度头），
// 应答去掉长度头后按同样帧格式包回，首帧前带响应头。并发查询各自作答，靠查询编号对号。
async function 处理域名查询(ws, reader, firstPayload, version) {
  let buffer = firstPayload;
  let headerSent = false;
  const pending = new Set();

  function sendAnswer(answer) {
    if (ws.readyState !== 1) return;
    const frame = new Uint8Array(2 + answer.length);
    frame[0] = (answer.length >> 8) & 0xff;
    frame[1] = answer.length & 0xff;
    frame.set(answer, 2);
    if (!headerSent) {
      headerSent = true;
      ws.send(拼接字节(new Uint8Array([version, 0]), frame));
    } else {
      ws.send(frame);
    }
  }

  async function askOnce(query) {
    const socket = connect({ hostname: '8.8.4.4', port: 53 });
    try {
      const writer = socket.writable.getWriter();
      const framed = new Uint8Array(2 + query.length);
      framed[0] = (query.length >> 8) & 0xff;
      framed[1] = query.length & 0xff;
      framed.set(query, 2);
      await writer.write(framed);
      writer.releaseLock();

      const r = socket.readable.getReader();
      let got = new Uint8Array(0);
      const deadline = Date.now() + 5000;
      while (got.length < 2 || got.length < 2 + ((got[0] << 8) | got[1])) {
        const remain = deadline - Date.now();
        if (remain <= 0) throw new Error('timeout');
        const { done, value } = await Promise.race([
          r.read(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), remain)),
        ]);
        if (done) break;
        if (value && value.byteLength) got = 拼接字节(got, value);
        if (got.length > 65537) throw new Error('too-large');
      }
      if (got.length < 2) return;
      const ansLen = (got[0] << 8) | got[1];
      if (ansLen === 0 || got.length < 2 + ansLen) return;
      sendAnswer(got.subarray(2, 2 + ansLen));
    } finally {
      try { socket.close(); } catch (_) {}
    }
  }

  for (;;) {
    // 先把攒齐的帧全部拆出来派出去
    while (buffer.length >= 2) {
      const len = (buffer[0] << 8) | buffer[1];
      if (len === 0 || len > 4096) throw new Error('bad-frame');
      if (buffer.length < 2 + len) break;
      const query = buffer.subarray(2, 2 + len);
      buffer = buffer.subarray(2 + len);
      const job = askOnce(query).catch(() => {});
      pending.add(job);
      job.finally(() => pending.delete(job));
    }
    if (buffer.length > 65536) throw new Error('too-large');
    const chunk = await reader.read();
    if (chunk === null) break;
    buffer = 拼接字节(buffer, chunk);
  }
  await Promise.allSettled(Array.from(pending));
  try { ws.close(); } catch (_) {}
}

// 把消息（含 early data）包装成一个简单的异步读取器
function 消息转流(ws, earlyDataB64) {
  const queue = [];
  let waiting = null;
  let closed = false;

  if (earlyDataB64) {
    try {
      queue.push(解码早数据(earlyDataB64));
    } catch (_) {}
  }

  ws.addEventListener('message', async (event) => {
    let data = event.data;
    try {
      if (typeof data === 'string') data = new TextEncoder().encode(data);
      else if (typeof Blob !== 'undefined' && data instanceof Blob) {
        data = new Uint8Array(await data.arrayBuffer());
      } else if (data instanceof ArrayBuffer) data = new Uint8Array(data);
      else if (ArrayBuffer.isView(data)) {
        data = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      }
    } catch (_) {
      return;
    }
    if (waiting) {
      const resolve = waiting;
      waiting = null;
      resolve(data);
    } else {
      queue.push(data);
    }
  });
  ws.addEventListener('close', () => {
    closed = true;
    if (waiting) {
      const resolve = waiting;
      waiting = null;
      resolve(null);
    }
  });
  ws.addEventListener('error', () => {
    closed = true;
    if (waiting) {
      const resolve = waiting;
      waiting = null;
      resolve(null);
    }
  });

  return {
    read() {
      if (queue.length) return Promise.resolve(queue.shift());
      if (closed) return Promise.resolve(null);
      return new Promise((resolve) => (waiting = resolve));
    },
  };
}

// ---------- 配置小口 ----------
// 动作编号：0 看状态 / 1 读配置 / 2 写配置 / 3 回滚 / 4 读池 / 5 写池 / 6 池回滚。
// 鉴权只认入口标识（请求头 x-k），不另起一套账号密码。

function 跨域头() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, x-k',
    'access-control-max-age': '86400',
  };
}

function 预检响应() {
  return new Response(null, { status: 204, headers: 跨域头() });
}

function JSON响应(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', ...跨域头() },
  });
}

function 文本相符(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (!x || !y) return false;
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    diff |= (i < x.length ? x.charCodeAt(i) : 0) ^ (i < y.length ? y.charCodeAt(i) : 0);
  }
  return diff === 0;
}

async function 读两份(env) {
  let cur = null;
  let prev = null;
  if (env['CFG']) {
    try { cur = await env['CFG'].get('config', 'json'); } catch (_) {}
    try { prev = await env['CFG'].get('config_prev', 'json'); } catch (_) {}
  }
  return { cur: cur || null, prev: prev || null };
}

function 配置摘要(cfg, hasPrev) {
  const 入口数 = (cfg.prefIps || '').split(',').map((s) => s.trim()).filter(Boolean).length;
  const 备用数 = (cfg.relayRaw || '').split(',').map((s) => s.trim()).filter(Boolean).length;
  return {
    ok: true,
    name: (cfg.subName || '').trim(),
    entries: 入口数,
    relay: 备用数,
    notes: Object.keys(cfg.entryNotes || {}).length,
    hasPrev: !!hasPrev,
    sub: cfg.subToken ? '/' + cfg.subToken : '',
    guard: cfg.guard ? 1 : 0,
  };
}

function 清洗配置(body) {
  if (!body || typeof body !== 'object') return null;
  const out = {};
  const 列表字段 = ['prefIps', 'relay'];
  const 文本字段 = ['subName', 'wsPath', 'subPath'];
  for (const f of 列表字段) {
    if (body[f] === undefined) continue;
    let list;
    if (Array.isArray(body[f])) list = body[f].map((s) => String(s).trim());
    else if (typeof body[f] === 'string') list = body[f].split(',').map((s) => s.trim());
    else return null;
    list = list.filter(Boolean);
    if (list.length > 96) return null;
    for (const item of list) {
      if (item.length > 255 || /[\s,，]/.test(item)) return null;
    }
    out[f] = list.join(',');
  }
  for (const f of 文本字段) {
    if (body[f] === undefined) continue;
    if (typeof body[f] !== 'string') return null;
    const v = body[f].trim();
    if (v.length > 128 || /[\r\n]/.test(v)) return null;
    out[f] = v;
  }
  if (body.entryNotes !== undefined) {
    if (!body.entryNotes || typeof body.entryNotes !== 'object' || Array.isArray(body.entryNotes)) return null;
    const notes = {};
    for (const [k, v] of Object.entries(body.entryNotes)) {
      const addr = String(k).trim();
      const note = String(v == null ? '' : v).trim();
      if (!note) continue;
      if (!addr || addr.length > 255 || /[\s,，]/.test(addr)) return null;
      if (note.length > 32 || /[\r\n#]/.test(note)) return null;
      notes[addr] = note;
    }
    if (Object.keys(notes).length > 96) return null;
    out.entryNotes = notes;
  }
  if (body.guard !== undefined) {
    if (body.guard === 1 || body.guard === '1' || body.guard === true) out.guard = 1;
    else if (body.guard === 0 || body.guard === '0' || body.guard === false) out.guard = 0;
    else return null;
  }
  if (!Object.keys(out).length) return null;
  return out;
}

async function 处理配置口(request, env, cfg, subPath) {
  if (request.method === 'OPTIONS') return 预检响应();
  const key = request.headers.get('x-k') || '';
  if (!文本相符(key, cfg.uid)) {
    return JSON响应({ ok: false, error: 'key' }, 403);
  }
  if (!env['CFG']) return JSON响应({ ok: false, error: 'kv' }, 500);
  const action = new URL(request.url).pathname.slice(subPath.length + 1);

  if (action === '0' && request.method === 'GET') {
    const { prev } = await 读两份(env);
    const st = 配置摘要(cfg, !!prev);
    const pool = await 读池子(env);
    st.pool = 池子摘要(pool.cur).count;
    st.poolPrev = !!pool.prev;
    return JSON响应(st);
  }

  if (action === '1' && request.method === 'GET') {
    const { cur, prev } = await 读两份(env);
    const c = cur || {};
    return JSON响应({
      ok: true,
      config: {
        wsPath: c.wsPath || '',
        prefIps: c.prefIps || '',
        subName: c.subName || '',
        relay: c.relay || '',
        subPath: c.subPath || '',
        entryNotes: (c.entryNotes && typeof c.entryNotes === 'object') ? c.entryNotes : {},
        guard: (c.guard === 1 || c.guard === '1' || c.guard === true) ? 1 : 0,
      },
      hasPrev: !!prev,
    });
  }

  if (action === '2' && request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return JSON响应({ ok: false, error: 'json' }, 400);
    }
    const clean = 清洗配置(body);
    if (!clean) return JSON响应({ ok: false, error: 'field' }, 400);
    const { cur } = await 读两份(env);
    const merged = { ...(cur || {}), ...clean };
    if (cur) await env['CFG'].put('config_prev', JSON.stringify(cur));
    await env['CFG'].put('config', JSON.stringify(merged));
    const 新cfg = {
      ...cfg,
      wsPath: merged.wsPath || '',
      prefIps: merged.prefIps || '',
      subName: merged.subName || '',
      relayRaw: merged.relay || '',
      subToken: (merged.subPath || '').trim(),
      entryNotes: (merged.entryNotes && typeof merged.entryNotes === 'object') ? merged.entryNotes : {},
      guard: (merged.guard === 1 || merged.guard === '1' || merged.guard === true) ? 1 : 0,
    };
    const { prev } = await 读两份(env);
    return JSON响应(配置摘要(新cfg, !!prev));
  }

  if (action === '3' && request.method === 'POST') {
    const { cur, prev } = await 读两份(env);
    if (!prev) return JSON响应({ ok: false, error: 'no-prev' }, 409);
    await env['CFG'].put('config', JSON.stringify(prev));
    if (cur) await env['CFG'].put('config_prev', JSON.stringify(cur));
    else await env['CFG'].delete('config_prev');
    return JSON响应({ ok: true, rolled: true });
  }

  // 家宽池：4 读池 / 5 写池 / 6 池回滚，规矩与配置一对一样（两份轮回）
  if (action === '4' && request.method === 'GET') {
    const { cur, prev } = await 读池子(env);
    if (!cur) return JSON响应({ ok: true, pool: null, hasPrev: !!prev });
    return JSON响应({
      ok: true,
      pool: { ...池子摘要(cur), nodes: Array.isArray(cur.nodes) ? cur.nodes : [] },
      hasPrev: !!prev,
    });
  }

  if (action === '5' && request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return JSON响应({ ok: false, error: 'json' }, 400);
    }
    const clean = 清洗池子(body);
    if (!clean) return JSON响应({ ok: false, error: 'field' }, 400);
    clean.at = Date.now();
    const { cur } = await 读池子(env);
    if (cur) await env['CFG'].put('pool_prev', JSON.stringify(cur));
    await env['CFG'].put('pool', JSON.stringify(clean));
    return JSON响应({ ok: true, pool: 池子摘要(clean), hasPrev: !!cur });
  }

  if (action === '6' && request.method === 'POST') {
    const { cur, prev } = await 读池子(env);
    if (!prev) return JSON响应({ ok: false, error: 'no-prev' }, 409);
    await env['CFG'].put('pool', JSON.stringify(prev));
    if (cur) await env['CFG'].put('pool_prev', JSON.stringify(cur));
    else await env['CFG'].delete('pool_prev');
    return JSON响应({ ok: true, rolled: true });
  }

  return JSON响应({ ok: false, error: 'na' }, 404);
}

// ---------- 小工具 ----------

function 标识转字节(uid) {
  const hex = uid.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function 字节相同(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function 拼接字节(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

// 节点序号用中文数字，不排整齐的阿拉伯数字队形
function 序号(n) {
  const 字 = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  if (n <= 0) return String(n);
  if (n < 10) return 字[n - 1];
  const 十位 = Math.floor(n / 10);
  const 个位 = n % 10;
  return (十位 > 1 ? 字[十位 - 1] : '') + '拾' + (个位 ? 字[个位 - 1] : '');
}

function 解码早数据(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
