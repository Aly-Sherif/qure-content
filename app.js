'use strict';
const $ = (s, r = document) => r.querySelector(s), app = $('#app'), sheet = $('#sheet'), TOAST = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ORDER = ['approval', 'ready', 'scheduled', 'making', 'idea', 'published'];
const ICON = {
  instagram:'<rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.7"/><circle cx="14.6" cy="5.4" r=".6"/>',
  facebook:'<path d="M12 18v-7h2.6l.4-3h-3V6.4c0-.9.3-1.6 1.6-1.6H15V2.2C14.600 2.100 13.800 2 13 2c-2.400 0-4 1.400-4 4v2H6.500v3H9v7"/>',
  group:'<circle cx="7" cy="7" r="3"/><path d="M1.500 17c0-3 2.400-5 5.500-5s5.500 2 5.500 5M13 4.300a3 3 0 0 1 0 5.400M15 12.500c2 .6 3.500 2.300 3.500 4.500"/>',
  linkedin:'<rect x="2" y="2" width="16" height="16" rx="3"/><path d="M6 9v5M6 6v.1M9.500 14V9M9.500 11.200c0-1.300.9-2.200 2.200-2.200S14 9.800 14 11.200V14"/>',
  blog:'<path d="M4 2h9l3 3v13H4zM7 8h6M7 11h6M7 14h4"/>'};
