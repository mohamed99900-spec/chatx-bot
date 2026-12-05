// Chat X Telegram Bot — Cloudflare Worker (free, no paid API keys)
// Env vars: BOT_TOKEN (from @BotFather), WEBHOOK_SECRET (any random string)

const TELE = 'https://api.telegram.org/bot';

async function j(url, ms = 7000, init) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, Object.assign({ signal: c.signal }, init || {}));
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; } finally { clearTimeout(t); }
}
async function txt(url, ms = 9000, init) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, Object.assign({ signal: c.signal }, init || {}));
    if (!r.ok) return '';
    return await r.text();
  } catch (e) { return ''; } finally { clearTimeout(t); }
}

const isAr = s => /[\u0600-\u06FF]/.test(s);
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function keywords(q) {
  const stop = new Set(['في', 'من', 'على', 'عن', 'إلى', 'الى', 'هو', 'هي', 'ما', 'ماذا', 'ايه', 'إيه', 'كيف', 'ازاي', 'إزاي', 'ليه', 'لماذا', 'امتى', 'متى', 'فين', 'أين', 'اين', 'كم', 'كام', 'هل', 'the', 'a', 'an', 'of', 'is', 'are', 'was', 'were', 'what', 'who', 'when', 'where', 'why', 'how', 'which', 'and', 'or', 'to', 'in', 'on', 'for', 'about']);
  return q.replace(/[؟?.,!،]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !stop.has(w.toLowerCase())).slice(0, 8).join(' ');
}

