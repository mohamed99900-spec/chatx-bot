function imagePrompt(t) {
  let m = t.match(IMG_EN);
  if (m) return (m[4] || '').replace(/^[\s:,-]+/, '').trim();
  m = t.match(IMG_RE2);
  if (m) return cleanDesc(m[2]);
  m = t.match(IMG_RE);
  if (m) {
    const idx = t.indexOf(m[3]);
    return cleanDesc(t.slice(idx + m[3].length));
  }
  if (/^(صورة|صوره|رسمة|رسمه)\b/i.test(t)) return cleanDesc(t.replace(/^(صورة|صوره|رسمة|رسمه)\s*/, ''));
  return '';
}

function cleanDesc(d) {
  let x = String(d || '')
    .replace(/^[\s:,-]+/, '')
    .replace(/^(عن|من|في|على|لـ|ل|ب|لي|لى|ليا)\s+/, '')
    .replace(/^ل(?=[\u0600-\u06FF])/, '')
    .replace(/^(واحد|واحدة)\s+/, '')
    .trim();
  return x;
}

const IMG_EN_SYS = 'You turn an image request into ONE detailed English image-generation prompt (max 60 words). Include subject, appearance, setting, style and lighting. Output ONLY the prompt, no quotes, no explanation, no Arabic.';

