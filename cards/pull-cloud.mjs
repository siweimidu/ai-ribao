/* 本地拉取云端卡片：pull-cloud.mjs  2026-12-11
 *   node pull-cloud.mjs --manifest=<url|file of cards-<date>.json> --out=<runDir>
 * 从云端(HTTP)或本地目录，把卡片清单 + 卡片 PNG 拉到本地 runDir/卡片/，写 cloud-cards.json。
 * 纯 HTTP/文件复制，零浏览器。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
function arg(k, d) { const p = process.argv.slice(2).find(x => x.startsWith('--' + k + '=')); return p ? p.slice(k.length + 3) : d; }
const MAN = arg('manifest', ''); const OUT = arg('out', 'runs/pull');
if (!MAN) { console.error('需要 --manifest=<cards-<date>.json>'); process.exit(1); }
const cardDir = path.join(OUT, '卡片'); fs.mkdirSync(cardDir, { recursive: true });

const isHttp = /^https?:/.test(MAN);
let manifest, base;
if (isHttp) {
  const tmp = path.join(OUT, '_manifest.json');
  execFileSync('curl.exe', ['-s', '--compressed', '--max-time', '60', '-x', 'http://127.0.0.1:7897', '-o', tmp, MAN], { stdio: 'ignore' });
  if (!fs.existsSync(tmp) || fs.statSync(tmp).size < 20) execFileSync('curl.exe', ['-s', '--compressed', '--max-time', '60', '-o', tmp, MAN], { stdio: 'ignore' });
  manifest = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  base = MAN.replace(/[^/]+$/, '');
} else {
  manifest = JSON.parse(fs.readFileSync(MAN, 'utf8'));
  base = path.dirname(path.resolve(MAN)) + path.sep;
}

function grab(name) {
  const dst = path.join(cardDir, name);
  if (isHttp) { try { execFileSync('curl.exe', ['-s', '--compressed', '--max-time', '60', '-x', 'http://127.0.0.1:7897', '-o', dst, base + name], { stdio: 'ignore' }); } catch { } if (!fs.existsSync(dst) || fs.statSync(dst).size < 500) { try { execFileSync('curl.exe', ['-s', '--compressed', '--max-time', '60', '-o', dst, base + name], { stdio: 'ignore' }); } catch { } } }
  else { fs.copyFileSync(base + name, dst); }
  return fs.existsSync(dst) && fs.statSync(dst).size > 500 ? name : null;
}
const out = [];
for (const it of manifest.items || []) {
  const v = grab(it.card_video_png); const full = grab(it.card_png);
  out.push({ ...it, local_video_png: v ? path.join('卡片', v) : null, local_png: full ? path.join('卡片', full) : null });
}
fs.writeFileSync(path.join(OUT, 'cloud-cards.json'), JSON.stringify({ date: manifest.date, count: out.length, items: out }, null, 2), 'utf8');
console.log(`pull-cloud: ${out.length} 条 → ${OUT}\\卡片\\　清单 cloud-cards.json`);