// ---------- sources ----------
async function wiki(lang, q, n = 5) {
  const d = await j(`https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q.slice(0, 200))}&gsrlimit=${n}&prop=extracts&explaintext=1&exintro=0&exlimit=max&format=json&origin=*`);
  const pages = (d && d.query && d.query.pages) ? Object.values(d.query.pages) : [];
  return pages.filter(p => p.extract && p.extract.length > 40).map(p => ({
    title: p.title, text: p.extract.slice(0, 4000),
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    site: lang === 'ar' ? 'ويكيبيديا' : 'Wikipedia', q: 2
  }));
}
async function wikimedia(lang, q, n = 4) {
  const d = await j(`https://api.wikimedia.org/core/v1/wikipedia/${lang}/search/page?q=${encodeURIComponent(q.slice(0, 200))}&limit=${n}`);
  return ((d && d.pages) || []).map(p => ({
    title: p.title, text: strip(p.excerpt), url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.key || p.title)}`,
    site: 'Wikimedia', q: 2
  }));
}
async function openalex(q) {
  const d = await j(`https://api.openalex.org/works?search=${encodeURIComponent(q.slice(0, 200))}&per-page=5&mailto=chatx@mofarag.dev`);
  const inv = w => { if (!w) return ''; const a = []; for (const k in w) for (const i of w[k]) a[i] = k; return a.filter(Boolean).join(' '); };
  return ((d && d.results) || []).filter(x => x.title).map(x => ({
    title: x.title + (x.publication_year ? ' (' + x.publication_year + ')' : ''),
    text: (x.title + '. ' + inv(x.abstract_inverted_index)).slice(0, 1500),
    url: x.doi || x.id, site: 'OpenAlex', q: 3
  }));
}
async function crossref(q) {
  const d = await j(`https://api.crossref.org/works?query=${encodeURIComponent(q.slice(0, 200))}&rows=4&select=title,DOI,author,issued,abstract,container-title`);
  return (((d && d.message && d.message.items) || [])).filter(x => x.title && x.title[0]).map(x => ({
    title: x.title[0],
    text: (x.title[0] + '. ' + strip(x.abstract || '') + (x['container-title'] && x['container-title'][0] ? ' | ' + x['container-title'][0] : '') + (x.issued && x.issued['date-parts'] ? ' (' + x.issued['date-parts'][0][0] + ')' : '')).slice(0, 1400),
    url: 'https://doi.org/' + x.DOI, site: 'Crossref', q: 3
  }));
}
async function pubmed(q) {
  const s = await j(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=${encodeURIComponent(q.slice(0, 200))}`);
  const ids = (s && s.esearchresult && s.esearchresult.idlist) || [];
  if (!ids.length) return [];
  const d = await j(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`);
  const res = (d && d.result) || {};
  return ids.map(id => res[id]).filter(x => x && x.title).map(x => ({
    title: strip(x.title), text: (strip(x.title) + '. ' + (x.fulljournalname || x.source || '') + ' — ' + (x.pubdate || '') + ' (PMID ' + x.uid + ')').slice(0, 700),
    url: 'https://pubmed.ncbi.nlm.nih.gov/' + x.uid + '/', site: 'PubMed', q: 3
  }));
}
async function doaj(q) {
  const d = await j(`https://doaj.org/api/search/articles/${encodeURIComponent(q.slice(0, 200))}?pageSize=4`);
  return (((d && d.results) || [])).map(r => r.bibjson || {}).filter(b => b.title).map(b => ({
    title: b.title, text: (b.title + '. ' + strip(b.abstract || '')).slice(0, 1400),
    url: (b.link && b.link[0] && b.link[0].url) || 'https://doaj.org/', site: 'DOAJ', q: 3
  }));
}
async function worldbank(q) {
  const c = /مصر|egypt/i.test(q) ? 'EGY' : /السعودي|saudi/i.test(q) ? 'SAU' : /امريكا|أمريكا|united states|usa/i.test(q) ? 'USA' : /الامارات|الإمارات|emirates|uae/i.test(q) ? 'ARE' : /المغرب|morocco/i.test(q) ? 'MAR' : /الجزائر|algeria/i.test(q) ? 'DZA' : /تونس|tunisia/i.test(q) ? 'TUN' : '';
  if (!c) return [];
  const ind = /ناتج|اقتصاد|gdp/i.test(q) ? 'NY.GDP.MKTP.CD' : /بطال|unemploy/i.test(q) ? 'SL.UEM.TOTL.ZS' : /تضخم|inflation/i.test(q) ? 'FP.CPI.TOTL.ZG' : 'SP.POP.TOTL';
  const d = await j(`https://api.worldbank.org/v2/country/${c}/indicator/${ind}?format=json&per_page=8&date=2019:2026`);
  const rows = (d && d[1]) || [];
  return rows.filter(r => r && r.value).slice(0, 5).map(r => ({
    title: 'World Bank — ' + r.indicator.value + ' — ' + r.country.value + ' ' + r.date,
    text: r.indicator.value + ': ' + r.value + ' (' + r.date + ', ' + r.country.value + ')',
    url: 'https://data.worldbank.org/indicator/' + ind + '?locations=' + c, site: 'World Bank', q: 3
  }));
}
async function govuk(q) {
  const d = await j(`https://www.gov.uk/api/search.json?q=${encodeURIComponent(q.slice(0, 200))}&count=3`);
  return (((d && d.results) || [])).filter(x => x.title).map(x => ({
    title: x.title, text: (x.title + '. ' + (x.description || '')).slice(0, 900),
    url: 'https://www.gov.uk' + (x.link || ''), site: 'GOV.UK', q: 3
  }));
}
async function openlib(q) {
  const d = await j(`https://openlibrary.org/search.json?q=${encodeURIComponent(q.slice(0, 200))}&limit=3&fields=title,author_name,first_publish_year,key`);
  return (((d && d.docs) || [])).map(x => ({
    title: x.title, text: 'كتاب: ' + x.title + (x.author_name ? ' — ' + x.author_name.slice(0, 2).join(', ') : '') + (x.first_publish_year ? ' (' + x.first_publish_year + ')' : ''),
    url: 'https://openlibrary.org' + x.key, site: 'Open Library', q: 2
  }));
}
async function websearch(q) {
  const r = await txt('https://r.jina.ai/https://freeserp.ai/api.php?index=web&q=' + encodeURIComponent(q.slice(0, 200)), 9000);
  if (!r) return [];
  const out = [];
  const re = /(?:^|\n)\s*\d+\.\s*(.+?)\n\s*(https?:\/\/[^\s)]+)/g;
  let m;
  while ((m = re.exec(r)) && out.length < 5) out.push({ title: m[1].slice(0, 90), text: m[1].slice(0, 600), url: m[2], site: 'ويب', q: 1 });
  return out;
}

