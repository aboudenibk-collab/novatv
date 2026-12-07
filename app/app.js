'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.prototype.slice.call(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get:(k,d)=>{ try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }, set:(k,v)=>{ try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const IS_TV = /Web0S|webOS|SmartTV|NetCast|NovaTV-TV/i.test(navigator.userAgent) || /[?&]tv=1/.test(location.search);
if (IS_TV) document.body.classList.add('tv'); else $('#video').controls = true;

let P = null;          // profil actif
let section = null, catId = null, data = { live:{}, vod:{}, series:{} }, cats = {};
let hls = null, current = null, currentItem = null;
const favKey = () => 'nova_fav_' + (P ? P.name : '');
let favs = [];

/* ---------- Source Xtream Codes ---------- */
const X = {
  base() { return P.server.replace(/\/+$/,''); },
  api(params) {
    const u = new URL(X.base() + '/player_api.php');
    u.searchParams.set('username', P.user); u.searchParams.set('password', P.pass);
    Object.keys(params || {}).forEach(k => u.searchParams.set(k, params[k]));
    return fetch(u.toString()).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  },
  liveUrl(id)       { return `${X.base()}/live/${P.user}/${P.pass}/${id}.m3u8`; },
  vodUrl(id, ext)   { return `${X.base()}/movie/${P.user}/${P.pass}/${id}.${ext || 'mp4'}`; },
  episodeUrl(id, ext){ return `${X.base()}/series/${P.user}/${P.pass}/${id}.${ext || 'mp4'}`; },
  async categories(sec) {
    const action = { live:'get_live_categories', vod:'get_vod_categories', series:'get_series_categories' }[sec];
    return (await X.api({ action })).map(c => ({ id:String(c.category_id), name:c.category_name }));
  },
  async items(sec, cat) {
    const action = { live:'get_live_streams', vod:'get_vod_streams', series:'get_series' }[sec];
    const list = await X.api(cat === '*' ? { action } : { action, category_id:cat });
    return list.map(s => sec === 'series'
      ? { key:'s' + s.series_id, sec, id:s.series_id, name:s.name, img:s.cover }
      : { key:sec[0] + s.stream_id, sec, id:s.stream_id, name:s.name, img:s.stream_icon, ext:s.container_extension });
  },
  async epg(id) {
    const r = await X.api({ action:'get_short_epg', stream_id:id, limit:6 });
    const dec = s => { try { return decodeURIComponent(escape(atob(s))); } catch (e) { return s; } };
    return (r.epg_listings || []).map(p => ({ start:new Date(p.start_timestamp * 1000), end:new Date(p.stop_timestamp * 1000), title:dec(p.title), desc:dec(p.description) }));
  },
  seriesInfo(id) { return X.api({ action:'get_series_info', series_id:id }); },
};

/* ---------- Source M3U ---------- */
function parseM3U(text) {
  const out = []; let meta = null;
  text.split(/\r?\n/).forEach(raw => {
    const line = raw.trim();
    if (line.indexOf('#EXTINF') === 0) {
      const attr = k => (line.match(new RegExp(k + '="([^"]*)"')) || [])[1] || '';
      const comma = line.lastIndexOf(',');
      meta = { name:(comma >= 0 ? line.slice(comma + 1) : '').trim() || attr('tvg-name') || 'Sans nom', img:attr('tvg-logo'), group:attr('group-title') || 'Autres' };
    } else if (line && line[0] !== '#') {
      const m = meta || { name:line, img:'', group:'Autres' };
      const sec = /\/movie\//.test(line) ? 'vod' : /\/series\//.test(line) ? 'series' : 'live';
      out.push(Object.assign({}, m, { url:line, sec, key:'u' + line, id:line }));
      meta = null;
    }
  });
  return out;
}
const M = {
  all: [],
  async categories(sec) {
    const g = []; M.all.forEach(c => { if (c.sec === sec && g.indexOf(c.group) < 0) g.push(c.group); });
    return g.sort().map(x => ({ id:x, name:x }));
  },
  async items(sec, cat) { return M.all.filter(c => c.sec === sec && (cat === '*' || c.group === cat)); },
};
const src = () => P.type === 'xtream' ? X : M;

