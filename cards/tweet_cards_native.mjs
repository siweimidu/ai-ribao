/* 云端推文卡引擎 v2（feed 中文正文 + 自渲原生风 · 不依赖在线翻译）
 * 拉 xmon RSS（每条含中文标题/摘要 + 推特原图）→ Playwright 渲白底原生风卡 → manifest → 推媒体仓 + 站点。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const FEED = process.env.XMON_FEED || 'https://siweimidu.github.io/ai-daily-xmon/feed.xml';
const DATE = process.env.DATE || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const LIMIT = Number(process.env.LIMIT || 16);
const OUT = path.join('cards', 'out', DATE); const MEDIA = path.join(OUT, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); };
function curl(url, file) {
  if (!url) return false;
  for (const p of [[], ['-x', 'http://127.0.0.1:7897']]) {
    try { fs.existsSync(file) && fs.unlinkSync(file); execFileSync('curl.exe', ['-s', '--max-time', '40', ...p, '-o', file, url], { stdio: 'ignore' }); if (fs.existsSync(file) && fs.statSync(file).size > 500) return true; } catch { }
  }
  return false;
}
const xml = await get(FEED);
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
const gg = (b, t) => { const m = b.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
const dec = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x2F;/g, '/');
function cleanExtra(desc, title) {
  const T = (title || '').trim();
  const parts = String(desc || '').split(/\s*\/\s*/).map(s => s.replace(/^@[A-Za-z0-9_]+[：:]\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = [];
  for (const p of parts) { if (!p || (T && (p === T || p.includes(T) || T.includes(p)))) continue; if (out.some(o => o === p || o.includes(p) || p.includes(o))) continue; out.push(p); }
  let s = out.join('　'); if (s.length > 160) s = s.slice(0, 158) + '…'; return s;
}
let list = items.map(it => {
  const link = gg(it, 'link'); const m = link.match(/status\/(\d+)/); if (!m) return null;
  const media = [...it.matchAll(/<media:content[^>]*url="([^"]+)"/g)].map(x => dec(x[1]));
  const enc = (it.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1]; if (enc && !media.includes(enc)) media.unshift(enc);
  let ts; try { ts = new Date(gg(it, 'pubDate')); } catch { }
  return { sid: m[1], handle: (link.match(/x\.com\/([^/]+)\//) || [])[1] || '', title: dec(gg(it, 'title')), desc: dec(gg(it, 'description')), link, pub: gg(it, 'pubDate'), ts, images: [...new Set(media)].slice(0, 3) };
}).filter(Boolean).filter(x => x.ts && (Date.now() - x.ts.getTime() < 30 * 3600e3));
list.sort((a, b) => b.ts - a.ts); list = list.slice(0, LIMIT);

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box;font-family:"Noto Sans CJK SC","Noto Sans SC","Microsoft YaHei",sans-serif}
body{background:#e7e9ea}
#card{width:1080px;background:#fff;color:#0f1419;border-radius:0;overflow:hidden}
.hd{display:flex;align-items:center;gap:12px;padding:30px 40px 6px}
.x{width:54px;height:54px;border-radius:12px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:700}
.hand{font-size:32px;font-weight:800}.hand span{color:#536471;font-weight:500;font-size:26px}
.tag{margin-left:auto;font-size:22px;color:#536471;border:1px solid #cfd9de;border-radius:20px;padding:4px 14px}
.tx{font-size:33px;line-height:1.5;font-weight:700;padding:10px 40px 0;letter-spacing:.2px}
.dd{font-size:25px;line-height:1.55;color:#536471;padding:8px 40px 0}
.g{display:grid;gap:8px;margin:16px 40px 0}
.g.n1{grid-template-columns:1fr}.g.n2{grid-template-columns:1fr 1fr}.g.n3{grid-template-columns:1fr 1fr}
.g.n3 .m0{grid-column:1 / span 2}
.m{border-radius:16px;overflow:hidden;border:1px solid #cfd9de;background:#f7f9f9}
.m img{width:100%;display:block}
.ft{display:flex;justify-content:space-between;color:#536471;font-size:22px;padding:20px 40px 28px;margin-top:18px;border-top:1px solid #eff3f4}
.ft .r{color:#f0a83c}
</style></head><body><div id="card">
<div class="hd"><div class="x">𝕏</div><div class="hand"><span id="h">@</span> <span>· 原帖</span></div><div class="tag">中文</div></div>
<div class="tx" id="tx"></div><div class="dd" id="dd"></div><div class="g n1" id="g"></div>
<div class="ft"><span id="ft"></span><span class="r">AI 日报 · 采集源</span></div>
</div><script>window.renderCard=d=>{
document.getElementById('h').textContent='@'+d.handle;
document.getElementById('tx').textContent=d.title;
const dd=document.getElementById('dd'); dd.textContent=d.desc||''; dd.style.display=d.desc?'':'none';
document.getElementById('ft').textContent=d.time+' · x.com/'+d.handle;
const g=document.getElementById('g'); g.className='g n'+Math.min(3,Math.max(1,d.images.length)); g.innerHTML='';
d.images.forEach((src,i)=>{const w=document.createElement('div');w.className='m m'+i;const im=document.createElement('img');im.src=src;w.appendChild(im);g.appendChild(w);});
};</script></body></html>`;
fs.writeFileSync(path.join(OUT, '_card.html'), HTML, 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1120, height: 900 }, deviceScaleFactor: 2 });
await page.goto('file://' + path.resolve(OUT, '_card.html'));
const manifest = { date: DATE, generatedAt: new Date().toISOString(), source: FEED, items: [] };
for (const x of list) {
  const id = 'tw-' + x.sid;
  const loc = [];
  for (let k = 0; k < x.images.length; k++) { const f = path.join(MEDIA, id + '_' + k + '.jpg'); if (curl(x.images[k], f)) loc.push('file://' + path.resolve(f)); if (loc.length >= 3) break; }
  const when = new Date(x.ts.getTime() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  await page.evaluate(d => window.renderCard(d), { handle: x.handle, title: x.title, desc: cleanExtra(x.desc, x.title), time: when, images: loc });
  await page.evaluate('document.fonts.ready');
  await page.evaluate(async () => { await Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))); });
  const box = await (await page.$('#card')).boundingBox();
  const png = path.join(OUT, id + '.png');
  await page.screenshot({ path: png, clip: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } });
  const pngV = path.join(OUT, id + '-video.png');
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'crop=iw:min(ih\\,iw/1.26):0:0,scale=1260:-2', pngV], { stdio: 'ignore' }); } catch { fs.copyFileSync(png, pngV); }
  manifest.items.push({ event_id: id, title: x.title, statusId: x.sid, handle: x.handle, original_url: x.link, published: x.pub, translated: true, card_png: id + '.png', card_video_png: id + '-video.png', via: ['xmon-rss', 'feed-cn', 'playwright'] });
  console.log('ok ' + x.sid);
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'cards-' + DATE + '.json'), JSON.stringify(manifest, null, 2));
console.log('cards: ' + manifest.items.length + ' / ' + list.length);

const MT = process.env.MEDIA_TOKEN, MR = process.env.MEDIA_REPO;
if (MT && MR) { try {
  execFileSync('git', ['clone', '--depth', '1', 'https://x-access-token:' + MT + '@github.com/' + MR + '.git', '/tmp/media'], { stdio: 'inherit' });
  fs.mkdirSync('/tmp/media/cards/' + DATE, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^tw-.*\.png$/.test(f) || f === 'cards-' + DATE + '.json') fs.copyFileSync(path.join(OUT, f), '/tmp/media/cards/' + DATE + '/' + f);
  execFileSync('git', ['-C', '/tmp/media', 'add', '-A']);
  execFileSync('git', ['-C', '/tmp/media', '-c', 'user.name=ai-ribao-bot', '-c', 'user.email=bot@local', 'commit', '-m', 'cards ' + DATE], { stdio: 'inherit' });
  execFileSync('git', ['-C', '/tmp/media', 'push'], { stdio: 'inherit' }); console.log('media pushed');
} catch (e) { console.log('media push skipped: ' + e.message); } }
try { fs.mkdirSync('data/digests/site/api', { recursive: true }); fs.copyFileSync(path.join(OUT, 'cards-' + DATE + '.json'), 'data/digests/site/api/cards-' + DATE + '.json'); console.log('manifest -> site/api'); } catch (e) { console.log('manifest copy fail ' + e.message); }
