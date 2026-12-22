'use strict';
const $ = (s, r = document) => r.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABEL = {approval:'Waiting for OK', ready:'Ready to post', scheduled:'Scheduled', making:'In progress', idea:'Ideas', published:'Published', late:'Date passed', check:'Not confirmed yet'};
const KIND = {video:'Video', image:'Picture', story:'Story', text:'Text post', article:'Article'};
const ORDER = ['approval', 'ready', 'scheduled', 'making', 'idea', 'published'];
const ICON = {
  instagram:'<rect x="2" y="2" width="16" height="16" rx="5"/><circle cx="10" cy="10" r="3.7"/><circle cx="14.6" cy="5.4" r=".6"/>',
  facebook:'<path d="M12 18v-7h2.6l.4-3h-3V6.4c0-.9.3-1.6 1.6-1.6H15V2.2C14.600 2.100 13.800 2 13 2c-2.400 0-4 1.400-4 4v2H6.500v3H9v7"/>',
  group:'<circle cx="7" cy="7" r="3"/><path d="M1.500 17c0-3 2.400-5 5.500-5s5.500 2 5.500 5M13 4.300a3 3 0 0 1 0 5.400M15 12.500c2 .6 3.500 2.300 3.500 4.500"/>',
  linkedin:'<rect x="2" y="2" width="16" height="16" rx="3"/><path d="M6 9v5M6 6v.1M9.500 14V9M9.500 11.200c0-1.300.9-2.200 2.200-2.200S14 9.800 14 11.200V14"/>',
  blog:'<path d="M4 2h9l3 3v13H4zM7 8h6M7 11h6M7 14h4"/>'};
const icon = k => `<svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.blog}</svg>`;
let D, key, month, lastGood = 0, filter = {status:'', on:'', type:'', q:''};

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
function hydrate(root) { root.querySelectorAll('img[data-m]').forEach(el => { const i = byId(el.dataset.m); el.removeAttribute('data-m'); media(i.thumb).then(x => el.src = x.url, () => {}); }); }
async function save(i) {
  let x; try { x = await media(i.file); } catch { return toast('The download did not work. Check your connection.'); }
  const f = new File([x.blob], i.file.n, {type:i.file.t});
  // on a phone the share sheet can save to Photos or go straight to Instagram
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files:[f]})) { try { return await navigator.share({files:[f]}); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = x.url; a.download = i.file.n; document.body.append(a); a.click(); a.remove();
}
function gate(msg = '') {
  key = D = undefined; store.clear(); blobs.forEach(p => p.then(x => URL.revokeObjectURL(x.url), () => {})); blobs.clear();
  if (sheet.open) sheet.close();
  document.body.classList.add('locked'); delete app.dataset.page;
  if (!globalThis.crypto?.subtle) { app.innerHTML = '<p class="empty">Open this page with https:// at the start of the address.</p>'; return; }
  app.innerHTML = `<form class="gate" id="gate"><h1>Qure content</h1><p class="lead">Enter the team password to see the posts.</p>
  <input type="text" name="username" value="qure" autocomplete="username" hidden>
  <label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required>
  <label class="opt"><input type="checkbox" id="show"> Show password</label><label class="opt"><input type="checkbox" id="keep" checked> Keep me in on this device</label>
  <button class="btn main">Open</button><p class="err" role="alert">${esc(msg)}</p></form>`;
  $('#pw').focus();
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'gate') return; e.preventDefault();
  const b = $('.gate button'), err = $('.gate .err'), keep = $('#keep').checked; b.disabled = true; b.textContent = 'Opening…'; err.textContent = '';
  try {
    const raw = await makeKey($('#pw').value.trim()); key = await aes(raw); await load(true); store.set(to64(raw), keep);
  } catch (x) { key = undefined; b.disabled = false; b.textContent = 'Open'; err.textContent = x.message === 'key' ? 'That password is not right. Check it and try again.' : 'The page could not load. Check your connection and try again.'; if (x.message === 'key') $('#pw').select(); }
});

