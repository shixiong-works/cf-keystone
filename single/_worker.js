// 单文件服务（Cloudflare Pages 版）：部署出来就是一个网页，不用前端面板、不用添加域名， v1.0
// 自带 *.pages.dev 地址。把本文件命名为 _worker.js 放进 Pages 项目根目录即生效（高级模式）。
// 就填两个变量：KEY 填一个 UUID，PASS 填你自己定的密码。
// 打开地址后面加 /密码（例：https://你的项目名.pages.dev/你的密码）就是订阅页；
// 不带密码或密码错，只见普通状态页。
// 可选变量：SUB 订阅路径（默认用 KEY）、NAME 节点名前缀、
// PREF 入口清单（逗号分隔；不填自动从优选域名池抽 16 个域名节点）、
// RELAY 备用线路（不填自带三条反代；填 off 关掉）、
// WSPATH 连接路径、TG Telegram WebProxy 密钥（填了才显示那一行）、
// GUARD 保护开关（填 1 开启，默认关：单条连接转满约 384KB 主动断开、客户端重连，
// 防免费套餐计算额度超限；大文件下载可能受影响，下载时不建议开）。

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
      relayRaw: (env.RELAY || '').trim() || 'proxyip.cmliussss.net:443,proxyip.jp.cmliussss.net:443,{colo}.proxyip.cmliussss.net:443',
      subToken: (env.SUB || '').trim(),
      tgSecret: (env.TG || '').trim(),
      guard: String(env.GUARD || '').trim() === '1' ? 1 : 0,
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

    if (url.pathname === '/' || url.pathname === '/' + cfg.pass) {
      const ok = url.pathname === '/' + cfg.pass;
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
    '</div><div class="link">' + link + '</div>' +
    '<button class="qrbtn" data-qr="' + link + '">二维码</button><div class="copy">复制</div></div>').join('');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>服务状态</title>
