// Сборщик новостей и мемов автоспорта -> news.json. Нужен Node 18+. Запуск: node collect.mjs
import { readFile, writeFile } from 'node:fs/promises';

const M = 'https://www.motorsport.com/rss/';
const R = (sub, q) => `https://www.reddit.com/r/${sub}/search.rss?q=${q}&restrict_sr=1&sort=top&t=month`;

// ===== НОВОСТИ: только эти источники =====
// url  — известный RSS. home — официальный сайт: RSS ищется автоматически (смотри лог).
// series: wec | imsa | f1 (F1 и F2) | gtwce | dtm | motogp | nascar | wrc ; без series — определяется по тексту
const NEWS = [
  { src: 'Motorsport.com', url: M + 'wec/news/', series: 'wec' },
  { src: 'Motorsport.com', url: M + 'imsa/news/', series: 'imsa' },
  { src: 'Motorsport.com', url: M + 'f1/news/', series: 'f1' },
  { src: 'Motorsport.com', url: M + 'motogp/news/', series: 'motogp' },
  { src: 'Motorsport.com', url: M + 'nascar-cup/news/', series: 'nascar' },
  { src: 'Motorsport.com', url: M + 'wrc/news/', series: 'wrc' },
  { src: 'Motorsport.com', url: M + 'dtm/news/', home: 'https://www.motorsport.com/dtm/', series: 'dtm', scrape: true },
  { src: 'Sportscar365', url: 'https://sportscar365.com/feed/' },
  { src: 'Formula1.com', url: 'https://www.formula1.com/content/fom-website/en/latest/all.xml', series: 'f1' },
  { src: 'FIA WEC', home: 'https://www.fiawec.com/en', series: 'wec' },
  { src: 'IMSA', home: 'https://www.imsa.com/news/', series: 'imsa' },
  { src: 'FIA Formula 2', home: 'https://www.fiaformula2.com/', series: 'f1' },
  { src: 'GT World Challenge Europe', home: 'https://gt-world-challenge-europe.com/', series: 'gtwce' },
  { src: 'MotoGP', home: 'https://www.motogp.com/en/news', series: 'motogp' },
  { src: 'NASCAR', home: 'https://www.nascar.com/news-media/', series: 'nascar' },
  { src: 'WRC', home: 'https://www.wrc.com/en/news', series: 'wrc' },
  { src: 'DTM', home: 'https://dtm.com/en/news/dtm', series: 'dtm', scrape: true },
];
// Принимаются статьи только с этих сайтов (всё остальное отбрасывается)
const OFFICIAL = ['fiawec.com', 'imsa.com', 'formula1.com', 'fiaformula2.com', 'gt-world-challenge-europe.com', 'motogp.com', 'nascar.com', 'wrc.com', 'dtm.com'];
const NEWS_HOSTS = [...OFFICIAL, 'motorsport.com', 'sportscar365.com'];

// ===== МЕМЫ (Reddit) =====
const MEMES = [
  { src: 'r/formuladank', url: 'https://www.reddit.com/r/formuladank/top/.rss?t=week', series: 'f1', kind: 'meme' },
  { src: 'r/MotoGP', url: R('MotoGP', 'meme'), series: 'motogp', kind: 'meme' },
  { src: 'r/NASCAR', url: R('NASCAR', 'meme'), series: 'nascar', kind: 'meme' },
  { src: 'r/WEC', url: R('WEC', 'meme'), series: 'wec', kind: 'meme' },
  { src: 'r/IMSA', url: R('IMSA', 'meme'), series: 'imsa', kind: 'meme' },
  { src: 'r/WRC', url: R('WRC', 'meme'), series: 'wrc', kind: 'meme' },
];
const MEME_HOSTS = ['reddit.com'];

const AGE = { news: 45 * 864e5, meme: 14 * 864e5 };   // какие записи берём из лент (на сайте потом остаётся неделя от самой свежей)
const KEEP = { news: 45 * 864e5, meme: 30 * 864e5 };  // сколько хранить в файле
const TOP = { news: 12, meme: 20 };                   // сколько лучших записей оставлять на серию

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
      sum: f.kind === 'meme' ? '' : strip(tag(b, 'description') || tag(b, 'summary')).slice(0, 180), // коротко: авторские права
      src: f.src, kind: f.kind || 'news', series: f.series || null,
    };
  }).filter(i => i.title && /^https?:/.test(i.url));
}

