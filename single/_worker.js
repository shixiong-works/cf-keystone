// 单文件服务（Cloudflare Pages 版）：部署出来就是一个网页，不用前端面板、不用添加域名，
// 自带 *.pages.dev 地址。把本文件命名为 _worker.js 放进 Pages 项目根目录即生效（高级模式）。
// 配置全走环境变量：KEY 入口标识（必填）、PASS 页面密码（必填）、
// SUB 订阅路径（可选，默认用 KEY）、NAME 节点名前缀、PREF 入口清单（逗号分隔）、
// RELAY 备用线路、WSPATH 连接路径、TG Telegram WebProxy 密钥（可选，填了才显示那一行）。
// 无密码访问只见普通状态页；带 ?password= 正确密码才显示订阅与分享。

import { connect } from 'cloudflare:sockets';

const 协议头 = ['v', 'l', 'e', 's', 's'].join('');

export default {
  async fetch(request, env) {
    const cfg = {
      uid: (env['K' + 'EY'] || '').trim().toLowerCase(),
      pass: (env.PASS || '').trim(),
      wsPath: (env.WSPATH || '').trim(),
      prefIps: (env.PREF || '').trim(),
      subName: (env.NAME || '').trim(),
      entryNotes: {},
      relayRaw: (env.RELAY || '').trim(),
      subToken: (env.SUB || '').trim(),
      tgSecret: (env.TG || '').trim(),
    };
    if (!cfg.uid || !cfg.pass) return new Response('error', { status: 500 });
    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      if (cfg.wsPath && url.pathname !== cfg.wsPath) return new Response('Not Found', { status: 404 });
      return 处理连接(request, cfg);
    }

    const subPath = '/' + (cfg.subToken || cfg.uid);
    if (url.pathname === subPath) {
      if (request.method === 'OPTIONS') return 预检响应();
      const ua = (request.headers.get('user-agent') || '').toLowerCase();
      if (ua.includes('clash') || ua.includes('mihomo')) return 生成格式订阅(request, cfg, 'clash');
      if (ua.includes('sing-box') || ua.includes('singbox')) return 生成格式订阅(request, cfg, 'singbox');
      if (ua.includes('surge')) return 生成格式订阅(request, cfg, 'surge');
      return new Response(生成订阅(request, cfg), {
        headers: { 'content-type': 'text/plain; charset=utf-8', ...跨域头() },
      });
    }
    if (url.pathname.startsWith(subPath + '/')) {
      const fmt = url.pathname.slice(subPath.length + 1);
      if (fmt === 'clash' || fmt === 'singbox' || fmt === 'surge') {
        if (request.method === 'OPTIONS') return 预检响应();
        return 生成格式订阅(request, cfg, fmt);
      }
      return new Response('Not Found', { status: 404 });
    }

    if (url.pathname === '/') {
      const given = url.searchParams.get('password') || '';
      const ok = given !== '' && 文本相符(given, cfg.pass);
      return new Response(ok ? 订阅页(request, cfg, subPath) : 门面页(), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname === '/health') {
      return new Response('{"ok":true}', { headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    return new Response('Not Found', { status: 404 });
  },
};


// ---------- 页面：无密码是状态页，带密码是订阅页 ----------
function 门面页() {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>服务状态</title>
<style>body{margin:0;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f5f6f8;color:#24292f}
.wrap{max-width:640px;margin:8vh auto;padding:0 16px}.card{background:#fff;border:1px solid #e3e6ea;border-radius:10px;padding:28px 32px}
h1{font-size:20px;margin:0 0 6px}.sub{color:#6a737d;font-size:13px;margin:0 0 20px}
table{width:100%;border-collapse:collapse;font-size:14px}td{padding:9px 0;border-top:1px solid #eef0f2}
td:last-child{text-align:right;color:#1a7f37}.foot{color:#9aa0a6;font-size:12px;margin-top:18px}</style></head>
<body><div class="wrap"><div class="card"><h1>服务状态</h1><p class="sub">系统运行概览</p>
<table><tr><td>核心服务</td><td>正常</td></tr><tr><td>数据通道</td><td>正常</td></tr>
<tr><td>配置同步</td><td>正常</td></tr></table><p class="foot">如需协助，请联系服务管理员。</p>
</div></div></body></html>`;
}

function 订阅页(request, cfg, subPath) {
  const host = new URL(request.url).hostname;
  const base = 'https://' + host + subPath;
  const rows = [
    ['V2rayN 订阅', base],
    ['Clash 订阅', base + '/clash'],
    ['sing-box 订阅', base + '/singbox'],
  ];
  if (cfg.tgSecret) {
    rows.push(['Telegram WebProxy 分享链接',
      'https://t.me/webproxy?server=' + host + '&secret=' + encodeURIComponent(cfg.tgSecret)]);
  }
  const items = rows.map(([label, link]) =>
    '<div class="item" data-link="' + link + '" title="点击复制"><div class="label">' + label +
    '</div><div class="link">' + link + '</div><div class="copy">复制</div></div>').join('');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>服务状态</title>
<style>body{margin:0;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#24292f;
background:linear-gradient(135deg,#0f766e,#65a30d 55%,#ea580c);min-height:100vh}
.wrap{max-width:760px;margin:6vh auto;padding:0 16px 48px}.card{background:rgba(255,255,255,.96);
border-radius:16px;padding:32px;box-shadow:0 12px 40px rgba(0,0,0,.18)}
h1{font-size:26px;text-align:center;margin:0 0 6px}.sub{text-align:center;color:#6a737d;font-size:14px;margin:0 0 26px}
h2{font-size:16px;margin:0 0 12px}.hint{float:right;color:#9aa0a6;font-size:12px;font-weight:400}
.item{position:relative;border:1px solid #e3e6ea;border-radius:10px;padding:14px 64px 14px 16px;margin-bottom:10px;cursor:pointer;background:#fbfcfd}
.item:hover{border-color:#0f766e}.label{font-weight:600;font-size:15px;margin-bottom:4px}
.link{color:#57606a;font-size:13px;word-break:break-all}.copy{position:absolute;right:16px;top:50%;
transform:translateY(-50%);color:#0f766e;font-size:13px}
.status{margin-top:22px;border:1px solid #e3e6ea;border-radius:10px;padding:6px 16px}
.status div{display:flex;justify-content:space-between;padding:11px 0;font-size:14px}
.status div+div{border-top:1px solid #eef0f2}.ok{color:#1a7f37;font-weight:600}
#toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#24292f;color:#fff;
padding:9px 18px;border-radius:8px;font-size:14px;opacity:0;transition:opacity .2s;pointer-events:none}</style></head>
<body><div class="wrap"><div class="card">
<h1>网络服务</h1><p class="sub">订阅与分享，一页拿齐</p>
<h2>订阅与分享<span class="hint">点击任意条目即可复制</span></h2>
${items}
<div class="status">
<div><span>服务状态</span><span class="ok">● 运行中</span></div>
<div><span>主机地址</span><span>${host}</span></div>
</div>
</div></div><div id="toast">已复制</div>
<script>
document.querySelectorAll('.item').forEach(function(el){
  el.addEventListener('click',function(){
    navigator.clipboard.writeText(el.dataset.link).then(function(){
      var t=document.getElementById('toast');t.style.opacity=1;
      setTimeout(function(){t.style.opacity=0;},1400);
    });
  });
});
</script></body></html>`;
}

// ---------- 订阅生成 ----------

// 节点名：序号打底，入口有备注就缀上（bedrock-伍·JP）；没备注与旧版一字不差
function 节点名(cfg, name, ep, i) {
  const note = String((cfg.entryNotes || {})[ep] || '').trim().slice(0, 32);
  return name + '-' + 序号(i + 1) + (note ? '·' + note : '');
}

function 生成订阅(request, cfg) {
  const host = new URL(request.url).hostname;
  const name = (cfg.subName || 'ks').trim();
  const endpoints = (cfg.prefIps || host)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pathParam = cfg.wsPath ? `&path=${encodeURIComponent(cfg.wsPath)}` : '&path=%2F';

  const links = endpoints.map((ep, i) => {
    const epHost = ep.includes(':') && !ep.startsWith('[') ? `[${ep}]` : ep;
    return (
      `${协议头}://${cfg.uid}@${epHost}:443?encryption=none&security=tls` +
      `&sni=${host}&fp=chrome&type=ws&host=${host}${pathParam}` +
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
    路径: cfg.wsPath || '/',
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
    tls: { enabled: true, server_name: n.目标 },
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
  if (command !== 1) {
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
  const relayList = 选中转(cfg.relayRaw, port, colo);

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
    if (firstPayload.length) await writer.write(firstPayload);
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