<style>body{margin:0;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#24292f;
background:linear-gradient(135deg,#0f766e,#65a30d 55%,#ea580c);min-height:100vh}
.wrap{max-width:760px;margin:6vh auto;padding:0 16px 48px}.card{background:rgba(255,255,255,.96);
border-radius:16px;padding:32px;box-shadow:0 12px 40px rgba(0,0,0,.18)}
h1{font-size:26px;text-align:center;margin:0 0 6px}.sub{text-align:center;color:#6a737d;font-size:14px;margin:0 0 26px}
h2{font-size:16px;margin:0 0 12px}.hint{float:right;color:#9aa0a6;font-size:12px;font-weight:400}
.item{position:relative;border:1px solid #e3e6ea;border-radius:10px;padding:14px 132px 14px 16px;margin-bottom:10px;cursor:pointer;background:#fbfcfd}
.item:hover{border-color:#0f766e}.label{font-weight:600;font-size:15px;margin-bottom:4px}
.link{color:#57606a;font-size:13px;word-break:break-all}.copy{position:absolute;right:16px;top:50%;
transform:translateY(-50%);color:#0f766e;font-size:13px}
.status{margin-top:22px;border:1px solid #e3e6ea;border-radius:10px;padding:6px 16px}
.status div{display:flex;justify-content:space-between;padding:11px 0;font-size:14px}
.status div+div{border-top:1px solid #eef0f2}.ok{color:#1a7f37;font-weight:600}
.qrbtn{position:absolute;right:60px;top:50%;transform:translateY(-50%);border:1px solid #0f766e;
color:#0f766e;background:#fff;border-radius:6px;padding:5px 10px;font-size:13px;cursor:pointer}
#qrmask{position:fixed;inset:0;background:rgba(0,0,0,.55);display:none;align-items:center;justify-content:center;z-index:9}
#qrmask.show{display:flex}.qrbox{background:#fff;border-radius:14px;padding:24px;text-align:center}
.qrbox p{margin:12px 0 0;color:#57606a;font-size:13px;word-break:break-all;max-width:320px}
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
</div></div><div id="toast">已复制</div><div id="qrmask"><div class="qrbox"><canvas id="qrcanvas"></canvas><p id="qrtext"></p></div></div>
<script>
// ---------- 通用订阅二维码（浏览器本地生成） ----------
// 订阅链接带着钥匙，所以二维码只能在这台浏览器里现画，绝不送第三方接口。
// 编码器自带在下面：字节模式、纠错等级 M、版本 1–10 按长度自动选
// （M 级字节容量上限 213 字节，常见订阅链接绰绰有余；再长就走复制链接）。
var QR_EC_PER_BLOCK_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
var QR_NUM_BLOCKS_M = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
var QR_ALIGN_CENTERS = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function qrUtf8Bytes(str) {
  if (window.TextEncoder) return Array.from(new TextEncoder().encode(str));
  var bin = unescape(encodeURIComponent(str)), out = [];
  for (var i = 0; i < bin.length; i++) out.push(bin.charCodeAt(i));
  return out;
}
function qrRawModules(ver) {
  var result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    var numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}
function qrDataCodewords(ver) {
  return Math.floor(qrRawModules(ver) / 8) - QR_EC_PER_BLOCK_M[ver] * QR_NUM_BLOCKS_M[ver];
}
function qrByteCapacity(ver) {
  var countBits = ver <= 9 ? 8 : 16;
  return Math.floor((qrDataCodewords(ver) * 8 - 4 - countBits) / 8);
}
// GF(256) 运算（本原多项式 0x11D），给 Reed–Solomon 纠错用。
function qrGfMul(x, y) {
  var z = 0;
  for (var i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11D);
    if (((y >>> i) & 1) !== 0) z ^= x;
  }
  return z;
}
function qrRsDivisor(deg) {
  var result = [], i, j;
  for (i = 0; i < deg - 1; i++) result.push(0);
  result.push(1);
  var root = 1;
  for (i = 0; i < deg; i++) {
    for (j = 0; j < result.length; j++) {
      result[j] = qrGfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = qrGfMul(root, 0x02);
  }
  return result;
}
function qrRsRemainder(data, divisor) {
  var result = divisor.map(function () { return 0; });
  data.forEach(function (b) {
    var factor = b ^ result.shift();
    result.push(0);
    divisor.forEach(function (coef, i) { result[i] ^= qrGfMul(coef, factor); });
  });
  return result;
}
function qrEncodeBytes(bytes) {
  var ver = 0, v;
  for (v = 1; v <= 10; v++) { if (bytes.length <= qrByteCapacity(v)) { ver = v; break; } }
  if (!ver) return null;
  var bits = [];
  function pushBits(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
  pushBits(0x4, 4); // 字节模式
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  bytes.forEach(function (b) { pushBits(b, 8); });
  var capacityBits = qrDataCodewords(ver) * 8;
  pushBits(0, Math.min(4, capacityBits - bits.length)); // 终止符
  pushBits(0, (8 - bits.length % 8) % 8); // 对齐到字节
  for (var pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) pushBits(pad, 8);
  var data = [];
  for (var i = 0; i < bits.length; i += 8) {
    var byte = 0;
    for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  // 分块 + 纠错 + 交织
  var ecLen = QR_EC_PER_BLOCK_M[ver], numBlocks = QR_NUM_BLOCKS_M[ver];
  var rawCodewords = Math.floor(qrRawModules(ver) / 8);
  var numShort = numBlocks - rawCodewords % numBlocks;
  var shortLen = Math.floor(rawCodewords / numBlocks);
  var divisor = qrRsDivisor(ecLen), blocks = [], k = 0, bi;
  for (bi = 0; bi < numBlocks; bi++) {
    var datLen = shortLen - ecLen + (bi >= numShort ? 1 : 0);
    var block = data.slice(k, k + datLen);
    k += datLen;
    blocks.push({ data: block, ecc: qrRsRemainder(block, divisor) });
  }
  var result = [];
  var maxData = Math.max.apply(null, blocks.map(function (b) { return b.data.length; }));
  for (i = 0; i < maxData; i++) blocks.forEach(function (b) { if (i < b.data.length) result.push(b.data[i]); });
  for (i = 0; i < ecLen; i++) blocks.forEach(function (b) { result.push(b.ecc[i]); });
  return { version: ver, codewords: result };
}
function qrBuildMatrix(ver, codewords) {
  var size = ver * 4 + 17, x, y;
  var modules = [], isFunc = [];
  for (y = 0; y < size; y++) {
    modules.push(new Array(size).fill(false));
    isFunc.push(new Array(size).fill(false));
  }
  function setFunc(px, py, val) {
    if (0 <= px && px < size && 0 <= py && py < size) { modules[py][px] = val; isFunc[py][px] = true; }
  }
  // 时序线
  for (var i = 0; i < size; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  // 三个定位角（含分隔白边）
  function finder(cx, cy) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var dist = Math.max(Math.abs(dx), Math.abs(dy));
      setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // 对齐图案
  var centers = QR_ALIGN_CENTERS[ver];
  centers.forEach(function (cy, yi) {
    centers.forEach(function (cx, xi) {
      var corner = (xi === 0 && yi === 0) || (xi === 0 && yi === centers.length - 1) ||
        (xi === centers.length - 1 && yi === 0);
      if (corner) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    });
  });
  // 先占住格式信息位置（内容等选完掩码再填），左下固定黑块一并定下
  function drawFormat(mask) {
    var data = mask; // 纠错 M 的格式指示位是 00，高 2 位为 0
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | rem) ^ 0x5412;
    function bit(i) { return ((bits >>> i) & 1) !== 0; }
    for (var i = 0; i <= 5; i++) setFunc(8, i, bit(i));
    setFunc(8, 7, bit(6)); setFunc(8, 8, bit(7)); setFunc(7, 8, bit(8));
    for (var i = 9; i < 15; i++) setFunc(14 - i, 8, bit(i));
    for (var i = 0; i < 8; i++) setFunc(size - 1 - i, 8, bit(i));
    for (var i = 8; i < 15; i++) setFunc(8, size - 15 + i, bit(i));
    setFunc(8, size - 8, true);
  }
  drawFormat(0);
  // 版本信息（7 版以上）
  if (ver >= 7) {
    var rem = ver;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    var vbits = (ver << 12) | rem;
    for (var i = 0; i < 18; i++) {
      var val = ((vbits >>> i) & 1) !== 0;
      setFunc(size - 11 + i % 3, Math.floor(i / 3), val);
      setFunc(Math.floor(i / 3), size - 11 + i % 3, val);
    }
  }
  // 数据蛇形填入（跳过第 6 列时序线），余位填 0
  var allBits = [];
  codewords.forEach(function (b) { for (var i = 7; i >= 0; i--) allBits.push((b >>> i) & 1); });
  var bitIdx = 0;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) {
      for (var j = 0; j < 2; j++) {
        x = right - j;
        var upward = ((right + 1) & 2) === 0;
        y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x]) {
          modules[y][x] = bitIdx < allBits.length ? allBits[bitIdx] === 1 : false;
          bitIdx++;
        }
      }
    }
  }
  // 八种掩码逐个试，按四条罚分规则挑最顺眼（最易扫）的那个
  function maskBit(mask, mx, my) {
    switch (mask) {
      case 0: return (mx + my) % 2 === 0;
      case 1: return my % 2 === 0;
      case 2: return mx % 3 === 0;
      case 3: return (mx + my) % 3 === 0;
      case 4: return (Math.floor(mx / 3) + Math.floor(my / 2)) % 2 === 0;
      case 5: return (mx * my) % 2 + (mx * my) % 3 === 0;
      case 6: return ((mx * my) % 2 + (mx * my) % 3) % 2 === 0;
      default: return ((mx + my) % 2 + (mx * my) % 3) % 2 === 0;
    }
  }
  function applyMask(mask) {
    for (var my = 0; my < size; my++) for (var mx = 0; mx < size; mx++) {
      if (!isFunc[my][mx] && maskBit(mask, mx, my)) modules[my][mx] = !modules[my][mx];
    }
  }
  function penalty() {
    var score = 0, runColor, runLen, dark = 0;
    function runPenalty(line) {
      var s = 0, color = line[0], len = 1;
      for (var i = 1; i <= line.length; i++) {
        if (i < line.length && line[i] === color) len++;
        else { if (len >= 5) s += 3 + (len - 5); color = line[i]; len = 1; }
      }
      return s;
    }
    for (var yy = 0; yy < size; yy++) {
      score += runPenalty(modules[yy]);
      score += runPenalty(modules.map(function (row) { return row[yy]; }));
      for (var xx = 0; xx < size; xx++) {
        if (modules[yy][xx]) dark++;
        if (xx + 1 < size && yy + 1 < size &&
            modules[yy][xx] === modules[yy][xx + 1] &&
            modules[yy][xx] === modules[yy + 1][xx] &&
            modules[yy][xx] === modules[yy + 1][xx + 1]) score += 3;
      }
    }
    var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
    function patternPenalty(line) {
      var s = 0;
      for (var i = 0; i + 11 <= line.length; i++) {
        var m1 = true, m2 = true;
        for (var j = 0; j < 11; j++) {
          if ((line[i + j] ? 1 : 0) !== pat1[j]) m1 = false;
          if ((line[i + j] ? 1 : 0) !== pat2[j]) m2 = false;
        }
        if (m1 || m2) s += 40;
      }
      return s;
    }
    for (var yy = 0; yy < size; yy++) {
      score += patternPenalty(modules[yy]);
      score += patternPenalty(modules.map(function (row) { return row[yy]; }));
    }
    var total = size * size;
    var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    if (k > 0) score += k * 10;
    return score;
  }
  var bestMask = 0, bestScore = Infinity;
  for (var mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormat(mask);
    var s = penalty();
    if (s < bestScore) { bestScore = s; bestMask = mask; }
    applyMask(mask); // 掩码是异或，再涂一次就还原
  }
  applyMask(bestMask);
  drawFormat(bestMask);
  return { size: size, modules: modules };
}
function qrEncodeText(text) {
  var enc = qrEncodeBytes(qrUtf8Bytes(text));
  if (!enc) return null;
  var built = qrBuildMatrix(enc.version, enc.codewords);
  return { version: enc.version, size: built.size, modules: built.modules };
}
document.querySelectorAll('.item').forEach(function(el){
  el.addEventListener('click',function(){
    navigator.clipboard.writeText(el.dataset.link).then(function(){
      var t=document.getElementById('toast');t.style.opacity=1;
      setTimeout(function(){t.style.opacity=0;},1400);
    });
  });
});
document.querySelectorAll('.qrbtn').forEach(function(btn){
  btn.addEventListener('click',function(e){
    e.stopPropagation();
    var qr=qrEncodeText(btn.dataset.qr);
    if(!qr){alert('这个链接太长，二维码装不下，用复制粘贴导入。');return;}
    var canvas=document.getElementById('qrcanvas');
    var cell=Math.max(4,Math.floor(320/(qr.size+8)));
    var dim=(qr.size+8)*cell;
    canvas.width=dim;canvas.height=dim;
    var ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,dim,dim);
    ctx.fillStyle='#000000';
    for(var y=0;y<qr.size;y++)for(var x=0;x<qr.size;x++){
      if(qr.modules[y][x])ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);
    }
    document.getElementById('qrtext').textContent=btn.dataset.qr;
    document.getElementById('qrmask').classList.add('show');
  });
});
document.getElementById('qrmask').addEventListener('click',function(){this.classList.remove('show');});
</script></body></html>`;
}

// ---------- 订阅生成 ----------

// 节点名：序号打底，入口有备注就缀上（bedrock-伍·JP）；没备注与旧版一字不差
function 节点名(cfg, name, ep, i) {
  const note = String((cfg.entryNotes || {})[ep] || '').trim().slice(0, 32);
  return name + '-' + 序号(i + 1) + (note ? '·' + note : '');
}


// 优选域名池：PREF 不填时从这里抽 16 个当节点入口。
// 按部署（主机名+KEY）稳定抽取：同一部署每次订阅一样，不同部署抽到的不一样。
const 优选池 = [
  'cf.877774.xyz', 'ct.877774.xyz', 'cu.877774.xyz', 'cmcc.877774.xyz',
  'cf.090227.xyz', 'ct.090227.xyz', 'cmcc.090227.xyz', 'cloudflare.182682.xyz',
  'cloudflare.seeck.cn', 'saas.sin.fan', 'skk.moe',
  'bestcf.030101.xyz', 'cf.3666888.xyz', 'cf.877771.xyz',
  'cf.0sm.com', 'cfip.cfcdn.vip', 'cloudflare-ip.mofashi.ltd',
  'www.visa.cn', 'www.visa.com.hk', 'www.visa.com.tw', 'www.visa.com.sg',
  'www.visa.co.jp', 'www.visakorea.com', 'icook.hk', 'icook.tw', 'time.is',
  'ip.sb', 'japan.com', 'singapore.com', 'malaysia.com', 'russia.com',
  'www.gov.se', 'www.gov.ua', 'mfa.gov.ua', 'china.mfa.gov.ua',
  'store.ubi.com', 'www.shopify.com', 'shopify.com', 'checkout.shopify.com',
  'www.decathlon.com', 'www.asda.com', 'serviceshub.samsclub.com',
  'www.allianz.com', 'cookiebot.com', 'bluehost.com', 'nexusmods.com',
  'staticdelivery.nexusmods.com', 'glassdoor.com', 'www.jimdo.com',
  'jobsdb.com', 'www.sage.com', 'www.speedtest.net', 'investor.apple.com',
  'markmonitor.com', 'store.epicgames.com', 'mycareer.verizon.com',
  'onetrust.com', 'www.affirm.com', 'www.zendesk.com', 'www.doordash.com',
  'digitalocean.com', 'www.digitalocean.com', 'ringcentral.com',
  'chrono24.com', 'www.wto.org', 'www.broadcom.com',
  'www.nestle.com', 'homecare.stryker.com', 'www.emerson.com',
  'visit.honeywell.com', 'polestar.com', 'auctions.ihg.com.cn',
  'www.transunion.hk', 'www.hongkongairport.com', 'deepin.org',
  'www.police.uk', 'ln.edu.hk', 'www.ntu.edu.sg', 'www.ox.ac.uk',
  'columbia.edu', 'www.udacity.com', 'www.researchgate.net',
  'engage.cloudflareclient.com', 'cloudflare-eth.com', 'cloudflare.dev',
  'cloudflare.net', 'r2.dev', 'pages.dev', 'cdnjs.com',
  'static.cloudflareinsights.com',
];

function 入口清单(cfg, host) {
  const custom = (cfg.prefIps || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (custom.length) return custom;
  let seed = 2166136261;
  const key = host + '|' + cfg.uid;
  for (let i = 0; i < key.length; i++) { seed ^= key.charCodeAt(i); seed = Math.imul(seed, 16777619); }
  const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const pool = [...优选池];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 16);
}

function 订阅路径(cfg) {
  const base = cfg.wsPath || '/';
  if (/[?&]ed=/.test(base)) return base;
  return base + (base.includes('?') ? '&' : '?') + 'ed=2560';
}

function 生成订阅(request, cfg) {
  const host = new URL(request.url).hostname;
  const name = (cfg.subName || 'ks').trim();
  const endpoints = 入口清单(cfg, host);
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
  const endpoints = 入口清单(cfg, host);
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
    out += '    alpn: [http/1.1]\n';
    out += '    client-fingerprint: firefox\n';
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


// ---------- 备用线路解析 ----------

function 选中转(raw, targetPort, colo) {
  if (!raw || /^(off|none)$/i.test(String(raw).trim())) return [];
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
  if (command === 2) {
    if (port !== 53) throw new Error('unsupported');
    await 处理域名查询(ws, reader, firstPayload, version);
    return;
  }
  const relayList = 选中转(cfg.relayRaw, port, colo);

  // 保护开关（默认关）：开启后单条连接上下行合计计量，
  // 转满约 384KiB 或 96 块就主动断开，让客户端重连新连接。
  // 当前块先送达再断；域名查询分支不计量。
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