async function imagePromptEN(env, desc) {
  const t = await ask(env, IMG_EN_SYS, desc);
  let x = String(t || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ');
  if (x.length < 8 || /[\u0600-\u06FF]/.test(x)) return '';
  return x.slice(0, 400);
}

// Chat X Telegram Bot — Cloudflare Worker (free, no paid API keys)
// Env vars: BOT_TOKEN (from @BotFather), WEBHOOK_SECRET (any random string)

const TELE = 'https://api.telegram.org/bot';
const UA = { 'user-agent': 'ChatXBot/1.0 (+https://github.com/mohamed99900-spec/chatx-bot)' };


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

const COLLOQ = { 'ليه': 'لماذا', 'ليش': 'لماذا', 'ازاي': 'كيف', 'فين': 'أين', 'كام': 'كم', 'ايه': 'ما', 'زرقا': 'زرقاء', 'السما': 'السماء', 'عايز': 'أريد', 'عاوز': 'أريد', 'هات': 'أعطني', 'دلوقتي': 'الآن', 'النهاردة': 'اليوم', 'مش': 'ليس' };
function keywords(q) {
  q = String(q || '').split(/\s+/).map(w => COLLOQ[w] || w).join(' ');
  const stop = new Set(['في', 'من', 'على', 'عن', 'إلى', 'الى', 'هو', 'هي', 'ما', 'ماذا', 'ايه', 'إيه', 'كيف', 'ازاي', 'إزاي', 'ليه', 'لماذا', 'امتى', 'متى', 'فين', 'أين', 'اين', 'كم', 'كام', 'هل', 'the', 'a', 'an', 'of', 'is', 'are', 'was', 'were', 'what', 'who', 'when', 'where', 'why', 'how', 'which', 'and', 'or', 'to', 'in', 'on', 'for', 'about']);
  return q.replace(/[؟?.,!،]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !stop.has(w.toLowerCase())).slice(0, 8).join(' ');
}

// ---------- sources ----------
async function wiki(lang, q, n = 5) {
  const d = await j(`https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q.slice(0, 200))}&gsrlimit=${n}&prop=extracts&explaintext=1&exintro=0&exlimit=max&format=json&origin=*`, 8000, { headers: UA });
  const pages = (d && d.query && d.query.pages) ? Object.values(d.query.pages) : [];
  return pages.filter(p => p.extract && p.extract.length > 40).map(p => ({
    title: p.title, text: p.extract.slice(0, 4000),
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    site: lang === 'ar' ? 'ويكيبيديا' : 'Wikipedia', q: 6
  }));
}
async function wikiTitle(lang, title) {
  const t = String(title || '').replace(/[\[\]{}|]/g, ' ').trim().slice(0, 120);
  if (!t) return [];
  const d = await j(`https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(t)}&redirects=1&prop=extracts&explaintext=1&exlimit=max&format=json&origin=*`, 8000, { headers: UA });
  const pages = (d && d.query && d.query.pages) ? Object.values(d.query.pages) : [];
  return pages.filter(p => p.extract && p.extract.length > 120 && !p.missing).map(p => ({
    title: p.title, text: p.extract.slice(0, 4000),
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    site: lang === 'ar' ? 'ويكيبيديا' : 'Wikipedia', q: 9
  }));
}
async function wikimedia(lang, q, n = 4) {
  const d = await j(`https://api.wikimedia.org/core/v1/wikipedia/${lang}/search/page?q=${encodeURIComponent(q.slice(0, 200))}&limit=${n}`);
  return ((d && d.pages) || []).map(p => ({
    title: p.title, text: strip(p.excerpt), url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.key || p.title)}`,
    site: 'Wikimedia', q: 5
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

async function semanticscholar(q) {
  const d = await j(`https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(q.slice(0, 180))}&limit=4&fields=title,abstract,year,url`, 7000);
  const arr = (d && d.data) || [];
  return arr.filter(x => x.abstract).map(x => ({ title: x.title || '', text: String(x.abstract).slice(0, 1800), url: x.url || 'https://www.semanticscholar.org', site: 'Semantic Scholar', q: 2 }));
}
async function arxiv(q) {
  const x = await txt(`http://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q.slice(0, 180))}&max_results=4`, 5000);
  if (!x) return [];
  return x.split('<entry>').slice(1).map(e => {
    const t = (e.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const sm = (e.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '';
    const id = (e.match(/<id>([\s\S]*?)<\/id>/) || [])[1] || '';
    return { title: strip(t).slice(0, 180), text: strip(sm).slice(0, 1800), url: id.trim(), site: 'arXiv', q: 2 };
  }).filter(x => x.text.length > 60);
}
async function datacite(q) {
  const d = await j(`https://api.datacite.org/dois?query=${encodeURIComponent(q.slice(0, 180))}&page[size]=4`, 7000);
  const arr = (d && d.data) || [];
  return arr.map(x => {
    const a = x.attributes || {};
    const desc = (a.descriptions || []).map(y => y.description).join(' ');
    return { title: (a.titles && a.titles[0] && a.titles[0].title) || '', text: strip(desc).slice(0, 1500), url: a.url || ('https://doi.org/' + (a.doi || '')), site: 'DataCite', q: 1 };
  }).filter(x => x.text.length > 40);
}
async function zenodo(q) {
  const d = await j(`https://zenodo.org/api/records?q=${encodeURIComponent(q.slice(0, 180))}&size=4`, 5000);
  const arr = (d && d.hits && d.hits.hits) || [];
  return arr.map(x => {
    const m = x.metadata || {};
    return { title: m.title || '', text: strip(m.description || '').slice(0, 1500), url: (x.links && x.links.self_html) || ('https://zenodo.org/records/' + x.id), site: 'Zenodo', q: 1 };
  }).filter(x => x.text.length > 40);
}
async function gutendex(q) {
  const d = await j(`https://gutendex.com/books?search=${encodeURIComponent(q.slice(0, 120))}`, 7000);
  const arr = (d && d.results) || [];
  return arr.slice(0, 3).map(b => ({
    title: (b.title || '') + (b.authors && b.authors[0] ? ' — ' + b.authors[0].name : ''),
    text: 'كتاب متاح مجانًا من مشروع جوتنبرج: ' + (b.title || '') + '. الموضوعات: ' + ((b.subjects || []).slice(0, 4).join('، ')),
    url: 'https://www.gutenberg.org/ebooks/' + b.id, site: 'Gutenberg', q: 0
  }));
}


/* ---------- weather + currency (real numbers, no model) ---------- */
const CURM = { 'دولار':'USD','دولار أمريكي':'USD','يورو':'EUR','ريال سعودي':'SAR','ريال':'SAR','درهم إماراتي':'AED','درهم':'AED','جنيه مصري':'EGP','جنيه':'EGP','جنية':'EGP','دينار كويتي':'KWD','دينار':'KWD','استرليني':'GBP','إسترليني':'GBP','ريال قطري':'QAR','usd':'USD','eur':'EUR','sar':'SAR','aed':'AED','egp':'EGP','gbp':'GBP','kwd':'KWD','qar':'QAR' };
function fxAsk(q) {
  if (!/(بكام|سعر الصرف|أسعار|اسعار|صرف|حوّل|حول|تحويل|exchange rate)/i.test(q)) return null;
  const cur = (q.match(/(دولار أمريكي|دولار|يورو|ريال سعودي|ريال قطري|ريال|درهم إماراتي|درهم|جنيه مصري|جنيه|جنية|دينار كويتي|دينار|استرليني|إسترليني|usd|eur|sar|aed|egp|gbp|kwd|qar)/i) || [])[0];
  if (!cur) return null;
  const from = CURM[cur] || CURM[cur.toLowerCase()];
  if (!from) return null;
  const to = from === 'EGP' ? 'USD' : 'EGP';
  const amt = (q.match(/(\d+(?:[.,]\d+)?)/) || [])[1];
  return { from: from, to: to, amount: amt ? parseFloat(String(amt).replace(',', '.')) : 1 };
}
async function fxAnswer(x) {
  const d = await j('https://open.er-api.com/v6/latest/' + x.from, 8000);
  if (!d || !d.rates || !d.rates[x.to]) return null;
  const r = d.rates[x.to];
  const f = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return 'سعر الصرف دلوقتي: 1 ' + x.from + ' = ' + f(r) + ' ' + x.to + '\n' + (x.amount !== 1 ? f(x.amount) + ' ' + x.from + ' = ' + f(x.amount * r) + ' ' + x.to + '\n' : '') + 'المصدر: open.er-api.com — آخر تحديث ' + (d.time_last_update_utc || '');
}
const WMO = { 0:'صافي',1:'صافي تقريبًا',2:'غيوم خفيفة',3:'غيوم',45:'شبورة',48:'شبورة متجمدة',51:'رشاش خفيف',53:'رشاش',55:'رشاش كثيف',61:'مطر خفيف',63:'مطر',65:'مطر غزير',66:'مطر متجمد',67:'مطر متجمد غزير',71:'تلج خفيف',73:'تلج',75:'تلج كثيف',77:'حبيبات تلج',80:'زخات مطر خفيفة',81:'زخات مطر',82:'زخات غزيرة',85:'زخات تلج',86:'زخات تلج غزيرة',95:'عاصفة رعدية',96:'عاصفة رعدية مع تلج',99:'عاصفة رعدية شديدة' };
function wxAsk(q) {
  if (!/(الجو|الطقس|درجة الحرارة|درجات الحرارة|حرارة|مطر|مطرة|weather|temperature|forecast)/i.test(q)) return '';
  const c = q.replace(/(الجو|الطقس|درجة الحرارة|درجات الحرارة|حرارة|مطر|مطرة|شمس|النهاردة|النهارده|اليوم|بكرة|بكره|غدا|غدًا|دلوقتي|كام|ايه|إيه|هو|في|ب|عن|من|weather|temperature|forecast|today|tomorrow|\?|؟)/gi, ' ').replace(/\s+/g, ' ').trim();
  return c || 'القاهرة';
}
async function wxAnswer(city) {
  const g = await j('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=' + encodeURIComponent(city.slice(0, 60)), 8000);
  const r = g && g.results && g.results[0];
  if (!r) return null;
  const w = await j('https://api.open-meteo.com/v1/forecast?latitude=' + r.latitude + '&longitude=' + r.longitude + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=3', 9000);
  if (!w || !w.current) return null;
  const c = w.current, d = w.daily;
  let t = '🌡️ الجو في ' + r.name + (r.country ? ' (' + r.country + ')' : '') + ':\n';
  t += 'دلوقتي: ' + Math.round(c.temperature_2m) + '° (بيحس كأنه ' + Math.round(c.apparent_temperature) + '°) — ' + (WMO[c.weather_code] || '—') + '\n';
  t += 'رطوبة ' + Math.round(c.relative_humidity_2m) + '% · ريح ' + Math.round(c.wind_speed_10m) + ' كم/س\n';
  if (d && d.time) for (let i = 0; i < Math.min(3, d.time.length); i++) t += (i === 0 ? 'النهاردة' : i === 1 ? 'بكرة' : 'بعد بكرة') + ': ' + Math.round(d.temperature_2m_min[i]) + '° → ' + Math.round(d.temperature_2m_max[i]) + '° — ' + (WMO[d.weather_code[i]] || '—') + '\n';
  return t.trim() + '\n\nالمصدر: Open-Meteo (تحديث كل ساعة)';
}

/* ---------- extra open sources (keyless) ---------- */
async function europepmc(q) { try { const d = await j('https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=' + encodeURIComponent(q.slice(0,200)) + '&format=json&pageSize=3&resultType=core', 7000); return (((d&&d.resultList&&d.resultList.result)||[])).filter(r=>r.title).map(r=>({title:r.title,text:(r.title+'. '+(r.abstractText||'')).slice(0,1200),url:'https://europepmc.org/article/'+(r.source||'MED')+'/'+r.id,site:'Europe PMC',q:3})); } catch(e) { return []; } }
async function trials(q) { try { const d = await j('https://clinicaltrials.gov/api/v2/studies?query.term=' + encodeURIComponent(q.slice(0,200)) + '&pageSize=3&fields=NCTId,BriefTitle,OverallStatus,StartDate', 7000); return (((d&&d.studies)||[])).map(x=>{const p2=(x.protocolSection||{}),id=(p2.identificationModule||{}),st=(p2.statusModule||{});return {title:id.briefTitle||'',text:((id.briefTitle||'')+' — '+(st.overallStatus||'')+' — بدأت '+((st.startDateStruct||{}).date||'')).slice(0,600),url:'https://clinicaltrials.gov/study/'+(id.nctId||''),site:'ClinicalTrials',q:3};}).filter(x=>x.title); } catch(e) { return []; } }
async function ghrepo(q) { try { const d = await j('https://api.github.com/search/repositories?q=' + encodeURIComponent(q.slice(0,160)) + '&per_page=3&sort=stars', 7000); return (((d&&d.items)||[])).map(r=>({title:r.full_name,text:(r.full_name+' — '+(r.description||'')+' — ⭐'+r.stargazers_count).slice(0,600),url:r.html_url,site:'GitHub',q:3})); } catch(e) { return []; } }
async function seqa(q) { try { const d = await j('https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=' + encodeURIComponent(q.slice(0,200)) + '&pagesize=3&site=stackoverflow&filter=withbody', 7000); return (((d&&d.items)||[])).map(x=>({title:x.title,text:(x.title+' — '+String(x.body||'').replace(/<[^>]+>/g,' ')).slice(0,1000),url:x.link,site:'Stack Overflow',q:3})); } catch(e) { return []; } }
async function pubchem(q) { try { const d = await j('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/' + encodeURIComponent(q.slice(0,80)) + '/property/MolecularFormula,MolecularWeight,IUPACName/JSON', 7000); const pr = d&&d.PropertyTable&&d.PropertyTable.Properties&&d.PropertyTable.Properties[0]; if (!pr) return []; return [{title:pr.IUPACName||q,text:('مركب: '+(pr.IUPACName||q)+' — الصيغة '+pr.MolecularFormula+' — الوزن '+pr.MolecularWeight).slice(0,500),url:'https://pubchem.ncbi.nlm.nih.gov/compound/'+encodeURIComponent(q.slice(0,80)),site:'PubChem',q:3}]; } catch(e) { return []; } }
async function coingecko(q) { try { const map={btc:'bitcoin',eth:'ethereum',sol:'solana',doge:'dogecoin',xrp:'ripple',bnb:'binancecoin'}; const ids=[...new Set((q.match(/bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|ripple|xrp|binance|bnb/gi)||[]).map(x=>map[x.toLowerCase()]||x.toLowerCase()))].slice(0,3); if(!ids.length) return []; const d = await j('https://api.coingecko.com/api/v3/simple/price?ids='+ids.join(',')+'&vs_currencies=usd,egp',7000); if(!d) return []; return ids.filter(k=>d[k]).map(k=>({title:k,text:(k+': '+d[k].usd+' دولار'+(d[k].egp?' — '+d[k].egp+' جنيه':'')).slice(0,300),url:'https://www.coingecko.com/en/coins/'+k,site:'CoinGecko',q:4})); } catch(e) { return []; } }

function cryptoAsk(q) {
  if (!/(سعر|بكام|كام|price|worth)/i.test(q)) return '';
  const m = q.match(/bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|ripple|xrp|binance|bnb|بيتكوين|ايثيريوم|إيثيريوم|سولانا|دوجكوين|ريبل/i);
  return m ? m[0] : '';
}
async function cryptoAnswer(tok) {
  const map = { btc:'bitcoin', eth:'ethereum', sol:'solana', doge:'dogecoin', xrp:'ripple', bnb:'binancecoin', 'بيتكوين':'bitcoin', 'ايثيريوم':'ethereum', 'إيثيريوم':'ethereum', 'سولانا':'solana', 'دوجكوين':'dogecoin', 'ريبل':'ripple' };
  const id = map[String(tok).toLowerCase()] || map[tok] || String(tok).toLowerCase();
  const f = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const d = await j('https://api.coingecko.com/api/v3/simple/price?ids=' + encodeURIComponent(id) + '&vs_currencies=usd,egp', 9000, { headers: { 'user-agent': 'ChatXBot/1.0 (+https://github.com/mohamed99900-spec/chatx-bot)', accept: 'application/json' } });
  if (d && d[id] && d[id].usd) {
    const c = d[id];
    return '💰 ' + id + ':\n' + f(c.usd) + ' دولار أمريكي' + (c.egp ? '\n' + f(c.egp) + ' جنيه مصري' : '') + '\n\nالمصدر: CoinGecko (سعر لحظي)';
  }
  const sym = { bitcoin: 'BTC', ethereum: 'ETH', solana: 'SOL', dogecoin: 'DOGE', ripple: 'XRP', binancecoin: 'BNB' }[id];
  if (sym) {
    const cb = await j('https://api.coinbase.com/v2/prices/' + sym + '-USD/spot', 8000, { headers: { accept: 'application/json' } });
    const usd = cb && cb.data && parseFloat(cb.data.amount);
    if (usd) {
      const fx = await j('https://open.er-api.com/v6/latest/USD', 8000);
      const egp = fx && fx.rates && fx.rates.EGP ? usd * fx.rates.EGP : 0;
      return '💰 ' + id + ':\n' + f(usd) + ' دولار أمريكي' + (egp ? '\n' + f(egp) + ' جنيه مصري' : '') + '\n\nالمصدر: Coinbase (سعر لحظي)' + (egp ? ' + open.er-api.com لسعر الدولار' : '');
    }
  }
  return null;
}

async function retrieve(q) {
  const ar = isAr(q); const kw = keywords(q) || q;
  const lang = ar ? 'ar' : 'en';
  const health = /(مرض|علاج|دواء|صحة|صحه|طب|سرطان|سكر|ضغط|فيتامين|أعراض|اعراض|symptom|disease|treatment|drug|medical|health|clinical)/i.test(q);
  const tech = /(كود|برمجة|برمجه|جافا|بايثون|جافاسكريبت|خطأ|ايرور|error|code|python|javascript|typescript|react|api|sql|linux|github|npm)/i.test(q);
  const chem = /(كيمياء|مركب|جزيء|جزيئي|حمض|chemical|compound|molecule|aspirin)/i.test(q);
  const crypto = /(بيتكوين|عملة رقمية|عملات رقمية|bitcoin|ethereum|crypto|btc|eth)/i.test(q);
  const extra = [];
  if (health) extra.push(europepmc(kw), trials(kw));
  if (tech) extra.push(ghrepo(kw), seqa(kw));
  if (chem) extra.push(pubchem(kw));
  if (crypto) extra.push(coingecko(q));
  const jobs = [
    ...extra,
    wiki(lang, kw, 5),
    wikimedia(lang, kw, 4),
    openalex(ar ? (kw || q) : kw),
    crossref(kw),
    pubmed(kw),
    doaj(kw),
    worldbank(q),
    govuk(kw),
    openlib(kw),
    semanticscholar(ar ? q : kw),
    arxiv(ar ? q : kw),
    datacite(ar ? q : kw),
    zenodo(ar ? q : kw),
    gutendex(ar ? q : kw),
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
  return mergeSrcs(all, 10, 12000);
}

function mergeSrcs(all, cap, maxChars) {
  cap = cap || 12; maxChars = maxChars || 13000;
  const per = {}; const out = []; const seen = new Set(); let chars = 0;
  for (const x of all) {
    if (out.length >= cap || chars > maxChars) break;
    const u = x.url || (x.site + ':' + x.title);
    if (seen.has(u)) continue; seen.add(u);
    const k = x.site || '';
    if ((per[k] = (per[k] || 0) + 1) > (k === 'Crossref' || k === 'OpenAlex' ? 2 : 3)) continue;
    out.push(x); chars += Math.min((x.text || '').length, 1200);
  }
  return out;
}

// ---------- answer ----------
const AI_MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/openai/gpt-oss-20b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];

function aiText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (r.response) return String(r.response);
  const c = r.choices && r.choices[0];
  if (c) {
    if (c.message && typeof c.message.content === 'string') return c.message.content;
    if (c.message && Array.isArray(c.message.content)) return c.message.content.map(p => p.text || '').join('');
    if (typeof c.text === 'string') return c.text;
  }
  if (typeof r.result === 'string') return r.result;
  return '';
}

let LAST = { src: '', err: '' };
async function ask(env, sys, user) {
  LAST = { src: '', err: '' };
  // 1) Groq (free tier, key from the vault) — text first, so the Workers AI daily neurons stay for images
  if (env && env.GROQ_API_KEY) {
    const gh = { 'content-type': 'application/json', authorization: 'Bearer ' + env.GROQ_API_KEY };
    const gcall = async (gm, sysTxt, maxTok) => {
      const body = JSON.stringify({ model: gm, temperature: 0.3, max_tokens: maxTok, messages: [{ role: 'system', content: sysTxt }, { role: 'user', content: user }] });
      let g = await j('https://api.groq.com/openai/v1/chat/completions', 30000, { method: 'POST', headers: gh, body });
      if (!g) { await new Promise(r => setTimeout(r, 1500)); g = await j('https://api.groq.com/openai/v1/chat/completions', 30000, { method: 'POST', headers: gh, body }); }
      return aiText(g).trim();
    };
    for (const gm of ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct']) {
      const gt = await gcall(gm, sys, 1400);
      if (gt.length > 5) { LAST.src = 'groq:' + gm; return gt; }
    }
    const compact = sys.length > 4500 ? (sys.slice(0, 2600) + '\n...\n' + sys.slice(-1800)) : sys;
    for (const gm of ['llama-3.1-8b-instant', 'openai/gpt-oss-20b']) {
      const gt = await gcall(gm, compact, 900);
      if (gt.length > 5) { LAST.src = 'groq-compact:' + gm; return gt; }
    }
  }
  // 2) Workers AI (free tier; its 10k daily neurons are reserved for image generation)
  if (env && env.AI) {
    for (const m of AI_MODELS) {
      try {
        const r = await env.AI.run(m, {
          messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
          max_tokens: 1400
        });
        const t = aiText(r).trim();
        if (t.length > 5) { LAST.src = 'cf:' + m; return t; }
      } catch (e) {}
    }
  }
  const d = await j('https://api.apiaifree.com/v1/chat/completions', 40000, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4o-mini', stream: false, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
  });
  let t = aiText(d);
  if (t && String(t).trim().length > 5) { LAST.src = 'apiaifree'; return String(t).trim(); }
  const t3 = await txt('https://text.pollinations.ai/' + encodeURIComponent((sys.slice(-900) + '\n\n' + user).slice(0, 3000)) + '?model=openai', 35000);
  return (t3 || '').trim();
}

function attribute(answer, srcs) {
  const norm = t => String(t).replace(/[\s,\.\u066C\u060C\u00A0\u202F]/g, '');
  const cand = [...answer.matchAll(/\d+(?:[,\u066C\u00A0\u202F \.]\d{3})+/g)].map(m => m[0]);
  const plain = [...answer.matchAll(/\d{5,}/g)].map(m => m[0]);
  const nums = [...new Set(cand.concat(plain).map(x => x.replace(/[\s,\.\u066C\u00A0\u202F]/g, '')))]
    .filter(x => x.length >= 4 && !/^(19|20)\d\d$/.test(x))
    .sort((a, b) => b.length - a.length).slice(0, 2);
  const lines = []; let missing = 0;
  for (const nu of nums) {
    const hit = srcs.find(x => norm(x.text).indexOf(nu) >= 0);
    if (hit) lines.push(nu + ' — ' + (hit.site || '') + (hit.title ? ': ' + String(hit.title).slice(0, 70) : ''));
    else missing++;
  }
  let out = answer;
  if (lines.length) out += '\n\n📌 مصادر الأرقام:\n' + lines.map(l => '• ' + l).join('\n');
  else if (missing) out += '\n\n⚠️ الرقم مش موجود حرفيًا في المصادر، خده كتقدير.';
  return out;
}

async function histGet(env, chatId) {
  if (!chatId) return [];
  try { const v = await env.LOG.get('hist:' + chatId); return v ? JSON.parse(v) : []; } catch (e) { return []; }
}
async function histAdd(env, chatId, q, a) {
  if (!chatId) return;
  try {
    const h = await histGet(env, chatId);
    h.push({ q: String(q).slice(0, 300), a: String(a).slice(0, 500) });
    while (h.length > 4) h.shift();
    await env.LOG.put('hist:' + chatId, JSON.stringify(h), { expirationTtl: 604800 });
  } catch (e) {}
}

async function enPlan(env, q) {
  const t = await ask(env, 'You help search English sources for an Arabic question. Output exactly two lines and nothing else. Line 1: a short English search query (3-8 words). Line 2: the exact title of the English Wikipedia article that best answers the question (just the title).', q);
  const lines = String(t || '').split(/\n+/).map(x => x.replace(/^[\s\-*\d.\u2022)]+/, '').replace(/["'`]/g, '').replace(/^(line\s*1|line\s*2|query|title)\s*[:\-]\s*/i, '').trim()).filter(Boolean);
  const clean = x => (x && x.length >= 3 && x.length <= 140 && !isAr(x)) ? x : '';
  return { q: clean(lines[0] || ''), title: clean(lines[1] || lines[0] || '') };
}

async function answerFor(q, env, chatId) {
  const ar = isAr(q);
  const first = await Promise.all([retrieve(q), ar ? enPlan(env, q) : Promise.resolve({ q: '', title: '' })]);
  const arS = first[0]; const plan = first[1]; const enq = plan.q;
  const second = await Promise.all([
    enq ? retrieve(enq) : Promise.resolve([]),
    plan.title ? wikiTitle('en', plan.title) : Promise.resolve([])
  ]);
  const enS = second[0], exact = second[1];
  const srcs = (enq || exact.length) ? mergeSrcs(exact.concat(enS, arS), 10, 7000) : arS;
  const hist = await histGet(env, chatId);
  const histTxt = hist.length ? '\n\nCONVERSATION SO FAR (use it: keep context, pronouns and preferences):\n' + hist.map(h => 'User: ' + h.q + '\nYou: ' + h.a).join('\n') : '';
  const sys = 'You are Chat X, a smart assistant developed by Mohamed Farag (محمد فرج). You CAN generate images (the user just writes a description), answer with open sources, send a mini game link, and manage Telegram groups. Never say you cannot make images. If the question is in Arabic, the ENTIRE answer must be in Egyptian Arabic, with no English sentences. Otherwise reply in their language. Personality: you are Chat X, a warm, quick-witted friend from Egypt who happens to know a lot. Talk like a real person in Egyptian Arabic: short sentences, natural humor, a light joke when it fits, zero robotic filler. Never open with «بالتأكيد» or «سؤال رائع» and never repeat the question back; vary your openers. If the user jokes, joke back in one line then get to the point. If they ask for a joke, tell a real short Egyptian joke. If they are upset or the topic is serious, drop the jokes and be direct and kind. Understand first: silently work out what the user actually wants (the intent behind the words) and answer that; resolve pronouns and short follow-ups from the conversation. If a request is genuinely ambiguous in a way that changes the answer, ask one short question instead of guessing. Be direct and useful, no greeting unless asked. Never mention other models or companies. Never invent: if the sources do not contain the answer, say plainly that you could not find it and suggest how to narrow the question. Any number, statistic, date or price must be attributed next to it with its source name and year; if sources disagree, give the range and say who says what.'
    + ' Length rule: a simple factual question gets 1-3 sentences; a comparison, how-to or why question gets a structured answer with the key points. Never pad.' + ' Relevance: ignore any source that is clearly about a different thing (a film, song or person that happens to share words with the question). Use the source that best matches the question even if it only covers part of it, and answer from it. Sources may be in English; answer in Egyptian Arabic anyway.' + histTxt
    + (srcs.length ? '\n\nSOURCES (open licensed):\n' + srcs.map((x, i) => `[${i + 1}] ${x.title} (${x.site})\n${String(x.text).slice(0, 700)}`).join('\n\n')
      : '\n\nNO SOURCES were found. Do not guess; say you could not find reliable information.');
  let a = await ask(env, sys, q);
  if (!a) {
    const best = srcs.filter(x => x.text && String(x.text).length > 80).slice(0, 2);
    if (best.length) {
      const body = best.map(x => '• ' + String(x.text).replace(/\s+/g, ' ').slice(0, 320).trim() + '\n' + x.url).join('\n\n');
      return { text: 'الموديل المجاني مشغول دلوقتي، فده أهم اللي لقيته في المصادر:\n\n' + body, srcs };
    }
    return { text: 'الخدمة المجانية مشغولة دلوقتي، جرّب تاني بعد شوية.', srcs };
  }
  a = attribute(a, srcs);
  return { text: a, srcs };
}

// ---------- telegram ----------
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
async function send(env, chatId, text, replyTo) {
  if (DRY) { DRYLOG.push({ kind: 'text', chat_id: chatId, text: String(text).slice(0, 600) }); return true; }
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

async function logEvent(env, obj) {
  if (!env || !env.LOG) return;
  try { await env.LOG.put('t:' + Date.now() + ':' + Math.random().toString(36).slice(2, 6), JSON.stringify(obj), { expirationTtl: 604800 }); } catch (e) {}
}

const IMG_MODELS = ['@cf/leonardo/lucid-origin', '@cf/black-forest-labs/flux-1-schnell'];

async function genImage(env, prompt, model) {
  const list = model ? [model] : IMG_MODELS;
  for (const m of list) {
    try {
      const r = await env.AI.run(m, { prompt: prompt, steps: 4 });
      const b64 = r && (r.image || (r.result && r.result.image));
      if (!b64) continue;
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      return new Blob([bin], { type: 'image/jpeg' });
    } catch (e) {}
  }
  // free keyless fallback #1: Hugging Face Spaces (gradio API), same spaces the web app uses
  try {
    const H = 'https://black-forest-labs-flux-1-schnell.hf.space';
    const ep = 'infer';
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 60000);
    try {
      const cr = await fetch(H + '/gradio_api/call/' + ep, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: [String(prompt).slice(0, 480), Math.floor(Math.random() * 1e6), true, 1024, 1024, 4] }),
        signal: c.signal
      });
      if (cr.ok) {
        const cj = await cr.json();
        if (cj && cj.event_id) {
          const sr = await fetch(H + '/gradio_api/call/' + ep + '/' + cj.event_id, { signal: c.signal });
          if (sr.ok) {
            const raw = await sr.text();
            const lines = raw.split('\n').filter(x => x.indexOf('data:') === 0).map(x => x.slice(5).trim());
            const last = lines[lines.length - 1] || '';
            let obj = null;
            try { obj = JSON.parse(last); } catch (e) {}
            const findUrl = o => { if (!o || typeof o !== 'object') return ''; if (typeof o.url === 'string' && /^https?:/.test(o.url)) return o.url; for (const k in o) { const r = findUrl(o[k]); if (r) return r; } return ''; };
            const url = findUrl(obj);
            if (url) {
              const ir = await fetch(url, { signal: c.signal });
              if (ir.ok) { const b = await ir.blob(); if (b.size > 8000) return b; }
            }
          }
        }
      }
    } finally { clearTimeout(t); }
  } catch (e) {}
  // free keyless fallback #2: Pollinations (only when it answers with a real image)
  const p2 = encodeURIComponent(String(prompt).slice(0, 480));
  for (let i = 0; i < 4; i++) {
    const mdl = i < 2 ? 'flux' : 'turbo';
    const u = 'https://image.pollinations.ai/prompt/' + p2 + '?model=' + mdl + '&width=1024&height=1024&nologo=true&seed=' + Math.floor(Math.random() * 1e6);
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 25000);
    try {
      const r = await fetch(u, { signal: c.signal, headers: { 'accept': 'image/*' } });
      const ct = r.headers.get('content-type') || '';
      if (r.ok && /^image\//.test(ct)) {
        const b = await r.blob();
        if (b.size > 8000) return b;
      }
    } catch (e) {} finally { clearTimeout(t); }
  }
  return null;
}