function dedupe(list) {
  const seen = new Set(); const out = [];
  for (const x of list) {
    const k = (x.site || '') + (x.title || '');
    if (seen.has(k)) continue;
    seen.add(k); out.push(x);
  }
  return out;
}

async function retrieve(q) {
  const ar = isAr(q); const kw = keywords(q) || q;
  const lang = ar ? 'ar' : 'en';
  const jobs = [
    wiki(lang, kw, 5),
    wikimedia(lang, kw, 4),
    openalex(ar ? (kw || q) : kw),
    crossref(kw),
    pubmed(kw),
    doaj(kw),
    worldbank(q),
    govuk(kw),
    openlib(kw),
    websearch(q)
  ];
  const res = await Promise.allSettled(jobs);
  let all = [];
  res.forEach(r => { if (r.status === 'fulfilled' && Array.isArray(r.value)) all = all.concat(r.value); });
  all = dedupe(all);
  // rank: relevance-ish by keyword hits, then source quality
  const norm = t => String(t).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const keys = kw.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  all.forEach(x => {
    const h = norm((x.title || '') + ' ' + (x.text || ''));
    x.sc = keys.reduce((n, k) => n + (h.indexOf(norm(k)) >= 0 ? 1 : 0), 0) + (x.q || 0);
  });
  all.sort((a, b) => b.sc - a.sc);
  const per = {}; const out = []; let chars = 0;
  for (const x of all) {
    if (out.length >= 10 || chars > 12000) break;
    const k = x.site || '';
    if ((per[k] = (per[k] || 0) + 1) > 4) continue;
    out.push(x); chars += Math.min((x.text || '').length, 1500);
  }
  return out;
}

// ---------- answer ----------
async function ask(env, sys, user) {
  // 1) Cloudflare Workers AI (free tier, bound in the Worker settings)
  if (env && env.AI) {
    try {
      const r = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
        messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
        max_tokens: 1200
      });
      const t = (r && (r.response || (r.result && r.result.response))) || '';
      if (t && String(t).length > 5) return String(t).trim();
    } catch (e) {}
  }
  // 2) apiaifree (keyless)
  const d = await j('https://api.apiaifree.com/v1/chat/completions', 40000, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4o-mini', stream: false, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
  });
  let t = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
  if (t && String(t).length > 5) return String(t).trim();
  // 3) Pollinations POST
  const d2 = await j('https://text.pollinations.ai/openai', 40000, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'openai', private: true, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
  });
  t = d2 && d2.choices && d2.choices[0] && d2.choices[0].message && d2.choices[0].message.content;
  if (t && String(t).length > 5) return String(t).trim();
  // 4) Pollinations GET (no system prompt; put the rules into the user text)
  const t3 = await txt('https://text.pollinations.ai/' + encodeURIComponent((sys.slice(-900) + '\n\n' + user).slice(0, 3000)) + '?model=openai', 35000);
  return (t3 || '').trim();
}

function attribute(answer, srcs) {
  const norm = t => String(t).replace(/[\s,\.\u066C\u060C]/g, '');
  const nums = [...new Set([...answer.matchAll(/\d[\d,\.]{2,}/g)].map(m => m[0].replace(/[,\.]/g, '')).filter(x => x.length >= 3 && !(x.length === 4 && /^(19|20)/.test(x))))]
    .sort((a, b) => b.length - a.length).slice(0, 3);
  const lines = []; let missing = 0;
  for (const nu of nums) {
    const hit = srcs.find(x => norm(x.text).indexOf(nu) >= 0 || norm(x.text).indexOf(nu.slice(0, 4)) >= 0);
    if (hit) lines.push(nu + ' — ' + (hit.site || '') + (hit.title ? ': ' + String(hit.title).slice(0, 70) : ''));
    else missing++;
  }
  let out = answer;
  if (lines.length) out += '\n\n📌 نسبة الأرقام: ' + lines.join(' · ');
  else if (missing) out += '\n\n⚠️ الرقم مش موجود حرفيًا في المصادر، خده كتقدير.';
  return out;
}