/* ---------- Profils ---------- */
function renderProfiles() {
  const list = store.get('nova_profiles', []);
  $('#profiles').innerHTML = list.length ? '<p class="hint" style="margin-top:14px">Profils enregistrés :</p>' + list.map((p, i) => `<div class="prof"><button data-open="${i}">${p.type === 'xtream' ? '📡' : '📄'} ${esc(p.name)}</button><button data-del="${i}" title="Supprimer">✕</button></div>`).join('') : '';
}
$('#profiles').onclick = e => {
  const list = store.get('nova_profiles', []), t = e.target.closest('button'); if (!t) return;
  if (t.dataset.open) connect(list[+t.dataset.open]);
  if (t.dataset.del) { list.splice(+t.dataset.del, 1); store.set('nova_profiles', list); renderProfiles(); focusFirst('#login'); }
};
function saveProfile(p) {
  const list = store.get('nova_profiles', []).filter(x => x.name !== p.name);
  list.unshift(p); store.set('nova_profiles', list);
}

async function connect(p) {
  $('#loginErr').textContent = 'Connexion…';
  P = p;
  try {
    if (p.type === 'xtream') {
      const r = await X.api();
      if (!r.user_info || r.user_info.auth == 0) throw new Error('Identifiants refusés par le serveur.');
      P.account = r.user_info;
    } else {
      const text = p.url ? await fetch(p.url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }) : p.text;
      M.all = parseM3U(text);
      if (!M.all.length) throw new Error('Aucune chaîne trouvée dans la playlist.');
    }
    const toSave = Object.assign({}, p); delete toSave.account;
    if (toSave.text && toSave.text.length > 2e6) toSave.text = '';
    saveProfile(toSave);
    favs = store.get(favKey(), []);
    data = { live:{}, vod:{}, series:{} }; cats = {};
    $('#loginErr').textContent = '';
    showHome();
  } catch (e) {
    P = null;
    $('#loginErr').textContent = (e instanceof TypeError)
      ? 'Serveur injoignable (adresse incorrecte, ou le fournisseur bloque les appels depuis un navigateur).'
      : 'Échec : ' + e.message;
  }
}