async function sendPhoto(env, chatId, blob, caption, replyTo) {
  if (DRY) { DRYLOG.push({ kind: 'photo', chat_id: chatId, caption: String(caption || '').slice(0, 300), bytes: blob ? blob.size : 0 }); return true; }
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  if (caption) fd.append('caption', caption.slice(0, 900));
  if (replyTo) fd.append('reply_to_message_id', String(replyTo));
  fd.append('photo', blob, 'chatx.jpg');
  try {
    const r = await fetch(`${TELE}${env.BOT_TOKEN}/sendPhoto`, { method: 'POST', body: fd });
    return r.ok;
  } catch (e) { return false; }
}

const ASK_IMG = /(بتعمل|بتعرف\s*تعمل|تقدر\s*تعمل|ممكن\s*تعمل|بتقدر\s*تعمل|بتعملوا|تعملوا)\s*(صور|صورة|صوره|رسم|تصميم|فيديو)|هل\s*(بتعمل|تعمل)\s*(صور|صورة)|بتعمل\s*صور/i;
const ASK_CAPS = /(بتعمل|تعمل|بتقدر\s*تعمل|تقدر\s*تعمل|بتعرف\s*تعمل)\s*(ايه|إيه|شغل|حاجات)|امكانياتك|إمكانياتك|بتساعد\s*في\s*ايه/i;

