// Сборщик новостей и мемов автоспорта -> news.json. Нужен Node 18+. Запуск: node collect.mjs
import { writeFile } from 'node:fs/promises';

const M = 'https://www.motorsport.com/rss/';
const R = (sub, q) => `https://www.reddit.com/r/${sub}/search.rss?q=${q}&restrict_sr=1&sort=top&t=month`;
// series: wec | imsa | f1 | gtwce | motogp | nascar | wrc ; без series — определяется по тексту
const FEEDS = [
  { src: 'Motorsport.com', url: M + 'f1/news/', series: 'f1' },
  { src: 'Motorsport.com', url: M + 'wec/news/', series: 'wec' },
  { src: 'Motorsport.com', url: M + 'imsa/news/', series: 'imsa' },
  { src: 'Motorsport.com', url: M + 'gt/news/', series: 'gtwce' },
  { src: 'Motorsport.com', url: M + 'motogp/news/', series: 'motogp' },
  { src: 'Motorsport.com', url: M + 'nascar-cup/news/', series: 'nascar' },
  { src: 'Motorsport.com', url: M + 'wrc/news/', series: 'wrc' },
  { src: 'Sportscar365', url: 'https://sportscar365.com/feed/' },
  { src: 'The Race', url: 'https://the-race.com/feed/' },
  { src: 'RaceFans', url: 'https://www.racefans.net/feed/', series: 'f1' },
  { src: 'Formula1.com', url: 'https://www.formula1.com/content/fom-website/en/latest/all.xml', series: 'f1' },
  // мемы (Reddit)
  { src: 'r/formuladank', url: 'https://www.reddit.com/r/formuladank/top/.rss?t=week', series: 'f1', kind: 'meme' },
  { src: 'r/MotoGP', url: R('MotoGP', 'meme'), series: 'motogp', kind: 'meme' },
  { src: 'r/NASCAR', url: R('NASCAR', 'meme'), series: 'nascar', kind: 'meme' },
  { src: 'r/WEC', url: R('WEC', 'meme'), series: 'wec', kind: 'meme' },
  { src: 'r/IMSA', url: R('IMSA', 'meme'), series: 'imsa', kind: 'meme' },
  { src: 'r/WRC', url: R('WRC', 'meme'), series: 'wrc', kind: 'meme' },
];
const AGE = { news: 72 * 3600e3, meme: 14 * 864e5 };
const LIMIT = 40;

const strip = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>', 'i')); return m ? m[1] : ''; };

function parse(xml, f) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.map(b => {
    const href = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1];
    const d = new Date(strip(tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published')));
    return {
      title: strip(tag(b, 'title')), url: href || strip(tag(b, 'link')),
      ts: isNaN(d) ? Date.now() : d.getTime(),
      sum: f.kind === 'meme' ? '' : strip(tag(b, 'description') || tag(b, 'summary')).slice(0, 180),
      src: f.src, kind: f.kind || 'news', series: f.series || null,
    };
  }).filter(i => i.title && /^https?:/.test(i.url));
}

const DETECT = [
  ['wec', /\bwec\b|le mans|hypercar/i], ['imsa', /imsa|daytona|sebring|petit le mans/i],
  ['gtwce', /gt world challenge|\bgtwc\b|spa 24|endurance cup/i], ['motogp', /motogp|moto2|moto3/i],
  ['nascar', /nascar/i], ['wrc', /\bwrc\b|rally/i], ['f1', /formula 1|formula one|\bf1\b|\bf2\b|formula 2/i],
];
const detect = t => (DETECT.find(([, re]) => re.test(t)) || [])[0] || null;
const HOT = /disqualif|banned|cancel|confirm|announce|breaking|crash|penalt|retire|suspend/i;

const words = t => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 3));
const similar = (a, b) => {
  const A = words(a), B = words(b); if (!A.size || !B.size) return false;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n) > 0.6;
};

const results = await Promise.allSettled(FEEDS.map(async f => {
  const r = await fetch(f.url, { headers: { 'User-Agent': 'motofeed/1.0 (personal news aggregator)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return parse(await r.text(), f);
}));
results.forEach((r, k) => console.log(r.status === 'fulfilled' ? 'OK  ' : 'FAIL', FEEDS[k].url, r.status === 'fulfilled' ? r.value.length : r.reason.message));

const now = Date.now(), out = [], count = {};
results.filter(r => r.status === 'fulfilled').flatMap(r => r.value)
  .map(i => ({ ...i, series: i.series || detect(i.title + ' ' + i.sum) }))
  .filter(i => i.series && now - i.ts < AGE[i.kind] && i.ts <= now + 3600e3)
  .sort((a, b) => b.ts - a.ts)
  .forEach(i => {
    const key = i.series + i.kind;
    if ((count[key] || 0) >= LIMIT) return;
    if (out.some(o => o.series === i.series && o.kind === i.kind && similar(o.title, i.title))) return;
    count[key] = (count[key] || 0) + 1;
    out.push({ ...i, hot: i.kind === 'news' && HOT.test(i.title + ' ' + i.sum) });
  });

await writeFile('news.json', JSON.stringify({ updated: now, items: out }));
console.log('items:', out.length, count);