function setSeg(x) {
  $('#segX').classList.toggle('active', x); $('#segM').classList.toggle('active', !x);
  $('#formX').classList.toggle('hidden', !x); $('#formM').classList.toggle('hidden', x);
}
$('#segX').onclick = () => setSeg(true);
$('#segM').onclick = () => setSeg(false);
$('#formX').onsubmit = e => { e.preventDefault();
  let server = $('#xServer').value.trim(); if (!/^https?:\/\//.test(server)) server = 'http://' + server;
  connect({ type:'xtream', name:$('#xName').value.trim() || $('#xUser').value.trim(), server, user:$('#xUser').value.trim(), pass:$('#xPass').value });
};
$('#formM').onsubmit = e => { e.preventDefault(); const url = $('#mUrl').value.trim(); if (url) connect({ type:'m3u', name:url.replace(/^https?:\/\//, '').split(/[/:]/)[0], url }); };
$('#mPick').onclick = () => $('#mFile').click();
$('#mFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => connect({ type:'m3u', name:f.name, text:r.result }); r.readAsText(f); };

/* ---------- Navigation entre écrans ---------- */
let screen = '#login';
function show(id) {
  screen = id;
  ['#login', '#home', '#browser'].forEach(s => $(s).classList.toggle('hidden', s !== id));
  $('#top').classList.toggle('hidden', id === '#login');
  $('#back').classList.toggle('hidden', id !== '#browser');
}
function showLogin() { stop(); P = null; show('#login'); renderProfiles(); focusFirst('#login'); }
function showHome() {
  stop(); show('#home');
  $('#acct').textContent = (P.type === 'xtream' ? '📡 ' : '📄 ') + P.name;
  $('#cFav').textContent = favs.length + ' élément(s)';
  const a = P.account;
  $('#accInfo').innerHTML = a ? `<span>Statut : <b>${esc(a.status)}</b></span><span>Expiration : <b>${a.exp_date ? new Date(a.exp_date * 1000).toLocaleDateString('fr-FR') : 'illimitée'}</b></span><span>Connexions : <b>${esc(a.active_cons)}/${esc(a.max_connections)}</b></span>` : `<span>${M.all.length} entrées dans la playlist</span>`;
  [['live', '#cLive'], ['vod', '#cVod'], ['series', '#cSeries']].forEach(([sec, el]) => {
    $(el).textContent = '…';
    loadCats(sec).then(c => { $(el).textContent = c.length + ' catégories'; }).catch(() => { $(el).textContent = 'indisponible'; });
  });
  const t = section && $(`.tile[data-sec="${section}"]`);
  (t || $('.tile')).focus();
}
async function loadCats(sec) { if (!cats[sec]) cats[sec] = await src().categories(sec); return cats[sec]; }

$('#goHome').onclick = $('#back').onclick = () => { if (P) showHome(); };
$('#logout').onclick = showLogin;
$$('.tile').forEach(t => { t.onclick = () => openSection(t.dataset.sec); });

async function openSection(sec) {
  section = sec; show('#browser'); $('#search').value = ''; $('#detail').innerHTML = '';
  if (sec === 'fav') {
    $('#cats').innerHTML = '<div class="cat active" tabindex="0">★ Mes favoris</div>';
    renderItems(favs); focusFirst('#grid') || $('.cat').focus();
    return;
  }
  $('#cats').innerHTML = '<div class="empty">Chargement…</div>';
  try {
    const c = await loadCats(sec);
    $('#cats').innerHTML = [{ id:'*', name:'Tout' }].concat(c).map(x => `<div class="cat" tabindex="0" data-id="${esc(x.id)}">${esc(x.name)}</div>`).join('');
    const first = c[0] ? c[0].id : '*';
    await openCat(first);
    const el = $$('.cat').filter(x => x.dataset.id === first)[0]; if (el) el.focus();
  } catch (e) { $('#cats').innerHTML = '<div class="empty">Erreur de chargement.</div>'; }
}
$('#cats').onclick = e => { const c = e.target.closest('.cat'); if (c && c.dataset.id) openCat(c.dataset.id); };

async function openCat(id) {
  catId = id;
  $$('.cat').forEach(c => c.classList.toggle('active', c.dataset.id === id));
  $('#grid').innerHTML = '<div class="empty">Chargement…</div>';
  try { if (!data[section][id]) data[section][id] = await src().items(section, id); renderItems(data[section][id]); }
  catch (e) { $('#grid').innerHTML = '<div class="empty">Impossible de charger cette catégorie.</div>'; }
}

let shown = [];
const isFav = i => favs.some(f => f.key === i.key);
function renderItems(list) {
  const q = $('#search').value.toLowerCase();
  shown = list.filter(i => !q || i.name.toLowerCase().indexOf(q) >= 0).slice(0, 1500);
  if (!shown.length) { $('#grid').className = ''; $('#grid').innerHTML = '<div class="empty">Aucun résultat.</div>'; return; }
  const posterMode = shown.every(i => i.sec !== 'live');
  $('#grid').className = posterMode ? 'posters' : 'list';
  $('#grid').innerHTML = shown.map((i, n) => posterMode
    ? `<div class="poster" tabindex="0" data-n="${n}">${i.img ? `<img src="${esc(i.img)}" onerror="this.className='ph';this.removeAttribute('src')">` : '<div class="ph"></div>'}<div class="t"><span class="star ${isFav(i) ? 'on' : ''}">★</span>${esc(i.name)}</div></div>`
    : `<div class="row ${current === i.key ? 'playing' : ''}" tabindex="0" data-n="${n}">${i.img ? `<img src="${esc(i.img)}" onerror="this.style.visibility='hidden'">` : '<div class="ph"></div>'}<div class="name"><div>${esc(i.name)}</div><div class="epg"></div></div><span class="star ${isFav(i) ? 'on' : ''}" data-star="${n}" title="Favori">★</span></div>`).join('');
}
$('#search').oninput = () => renderItems(section === 'fav' ? favs : (data[section][catId] || []));

function toggleFav(i, el) {
  const k = favs.findIndex(f => f.key === i.key);
  if (k >= 0) favs.splice(k, 1); else favs.push(i);
  store.set(favKey(), favs);
  const s = el && el.querySelector('.star'); if (s) s.classList.toggle('on', k < 0);
  osd(k >= 0 ? 'Retiré des favoris' : 'Ajouté aux favoris', i.name, true);
}
$('#grid').onclick = e => {
  const el = e.target.closest('[data-n]'); if (!el) return;
  const i = shown[+el.dataset.n];
  if (e.target.dataset.star !== undefined) return toggleFav(i, el);
  if (i.sec === 'series' && P.type === 'xtream') return openSeries(i);
  if (current === i.key && IS_TV) return setFull(true);   // 2e appui sur OK : plein écran
  playItem(i);
};

/* ---------- Lecture ---------- */
function urlOf(i) { return i.url || (i.sec === 'live' ? X.liveUrl(i.id) : X.vodUrl(i.id, i.ext)); }
let epgNow = '';
async function playItem(i) {
  current = i.key; currentItem = i; epgNow = '';
  $$('.row').forEach(r => r.classList.toggle('playing', shown[+r.dataset.n] && shown[+r.dataset.n].key === i.key));
  play(urlOf(i), i.name);
  $('#detail').innerHTML = '';
  if (i.sec === 'live' && P.type === 'xtream') {
    try {
      const progs = await X.epg(i.id);
      if (current !== i.key) return;
      const t = d => d.toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
      if (progs[0]) epgNow = `${t(progs[0].start)}–${t(progs[0].end)} · ${progs[0].title}`;
      $('#detail').innerHTML = progs.length ? '<h3 style="margin:6px 0">Programme</h3>' + progs.map(p => `<div class="prog"><b>${t(p.start)}–${t(p.end)}</b>${esc(p.title)}${p.desc ? `<div class="hint">${esc(p.desc)}</div>` : ''}</div>`).join('') : '<p class="hint">Pas de guide des programmes pour cette chaîne.</p>';
      if (document.body.classList.contains('full')) osd(i.name, epgNow);
    } catch (e) { $('#detail').innerHTML = '<p class="hint">Guide des programmes indisponible.</p>'; }
  }
}
async function openSeries(s) {
  $('#now').textContent = s.name; $('#status').textContent = 'Chargement des épisodes…'; $('#detail').innerHTML = '';
  try {
    const info = await X.seriesInfo(s.id);
    $('#status').textContent = (info.info && info.info.plot) || '';
    const seasons = info.episodes || {};
    $('#detail').innerHTML = (Object.keys(seasons).map(k => `<h3 style="margin:12px 0 4px">Saison ${esc(k)}</h3>` + seasons[k].map(ep => `<div class="ep" tabindex="0" data-ep="${esc(ep.id)}" data-ext="${esc(ep.container_extension)}">▶ ${esc(ep.episode_num)}. ${esc(ep.title)}</div>`).join('')).join('')) || '<p class="hint">Aucun épisode.</p>';
    const ep = $('.ep'); if (ep && IS_TV) ep.focus();
  } catch (e) { $('#status').textContent = 'Impossible de charger la série.'; }
}
$('#detail').onclick = e => {
  const ep = e.target.closest('.ep'); if (!ep) return;
  current = 'e' + ep.dataset.ep; currentItem = null;
  play(X.episodeUrl(ep.dataset.ep, ep.dataset.ext), ep.textContent.slice(2));
  if (IS_TV) setFull(true);
};

function stop() { setFull(false); if (hls) { hls.destroy(); hls = null; } const v = $('#video'); v.pause(); v.removeAttribute('src'); v.load(); }
function play(url, name) {
  if (hls) { hls.destroy(); hls = null; }
  const v = $('#video');
  $('#now').textContent = name; $('#status').textContent = 'Chargement…';
  if (/\.m3u8(\?|$)/i.test(url) && window.Hls && Hls.isSupported()) {
    hls = new Hls(); hls.loadSource(url); hls.attachMedia(v);
    hls.on(Hls.Events.MANIFEST_PARSED, () => { v.play(); $('#status').textContent = 'En lecture'; });
    hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) $('#status').textContent = 'Erreur de lecture (' + d.details + '). Flux hors ligne ou bloqué.'; });
  } else {
    v.src = url;
    const pr = v.play();
    if (pr) pr.then(() => { $('#status').textContent = 'En lecture'; }).catch(() => { $('#status').textContent = 'Format non lisible sur cet appareil.'; });
  }
  if (document.body.classList.contains('full')) osd(name, '');
}

/* ---------- Plein écran et bandeau d'info ---------- */
let lastFocus = null, osdTimer = null;
function setFull(on) {
  const b = document.body;
  if (on === b.classList.contains('full')) return;
  if (on) { lastFocus = document.activeElement; b.classList.add('full'); if (document.activeElement) document.activeElement.blur(); osd($('#now').textContent, epgNow); }
  else { b.classList.remove('full'); const pl = $('.row.playing') || (lastFocus && document.contains(lastFocus) ? lastFocus : null); if (pl) { pl.focus(); pl.scrollIntoView({ block:'nearest' }); } }
}
function osd(title, sub, small) {
  const o = $('#osd');
  o.innerHTML = esc(title) + (sub ? `<small>${esc(sub)}</small>` : '');
  o.style.fontSize = small ? '18px' : '';
  o.classList.add('show'); clearTimeout(osdTimer);
  osdTimer = setTimeout(() => o.classList.remove('show'), 4000);
}
$('#video').addEventListener('dblclick', () => setFull(!document.body.classList.contains('full')));
function zap(step) {
  const live = shown.filter(i => i.sec === 'live'); if (!live.length) return;
  const k = live.findIndex(i => i.key === current);
  playItem(live[(k + step + live.length) % live.length]);
}

/* ---------- Télécommande : navigation spatiale ---------- */
const KEY = { LEFT:37, UP:38, RIGHT:39, DOWN:40, OK:13, BACK:461, ESC:27, BKSP:8, CH_UP:33, CH_DOWN:34, PLAY:415, PAUSE:19, PLAYPAUSE:10252, STOP:413, FF:417, RW:412, RED:403, YELLOW:405 };
const FOCUSABLE = 'button, input:not([type=file]), .nav, .cat, .row, .poster, .ep';
function visible(el) { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('.hidden'); }
function focusables(root) { return $$( (root ? root + ' ' : '') + FOCUSABLE.split(', ').join(', ' + (root ? root + ' ' : ''))).filter(visible); }
function focusFirst(root) { const el = focusables(root)[0]; if (el) { el.focus(); return true; } return false; }

function move(dir) {
  const cur = document.activeElement;
  const all = focusables();
  if (!cur || cur === document.body || all.indexOf(cur) < 0) { const f = all[0]; if (f) f.focus(); return; }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  all.forEach(el => {
    if (el === cur) return;
    const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    let main, cross;
    if (dir === 'left')  { if (b.right > a.left + 2) return;  main = a.left - b.right;  cross = Math.abs(by - ay); }
    if (dir === 'right') { if (b.left < a.right - 2) return;  main = b.left - a.right;  cross = Math.abs(by - ay); }
    if (dir === 'up')    { if (b.bottom > a.top + 2) return;  main = a.top - b.bottom;  cross = Math.abs(bx - ax); }
    if (dir === 'down')  { if (b.top < a.bottom - 2) return;  main = b.top - a.bottom;  cross = Math.abs(bx - ax); }
    const score = Math.max(main, 0) + cross * 2;
    if (score < bestScore) { bestScore = score; best = el; }
  });
  if (best) { best.focus(); best.scrollIntoView({ block:'nearest', inline:'nearest' }); }
}

// Renvoie false quand il n'y a plus rien à fermer (l'app Android se met alors en arrière-plan).
function goBack() {
  if (document.body.classList.contains('full')) { setFull(false); return true; }
  if (screen === '#browser') { showHome(); return true; }
  return false;
}
window.novaBack = goBack;
window.novaKey = code => {
  const ev = new KeyboardEvent('keydown', { bubbles:true, cancelable:true });
  Object.defineProperty(ev, 'keyCode', { get:() => code });
  (document.activeElement || document).dispatchEvent(ev);
};

document.addEventListener('keydown', e => {
  const k = e.keyCode, full = document.body.classList.contains('full');
  const v = $('#video'), el = document.activeElement;
  const inInput = el && el.tagName === 'INPUT';

  if (k === KEY.BACK || k === KEY.ESC || (k === KEY.BKSP && !inInput)) { e.preventDefault(); goBack(); return; }
  if (k === KEY.PLAY) return v.play();
  if (k === KEY.PAUSE) return v.pause();
  if (k === KEY.PLAYPAUSE) return v.paused ? v.play() : v.pause();
  if (k === KEY.STOP) return stop();
  if (k === KEY.FF) { v.currentTime += 30; return; }
  if (k === KEY.RW) { v.currentTime -= 30; return; }

  if (full) {
    e.preventDefault();
    const isLive = currentItem && currentItem.sec === 'live';
    if (k === KEY.CH_UP || (isLive && k === KEY.UP)) return zap(-1);
    if (k === KEY.CH_DOWN || (isLive && k === KEY.DOWN)) return zap(1);
    if (!isLive && k === KEY.LEFT) { v.currentTime -= 10; return osd('⏪ −10 s', ''); }
    if (!isLive && k === KEY.RIGHT) { v.currentTime += 10; return osd('⏩ +10 s', ''); }
    if (k === KEY.OK) { if (!isLive) { v.paused ? v.play() : v.pause(); } return osd($('#now').textContent, isLive ? epgNow : (v.paused ? 'Pause' : 'Lecture')); }
    if (k === KEY.YELLOW && currentItem) return toggleFav(currentItem);
    return;
  }

  if (k === KEY.CH_UP || k === KEY.CH_DOWN) { e.preventDefault(); if (current) zap(k === KEY.CH_UP ? -1 : 1); return; }
  if (k === KEY.YELLOW && el && el.dataset && el.dataset.n !== undefined) return toggleFav(shown[+el.dataset.n], el);

  const dirs = { 37:'left', 38:'up', 39:'right', 40:'down' };
  if (dirs[k]) {
    if (inInput && (k === KEY.LEFT || k === KEY.RIGHT)) {
      const len = el.value.length, pos = el.selectionStart;
      if ((k === KEY.LEFT && pos > 0) || (k === KEY.RIGHT && pos < len)) return;  // déplacer le curseur
    }
    e.preventDefault(); move(dirs[k]); return;
  }
  if (k === KEY.OK && el && !inInput && el.tagName !== 'BUTTON' && el !== document.body) { e.preventDefault(); el.click(); }
});

/* ---------- Démarrage ---------- */
renderProfiles();
focusFirst('#login');