// every time in the list is Cairo time, so "now" is read in Cairo too
const now = () => new Date().toLocaleString('sv-SE', {timeZone:'Africa/Cairo'}).replace(' ', 'T').slice(0, 16);
const day = t => t.slice(0, 10);
const asDate = t => new Date(day(t) + 'T12:00:00Z');
const fmt = (t, o) => asDate(t).toLocaleDateString('en-GB', {timeZone:'UTC', ...o});
const addDays = (d, n) => { const x = asDate(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const clock = t => { const [h, m] = t.slice(11, 16).split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
const nice = t => { const d = day(t), n = day(now()); return d === n ? 'Today' : d === addDays(n, 1) ? 'Tomorrow' : d === addDays(n, -1) ? 'Yesterday' : fmt(t, {weekday:'short', day:'numeric', month:'short'}); };
const label = d => { const t = nice(d + 'T00:00'); return / /.test(t) ? fmt(d, {weekday:'long'}) : t; };
const outs = i => i.placements || [];
const acc = k => D.accounts[k]?.name || k;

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
const st = s => `<span class="st s-${s}"><span class="band"></span>${LABEL[s]}</span>`;
const thumb = i => i.thumb ? `<img class="thumb" data-m="${esc(i.id)}" alt="">` : `<span class="thumb">${icon(outs(i)[0]?.on || 'blog')}</span>`;
const events = () => D.items.flatMap(i => outs(i).filter(p => p.at).map(p => ({i, p, s:pState(p, i), ons:[p.on]}))).sort((a, b) => a.p.at < b.p.at ? -1 : 1);
// one line per post when it goes to several places at the same time
const merged = () => events().reduce((L, e) => { const m = L.find(x => x.i === e.i && x.p.at === e.p.at && x.s === e.s); if (!m) L.push(e); else if (!m.ons.includes(e.p.on)) m.ons.push(e.p.on); return L; }, []);
const places = e => e.ons.map(acc).join(' and ');
const icons = e => e.ons.map(icon).join('');
const how = p => p.status === 'published' ? '' : p.by === 'hand' ? ', posted by hand' : ', goes out by itself';
const row = (e) => `<a class="row" href="#/post/${esc(e.i.id)}">${thumb(e.i)}<span style="min-width:0"><b dir="auto">${esc(e.i.title)}</b><small>${icons(e)}<span>${places(e)}${e.p.on === 'group' ? '' : ', ' + clock(e.p.at)}${how(e.p)}</span></small></span>${st(e.s)}</a>`;
const captionFor = (i, on) => (i.captions || []).find(c => c.for.includes(on)) || (i.captions || [])[0];

function today() {
  const n = now(), ev = merged(), soon = ev.filter(e => e.s !== 'published' && day(e.p.at) >= day(n) && day(e.p.at) <= addDays(n, 7) && e.s !== 'check');
  const c = Object.fromEntries(ORDER.map(s => [s, D.items.filter(i => iState(i) === s).length]));
  // the next post a person has to put out
  const free = D.items.filter(i => i.file && outs(i).some(p => p.on === 'instagram' && !p.at)).sort((a, b) => (a.type === 'story') - (b.type === 'story'));
  const nx = free[0] && {i:free[0], p:outs(free[0]).find(p => p.on === 'instagram'), s:pState(outs(free[0])[0], free[0])};
  const wait = D.items.filter(i => i.stage === 'approval' && i.type !== 'article');
  const late = ev.filter(e => e.s === 'late' || e.s === 'check');
  const set = soon.filter(e => e.s === 'ready' || e.s === 'scheduled').length;
  const days = [...new Set(soon.map(e => day(e.p.at)))];
  return `<h1>${fmt(n, {weekday:'long', day:'numeric', month:'long'})}</h1>
  <p class="lead">${set ? `${set} posts are set for the next 7 days.` : 'Nothing is set for the next 7 days.'} ${soon.length > set ? `${soon.length - set} more need an OK before their date.` : ''}</p>
  <div class="strip">${ORDER.map(s => `<a class="s-${s}" href="#/all/${s}"><strong>${c[s]}</strong><span><span class="band"></span>${LABEL[s]}</span></a>`).join('')}</div>
  <div class="cols"><div class="stack">
    ${nx ? `<section><div class="head"><h2>Instagram: upload by hand, whenever you want</h2></div>${hero(nx)}${free.slice(1).map(i => { const p = outs(i).find(p => p.on === 'instagram'); return `<a class="row" href="#/post/${esc(i.id)}">${thumb(i)}<span style="min-width:0"><b dir="auto">${esc(i.title)}</b><small>${icon('instagram')}<span>${KIND[i.type]}, no date</span></small></span>${st(pState(p, i))}</a>`; }).join('')}</section>` : ''}
    <section><div class="head"><h2>Next 7 days</h2><a href="#/calendar">Open calendar</a></div>
      ${days.map(d => `<div class="day"><div>${label(d)}<small>${fmt(d, {day:'numeric', month:'long'})}</small></div><div>${soon.filter(e => day(e.p.at) === d).map(row).join('')}</div></div>`).join('') || '<p class="empty">Nothing has a date yet. Pick something from All content.</p>'}
    </section></div>
    <div class="stack">
    ${wait.length ? `<section class="panel"><div class="head"><h2>Waiting for Ali's OK</h2><a href="#/all/approval">See all</a></div>${wait.slice(0, 5).map(i => `<a class="row" href="#/post/${esc(i.id)}">${thumb(i)}<span style="min-width:0"><b dir="auto">${esc(i.title)}</b><small><span>${outs(i)[0] && !outs(i)[0].at ? 'Upload when you want' : outs(i)[0]?.at ? 'Planned for ' + nice(outs(i)[0].at).replace('Tom', 'tom').replace('Tod', 'tod') : esc(i.when || 'No date yet')}</span></small></span></a>`).join('')}</section>` : ''}
    ${late.length ? `<section class="panel"><div class="head"><h2>Date passed, was it posted?</h2></div>${late.map(e => `<a class="row" href="#/post/${esc(e.i.id)}">${thumb(e.i)}<span style="min-width:0"><b dir="auto">${esc(e.i.title)}</b><small>${icons(e)}<span>${places(e)}, ${nice(e.p.at)}</span></small></span></a>`).join('')}</section>` : ''}
    <section class="panel"><div class="head"><h2>Latest updates</h2></div><ul class="log">${D.log.slice(0, 8).map(l => `<li><time>${nice(l.at)}, ${clock(l.at)}</time>${l.item ? `<a href="#/post/${esc(l.item)}" dir="auto">${esc(l.text)}</a>` : `<span dir="auto">${esc(l.text)}</span>`}</li>`).join('')}</ul></section>
    </div></div>`;
}
function hero({i, p, s}) {
  const c = captionFor(i, p.on);
  return `<div class="next"><a class="pic" href="#/post/${esc(i.id)}" aria-label="Open ${esc(i.title)}">${i.thumb ? `<img data-m="${esc(i.id)}" alt="">` : c ? `<span class="words" dir="auto">${esc(c.text)}</span>` : ''}</a>
  <div class="txt">${st(s)}<h2 dir="auto">${esc(i.title)}</h2><p class="when">${!p.at ? 'No date, for ' : nice(p.at) + ''}${!p.at ? '' : p.on === 'group' ? ' in ' : ` at ${clock(p.at)} on `}<bdi>${esc(p.where || acc(p.on))}</bdi></p>${c ? `<p class="cap" dir="auto">${esc(c.text.replace(/\n+/g, '\n'))}</p>` : ''}
  <div class="btns"><a class="btn main" href="#/post/${esc(i.id)}">Open post</a>${c ? `<button class="btn" data-copy="${esc(i.id)}" data-n="${i.captions.indexOf(c)}">Copy caption</button>` : ''}${i.file ? `<button class="btn" data-save="${esc(i.id)}">Download ${i.type === 'video' ? 'video' : 'picture'}</button>` : ''}</div></div></div>`;
}
function calendar() {
  month ??= now().slice(0, 7);
  const first = month + '-01', lead = (asDate(first).getUTCDay() + 1) % 7, start = addDays(first, -lead);
  const next = addDays(month + '-28', 5).slice(0, 7), count = Math.ceil((lead + Math.round((asDate(next + '-01') - asDate(first)) / 864e5)) / 7) * 7;
  const ev = merged(), cells = Array.from({length:count}, (_, k) => addDays(start, k));
  const inMonth = [...new Set(ev.map(e => day(e.p.at)))].filter(d => d.startsWith(month));
  return `<div class="calhead"><h1>${fmt(first, {month:'long', year:'numeric'})}</h1><button class="btn" data-month="-1">Earlier</button><button class="btn" data-month="0">This month</button><button class="btn" data-month="1">Later</button></div>
  <div class="cal">${['Sat','Sun','Mon','Tue','Wed','Thu','Fri'].map(d => `<div class="dow">${d}</div>`).join('')}${cells.map(d => `<div class="cell${d.startsWith(month) ? '' : ' out'}${d === day(now()) ? ' now' : ''}"><span class="n">${+d.slice(8)}</span>${ev.filter(e => day(e.p.at) === d).map(e => `<a class="chip s-${e.s}" href="#/post/${esc(e.i.id)}" title="${esc(`${e.i.title}, ${places(e)}, ${clock(e.p.at)}, ${LABEL[e.s]}`)}">${icons(e)}<span dir="auto">${esc(e.i.title)}</span></a>`).join('')}</div>`).join('')}</div>
  <div class="agenda">${inMonth.map(d => `<div class="day" ${d === inMonth.find(x => x >= day(now())) && d.startsWith(now().slice(0, 7)) ? 'id="nowday"' : ''}><div>${label(d)}<small>${fmt(d, {day:'numeric', month:'long'})}</small></div><div>${ev.filter(e => day(e.p.at) === d).map(row).join('')}</div></div>`).join('') || '<p class="empty">Nothing in this month yet.</p>'}</div>
  <div class="key">${['approval','ready','scheduled','published','late','check'].map(st).join('')}</div>`;
}
const match = i => (!filter.on || outs(i).some(p => p.on === filter.on) || (i.captions || []).some(c => c.for.includes(filter.on))) && (!filter.type || i.type === filter.type)
  && (!filter.q || (i.title + ' ' + (i.topic || '') + ' ' + (i.captions || []).map(c => c.text).join(' ')).toLowerCase().includes(filter.q.toLowerCase()));
function cards() {
  const L = D.items.filter(i => match(i) && (!filter.status || iState(i) === filter.status)), key = i => outs(i).map(p => p.at).sort().pop() || '';
  L.sort((a, b) => ORDER.indexOf(iState(a)) - ORDER.indexOf(iState(b)) || (a.type === 'article') - (b.type === 'article') || (iState(a) === 'published' ? (key(a) < key(b) ? 1 : -1) : ((key(a) || '9') < (key(b) || '9') ? -1 : 1)));
  return L.map(i => { const s = iState(i), nxt = outs(i).filter(p => p.at && pState(p, i) !== 'published' && p.at >= day(now()))[0], lst = outs(i).filter(p => p.at).sort((a, b) => a.at < b.at ? 1 : -1)[0], c = (i.captions || [])[0];
    const line = nxt ? nice(nxt.at) + (nxt.on === 'group' ? '' : ', ' + clock(nxt.at)) : lst ? nice(lst.at) : i.when || (outs(i).length ? 'No date' : 'No date yet');
    return `<a class="card" href="#/post/${esc(i.id)}"><div class="pic">${i.thumb ? `<img data-m="${esc(i.id)}" alt="">` : `<span class="words" dir="auto">${esc(c ? c.text.replace(/[#*>_]/g, '') : i.note || '')}</span>`}</div><div class="txt"><p class="kind">${st(s)}<span>${KIND[i.type]}${i.length ? ' ' + i.length : ''}</span></p><h3 dir="auto">${esc(i.title)}</h3><p class="on">${[...new Set(outs(i).map(p => p.on))].map(icon).join('')}<span>${esc(line)}</span></p></div></a>`; }).join('') || '<p class="empty">Nothing matches. Clear the search or pick another status.</p>';
}
const tabs = () => `<button data-status="" aria-pressed="${!filter.status}">Everything <i>${D.items.filter(match).length}</i></button>` + ORDER.map(s => `<button data-status="${s}" class="s-${s}" aria-pressed="${filter.status === s}"><span class="band"></span>${LABEL[s]} <i>${D.items.filter(i => match(i) && iState(i) === s).length}</i></button>`).join('');
function all() {
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  return `<h1>All content</h1><div class="tabs">${tabs()}</div>
  <div class="filters"><input type="search" id="q" placeholder="Search titles and captions" aria-label="Search titles and captions" value="${esc(filter.q)}">
  <select id="on" aria-label="Platform">${opt('', 'All platforms', filter.on)}${Object.entries(D.accounts).map(([k, a]) => opt(k, a.name, filter.on)).join('')}</select>
  <select id="type" aria-label="Type">${opt('', 'All types', filter.type)}${Object.entries(KIND).map(([k, t]) => opt(k, t, filter.type)).join('')}</select></div><div class="grid">${cards()}</div>`;
}
function results() {
  const ev = events().filter(e => e.p.stats), n = v => v == null ? 'n/a' : Number(v).toLocaleString('en');
  const table = (on, main, name, cols) => { const L = ev.filter(e => e.p.on === on).sort((a, b) => b.p.stats[main] - a.p.stats[main]), max = Math.max(1, ...L.map(e => e.p.stats[main]));
    const sum = L.reduce((t, e) => t + (e.p.stats[main] || 0), 0);
    return `<section class="res"><h2>${acc(on)}</h2><p class="lead">${n(sum)} ${name.toLowerCase()} across ${L.length} posts.</p><div class="tablewrap"><table><thead><tr><th scope="col">Post</th><th scope="col">Date</th><th scope="col">${name}</th>${cols.map(c => `<th scope="col">${c[1]}</th>`).join('')}</tr></thead><tbody>${L.map(e => `<tr><td><a href="#/post/${esc(e.i.id)}" dir="auto">${esc(e.i.title)}</a></td><td>${fmt(e.p.at, {day:'numeric', month:'short'})}</td><td><span class="bar" style="width:${Math.round(e.p.stats[main] / max * 90)}px"></span>${n(e.p.stats[main])}</td>${cols.map(c => `<td>${n(e.p.stats[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`; };
  return `<h1>Results</h1><p class="lead">What each published post did, most seen first. Numbers read on ${fmt(D.statsAt || D.updated, {day:'numeric', month:'long'})}. The new Instagram will appear here after its first post.</p>
  ${table('facebook', 'views', 'Views', [['viewers', 'People'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares']])}${table('linkedin', 'impressions', 'Views', [['clicks', 'Clicks'], ['likes', 'Likes'], ['comments', 'Comments']])}`;
}
function post(id) {
  sheet.dataset.id = id;
  const i = D.items.find(x => x.id === id);
  if (!i) { sheet.innerHTML = '<div class="info"><header><h2 id="sheet-title">This post is not in the list any more</h2><button class="x" data-close aria-label="Close">×</button></header></div>'; return; }
  const s = iState(i), names = {instagram:'Instagram', facebook:'Facebook', linkedin:'LinkedIn', group:'Facebook groups', story:'Story: what to add', blog:'Article'};
  const stat = x => [['views','views'],['impressions','views'],['viewers','people'],['likes','likes'],['comments','comments'],['shares','shares'],['clicks','clicks']].filter(k => x[k[0]] != null).map(k => `${x[k[0]].toLocaleString('en')} ${k[1]}`).join(', ') + (x.watch ? `, watched for ${x.watch}` : '');
  sheet.innerHTML = `<div class="post${i.file ? '' : ' plain'}">${i.file ? `<div class="media"><p class="wait">Loading the ${i.type === 'video' ? 'video' : 'picture'}…</p></div>` : ''}
  <div class="info"><header><div>${st(s)}<h2 id="sheet-title" dir="auto">${esc(i.title)}</h2></div><button class="x" data-close aria-label="Close">×</button></header>
  ${i.needs ? `<p class="need s-${s}">Needs: ${esc(i.needs)}</p>` : ''}
  <div class="btns">${i.file ? `<button class="btn main" data-save="${esc(i.id)}">Download ${i.type === 'video' ? 'video' : 'picture'}</button>` : ''}<button class="btn" data-link>Copy link to this post</button></div>
  ${i.note ? `<p class="lead">${esc(i.note)}</p>` : ''}
  <h3>Where and when</h3>${outs(i).map(p => `<div class="pl"><span class="where">${icon(p.on)}<span dir="auto">${esc(p.where || acc(p.on))}</span></span><span>${p.at ? nice(p.at) + (p.on === 'group' ? '' : ', ' + clock(p.at)) : 'No date, upload it whenever you want'}</span>${p.url ? `<a class="go" href="${esc(p.url)}" target="_blank" rel="noopener">${p.on === 'group' && p.status !== 'published' ? 'Open group' : p.on === 'group' ? 'Open group' : 'See it live'}</a>` : ''}${st(pState(p, i))}${p.status !== 'published' ? `${p.at ? `<p>${p.by === 'hand' ? 'Someone posts this by hand.' : 'Goes out by itself.'}</p>` : ''}` : p.stats ? `<p>${stat(p.stats)}</p>` : ''}</div>`).join('') || `<p class="lead">${i.when ? 'Best time: ' + esc(i.when) + '. ' : ''}No date yet.</p>`}
  ${(i.captions || []).length ? `<h3>${i.type === 'article' ? 'Text' : i.type === 'story' ? 'Add in the app' : 'Captions'}</h3>` : ''}${(i.captions || []).map((c, k) => `<div class="capbox"><div><span>${c.for.map(f => names[f]).join(' and ')}</span><button class="btn" data-copy="${esc(i.id)}" data-n="${k}">Copy</button></div><pre dir="auto">${esc(c.text)}</pre></div>`).join('')}
  </div></div>`;
  if (i.file) media(i.file).then(async x => {
    const poster = i.type === 'video' ? (await media(i.thumb)).url : '';
    const box = $('.media', sheet); if (!box || sheet.dataset.id !== id) return;
    const el = document.createElement(i.type === 'video' ? 'video' : 'img');
    if (i.type === 'video') Object.assign(el, {controls:true, playsInline:true, preload:'metadata', poster}); else el.alt = i.title;
    el.src = x.url; box.replaceChildren(el);
  }).catch(() => { const w = $('.wait', sheet); if (w && sheet.dataset.id === id) w.textContent = 'This did not load. Close the post and open it again.'; });
}
let back = '#/';
function render() {
  if (!D) return;
  const [, page = '', arg] = location.hash.split('/');
  if (page === 'post') { if (!app.dataset.page) draw('today'); post(decodeURIComponent(arg || '')); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; return; }
  if (sheet.open) sheet.close();
  back = location.hash || '#/';
  if (page === 'all') filter.status = ORDER.includes(arg) ? arg : '';
  draw({calendar:'calendar', all:'all', results:'results'}[page] || 'today');
}
function draw(p) {
  const same = app.dataset.page === p; app.dataset.page = p;
  app.innerHTML = {today, calendar, all, results}[p]();
  hydrate(app);
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!same) scrollTo(0, 0);
  // on a phone the calendar is a long list, so start it at today
  const t = $('#nowday'); if (p === 'calendar' && !same && t?.offsetParent) scrollTo(0, t.getBoundingClientRect().top + scrollY - $('.top').offsetHeight - 12);
}
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1900); };
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch { const a = document.createElement('textarea'); a.value = t; (sheet.open ? sheet : document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? msg : 'Could not copy. Select the text and copy it.'); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); 
  if (e.target === sheet || b?.hasAttribute('data-close')) return void (location.hash = back);
  if (!b) return;
  if (b.id === 'lock') gate();
  else if (b.dataset.save) { b.disabled = true; save(byId(b.dataset.save)).finally(() => b.disabled = false); }
  else if (b.dataset.copy) copy(D.items.find(i => i.id === b.dataset.copy).captions[+b.dataset.n].text, 'Copied');
  else if (b.hasAttribute('data-link')) copy(location.href, 'Link copied');
  else if (b.dataset.month) { const n = +b.dataset.month; month = n ? (n > 0 ? addDays(month + '-28', 5) : addDays(month + '-01', -1)).slice(0, 7) : now().slice(0, 7); draw('calendar'); }
  else if (b.dataset.status !== undefined) location.hash = '#/all' + (b.dataset.status ? '/' + b.dataset.status : '');
});
document.addEventListener('input', e => { const k = e.target.id; if (k === 'show') $('#pw').type = e.target.checked ? 'text' : 'password'; if (['q', 'on', 'type'].includes(k)) { filter[k] = e.target.value; $('.grid').innerHTML = cards(); hydrate(app); $('.tabs').innerHTML = tabs(); } });
sheet.addEventListener('cancel', e => { e.preventDefault(); location.hash = back; });
sheet.addEventListener('close', () => sheet.innerHTML = '');
addEventListener('hashchange', render);
async function load(first) {
  if (!key) return;
  try {
    const d = JSON.parse(new TextDecoder().decode(await fetchOpen('data.bin?t=' + Date.now(), {cache:'no-store'})));
    const changed = !D || d.updated !== D.updated; D = d; lastGood = Date.now();
    document.body.classList.remove('locked');
    $('#fresh').textContent = `Updated ${nice(D.updated).toLowerCase()}, ${clock(D.updated)}`;
    if (changed && !(sheet.open && app.dataset.page) && document.activeElement?.id !== 'q') render();
  } catch (e) {
    if (first) throw e;
    if (e.message === 'key') gate('The password was changed. Enter the new one.');
    else if (!D) app.innerHTML = '<p class="empty">The content list did not load. Check your connection and refresh the page.</p>';
  }
}
(async () => {
  const s = store.get(); if (!s || !globalThis.crypto?.subtle) return gate();
  try { key = await aes(un64(s)); } catch { return gate(); }
  load();
})();
setInterval(load, 3e5, false);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastGood > 6e4) load(); });
