/* 云端推文卡片引擎（GitHub Actions 跑）  2026-12-11
 * 拉 xmon RSS → 逐条调 x-post2image 渲「原生推特卡」PNG → 写 manifest → 推媒体仓(ai-daily-media) + manifest 进 Pages。
 * 无浏览器登录、不访问 x.com（x-post2image 用 fxtwitter 公开 JSON 本地渲）。
 * env: XMON_FEED, DATE, LIMIT, XP2I_DIR(克隆的 x-post2image 目录), MEDIA_TOKEN, MEDIA_REPO, PAGES_DEPLOY(可选)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FEED = process.env.XMON_FEED || 'https://siweimidu.github.io/ai-daily-xmon/feed.xml';
const DATE = process.env.DATE || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const LIMIT = Number(process.env.LIMIT || 16);
const XP2I = process.env.XP2I_DIR || 'xp2i';
const OUT = path.join('cards', 'out', DATE); const MEDIA = path.join(OUT, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); };
const xml = await get(FEED);
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
const gg = (b, t) => { const m = b.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
const dec = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x2F;/g, '/');
let list = items.map(it => { const link = gg(it, 'link'); const m = link.match(/status\/(\d+)/); if (!m) return null; const pub = gg(it, 'pubDate'); let ts; try { ts = new Date(pub); } catch { } return { sid: m[1], title: dec(gg(it, 'title')), link, pub, ts }; }).filter(Boolean).filter(x => x.ts && (Date.now() - x.ts.getTime() < 36 * 3600e3));
list.sort((a, b) => b.ts - a.ts); list = list.slice(0, LIMIT);

const manifest = { date: DATE, generatedAt: new Date().toISOString(), items: [] };
for (const x of list) {
  const png = path.resolve(OUT, 'tw-' + x.sid + '.png');
  let translated = true, serr = '';
  const runX = (extra, tmo) => execFileSync('node', ['scripts/x-post2image.mjs', x.link, '--out', png, '--theme', 'light', '--layout', 'auto', '--width', '1200', '--scale', '1', '--json', ...extra], { cwd: path.resolve(XP2I), stdio: 'pipe', timeout: tmo });
  try { runX(['--translate', 'zh-CN', '--translation-provider', 'google'], 240000); }
  catch (e) { translated = false; serr = String((e.stderr || e.stdout || e.message || '')).replace(/\s+/g, ' ').slice(-300); try { fs.rmSync(png, { force: true }); } catch { }
    try { runX([], 120000); console.log('  untranslated-fallback ' + x.sid); } catch (e2) { console.log('skip ' + x.sid + ' :: ' + serr); try { fs.rmSync(png, { force: true }); } catch { } continue; } }
  if (!fs.existsSync(png)) { console.log('skip ' + x.sid + ' (no png)'); continue; }
  // 1.26:1 上片版
  const pngV = path.join(OUT, 'tw-' + x.sid + '-video.png');
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'crop=iw:min(ih\\,iw/1.26):0:0,scale=1260:-2', pngV], { stdio: 'ignore' }); } catch { fs.copyFileSync(png, pngV); }
  manifest.items.push({ event_id: 'tw-' + x.sid, title: x.title, statusId: x.sid, original_url: x.link, published: x.pub, translated, card_png: 'tw-' + x.sid + '.png', card_video_png: 'tw-' + x.sid + '-video.png', via: ['xmon-rss', 'x-post2image'] });
  console.log('ok ' + x.sid);
}
fs.writeFileSync(path.join(OUT, 'cards-' + DATE + '.json'), JSON.stringify(manifest, null, 2));
console.log(`cards: ${manifest.items.length} / ${list.length}`);

// 推媒体仓（有 MEDIA_TOKEN 才推）+ manifest 落站点
const MT = process.env.MEDIA_TOKEN, MR = process.env.MEDIA_REPO;
if (MT && MR) {
  try {
    execFileSync('git', ['clone', '--depth', '1', `https://x-access-token:${MT}@github.com/${MR}.git`, '/tmp/media'], { stdio: 'inherit' });
    fs.mkdirSync(`/tmp/media/cards/${DATE}`, { recursive: true });
    for (const f of fs.readdirSync(OUT)) if (/\.(png|json)$/.test(f) && f.startsWith('tw-') || f === 'cards-' + DATE + '.json') fs.copyFileSync(path.join(OUT, f), `/tmp/media/cards/${DATE}/${f}`);
    execFileSync('git', ['-C', '/tmp/media', 'add', '-A']);
    execFileSync('git', ['-C', '/tmp/media', '-c', 'user.name=ai-ribao-bot', '-c', 'user.email=bot@local', 'commit', '-m', `cards ${DATE}`], { stdio: 'inherit' });
    execFileSync('git', ['-C', '/tmp/media', 'push'], { stdio: 'inherit' });
    console.log('media pushed to ' + MR);
  } catch (e) { console.log('media push skipped/failed: ' + e.message); }
}
try { fs.mkdirSync('data/digests/site/api', { recursive: true }); fs.copyFileSync(path.join(OUT, 'cards-' + DATE + '.json'), 'data/digests/site/api/cards-' + DATE + '.json'); console.log('manifest -> data/digests/site/api/'); } catch (e) { console.log('manifest copy fail ' + e.message); }