const DETECT = [
  ['wec', /\bwec\b|le mans|hypercar/i], ['imsa', /imsa|daytona|sebring|petit le mans/i],
  ['gtwce', /gt world challenge|\bgtwc\b|spa 24|endurance cup/i], ['dtm', /\bdtm\b|deutsche tourenwagen/i], ['motogp', /motogp|moto2|moto3/i],
  ['nascar', /nascar/i], ['wrc', /\bwrc\b|rally/i], ['f1', /formula 1|formula one|\bf1\b|\bf2\b|formula 2/i],
];
const detect = t => (DETECT.find(([, re]) => re.test(t)) || [])[0] || null;
const HOT = /disqualif|banned|cancel|confirm|announce|breaking|crash|penalt|retire|suspend/i;
const RUMOR = /rumou?r|reportedly|speculat|gossip|linked (with|to)|tipped|insider|sources? (say|claim|suggest)/i;
// Малоинформативное: галереи, билеты, «где смотреть», опросы и т.п.
const LOWVALUE = /\b(gallery|photos?|in pictures|podcast|quiz|poll|betting|odds|tickets?|where to watch|how to watch|live ?stream|live ?blog|wallpaper|merch|giveaway|sweepstakes)\b/i;

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const inList = (h, list) => list.some(d => h === d || h.endsWith('.' + d));
const okHost = i => inList(host(i.url), i.kind === 'meme' ? MEME_HOSTS : NEWS_HOSTS);

// Оценка качества: официальный источник, подтверждение другими изданиями, содержательность
const score = i => {
  let s = 0;
  if (inList(host(i.url), OFFICIAL)) s += 2;
  s += 3 * (i.also || []).length;
  if ((i.sum || '').length >= 80) s += 1;
  if (i.hot) s += 1;
  if (i.rumor) s -= 2;
  return s;
};

