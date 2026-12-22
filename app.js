'use strict';
const $ = (s, r = document) => r.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ORDER = ['approval', 'ready', 'scheduled', 'making', 'idea', 'published'];
const ICON = {
  instagram:'<rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.7"/><circle cx="14.6" cy="5.4" r=".6"/>',
  facebook:'<path d="M12 18v-7h2.6l.4-3h-3V6.4c0-.9.3-1.6 1.6-1.6H15V2.2C14.600 2.100 13.800 2 13 2c-2.400 0-4 1.400-4 4v2H6.500v3H9v7"/>',
  group:'<circle cx="7" cy="7" r="3"/><path d="M1.500 17c0-3 2.400-5 5.500-5s5.500 2 5.500 5M13 4.300a3 3 0 0 1 0 5.400M15 12.500c2 .6 3.500 2.300 3.500 4.500"/>',
  linkedin:'<rect x="2" y="2" width="16" height="16" rx="3"/><path d="M6 9v5M6 6v.1M9.500 14V9M9.500 11.200c0-1.300.9-2.200 2.200-2.200S14 9.800 14 11.200V14"/>',
  blog:'<path d="M4 2h9l3 3v13H4zM7 8h6M7 11h6M7 14h4"/>'};
const icon = k => `<svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.blog}</svg>`;
let D, key, month, lastGood = 0, trail = [], filter = {status:'', on:'', kind:'', q:''};
// ---- language: remembered on this device; the first visit follows the phone's language
let lang = (() => { try { const s = localStorage.getItem('qure-lang'); if (WORDS[s]) return s; } catch {} return (navigator.language || '').startsWith('ar') ? 'ar' : 'en'; })(), W = WORDS[lang];
const tx = (o, f) => (lang === 'ar' && (f === 'text' ? o.ar : o.ar?.[f])) || o[f] || '';
function chrome() {
  document.documentElement.lang = lang; document.documentElement.dir = W.dir; document.title = W.title;
  document.querySelectorAll('[data-w]').forEach(e => e.innerHTML = W[e.dataset.w]);
  document.querySelectorAll('[data-label]').forEach(e => { e.setAttribute('aria-label', W[e.dataset.label]); if (e.tagName === 'A') e.title = W[e.dataset.label]; });
  const b = $('#lang'); b.textContent = W.other; b.setAttribute('aria-label', W.otherAria); b.lang = lang === 'ar' ? 'en' : 'ar'; fresh();
}
const fresh = () => { $('#fresh').textContent = $('#fresh2').textContent = D ? W.updated(nice(D.updated), clock(D.updated)) : ''; };
function speak(l) {
  lang = l; W = WORDS[l]; try { localStorage.setItem('qure-lang', l); } catch {}
  chrome(); if (D) { draw(app.dataset.page || 'today'); if (sheet.open) post(sheet.dataset.id); } else if ($('#gate')) gate();
}

// ---- password: the files online are encrypted; the key is made from the password on this device only
const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), to64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const SAVED = 'qure-content-key', blobs = new Map();
const store = { get(){ try { return localStorage.getItem(SAVED) || sessionStorage.getItem(SAVED); } catch { return null; } },
  set(v, keep){ try { (keep ? localStorage : sessionStorage).setItem(SAVED, v); } catch {} }, clear(){ try { localStorage.removeItem(SAVED); sessionStorage.removeItem(SAVED); } catch {} } };
const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
async function makeKey(pass) {
  const r = await fetch('lock.json?t=' + Date.now(), {cache:'no-store'}); if (!r.ok) throw new Error('net');
  const L = await r.json(), base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:un64(L.salt), iterations:L.n}, base, 256);
}
async function fetchOpen(path, opt) {
  const r = await fetch(path, opt); if (!r.ok) throw new Error('net');
  const b = new Uint8Array(await r.arrayBuffer());
  try { return await crypto.subtle.decrypt({name:'AES-GCM', iv:b.subarray(0, 12)}, key, b.subarray(12)); } catch { throw new Error('key'); }
}
function media(m) {     // {f: file, t: kind, n: download name} -> {blob, url}
  if (!blobs.has(m.f)) blobs.set(m.f, fetchOpen(m.f).then(b => { const blob = new Blob([b], {type:m.t}); return {blob, url:URL.createObjectURL(blob)}; }).catch(e => { blobs.delete(m.f); throw e; }));
  return blobs.get(m.f);
}
const byId = id => D.items.find(i => i.id === id);
// pictures open only when they are about to be seen, so a long list stays quick
const seen = new IntersectionObserver(L => L.forEach(({isIntersecting, target:el}) => { if (!isIntersecting) return; seen.unobserve(el); const i = byId(el.dataset.m); if (i) media(i.thumb).then(x => el.src = x.url, () => {}); }), {rootMargin:'500px'});
function hydrate(root) { seen.disconnect(); root.querySelectorAll('img[data-m]:not([src])').forEach(el => seen.observe(el)); }
async function save(i) {
  let x; try { x = await media(i.file); } catch { return toast(W.noSave); }
  const f = new File([x.blob], i.file.n, {type:i.file.t});
  // on a phone the share sheet can save to Photos or go straight to Instagram
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files:[f]})) { try { return await navigator.share({files:[f]}); } catch (e) { if (e.name === 'AbortError') return; } }
  grab(x.url, i.file.n);
}
function grab(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); }
function gate(msg = '') {
  key = D = undefined; store.clear(); blobs.forEach(p => p.then(x => URL.revokeObjectURL(x.url), () => {})); blobs.clear();
  if (sheet.open) sheet.close();
  document.body.classList.add('locked'); delete app.dataset.page; fresh();
  if (!globalThis.crypto?.subtle) { app.innerHTML = '<p class="empty">' + W.https + '</p>'; return; }
  app.innerHTML = `<form class="gate" id="gate"><h1>${W.brand}</h1><p class="lead">${W.gateLead}</p>
  <input type="text" name="username" value="qure" autocomplete="username" hidden>
  <label for="pw">${W.password}</label><input id="pw" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required>
  <label class="opt"><input type="checkbox" id="show"> ${W.show}</label><label class="opt"><input type="checkbox" id="keep" checked> ${W.keep}</label>
  <button class="btn main">${W.open}</button><p class="err" role="alert">${esc(msg)}</p></form>`;
  $('#pw').focus();
}
document.addEventListener('submit', async e => {
  if (e.target.id === 'ask') return e.preventDefault();
  if (e.target.id !== 'gate') return; e.preventDefault();
  const b = $('.gate button'), err = $('.gate .err'), keep = $('#keep').checked; b.disabled = true; b.textContent = W.opening; err.textContent = '';
  try {
    const raw = await makeKey($('#pw').value.trim()); key = await aes(raw); await load(true); store.set(to64(raw), keep);
  } catch (x) { key = undefined; b.disabled = false; b.textContent = W.open; err.textContent = x.message === 'key' ? W.wrong : W.noLoad; if (x.message === 'key') $('#pw').select(); }
});