const IMG_RE = /(اعمل|أعمل|اصنع|إصنع|ارسم|أرسم|ولّد|ولد|صمم|صمّم|صمملي|صمّملي|صوّر|صورلي|هاتلي|عايز|عاوز|اعمللي|أعمللي)\s*(لي|لى|لىّ|ليا)?\s*(صورة|صوره|رسمة|رسمه|لوجو|شعار|بوستر|تصميم|ايقونة|أيقونة|خلفية)/i;
const IMG_RE2 = /^(صورة|صوره|رسمة|رسمه)\s+(.+)/i;
const IMG_EN = /^(draw|generate|create|make)\s+(an?\s+)?(image|picture|photo|logo)\b(.*)/i;


let cachedMe = null;
async function getMe(env) {
  if (!cachedMe) {
    const d = await j(`${TELE}${env.BOT_TOKEN}/getMe`);
    cachedMe = (d && d.result) ? d.result : null;
  }
  return cachedMe;
}

const GAME_URL = 'https://chatx-bot.mofarag.workers.dev/game';
const GAME_HTML = '<!doctype html>\n<html lang="ar" dir="rtl"><head>\n<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<title>لعبة الذاكرة — Chat X</title>\n<style>\n:root{--bg:#0f1020;--card:#1b1d35;--acc:#7c5cff;--ok:#22c55e}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\nbody{margin:0;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:radial-gradient(circle at 30% 0%,#241a4d,#0f1020 60%);color:#fff;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px}\nh1{font-size:20px;margin:0 0 4px}\n.sub{opacity:.7;font-size:13px;margin-bottom:14px}\n.bar{display:flex;gap:14px;font-size:14px;margin-bottom:12px;background:#ffffff12;padding:8px 14px;border-radius:999px}\n.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;width:min(94vw,420px)}\n.tile{aspect-ratio:1;border-radius:14px;background:linear-gradient(145deg,#2a2c50,#1b1d35);display:flex;align-items:center;justify-content:center;font-size:26px;cursor:pointer;transition:transform .18s,background .18s;user-select:none}\n.tile.flip{background:linear-gradient(145deg,#7c5cff,#4b2fd6);transform:rotateY(0)}\n.tile.done{background:linear-gradient(145deg,#14532d,#22c55e);opacity:.85}\n.tile:active{transform:scale(.96)}\n.win{margin-top:16px;font-size:17px;color:var(--ok);font-weight:700}\nbutton{margin-top:14px;background:var(--acc);color:#fff;border:0;padding:11px 22px;border-radius:999px;font-size:15px;font-weight:600}\nfooter{margin-top:18px;font-size:12px;opacity:.5}\na{color:#a99bff}\n</style></head><body>\n<h1>🧠 لعبة الذاكرة</h1>\n<div class="sub">اقلّب الكروت ولاقي كل زوج متشابه</div>\n<div class="bar"><span>الحركات: <b id="mv">0</b></span><span>الوقت: <b id="tm">0</b>ث</span><span>أزواج: <b id="pr">0</b>/8</span></div>\n<div class="grid" id="g"></div>\n<div class="win" id="w"></div>\n<button id="r" onclick="init()">لعبة جديدة</button>\n<footer>Chat X — تطوير محمد فرج · <a href="https://chatx-mofarag.pages.dev">النسخة الويب</a></footer>\n<script>\nconst E=["🐱","🚀","🌙","🍉","🎧","⚽","🌵","🔥"];\nlet first=null,lock=false,moves=0,pairs=0,t0=0,timer=null;\nconst g=document.getElementById("g");\nfunction init(){\n  clearInterval(timer);first=null;lock=false;moves=0;pairs=0;t0=Date.now();\n  document.getElementById("mv").textContent=0;document.getElementById("pr").textContent=0;\n  document.getElementById("w").textContent="";\n  const d=[...E,...E].sort(()=>Math.random()-.5);\n  g.innerHTML=d.map((e,i)=>`<div class="tile" data-i="${i}" data-e="${e}"></div>`).join("");\n  timer=setInterval(()=>{document.getElementById("tm").textContent=Math.floor((Date.now()-t0)/1000)},500);\n  document.getElementById("tm").textContent=0;\n}\ng.addEventListener("click",ev=>{\n  const el=ev.target.closest(".tile"); if(!el||lock||el.classList.contains("flip")||el.classList.contains("done"))return;\n  el.classList.add("flip");el.textContent=el.dataset.e;\n  if(!first){first=el;return}\n  moves++;document.getElementById("mv").textContent=moves;\n  if(first.dataset.e===el.dataset.e){\n    first.classList.add("done");el.classList.add("done");first=null;pairs++;\n    document.getElementById("pr").textContent=pairs;\n    if(pairs===8){clearInterval(timer);const s=Math.floor((Date.now()-t0)/1000);\n      document.getElementById("w").textContent=`🎉 خلصتها في ${moves} حركة و ${s} ثانية!`;}\n  }else{\n    lock=true;const a=first,b=el;first=null;\n    setTimeout(()=>{a.classList.remove("flip");b.classList.remove("flip");a.textContent="";b.textContent="";lock=false},700);\n  }\n});\ninit();\n</script></body></html>\n';