const words = t => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 3));
const similar = (a, b) => {
  const A = words(a), B = words(b); if (!A.size || !B.size) return false;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n) > 0.5;
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = (url, ua) => fetch(url, { headers: { 'User-Agent': ua, Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*' }, signal: AbortSignal.timeout(15000) });
const UA = 'motofeed/1.0 (personal news aggregator)';
const COMMON = ['/feed/', '/rss', '/rss.xml', '/feed.xml', '/news/feed/', '/news/rss', '/en/rss', '/en/rss.xml', '/en/news/rss', '/rss/news'];

// Запасной вариант, если у сайта нет RSS: берём ссылки на статьи прямо со страницы новостей.
// Дату ищем рядом со ссылкой, а если её нет, считаем датой момент, когда ссылка впервые попала к нам.
async function scrapePage(f) {
  const r = await get(f.home, UA);
  if (!r.ok) return [];
  const html = await r.text(), base = new URL(f.home), seen = new Set(), out = [];
  const same = h => h.replace(/^www\./, '');
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url; try { url = new URL(m[1], base); } catch { continue; }
    if (same(url.hostname) !== same(base.hostname)) continue;
    if (!/\/news\//i.test(url.pathname) || url.pathname.replace(/\/$/, '') === base.pathname.replace(/\/$/, '')) continue;
    const title = strip(m[2]);
    if (title.length < 25 || title.length > 220 || seen.has(url.href)) continue;
    seen.add(url.href);
    // ближайшая к ссылке дата (до или после неё)
    const from = Math.max(0, m.index - 300), end = m.index + m[0].length;
    const zone = html.slice(from, end + 300);
    let best = null;
    for (const dm of zone.matchAll(/(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4})/g)) {
      const pos = from + dm.index, dist = pos < m.index ? m.index - pos : Math.max(0, pos - end);
      const t = dm[1] ? new Date(`${dm[1]}-${dm[2]}-${dm[3]}`) : new Date(`${dm[6]}-${dm[5].padStart(2, '0')}-${dm[4].padStart(2, '0')}`);
      if (!isNaN(t) && (!best || dist < best.dist)) best = { dist, t };
    }
    const d = best ? best.t : null;
    out.push({ title, url: url.href, ts: d && !isNaN(d) ? d.getTime() : Date.now(), sum: '', src: f.src, kind: 'news', series: f.series || null });
  }
  return out.slice(0, 30);
}

// Новости: известный RSS либо автопоиск RSS на официальном сайте
async function loadNews(f) {
  const cand = f.url ? [f.url] : [];
  if (f.home) {
    try {
      const r = await get(f.home, UA);
      if (r.ok) {
        const html = await r.text();
        for (const m of html.matchAll(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/gi)) {
          const h = (m[0].match(/href=["']([^"']+)["']/i) || [])[1];
          if (h) cand.push(new URL(h, f.home).href);
        }
      }
    } catch { /* сайт не открылся: пробуем типовые адреса */ }
    COMMON.forEach(p => cand.push(new URL(p, f.home).href));
  }
  for (const u of [...new Set(cand)]) {
    try {
      const r = await get(u, UA);
      if (!r.ok) continue;
      const items = parse(await r.text(), f);
      if (items.length) return { items, used: u };
    } catch { /* следующий адрес */ }
  }
  if (f.scrape && f.home) {
    try { const items = await scrapePage(f); if (items.length) return { items, used: f.home + ' (страница, без RSS)' }; } catch { /* не открылась */ }
  }
  throw new Error('RSS не найден');
}

// Мемы: Reddit, при 429 ждём и пробуем ещё раз
async function loadMeme(f) {
  for (let k = 0; k < 2; k++) {
    const r = await get(f.url, 'web:racingnews:v1.0 (RSS reader)');
    if (r.status === 429 && k === 0) { await sleep(8000); continue; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { items: parse(await r.text(), f), used: f.url };
  }
}

// <<COLLECT
const results = [];
const settled = await Promise.allSettled(NEWS.map(loadNews));
settled.forEach((r, k) => results.push(r.status === 'fulfilled'
  ? { status: 'fulfilled', value: r.value.items, label: NEWS[k].src + ' ' + r.value.used }
  : { status: 'rejected', reason: r.reason, label: NEWS[k].src + ' ' + (NEWS[k].url || NEWS[k].home) }));
for (const f of MEMES) { // мемы по одному, с паузой
  await sleep(4000);
  try { const r = await loadMeme(f); results.push({ status: 'fulfilled', value: r.items, label: f.src + ' ' + r.used }); }
  catch (e) { results.push({ status: 'rejected', reason: e, label: f.src + ' ' + f.url }); }
}
results.forEach(r => console.log(r.status === 'fulfilled' ? 'OK  ' : 'FAIL', r.label, r.status === 'fulfilled' ? r.value.length : r.reason.message));
// COLLECT>>

// ===== Перевод заголовков и описаний новостей (английский -> русский и украинский) =====
// Если в GitHub добавлен секрет ANTHROPIC_API_KEY, переводит Claude (лучшее качество).
// Без ключа используется бесплатный запасной переводчик (качество ниже, возможны сбои).
const TR_LANGS = ['ru', 'uk'];
async function translateClaude(list) {
  const prompt = 'Translate these motorsport news headlines and short summaries from English into Russian and Ukrainian. '
    + 'Be accurate and natural. Keep names of people, teams, circuits, series (WEC, IMSA, F1, MotoGP, NASCAR, WRC, DTM, GT World Challenge) and car models in Latin script where that is the usual practice; keep numbers and dates unchanged. '
    + 'If a summary is empty, return an empty string for it. Return ONLY a JSON array, no commentary: '
    + '[{"id":0,"ru":{"title":"...","sum":"..."},"uk":{"title":"...","sum":"..."}}]. Input: ' + JSON.stringify(list);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.TRANSLATE_MODEL || 'claude-haiku-5-5', max_tokens: 8000, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(90000),
  });
  if (!r.ok) throw new Error('Claude API HTTP ' + r.status);
  const j = await r.json();
  const txt = (j.content || []).map(b => b.text || '').join('').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim();
  const out = new Map();
  for (const a of JSON.parse(txt)) if (a && typeof a.id === 'number') out.set(a.id, { ru: a.ru, uk: a.uk });
  return out;
}
async function freeTranslate(text, tl) {
  if (!text) return '';
  const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + tl + '&dt=t&q=' + encodeURIComponent(text);
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('переводчик HTTP ' + r.status);
  const j = await r.json();
  return (j[0] || []).map(x => x[0]).join('');
}
async function translateFree(list) {
  const out = new Map();
  for (const it of list) {
    const o = {};
    for (const l of TR_LANGS) { o[l] = { title: await freeTranslate(it.title, l), sum: await freeTranslate(it.sum, l) }; await sleep(250); }
    out.set(it.id, o);
  }
  return out;
}
// Переводим только то, чего ещё нет: уже переведённое хранится в news.json и не тратится повторно
async function addTranslations(items) {
  const todo = items.filter(i => i.kind === 'news' && !(i.tr && i.tr.ru && i.tr.uk));
  if (!todo.length) return 0;
  const useClaude = !!process.env.ANTHROPIC_API_KEY;
  let done = 0;
  for (let k = 0; k < todo.length; k += 15) {
    const chunk = todo.slice(k, k + 15);
    const list = chunk.map((it, n) => ({ id: n, title: it.title, sum: it.sum || '' }));
    let res;
    try { res = useClaude ? await translateClaude(list) : await translateFree(list); }
    catch (e) { console.log('Перевод не удался:', e.message); break; }
    chunk.forEach((it, n) => {
      const t = res.get(n);
      if (t && t.ru && t.uk && t.ru.title && t.uk.title) {
        it.tr = { ru: { title: String(t.ru.title), sum: String(t.ru.sum || '') }, uk: { title: String(t.uk.title), sum: String(t.uk.sum || '') } };
        done++;
      }
    });
  }
  console.log('Переведено записей:', done, 'из', todo.length, useClaude ? '(Claude)' : '(бесплатный переводчик)');
  return done;
}

// --- Накопление: берём только НОВОЕ, старое не теряем, файл меняем только если что-то изменилось ---
let old = [];
try { old = JSON.parse(await readFile('news.json', 'utf8')).items || []; } catch { /* первого файла ещё нет */ }
const oldStr = JSON.stringify(old);
const now = Date.now();

const fresh = results.filter(r => r.status === 'fulfilled').flatMap(r => r.value)
  .map(i => ({ ...i, series: i.series || detect(i.title + ' ' + i.sum) }))
  .filter(i => i.series && okHost(i) && now - i.ts < AGE[i.kind] && i.ts <= now + 3600e3)
  .filter(i => i.kind === 'meme' || (i.title.length >= 25 && !LOWVALUE.test(i.title)));

const merged = old.filter(i => okHost(i) && now - i.ts < KEEP[i.kind]); // записи с неразрешённых сайтов из старого файла тоже убираем
let added = 0;
fresh.sort((a, b) => b.ts - a.ts).forEach(i => {
  if (merged.some(o => o.url === i.url)) return; // уже есть
  const twin = merged.find(o => o.series === i.series && o.kind === i.kind && similar(o.title, i.title));
  if (twin) { // та же новость из другого источника: не повторяем, а отмечаем
    if (twin.src !== i.src && !(twin.also || []).includes(i.src)) twin.also = [...(twin.also || []), i.src];
    return;
  }
  merged.push({ ...i, hot: i.kind === 'news' && HOT.test(i.title + ' ' + i.sum), rumor: i.kind === 'news' && RUMOR.test(i.title + ' ' + i.sum) });
  added++;
});

// Новости: оставляем только неделю назад от самой свежей новости каждой серии
const newest = {};
merged.forEach(i => { if (i.kind === 'news') newest[i.series] = Math.max(newest[i.series] || 0, i.ts); });
const windowed = merged.filter(i => i.kind !== 'news' || i.ts >= newest[i.series] - 7 * 864e5);

// Оставляем только лучшие записи по каждой серии и разделу, потом сортируем по дате
const groups = {};
windowed.forEach(i => { (groups[i.series + i.kind] ||= []).push(i); });
const count = {};
const out = Object.entries(groups).flatMap(([k, g]) => {
  const best = g.sort((a, b) => (score(b) - score(a)) || (b.ts - a.ts)).slice(0, TOP[g[0].kind]);
  count[k] = best.length; return best;
}).sort((a, b) => b.ts - a.ts);

await addTranslations(out);

if (JSON.stringify(out) === oldStr) {
  console.log('Новых новостей нет, news.json не меняю.');
} else {
  await writeFile('news.json', JSON.stringify({ updated: now, items: out }));
  console.log('Добавлено новых:', added, '| всего на сайте:', out.length, count);
}