// every time in the list is Cairo time, so "now" is read in Cairo too
const now = () => new Date().toLocaleString('sv-SE', {timeZone:'Africa/Cairo'}).replace(' ', 'T').slice(0, 16);
const day = t => t.slice(0, 10);
const asDate = t => new Date(day(t) + 'T12:00:00Z');
const fmt = (t, o) => asDate(t).toLocaleDateString(W.dates, {timeZone:'UTC', ...o});
const addDays = (d, n) => { const x = asDate(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const clock = t => { const [h, m] = t.slice(11, 16).split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? W.am : W.pm}`; };
const near = t => { const d = day(t), n = day(now()); return d === n ? W.tod : d === addDays(n, 1) ? W.tom : d === addDays(n, -1) ? W.yes : ''; };
const nice = t => near(t) || fmt(t, {weekday:'short', day:'numeric', month:'short'});
const label = d => near(d) || fmt(d, {weekday:'long'});
const outs = i => i.placements || [], caps = i => i.captions || [];
const acc = k => W.on[k] || D.accounts[k]?.name || k;
const isVid = i => !!i.file?.t.startsWith('video');
const dl = i => W.dl[isVid(i) ? 'video' : 'image'];
const to = i => `#/post/${esc(i.id)}`;

function pState(p, i) {
  if (p.status === 'published') return 'published';
  if (p.status === 'unconfirmed') return 'check';
  if (p.status === 'scheduled') return p.at < now() ? 'check' : 'scheduled';
  if (p.status === 'ready') return p.at && day(p.at) < day(now()) ? 'late' : 'ready';
  return i.stage || 'ready';
}
function iState(i) {
  if (i.stage) return i.stage;
  const s = outs(i).map(p => pState(p, i));
  return s.includes('ready') ? 'ready' : s.includes('scheduled') ? 'scheduled' : s.includes('late') ? 'ready' : 'published';
}
const st = s => `<span class="st s-${s}"><span class="band"></span>${W.s[s]}</span>`;
const thumb = i => i.thumb ? `<img class="thumb" data-m="${esc(i.id)}" alt="">` : `<span class="thumb">${icon(outs(i)[0]?.on || 'blog')}</span>`;
const events = () => D.items.flatMap(i => outs(i).filter(p => p.at).map(p => ({i, p, s:pState(p, i), ons:[p.on]}))).sort((a, b) => a.p.at < b.p.at ? -1 : 1);
// one line per post when it goes to several places at the same time
const merged = () => events().reduce((L, e) => { const m = L.find(x => x.i === e.i && x.p.at === e.p.at && x.s === e.s); if (!m) L.push(e); else if (!m.ons.includes(e.p.on)) m.ons.push(e.p.on); return L; }, []);
const places = e => e.ons.map(acc).join(W.and);
const icons = e => e.ons.map(icon).join('');
const how = p => p.status === 'published' ? '' : p.by === 'hand' ? W.hand : W.auto;
const row = (e, when) => `<a class="row" href="${to(e.i)}">${thumb(e.i)}<span class="mid"><b dir="auto">${esc(tx(e.i, 'title'))}</b><small>${icons(e)}<span>${places(e)}${when ? W.c + when : (e.p.on === 'group' ? '' : W.c + clock(e.p.at)) + how(e.p)}</span></small></span>${when ? '' : st(e.s)}</a>`;
const lastAt = i => outs(i).map(p => p.at || '').sort().pop() || '';

function whenLine(i) {
  const n = outs(i).filter(p => p.at && pState(p, i) !== 'published' && p.at >= day(now())).sort((a, b) => a.at < b.at ? -1 : 1)[0], l = lastAt(i);
  return n ? nice(n.at) + (n.on === 'group' ? '' : W.c + clock(n.at)) : l ? nice(l) : tx(i, 'when') || (outs(i).length ? W.anyTime : W.noDateYet);
}
function card(i, acts) {
  const c = caps(i)[0], ig = caps(i).findIndex(c => c.for.includes('instagram') || c.for.includes('story'));
  return `<article class="card"><a href="${to(i)}"><div class="pic">${i.thumb ? `<img data-m="${esc(i.id)}" alt="">` : `<span class="words" dir="auto">${esc(c ? c.text.replace(/[#*>_]/g, '') : tx(i, 'note'))}</span>`}${isVid(i) ? `<span class="len">▶ ${i.length}</span>` : ''}</div>
  <div class="txt"><p class="kind">${st(iState(i))}<span>${W.k[i.type]}</span></p><h3 dir="auto">${esc(tx(i, 'title'))}</h3><p class="on">${[...new Set(outs(i).map(p => p.on))].map(icon).join('')}<span>${esc(whenLine(i))}</span></p></div></a>${acts ? `<div class="acts">${i.file ? `<button class="btn main" data-save="${esc(i.id)}">${dl(i)}</button>` : ''}${ig > -1 ? `<button class="btn" data-copy="${esc(i.id)}" data-n="${ig}">${W.copyCap}</button>` : ''}</div>` : ''}</article>`;
}
function today() {
  const n = now(), ev = merged(), soon = ev.filter(e => e.s !== 'published' && day(e.p.at) >= day(n) && day(e.p.at) <= addDays(n, 7) && e.s !== 'check');
  const c = Object.fromEntries(ORDER.map(s => [s, D.items.filter(i => iState(i) === s).length]));
  const up = D.items.filter(i => i.file && outs(i).some(p => p.on === 'instagram' && pState(p, i) === 'ready')).sort((a, b) => (a.type === 'story') - (b.type === 'story'));
  const wait = D.items.filter(i => i.stage === 'approval').sort((a, b) => (a.type === 'article') - (b.type === 'article'));
  const late = ev.filter(e => e.s === 'late' || e.s === 'check');
  const set = soon.filter(e => e.s === 'ready' || e.s === 'scheduled').length, days = [...new Set(soon.map(e => day(e.p.at)))];
  const li = l => `<li><time>${nice(l.at)}${W.c}${clock(l.at)}</time>${l.item && byId(l.item) ? `<a href="#/post/${esc(l.item)}" dir="auto">${esc(tx(l, 'text'))}</a>` : `<span dir="auto">${esc(tx(l, 'text'))}</span>`}</li>`;
  return `<h1>${fmt(n, {weekday:'long', day:'numeric', month:'long'})}</h1><p class="lead">${W.set(set)} ${soon.length > set ? W.more(soon.length - set) : ''}</p><a class="btn main cta" href="#/ideas">${W.askCta}</a>
  <div class="strip">${ORDER.map(s => `<a class="s-${s}" href="#/all/${s}"><strong>${c[s]}</strong><span><span class="band"></span>${W.s[s]}</span></a>`).join('')}</div>
  ${wait.length ? `<section class="shelfbox"><div class="head"><h2>${W.okHead}</h2><a href="#/all/approval">${W.seeAll(wait.length)}</a></div><div class="shelf">${wait.map(i => card(i)).join('')}</div></section>` : ''}
  <section class="shelfbox"><div class="head"><h2>${W.upHead}</h2></div><p class="lead">${up.length ? W.upLead : W.upNone}</p>${up.length ? `<div class="shelf">${up.map(i => card(i, true)).join('')}</div>` : ''}</section>
  <div class="cols"><section><div class="head"><h2>${W.nextHead}</h2><a href="#/calendar">${W.openCal}</a></div>
    ${days.map(d => `<div class="day"><div>${label(d)}<small>${fmt(d, {day:'numeric', month:'long'})}</small></div><div>${soon.filter(e => day(e.p.at) === d).map(e => row(e)).join('')}</div></div>`).join('') || `<p class="empty">${W.noNext}</p>`}</section>
  <div class="stack">${late.length ? `<section class="panel"><div class="head"><h2>${W.lateHead}</h2></div>${late.map(e => row(e, nice(e.p.at))).join('')}</section>` : ''}
    <section class="panel"><div class="head"><h2>${W.logHead}</h2></div><ul class="log">${D.log.slice(0, 5).map(li).join('')}</ul>${D.log.length > 5 ? `<details><summary>${W.olderLog}</summary><ul class="log">${D.log.slice(5, 30).map(li).join('')}</ul></details>` : ''}</section></div></div>`;
}
function calendar() {
  month ??= now().slice(0, 7);
  const first = month + '-01', lead = (asDate(first).getUTCDay() + 1) % 7, start = addDays(first, -lead);
  const next = addDays(month + '-28', 5).slice(0, 7), count = Math.ceil((lead + Math.round((asDate(next + '-01') - asDate(first)) / 864e5)) / 7) * 7;
  const ev = merged(), cells = Array.from({length:count}, (_, k) => addDays(start, k));
  const inMonth = [...new Set(ev.map(e => day(e.p.at)))].filter(d => d.startsWith(month));
  return `<div class="calhead"><h1>${fmt(first, {month:'long', year:'numeric'})}</h1><button class="btn" data-month="-1">${W.earlier}</button><button class="btn" data-month="0">${W.thisMonth}</button><button class="btn" data-month="1">${W.later}</button></div>
  <div class="cal">${W.days.map(d => `<div class="dow">${d}</div>`).join('')}${cells.map(d => `<div class="cell${d.startsWith(month) ? '' : ' out'}${d === day(now()) ? ' now' : ''}"><span class="n">${+d.slice(8)}</span>${ev.filter(e => day(e.p.at) === d).map(e => `<a class="chip s-${e.s}" href="${to(e.i)}" title="${esc([tx(e.i, 'title'), places(e), clock(e.p.at), W.s[e.s]].join(W.c))}">${icons(e)}<span dir="auto">${esc(tx(e.i, 'title'))}</span></a>`).join('')}</div>`).join('')}</div>
  <div class="agenda">${inMonth.map(d => `<div class="day" ${d === inMonth.find(x => x >= day(now())) && d.startsWith(now().slice(0, 7)) ? 'id="nowday"' : ''}><div>${label(d)}<small>${fmt(d, {day:'numeric', month:'long'})}</small></div><div>${ev.filter(e => day(e.p.at) === d).map(e => row(e)).join('')}</div></div>`).join('') || `<p class="empty">${W.emptyMonth}</p>`}</div>
  <div class="key">${['approval','ready','scheduled','published','late','check'].map(st).join('')}</div>`;
}
const isKind = (i, k) => !k || (k === 'people' ? !!i.people : i.type === k);
const match = (i, k = filter.kind) => isKind(i, k) && (!filter.status || iState(i) === filter.status) && (!filter.on || outs(i).some(p => p.on === filter.on) || caps(i).some(c => c.for.includes(filter.on)))
  && (!filter.q || [i.title, i.ar?.title, i.topic, ...caps(i).map(c => c.text)].join(' ').toLowerCase().includes(filter.q.toLowerCase()));
function cards() {
  const L = D.items.filter(i => match(i)), up = i => lastAt(i) || '9';
  return ORDER.map(s => { const P = L.filter(i => iState(i) === s).sort((a, b) => (a.type === 'article') - (b.type === 'article') || (s === 'published' ? (lastAt(a) < lastAt(b) ? 1 : -1) : up(a) < up(b) ? -1 : up(a) > up(b) ? 1 : 0));
    return P.length ? `<section class="group"><h2 class="s-${s}"><span class="band"></span>${W.s[s]} <i>${P.length}</i></h2><div class="grid">${P.map(i => card(i)).join('')}</div></section>` : ''; }).join('')
    || `<p class="empty">${W.nothing}</p><button class="btn" data-clear>${W.clear}</button>`;
}
const tabs = () => Object.entries(W.g).map(([k, t]) => `<button data-kind="${k}" aria-pressed="${filter.kind === k}">${t} <i>${D.items.filter(i => match(i, k)).length}</i></button>`).join('');
function all() {
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  return `<h1>${W.all}</h1><div class="filters"><input type="search" id="q" placeholder="${W.find}" aria-label="${W.find}" value="${esc(filter.q)}">
  <select id="status" aria-label="${W.status}">${opt('', W.anyStatus, filter.status)}${ORDER.map(s => opt(s, W.s[s], filter.status)).join('')}</select>
  <select id="on" aria-label="${W.platform}">${opt('', W.allPlatforms, filter.on)}${Object.keys(D.accounts).map(k => opt(k, acc(k), filter.on)).join('')}</select></div>
  <div class="tabs" role="group" aria-label="${W.type}">${tabs()}</div><div id="list">${cards()}</div>`;
}
const refill = () => { $('#list').innerHTML = cards(); $('.tabs').innerHTML = tabs(); hydrate(app); };
// ---- ideas and requests: written here, sent on WhatsApp, answered in the list
const DRAFT = 'qure-draft', SENT = 'qure-sent', local = {get(k, d){ try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
const blank = () => ({kind:'', topic:[], on:[], when:'any', date:'', text:'', link:'', name:local.get('qure-name', '')});
let ask = {...blank(), ...local.get(DRAFT, {})}, photo = null;
const KINDS = ['video', 'image', 'story', 'text', 'article'], SPOTS = ['instagram', 'facebook', 'linkedin', 'group', 'blog'], STEPS = ['sent', 'planned', 'making', 'done'];
const topicName = k => k === 'x' ? W.elseT : W.topics[k];
const wa = t => window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
const askText = ref => [W.msg.head + (ref ? ` (#${ref})` : ''), '', `${W.msg.kind}: ${ask.kind ? W.k[ask.kind] : W.notSure}`, ask.topic.length && `${W.msg.topic}: ${ask.topic.map(topicName).join(W.c)}`, ask.on.length && `${W.msg.on}: ${ask.on.map(acc).join(W.c)}`,
  `${W.msg.when}: ${ask.when === 'date' && ask.date ? fmt(ask.date, {weekday:'long', day:'numeric', month:'long'}) : W.whens[ask.when === 'date' ? 'any' : ask.when]}`, '', ask.text.trim() || '…', ask.link.trim() && `\n${W.msg.link}: ${ask.link.trim()}`, ask.name.trim() && `\n${W.msg.name}: ${ask.name.trim()}`].filter(x => x || x === '').join('\n');
const chips = (f, L) => `<div class="chips" role="group" aria-label="${W.q[f]}">${L.map(([v, t, ic]) => `<button type="button" data-ask="${f}" data-v="${v}" aria-pressed="${Array.isArray(ask[f]) ? ask[f].includes(String(v)) : ask[f] === v}">${ic ? icon(ic) : ''}${t}</button>`).join('')}</div>`;
function reqs() {
  const L = D.requests || [], mine = local.get(SENT, []).filter(m => !L.some(r => r.ref === m.ref)).map(m => ({...m, status:'sent'}));
  return [...mine, ...L].map(r => { const n = STEPS.indexOf(r.status); return `<li class="req"><p dir="auto"><b>${esc(tx(r, 'title'))}</b></p><small>${nice(r.at)}</small><ol class="track" aria-label="${W.steps[r.status]}">${STEPS.map((k, x) => `<li class="${x <= n ? 'on' : ''}"${x === n ? ' aria-current="step"' : ''}>${W.steps[k]}</li>`).join('')}</ol>${r.reply ? `<p class="lead" dir="auto">${W.reply}${esc(tx(r, 'reply'))}</p>` : ''}${r.item && byId(r.item) ? `<a class="go" href="#/post/${esc(r.item)}">${W.seePost}</a>` : ''}</li>`; }).join('') || `<li class="empty">${W.noMine}</li>`;
}
function ideas() {
  const h = (f, x) => `<h2>${W.q[f]}${x ? ` <small>${x}</small>` : ''}</h2>`, need = D.items.filter(i => i.ask);
  return `<h1>${W.ideasHead}</h1><p class="lead">${W.ideasLead}</p><div class="cols askcols"><form class="ask" id="ask">
  <section>${h('kind')}${chips('kind', [['', W.notSure], ...KINDS.map(k => [k, W.k[k]])])}</section>
  <section>${h('text')}<p class="mini">${W.startHead}</p><div class="chips starts">${W.starts.map((x, n) => `<button type="button" data-start="${n}">${x[0]}</button>`).join('')}</div><textarea id="asktext" data-f="text" rows="5" dir="auto" maxlength="1500" aria-label="${W.q.text}" placeholder="${W.textHint}">${esc(ask.text)}</textarea><p class="err" id="askerr" role="alert"></p></section>
  <section>${h('topic', W.many)}${chips('topic', [...W.topics.map((t, n) => [String(n), t]), ['x', W.elseT]])}</section>
  <section>${h('on', W.many)}${chips('on', SPOTS.map(k => [k, acc(k), k]))}</section>
  <section>${h('when')}${chips('when', Object.entries(W.whens))}<input type="date" data-f="date" aria-label="${W.whens.date}" min="${day(now())}" value="${esc(ask.date)}"${ask.when === 'date' ? '' : ' hidden'}></section>
  <section class="two"><label>${h('link', W.opt)}<input type="url" inputmode="url" data-f="link" dir="ltr" placeholder="https://" value="${esc(ask.link)}"></label><label>${h('name', W.opt)}<input type="text" data-f="name" dir="auto" autocomplete="name" value="${esc(ask.name)}"></label></section>
  ${canPhoto() ? `<section>${h('photo', W.opt)}<label class="btn file">${W.q.photo}<input type="file" id="photo" accept="image/*"></label> <span id="photoname"></span></section>` : ''}
  </form><div class="stack"><section class="panel bubblebox"><div class="head"><h2>${W.preview}</h2></div><pre class="bubble" id="bubble" dir="auto"></pre><button class="btn main wide" data-sendask>${W.send}</button></section>
  ${need.length ? `<section class="panel"><div class="head"><h2>${W.needYou}</h2></div>${need.map(i => `<a class="row" href="${to(i)}">${thumb(i)}<span class="mid"><b dir="auto">${esc(tx(i, 'needs'))}</b><small><span dir="auto">${esc(tx(i, 'title'))}</span></small></span></a>`).join('')}</section>` : ''}
  <section class="panel"><div class="head"><h2>${W.mine}</h2></div><ul class="reqs">${reqs()}</ul></section></div></div>`;
}
const canPhoto = () => { try { return matchMedia('(pointer:coarse)').matches && !!navigator.canShare?.({files:[new File([''], 'a.jpg', {type:'image/jpeg'})]}); } catch { return false; } };
function askShow() {
  const b = $('#bubble'); if (!b) return; b.textContent = askText(); local.set(DRAFT, ask); local.set('qure-name', ask.name);
  document.querySelectorAll('[data-ask]').forEach(e => { const v = ask[e.dataset.ask]; e.setAttribute('aria-pressed', Array.isArray(v) ? v.includes(e.dataset.v) : v === e.dataset.v); });
  const d = $('[data-f=date]'); if (d) d.hidden = ask.when !== 'date'; const n = $('#photoname'); if (n) n.innerHTML = photo ? `${esc(W.photoOn(photo.name))} <button type="button" class="link" data-nophoto>${W.remove}</button>` : '';
}
async function sendAsk() {
  if (ask.text.trim().length < 5) { $('#askerr').textContent = W.tooShort; return $('#asktext').focus(); }
  const ref = Math.random().toString(36).slice(2, 6).toUpperCase(), t = askText(ref);
  if (photo) { try { await navigator.share({files:[photo], text:t}); } catch (e) { if (e.name === 'AbortError') return; wa(t); } } else wa(t);
  local.set(SENT, [{ref, title:ask.text.trim().slice(0, 140), at:now()}, ...local.get(SENT, [])].slice(0, 30));
  ask = blank(); photo = null; draw('ideas'); toast(W.sentOk);
}

// ---- publish: copies the caption, hands over the file and opens the right place. A person always presses Post.
const FB = 'asset_id=1400944623110700&business_id=2527638721056712';
const place = (i, on, p, text) => on === 'instagram' ? 'https://www.instagram.com/' : on === 'group' ? p.url : on === 'linkedin' ? 'https://www.linkedin.com/company/145562348/admin/page-posts/published/?share=true' + (text ? '&text=' + encodeURIComponent(text) : '')
  : `https://business.facebook.com/latest/${i.type === 'story' ? 'story_composer' : isVid(i) ? 'reels_composer' : 'composer'}/?${FB}`;
const pubCap = (i, on) => caps(i).find(c => c.for.includes(on));
function targets(i) {
  if (i.type === 'article' || ['making', 'idea'].includes(i.stage)) return [];
  const has = k => pubCap(i, k) || outs(i).some(p => p.on === k);
  return [...['instagram', 'facebook', 'linkedin'].filter(has).map(on => ({on, p:outs(i).filter(p => p.on === on).pop()})), ...outs(i).filter(p => p.on === 'group' && p.url && p.status !== 'published').map(p => ({on:'group', p}))];
}
const pubName = x => x.on === 'group' ? x.p.where : acc(x.on);
function pubBox(i) {
  const T = targets(i); if (!T.length) return '';
  return `<h3>${W.pub}</h3>${i.stage === 'approval' ? `<p class="lead">${W.notYet}</p>` : ''}<div class="pub">${T.map((x, n) => { const s = x.p ? pState(x.p, i) : '', done = s === 'published';
    return `<div class="pubrow"><button class="btn${done || s === 'scheduled' || i.stage ? '' : ' main'}" data-pub="${n}">${icon(x.on)}<span dir="auto">${esc(done ? W.pubAgain(pubName(x)) : W.pubOn(pubName(x)))}</span></button>${done ? `<small>${W.did}</small>` : s === 'scheduled' ? `<small>${W.auto2(nice(x.p.at) + W.c + clock(x.p.at))}</small>` : ''}<div class="after" id="after${n}" role="status"></div></div>`; }).join('')}</div>`;
}
async function publish(i, n) {
  const x = targets(i)[n], c = pubCap(i, x.on), full = x.on === 'linkedin' && c, url = place(i, x.on, x.p, c?.text), steps = [], name = pubName(x);
  let shared = false, file = null;
  if (c) { try { await navigator.clipboard.writeText(c.text); } catch { await copy(c.text, W.copied); } steps.push(full ? W.p1full : W.p1); }
  if (i.file) {
    let got; try { got = await media(i.file); } catch { return toast(W.noSave); }
    file = new File([got.blob], i.file.n, {type:i.file.t});
    // on a phone the share sheet carries the file straight into the app
    if (['instagram', 'facebook'].includes(x.on) && matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files:[file]})) { try { await navigator.share({files:[file]}); shared = true; } catch (e) { if (e.name === 'AbortError') shared = true; } }
    if (!shared) { grab(got.url, i.file.n); steps.push(W.p2[isVid(i) ? 'video' : 'image']); }
  }
  steps.push(shared ? W.share(name) : c ? W.p3[x.on] : W.p3bare); if (i.people) steps.push(W.aiLabel);
  if (!shared) window.open(url, '_blank', 'noopener');
  const box = $('#after' + n); if (box) box.innerHTML = `<ol>${steps.map(t => `<li dir="auto">${esc(t)}</li>`).join('')}</ol><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${esc(W.openP(name))}</a> <button class="btn" data-posted="${n}">${W.posted}</button>`;
}
const here = i => location.origin + location.pathname + '#/post/' + encodeURIComponent(i.id);
function results() {
  const ev = events().filter(e => e.p.stats), n = v => v == null ? '–' : Number(v).toLocaleString('en');
  const table = (on, main, cols) => { const L = ev.filter(e => e.p.on === on).sort((a, b) => b.p.stats[main] - a.p.stats[main]), max = Math.max(1, ...L.map(e => e.p.stats[main]));
    return `<section class="res"><h2>${acc(on)}</h2><p class="lead">${W.sum(n(L.reduce((t, e) => t + (e.p.stats[main] || 0), 0)), W.m[main], L.length)}</p><div class="tablewrap"><table><thead><tr><th scope="col">${W.post}</th><th scope="col">${W.date}</th>${[main, ...cols].map(c => `<th scope="col">${W.m[c]}</th>`).join('')}</tr></thead><tbody>${L.map(e => `<tr><td><a href="${to(e.i)}" dir="auto">${esc(tx(e.i, 'title'))}</a></td><td>${fmt(e.p.at, {day:'numeric', month:'short'})}</td><td><span class="bar" style="width:${Math.round(e.p.stats[main] / max * 90)}px"></span>${n(e.p.stats[main])}</td>${cols.map(c => `<td>${n(e.p.stats[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`; };
  return `<h1>${W.results}</h1><p class="lead">${W.resLead(fmt(D.statsAt || D.updated, {day:'numeric', month:'long'}))}</p>${table('facebook', 'views', ['viewers', 'likes', 'comments', 'shares'])}${table('linkedin', 'impressions', ['clicks', 'likes', 'comments'])}`;
}
function post(id) {
  sheet.dataset.id = id;
  const i = byId(id), L = trail.includes(id) ? trail : D.items.map(i => i.id), at = L.indexOf(id);
  const go = (k, t, d) => `<button class="step" data-go="${esc(L[k] || '')}" aria-label="${t}" title="${t}"${L[k] ? '' : ' disabled'}><svg class="ic arrow" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`;
  const bar = `<div class="bar2">${i ? go(at - 1, W.prev, 'M12 4l-6 6 6 6') + `<span>${W.of(at + 1, L.length)}</span>` + go(at + 1, W.next, 'M8 4l6 6-6 6') : ''}<button class="x" data-close aria-label="${W.close}">×</button></div>`;
  if (!i) { sheet.innerHTML = bar + `<div class="info"><h2 id="sheet-title">${W.gone}</h2></div>`; return; }
  const s = iState(i), kind = isVid(i) ? 'video' : 'image', script = caps(i).some(c => c.for.includes('script'));
  const stat = x => Object.keys(W.m).filter(k => x[k] != null).map(k => `${W.m[k]} ${x[k].toLocaleString('en')}`).join(W.c) + (x.watch ? W.c + W.watched(x.watch) : '');
  sheet.innerHTML = `${bar}<div class="post${i.file ? '' : ' plain'}">${i.file ? `<div class="media"><p class="wait">${W.loading[kind]}</p></div>` : ''}
  <div class="info">${st(s)}<h2 id="sheet-title" dir="auto">${esc(tx(i, 'title'))}</h2>
  ${i.needs ? `<p class="need s-${s}">${W.needs}${esc(tx(i, 'needs'))}</p>` : ''}
  ${s === 'approval' ? `<div class="btns"><button class="btn main" data-ok>${W.approve}</button><button class="btn" data-change>${W.change}</button></div>` : ''}
  <div class="btns">${i.file ? `<button class="btn" data-save="${esc(i.id)}">${dl(i)}</button>` : ''}<button class="btn" data-link>${W.link}</button></div>
  ${i.note ? `<p class="lead" dir="auto">${esc(tx(i, 'note'))}</p>` : ''}
  ${pubBox(i)}
  ${caps(i).length ? `<h3>${W.capHead[script ? 'script' : i.type] || W.capHead.other}</h3>` : ''}${caps(i).map((c, k) => `<div class="capbox"><div><span>${c.for.map(f => W.cap[f] || f).join(W.and)}</span><button class="btn" data-copy="${esc(i.id)}" data-n="${k}">${W.copy}</button></div><pre dir="auto">${esc(c.text)}</pre></div>`).join('')}
  <h3>${W.where}</h3>${outs(i).map(p => `<div class="pl"><span class="where">${icon(p.on)}<span dir="auto">${esc(p.where || acc(p.on))}</span></span><span>${p.at ? nice(p.at) + (p.on === 'group' ? '' : W.c + clock(p.at)) : W.whenever}</span>${p.url ? `<a class="go" href="${esc(p.url)}" target="_blank" rel="noopener">${p.on === 'group' ? W.group : W.live}</a>` : ''}${st(pState(p, i))}${p.status !== 'published' ? (p.at ? `<p>${p.by === 'hand' ? W.byHand : W.bySelf}</p>` : '') : p.stats ? `<p>${stat(p.stats)}</p>` : ''}</div>`).join('') || `<p class="lead">${i.when ? W.best(esc(tx(i, 'when'))) : ''}${W.noDateYet}</p>`}
  </div></div>`;
  if (i.file) media(i.file).then(async x => {
    const v = isVid(i), poster = v ? (await media(i.thumb)).url : '', box = $('.media', sheet); if (!box || sheet.dataset.id !== id) return;
    const el = document.createElement(v ? 'video' : 'img');
    if (v) Object.assign(el, {controls:true, playsInline:true, preload:'metadata', poster}); else el.alt = tx(i, 'title');
    el.src = x.url; box.replaceChildren(el);
  }).catch(() => { const w = $('.wait', sheet); if (w && sheet.dataset.id === id) w.textContent = W.noFile; });
}
let back = '#/';
function render() {
  if (!D) return;
  const [, page = '', arg] = location.hash.split('/');
  if (page === 'post') {
    if (!app.dataset.page) draw('today');
    if (!sheet.open) trail = [...new Set([...app.querySelectorAll('a[href^="#/post/"]')].map(a => decodeURIComponent(a.hash.slice(7))))];
    post(decodeURIComponent(arg || '')); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; return;
  }
  if (sheet.open) { sheet.close(); if (app.dataset.page && (location.hash || '#/') === back) return; }   // back to the same place in the list
  back = location.hash || '#/';
  if (page === 'all') filter.status = ORDER.includes(arg) ? arg : '';
  draw({calendar:'calendar', all:'all', ideas:'ideas', results:'results'}[page] || 'today');
}
function draw(p) {
  const same = app.dataset.page === p; app.dataset.page = p;
  app.innerHTML = {today, calendar, all, ideas, results}[p](); if (p === 'ideas') askShow();
  hydrate(app);
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!same) scrollTo(0, 0);
  // on a phone the calendar is a long list, so start it at today
  const t = $('#nowday'); if (p === 'calendar' && !same && t?.offsetParent) scrollTo(0, t.getBoundingClientRect().top + scrollY - $('.top').offsetHeight - 12);
}
const toast = t => { const e = $('#toast'); (sheet.open ? sheet : document.body).append(e); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1900); };
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch { const a = document.createElement('textarea'); a.value = t; (sheet.open ? sheet : document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? msg : W.noCopy); }
}
const step = id => id && location.replace('#/post/' + encodeURIComponent(id));
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (e.target === sheet || b?.hasAttribute('data-close')) return void (location.hash = back);
  if (e.target.closest('#find')) { e.preventDefault(); if (app.dataset.page !== 'all') { back = '#/all'; history.pushState(null, '', '#/all'); filter.status = ''; draw('all'); } scrollTo(0, 0); return $('#q')?.focus(); }
  if (!b) return;
  if (b.id === 'lock') gate();
  else if (b.id === 'lang') speak(lang === 'ar' ? 'en' : 'ar');
  else if (b.dataset.go) step(b.dataset.go);
  else if (b.dataset.ask) { const f = b.dataset.ask, v = b.dataset.v; ask[f] = Array.isArray(ask[f]) ? (ask[f].includes(v) ? ask[f].filter(x => x !== v) : [...ask[f], v]) : v; askShow(); if (f === 'when' && v === 'date') $('[data-f=date]').focus(); }
  else if (b.dataset.start) { const T = $('#asktext'), all = Object.values(WORDS).flatMap(w => w.starts.map(x => x[1])), old = all.find(x => ask.text.startsWith(x)) || ''; ask.text = W.starts[b.dataset.start][1] + ask.text.slice(old.length); T.value = ask.text; T.focus(); T.setSelectionRange(T.value.length, T.value.length); askShow(); }
  else if (b.hasAttribute('data-sendask')) sendAsk();
  else if (b.hasAttribute('data-nophoto')) { photo = null; $('#photo').value = ''; askShow(); }
  else if (b.dataset.pub) { b.disabled = true; publish(byId(sheet.dataset.id), +b.dataset.pub).finally(() => b.disabled = false); }
  else if (b.dataset.posted) { const i = byId(sheet.dataset.id); wa(W.msgPosted(tx(i, 'title'), pubName(targets(i)[+b.dataset.posted])) + '\n' + here(i)); }
  else if (b.hasAttribute('data-ok')) { const i = byId(sheet.dataset.id); wa(W.msgOk(tx(i, 'title')) + '\n' + here(i)); }
  else if (b.hasAttribute('data-change')) { const i = byId(sheet.dataset.id); wa(W.msgChange(tx(i, 'title')) + '\n' + here(i) + '\n\n' + W.msgWhat); }
  else if (b.dataset.save) { b.disabled = true; save(byId(b.dataset.save)).finally(() => b.disabled = false); }
  else if (b.dataset.copy) copy(byId(b.dataset.copy).captions[+b.dataset.n].text, W.copied);
  else if (b.hasAttribute('data-link')) copy(location.href, W.linkDone);
  else if (b.dataset.month) { const n = +b.dataset.month; month = n ? (n > 0 ? addDays(month + '-28', 5) : addDays(month + '-01', -1)).slice(0, 7) : now().slice(0, 7); draw('calendar'); }
  else if (b.dataset.kind !== undefined) { filter.kind = b.dataset.kind; refill(); }
  else if (b.hasAttribute('data-clear')) { filter = {status:'', on:'', kind:'', q:''}; back = '#/all'; history.replaceState(null, '', back); draw('all'); }
});
document.addEventListener('keydown', e => {
  if (!sheet.open || !['ArrowLeft', 'ArrowRight'].includes(e.key) || /VIDEO|INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const b = sheet.querySelectorAll('[data-go]')[(e.key === 'ArrowRight') === (lang === 'en') ? 1 : 0]; if (b) step(b.dataset.go);
});
document.addEventListener('input', e => {
  const k = e.target.id;
  if (k === 'show') $('#pw').type = e.target.checked ? 'text' : 'password';
  if (e.target.dataset.f) { ask[e.target.dataset.f] = e.target.value; if (e.target.dataset.f === 'text') $('#askerr').textContent = ''; askShow(); }
  if (k === 'photo') { photo = e.target.files[0] || null; askShow(); }
  if (['q', 'on', 'status'].includes(k)) { filter[k] = e.target.value; if (k === 'status') { back = '#/all' + (filter.status ? '/' + filter.status : ''); history.replaceState(null, '', back); } refill(); }
});
// swipe sideways between posts on a phone or tablet
let from = null;
sheet.addEventListener('touchstart', e => { from = e.touches.length === 1 && !e.target.closest('video,pre,input') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, {passive:true});
sheet.addEventListener('touchend', e => { if (!from) return; const x = e.changedTouches[0].clientX - from[0], y = e.changedTouches[0].clientY - from[1]; from = null; if (Math.abs(x) < 70 || Math.abs(y) > 50) return; const b = sheet.querySelectorAll('[data-go]')[(x < 0) === (lang === 'en') ? 1 : 0]; if (b) step(b.dataset.go); }, {passive:true});
sheet.addEventListener('cancel', e => { e.preventDefault(); location.hash = back; });
sheet.addEventListener('close', () => { document.body.append($('#toast')); sheet.innerHTML = ''; });
addEventListener('hashchange', render);
async function load(first) {
  if (!key) return;
  try {
    const d = JSON.parse(new TextDecoder().decode(await fetchOpen('data.bin?t=' + Date.now(), {cache:'no-store'})));
    const changed = !D || d.updated !== D.updated; D = d; lastGood = Date.now();
    document.body.classList.remove('locked'); fresh();
    if (changed && !(sheet.open && app.dataset.page) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) render();
  } catch (e) {
    if (first) throw e;
    if (e.message === 'key') gate(W.changed);
    else if (!D) app.innerHTML = `<p class="empty">${W.noList}</p>`;
  }
}
chrome();
(async () => {
  const s = store.get(); if (!s || !globalThis.crypto?.subtle) return gate();
  try { key = await aes(un64(s)); } catch { return gate(); }
  load();
})();
setInterval(load, 3e5, false);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastGood > 6e4) load(); });