const icon = k => `<svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.blog}</svg>`;
let D, raw, key, month, lastGood = 0, trail = [], filter = {status:'', on:'', kind:'', q:''};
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
  hush(); lang = l; W = WORDS[l]; try { localStorage.setItem('qure-lang', l); } catch {}
  chrome(); if (D) { overlay(); draw(app.dataset.page || 'today'); if (sheet.open) post(sheet.dataset.id); } else if ($('#gate')) gate();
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
const seen = new IntersectionObserver(L => L.forEach(({isIntersecting, target:el}) => { if (!isIntersecting) return; seen.unobserve(el); const k = el.dataset.m, m = k === '@me' ? D.profile?.file : k[0] === '@' ? D.ab?.find(x => x.id === k.slice(1, -2))?.[k.slice(-1)] : byId(k)?.thumb; if (m) media(m).then(x => el.src = x.url, () => {}); }), {rootMargin:'500px'});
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
  hush();
  key = D = raw = undefined; inbox.list = []; inbox.key = null; store.clear(); blobs.forEach(p => p.then(x => URL.revokeObjectURL(x.url), () => {})); blobs.clear();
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
// ---- the week in one minute: written from the list itself, read out by the device's own voice
let reading = -1;
const abLeft = () => (D.ab || []).filter(x => !x.v), shotsLeft = () => (D.shots || []).filter(x => !clips(x.id).length);
function weekLines() {
  const n = now(), ev = merged(), w = W.wk, out = ev.filter(e => e.s === 'published' && day(e.p.at) > addDays(n, -7)), best = out.flatMap(e => outs(e.i).filter(p => p.stats?.views && day(p.at) > addDays(n, -7)).map(p => [e.i, p.stats.views])).sort((a, b) => b[1] - a[1])[0];
  const wait = waiting(), up = igUp().filter(i => i.type !== 'story').length;
  return [w.out(new Set(out.map(e => e.i.id)).size), best && w.best(tx(best[0], 'title'), best[1].toLocaleString('en')), w.next(ev.filter(e => (e.s === 'ready' || e.s === 'scheduled') && day(e.p.at) >= day(n) && day(e.p.at) <= addDays(n, 7)).length), w.ok(wait.length, wait[0] && tx(wait[0], 'title')), w.ig(up), w.ab(abLeft().length), w.film(shotsLeft().length)].filter(Boolean);
}
const waiting = () => D.items.filter(i => i.stage === 'approval').sort((a, b) => (a.type === 'article') - (b.type === 'article') || (b.film || 0) - (a.film || 0));
const igUp = () => D.items.filter(i => i.file && outs(i).some(p => p.on === 'instagram' && pState(p, i) === 'ready')).sort((a, b) => (a.type === 'story') - (b.type === 'story') || (a.order || 99) - (b.order || 99));
const weekBox = () => `<section class="panel week" id="week"><div class="head"><h2>${W.wkHead}</h2>${globalThis.speechSynthesis ? `<button class="btn" data-week>${reading < 0 ? '▶ ' + W.wkPlay : '■ ' + W.wkStop}</button>` : ''}</div><p>${weekLines().map((t, k) => `<span class="${k === reading ? 'on' : ''}" dir="auto">${esc(t)}</span>`).join(' ')}</p></section>`;
function hush() { reading = -1; globalThis.speechSynthesis?.cancel(); }
function mark() { const b = $('[data-week]'); if (b) b.textContent = reading < 0 ? '▶ ' + W.wkPlay : '■ ' + W.wkStop; document.querySelectorAll('#week p span').forEach((e, k) => e.classList.toggle('on', k === reading)); }
function readWeek() {
  if (reading >= 0) { hush(); return mark(); }
  const V = speechSynthesis.getVoices(), like = l => V.find(v => v.lang.replace('_', '-').toLowerCase().startsWith(l)), v = lang === 'ar' ? like('ar-eg') || like('ar') : like('en-us') || like('en');
  if (!v && V.length) return toast(W.wkNoVoice);
  const L = weekLines(); reading = 0;       // one sentence at a time, so long texts do not get cut off
  const next = k => { if (reading < 0) return; if (k >= L.length) { reading = -1; return mark(); } reading = k; mark(); const u = new SpeechSynthesisUtterance(L[k].replace(/[«»“”]/g, '')); u.lang = v?.lang || (lang === 'ar' ? 'ar-EG' : 'en-US'); if (v) u.voice = v; u.rate = .95; u.onend = () => next(k + 1); u.onerror = () => { reading = -1; mark(); }; speechSynthesis.speak(u); };
  speechSynthesis.cancel(); next(0);
}
// ---- where each film with people stands
const track = (S, n) => `<ol class="track" style="--n:${S.length}" aria-label="${S[Math.min(n, S.length - 1)]}">${S.map((t, x) => `<li class="${x <= n ? 'on' : ''}"${x === n ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`;
function films() {
  const L = D.items.filter(i => i.film != null).sort((a, b) => b.film - a.film); if (!L.length) return '';
  const n = i => i.changed ? 2 : i.film < 3 || i.stage ? i.film : iState(i) === 'published' ? 5 : 4;
  return `<section class="shelfbox"><div class="head"><h2>${W.filmsHead}</h2></div><p class="lead">${W.filmsLead}</p><div class="films">${L.map(i => `<a class="film" href="${to(i)}">${thumb(i)}<span class="mid"><b dir="auto">${esc(tx(i, 'title'))}</b>${track(W.filmSteps, n(i))}</span></a>`).join('')}</div></section>`;
}
// ---- the Instagram page before it is posted
let pvAll = true;
function preview() {
  const P = D.profile, wait = i => i.stage === 'approval', ig = i => outs(i).filter(p => p.on === 'instagram').pop(), L = D.items.map((i, n) => ({i, n, p:ig(i)})).filter(x => x.p && x.i.file && x.i.type !== 'story' && (x.p.status === 'published' || !x.i.stage || (pvAll && wait(x.i))));
  const when = x => x.p.status === 'published' ? '0' + x.p.at : wait(x.i) ? '2' + String(x.i.order || 500 + x.n).padStart(4, '0') : '1' + String(x.i.order || 500 + x.n).padStart(4, '0');
  L.sort((a, b) => when(a) < when(b) ? 1 : -1);
  return `<h1>${W.pvHead}</h1><p class="lead">${W.pvLead}</p><div class="seg" role="group">${[[true, W.pvAll], [false, W.pvOk]].map(([v, t]) => `<button data-pv="${v ? 1 : ''}" aria-pressed="${pvAll === v}">${t}</button>`).join('')}</div>${pvAll ? `<p class="key1"><span class="st s-approval"><span class="band"></span>${W.s.approval}</span></p>` : ''}
  <div class="phone" dir="ltr"><p class="ph1">${esc(P.handle)}</p><div class="ph2"><img class="me" data-m="@me" alt=""><p><b>${esc(P.name)}</b><br><span dir="auto">${W.pvPosts(L.length)}</span></p></div><p class="bio" dir="auto">${esc(P.bio)}<br><b>${esc(P.link)}</b></p>
  <div class="tiles">${L.map(x => `<a href="${to(x.i)}" class="${wait(x.i) ? 'wait1' : ''}" aria-label="${esc(tx(x.i, 'title') + (wait(x.i) ? W.c + W.pvWait : ''))}"><img data-m="${esc(x.i.id)}" alt="">${isVid(x.i) ? '<span class="pl1">▶</span>' : ''}</a>`).join('')}</div>${L.length ? '' : `<p class="empty">${W.pvNone}</p>`}</div>`;
}
// ---- A or B, and the videos only the owner can film
const clips = id => entries().filter(e => e.t === 'clip' && e.item === id);
const abPage = () => `<p class="lead">${W.abLead}</p>${(D.ab || []).map(x => `<section class="ab"><h2 dir="auto">${esc(tx(x, 'q'))}</h2><div class="two2" dir="ltr">${['a', 'b'].map(k => `<button data-ab="${esc(x.id)}" data-v="${k}" aria-pressed="${x.v === k}" aria-label="${k.toUpperCase()}"><img data-m="@${esc(x.id)}.${k}" alt=""><span>${k.toUpperCase()}${x.v === k ? ' ✓' : ''}</span></button>`).join('')}</div>${x.v ? `<p class="mini1b">${W.abDone}: ${x.v.toUpperCase()}</p>` : ''}</section>`).join('')}`;
let going = null;
const shotPage = () => `<p class="lead">${W.filmLead}</p>${D.api ? '' : `<p class="lead"><b>${W.upOff}</b></p>`}<ul class="shots">${(D.shots || []).map((x, n) => { const c = clips(x.id).length, me = going?.id === x.id; return `<li class="panel"><span class="num" aria-hidden="true">${c ? '✓' : n + 1}</span><div><h2 dir="auto">${esc(tx(x, 'title'))}</h2><p dir="auto">${esc(tx(x, 'how'))}</p><p class="lead"><bdi>${W.forUse}${esc(tx(x, 'use'))}</bdi></p>${c ? `<p class="got">${W.upGot(c)}</p>` : ''}${me ? `<p role="status" id="going">${W.upGoing(going.pct)}</p><progress max="100" value="${going.pct}"></progress>` : D.api ? `<label class="btn file${c ? '' : ' main'}"${going ? ' aria-disabled="true"' : ''}>${c ? W.upMore : W.upClip}<input type="file" accept="video/*" data-clip="${esc(x.id)}"${going ? ' disabled' : ''}></label>` : ''}</div></li>`; }).join('')}</ul>`;
const showGoing = () => { if (app.dataset.page !== 'ideas') return; const g = $('#going'), p = $('progress'); if (g && going && p) { g.textContent = W.upGoing(going.pct); p.value = going.pct; } else if ($('.shots')) { const y = scrollY; draw('ideas'); scrollTo(0, y); } };
async function putClip(id, f) {      // locked on this device, then sent in pieces; the list only learns about it once every piece has arrived
  if (!f || going || !D.api) return; if (f.size > 9e7) return toast(W.upBig);
  going = {id, pct:0}; showGoing(); const api = D.api, name = Math.random().toString(36).slice(2, 12);
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, await boxKey(), await f.arrayBuffer())), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12);
    const size = 4e6, N = Math.ceil(all.length / size), files = [];
    for (let k = 0; k < N; k++) {
      const path = `clips/${name}-${k}.bin`, body = JSON.stringify({message:'clip', content:big64(all.subarray(k * size, (k + 1) * size))});
      for (let t = 0; ; t++) { let r = null; try { r = await fetch((api.base || 'https://api.github.com') + `/repos/${api.repo}/contents/${path}`, {method:'PUT', headers:{Authorization:'Bearer ' + api.key, Accept:'application/vnd.github+json', 'Content-Type':'application/json'}, body}); } catch {} if (r?.ok || (r?.status === 422 && t)) break; if (t > 2 || r?.status === 401 || r?.status === 403 || r?.status === 404) throw new Error('up'); await new Promise(z => setTimeout(z, 1500 * (t + 1))); }
      files.push(path); going.pct = Math.round((k + 1) / N * 100); showGoing();
    }
    going = null; send({t:'clip', item:id, files, mime:f.type || 'video/mp4', size:f.size}); toast(W.sentOk);
  } catch { going = null; toast(W.upFail); }
  if ($('.shots')) { const y = scrollY; draw('ideas'); scrollTo(0, y); }
}
addEventListener('beforeunload', e => { if (going) e.preventDefault(); });
function today() {
  const n = now(), ev = merged(), soon = ev.filter(e => e.s !== 'published' && day(e.p.at) >= day(n) && day(e.p.at) <= addDays(n, 7) && e.s !== 'check');
  const c = Object.fromEntries(ORDER.map(s => [s, D.items.filter(i => iState(i) === s).length]));
  const up = igUp(), wait = waiting();
  const late = ev.filter(e => e.s === 'late' || e.s === 'check');
  const set = soon.filter(e => e.s === 'ready' || e.s === 'scheduled').length, days = [...new Set(soon.map(e => day(e.p.at)))];
  const li = l => `<li><time>${nice(l.at)}${W.c}${clock(l.at)}</time>${l.item && byId(l.item) ? `<a href="#/post/${esc(l.item)}" dir="auto">${esc(tx(l, 'text'))}</a>` : `<span dir="auto">${esc(tx(l, 'text'))}</span>`}</li>`;
  return `<h1>${fmt(n, {weekday:'long', day:'numeric', month:'long'})}</h1><p class="lead">${W.set(set)} ${soon.length > set ? W.more(soon.length - set) : ''}</p>${weekBox()}<div class="btns quick"><a class="btn main" href="#/ideas/ask">${W.askCta}</a>${abLeft().length ? `<a class="btn" href="#/ideas/ab">${W.tabAb}: ${W.abLeft(abLeft().length)}</a>` : ""}${shotsLeft().length ? `<a class="btn" href="#/ideas/film">${W.shotsLeft(shotsLeft().length)}</a>` : ""}<a class="btn" href="#/preview">${W.pvHead}</a></div>
  <div class="strip">${ORDER.map(s => `<a class="s-${s}" href="#/all/${s}"><strong>${c[s]}</strong><span><span class="band"></span>${W.s[s]}</span></a>`).join('')}</div>
  ${browse()}${wait.length ? `<section class="shelfbox"><div class="head"><h2>${W.okHead}</h2><a href="#/all/approval">${W.seeAll(wait.length)}</a></div><div class="shelf">${wait.map(i => card(i)).join('')}</div></section>` : ''}
  ${films()}<section class="shelfbox"><div class="head"><h2>${W.upHead}</h2><a href="#/preview">${W.pvLink}</a></div><p class="lead">${up.length ? W.upLead : W.upNone}</p>${up.length ? `<div class="shelf">${up.map(i => card(i, true)).join('')}</div>` : ''}</section>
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
const KIC = {'':'<rect x="3" y="3" width="6" height="6" rx="1.500"/><rect x="11" y="3" width="6" height="6" rx="1.500"/><rect x="3" y="11" width="6" height="6" rx="1.500"/><rect x="11" y="11" width="6" height="6" rx="1.500"/>',
  image:'<rect x="2.500" y="3.500" width="15" height="13" rx="2.500"/><circle cx="7" cy="8" r="1.400"/><path d="M3 14.500l4.200-3.700 3 2.600 3.300-3.400 4 4"/>', video:'<rect x="2.500" y="4" width="15" height="12" rx="2.500"/><path d="M8.500 7.500v5l4-2.500z"/>',
  story:'<rect x="5.500" y="2" width="9" height="16" rx="2.500"/><path d="M8.500 15.300h3"/>', article:'<path d="M4 2.500h8.500L16 6v11.500H4zM7 8h6M7 11h6M7 14h4"/>', text:'<path d="M3 5h14M3 9h14M3 13h9"/>', people:'<circle cx="10" cy="6.500" r="3.200"/><path d="M3.800 17c.4-3.300 3-5 6.200-5s5.800 1.700 6.200 5"/>'};
const kicon = k => `<svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIC[k]}</svg>`;
const tabs = () => Object.entries(W.g).map(([k, t]) => `<button data-kind="${k}" aria-pressed="${filter.kind === k}">${kicon(k)}<span>${t}</span><i>${D.items.filter(i => match(i, k)).length}</i></button>`).join('');
const browse = () => `<section class="shelfbox"><div class="head"><h2>${W.browse}</h2></div><div class="tabs">${Object.entries(W.g).filter(([k]) => k).map(([k, t]) => `<a href="#/all/${k}">${kicon(k)}<span>${t}</span><i>${D.items.filter(i => isKind(i, k)).length}</i></a>`).join('')}</div></section>`;
const allHash = () => '#/all' + (filter.status ? '/' + filter.status : '') + (filter.kind ? '/' + filter.kind : '');
function all() {
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  return `<h1>${W.all}</h1><div class="tabs" id="kinds" role="group" aria-label="${W.type}">${tabs()}</div><div class="filters"><input type="search" id="q" placeholder="${W.find}" aria-label="${W.find}" value="${esc(filter.q)}">
  <select id="status" aria-label="${W.status}">${opt('', W.anyStatus, filter.status)}${ORDER.map(s => opt(s, W.s[s], filter.status)).join('')}</select>
  <select id="on" aria-label="${W.platform}">${opt('', W.allPlatforms, filter.on)}${Object.keys(D.accounts).map(k => opt(k, acc(k), filter.on)).join('')}</select></div>
  <div id="list">${cards()}</div>`;
}
const refill = () => { $('#list').innerHTML = cards(); $('#kinds').innerHTML = tabs(); hydrate(app); };
// ---- the inbox: everything written on this page is encrypted here and kept in one private box, then read back by both sides
const local = {get(k, d){ try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }};
const inbox = {list:[], queue:local.get('qure-queue', []), key:null, busy:false};
const boxUrl = p => (D.api.base || 'https://api.github.com') + `/repos/${D.api.repo}/issues/${p}`;
const big64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const boxKey = async () => inbox.key ??= await crypto.subtle.importKey('raw', un64(D.api.ek), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function shut(o) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, await boxKey(), new TextEncoder().encode(JSON.stringify(o)))), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return big64(out); }
async function unshut(t) { const b = un64(t); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:b.subarray(0, 12)}, await boxKey(), b.subarray(12)))); }
async function box(path, body) {
  const x = await fetch(boxUrl(path), {method:body ? 'POST' : 'GET', cache:'no-store', headers:{Authorization:'Bearer ' + D.api.key, Accept:'application/vnd.github+json', ...(body ? {'Content-Type':'application/json'} : {})}, body:body && JSON.stringify({body})});
  if (!x.ok) throw new Error('box ' + x.status); return x.json();
}
async function sync() {
  if (!D?.api) return; const L = [];
  try { for (let p = 1; p < 30; p++) { const c = await box(`1/comments?per_page=100&page=${p}`); for (const m of c) if (m.body?.startsWith('e1:')) try { L.push({...await unshut(m.body.slice(3).trim()), n:m.id}); } catch {} if (c.length < 100) break; } } catch { return; }
  if (JSON.stringify(L.map(e => e.id)) !== JSON.stringify(inbox.list.map(e => e.id))) { inbox.list = L; overlay(); refresh(); }
  flush();
}
async function flush() {
  if (!D?.api || inbox.busy) return; inbox.busy = true;
  try {
    while (inbox.queue.length) {
      const e = inbox.queue[0], {att, ...x} = e;
      if (att) { const t = await shut(att); x.files = []; for (let i = 0; i < t.length; i += 60000) x.files.push((await box('2/comments', 'f1:' + t.slice(i, i + 60000))).id); }
      const m = await box('1/comments', 'e1:' + await shut(x));
      inbox.queue.shift(); inbox.list.push({...x, n:m.id}); local.set('qure-queue', inbox.queue); overlay(); refresh();
    }
  } catch { refresh(); } finally { inbox.busy = false; }
}
function send(e) {
  e = {id:Math.random().toString(36).slice(2, 10), at:now(), name:local.get('qure-name', '').trim(), ...e}; inbox.queue.push(e);
  if (!local.set('qure-queue', inbox.queue)) toast(W.noRoom);
  overlay(); refresh(); flush(); return e;
}
const entries = () => { const L = [...inbox.list, ...inbox.queue.filter(q => !inbox.list.some(x => x.id === q.id)).map(q => ({...q, wait:true}))], gone = new Set(L.filter(e => e.t === 'undo').map(e => e.to)); return L.filter(e => e.t !== 'undo' && !gone.has(e.id)); };
// what people decided shows at once, before the list itself is updated
function overlay() {
  D = structuredClone(raw);
  for (const e of entries()) {
    if (e.t === 'ab') { const x = D.ab?.find(x => x.id === e.item); if (x) x.v = e.v; continue; }
    const i = byId(e.item); if (!i || (i.askedAt && e.at < i.askedAt)) continue;
    if (e.t === 'ok' && (i.stage === 'approval' || i.changed)) { delete i.stage; delete i.needs; delete i.changed; outs(i).forEach(p => { if (p.status === 'planned') p.status = 'ready'; }); if (!outs(i).length) i.placements = [{on:'instagram', status:'ready', by:'hand'}]; }
    else if (e.t === 'change' && (i.stage === 'approval' || !i.stage)) { i.stage = 'making'; i.changed = true; i.needs = W.changeAsked + e.text; i.ar = {...i.ar, needs:W.changeAsked + e.text}; }
    else if (e.t === 'posted') { const p = outs(i).find(p => p.on === e.on && p.status !== 'published' && (!e.where || p.where === e.where)); if (p) Object.assign(p, {status:'published', at:e.at}); }
    else if (e.t === 'vote') i.vote = e.v;
  }
}
function refresh() {
  badge();
  if (sheet.open) { const i = byId(sheet.dataset.id), T = $('#thread'); if (i && T) T.innerHTML = thread(i); return; }
  if (app.dataset.page === 'ideas') { const Q = $('.reqs'), S = $('#swipe'); if (Q) Q.innerHTML = reqs(); else if (!$('#ask') && !going && !S?.style.transform) { const y = scrollY; draw('ideas'); scrollTo(0, y); } return; }
  if (app.dataset.page && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { const y = scrollY; draw(app.dataset.page); scrollTo(0, y); }
}
const fromTeam = () => inbox.list.filter(e => e.team);
function badge() { const n = fromTeam().filter(e => e.n > local.get('qure-seen', 0)).length, a = $('[data-nav=ideas]'); a.classList.toggle('new', n > 0); a.dataset.n = n || ''; }

// ---- ideas: pick from ours, or ask for your own
const DRAFT = 'qure-draft';
const blank = () => ({kind:'', topic:[], on:[], when:'any', date:'', text:'', link:'', name:local.get('qure-name', '')});
let ask = {...blank(), ...local.get(DRAFT, {})}, photo = null, voice = null, rec = null, tab = '', at = 0;
const KINDS = ['video', 'image', 'story', 'text', 'article'], SPOTS = ['instagram', 'facebook', 'linkedin', 'group', 'blog'], STEPS = ['sent', 'planned', 'making', 'done'];
const topicName = k => k === 'x' ? W.other2 : W.topics[k];
const askWhen = a => a.when === 'date' && a.date ? fmt(a.date, {weekday:'long', day:'numeric', month:'long'}) : W.whens[a.when === 'date' ? 'any' : a.when];
const askLine = a => [a.kind ? W.k[a.kind] : W.notSure, (a.topic || []).map(topicName).join(W.c), (a.on || []).map(acc).join(W.c), askWhen(a)].filter(Boolean).join(' · ');
const chips = (f, L) => `<div class="chips" role="group" aria-label="${W.q[f]}">${L.map(([v, t, ic]) => `<button type="button" data-ask="${f}" data-v="${v}" aria-pressed="${Array.isArray(ask[f]) ? ask[f].includes(String(v)) : ask[f] === v}">${ic ? icon(ic) : ''}${t}</button>`).join('')}</div>`;
const files = e => e.files || e.att ? `<button type="button" class="link" data-files="${esc(e.id)}">${e.has === 'both' ? W.seeBoth : e.has === 'voice' ? W.playVoice : W.seePhoto}</button><span class="filebox" id="f-${esc(e.id)}"></span>` : '';
const line = e => (lang === 'ar' && e.ar) || e.text || '';
const picks = () => D.items.filter(i => i.pick);
function reqs() {
  const E = entries(), L = E.filter(e => e.t === 'idea' || e.t === 'more').reverse();
  return L.map(e => { const R = E.filter(x => x.t === 'reply' && x.to === e.id), last = R.filter(x => x.status).pop(), n = STEPS.indexOf(last?.status || 'sent'), it = R.map(x => byId(x.item)).filter(Boolean).pop();
    const m = e.t === 'more' && byId(e.item); return `<li class="req">${m ? `<p dir="auto"><b>${esc(W.more3Line(tx(m, 'title')))}</b></p>` : e.text ? `<p dir="auto"><b>${esc(e.text)}</b></p>` : ''}<small>${e.t === 'more' ? '' : askLine(e) + '<br>'}${[e.name && esc(e.name), `${nice(e.at)}${W.c}${clock(e.at)}`].filter(Boolean).join(W.c)}${e.wait ? `${W.c}<em>${D.api ? W.sending : W.waiting}</em>` : ''}</small> ${e.link ? `<a class="go" href="${esc(/^https?:\/\//i.test(e.link) ? e.link : 'https://' + e.link)}" target="_blank" rel="noopener noreferrer">${W.openLink}</a>` : ''} ${files(e)}
    ${track(STEPS.map(k => W.steps[k]), n)}${R.filter(x => x.text).map(x => `<p class="lead" dir="auto"><b>${W.team}:</b> ${esc(line(x))}</p>`).join('')}${it ? `<a class="go" href="${to(it)}">${W.seePost}</a>` : ''}${n === 0 ? `<button type="button" class="link" data-undo="${esc(e.id)}">${W.takeBack}</button>` : ''}</li>`; }).join('') || `<li class="empty">${W.noMine}</li>`;
}
function pick() {
  const P = picks(), left = P.filter(i => !i.vote), i = left[at % Math.max(1, left.length)], got = v => P.filter(i => i.vote === v);
  const cover = i => i.thumb ? `<img data-m="${esc(i.id)}" alt="">` : `<span class="hook" dir="auto">${esc(tx(i, 'hook'))}</span>`;
  const small = L => `<div class="picked">${L.map(i => `<div class="mini1 d${i.dir}"><a href="${to(i)}"><b dir="auto">${esc(tx(i, 'title'))}</b></a><button type="button" class="link" data-vote="" data-id="${esc(i.id)}">${W.changeMind}</button></div>`).join('')}</div>`;
  return `<p class="lead">${W.pickLead}</p>${i ? `<div class="deck"><article class="swipe" id="swipe" data-id="${esc(i.id)}"><div class="cover d${i.dir}">${cover(i)}</div>
  <div class="txt"><span class="tagd">${esc(W.dirs[i.dir])}</span><h2 dir="auto">${esc(tx(i, 'title'))}</h2>${i.thumb ? `<p class="hookline" dir="auto">“${esc(tx(i, 'hook'))}”</p>` : ''}<p dir="auto">${esc(tx(i, 'note'))}</p><p class="lead">${W.k[i.type]}${i.size ? W.c + esc(tx(i, 'size')) : ''}<br>${i.needs ? `<b>${W.fromYou}</b> <bdi>${esc(tx(i, 'needs'))}</bdi>` : W.allUs}</p></div></article>
  <div class="votes"><button class="btn no" data-vote="no" data-id="${esc(i.id)}">${W.vote.no}</button><button class="btn" data-vote="maybe" data-id="${esc(i.id)}">${W.vote.maybe}</button><button class="btn main" data-vote="yes" data-id="${esc(i.id)}">${W.vote.yes}</button></div>
  <p class="lead mid2">${W.leftN(left.length)} <button type="button" class="link" data-skip>${W.skip}</button></p></div>` : `<p class="empty">${W.allPicked}</p>`}
  ${['yes', 'maybe', 'no'].filter(v => got(v).length).map(v => `<section class="shelfbox"><div class="head"><h2>${W.voted[v]} <small>${got(v).length}</small></h2></div>${small(got(v))}</section>`).join('')}`;
}
function askForm() {
  const h = (f, x) => `<h2>${W.q[f]}${x ? ` <small>${x}</small>` : ''}</h2>`, need = D.items.filter(i => i.ask);
  return `<div class="cols askcols"><form class="ask" id="ask">
  <section>${h('text')}<p class="mini">${W.startHead}</p><div class="chips starts">${W.starts.map((x, n) => `<button type="button" data-start="${n}">${x[0]}</button>`).join('')}</div><textarea id="asktext" data-f="text" rows="5" dir="auto" maxlength="1500" aria-label="${W.q.text}" placeholder="${W.textHint}">${esc(ask.text)}</textarea>
  <div class="extras"><button type="button" class="btn" data-rec>${W.record}</button><label class="btn file">${W.q.photo}<input type="file" id="photo" accept="image/*"></label></div><div id="extras"></div><p class="err" id="askerr" role="alert"></p></section>
  <section>${h('kind')}${chips('kind', [['', W.notSure], ...KINDS.map(k => [k, W.k[k]])])}</section>
  <section>${h('topic', W.many)}${chips('topic', [...W.topics.map((t, n) => [String(n), t]), ['x', W.other2]])}</section>
  <section>${h('on', W.many)}${chips('on', SPOTS.map(k => [k, acc(k), k]))}</section>
  <section>${h('when')}${chips('when', Object.entries(W.whens))}<input type="date" data-f="date" aria-label="${W.whens.date}" min="${day(now())}" value="${esc(ask.date)}"${ask.when === 'date' ? '' : ' hidden'}></section>
  <section class="two"><label>${h('link', W.opt)}<input type="text" inputmode="url" data-f="link" dir="ltr" placeholder="https://" value="${esc(ask.link)}"></label><label>${h('name', W.opt)}<input type="text" data-f="name" dir="auto" autocomplete="name" value="${esc(ask.name)}"></label></section>
  </form><div class="stack"><section class="panel sendbox"><div class="head"><h2>${W.preview}</h2></div><div class="bubble" id="bubble"></div><button class="btn main wide" data-sendask>${W.send}</button><p class="mini">${W.nightly}</p></section>
  ${need.length ? `<section class="panel"><div class="head"><h2>${W.needYou}</h2></div>${need.map(i => `<a class="row" href="${to(i)}">${thumb(i)}<span class="mid"><b dir="auto">${esc(tx(i, 'needs'))}</b><small><span dir="auto">${esc(tx(i, 'title'))}</span></small></span></a>`).join('')}</section>` : ''}</div></div>`;
}
function ideas() {
  const left = picks().filter(i => !i.vote).length, T = tab || (left ? 'pick' : 'ask'), n = entries().filter(e => e.t === 'idea' || e.t === 'more').length;
  if (T === 'mine') { local.set('qure-seen', Math.max(0, ...fromTeam().map(e => e.n))); }
  return `<h1>${W.ideasHead}</h1><div class="seg" role="group">${[['pick', W.tabPick, left], ['ab', W.tabAb, abLeft().length], ['film', W.tabFilm, shotsLeft().length], ['ask', W.tabAsk, ''], ['mine', W.tabMine, n]].map(([k, t, c]) => `<a href="#/ideas/${k}"${k === T ? ' aria-current="page"' : ''}>${t}${c ? ` <i>${c}</i>` : ''}</a>`).join('')}</div>
  ${T === 'pick' ? pick() : T === 'ab' ? abPage() : T === 'film' ? shotPage() : T === 'ask' ? askForm() : `<section class="panel mineb"><ul class="reqs">${reqs()}</ul></section>`}`;
}
function askShow() {
  badge(); const b = $('#bubble'); if (!b) return;
  b.innerHTML = `<b dir="auto">${esc(ask.text.trim() || (voice ? W.voiceIn : '…'))}</b><small>${esc(askLine(ask))}</small>`; local.set(DRAFT, ask); local.set('qure-name', ask.name);
  document.querySelectorAll('[data-ask]').forEach(e => { const v = ask[e.dataset.ask]; e.setAttribute('aria-pressed', Array.isArray(v) ? v.includes(e.dataset.v) : v === e.dataset.v); });
  const d = $('[data-f=date]'); if (d) d.hidden = ask.when !== 'date';
  const x = $('#extras'); if (x) x.innerHTML = (voice ? `<p class="att"><audio controls src="${voice.url}"></audio><button type="button" class="link" data-drop="voice">${W.remove}</button></p>` : '') + (photo ? `<p class="att"><img src="${photo.url}" alt=""><button type="button" class="link" data-drop="photo">${W.remove}</button></p>` : '');
}
async function takePhoto(f) {       // made small enough to send on a phone line
  if (!f) return; const url = URL.createObjectURL(f), im = new Image(); im.src = url;
  try { await im.decode(); } catch { return toast(W.badPhoto); }
  const k = Math.min(1, 1300 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .74)); photo = {t:'image/jpeg', url:URL.createObjectURL(b), b:big64(new Uint8Array(await b.arrayBuffer()))}; askShow();
}
async function record(btn) {
  if (rec) return rec.stop();
  let s; try { s = await navigator.mediaDevices.getUserMedia({audio:true}); } catch { return toast(W.noMic); }
  const t = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)), parts = [], t0 = Date.now();
  rec = new MediaRecorder(s, {mimeType:t, audioBitsPerSecond:32000}); rec.ondataavailable = e => parts.push(e.data);
  const show = () => { const n = Math.floor((Date.now() - t0) / 1000), B = $('[data-rec]'); if (B) { B.textContent = `${W.stopRec} 0:${String(n).padStart(2, '0')}`; B.classList.add('live'); } if (n >= 59) rec?.stop(); };
  const tick = setInterval(show, 500); show();
  rec.onstop = async () => { clearInterval(tick); s.getTracks().forEach(x => x.stop()); rec = null; const b = new Blob(parts, {type:t.split(';')[0]}); voice = {t:b.type, url:URL.createObjectURL(b), b:big64(new Uint8Array(await b.arrayBuffer()))}; const B = $('[data-rec]'); if (B) { B.textContent = W.record; B.classList.remove('live'); } askShow(); };
  rec.start(1000);
}
function sendAsk() {
  if (rec) return rec.stop();
  if (ask.text.trim().length < 5 && !voice) { $('#askerr').textContent = W.tooShort; return $('#asktext').focus(); }
  const {name, ...x} = ask, att = photo || voice ? {photo:photo && {t:photo.t, b:photo.b}, voice:voice && {t:voice.t, b:voice.b}} : undefined;
  send({t:'idea', ...x, text:x.text.trim(), ...(att ? {att, has:photo && voice ? 'both' : voice ? 'voice' : 'photo'} : {})});
  ask = blank(); photo = voice = null; local.set(DRAFT, ask); location.hash = '#/ideas/mine'; toast(W.sentOk);
}
async function openFiles(id) {
  const e = entries().find(x => x.id === id), el = document.getElementById('f-' + id); if (!e || !el) return; el.textContent = W.opening;
  try {
    let a = e.att; if (!a) { const P = await Promise.all(e.files.map(n => box('comments/' + n))); a = await unshut(P.map(p => p.body.slice(3)).join('')); }
    const u = f => URL.createObjectURL(new Blob([un64(f.b)], {type:f.t}));
    el.innerHTML = (a.voice ? `<audio controls src="${u(a.voice)}"></audio>` : '') + (a.photo ? `<img src="${u(a.photo)}" alt="">` : '');
  } catch { el.textContent = W.noFile; }
}
// ---- the conversation under each post
let mode = 'comment';
function thread(i) {
  return entries().filter(e => e.item === i.id && ['ok', 'change', 'comment', 'posted', 'vote', 'more'].includes(e.t) && e.v !== '').map(e => `<li class="say${e.team ? ' team' : ''}"><small>${esc(e.team ? W.team : e.name || W.someone)}${W.c}${nice(e.at)}${W.c}${clock(e.at)}${e.wait ? `${W.c}<em>${D.api ? W.sending : W.waiting}</em>` : ''}</small><p dir="auto">${e.t === 'ok' ? `<b class="s-ready st">${W.didOk}</b>` : e.t === 'change' ? `<b class="s-approval st">${W.didChange}</b> ` : e.t === 'posted' ? `<b class="st">${W.didPost(esc(e.where || acc(e.on)))}</b>` : e.t === 'more' ? `<b class="st">${W.more3Did}</b>` : e.t === 'vote' ? `<b class="st">${W.vote[e.v]}</b>` : ''}${esc(line(e))}</p>${!e.team && e.t !== 'vote' ? `<button type="button" class="link" data-undo="${esc(e.id)}">${W.undo}</button>` : ''}</li>`).join('') || `<li class="empty">${W.noTalk}</li>`;
}
const talk = i => `<h3 id="talkhead">${W.talk}</h3><ul class="thread" id="thread">${thread(i)}</ul><div class="talkbox"><textarea id="say" rows="2" dir="auto" maxlength="1500" aria-label="${W.talk}" placeholder="${mode === 'change' ? W.msgWhat : W.sayHint}"></textarea><div class="btns"><input type="text" id="sayname" dir="auto" autocomplete="name" placeholder="${W.q.name}" aria-label="${W.q.name}" value="${esc(local.get('qure-name', ''))}"><button class="btn main" data-say>${mode === 'change' ? W.sendChange : W.sendSay}</button></div></div>`;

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
const cropTip = () => matchMedia('(pointer:coarse)').matches ? W.crop : W.cropPc;
const pubName = x => x.on === 'group' ? x.p.where : acc(x.on);
function pubBox(i) {
  const T = targets(i); if (!T.length) return '';
  return `<h3>${W.pub}</h3>${i.stage === 'approval' ? `<p class="lead">${W.notYet}</p>` : ''}<div class="pub">${T.map((x, n) => { const s = x.p ? pState(x.p, i) : '', done = s === 'published';
    return `<div class="pubrow"><button class="btn${done || s === 'scheduled' || i.stage ? '' : ' main'}" data-pub="${n}">${icon(x.on)}<span dir="auto">${esc(done ? W.pubAgain(pubName(x)) : W.pubOn(pubName(x)))}</span></button>${done ? `<small>${W.did}</small>` : s === 'scheduled' ? `<small>${W.auto2(nice(x.p.at) + W.c + clock(x.p.at))}</small>` : ''}${x.on === 'instagram' && i.type === 'image' && i.file ? `<small class="tip">${cropTip()}</small>` : ''}<div class="after" id="after${n}" role="status"></div></div>`; }).join('')}</div>`;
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
const asked = i => entries().some(e => e.t === 'more' && e.item === i.id);
const moreBtn = (i, c) => asked(i) ? `<small class="didmore">✓ ${W.more3Did}</small>` : `<button type="button" class="${c}" data-more="${esc(i.id)}">${W.more3}</button>`;
function results() {
  const ev = events().filter(e => e.p.stats), n = v => v == null ? '–' : Number(v).toLocaleString('en');
  const table = (on, main, cols) => { const L = ev.filter(e => e.p.on === on).sort((a, b) => b.p.stats[main] - a.p.stats[main]), max = Math.max(1, ...L.map(e => e.p.stats[main]));
    return `<section class="res"><h2>${acc(on)}</h2><p class="lead">${W.sum(n(L.reduce((t, e) => t + (e.p.stats[main] || 0), 0)), W.m[main], L.length)}</p><div class="tablewrap"><table><thead><tr><th scope="col">${W.post}</th><th scope="col">${W.date}</th>${[main, ...cols].map(c => `<th scope="col">${W.m[c]}</th>`).join('')}</tr></thead><tbody>${L.map(e => `<tr><td><a href="${to(e.i)}" dir="auto">${esc(tx(e.i, 'title'))}</a>${moreBtn(e.i, 'link')}</td><td>${fmt(e.p.at, {day:'numeric', month:'short'})}</td><td><span class="bar" style="width:${Math.round(e.p.stats[main] / max * 90)}px"></span>${n(e.p.stats[main])}</td>${cols.map(c => `<td>${n(e.p.stats[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`; };
  return `<h1>${W.results}</h1><p class="lead">${W.resLead(fmt(D.statsAt || D.updated, {day:'numeric', month:'long'}))}</p>${table('instagram', 'views', ['viewers', 'likes', 'comments', 'shares', 'saves', 'follows'])}${table('facebook', 'views', ['viewers', 'likes', 'comments', 'shares'])}${table('linkedin', 'impressions', ['clicks', 'likes', 'comments'])}`;
}
function post(id) {
  document.body.append(TOAST);     // it may be sitting in the window that is about to be redrawn
  if (sheet.dataset.id !== id) mode = 'comment'; sheet.dataset.id = id;
  const i = byId(id), L = trail.includes(id) ? trail : D.items.map(i => i.id), at = L.indexOf(id);
  const go = (k, t, d) => `<button class="step" data-go="${esc(L[k] || '')}" aria-label="${t}" title="${t}"${L[k] ? '' : ' disabled'}><svg class="ic arrow" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`;
  const bar = `<div class="bar2">${i ? go(at - 1, W.prev, 'M12 4l-6 6 6 6') + `<span>${W.of(at + 1, L.length)}</span>` + go(at + 1, W.next, 'M8 4l6 6-6 6') : ''}<button class="x" data-close aria-label="${W.close}">×</button></div>`;
  if (!i) { sheet.innerHTML = bar + `<div class="info"><h2 id="sheet-title">${W.gone}</h2></div>`; return; }
  const s = iState(i), kind = isVid(i) ? 'video' : 'image', script = caps(i).some(c => c.for.includes('script'));
  const stat = x => Object.keys(W.m).filter(k => x[k] != null).map(k => `${W.m[k]} ${x[k].toLocaleString('en')}`).join(W.c) + (x.watch ? W.c + W.watched(x.watch) : '');
  sheet.innerHTML = `${bar}<div class="post${i.file ? '' : ' plain'}">${i.file ? `<div class="media"><p class="wait">${W.loading[kind]}</p></div>` : ''}
  <div class="info">${st(s)}<h2 id="sheet-title" dir="auto">${esc(tx(i, 'title'))}</h2>
  ${i.needs ? `<p class="need s-${s}">${W.needs}${esc(tx(i, 'needs'))}</p>` : ''}
  ${!i.stage && outs(i).some(p => p.status === 'published') ? `<div class="btns more3">${moreBtn(i, 'btn main')}${asked(i) ? '' : `<small>${W.more3Hint}</small>`}</div>` : ''}
  ${i.pick ? `<div class="btns">${['yes', 'maybe', 'no'].map(v => `<button class="btn${i.vote === v ? ' main' : ''}" data-vote="${v}" data-id="${esc(i.id)}" aria-pressed="${i.vote === v}">${W.vote[v]}</button>`).join('')}</div>` : ''}
  ${s === 'approval' ? `<div class="btns"><button class="btn main" data-ok>${W.approve}</button><button class="btn" data-change>${W.change}</button></div>` : ''}
  <div class="btns">${i.file ? `<button class="btn" data-save="${esc(i.id)}">${dl(i)}</button>` : ''}<button class="btn" data-link>${W.link}</button>${i.px ? `<small class="px">${W.full(i.px)}</small>` : ''}</div>
  ${i.hook ? `<p class="hookline" dir="auto">“${esc(tx(i, 'hook'))}”</p>` : ''}${i.note ? `<p class="lead" dir="auto">${esc(tx(i, 'note'))}</p>` : ''}
  ${pubBox(i)}
  ${caps(i).length ? `<h3>${W.capHead[script ? 'script' : i.type] || W.capHead.other}</h3>` : ''}${caps(i).map((c, k) => `<div class="capbox"><div><span>${c.for.map(f => W.cap[f] || f).join(W.and)}</span><button class="btn" data-copy="${esc(i.id)}" data-n="${k}">${W.copy}</button></div><pre dir="auto">${esc(c.text)}</pre></div>`).join('')}
  <h3>${W.where}</h3>${outs(i).map(p => `<div class="pl"><span class="where">${icon(p.on)}<span dir="auto">${esc(p.where || acc(p.on))}</span></span><span>${p.at ? nice(p.at) + (p.on === 'group' ? '' : W.c + clock(p.at)) : W.whenever}</span>${p.url ? `<a class="go" href="${esc(p.url)}" target="_blank" rel="noopener">${p.on === 'group' ? W.group : W.live}</a>` : ''}${st(pState(p, i))}${p.status !== 'published' ? (p.at ? `<p>${p.by === 'hand' ? W.byHand : W.bySelf}</p>` : '') : p.stats ? `<p>${stat(p.stats)}</p>` : ''}</div>`).join('') || `<p class="lead">${i.when ? W.best(esc(tx(i, 'when'))) : ''}${W.noDateYet}</p>`}
  ${talk(i)}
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
  if (page === 'ideas') tab = ['pick', 'ab', 'film', 'ask', 'mine'].includes(arg) ? arg : '';
  if (page === 'all') { const A = location.hash.split('/').slice(2); filter.status = A.find(a => ORDER.includes(a)) || ''; filter.kind = A.find(a => a && a in W.g) || ''; }
  draw({calendar:'calendar', all:'all', ideas:'ideas', results:'results', preview:'preview'}[page] || 'today');
}
function draw(p) {
  const same = app.dataset.page === p; app.dataset.page = p; if (p !== 'today') hush();
  app.innerHTML = {today, calendar, all, ideas, results, preview}[p](); if (p === 'ideas') askShow();
  hydrate(app);
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!same) scrollTo(0, 0);
  // on a phone the calendar is a long list, so start it at today
  const t = $('#nowday'); if (p === 'calendar' && !same && t?.offsetParent) scrollTo(0, t.getBoundingClientRect().top + scrollY - $('.top').offsetHeight - 12);
}
const toast = t => { const e = TOAST; (sheet.open ? sheet : document.body).append(e); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1900); };
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch { const a = document.createElement('textarea'); a.value = t; (sheet.open ? sheet : document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? msg : W.noCopy); }
}
function vote(id, v) {
  const el = $('#swipe'); if (el) el.style.transform ||= 'translateX(0)'; send({t:'vote', item:id, v});
  if (sheet.open) return post(id);
  if (el && v && !matchMedia('(prefers-reduced-motion:reduce)').matches) { el.style.transition = '.22s'; el.style.transform = `translateX(${v === 'yes' ? 120 : v === 'no' ? -120 : 0}%) rotate(${v === 'yes' ? 9 : v === 'no' ? -9 : 0}deg)`; el.style.opacity = 0; setTimeout(() => app.dataset.page === 'ideas' && draw('ideas'), 220); } else draw('ideas');
}
function say() {
  const t = $('#say').value.trim(), id = sheet.dataset.id; local.set('qure-name', $('#sayname').value.trim()); if (t.length < 2) return $('#say').focus();
  send({t:mode, item:id, text:t}); mode = 'comment'; post(id); $('#talkhead').scrollIntoView({block:'start'}); toast(W.sentOk);
}
const step = id => id && location.replace('#/post/' + encodeURIComponent(id));
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (e.target === sheet || b?.hasAttribute('data-close')) return void (location.hash = back);
  if (e.target.closest('#find')) { e.preventDefault(); if (app.dataset.page !== 'all') { back = '#/all'; history.pushState(null, '', '#/all'); filter.status = filter.kind = ''; draw('all'); } scrollTo(0, 0); return $('#q')?.focus(); }
  if (!b) return;
  if (b.id === 'lock') gate();
  else if (b.id === 'lang') speak(lang === 'ar' ? 'en' : 'ar');
  else if (b.dataset.go) step(b.dataset.go);
  else if (b.dataset.ask) { const f = b.dataset.ask, v = b.dataset.v; ask[f] = Array.isArray(ask[f]) ? (ask[f].includes(v) ? ask[f].filter(x => x !== v) : [...ask[f], v]) : v; askShow(); if (f === 'when' && v === 'date') $('[data-f=date]').focus(); }
  else if (b.dataset.start) { const T = $('#asktext'), all = Object.values(WORDS).flatMap(w => w.starts.map(x => x[1])), old = all.find(x => ask.text.startsWith(x)) || ''; ask.text = W.starts[b.dataset.start][1] + ask.text.slice(old.length); T.value = ask.text; T.focus(); T.setSelectionRange(T.value.length, T.value.length); askShow(); }
  else if (b.hasAttribute('data-sendask')) sendAsk();
  else if (b.hasAttribute('data-rec')) record(b);
  else if (b.dataset.drop) { if (b.dataset.drop === 'voice') voice = null; else photo = null; askShow(); }
  else if (b.dataset.files) openFiles(b.dataset.files);
  else if (b.dataset.undo) { send({t:'undo', to:b.dataset.undo}); if (sheet.open) post(sheet.dataset.id); toast(W.undone); }
  else if (b.hasAttribute('data-week')) readWeek();
  else if (b.dataset.pv !== undefined) { pvAll = !!b.dataset.pv; draw('preview'); }
  else if (b.dataset.ab) { const x = D.ab.find(x => x.id === b.dataset.ab); if (x?.v !== b.dataset.v) { send({t:'ab', item:b.dataset.ab, v:b.dataset.v}); toast(W.thanksAb); } }
  else if (b.dataset.more) { const id = b.dataset.more; send({t:'more', item:id}); if (sheet.open) post(id); else { const y = scrollY; draw('results'); scrollTo(0, y); } toast(W.more3Did); }
  else if (b.hasAttribute('data-skip')) { at++; draw('ideas'); }
  else if (b.dataset.vote !== undefined) vote(b.dataset.id, b.dataset.vote);
  else if (b.hasAttribute('data-say')) say();
  else if (b.dataset.pub) { b.disabled = true; publish(byId(sheet.dataset.id), +b.dataset.pub).finally(() => b.disabled = false); }
  else if (b.dataset.posted) { const i = byId(sheet.dataset.id), x = targets(i)[+b.dataset.posted]; send({t:'posted', item:i.id, on:x.on, ...(x.on === 'group' ? {where:x.p.where} : {})}); post(i.id); toast(W.thanks); }
  else if (b.hasAttribute('data-ok')) { const id = sheet.dataset.id; send({t:'ok', item:id}); post(id); toast(W.didOk); }
  else if (b.hasAttribute('data-change')) { mode = 'change'; post(sheet.dataset.id); $('#talkhead').scrollIntoView({block:'start'}); $('#say').focus(); }
  else if (b.dataset.save) { b.disabled = true; save(byId(b.dataset.save)).finally(() => b.disabled = false); }
  else if (b.dataset.copy) copy(byId(b.dataset.copy).captions[+b.dataset.n].text, W.copied);
  else if (b.hasAttribute('data-link')) copy(location.href, W.linkDone);
  else if (b.dataset.month) { const n = +b.dataset.month; month = n ? (n > 0 ? addDays(month + '-28', 5) : addDays(month + '-01', -1)).slice(0, 7) : now().slice(0, 7); draw('calendar'); }
  else if (b.dataset.kind !== undefined) { filter.kind = b.dataset.kind; back = allHash(); history.replaceState(null, '', back); refill(); $(`#kinds [data-kind="${filter.kind}"]`)?.focus({preventScroll:true}); }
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
  if (e.target.dataset.clip) { const f = e.target.files[0], id = e.target.dataset.clip; e.target.value = ''; putClip(id, f); }
  if (k === 'photo') { takePhoto(e.target.files[0]); e.target.value = ''; }
  if (['q', 'on', 'status'].includes(k)) { filter[k] = e.target.value; if (k === 'status') { back = allHash(); history.replaceState(null, '', back); } refill(); }
});
// swipe sideways between posts on a phone or tablet
let from = null;
sheet.addEventListener('touchstart', e => { from = e.touches.length === 1 && !e.target.closest('video,pre,input') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, {passive:true});
sheet.addEventListener('touchend', e => { if (!from) return; const x = e.changedTouches[0].clientX - from[0], y = e.changedTouches[0].clientY - from[1]; from = null; if (Math.abs(x) < 70 || Math.abs(y) > 50) return; const b = sheet.querySelectorAll('[data-go]')[(x < 0) === (lang === 'en') ? 1 : 0]; if (b) step(b.dataset.go); }, {passive:true});
app.addEventListener('pointerdown', e => {
  const c = e.target.closest('#swipe'); if (!c || e.button) return; const x0 = e.clientX, y0 = e.clientY; let dx = 0;
  const mv = m => { dx = m.clientX - x0; if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(m.clientY - y0)) { c.style.transition = 'none'; c.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`; c.dataset.lean = dx > 60 ? 'yes' : dx < -60 ? 'no' : ''; } };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); if (Math.abs(dx) > 110) vote(c.dataset.id, dx > 0 ? 'yes' : 'no'); else no(); };
  const no = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); c.style.transition = '.2s'; c.style.transform = ''; c.dataset.lean = ''; };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no);
});
sheet.addEventListener('cancel', e => { e.preventDefault(); location.hash = back; });
sheet.addEventListener('close', () => { document.body.append(TOAST); sheet.innerHTML = ''; });
addEventListener('hashchange', render);
async function load(first) {
  if (!key) return;
  try {
    const d = JSON.parse(new TextDecoder().decode(await fetchOpen('data.bin?t=' + Date.now(), {cache:'no-store'})));
    const changed = !raw || d.updated !== raw.updated; if (changed) { raw = d; D = d; overlay(); } lastGood = Date.now(); setTimeout(sync, 50);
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
