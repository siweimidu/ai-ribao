/* AI日报 · 推文卡片采集引擎（云端跑）  2026-12-11
 *   node cards-engine.mjs --feed=<url|file> --out=<dir> --date=2026-12-11 [--limit=12] [--exclude=a,b,c]
 *
 * 链路：拉 xmon RSS(355号/分钟/带图) → 每条即一条具体推文(link=x.com/status/id + 图) →
 *       下图 → headless 渲成「推文卡」PNG(原卡 + 1.26:1 上片版) → 写 cards-<date>.json 清单。
 * 全程不访问 x.com、不登录、不碰浏览器指纹；图片走 Clash 代理抓 pbs.twimg.com(公开图床)。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { launch } from 'file:///C:/Users/35238/.agents/skills/cover-studio/scripts/chrome.mjs';

function arg(k, d) { const p = process.argv.slice(2).find(x => x.startsWith('--' + k + '=')); return p ? p.slice(k.length + 3) : d; }
const FEED = arg('feed', 'https://siweimidu.github.io/ai-daily-xmon/feed.xml');
const OUT = arg('out', 'out/gen');
const DATE = arg('date', new Date().toISOString().slice(0, 10));
const LIMIT = Number(arg('limit', 12));
const EXCLUDE = (arg('exclude', '') || '').split(',').map(s => s.trim()).filter(Boolean);
const MEDIA = path.join(OUT, 'media'); fs.mkdirSync(MEDIA, { recursive: true });

/* ---- 1. 取 feed ---- */
function curlGet(url, file) {
  for (const p of [['-x', 'http://127.0.0.1:7897'], []]) {
    try { fs.existsSync(file) && fs.unlinkSync(file); execFileSync('curl.exe', ['-s', '--compressed', '--max-time', '60', ...p, '-o', file, url], { stdio: 'ignore', timeout: 70000 }); if (fs.existsSync(file) && fs.statSync(file).size > 200) return true; } catch { }
  }
  return false;
}
const feedFile = path.join(OUT, '_feed.xml');
if (/^https?:/.test(FEED)) { if (!curlGet(FEED, feedFile)) { console.error('feed 拉取失败'); process.exit(1); } }
else fs.copyFileSync(FEED, feedFile);
const xml = fs.readFileSync(feedFile, 'utf8');
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
const get = (b, tag) => { const m = b.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
const dec = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x2F;/g, '/');
/* 从 feed description 里剔除与标题重复的句子，只留「真正不同的补充」；去掉 @号： 前缀、按 / 切分、去重。 */
function cleanExtra(desc, title) {
  const T = (title || '').trim();
  const parts = String(desc || '').split(/\s*\/\s*/).map(s => s.replace(/^@[A-Za-z0-9_]+[：:]\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (!p) continue;
    if (T && (p === T || p.includes(T) || T.includes(p))) continue;      // 与标题重复/包含
    if (out.some(o => o === p || o.includes(p) || p.includes(o))) continue; // 与已留重复
    out.push(p);
  }
  let s = out.join('　');
  if (s.length > 150) s = s.slice(0, 148) + '…';
  return s;
}

let list = items.map((it, i) => {
  const link = get(it, 'link'); const title = dec(get(it, 'title')); const desc = dec(get(it, 'description')).replace(/\s+/g, ' ');
  const pub = get(it, 'pubDate');
  const media = [...it.matchAll(/<media:content[^>]*url="([^"]+)"/g)].map(m => dec(m[1]));
  const enc = (it.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1];
  if (enc && !media.includes(enc)) media.unshift(enc);
  const m = link.match(/x\.com\/([^/]+)\/status\/(\d+)/) || link.match(/twitter\.com\/([^/]+)\/status\/(\d+)/);
  const handle = m ? m[1] : ''; const statusId = m ? m[2] : '';
  const ts = pub ? new Date(pub) : null;
  return { i, link, title, desc, pub, handle, statusId, images: [...new Set(media)].slice(0, 3), ts };
}).filter(x => x.statusId && x.title);

// 只要「当天/近24h」；再按 exclude 关键词过滤掉已报过的
const since = new Date(DATE + 'T00:00:00+08:00').getTime();
list = list.filter(x => x.ts && x.ts.getTime() >= since - 12 * 3600 * 1000);
if (EXCLUDE.length) list = list.filter(x => !EXCLUDE.some(k => (x.title + x.desc).includes(k)));
list.sort((a, b) => b.ts - a.ts);
const chosen = list.slice(0, LIMIT);
console.log(`feed 条=${items.length} 候选(当日)=${list.length} 选中=${chosen.length}`);

/* ---- 2. 渲染卡 ---- */
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box;font-family:"Microsoft YaHei","Segoe UI",sans-serif}
body{background:#000}
#card{width:1080px;background:#15181c;color:#e7e9ea;overflow:hidden;border-radius:0}
.hd{display:flex;align-items:center;gap:14px;padding:30px 40px 4px}
.xl{width:56px;height:56px;border-radius:14px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-size:40px;border:1px solid #2f3336;font-weight:700}
.who{font-size:30px;font-weight:800}.who span{color:#8b98a5;font-weight:500;font-size:26px}
.chip{margin-left:auto;font-size:22px;color:#1d9bf0;border:1px solid #1d9bf0;border-radius:20px;padding:4px 14px}
.tx{font-size:31px;line-height:1.38;padding:18px 40px 6px;font-weight:700;letter-spacing:.3px}
.dd{font-size:23px;line-height:1.5;color:#9aa4ad;padding:4px 40px 14px}
.g1{display:grid;gap:8px;margin:8px 40px 0}
.g1.n1{grid-template-columns:1fr}
.g1.n2{grid-template-columns:1fr 1fr}
.g1.n3{grid-template-columns:1fr 1fr;grid-template-rows:auto auto}
.g1.n3 .m0{grid-column:1 / span 2}
.m{border-radius:16px;overflow:hidden;border:1px solid #2f3336;background:#0b0b0b}
.m img{width:100%;display:block}
.ft{display:flex;justify-content:space-between;align-items:center;color:#8b98a5;font-size:22px;padding:20px 40px 26px;margin-top:16px;border-top:1px solid #2f3336}
.ft b{color:#e7e9ea}.tg{color:#f0a83c}
</style></head><body><div id="card">
 <div class="hd"><div class="xl">𝕏</div><div class="who"><span id="hd"></span> <span id="src">· X 原帖</span></div><div class="chip" id="chip">图文</div></div>
 <div class="tx" id="tx"></div>
 <div class="dd" id="dd"></div>
 <div id="g" class="g1 n1"></div>
 <div class="ft"><span>🕒 <span id="tm"></span> · <b id="lk">x.com</b></span><span class="tg">AI 日报 · 采集源</span></div>
</div><script>
window.renderCard=d=>{
 document.getElementById('hd').textContent=d.handle?('@'+d.handle):'X';
 document.getElementById('tx').textContent=d.title;
 const dd=document.getElementById('dd'); dd.textContent=d.desc||''; dd.style.display=d.desc?'':'none';
 document.getElementById('tm').textContent=d.time;
 document.getElementById('lk').textContent=(d.link||'').replace(/^https?:\\/\\//,'').slice(0,42);
 const g=document.getElementById('g'); g.className='g1 n'+Math.min(3,Math.max(1,d.images.length)); g.innerHTML='';
 d.images.forEach((src,i)=>{const w=document.createElement('div');w.className='m m'+i;const im=document.createElement('img');im.src=src;w.appendChild(im);g.appendChild(w);});
};
</script></body></html>`;
const cardHtml = path.join(OUT, '_card.html'); fs.writeFileSync(cardHtml, html, 'utf8');

const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1120, height: 1000, deviceScaleFactor: 1.5 });
await page.goto('file:///' + cardHtml.replace(/\\/g, '/'), { waitUntil: 'load', timeout: 30000 });

const manifest = { date: DATE, generatedAt: new Date().toISOString(), source: FEED, items: [] };
for (const it of chosen) {
  const id = 'tw-' + it.statusId;
  // 下图（pbs.twimg.com 经代理）
  const localImgs = [];
  for (let k = 0; k < it.images.length; k++) {
    const f = path.join(MEDIA, id + '_' + k + '.jpg');
    if (curlGet(it.images[k], f)) localImgs.push('file:///' + f.replace(/\\/g, '/'));
    if (localImgs.length >= 3) break;
  }
  const when = it.ts ? new Date(it.ts.getTime() + 8 * 3600 * 1000) : null;
  const time = when ? when.toISOString().slice(0, 16).replace('T', ' ') : '';
  const d = { handle: it.handle, title: it.title, desc: cleanExtra(it.desc, it.title), time, link: it.link, images: localImgs };
  await page.evaluate(x => window.renderCard(x), d);
  await page.evaluate('document.fonts.ready');
  await page.evaluate(async () => { await Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))); });
  const box = await (await page.$('#card')).boundingBox();
  const png = path.join(OUT, id + '.png');
  await page.screenshot({ path: png, type: 'png', clip: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } });
  const pngV = path.join(OUT, id + '-video.png');
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'crop=iw:min(ih\\,iw/1.26):0:0,scale=1260:-2', pngV], { stdio: 'ignore' }); } catch { fs.copyFileSync(png, pngV); }
  const sha = crypto.createHash('sha256').update(fs.readFileSync(pngV)).digest('hex');
  const rec = { event_id: id, title: it.title, handle: it.handle, statusId: it.statusId, original_url: it.link, published: it.pub, images_source: it.images, card_png: id + '.png', card_video_png: id + '-video.png', sha256: sha, via: ['xmon-rss'] };
  fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify(rec, null, 2), 'utf8');
  manifest.items.push(rec);
  process.stdout.write('.');
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'cards-' + DATE + '.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`\n完成 ${manifest.items.length} 张卡 → ${OUT}\nmanifest: cards-${DATE}.json`);