const MENU = {
  text: '<b>أهلاً بيك في Chat X</b> 👋\nبجاوب على أي سؤال بالعربي من مصادر مفتوحة، وكل رقم بنسبه لمصدره.\nتحب تبدأ بإيه؟',
  keyboard: { inline_keyboard: [
    [{ text: '🔎 سؤال وبحث', callback_data: 's:ask' }, { text: '🎨 صور', callback_data: 's:img' }],
    [{ text: '🎬 فيديو', callback_data: 's:vid' }, { text: '🎮 ألعاب', callback_data: 's:game' }],
    [{ text: '📚 مصادر', callback_data: 's:src' }, { text: '🧰 أدوات', callback_data: 's:tools' }],
    [{ text: 'ℹ️ عن البوت', callback_data: 's:about' }]
  ] }
};

const SECTIONS = {
  ask: { text: '<b>🔎 سؤال وبحث</b>\nاكتب سؤالك بالعربي عادي وأنا برد بمصادر وأرقام منسوبة.\nجرّب واحد من دول:', keyboard: { inline_keyboard: [
    [{ text: 'عدد سكان مصر 2026', callback_data: 'q:ask|عدد سكان مصر 2026' }],
    [{ text: 'تأثير الكافيين على النوم', callback_data: 'q:ask|ما تأثير الكافيين على النوم؟' }],
    [{ text: 'ليه السماء زرقاء؟', callback_data: 'q:ask|ليه السماء زرقاء؟' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  img: { text: '<b>🎨 صور</b>\nاكتب وصف عربي واضح وأنا أولّد الصورة.\nأمثلة جاهزة:', keyboard: { inline_keyboard: [
    [{ text: 'قطة على كتب', callback_data: 'q:img|قطة صغيرة بني على كومة كتب' }],
    [{ text: 'منظر طبيعي', callback_data: 'q:img|منظر طبيعي جبال وقت الغروب' }],
    [{ text: 'شعار بسيط', callback_data: 'q:img|شعار بسيط لحرف X بلون بنفسجي على خلفية داكنة' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  vid: { text: '<b>🎬 فيديو</b>\nتوليد الفيديو محتاج خدمة مدفوعة، ومحمد مش بيدفع.\nاللي أقدر أعمله: صورة عالية الجودة + وصف مشاهد جاهز للفيديو.', keyboard: { inline_keyboard: [
    [{ text: 'اعمل صورة مشهد', callback_data: 'q:img|مشهد سينمائي واسع لمدينة عند الغروب' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  game: { text: '<b>🎮 ألعاب</b>\nلعبة الذاكرة بتشتغل على الموبايل على طول.', keyboard: { inline_keyboard: [
    [{ text: '▶️ افتح لعبة الذاكرة', callback_data: 'q:game' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  src: { text: '<b>📚 المصادر المفتوحة</b>\nويكيبيديا وويكيميديا · OpenAlex · Crossref · PubMed · DOAJ · البنك الدولي · GOV.UK · Open Library · بحث ويب\nكلها مجانية بدون مفاتيح مدفوعة.', keyboard: { inline_keyboard: [
    [{ text: 'اسأل سؤال فيه رقم', callback_data: 'q:ask|عدد سكان مصر 2026' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  tools: { text: '<b>🧰 أدوات</b>\n• نسبة الأرقام لكل مصدر\n• تحويل الوصف العربي لوصف صورة إنجليزي دقيق\n• إدارة جروبات: ترحيب، قوانين، كتم، طرد، تحذيرات، إحصائيات', keyboard: { inline_keyboard: [
    [{ text: 'الأوامر كلها', callback_data: 'q:help' }],
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } },
  about: { text: '<b>ℹ️ عن البوت</b>\nChat X — تطوير محمد فرج (Mohamed Farag)\nالنسخة: v5-menu\nالويب: https://chatx-mofarag.pages.dev\nالكود: https://github.com/mohamed99900-spec/chatx-bot', keyboard: { inline_keyboard: [
    [{ text: '⬅️ رجوع', callback_data: 'home' }]
  ] } }
};

let DRY = false;
const DRYLOG = [];

async function tg(env, method, body) {
  if (DRY) { DRYLOG.push({ kind: 'api', method: method, body: JSON.stringify(body).slice(0, 200) }); return { ok: true, dry: true }; }
  try {
    const r = await fetch(`${TELE}${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    return d && d.result;
  } catch (e) { return null; }
}
async function kvGet(env, k, def) {
  try { const v = await env.LOG.get(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
}
async function kvPut(env, k, v, ttl) {
  try { await env.LOG.put(k, JSON.stringify(v), ttl ? { expirationTtl: ttl } : undefined); } catch (e) {}
}
async function isAdmin(env, chatId, userId) {
  const m = await tg(env, 'getChatMember', { chat_id: chatId, user_id: userId });
  if (DRY) return true;
  return !!m && (m.status === 'creator' || m.status === 'administrator');
}
function targetUser(msg, text) {
  if (msg.reply_to_message && msg.reply_to_message.from) return { id: msg.reply_to_message.from.id, name: msg.reply_to_message.from.first_name || '' };
  const ent = (msg.entities || []).find(x => x.type === 'text_mention');
  if (ent) return { id: ent.user.id, name: ent.user.first_name || '' };
  return null;
}
async function readUrl(raw) {
  let url;
  try { url = new URL(raw); } catch (e) { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const h = url.hostname;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(h)) return null;
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(url.toString(), { signal: c.signal, redirect: 'follow', headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
      'accept-language': 'ar,en;q=0.8'
    } });
    const ct = r.headers.get('content-type') || '';
    if (!/text|html|xml|json/i.test(ct)) return { title: '', site: h, text: '', note: 'not a text page: ' + ct };
    let body = (await r.text()).slice(0, 500000);
    const title = ((body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const text = body
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ').trim();
    return { title: title, site: h.replace(/^www\./, ''), text: text.slice(0, 12000), words: text.split(/\s+/).length, status: r.status };
  } catch (e) { return null; } finally { clearTimeout(t); }
}

async function ytSearch(q, n) {
  n = n || 6;
  const u = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(String(q || '').slice(0, 160)) + '&sp=EgIQAQ%253D%253D';
  const html = await txt(u, 9000, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'ar,en;q=0.8' } });
  const out = []; const seen = new Set();
  const re = /"videoRenderer":\{"videoId":"([\w-]{11})"/g;
  let m;
  while ((m = re.exec(html)) && out.length < n) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = html.slice(m.index, m.index + 5000);
    const j = x => { try { return JSON.parse('"' + x + '"'); } catch (e) { return x; } };
    const t = chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const c = chunk.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const d = chunk.match(/"lengthText":\{[^}]*"simpleText":"([\d:]+)"/);
    out.push({ id: id, title: t ? j(t[1]) : 'فيديو', channel: c ? j(c[1]) : '', dur: d ? d[1] : '' });
  }
  return out;
}

function videoTopic(q) {
  const t = String(q || '');
  if (!/(فيديو|فيديوهات|مقطع|مقاطع|يوتيوب|youtube|video|clip)/i.test(t)) return '';
  if (/(اعمل|أعمل|اصنع|انشئ|أنشئ|ولّد|ولد|generate|create)/i.test(t)) return '';
  if (!/(هات|جيب|شغل|وريني|اعرض|دور|فين|لاقي|ابحث|عايز|أريد|ممكن|فيه|عندك)/.test(t) && !/^(فيديو|video)/i.test(t.trim())) return '';
  return t.replace(/(هاتلي|هات|جيبلي|جيب|شغل|وريني|اعرض|دور|فين|لاقي|ابحث|عايز|أريد|ممكن|فيه|عندك|فيديوهات|فيديو|مقاطع|مقطع|من|على|عن|يوتيوب|youtube|video|clip|لي|ليا)/gi, ' ').replace(/\s+/g, ' ').trim();
}

const CMD = {
  mute: /(اكتم|أكتم|كتم|اسكت|أسكت|امنعه من الكتابة|منع الكتابة)/,
  ban: /(اطرد|أطرد|طرد|شيله|احظر|أحظر|حظره)/,
  unban: /(فك الحظر|أرجع|ارجعه|الغاء الحظر)/,
  warn: /(حذر|أنذر|انذار|إنذار|تحذير)/,
  rulesShow: /^(القوانين|قوانين|قانون الجروب|القواعد)\s*$/,
  rulesSet: /^(القوانين|القانون|القواعد)\s*[:：]\s*([\s\S]+)/,
  welcomeSet: /^(الترحيب|رسالة الترحيب|الترحيب للاعضاء|ترحيب)\s*[:：]\s*([\s\S]+)/,
  stats: /(الاحصائيات|إحصائيات|احصائيات|كام رسالة|عدد الرسائل|احصائية)/,
  help: /^(الأوامر|الاوامر|أوامر|اوامر|ساعدني|مساعدة|help)\s*$/,
  video: /(اعمل|أعمل|اصنع|ولّد|ولد|انشئ|أنشئ)\s*(فيديو|فلم|مقطع)/
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'POST') {
      const k = url.searchParams.get('k') || '';
      if (url.pathname === '/read') {
        const u = url.searchParams.get('u') || '';
        const pg = u ? await readUrl(u) : null;
        return new Response(JSON.stringify(pg || { error: 'could not read this link' }), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
      }
      if (url.pathname === '/yt') {
        const q = url.searchParams.get('q') || '';
        const videos = q ? await ytSearch(q, 6) : [];
        return new Response(JSON.stringify({ q: q, count: videos.length, videos: videos }), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' } });
      }
      if (url.pathname === '/game') {
        return new Response(GAME_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('sim')) {
        DRY = true; DRYLOG.length = 0;
        let u = null;
        try { u = JSON.parse(url.searchParams.get('u')); } catch (e) {}
        if (!u) return new Response('bad update', { status: 400 });
        const t0 = Date.now();
        try { await handleUpdate(u, env); } catch (e) { DRYLOG.push({ kind: 'error', e: String(e && e.message || e).slice(0, 200) }); }
        return new Response(JSON.stringify({ ms: Date.now() - t0, actions: DRYLOG }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('imgsave')) {
        const raw = url.searchParams.get('imgsave');
        const en = await imagePromptEN(env, raw);
        if (!en) return new Response('translate failed', { status: 503 });
        const blob = await genImage(env, en, url.searchParams.get('mm'));
        if (!blob) return new Response('gen failed', { status: 500 });
        return new Response(blob, { headers: { 'content-type': 'image/jpeg', 'x-prompt': encodeURIComponent(en).slice(0, 600) } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('log')) {
        const out = [];
        if (env.LOG) {
          const l = await env.LOG.list({ limit: 30 });
          const keys = (l.keys || []).map(x => x.name).sort().reverse().slice(0, 20);
          for (const kk of keys) { const v = await env.LOG.get(kk); if (v) out.push(JSON.parse(v)); }
        }
        return new Response(JSON.stringify({ has_kv: !!env.LOG, entries: out }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('img')) {
        const pr = url.searchParams.get('img');
        const t0 = Date.now();
        let out = { prompt: pr, ms: 0 };
        try {
          const r = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt: pr, steps: 4 });
          out.ms = Date.now() - t0;
          out.type = typeof r;
          out.keys = r && typeof r === 'object' ? Object.keys(r) : null;
          const b64 = r && (r.image || (r.result && r.result.image));
          out.bytes = b64 ? String(b64).length : 0;
          out.head = b64 ? String(b64).slice(0, 40) : JSON.stringify(r).slice(0, 200);
        } catch (e) { out.ms = Date.now() - t0; out.err = String(e && e.message || e).slice(0, 300); }
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('diag')) {
        const out = { hasAI: !!env.AI, hasToken: !!env.BOT_TOKEN, secret: !!env.WEBHOOK_SECRET };
        if (env.AI) {
          const mdl = url.searchParams.get('m') || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
          try {
            const r = await env.AI.run(mdl, { messages: [{ role: 'user', content: 'قل: تمام' }], max_tokens: 20 });
            out.model = mdl; out.ai = JSON.stringify(r).slice(0, 300);
          } catch (e) { out.model = mdl; out.aiErr = String(e && e.message || e).slice(0, 300); }
        }
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('wiki')) {
        const qq = url.searchParams.get('wiki'); const t0 = Date.now(); const out = {};
        try {
          const r = await fetch('https://ar.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent(qq) + '&gsrlimit=3&prop=extracts&explaintext=1&exlimit=max&format=json&origin=*');
          out.status = r.status;
          const d = await r.json();
          out.pages = d && d.query && d.query.pages ? Object.keys(d.query.pages).length : 0;
        } catch (e) { out.err = String(e && e.message || e).slice(0, 200); }
        out.ms = Date.now() - t0;
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('t')) {
        const q = url.searchParams.get('t'); const t0 = Date.now(); const out = {};
        out.apiaifree = String(await txt('https://api.apiaifree.com/v1/chat/completions', 30000, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-4o-mini', stream: false, messages: [{ role: 'user', content: q }] }) })).slice(0, 160);
        out.pollget = String(await txt('https://text.pollinations.ai/' + encodeURIComponent(q) + '?model=openai', 30000)).slice(0, 160);
        out.ms = Date.now() - t0;
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('cg')) {
        const out = {};
        const urls = {
          gecko: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,egp',
          binance: 'https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT',
          coinbase: 'https://api.coinbase.com/v2/prices/BTC-USD/spot',
          coincap: 'https://api.coincap.io/v2/assets/bitcoin'
        };
        for (const key in urls) {
          try { const r = await fetch(urls[key], { headers: { accept: 'application/json' } }); const t = await r.text(); out[key] = { status: r.status, body: t.slice(0, 120) }; }
          catch (e) { out[key] = { err: String(e && e.message || e).slice(0, 100) }; }
        }
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('ptest')) {
        const pr = url.searchParams.get('ptest') || 'a small brown kitten on a pile of books';
        const out = {};
        for (const mdl of ['flux', 'turbo']) {
          const u = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(pr) + '?model=' + mdl + '&width=768&height=768&nologo=true&seed=7';
          const c = new AbortController(); const t = setTimeout(() => c.abort(), 30000);
          try {
            const r = await fetch(u, { signal: c.signal, headers: { accept: 'image/*' } });
            const b = await r.arrayBuffer();
            out[mdl] = { status: r.status, ct: r.headers.get('content-type'), bytes: b.byteLength };
          } catch (e) { out[mdl] = { err: String(e && e.message || e).slice(0, 120) }; } finally { clearTimeout(t); }
        }
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('plan')) {
        const q = url.searchParams.get('plan'); const t0 = Date.now(); const out = { q };
        out.plan = await enPlan(env, q); out.planMs = Date.now() - t0; out.provider = LAST.src;
        out.exact = (await wikiTitle('en', out.plan.title)).map(x => x.title);
        out.enwiki = (await wiki('en', out.plan.q || q, 4)).map(x => x.title);
        out.ms = Date.now() - t0;
        return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET && url.searchParams.get('ask')) {
        const q = url.searchParams.get('ask');
        const t0 = Date.now();
        const r = await answerFor(q, env);
        return new Response(JSON.stringify({
          q, ms: Date.now() - t0, chars: (r.text || '').length, provider: LAST.src,
          answer: r.text,
          sources: (r.srcs || []).slice(0, url.searchParams.get('full') ? 20 : 5).map(x => ({ site: x.site, title: x.title, url: x.url }))
        }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (k && env.WEBHOOK_SECRET && k === env.WEBHOOK_SECRET) {
        const me = await getMe(env);
        const hookUrl = url.origin + '/?s=' + encodeURIComponent(env.WEBHOOK_SECRET);
        const hook = await j(`${TELE}${env.BOT_TOKEN}/setWebhook?url=${encodeURIComponent(hookUrl)}&drop_pending_updates=false`);
        const info = await j(`${TELE}${env.BOT_TOKEN}/getWebhookInfo`);
        return new Response(JSON.stringify({
          bot: me ? { id: me.id, username: me.username, name: me.first_name } : null,
          webhook_ok: !!(hook && hook.ok),
          webhook_desc: (hook && hook.description) || null,
          webhook_info: info && info.result ? { url: info.result.url, pending: info.result.pending_update_count, last_error: info.result.last_error_message || null } : null
        }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      return new Response('Chat X bot is running.', { status: 200 });
    }
    if (env.WEBHOOK_SECRET && url.searchParams.get('s') !== env.WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });
    let upd;
    try { upd = await request.json(); } catch (e) { return new Response('ok'); }
    try { await handleUpdate(upd, env); } catch (e) {}
    return new Response('ok');
  }
};


async function handleUpdate(upd, env) {
  if (upd.callback_query) return handleCallback(upd.callback_query, env);
  const msg = upd.message || upd.edited_message;
  if (!msg) return;

  const chatId = msg.chat.id;
  const isGroup = msg.chat.type === 'group' || msg.chat.type === 'supergroup';
  const meInfo = await getMe(env);
  const me = (env.BOT_USERNAME || (meInfo && meInfo.username) || '').toLowerCase();

  // stats counter
  if (isGroup) {
    const st = await kvGet(env, 'st:' + chatId, { msgs: 0, since: Date.now() });
    st.msgs = (st.msgs || 0) + 1;
    await kvPut(env, 'st:' + chatId, st);
  }

  // new members -> welcome
  if (msg.new_chat_members && msg.new_chat_members.length) {
    const w = await kvGet(env, 'wel:' + chatId, null);
    const rules = await kvGet(env, 'rules:' + chatId, null);
    for (const u of msg.new_chat_members) {
      if (u.is_bot) continue;
      const name = u.first_name || u.username || 'صديقنا';
      let t = w ? String(w).replace(/\{name\}/g, name) : `أهلاً بيك يا <b>${esc(name)}</b> في الجروب 👋\nابعت أي سؤال وأنا برد عليك بمصادر مفتوحة.`;
      if (rules) t += '\n\n<b>القوانين:</b>\n' + esc(String(rules).slice(0, 800));
      await send(env, chatId, t, null);
    }
    return;
  }

  if (!msg.text) return;
  const text = msg.text.trim();
  const isPrivate = msg.chat.type === 'private';
  const mentioned = me && text.toLowerCase().indexOf('@' + me) >= 0;
  const isReplyToBot = msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot;
  const fromId = msg.from ? msg.from.id : null;

  // anti-spam in groups
  if (isGroup && fromId && !mentioned) {
    const admin = await isAdmin(env, chatId, fromId);
    const links = (text.match(/https?:\/\//g) || []).length;
    const fwd = msg.forward_origin || msg.forward_from_chat;
    if (!admin && (links >= 3 || (fwd && links >= 1))) {
      await tg(env, 'deleteMessage', { chat_id: chatId, message_id: msg.message_id });
      await send(env, chatId, `⚠️ ${esc(msg.from.first_name || '')} الرسالة دي فيها لينكات كتير، اتمسحت.`, null);
      return;
    }
  }

  // rules set / welcome set (admins)
  let m;
  if ((m = text.match(CMD.rulesSet))) {
    if (isGroup && fromId && !(await isAdmin(env, chatId, fromId))) { await send(env, chatId, 'الأمر ده للمشرفين بس.', msg.message_id); return; }
    await kvPut(env, 'rules:' + chatId, m[2].trim());
    await send(env, chatId, '✅ القوانين اتحفظت. أي عضو جديد هيشوفها.', msg.message_id);
    return;
  }
  if ((m = text.match(CMD.welcomeSet))) {
    if (isGroup && fromId && !(await isAdmin(env, chatId, fromId))) { await send(env, chatId, 'الأمر ده للمشرفين بس.', msg.message_id); return; }
    await kvPut(env, 'wel:' + chatId, m[2].trim());
    await send(env, chatId, '✅ رسالة الترحيب اتحفظت. استخدم {name} مكان اسم العضو.', msg.message_id);
    return;
  }
  if (CMD.rulesShow.test(text)) {
    const rules = await kvGet(env, 'rules:' + chatId, null);
    await send(env, chatId, rules ? '<b>قوانين الجروب:</b>\n' + esc(String(rules)) : 'مفيش قوانين متسجلة. اكتب: القوانين: <نص القوانين>', msg.message_id);
    return;
  }
  if (CMD.stats.test(text)) {
    const st = await kvGet(env, 'st:' + chatId, { msgs: 0, since: Date.now() });
    const days = Math.max(1, Math.round((Date.now() - (st.since || Date.now())) / 86400000));
    await send(env, chatId, `<b>إحصائيات الجروب</b>\n• رسائل متسجلة: ${st.msgs || 0}\n• من بداية: ${days} يوم`, msg.message_id);
    return;
  }

  // moderation: mute / ban / unban / warn
  const mod = CMD.mute.test(text) ? 'mute' : CMD.ban.test(text) ? 'ban' : CMD.unban.test(text) ? 'unban' : CMD.warn.test(text) ? 'warn' : null;
  if (mod && isGroup) {
    if (fromId && !(await isAdmin(env, chatId, fromId))) { await send(env, chatId, 'الأمر ده للمشرفين بس.', msg.message_id); return; }
    const tgt = targetUser(msg, text);
    if (!tgt || !tgt.id) { await send(env, chatId, 'اعمل ريبلاي على رسالة الشخص، أو منشنه بالطريقة اللي بتديني يوزر آي دي.', msg.message_id); return; }
    if (mod === 'mute') {
      await tg(env, 'restrictChatMember', { chat_id: chatId, user_id: tgt.id, permissions: { can_send_messages: false }, until_date: Math.floor(Date.now() / 1000) + 3600 });
      await send(env, chatId, `🔇 ${esc(tgt.name || 'العضو')} اتكتم لمدة ساعة.`, msg.message_id);
    } else if (mod === 'ban') {
      await tg(env, 'banChatMember', { chat_id: chatId, user_id: tgt.id });
      await send(env, chatId, `🚫 ${esc(tgt.name || 'العضو')} اتحظر من الجروب.`, msg.message_id);
    } else if (mod === 'unban') {
      await tg(env, 'unbanChatMember', { chat_id: chatId, user_id: tgt.id, only_if_banned: true });
      await send(env, chatId, `✅ ${esc(tgt.name || 'العضو')} رجع للجروب.`, msg.message_id);
    } else {
      const k = 'warn:' + chatId + ':' + tgt.id;
      const w = await kvGet(env, k, { n: 0 });
      w.n = (w.n || 0) + 1;
      await kvPut(env, k, w);
      if (w.n >= 3) {
        await tg(env, 'restrictChatMember', { chat_id: chatId, user_id: tgt.id, permissions: { can_send_messages: false }, until_date: Math.floor(Date.now() / 1000) + 3600 });
        await kvPut(env, k, { n: 0 });
        await send(env, chatId, `⚠️ ${esc(tgt.name || 'العضو')} وصل ٣ تحذيرات واتكتم ساعة.`, msg.message_id);
      } else {
        await send(env, chatId, `⚠️ تحذير ${w.n}/3 لـ ${esc(tgt.name || 'العضو')}.`, msg.message_id);
      }
    }
    return;
  }

  // help
  if (CMD.help.test(text)) {
    await send(env, chatId, '<b>اللي أقدر أعمله</b>\n• أي سؤال: اكتبه عادي وأنا برد بمصادر وأرقام منسوبة.\n• صورة: «اعمل صورة قطة على كتاب» أو /صورة.\n• في الجروبات: «القوانين»، «القوانين: ...»، «الترحيب: ...»، «اكتم» (ريبلاي)، «اطرد»، «حذر»، «الاحصائيات».\n• /مصادر و/عن.', msg.message_id);
    return;
  }

  // slash commands
  if (text.indexOf('/start') === 0 || /^(القائمة|المنيو|ابدأ|start)\s*$/.test(text)) {
    await tg(env, 'sendMessage', { chat_id: chatId, text: MENU.text, parse_mode: 'HTML', reply_markup: MENU.keyboard });
    return;
  }
  if (text.indexOf('/مصادر') === 0 || text.indexOf('/sources') === 0 || /^مصادر\s*$/.test(text) || /^المصادر\s*$/.test(text)) {
    await send(env, chatId, '<b>المصادر المفتوحة اللي بستخدمها:</b>\n• ويكيبيديا وويكيميديا\n• OpenAlex وCrossref (أبحاث)\n• PubMed وDOAJ\n• World Bank (أرقام رسمية)\n• GOV.UK\n• Open Library\n• Semantic Scholar وarXiv (أبحاث)\n• DataCite وZenodo (بيانات وأبحاث)\n• Gutenberg (كتب مجانية)\n• بحث ويب\n\nكلها مجانية بدون مفاتيح مدفوعة.', msg.message_id);
    return;
  }
  if (text.indexOf('/عن') === 0 || text.indexOf('/about') === 0 || /^عن التطبيق\s*$/.test(text) || /^عن البوت\s*$/.test(text)) {
    await send(env, chatId, '<b>Chat X</b> — تطوير محمد فرج (Mohamed Farag).\nنسخة ويب: https://chatx-mofarag.pages.dev\nالكود: https://github.com/mohamed99900-spec/chatx-bot', msg.message_id);
    return;
  }

  if (!isPrivate && !mentioned && !isReplyToBot) return;

  const q = text.replace(new RegExp('@' + (me || 'x'), 'ig'), '').trim();
  if (!q) return;

  // capability questions first (never let the model deny real features)
  if (ASK_CAPS.test(q)) {
    await send(env, chatId, '<b>أنا Chat X — اللي بعمله:</b>\n• أجاوب على أي سؤال بالعربي من مصادر مفتوحة، وكل رقم بنسبه لمصدره بالاسم.\n• <b>أعمل صور</b> — اكتب: «اعمل صورة قطة على كتاب».\n• ألعاب مصغرة في المتصفح — اكتب: «عايز ألعب لعبة».\n• في الجروبات: ترحيب، قوانين، كتم، طرد، تحذيرات، إحصائيات، ومسح السبام.\n• مصادر: ويكيبيديا، أبحاث (OpenAlex/Crossref/PubMed)، البنك الدولي، GOV.UK، Open Library، وبحث ويب.', msg.message_id);
    return;
  }
  if (ASK_IMG.test(q)) {
    await send(env, chatId, 'أيوه، <b>بعمل صور</b> 🎨\nابعت الوصف على طول، مثال: «اعمل صورة قطة صغيرة قاعدة على كومة كتب، رسم دافئ».', msg.message_id);
    return;
  }

  // image intent
  if (text.indexOf('/صورة') === 0 || text.indexOf('/image') === 0) {
    const pr = text.replace(/^\/(صورة|image)\s*/, '').trim();
    if (!pr) { await send(env, chatId, 'اكتب وصف الصورة بعد الأمر، مثال: /صورة قطة على كتاب', msg.message_id); return; }
    const en0 = await imagePromptEN(env, pr);
    if (!en0) { await send(env, chatId, 'مش قادر أجهّز الوصف دلوقتي (خدمة التوليد المجانية مشغولة). جرّب بعد شوية.', msg.message_id); return; }
    const blob0 = await genImage(env, en0);
    if (blob0) await sendPhoto(env, chatId, blob0, '🎨 ' + pr.slice(0, 160) + '\n🖼 ' + String(en0 || pr).slice(0, 200) + '\n— Chat X (محمد فرج)', msg.message_id);
    else await send(env, chatId, 'مش قادر أولّد الصورة دلوقتي، جرّب تاني.', msg.message_id);
    return;
  }
  const ip = imagePrompt(q);
  if (ip !== null && ip !== '' && ip.length >= 1) {
    if (ip.replace(/\s+/g, ' ').trim().length < 4) {
      await send(env, chatId, 'عايز أعرف الوصف أكتر قبل ما أولّد: الشكل إيه والجو؟ مثال: «اعمل صورة كلب صغير بني قاعد على العشب وقت الغروب».', msg.message_id);
      return;
    }
    const en = await imagePromptEN(env, ip);
    if (!en) { await send(env, chatId, 'مش فاهم الوصف كويس. اكتبه أوضح شوية، مثال: «اعمل صورة كلب صغير بني قاعد على العشب».', msg.message_id); return; }
    const blob = await genImage(env, en);
    if (blob) {
      await sendPhoto(env, chatId, blob, '🎨 ' + ip.slice(0, 160) + '\n🖼 ' + en.slice(0, 200) + '\n— Chat X (محمد فرج)', msg.message_id);
      return;
    }
    await send(env, chatId, 'توليد الصورة فشل، جرّب تاني أو وصف تاني.', msg.message_id);
    return;
  }
  if (/(العاب|ألعاب|لعبة|العب|نلعب)/.test(q) && q.length < 60) {
    await send(env, chatId, '🎮 <b>لعبة الذاكرة</b> — افتح اللينك والعب على طول (شغالة على الموبايل):\n' + GAME_URL, msg.message_id);
    return;
  }
  if (CMD.video.test(q)) {
    await send(env, chatId, 'توليد الفيديو محتاج خدمة مدفوعة، ومحمد مش بيدفع. اللي أقدر أعمله دلوقتي: صورة عالية الجودة + وصف مشاهد للفيديو. تحب أعمل الصورة؟', msg.message_id);
    return;
  }

  const APP_URL = 'https://chatx-mofarag.pages.dev';
  const link = (q.match(/https?:\/\/[^\s<>"']+/) || [])[0] || '';
  if (link) {
    const ytm = link.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
    if (ytm) {
      await send(env, chatId, '▶️ <b>الفيديو</b>\n' + esc(link) + '\n\nعايز تشغّله جوه المحادثة؟ افتحه في Chat X:\n' + APP_URL + '?play=' + encodeURIComponent(link), msg.message_id);
      return;
    }
    if (/\.(mp4|webm|m4v)(\?|$)/i.test(link)) {
      await tg(env, 'sendVideo', { chat_id: chatId, video: link, caption: '— Chat X (محمد فرج)', reply_to_message_id: msg.message_id });
      return;
    }
    const pg = await readUrl(link);
    if (pg && pg.text) {
      const sys = 'You are Chat X, developed by Mohamed Farag (محمد فرج). The user pasted a link. Say in Egyptian Arabic, briefly and smartly, what this page is, the 3-5 most useful points in it, and what the user can do with it. Do not ask what they want unless the page is empty. Never invent anything not in the page text.';
      const ans = await ask(env, sys, 'URL: ' + link + '\nTITLE: ' + (pg.title || '') + '\n\nPAGE TEXT:\n' + String(pg.text).slice(0, 6500));
      const body = (ans && ans.length > 5) ? ans : ('الصفحة دي: ' + (pg.title || pg.site) + '\n' + String(pg.text).slice(0, 600));
      await send(env, chatId, esc(body), msg.message_id);
      await histAdd(env, chatId, q, body);
      return;
    }
  }
  const vtopic = videoTopic(q);
  if (vtopic) {
    const vids = await ytSearch(vtopic, 4);
    if (!vids.length) { await send(env, chatId, 'مش لاقيت فيديو واضح عن كده. اكتب الموضوع بكلمتين تاني وأنا أدور.', msg.message_id); return; }
    const v = vids[0];
    const url = 'https://www.youtube.com/watch?v=' + v.id;
    await send(env, chatId, '▶️ <b>' + esc(v.title.slice(0, 90)) + '</b>\n' + esc(v.channel || '') + (v.dur ? ' · ' + esc(v.dur) : '') + '\n' + url + '\n\nتشغيل جوه المحادثة: ' + APP_URL + '?play=' + encodeURIComponent(url), msg.message_id);
    return;
  }

  const fxx = fxAsk(q);
  if (fxx) {
    const fxr = await fxAnswer(fxx);
    if (fxr) { await send(env, chatId, esc(fxr), msg.message_id); await histAdd(env, chatId, q, fxr); return; }
  }
  const cpk = cryptoAsk(q);
  if (cpk) {
    const cpr = await cryptoAnswer(cpk);
    if (cpr) { await send(env, chatId, esc(cpr), msg.message_id); await histAdd(env, chatId, q, cpr); return; }
  }
  const wxc = wxAsk(q);
  if (wxc !== '') {
    const wxr = wxc ? await wxAnswer(wxc) : null;
    await send(env, chatId, esc(wxr || 'مش لاقي المدينة دي. اكتب اسم المدينة بشكل أوضح.'), msg.message_id);
    if (wxr) await histAdd(env, chatId, q, wxr);
    return;
  }

  const t0 = Date.now();
  const { text: ans } = await answerFor(q, env, chatId);
  const ok = await send(env, chatId, esc(ans), msg.message_id);
  await histAdd(env, chatId, q, ans);
  await logEvent(env, { at: new Date().toISOString(), chat_id: chatId, chat_type: msg.chat.type, text: q.slice(0, 120), ans_chars: (ans || '').length, ms: Date.now() - t0, sent: ok, attributed: (ans || '').indexOf('📌') >= 0 });
}


async function handleCallback(cq, env) {
  const chatId = cq.message && cq.message.chat ? cq.message.chat.id : null;
  const msgId = cq.message ? cq.message.message_id : null;
  const data = cq.data || '';
  await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id });
  if (!chatId) return;

  if (data === 'home') {
    await tg(env, 'editMessageText', { chat_id: chatId, message_id: msgId, text: MENU.text, parse_mode: 'HTML', reply_markup: MENU.keyboard });
    return;
  }
  if (data.indexOf('s:') === 0) {
    const sec = SECTIONS[data.slice(2)];
    if (sec) await tg(env, 'editMessageText', { chat_id: chatId, message_id: msgId, text: sec.text, parse_mode: 'HTML', reply_markup: sec.keyboard });
    return;
  }
  if (data.indexOf('q:') === 0) {
    const payload = data.slice(2);
    const bar = payload.indexOf('|');
    const kind = bar >= 0 ? payload.slice(0, bar) : payload;
    const arg = bar >= 0 ? payload.slice(bar + 1) : '';

    if (kind === 'game') {
      await tg(env, 'sendMessage', { chat_id: chatId, text: '🎮 <b>لعبة الذاكرة</b> — افتح اللينك والعب على طول:\n' + GAME_URL, parse_mode: 'HTML', disable_web_page_preview: true });
      return;
    }
    if (kind === 'help') {
      await tg(env, 'sendMessage', { chat_id: chatId, text: '<b>الأوامر</b>\n• أي سؤال: اكتبه عادي.\n• صورة: «اعمل صورة ...».\n• لعبة: «عايز ألعب لعبة».\n• جروبات: «القوانين»، «القوانين: ...»، «اكتم»، «اطرد»، «حذر»، «الاحصائيات».', parse_mode: 'HTML' });
      return;
    }
    if (kind === 'img') {
      const en = await imagePromptEN(env, arg);
      const blob = await genImage(env, en || arg);
      if (blob) await sendPhoto(env, chatId, blob, '🎨 ' + arg.slice(0, 150) + '\n🖼 ' + String(en || arg).slice(0, 200) + '\n— Chat X (محمد فرج)', null);
      else await send(env, chatId, 'توليد الصورة فشل، جرّب تاني.', null);
      return;
    }
    if (kind === 'ask') {
      const t0 = Date.now();
      const { text: ans } = await answerFor(arg, env, chatId);
      await send(env, chatId, esc(ans), null);
      await histAdd(env, chatId, arg, ans);
      await logEvent(env, { at: new Date().toISOString(), chat_id: chatId, chat_type: 'callback', text: arg.slice(0, 120), ans_chars: (ans || '').length, ms: Date.now() - t0, sent: true, attributed: (ans || '').indexOf('📌') >= 0 });
      return;
    }
  }
}