async function answerFor(q, env) {
  const srcs = await retrieve(q);
  const sys = 'You are Chat X, a smart assistant developed by Mohamed Farag (محمد فرج). Reply in Egyptian Arabic when the user writes Arabic, otherwise in their language. Be direct and useful, no greeting unless asked. Never mention other models or companies. Never invent: if the sources do not contain the answer, say plainly that you could not find it and suggest how to narrow the question. Any number, statistic, date or price must be attributed next to it with its source name and year; if sources disagree, give the range and say who says what.'
    + (srcs.length ? '\n\nSOURCES (open licensed):\n' + srcs.map((x, i) => `[${i + 1}] ${x.title} (${x.site})\n${String(x.text).slice(0, 1500)}`).join('\n\n')
      : '\n\nNO SOURCES were found. Do not guess; say you could not find reliable information.');
  let a = await ask(env, sys, q);
  if (!a) return { text: 'الخدمة المجانية مشغولة دلوقتي، جرّب تاني بعد شوية.', srcs };
  a = attribute(a, srcs);
  return { text: a, srcs };
}

// ---------- telegram ----------
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
async function send(env, chatId, text, replyTo) {
  const chunks = [];
  let rest = text;
  while (rest.length > 3800) { chunks.push(rest.slice(0, 3800)); rest = rest.slice(3800); }
  chunks.push(rest);
  for (const c of chunks) {
    await j(`${TELE}${env.BOT_TOKEN}/sendMessage`, 10000, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: c, parse_mode: 'HTML', disable_web_page_preview: true, reply_to_message_id: replyTo })
    });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'POST') return new Response('Chat X bot is running.', { status: 200 });
    if (env.WEBHOOK_SECRET && url.searchParams.get('s') !== env.WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });
    let upd;
    try { upd = await request.json(); } catch (e) { return new Response('ok'); }
    const msg = upd.message || upd.edited_message;
    if (!msg || !msg.text) return new Response('ok');

    const chatId = msg.chat.id;
    const text = msg.text.trim();
    const isPrivate = msg.chat.type === 'private';
    const me = (env.BOT_USERNAME || '').toLowerCase();
    const mentioned = me && text.toLowerCase().indexOf('@' + me) >= 0;
    const isReplyToBot = msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot;

    try {
      if (text.indexOf('/start') === 0) {
        await send(env, chatId, 'أهلاً 👋 أنا <b>Chat X</b> — بجاوب من مصادر مفتوحة (ويكيبيديا، أبحاث، البنك الدولي، GOV.UK، وبحث ويب) وبنسب كل رقم لمصدره.\n\nابعت سؤالك على طول.\n/mصادر — المصادر اللي بستخدمها\n/عن — عن التطبيق', msg.message_id);
        return new Response('ok');
      }
      if (text.indexOf('/مصادر') === 0 || text.indexOf('/sources') === 0) {
        await send(env, chatId, '<b>المصادر المفتوحة اللي بستخدمها:</b>\n• ويكيبيديا وويكيميديا (عربي/إنجليزي)\n• OpenAlex وCrossref (أبحاث)\n• PubMed وDOAJ (طب ودوريات مفتوحة)\n• World Bank (أرقام رسمية)\n• GOV.UK (مصادر حكومية)\n• Open Library (كتب)\n• بحث ويب (FreeSerp)\n\nكل حاجة مجانية وبدون مفاتيح مدفوعة.', msg.message_id);
        return new Response('ok');
      }
      if (text.indexOf('/عن') === 0 || text.indexOf('/about') === 0) {
        await send(env, chatId, '<b>Chat X</b> — تطوير محمد فرج (Mohamed Farag).\nنسخة ويب: https://chatx-mofarag.pages.dev\nالكود: https://github.com/mohamed99900-spec/chatx', msg.message_id);
        return new Response('ok');
      }
      if (!isPrivate && !mentioned && !isReplyToBot) return new Response('ok');

      const q = text.replace(new RegExp('@' + (me || 'x'), 'ig'), '').trim();
      if (!q) return new Response('ok');
      const { text: ans } = await answerFor(q, env);
      await send(env, chatId, esc(ans), msg.message_id);
    } catch (e) {
      await send(env, chatId, 'حصلت مشكلة مؤقتة، جرّب تاني.', msg.message_id);
    }
    return new Response('ok');
  }
};
