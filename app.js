/* Osaka Smart Map v2
   - 데이터는 이 기기의 IndexedDB에 먼저 저장되고, 로그인하면 Supabase와 동기화됩니다.
   - 저장 형식이 바뀌어도 기존 데이터를 버리지 않도록 SCHEMA 버전과 migrate()로 변환합니다. */
(() => {
'use strict';
const APP_VERSION = '2.4.1';
const SCHEMA = 2;
const CFG = window.OSM_CONFIG || {};
const CLOUD_READY = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);

// ---------- 카테고리 ----------
const IC = {
  P: '<svg viewBox="0 0 24 24"><path d="M6 3h7a6 6 0 010 12H9v6H6zm3 3v6h4a3 3 0 000-6z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  shoe: '<svg viewBox="0 0 24 24"><path d="M2 16v-5l4-1 3 3 4-1 3 2 5 1a1 1 0 011 1v3H2zm0 3h21v2H2z"/></svg>',
  card: '<svg viewBox="0 0 24 24"><path d="M7 2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2zm5 6l-3 4 3 4 3-4z"/></svg>',
  yen: '<svg viewBox="0 0 24 24"><path d="M5 3h3l4 7 4-7h3l-5 8h4v2h-5v2h5v2h-5v4h-2v-4H6v-2h5v-2H6v-2h4z"/></svg>',
  tag: '<svg viewBox="0 0 24 24"><path d="M2 12V3h9l11 11-9 9zm5-7a2 2 0 100 4 2 2 0 000-4z"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 3h3l3 11h10l3-8H8M9 18a2 2 0 100 4 2 2 0 000-4zm9 0a2 2 0 100 4 2 2 0 000-4z"/></svg>',
  fork: '<svg viewBox="0 0 24 24"><path d="M6 2h2v7a2 2 0 01-1 1.73V22H5V10.73A2 2 0 014 9V2h2v6h0zm10 0c3 0 4 4 4 8h-3v12h-2V2z"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M12 2l3 6h6l-5 4 2 7-6-4-6 4 2-7-5-4h6z"/></svg>',
  plane: '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
};
const CATS = [
  {id:'park_free',   ko:'무료 주차장',          c:'#16a34a', i:'P'},
  {id:'park_buy',    ko:'구매 조건부 무료 주차', c:'#0d9488', i:'P'},
  {id:'park_member', ko:'회원 혜택 무료 주차',  c:'#0891b2', i:'P'},
  {id:'park_cheap',  ko:'저렴한 유료 주차장',   c:'#2563eb', i:'P'},
  {id:'ev_free',     ko:'무료 EV 충전소',       c:'#65a30d', i:'bolt', ev:1},
  {id:'ev_paid',     ko:'유료 급속·완속 충전소', c:'#ca8a04', i:'bolt', ev:1},
  {id:'sneaker',     ko:'스니커즈 매장',        c:'#7c3aed', i:'shoe'},
  {id:'tcg',         ko:'트레이딩카드 매장',     c:'#db2777', i:'card'},
  {id:'buyback',     ko:'리셀 상품 매입처',      c:'#be123c', i:'yen'},
  {id:'outlet',      ko:'아울렛·할인 매장',      c:'#ea580c', i:'tag'},
  {id:'super',       ko:'슈퍼마켓',             c:'#4d7c0f', i:'cart'},
  {id:'food',        ko:'맛집·카페',            c:'#b45309', i:'fork'},
  {id:'sight',       ko:'관광지',               c:'#0369a1', i:'cam'},
  {id:'transport',   ko:'공항·교통시설',         c:'#475569', i:'plane'},
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
// 필터 칩은 큰 묶음으로 (자주 쓰는 '무료 충전'을 맨 앞에)
const GROUPS = [
  {id:'evfree', ko:'무료 충전', i:'bolt', c:'#65a30d', cats:['ev_free']},
  {id:'park',   ko:'주차',     i:'P',    c:'#0891b2', cats:['park_free','park_buy','park_member','park_cheap']},
  {id:'ev',     ko:'충전 전체', i:'bolt', c:'#ca8a04', cats:['ev_free','ev_paid']},
  {id:'shop',   ko:'쇼핑·매입', i:'tag',  c:'#7c3aed', cats:['sneaker','tcg','buyback','outlet','super']},
  {id:'food',   ko:'맛집·카페', i:'fork', c:'#b45309', cats:['food']},
  {id:'trip',   ko:'관광·교통', i:'cam',  c:'#0369a1', cats:['sight','transport']},
];
const GROUP = Object.fromEntries(GROUPS.map(g => [g.id, g]));
const BASE_DEFAULT = {name:'아베노구청 부근', lat:34.6395, lng:135.5180, approx:true};
const VSTATUS = {verified:'확인됨', user:'사용자 제공·미검증', unverified:'미확인'};

// 사용자 제공 초기 데이터 = 실제 사용자 데이터 (공식 출처 미검증). updated:0 이라 클라우드의 삭제·수정이 항상 우선.
const SEED = [
  {id:'seed-yamada-namba', origin:'user', cat:'park_member', nameJa:'ヤマダデンキ LABI1 LIFE SELECT なんば', nameKo:'난바 야마다덴키',
   lat:34.6600, lng:135.5013, address:'大阪府大阪市浪速区難波中2-11-35', hours:'', url:'', phone:'',
   memo:'좌표는 대략 위치입니다. 편집에서 정확한 입구 위치로 옮겨 주세요.',
   parking:{freeMin:30, memberFreeMin:120, memberName:'ヤマダ 회원', unitMin:null, unitPrice:null, dayMax:null, tiers:[], note:'기본 30분, 회원 2시간 무료 (사용자 제공 정보)'},
   charging:null,
   verify:{status:'user', date:'', source:'사용자 제공', note:'2026-12-16 웹 검색에서 공식 출처로 확인하지 못함. 방문해 확인한 뒤 [오늘 확인함]을 눌러 주세요.'}},
  {id:'seed-links-umeda', origin:'user', cat:'ev_free', nameJa:'LINKS UMEDA（リンクス梅田）', nameKo:'링크스 우메다',
   lat:34.7047, lng:135.4963, address:'大阪府大阪市北区大深町1-1', hours:'', url:'', phone:'',
   memo:'좌표는 대략 위치입니다. 편집에서 정확한 주차장 입구 위치로 옮겨 주세요.',
   parking:null,
   charging:{type:'普通', kw:8, priceType:'memberFree', price:null, conditions:'회원 무료 충전 (사용자 제공 정보)', connectors:''},
   verify:{status:'user', date:'', source:'사용자 제공', note:'2026-12-16 웹 검색에서 공식 출처로 확인하지 못함. 방문해 확인한 뒤 [오늘 확인함]을 눌러 주세요.'}},
];
// 가상(샘플) 데이터: 기능 체험용. 실존 장소가 아니며 동기화되지 않음. 메뉴에서 일괄 삭제 가능.
const SAMPLES = [
  {id:'sample-park-a', cat:'park_buy', nameJa:'【가상】샘플 주차장 A', nameKo:'기능 체험용 가상 장소', lat:34.6455, lng:135.5135,
   memo:'실존하지 않는 가상 데이터입니다. 구매 금액별 무료 시간 계산을 체험해 보세요.',
   parking:{freeMin:30, memberFreeMin:null, memberName:'', unitMin:30, unitPrice:300, dayMax:1500, tiers:[{amount:3000, min:60},{amount:10000, min:180}], note:'가상 요금'}},
  {id:'sample-ev-b', cat:'ev_paid', nameJa:'【가상】샘플 급속 충전소 B', nameKo:'기능 체험용 가상 장소', lat:34.6290, lng:135.5040,
   memo:'실존하지 않는 가상 데이터입니다. 충전비 계산을 체험해 보세요.',
   parking:{freeMin:0, memberFreeMin:null, memberName:'', unitMin:60, unitPrice:200, dayMax:null, tiers:[], note:'가상 요금'},
   charging:{type:'急速', kw:50, priceType:'perMin', price:55, conditions:'가상 조건', connectors:'CHAdeMO (가상)'}},
  {id:'sample-tcg-c', cat:'tcg', nameJa:'【가상】샘플 카드숍 C', nameKo:'기능 체험용 가상 장소', lat:34.6620, lng:135.5060,
   memo:'실존하지 않는 가상 데이터입니다. 경로 추천에 담아 보세요.', parking:null, charging:null},
].map(s => ({origin:'sample', address:'', hours:'', url:'', phone:'', charging:null, verify:{status:'unverified', date:'', source:'가상 데이터', note:''}, ...s}));

// ---------- 유틸 ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const daysSince = s => { if (!s) return Infinity; const [y,m,d] = s.split('-').map(Number); return Math.floor((new Date() - new Date(y, m-1, d)) / 864e5); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const yen = n => n == null ? '정보 없음' : '¥' + Math.round(n).toLocaleString('ja-JP');
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
const clone = o => JSON.parse(JSON.stringify(o));
const km = (a, b) => { const R = 6371, r = Math.PI/180, dLa = (b.lat-a.lat)*r, dLo = (b.lng-a.lng)*r;
  const h = Math.sin(dLa/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLo/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
const fmtKm = d => d == null ? '' : d < 1 ? Math.round(d*1000) + 'm' : d.toFixed(1) + 'km';
const fmtTime = t => t ? new Date(t).toLocaleString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}) : '—';
function toast(t, ms) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), ms || 2600); }
// 확인 버튼: 첫 탭에 문구가 바뀌고 두 번째 탭에 실행 (브라우저 confirm 대화상자 대신)
function twoTap(b, label) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.dataset.old = b.textContent; b.textContent = label || '한 번 더 누르면 실행'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = b.dataset.old; } }, 4000); return false; }

// ---------- IndexedDB (버전이 올라가도 기존 저장소를 지우지 않음) ----------
const DB = {
  db: null,
  open() { return new Promise((res, rej) => { const r = indexedDB.open('osaka-smart-map', 2);
    r.onupgradeneeded = e => { const d = r.result; const old = e.oldVersion;
      if (old < 1) { d.createObjectStore('places', {keyPath:'id'}); d.createObjectStore('photos', {keyPath:'id'}); d.createObjectStore('meta', {keyPath:'k'}); }
      if (old < 2) { if (!d.objectStoreNames.contains('snapshots')) d.createObjectStore('snapshots', {keyPath:'day'}); }
      // 이후 버전: if (old < 3) { ... } 처럼 추가만 함
    };
    r.onblocked = () => toast('다른 탭에서 앱이 열려 있어요. 다른 탭을 닫아 주세요.', 6000);
    r.onsuccess = () => { this.db = r.result; this.db.onversionchange = () => { this.db.close(); toast('앱이 업데이트됐어요. 새로고침해 주세요.', 8000); }; res(); }; r.onerror = () => rej(r.error); }); },
  tx(store, mode, fn) { return new Promise((res, rej) => { const t = this.db.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); },
  all(store) { return this.tx(store, 'readonly', s => s.getAll()); },
  get(store, k) { return this.tx(store, 'readonly', s => s.get(k)); },
  put(store, v) { return this.tx(store, 'readwrite', s => s.put(v)); },
  del(store, k) { return this.tx(store, 'readwrite', s => s.delete(k)); },
  clear(store) { return this.tx(store, 'readwrite', s => s.clear()); },
};
async function getMeta(k, d) { try { const r = await DB.get('meta', k); return r ? r.v : d; } catch { return d; } }
async function setMeta(k, v) { try { await DB.put('meta', {k, v}); } catch {} }

// ---------- 데이터 변환 (구버전 → 현재) ----------
function migrate(p) {
  const v = p.schema || 1;
  if (v < 2) { // v1: origin·sample·deleted 필드 없음
    p.origin = p.origin || (String(p.id).startsWith('sample-') ? 'sample' : 'user');
    p.deleted = !!p.deleted; p.photos = p.photos || []; p.visits = p.visits || []; p.fav = !!p.fav;
    if (p.updated == null) p.updated = p.created || Date.now();
  }
  // if (v < 3) { ... } 앞으로의 변환은 여기에 추가
  p.schema = SCHEMA; return p;
}

// ---------- 상태 ----------
const S = { places: [], group: null, favOnly: false, q: '', me: null, sel: new Set(), view: 'map', adding: null,
  settings: {tiles:'clean', labelLang:'ja', navApp:'yahoo', base: BASE_DEFAULT, carMaxKw:null, staleDays:90, mapV:2}, user: null, sync: {state:'off', last:null, err:''} };
const live = () => S.places.filter(p => !p.deleted);

async function save(p, {silent} = {}) {
  p.updated = Date.now(); p.schema = SCHEMA;
  if (p.origin !== 'sample') p._dirty = true;
  await DB.put('places', p);
  if (!silent) scheduleSync();
}

// ---------- 지도 ----------
// 기본은 OpenFreeMap 벡터 지도(무료·키 없음, WebGL로 선명하고 부드럽게 그림). WebGL이 안 되면 국토지리원 이미지 지도로 대체.
const map = L.map('map', {zoomControl:false, doubleClickZoom:false, zoomSnap:0.25, zoomDelta:0.5, wheelPxPerZoomLevel:100}).setView([34.6389, 135.5160], 12);
L.control.scale({imperial:false, position:'bottomleft', maxWidth:90}).addTo(map);
const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const GSI = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
const STYLES = {
  clean:  {ko:'깔끔(기본)', url:'https://tiles.openfreemap.org/styles/positron'},
  color:  {ko:'컬러',       url:'https://tiles.openfreemap.org/styles/liberty'},
  bright: {ko:'선명',       url:'https://tiles.openfreemap.org/styles/bright'},
  dark:   {ko:'다크',       url:'https://tiles.openfreemap.org/styles/dark'},
  gsi:    {ko:'국토지리원(이미지)', raster:'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png'},
};
const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(window.maplibregl && L.maplibreGL && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; } })();
let tileLayer = null;
// 지도 글자를 일본어(name:ja) 또는 한국어(name:ko)로. 없으면 현지 이름(name).
function applyLabels(gl) {
  const lang = S.settings.labelLang === 'ko' ? 'name:ko' : 'name:ja';
  const expr = ['coalesce', ['get', lang], ['get', 'name:ja'], ['get', 'name']];
  for (const ly of gl.getStyle()?.layers || []) {
    if (ly.type !== 'symbol') continue;
    const tf = gl.getLayoutProperty(ly.id, 'text-field');
    if (tf && /"name/.test(JSON.stringify(tf))) { try { gl.setLayoutProperty(ly.id, 'text-field', expr); } catch {} }
  }
}
function setTiles(k) {
  if (!STYLES[k] || (!hasGL && !STYLES[k].raster)) k = hasGL ? 'clean' : 'gsi';
  if (tileLayer) map.removeLayer(tileLayer);
  const st = STYLES[k];
  if (st.raster) { tileLayer = L.tileLayer(st.raster, {maxZoom:20, maxNativeZoom:18, attribution:GSI}).addTo(map); }
  else {
    tileLayer = L.maplibreGL({style: st.url, attribution: OFM_ATTR, localIdeographFontFamily: "'Hiragino Sans','Hiragino Kaku Gothic ProN','Apple SD Gothic Neo','Noto Sans JP','Noto Sans KR','Meiryo','Malgun Gothic',sans-serif"}).addTo(map);
    const gl = tileLayer.getMaplibreMap();
    const fix = () => applyLabels(gl);
    gl.on('style.load', fix); if (gl.isStyleLoaded()) fix();
    gl.on('error', e => { if (!setTiles.warned && /Failed to fetch|NetworkError|404/.test(String(e?.error?.message || ''))) { setTiles.warned = true; toast('지도를 불러오지 못했어요. 메뉴 > 지도 스타일에서 국토지리원으로 바꿔 보세요.', 5000); } });
  }
  document.documentElement.dataset.mapStyle = k;
  return k;
}
const layer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);
let meMarker = null;
function pinIcon(p) {
  const c = CAT[p.cat] || CATS[0];
  return L.divIcon({className:'', iconSize:[34,34], iconAnchor:[4,34],
    html:`<div class="pin${p.fav?' fav':''}${S.sel.has(p.id)?' sel':''}${p.origin==='sample'?' sample':''}" style="background:${c.c}">${IC[c.i]}</div>`});
}

// ---------- 필터 ----------
function visible() {
  const q = S.q.trim().toLowerCase();
  const cats = S.group ? GROUP[S.group].cats : null;
  return live().filter(p => (!cats || cats.includes(p.cat)) && (!S.favOnly || p.fav) &&
    (!q || [p.nameJa, p.nameKo, p.address, p.memo, CAT[p.cat]?.ko].join(' ').toLowerCase().includes(q)));
}
const refPt = () => S.me || S.settings.base || BASE_DEFAULT;
const refName = () => S.me ? '현재 위치' : (S.settings.base || BASE_DEFAULT).name;
function withDist(list) { return list.map(p => ({p, d: km(refPt(), p)})).sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || a.p.nameJa.localeCompare(b.p.nameJa, 'ja')); }
const originTag = p => p.origin === 'sample' ? '<span class="tag v-sample">가상 데이터</span>' : p.origin === 'shared' ? '<span class="tag v-shared">공유받음</span>' : '';

function renderChips() {
  $('#chips').innerHTML = `<button class="chip ${!S.group && !S.favOnly ? 'on' : ''}" data-k="all">전체</button>` +
    GROUPS.map(g => `<button class="chip ${S.group === g.id ? 'on' : ''}" data-k="${g.id}" style="${S.group === g.id ? '' : `color:${g.c}`}">${IC[g.i]}<span style="color:var(--ink)">${g.ko}</span></button>`).join('') +
    `<button class="chip ${S.favOnly ? 'on' : ''}" data-k="fav">★ 즐겨찾기</button>`;
}
$('#chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; const k = b.dataset.k;
  if (k === 'all') { S.group = null; S.favOnly = false; }
  else if (k === 'fav') S.favOnly = !S.favOnly;
  else S.group = S.group === k ? null : k;
  renderAll();
});
$('#q').addEventListener('input', e => { S.q = e.target.value; renderAll(); });

function renderMarkers() { layer.clearLayers(); for (const p of visible()) L.marker([p.lat, p.lng], {icon: pinIcon(p), title: p.nameJa}).on('click', () => openPlace(p.id)).addTo(layer); }
function renderSel() { [...S.sel].forEach(id => { if (!live().some(p => p.id === id)) S.sel.delete(id); }); $('#selCount').innerHTML = S.sel.size ? ` <span class="badge">${S.sel.size}</span>` : ''; }
function renderStatus() {
  const n = live().filter(p => p.origin === 'sample').length;
  const st = S.sync.state, el = $('#syncDot');
  el.className = 'sdot ' + (st === 'ok' ? 'ok' : st === 'busy' ? 'busy' : st === 'err' ? 'err' : 'off');
  el.title = {ok:'동기화됨', busy:'동기화 중', err:'동기화 오류', off: S.user ? '대기' : '로그인 안 됨 (이 기기에만 저장)'}[st];
  $('#sampleBar').style.display = n ? 'flex' : 'none'; $('#sampleN').textContent = n;
}
const isFree = p => p.cat === 'ev_free' || p.cat === 'park_free' || ['free','memberFree'].includes(p.charging?.priceType);
const PIN_SVG = '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z"/></svg>';
function renderCar() {
  const rows = withDist(visible());
  $('#baseBtn').innerHTML = `${PIN_SVG}${esc(refName())} 기준`;
  $('#carAll').textContent = `${S.group ? GROUP[S.group].ko + ' ' : '저장한 장소 '}${rows.length}곳 · 거리순 ›`;
  $('#carRow').innerHTML = rows.slice(0, 12).map(({p, d}) => { const c = CAT[p.cat] || CATS[0];
    return `<button class="card" data-id="${esc(p.id)}"><div class="dot" style="background:${c.c}">${IC[c.i]}</div><div style="min-width:0"><b>${esc(p.nameJa)}</b><span>${isFree(p) ? '<i class="free">무료</i>' : ''}${esc(c.ko)}${p.origin === 'sample' ? ' · 가상' : ''}</span></div><div class="km">${fmtKm(d)}</div></button>`; }).join('')
    || '<div class="card" style="width:auto"><span>이 조건의 장소가 없어요. + 버튼으로 추가하세요.</span></div>';
  updateCarVis();
}
function updateCarVis() { document.body.classList.toggle('nocar', sheet.classList.contains('open') || !!S.adding); }
$('#carRow').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (!c) return; const p = live().find(x => x.id === c.dataset.id); if (p) { map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); openPlace(p.id); } });
$('#carAll').onclick = () => openList();
$('#baseBtn').onclick = () => openBase();
function openBase() {
  const b = S.settings.base || BASE_DEFAULT;
  openSheet('<h2>거리 기준 위치</h2><div class="sub">위치 권한 없이도 이 지점에서 가까운 순으로 정렬해요</div>', `
    <dl class="kv"><dt>지금 기준</dt><dd>${esc(refName())}${S.me ? ' (위치 켜짐)' : b.approx ? ' (대략적 위치)' : ''}</dd></dl>
    <div class="btns" style="margin-top:12px"><button class="btn pri" id="bCenter">지금 지도 가운데를 기준으로</button>${S.me ? '<button class="btn" id="bMe">현재 위치를 기준으로 저장</button>' : ''}<button class="btn" id="bReset">기본값 (아베노구청 부근)</button></div>
    <label class="f" for="bName">기준 이름</label><input id="bName" value="${esc(b.name)}" placeholder="예: 집, 회사">
    <p class="note">현재 위치를 켜면(오른쪽 위치 버튼) 그동안은 현재 위치가 기준이 돼요.</p>`);
  const setB = async v => { S.settings.base = v; await setMeta('settings', S.settings); renderAll(); openBase(); toast('기준 위치를 바꿨어요'); };
  $('#bCenter').onclick = () => { const c = map.getCenter(); setB({name: $('#bName').value.trim() || '내 기준 위치', lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6)}); };
  if ($('#bMe')) $('#bMe').onclick = () => setB({name: $('#bName').value.trim() || '내 기준 위치', lat: +S.me.lat.toFixed(6), lng: +S.me.lng.toFixed(6)});
  $('#bReset').onclick = () => setB(BASE_DEFAULT);
  $('#bName').onchange = e => { const v = e.target.value.trim(); if (v) setB({...(S.settings.base || BASE_DEFAULT), name: v, approx: false}); };
}
function renderAll() { renderChips(); renderMarkers(); renderSel(); renderStatus(); renderCar(); if (S.view === 'list') openList(); }

// ---------- 시트 ----------
const sheet = $('#sheet');
function openSheet(title, body, full) { $('#shTitle').innerHTML = title; $('#shBody').innerHTML = body; $('#shBody').onclick = null; sheet.classList.add('open'); sheet.classList.toggle('full', !!full); $('#shBody').scrollTop = 0; updateCarVis(); }
function closeSheet() { sheet.classList.remove('open'); setView('map'); updateCarVis(); }
$('#shClose').addEventListener('click', closeSheet);
function setView(v) { S.view = v; ['Map','List','Cost','Route'].forEach(n => $('#t' + n).classList.toggle('on', v === n.toLowerCase())); }

// ---------- 계산 ----------
function freeMinutes(pk, spent, member) {
  if (!pk) return 0;
  let f = num(pk.freeMin) || 0;
  if (member && num(pk.memberFreeMin)) f = Math.max(f, pk.memberFreeMin);
  for (const t of pk.tiers || []) if (spent >= (num(t.amount) ?? Infinity)) f = Math.max(f, num(t.min) || 0);
  return f;
}
function parkingFee(p, stay, spent, member) {
  const pk = p.parking; if (!pk) return {fee:null, free:0, known:false};
  const free = freeMinutes(pk, spent, member);
  const bill = Math.max(0, stay - free);
  if (bill === 0) return {fee:0, free, known:true, bill};
  if (!num(pk.unitMin) || num(pk.unitPrice) == null) return {fee:null, free, known:false, bill};
  let fee = Math.ceil(bill / pk.unitMin) * pk.unitPrice;
  if (num(pk.dayMax) != null) fee = Math.min(fee, pk.dayMax);
  return {fee, free, known:true, bill};
}
function chargeCost(p, minutes, member) {
  const c = p.charging; if (!c || !minutes) return {cost: c ? 0 : null, kwh:0, known: !!c};
  const kw = num(c.kw); const car = num(S.settings.carMaxKw);
  const eff = kw == null ? null : (c.type === '普通' && car ? Math.min(kw, car) : kw);
  const kwh = eff == null ? null : eff * minutes / 60;
  if (c.priceType === 'free' || (c.priceType === 'memberFree' && member)) return {cost:0, kwh, known:true};
  if (c.priceType === 'perMin' && num(c.price) != null) return {cost: c.price * minutes, kwh, known:true};
  if (c.priceType === 'perKwh' && num(c.price) != null && kwh != null) return {cost: c.price * kwh, kwh, known:true};
  if (c.priceType === 'flat' && num(c.price) != null) return {cost: c.price, kwh, known:true};
  return {cost:null, kwh, known:false};
}
function verifyTag(p) {
  if (p.origin === 'sample') return '<span class="tag v-sample">가상 데이터 · 실존하지 않음</span>';
  const v = p.verify || {status:'unverified'};
  const stale = v.status === 'verified' && daysSince(v.date) > (S.settings.staleDays || 90);
  const cls = stale ? 'v-stale' : 'v-' + (v.status || 'unverified');
  const label = stale ? `재확인 필요 (마지막 확인 ${v.date})` : (VSTATUS[v.status] || '미확인') + (v.date ? ` · ${v.date}` : '');
  return `<span class="tag ${cls}">${esc(label)}</span>`;
}

// ---------- 길안내 링크 ----------
const gUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
const aUrl = p => `https://maps.apple.com/?daddr=${p.lat},${p.lng}&dirflg=d&q=${encodeURIComponent(p.nameJa)}`;
// Yahoo!カーナビ 공식 URL 스킴 (앱이 설치돼 있어야 열림). 이름 속 쉼표는 구분자와 겹치므로 공백으로.
const f7 = v => (+v).toFixed(7);
const ynName = p => String(p.nameJa || '').replace(/[,，]/g, ' ').slice(0, 60);
const yUrl = p => `yjcarnavi://navi/select?lat=${f7(p.lat)}&lon=${f7(p.lng)}&name=${encodeURIComponent(ynName(p))}`;
function yMulti(stops) {
  // 한 링크에 출발지 + 경유지 최대 3곳 + 목적지. 넘으면 이전 목적지에서 이어지는 링크로 나눔
  const links = []; const s = stops.slice(); let from = 'current';
  while (s.length) { const chunk = s.splice(0, 4);
    // 공식 예시처럼 쉼표는 그대로 두고 이름만 인코딩
    const pts = [from, ...chunk.map(p => `${f7(p.lat)},${f7(p.lng)},${encodeURIComponent(ynName(p))}`)];
    links.push('yjcarnavi://navi/select?' + pts.map(v => 'point=' + v).join('&'));
    const last = chunk[chunk.length - 1]; from = `${f7(last.lat)},${f7(last.lng)},${encodeURIComponent(ynName(last))}`; }
  return links;
}
const NAVS = {yahoo:{ko:'Yahoo!カーナビ', url:yUrl}, google:{ko:'Google 지도', url:gUrl}, apple:{ko:'Apple 지도', url:aUrl}};
function navButtons(p) {
  const first = NAVS[S.settings.navApp] ? S.settings.navApp : 'yahoo';
  return [first, ...Object.keys(NAVS).filter(k => k !== first)].map((k, i) => `<a class="btn ${i ? '' : 'pri'}" href="${NAVS[k].url(p)}" ${k === 'yahoo' ? '' : 'target="_blank" rel="noopener"'}>${i ? '' : '길안내 · '}${NAVS[k].ko}</a>`).join('');
}

// ---------- 사진 ----------
async function getPhoto(pid) {
  let r = null; try { r = await DB.get('photos', pid); } catch {}
  if (r) return r;
  if (S.user && sb) { // 다른 기기에서 올린 사진은 필요할 때 내려받음
    try { const {data, error} = await sb.storage.from('photos').download(`${S.user.id}/${pid}.jpg`); if (error) throw error;
      const url = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(data); });
      r = {id: pid, data: url, synced: true}; await DB.put('photos', r); return r; } catch {}
  }
  return null;
}

// ---------- 장소 상세 ----------
const priceLabel = c => ({free:'무료', memberFree:'회원 무료' + (c.price != null ? ` (비회원 ${yen(c.price)})` : ''), perMin:`분당 ${yen(c.price)}`, perKwh:`kWh당 ${yen(c.price)}`, flat:`1회 ${yen(c.price)}`}[c.priceType] || '정보 없음');
async function openPlace(id) {
  const p = live().find(x => x.id === id); if (!p) return;
  setView('map');
  const c = CAT[p.cat] || CATS[0]; const d = km(refPt(), p); const pk = p.parking, ch = p.charging;
  const visits = (p.visits || []).map((v, i) => ({...v, i})).sort((a, b) => b.date.localeCompare(a.date));
  const title = `<h2>${esc(p.nameJa)}</h2><div class="sub">${esc(p.nameKo || '')}${p.nameKo ? ' · ' : ''}<span style="color:${c.c}">●</span> ${esc(c.ko)}${d != null ? ' · ' + fmtKm(d) : ''}</div>`;
  const body = `
  ${p.origin === 'sample' ? '<div class="warnbox">이 장소는 기능 체험용 <b>가상 데이터</b>예요. 실제 장소·요금이 아니며 다른 기기로 동기화되지 않아요.</div>' : ''}
  <div class="btns" style="margin-top:8px">
    ${navButtons(p)}
    <button class="btn" data-a="fav">${p.fav ? '★ 즐겨찾기 해제' : '☆ 즐겨찾기'}</button>
    <button class="btn" data-a="sel">${S.sel.has(p.id) ? '✓ 경로·공유에서 빼기' : '+ 경로·공유에 담기'}</button>
  </div>
  <div class="sec"><h3>정보 확인 상태</h3>${verifyTag(p)} ${originTag(p).includes('공유') ? originTag(p) : ''}
    ${p.verify?.source ? `<div class="note">출처: ${esc(p.verify.source)}</div>` : ''}
    ${p.verify?.note ? `<div class="note">${esc(p.verify.note)}</div>` : ''}
    ${p.origin !== 'sample' ? `<div class="btns" style="margin-top:8px"><button class="btn sm" data-a="verify">오늘 확인함 (${today()})</button></div>` : ''}</div>
  ${pk ? `<div class="sec"><h3>주차</h3><dl class="kv">
    <dt>기본 무료</dt><dd>${pk.freeMin ? pk.freeMin + '분' : '없음·미입력'}</dd>
    ${pk.memberFreeMin ? `<dt>회원 무료</dt><dd>${pk.memberFreeMin}분${pk.memberName ? ' (' + esc(pk.memberName) + ')' : ''}</dd>` : ''}
    ${(pk.tiers || []).map(t => `<dt>${yen(t.amount)} 이상 구매</dt><dd>${t.min}분 무료</dd>`).join('')}
    <dt>요금</dt><dd>${pk.unitMin && pk.unitPrice != null ? `${pk.unitMin}분당 ${yen(pk.unitPrice)}` : '정보 없음'}${pk.dayMax != null ? ` · 최대 ${yen(pk.dayMax)}` : ''}</dd>
    ${pk.note ? `<dt>메모</dt><dd>${esc(pk.note)}</dd>` : ''}</dl></div>` : ''}
  ${ch ? `<div class="sec"><h3>EV 충전</h3><dl class="kv">
    <dt>종류</dt><dd>${ch.type === '急速' ? '급속(急速)' : '완속(普通)'}${ch.connectors ? ' · ' + esc(ch.connectors) : ''}</dd>
    <dt>출력</dt><dd>${ch.kw != null ? esc(ch.kw) + 'kW' : '정보 없음'}</dd>
    <dt>요금</dt><dd>${esc(priceLabel(ch))}</dd>
    ${ch.conditions ? `<dt>조건</dt><dd>${esc(ch.conditions)}</dd>` : ''}</dl></div>` : ''}
  ${(pk || ch) ? `<div class="sec"><h3>이번 방문 비용 계산</h3>
    <div class="grid2"><div><label class="f" for="cStay">머무는 시간(분)</label><input id="cStay" type="number" inputmode="numeric" value="90"></div>
    <div><label class="f" for="cSpent">구매 금액(엔)</label><input id="cSpent" type="number" inputmode="numeric" value="0"></div>
    ${ch ? `<div><label class="f" for="cChg">충전 시간(분)</label><input id="cChg" type="number" inputmode="numeric" value="60"></div>` : ''}
    <label class="chk"><input id="cMem" type="checkbox" checked> 회원으로 이용</label></div>
    <div id="cOut" style="margin-top:10px"></div></div>` : ''}
  <div class="sec"><h3>기본 정보</h3><dl class="kv">
    <dt>주소</dt><dd>${esc(p.address) || '—'}</dd>
    <dt>영업시간</dt><dd>${esc(p.hours) || '—'}</dd>
    <dt>전화</dt><dd>${esc(p.phone) || '—'}</dd>
    <dt>홈페이지</dt><dd>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a>` : '—'}</dd>
    <dt>좌표</dt><dd>${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</dd>
    ${p.memo ? `<dt>메모</dt><dd>${esc(p.memo)}</dd>` : ''}</dl></div>
  <div class="sec"><h3>사진 (${(p.photos || []).length})</h3><div class="photos" id="phWrap">${(p.photos || []).length ? '<span class="note">불러오는 중…</span>' : '<span class="note">사진 없음</span>'}</div>
    <div class="btns" style="margin-top:8px"><button class="btn sm" data-a="photo">사진 추가</button>${(p.photos || []).length ? '<button class="btn sm" data-a="photoclear">사진 모두 삭제</button>' : ''}</div></div>
  <div class="sec"><h3>방문 이력 (${visits.length})</h3>
    ${visits.map(v => `<div class="row"><div class="t"><b>${esc(v.date)}</b><span>${v.stay ? esc(v.stay) + '분 · ' : ''}구매 ${yen(v.spent || 0)} · 주차 ${yen(v.parking || 0)} · 충전 ${yen(v.charge || 0)}${v.note ? ' · ' + esc(v.note) : ''}</span></div><button class="btn sm" data-a="vdel" data-i="${v.i}">삭제</button></div>`).join('') || '<span class="note">아직 없음</span>'}
    <div class="btns" style="margin-top:8px"><button class="btn sm" data-a="visit">방문 기록 추가</button></div></div>
  <div class="btns"><button class="btn" data-a="edit">편집</button><button class="btn danger" data-a="del">삭제</button></div>
  <p class="note">마지막 수정: ${p.updated ? new Date(p.updated).toLocaleString('ko-KR') : '—'}${p._dirty && S.user ? ' · 동기화 대기' : ''}</p>`;
  openSheet(title, body);
  (async () => { if (!(p.photos || []).length) return; const out = [];
    for (const pid of p.photos) { const r = await getPhoto(pid); out.push(r ? `<img src="${r.data}" alt="${esc(p.nameJa)} 사진">` : '<span class="note">사진을 불러오지 못했어요 (오프라인·다른 기기 미동기화)</span>'); }
    const w = $('#phWrap'); if (w) w.innerHTML = out.join(''); })();
  const calc = () => {
    if (!$('#cStay')) return;
    const stay = +$('#cStay').value || 0, spent = +$('#cSpent').value || 0, mm = $('#cMem').checked, cm = $('#cChg') ? +$('#cChg').value || 0 : 0;
    const pf = parkingFee(p, stay, spent, mm), cc = chargeCost(p, cm, mm);
    const total = (pf.fee == null && pk) || (cc.cost == null && ch && cm) ? null : (pf.fee || 0) + (cc.cost || 0);
    $('#cOut').innerHTML = `<dl class="kv">
      ${pk ? `<dt>무료 시간</dt><dd>${pf.free}분</dd><dt>주차비</dt><dd>${pf.fee == null ? `요금 정보 없음 (유료 구간 ${pf.bill}분)` : yen(pf.fee)}</dd>` : ''}
      ${ch ? `<dt>충전량</dt><dd>${cc.kwh != null ? '약 ' + cc.kwh.toFixed(1) + 'kWh' : '출력 정보 없음'}</dd><dt>충전비</dt><dd>${cc.cost == null ? '요금 정보 없음' : yen(cc.cost)}</dd>` : ''}
      </dl><div class="big" style="margin-top:6px">합계 ${total == null ? '계산 불가 (정보 부족)' : yen(total)}</div>
      <p class="note">입력된 정보로만 계산해요. 미검증 정보는 실제와 다를 수 있어요.</p>`;
  };
  ['cStay','cSpent','cChg','cMem'].forEach(i => $('#' + i)?.addEventListener('input', calc)); calc();
  $('#shBody').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'fav') { p.fav = !p.fav; await save(p); renderMarkers(); openPlace(p.id); }
    if (a === 'sel') { S.sel.has(p.id) ? S.sel.delete(p.id) : S.sel.add(p.id); renderMarkers(); renderSel(); openPlace(p.id); }
    if (a === 'verify') { p.verify = {...(p.verify || {}), status:'verified', date: today(), source: (!p.verify?.source || p.verify.source === '사용자 제공') ? '직접 확인' : p.verify.source, note:''}; await save(p); openPlace(p.id); toast('오늘 날짜로 확인 표시했어요'); }
    if (a === 'edit') openEdit(p);
    if (a === 'del' && twoTap(b, '한 번 더 누르면 삭제')) { await removePlace(p); closeSheet(); toast('삭제했어요'); }
    if (a === 'photo') { photoTarget = p; $('#filePhoto').click(); }
    if (a === 'photoclear' && twoTap(b, '한 번 더 누르면 사진 삭제')) { await dropPhotos(p.photos || []); p.photos = []; await save(p); openPlace(p.id); }
    if (a === 'visit') openVisit(p);
    if (a === 'vdel' && twoTap(b, '삭제 확인')) { p.visits.splice(+b.dataset.i, 1); await save(p); openPlace(p.id); }
  };
}
async function dropPhotos(ids) {
  for (const pid of ids) { try { await DB.del('photos', pid); } catch {} }
  const q = await getMeta('photoDeletes', []); await setMeta('photoDeletes', [...new Set([...q, ...ids])]);
}
async function removePlace(p) {
  // 동기화를 위해 '삭제됨' 표시를 남김 (내용은 비움)
  await dropPhotos(p.photos || []);
  S.sel.delete(p.id);
  if (p.origin === 'sample') { S.places = S.places.filter(x => x !== p); await DB.del('places', p.id); }
  else { const t = {id: p.id, origin: p.origin, deleted: true, schema: SCHEMA}; Object.keys(p).forEach(k => delete p[k]); Object.assign(p, t); await save(p); }
  renderAll();
}

// ---------- 방문 기록 ----------
function openVisit(p) {
  openSheet(`<h2>방문 기록</h2><div class="sub">${esc(p.nameJa)}</div>`, `
  <div class="grid2"><div><label class="f" for="vDate">날짜</label><input id="vDate" type="date" value="${today()}"></div>
  <div><label class="f" for="vStay">머문 시간(분)</label><input id="vStay" type="number" inputmode="numeric"></div>
  <div><label class="f" for="vSpent">구매 금액(엔)</label><input id="vSpent" type="number" inputmode="numeric"></div>
  <div><label class="f" for="vPark">실제 주차비(엔)</label><input id="vPark" type="number" inputmode="numeric"></div>
  <div><label class="f" for="vChg">실제 충전비(엔)</label><input id="vChg" type="number" inputmode="numeric"></div></div>
  <label class="f" for="vNote">메모</label><textarea id="vNote" placeholder="예: 회원 2시간 무료 적용됨"></textarea>
  <div class="btns" style="margin-top:12px"><button class="btn pri" id="vSave">저장</button><button class="btn" id="vBack">취소</button></div>`);
  $('#vBack').onclick = () => openPlace(p.id);
  $('#vSave').onclick = async () => { p.visits = p.visits || []; p.visits.push({date: $('#vDate').value || today(), stay: num($('#vStay').value), spent: num($('#vSpent').value), parking: num($('#vPark').value), charge: num($('#vChg').value), note: $('#vNote').value.trim()}); await save(p); toast('방문 기록을 저장했어요'); openPlace(p.id); };
}

// ---------- 사진 추가 ----------
let photoTarget = null;
$('#filePhoto').addEventListener('change', async e => {
  const p = photoTarget; if (!p) return;
  for (const f of e.target.files) {
    try { const data = await shrink(f, 1200); const id = uid(); await DB.put('photos', {id, data, synced: false}); p.photos = [...(p.photos || []), id]; }
    catch { toast('사진을 불러오지 못했어요 (HEIC 등은 사진 앱에서 JPEG로 공유해 주세요)'); }
  }
  e.target.value = ''; await save(p); openPlace(p.id);
});
function shrink(file, max) { return new Promise((res, rej) => { const img = new Image(); const url = URL.createObjectURL(file);
  img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width*s); cv.height = Math.round(img.height*s); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', .8)); };
  img.onerror = rej; img.src = url; }); }

// ---------- 편집 ----------
function openEdit(p, isNew) {
  const pk = p.parking || {}, ch = p.charging || {}, v = p.verify || {};
  const hasPk = !!p.parking, hasCh = !!p.charging || !!CAT[p.cat]?.ev;
  openSheet(`<h2>${isNew ? '새 장소' : '장소 편집'}</h2><div class="sub">확인한 정보만 입력하세요. 빈 칸은 '정보 없음'으로 표시돼요.</div>`, `
  ${p.origin === 'sample' ? '<div class="warnbox">가상 데이터를 편집 중이에요. 저장해도 가상 데이터로 남아요.</div>' : ''}
  <label class="f" for="eCat">카테고리</label><select id="eCat">${CATS.map(c => `<option value="${c.id}" ${c.id === p.cat ? 'selected' : ''}>${c.ko}</option>`).join('')}</select>
  <label class="f" for="eJa">장소명 (일본어)</label><input id="eJa" value="${esc(p.nameJa)}" placeholder="例: ヤマダデンキ LABI1 なんば">
  <label class="f" for="eKo">한국어 이름 (선택)</label><input id="eKo" value="${esc(p.nameKo)}">
  <fieldset><legend>위치</legend>
    <div class="grid2"><div><label class="f" for="eLat">위도</label><input id="eLat" inputmode="decimal" value="${p.lat ?? ''}"></div><div><label class="f" for="eLng">경도</label><input id="eLng" inputmode="decimal" value="${p.lng ?? ''}"></div></div>
    <label class="f" for="ePaste">좌표나 Google 지도 링크 붙여넣기</label><input id="ePaste" placeholder="34.66, 135.50 또는 …@34.66,135.50…">
    <label class="f" for="eAddr">주소</label><input id="eAddr" value="${esc(p.address)}">
    <div class="btns" style="margin-top:8px"><button class="btn sm" id="eGeo" type="button">주소로 위치 찾기</button><button class="btn sm" id="ePick" type="button">지도에서 다시 지정</button></div>
    <div id="eGeoOut" class="note"></div></fieldset>
  <div class="grid2"><div><label class="f" for="eHours">영업시간</label><input id="eHours" value="${esc(p.hours)}"></div><div><label class="f" for="ePhone">전화</label><input id="ePhone" inputmode="tel" value="${esc(p.phone)}"></div></div>
  <label class="f" for="eUrl">공식 홈페이지</label><input id="eUrl" inputmode="url" value="${esc(p.url)}" placeholder="https://">
  <label class="f" for="eMemo">메모</label><textarea id="eMemo">${esc(p.memo)}</textarea>
  <fieldset><legend><label class="chk" style="min-height:0"><input type="checkbox" id="ePkOn" ${hasPk ? 'checked' : ''}> 주차 정보</label></legend>
    <div class="grid2"><div><label class="f" for="pFree">기본 무료(분)</label><input id="pFree" type="number" inputmode="numeric" value="${pk.freeMin ?? ''}"></div>
    <div><label class="f" for="pMem">회원 무료(분)</label><input id="pMem" type="number" inputmode="numeric" value="${pk.memberFreeMin ?? ''}"></div></div>
    <label class="f" for="pMemName">회원 종류</label><input id="pMemName" value="${esc(pk.memberName)}" placeholder="예: ヤマダ 회원, 앱 회원">
    <div class="grid2"><div><label class="f" for="pUnit">요금 단위(분)</label><input id="pUnit" type="number" inputmode="numeric" value="${pk.unitMin ?? ''}"></div>
    <div><label class="f" for="pPrice">단위 요금(엔)</label><input id="pPrice" type="number" inputmode="numeric" value="${pk.unitPrice ?? ''}"></div>
    <div><label class="f" for="pMax">최대 요금(엔)</label><input id="pMax" type="number" inputmode="numeric" value="${pk.dayMax ?? ''}"></div></div>
    <div class="f">구매 금액별 무료 시간</div><div id="pTiers"></div><button class="btn sm" type="button" id="pTierAdd" style="margin-top:6px">+ 조건 추가</button>
    <label class="f" for="pNote">주차 메모</label><input id="pNote" value="${esc(pk.note)}"></fieldset>
  <fieldset><legend><label class="chk" style="min-height:0"><input type="checkbox" id="eChOn" ${hasCh ? 'checked' : ''}> EV 충전 정보</label></legend>
    <div class="grid2"><div><label class="f" for="cType">종류</label><select id="cType"><option value="普通" ${ch.type !== '急速' ? 'selected' : ''}>완속(普通)</option><option value="急速" ${ch.type === '急速' ? 'selected' : ''}>급속(急速)</option></select></div>
    <div><label class="f" for="cKw">출력(kW)</label><input id="cKw" inputmode="decimal" value="${ch.kw ?? ''}"></div>
    <div><label class="f" for="cPT">요금 방식</label><select id="cPT">${[['','모름'],['free','무료'],['memberFree','회원 무료'],['perMin','분당'],['perKwh','kWh당'],['flat','1회 고정']].map(([k, t]) => `<option value="${k}" ${(ch.priceType || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><label class="f" for="cPrice">요금(엔)</label><input id="cPrice" inputmode="decimal" value="${ch.price ?? ''}"></div></div>
    <label class="f" for="cConn">커넥터·카드</label><input id="cConn" value="${esc(ch.connectors)}" placeholder="예: CHAdeMO, e-Mobility Power">
    <label class="f" for="cCond">이용 조건</label><input id="cCond" value="${esc(ch.conditions)}"></fieldset>
  ${p.origin !== 'sample' ? `<fieldset><legend>정보 확인</legend>
    <div class="grid2"><div><label class="f" for="vSt">상태</label><select id="vSt">${Object.entries(VSTATUS).map(([k, t]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><label class="f" for="vDt">확인 날짜</label><input id="vDt" type="date" value="${esc(v.date)}"></div></div>
    <label class="f" for="vSrc">출처 (공식 페이지, 현장 안내판 등)</label><input id="vSrc" value="${esc(v.source)}">
    <label class="f" for="vNt">확인 메모</label><input id="vNt" value="${esc(v.note)}"></fieldset>` : ''}
  <div class="btns" style="margin-top:12px"><button class="btn pri" id="eSave">저장</button><button class="btn" id="eBack">취소</button></div>`, true);
  let tiers = (pk.tiers || []).map(t => ({...t}));
  const drawTiers = () => { $('#pTiers').innerHTML = tiers.map((t, i) => `<div class="tier"><input type="number" inputmode="numeric" placeholder="구매 엔 이상" aria-label="구매 금액" value="${t.amount ?? ''}" data-i="${i}" data-k="amount"><input type="number" inputmode="numeric" placeholder="무료 분" aria-label="무료 시간" value="${t.min ?? ''}" data-i="${i}" data-k="min"><button type="button" data-x="${i}" aria-label="조건 삭제">×</button></div>`).join(''); };
  drawTiers();
  $('#pTiers').oninput = e => { const i = e.target.dataset.i; if (i != null) tiers[i][e.target.dataset.k] = num(e.target.value); };
  $('#pTiers').onclick = e => { const x = e.target.dataset.x; if (x != null) { tiers.splice(+x, 1); drawTiers(); } };
  $('#pTierAdd').onclick = () => { tiers.push({amount:null, min:null}); drawTiers(); };
  $('#ePaste').oninput = e => { const m = e.target.value.match(/(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/); if (m) { $('#eLat').value = m[1]; $('#eLng').value = m[2]; toast('좌표를 넣었어요'); } };
  $('#eGeo').onclick = () => geocode($('#eAddr').value || $('#eJa').value);
  const collect = () => {
    const pkOn = $('#ePkOn').checked, chOn = $('#eChOn').checked;
    return {...p, cat: $('#eCat').value, nameJa: $('#eJa').value.trim(), nameKo: $('#eKo').value.trim(), lat: num($('#eLat').value), lng: num($('#eLng').value),
      address: $('#eAddr').value.trim(), hours: $('#eHours').value.trim(), phone: $('#ePhone').value.trim(), url: $('#eUrl').value.trim(), memo: $('#eMemo').value.trim(),
      parking: pkOn ? {freeMin: num($('#pFree').value), memberFreeMin: num($('#pMem').value), memberName: $('#pMemName').value.trim(), unitMin: num($('#pUnit').value), unitPrice: num($('#pPrice').value), dayMax: num($('#pMax').value), tiers: tiers.filter(t => t.amount != null && t.min != null), note: $('#pNote').value.trim()} : null,
      charging: chOn ? {type: $('#cType').value, kw: num($('#cKw').value), priceType: $('#cPT').value, price: num($('#cPrice').value), connectors: $('#cConn').value.trim(), conditions: $('#cCond').value.trim()} : null,
      verify: p.origin === 'sample' ? p.verify : {status: $('#vSt').value, date: $('#vDt').value, source: $('#vSrc').value.trim(), note: $('#vNt').value.trim()}};
  };
  $('#ePick').onclick = () => startAdd({draft: collect(), isNew});
  $('#eBack').onclick = () => isNew ? closeSheet() : openPlace(p.id);
  $('#eSave').onclick = async () => {
    const n = collect();
    if (!n.nameJa) return toast('장소명을 입력하세요');
    if (n.lat == null || n.lng == null || Math.abs(n.lat) > 90 || Math.abs(n.lng) > 180) return toast('위치(위도·경도)를 확인하세요');
    if (n.url && !/^https?:\/\//i.test(n.url)) n.url = 'https://' + n.url;
    let target = S.places.find(x => x.id === p.id);
    if (!target) { target = p; S.places.push(target); }
    Object.assign(target, n);
    await save(target); renderAll(); openPlace(target.id); toast('저장했어요');
  };
}
let lastGeo = 0;
async function geocode(q) {
  const out = $('#eGeoOut'); if (!q) { out.textContent = '주소나 장소명을 먼저 입력하세요'; return; }
  const wait = 1100 - (Date.now() - lastGeo); if (wait > 0) await new Promise(r => setTimeout(r, wait)); lastGeo = Date.now();
  out.textContent = '찾는 중…';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=jp&accept-language=ja&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw 0; const js = await r.json();
    if (!js.length) { out.textContent = '결과가 없어요. 지도에서 직접 지정하거나 Google 지도 좌표를 붙여넣으세요.'; return; }
    out.innerHTML = js.map((x, i) => `<button class="btn sm" type="button" data-g="${i}" style="margin:4px 0;text-align:left">${esc(x.display_name)}</button>`).join('') + '<div>검색: © OpenStreetMap contributors (Nominatim)</div>';
    out.onclick = e => { const i = e.target.closest('[data-g]')?.dataset.g; if (i == null) return; $('#eLat').value = (+js[i].lat).toFixed(6); $('#eLng').value = (+js[i].lon).toFixed(6); out.textContent = '위치를 넣었어요. 저장 후 지도에서 확인하세요.'; };
  } catch { out.textContent = '검색하지 못했어요 (오프라인이거나 검색 서버가 응답하지 않음).'; }
}

// ---------- 장소 추가 ----------
function blank() { return {id: uid(), origin:'user', cat: S.group ? GROUP[S.group].cats[0] : 'ev_free', nameJa:'', nameKo:'', address:'', hours:'', url:'', phone:'', memo:'', parking:null, charging:null, verify:{status:'unverified', date:'', source:'', note:''}, fav:false, photos:[], visits:[], created: Date.now(), deleted:false, schema: SCHEMA}; }
function startAdd(o) { S.adding = o || {draft: blank(), isNew: true}; sheet.classList.remove('open'); $('#addHint').style.display = 'flex'; updateCarVis(); }
$('#btnAdd').onclick = () => openAddMenu();
function openAddMenu() {
  openSheet('<h2>장소 추가</h2>', `<div class="btns" style="flex-direction:column;align-items:stretch">
    <button class="btn pri" id="amEv">${IC.bolt.replace('<svg', '<svg width="18" height="18" fill="currentColor"')} 무료 충전소 빠른 추가 (EneChange 등에서 붙여넣기)</button>
    <button class="btn" id="amMap">지도에서 위치를 탭해서 추가</button>
    ${S.me ? '<button class="btn" id="amHere">현재 위치에 추가</button>' : ''}</div>`);
  $('#amEv').onclick = () => openQuickEv();
  $('#amMap').onclick = () => startAdd();
  if ($('#amHere')) $('#amHere').onclick = () => { startAdd(); placeAt(S.me.lat, S.me.lng); };
}
// EneChange 앱에서 '공유'·복사한 글이나 이름·주소를 붙여넣으면 무료 충전소로 빠르게 등록
function parsePaste(t) {
  const lines = t.split(/\n+/).map(x => x.trim()).filter(Boolean);
  const url = (t.match(/https?:\/\/\S+/) || [''])[0];
  const coord = t.match(/(3\d\.\d{3,})\s*,\s*(13\d\.\d{3,})/);
  const addr = lines.find(l => /(大阪|京都|兵庫|奈良|和歌山|滋賀|〒|[都道府県].+[市区町村])/.test(l) && !/^https?:/.test(l)) || '';
  const name = lines.find(l => !/^https?:/.test(l) && l !== addr && !/^〒/.test(l)) || '';
  const kw = (t.match(/(\d+(?:\.\d+)?)\s*kW/i) || [])[1];
  return {name, addr: addr.replace(/^〒\s?\d{3}-?\d{4}\s*/, ''), url, lat: coord ? +coord[1] : null, lng: coord ? +coord[2] : null, kw: kw ? +kw : null, fast: /急速|CHAdeMO|チャデモ/i.test(t)};
}
function openQuickEv() {
  openSheet('<h2>무료 충전소 빠른 추가</h2><div class="sub">EneChange 앱에서 확인한 내용을 붙여넣거나 입력하세요</div>', `
  <label class="f" for="qPaste">붙여넣기 (이름·주소·링크, 여러 줄 가능)</label><textarea id="qPaste" placeholder="예)\nイオンモール○○\n大阪府大阪市○○区…\nhttps://…"></textarea>
  <label class="f" for="qName">장소명</label><input id="qName">
  <label class="f" for="qAddr">주소</label><input id="qAddr">
  <div class="btns" style="margin-top:8px"><button class="btn sm" id="qGeo" type="button">주소로 위치 찾기</button><button class="btn sm" id="qPick" type="button">지도에서 지정</button></div>
  <div id="qGeoOut" class="note"></div>
  <div class="grid2"><div><label class="f" for="qLat">위도</label><input id="qLat" inputmode="decimal"></div><div><label class="f" for="qLng">경도</label><input id="qLng" inputmode="decimal"></div></div>
  <div class="grid2"><div><label class="f" for="qType">종류</label><select id="qType"><option value="普通">완속(普通)</option><option value="急速">급속(急速)</option></select></div>
  <div><label class="f" for="qKw">출력(kW)</label><input id="qKw" inputmode="decimal"></div></div>
  <label class="f" for="qCond">이용 조건 (예: 買い物客限定, 営業時間内, 要受付)</label><input id="qCond">
  <label class="chk"><input type="checkbox" id="qMem"> 회원·구매 조건이 있는 무료</label>
  <label class="f" for="qUrl">링크 (EneChange 스팟 페이지 등)</label><input id="qUrl" inputmode="url">
  <p class="note">출처는 'EV充電エネチェンジ 앱'과 오늘 날짜(${today()})로 기록돼요. 현장에서 다시 확인하면 [오늘 확인함]으로 갱신하세요.</p>
  <div class="btns" style="margin-top:12px"><button class="btn pri" id="qSave">저장</button><button class="btn" id="qBack">취소</button></div>`, true);
  $('#qPaste').oninput = e => { const r = parsePaste(e.target.value);
    if (r.name) $('#qName').value = r.name; if (r.addr) $('#qAddr').value = r.addr; if (r.url) $('#qUrl').value = r.url;
    if (r.lat) { $('#qLat').value = r.lat; $('#qLng').value = r.lng; } if (r.kw) $('#qKw').value = r.kw; $('#qType').value = r.fast ? '急速' : '普通'; };
  $('#qGeo').onclick = () => geocodeTo($('#qAddr').value || $('#qName').value, '#qGeoOut', '#qLat', '#qLng');
  $('#qBack').onclick = closeSheet;
  const build = () => ({...blank(), cat:'ev_free', nameJa: $('#qName').value.trim(), address: $('#qAddr').value.trim(), url: $('#qUrl').value.trim(),
    lat: num($('#qLat').value), lng: num($('#qLng').value),
    charging: {type: $('#qType').value, kw: num($('#qKw').value), priceType: $('#qMem').checked ? 'memberFree' : 'free', price: null, connectors:'', conditions: $('#qCond').value.trim()},
    verify: {status:'verified', date: today(), source:'EV充電エネチェンジ 앱', note:'앱 정보 기준. 현장 조건은 방문 시 확인'}});
  $('#qPick').onclick = () => startAdd({draft: build(), isNew: true});
  $('#qSave').onclick = async () => { const p = build();
    if (!p.nameJa) return toast('장소명을 입력하세요');
    if (p.lat == null || p.lng == null) return toast('위치를 정해 주세요 (주소로 찾기 또는 지도에서 지정)');
    if (p.url && !/^https?:\/\//i.test(p.url)) p.url = 'https://' + p.url;
    S.places.push(p); await save(p); S.group = 'evfree'; renderAll(); map.setView([p.lat, p.lng], 15); openPlace(p.id); toast('무료 충전소를 저장했어요'); };
}
async function geocodeTo(q, outSel, latSel, lngSel) {
  const out = $(outSel); if (!q) { out.textContent = '주소나 장소명을 먼저 입력하세요'; return; }
  const wait = 1100 - (Date.now() - lastGeo); if (wait > 0) await new Promise(r => setTimeout(r, wait)); lastGeo = Date.now();
  out.textContent = '찾는 중…';
  try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=jp&accept-language=ja&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw 0; const js = await r.json();
    if (!js.length) { out.textContent = '결과가 없어요. 주소를 짧게(번지까지) 하거나 [지도에서 지정]을 쓰세요.'; return; }
    out.innerHTML = js.map((x, i) => `<button class="btn sm" type="button" data-g="${i}" style="margin:4px 0;text-align:left">${esc(x.display_name)}</button>`).join('') + '<div>검색: © OpenStreetMap contributors (Nominatim)</div>';
    out.onclick = e => { const i = e.target.closest('[data-g]')?.dataset.g; if (i == null) return; $(latSel).value = (+js[i].lat).toFixed(6); $(lngSel).value = (+js[i].lon).toFixed(6); out.textContent = '위치를 넣었어요. 저장 후 지도에서 위치를 확인하세요.'; };
  } catch { out.textContent = '검색하지 못했어요 (오프라인이거나 검색 서버 응답 없음).'; }
}
$('#addCancel').onclick = () => { const a = S.adding; S.adding = null; $('#addHint').style.display = 'none'; updateCarVis(); if (a && !a.isNew) openPlace(a.draft.id); };
$('#addHere').onclick = () => { if (!S.me) return toast('먼저 오른쪽 아래 위치 버튼으로 현재 위치를 켜 주세요'); placeAt(S.me.lat, S.me.lng); };
function placeAt(lat, lng) { const a = S.adding; if (!a) return; S.adding = null; $('#addHint').style.display = 'none'; updateCarVis();
  a.draft.lat = +lat.toFixed(6); a.draft.lng = +lng.toFixed(6); openEdit(a.draft, a.isNew); }
map.on('click', e => { if (S.adding) placeAt(e.latlng.lat, e.latlng.lng); });

// ---------- 현재 위치 (버튼을 눌렀을 때만 요청) ----------
$('#btnLoc').onclick = () => {
  if (!navigator.geolocation) return toast('이 브라우저는 위치를 지원하지 않아요');
  toast('위치 확인 중…');
  navigator.geolocation.getCurrentPosition(pos => {
    S.me = {lat: pos.coords.latitude, lng: pos.coords.longitude};
    if (meMarker) meMarker.setLatLng(S.me); else meMarker = L.marker(S.me, {icon: L.divIcon({className:'', html:'<div class="me"></div>', iconSize:[18,18]}), interactive:false}).addTo(map);
    map.setView(S.me, Math.max(map.getZoom(), 14)); toast('현재 위치를 표시했어요'); renderCar(); if (S.view === 'list') openList();
  }, err => toast(err.code === 1 ? '위치 권한이 꺼져 있어요. iPhone 설정 > 개인정보 보호 > 위치 서비스에서 허용할 수 있어요.' : '위치를 가져오지 못했어요', 5000), {enableHighAccuracy:true, timeout:15000, maximumAge:30000});
};

// ---------- 목록 ----------
let nearKm = 0;
function openList() {
  setView('list');
  let rows = withDist(visible()); if (nearKm) rows = rows.filter(r => r.d <= nearKm);
  openSheet(`<h2>목록</h2><div class="sub">${rows.length}곳· ${esc(refName())}에서 가까운 순</div>`, `
  ${true ? `<div class="chips" style="padding-top:0">${[0,1,3,5,10].map(k => `<button class="chip ${nearKm === k ? 'on' : ''}" data-near="${k}">${k ? k + 'km 이내' : '전체 거리'}</button>`).join('')}</div>` : ''}
  ${rows.map(({p, d}) => { const c = CAT[p.cat] || CATS[0]; const st = p.verify?.status;
    return `<div class="row" data-id="${esc(p.id)}" role="button" tabindex="0"><div class="dot" style="background:${c.c}">${IC[c.i]}</div>
    <div class="t"><b>${p.fav ? '★ ' : ''}${esc(p.nameJa)}</b><span>${esc(c.ko)}${p.nameKo ? ' · ' + esc(p.nameKo) : ''}${p.origin !== 'sample' && st !== 'verified' ? ' · ' + esc(VSTATUS[st] || '미확인') : ''}</span> ${originTag(p)}</div>
    <div class="r">${fmtKm(d)}</div></div>`; }).join('') || '<p class="note">조건에 맞는 장소가 없어요. 오른쪽 아래 + 버튼으로 추가하세요.</p>'}`, true);
  $('#shBody').onclick = e => { const n = e.target.closest('[data-near]'); if (n) { nearKm = +n.dataset.near; openList(); return; } const r = e.target.closest('[data-id]'); if (r) { const p = live().find(x => x.id === r.dataset.id); if (p) { map.setView([p.lat, p.lng], 16); openPlace(p.id); } } };
}
$('#tList').onclick = () => S.view === 'list' ? closeSheet() : openList();
$('#tMap').onclick = () => closeSheet();
$('#zIn').onclick = () => map.zoomIn(); $('#zOut').onclick = () => map.zoomOut();

// ---------- 비용 비교 ----------
let cmp = {stay:90, spent:0, member:true, chg:0, scope:'vis'};
function openCost() {
  setView('cost');
  const src = cmp.scope === 'sel' ? live().filter(p => S.sel.has(p.id)) : visible();
  const rows = src.filter(p => p.parking || p.charging).map(p => {
    const pf = parkingFee(p, cmp.stay, cmp.spent, cmp.member), cc = chargeCost(p, cmp.chg, cmp.member);
    const unknown = (p.parking && pf.fee == null) || (p.charging && cmp.chg && cc.cost == null) || (!p.charging && cmp.chg > 0);
    return {p, pf, cc, total: unknown ? null : (pf.fee || 0) + (cc.cost || 0), d: km(refPt(), p)};
  }).sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity) || (a.d ?? 0) - (b.d ?? 0));
  const maxT = Math.max(1, ...rows.map(r => r.total || 0));
  openSheet(`<h2>방문 비용 비교</h2><div class="sub">주차비 + 충전비 합계, 싼 순</div>`, `
  <div class="grid2"><div><label class="f" for="kStay">머무는 시간(분)</label><input id="kStay" type="number" inputmode="numeric" value="${cmp.stay}"></div>
  <div><label class="f" for="kSpent">구매 금액(엔)</label><input id="kSpent" type="number" inputmode="numeric" value="${cmp.spent}"></div>
  <div><label class="f" for="kChg">충전 시간(분)</label><input id="kChg" type="number" inputmode="numeric" value="${cmp.chg}"></div>
  <label class="chk"><input id="kMem" type="checkbox" ${cmp.member ? 'checked' : ''}> 회원으로 이용</label></div>
  <div class="chips"><button class="chip ${cmp.scope === 'vis' ? 'on' : ''}" data-s="vis">현재 필터의 장소</button><button class="chip ${cmp.scope === 'sel' ? 'on' : ''}" data-s="sel">담은 장소만 (${S.sel.size})</button></div>
  ${cmp.chg > 0 ? '<p class="note">충전 시간을 넣으면 충전기가 없는 곳은 \'계산 불가\'로 표시돼요.</p>' : ''}
  <div class="bars">${rows.map(r => `<div class="row" data-id="${esc(r.p.id)}" role="button" tabindex="0"><div class="t"><b>${esc(r.p.nameJa)}</b>
    <span>주차 ${r.p.parking ? yen(r.pf.fee) : '—'} · 충전 ${r.p.charging ? yen(r.cc.cost) : '—'}${r.d != null ? ' · ' + fmtKm(r.d) : ''}${r.p.origin === 'sample' ? ' · 가상' : r.p.verify?.status !== 'verified' ? ' · 미검증' : ''}</span>
    ${r.total != null ? `<div class="b" style="width:${Math.max(3, r.total / maxT * 100)}%;margin-top:4px"></div>` : ''}</div>
    <div class="r big" style="font-size:17px">${r.total == null ? '<span class="note">계산 불가</span>' : yen(r.total)}</div></div>`).join('') || '<p class="note">주차·충전 정보가 입력된 장소가 없어요.</p>'}</div>
  <p class="note">계산 불가 = 요금 정보가 비어 있는 장소예요. 편집에서 확인한 요금을 넣으면 비교에 들어가요.</p>`, true);
  const upd = () => { cmp = {...cmp, stay: +$('#kStay').value || 0, spent: +$('#kSpent').value || 0, chg: +$('#kChg').value || 0, member: $('#kMem').checked}; openCost(); };
  ['kStay','kSpent','kChg','kMem'].forEach(i => $('#' + i).addEventListener('change', upd));
  $('#shBody').onclick = e => { const s = e.target.closest('[data-s]'); if (s) { cmp.scope = s.dataset.s; openCost(); return; } const r = e.target.closest('[data-id]'); if (r) { const p = live().find(x => x.id === r.dataset.id); if (p) { map.setView([p.lat, p.lng], 16); openPlace(p.id); } } };
}
$('#tCost').onclick = () => S.view === 'cost' ? closeSheet() : openCost();

// ---------- 경로 추천 ----------
function planRoute(start, pts) {
  const rest = pts.slice(); const order = []; let cur = start;
  while (rest.length) { let bi = 0, bd = Infinity; rest.forEach((p, i) => { const d = km(cur, p); if (d < bd) { bd = d; bi = i; } }); cur = rest.splice(bi, 1)[0]; order.push(cur); }
  const len = o => o.reduce((s, p, i) => s + km(i ? o[i-1] : start, p), 0);
  let improved = true, best = order, guard = 0;
  while (improved && guard++ < 200) { improved = false;
    for (let i = 0; i < best.length - 1; i++) for (let k = i + 1; k < best.length; k++) {
      const n = best.slice(0, i).concat(best.slice(i, k + 1).reverse(), best.slice(k + 1));
      if (len(n) + 1e-9 < len(best)) { best = n; improved = true; } } }
  return {order: best, total: len(best)};
}
function gMulti(origin, stops) {
  // Google 지도 링크 하나에 경유지 최대 9곳 + 도착지. 넘으면 링크를 나눔
  const links = []; let o = origin; const s = stops.slice();
  while (s.length) { const chunk = s.splice(0, 10); const dest = chunk.pop();
    const wp = chunk.map(p => `${p.lat},${p.lng}`).join('|');
    links.push(`https://www.google.com/maps/dir/?api=1${o ? `&origin=${o.lat},${o.lng}` : ''}&destination=${dest.lat},${dest.lng}${wp ? `&waypoints=${encodeURIComponent(wp)}` : ''}&travelmode=driving`);
    o = dest; }
  return links;
}
function openRoute() {
  setView('route');
  const pts = live().filter(p => S.sel.has(p.id));
  let plan = null;
  if (pts.length) { if (S.me) plan = planRoute(S.me, pts); else { plan = planRoute(pts[0], pts.slice(1)); plan.order.unshift(pts[0]); } }
  routeLayer.clearLayers();
  if (plan) { const line = (S.me ? [S.me] : []).concat(plan.order).map(p => [p.lat, p.lng]);
    L.polyline(line, {color:'#111', weight:3, dashArray:'6 6'}).addTo(routeLayer);
    plan.order.forEach((p, i) => L.marker([p.lat, p.lng], {icon: L.divIcon({className:'', html:`<span class="ordn">${i+1}</span>`, iconSize:[22,20], iconAnchor:[-6,40]}), interactive:false}).addTo(routeLayer)); }
  const links = plan ? gMulti(S.me, plan.order) : [];
  const ylinks = plan ? yMulti(plan.order) : [];
  const shareable = pts.filter(p => p.origin !== 'sample');
  openSheet(`<h2>경로·공유</h2><div class="sub">장소 상세에서 '+ 경로·공유에 담기'로 고른 ${pts.length}곳</div>`, `
  ${!pts.length ? '<p class="note">아직 담은 장소가 없어요. 장소를 탭하고 \'+ 경로·공유에 담기\'를 누르세요.</p>' : `
  <div class="sec"><h3>추천 방문 순서 ${S.me ? '(현재 위치 출발)' : '(첫 장소 출발 · 위치를 켜면 현재 위치에서 출발)'}</h3>
  ${plan.order.map((p, i) => `<div class="row"><span class="ordn">${i+1}</span><div class="t"><b>${esc(p.nameJa)}</b><span>${esc((CAT[p.cat] || CATS[0]).ko)}</span></div>
    <a class="btn sm" href="${yUrl(p)}">カーナビ</a><a class="btn sm" href="${aUrl(p)}" target="_blank" rel="noopener">Apple</a><button class="btn sm" data-rm="${esc(p.id)}">빼기</button></div>`).join('')}
  <p class="note">직선거리 약 ${plan.total.toFixed(1)}km 기준 순서예요. 도로·일방통행·정체는 반영되지 않아요.</p>
  <div class="btns">${ylinks.map((u, i) => `<a class="btn pri" href="${u}">Yahoo!カーナビ로 경로${ylinks.length > 1 ? ` (${i+1}/${ylinks.length})` : ''}</a>`).join('')}
  ${links.map((u, i) => `<a class="btn" href="${u}" target="_blank" rel="noopener">Google 지도로 경로${links.length > 1 ? ` (${i+1}/${links.length})` : ''}</a>`).join('')}</div>
  <p class="note">Yahoo!カーナビ는 한 번에 경유지 3곳 + 목적지까지 넣을 수 있어 그보다 많으면 링크가 나뉘어요. ${S.me ? '' : '출발지는 카나비 앱의 현재 위치예요. '}Apple 지도는 여러 경유지 링크를 지원하지 않아 장소마다 따로 열어요.</p></div>
  <div class="sec"><h3>여자친구와 공유</h3>
    <p class="note">담은 장소(사진·방문 이력 제외 ${shareable.length}곳, 가상 데이터 제외)를 링크 하나로 보내요. 받는 사람이 이 앱 주소에서 링크를 열면 자기 데이터로 가져올 수 있어요. 링크에 장소 정보가 들어 있으니 필요한 사람에게만 보내세요.</p>
    <div class="btns"><button class="btn pri" id="shShare" ${shareable.length ? '' : 'disabled'}>공유하기</button><button class="btn" id="shCopy" ${shareable.length ? '' : 'disabled'}>링크 복사</button><button class="btn" id="shClear">담은 목록 비우기</button></div></div>`}`, true);
  $('#shBody').onclick = async e => {
    const rm = e.target.closest('[data-rm]'); if (rm) { S.sel.delete(rm.dataset.rm); renderMarkers(); renderSel(); openRoute(); return; }
    if (e.target.id === 'shClear') { S.sel.clear(); routeLayer.clearLayers(); renderMarkers(); renderSel(); openRoute(); }
    if (e.target.id === 'shShare' || e.target.id === 'shCopy') {
      const url = shareUrl(shareable);
      if (e.target.id === 'shShare' && navigator.share) { try { await navigator.share({title:'Osaka Smart Map 장소', text:`장소 ${shareable.length}곳`, url}); } catch {} }
      else { try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); } catch { showText(url); } }
    }
  };
}
$('#tRoute').onclick = () => { if (S.view === 'route') { closeSheet(); routeLayer.clearLayers(); } else openRoute(); };
function showText(text) { openSheet('<h2>링크</h2>', `<p class="note">아래 내용을 길게 눌러 전체 선택 후 복사하세요.</p><textarea readonly style="min-height:160px">${esc(text)}</textarea>`); }

// ---------- 공유 링크 ----------
const b64e = s => { const b = new TextEncoder().encode(s); let bin = ''; b.forEach(x => bin += String.fromCharCode(x)); return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0)));
function strip(p) { const {photos, visits, fav, updated, _dirty, schema, ...rest} = p; return rest; }
function shareUrl(pts) { return location.origin + location.pathname + '#import=' + b64e(JSON.stringify({v:1, from:'Osaka Smart Map', places: pts.map(strip)})); }
async function checkImportHash() {
  const m = location.hash.match(/^#import=(.+)$/); if (!m) return;
  let data; try { data = JSON.parse(b64d(m[1])); } catch { toast('공유 링크를 읽지 못했어요'); return; }
  history.replaceState(null, '', location.pathname);
  const list = (data.places || []).filter(validPlace).map(p => ({...p, origin: 'shared'}));
  openSheet(`<h2>공유받은 장소 ${list.length}곳</h2>`, `${list.map(p => `<div class="row"><div class="t"><b>${esc(p.nameJa)}</b><span>${esc(CAT[p.cat]?.ko || '')}</span></div></div>`).join('')}
    <p class="note">같은 장소가 이미 있으면 받은 내용으로 바꿔요 (내 사진·방문 이력·즐겨찾기는 유지).</p>
    <div class="btns"><button class="btn pri" id="imOk">가져오기</button><button class="btn" id="imNo">취소</button></div>`);
  $('#imNo').onclick = closeSheet;
  $('#imOk').onclick = async () => { await mergeIncoming(list, 'shared'); closeSheet(); toast(`${list.length}곳을 가져왔어요`); };
}
function validPlace(p) { return p && typeof p.id === 'string' && p.id.length < 100 && typeof p.nameJa === 'string' && isFinite(p.lat) && isFinite(p.lng) && CAT[p.cat]; }
async function mergeIncoming(list, mode) {
  // mode 'shared': 공유 링크 / 'restore': 백업 복원(사진·이력 포함)
  for (const n0 of list) { const n = migrate(clone(n0)); if (n.origin === 'sample' && mode !== 'restore') continue;
    const old = S.places.find(x => x.id === n.id);
    let p;
    if (old) { p = Object.assign(old, mode === 'restore' ? n : {...n, photos: old.photos, visits: old.visits, fav: old.fav, origin: old.origin === 'user' ? 'user' : n.origin}); p.deleted = false; }
    else { p = {photos:[], visits:[], fav:false, ...n, deleted:false}; S.places.push(p); }
    await save(p, {silent:true}); }
  scheduleSync(); renderAll();
}

// ---------- 백업·복원 ----------
async function buildBackup() {
  const ids = live().flatMap(p => p.photos || []);
  const photos = []; for (const id of ids) { const r = await getPhoto(id); if (r) photos.push({id: r.id, data: r.data}); }
  return {app:'Osaka Smart Map', format:2, appVersion: APP_VERSION, schema: SCHEMA, exported: new Date().toISOString(), settings: S.settings,
    places: live().map(p => { const {_dirty, ...r} = p; return r; }), photos, missingPhotos: ids.length - photos.length};
}
async function exportAll(btn) {
  if (btn) { btn.disabled = true; btn.textContent = '만드는 중…'; }
  try {
    const data = await buildBackup();
    const blob = new Blob([JSON.stringify(data)], {type:'application/json'});
    const name = `osaka-smart-map-backup-${today()}.json`;
    const file = new File([blob], name, {type:'application/json'});
    let done = false;
    if (navigator.canShare && navigator.canShare({files:[file]})) { try { await navigator.share({files:[file], title: name}); done = true; } catch (e) { if (e.name === 'AbortError') return; } }
    if (!done) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    await setMeta('lastBackup', Date.now());
    toast(data.missingPhotos ? `백업했어요. 사진 ${data.missingPhotos}장은 불러오지 못해 빠졌어요.` : '백업 파일을 만들었어요', 4000);
  } finally { if (btn) { btn.disabled = false; btn.textContent = '백업 파일 저장'; } }
}
async function restoreFrom(data, replace) {
  if (!data || !Array.isArray(data.places)) throw new Error('형식 오류');
  await takeSnapshot(true); // 복원 직전 상태를 기기에 자동 보관
  if (data.photos) for (const ph of data.photos) if (ph && typeof ph.id === 'string' && typeof ph.data === 'string' && ph.data.startsWith('data:image/')) await DB.put('photos', {id: ph.id, data: ph.data, synced: false});
  const list = data.places.filter(validPlace);
  if (replace) { const keep = new Set(list.map(p => p.id)); for (const p of live().filter(p => !keep.has(p.id))) await removePlace(p); }
  await mergeIncoming(list, 'restore');
  if (data.settings) { S.settings = {...S.settings, ...data.settings}; setTiles(S.settings.tiles); await setMeta('settings', S.settings); }
  return list.length;
}
// 하루 한 번 기기 안에 자동 스냅샷 (최근 7일). 사진은 제외.
async function takeSnapshot(force) {
  try { const day = force ? today() + ' ' + new Date().toTimeString().slice(0, 8) : today();
    if (!force && await DB.get('snapshots', day)) return;
    await DB.put('snapshots', {day, at: Date.now(), places: live().filter(p => p.origin !== 'sample').map(p => { const {_dirty, ...r} = p; return r; })});
    const all = (await DB.all('snapshots')).sort((a, b) => b.at - a.at); for (const s of all.slice(10)) await DB.del('snapshots', s.day);
  } catch {}
}
$('#fileImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let data; try { data = JSON.parse(await f.text()); if (!Array.isArray(data.places)) throw 0; } catch { toast('백업 파일을 읽지 못했어요'); return; }
  const n = data.places.filter(validPlace).length;
  openSheet('<h2>백업 복원</h2>', `<p>${esc(f.name)}<br>장소 ${n}곳 · 사진 ${(data.photos || []).length}장 · ${esc(data.exported ? new Date(data.exported).toLocaleString('ko-KR') : '날짜 정보 없음')}</p>
    <div class="btns"><button class="btn pri" id="rMerge">합치기 (지금 데이터 유지)</button><button class="btn danger" id="rReplace">백업으로 교체</button><button class="btn" id="rNo">취소</button></div>
    <p class="note">'교체'는 백업에 없는 장소를 삭제해요. 어느 쪽이든 복원 직전 상태가 기기 안 자동 스냅샷으로 남아요.</p>`);
  $('#rNo').onclick = closeSheet;
  $('#rMerge').onclick = async () => { const k = await restoreFrom(data, false); closeSheet(); toast(`${k}곳을 복원했어요`); };
  $('#rReplace').onclick = async e2 => { if (!twoTap(e2.target, '한 번 더 누르면 교체')) return; const k = await restoreFrom(data, true); closeSheet(); toast(`백업으로 교체했어요 (${k}곳)`); };
});

// ---------- 클라우드 동기화 (Supabase) ----------
let sb = null, syncTimer = null, syncing = false, syncAgain = false;
if (CLOUD_READY) {
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'osm-auth'}});
}
function setSync(state, err) { S.sync.state = state; S.sync.err = err || ''; renderStatus(); if (S.view === 'account') openAccount(); }
function scheduleSync(ms) { if (!S.user) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms ?? 1500); }
async function syncNow() {
  if (!sb || !S.user) return;
  if (syncing) { syncAgain = true; return; }
  if (!navigator.onLine) { setSync('err', '오프라인 — 연결되면 자동으로 동기화해요'); return; }
  syncing = true; setSync('busy');
  try {
    const uidv = S.user.id;
    // 1) 받기: 마지막으로 받은 이후 서버에서 바뀐 행
    const cursorKey = 'pullCursor:' + uidv; let cursor = await getMeta(cursorKey, '1970-01-01T00:00:00Z'); let newest = cursor;
    for (let from = 0; ; from += 500) {
      const {data, error} = await sb.from('places').select('id,data,deleted,updated_at,server_updated').gt('server_updated', cursor).order('server_updated', {ascending: true}).range(from, from + 499);
      if (error) throw error;
      for (const row of data) {
        if (row.server_updated > newest) newest = row.server_updated;
        const local = S.places.find(x => x.id === row.id);
        if (local && local.updated > row.updated_at) continue; // 이 기기 쪽이 더 최신 → 아래에서 올림
        const incoming = row.deleted ? {id: row.id, origin:'user', deleted:true} : migrate({...row.data, id: row.id});
        incoming.updated = row.updated_at; incoming._dirty = false; incoming.schema = SCHEMA;
        if (local) { const keepFav = local.fav; Object.keys(local).forEach(k => delete local[k]); Object.assign(local, incoming); if (incoming.fav == null) local.fav = keepFav; }
        else S.places.push(incoming);
        await DB.put('places', local || incoming);
      }
      if (data.length < 500) break;
    }
    // 2) 사진 올리기 (아직 안 올린 것)
    const needed = new Set(S.places.filter(p => !p.deleted && p.origin !== 'sample').flatMap(p => p.photos || []));
    for (const ph of await DB.all('photos')) {
      if (ph.synced || !needed.has(ph.id)) continue;
      const blob = await (await fetch(ph.data)).blob();
      const {error} = await sb.storage.from('photos').upload(`${uidv}/${ph.id}.jpg`, blob, {contentType:'image/jpeg', upsert:true});
      if (error) throw error; ph.synced = true; await DB.put('photos', ph);
    }
    // 3) 장소 올리기
    const dirty = S.places.filter(p => p._dirty && p.origin !== 'sample');
    for (let i = 0; i < dirty.length; i += 200) {
      const rows = dirty.slice(i, i + 200).map(p => { const {_dirty, ...d} = p; return {user_id: uidv, id: p.id, data: p.deleted ? {} : d, deleted: !!p.deleted, updated_at: p.updated || Date.now()}; });
      const {error} = await sb.from('places').upsert(rows, {onConflict: 'user_id,id'});
      if (error) throw error;
      for (const p of dirty.slice(i, i + 200)) { p._dirty = false; await DB.put('places', p); }
    }
    // 4) 지운 사진 정리
    const dq = await getMeta('photoDeletes', []);
    if (dq.length) { const {error} = await sb.storage.from('photos').remove(dq.map(id => `${uidv}/${id}.jpg`)); if (!error) await setMeta('photoDeletes', []); }
    await setMeta(cursorKey, newest);
    S.sync.last = Date.now(); await setMeta('lastSync:' + uidv, S.sync.last);
    setSync('ok'); renderMarkers(); renderSel();
  } catch (e) {
    const msg = e?.message || String(e);
    setSync('err', /JWT|token|auth/i.test(msg) ? '로그인이 만료됐어요. 다시 로그인해 주세요.' : /fetch|network|Failed/i.test(msg) ? '서버에 연결하지 못했어요 (무료 서버가 일시정지됐거나 오프라인)' : msg);
  } finally { syncing = false; if (syncAgain) { syncAgain = false; scheduleSync(300); } }
}
async function onSignedIn(user) {
  const prev = await getMeta('owner', null);
  S.user = {id: user.id, email: user.email};
  if (prev && prev !== user.id) {
    // 다른 계정의 데이터가 기기에 남아 있으면 섞지 않음
    const pending = S.places.filter(p => p._dirty && p.origin !== 'sample').length;
    if (pending) { await sb.auth.signOut(); S.user = null; setSync('off'); toast('이 기기에 다른 계정의 미동기화 데이터가 있어요. 먼저 그 계정으로 동기화하거나 백업하세요.', 7000); return; }
    for (const p of S.places.filter(p => p.origin !== 'sample')) await DB.del('places', p.id);
    S.places = S.places.filter(p => p.origin === 'sample');
  }
  // 이 기기에 이 계정 데이터가 없으면 처음부터 전부 받기
  if (prev !== user.id || !S.places.some(p => p.origin !== 'sample')) await setMeta('pullCursor:' + user.id, '1970-01-01T00:00:00Z');
  await setMeta('owner', user.id);
  // 로그인 전에 이 기기에서 만든 데이터는 이 계정으로 올림
  for (const p of S.places) if (p.origin !== 'sample' && p._dirty == null) { p._dirty = true; await DB.put('places', p); }
  S.sync.last = await getMeta('lastSync:' + user.id, null);
  renderAll(); syncNow();
}
function openAccount() {
  setView('account');
  if (!CLOUD_READY) {
    openSheet('<h2>계정·동기화</h2>', `<div class="warnbox">클라우드 동기화가 아직 설정되지 않았어요. 지금은 <b>이 기기에만</b> 저장돼요.</div>
      <p class="note">설정 방법: 앱 폴더의 setup/설치안내.txt 2단계. config.js에 Supabase 주소와 publishable 키를 넣으면 로그인 화면이 나타나요.</p>`); return;
  }
  if (!S.user) {
    openSheet('<h2>로그인</h2><div class="sub">로그인하면 여러 기기에서 같은 데이터를 써요</div>', `
      <form id="lf"><label class="f" for="lEmail">이메일</label><input id="lEmail" type="email" autocomplete="username" required>
      <label class="f" for="lPw">비밀번호</label><input id="lPw" type="password" autocomplete="current-password" required>
      <div class="btns" style="margin-top:12px"><button class="btn pri" type="submit" id="lGo">로그인</button></div></form>
      <p class="note">계정은 Supabase 대시보드에서 직접 만든 사람만 쓸 수 있어요 (앱에서 가입 불가). 로그인 전에는 이 기기에만 저장되고, 로그인하면 이 기기 데이터가 계정으로 올라가요.</p>`);
    $('#lf').onsubmit = async e => { e.preventDefault(); const b = $('#lGo'); b.disabled = true; b.textContent = '로그인 중…';
      const {data, error} = await sb.auth.signInWithPassword({email: $('#lEmail').value.trim(), password: $('#lPw').value});
      b.disabled = false; b.textContent = '로그인';
      if (error) { toast(/Invalid login/i.test(error.message) ? '이메일 또는 비밀번호가 맞지 않아요' : '로그인 실패: ' + error.message, 5000); return; }
      await onSignedIn(data.user); openAccount(); };
    return;
  }
  const pending = S.places.filter(p => p._dirty && p.origin !== 'sample').length;
  openSheet('<h2>계정·동기화</h2>', `<dl class="kv"><dt>계정</dt><dd>${esc(S.user.email)}</dd>
    <dt>상태</dt><dd>${{ok:'동기화됨', busy:'동기화 중…', err:'오류', off:'대기'}[S.sync.state]}${S.sync.err ? '<br><span class="note">' + esc(S.sync.err) + '</span>' : ''}</dd>
    <dt>마지막 동기화</dt><dd>${fmtTime(S.sync.last)}</dd><dt>올릴 변경</dt><dd>${pending}건</dd></dl>
    <div class="btns" style="margin-top:12px"><button class="btn pri" id="aSync">지금 동기화</button><button class="btn" id="aOut">로그아웃 (기기 데이터 유지)</button><button class="btn danger" id="aWipe">로그아웃 + 이 기기 데이터 삭제</button></div>
    <p class="note">'기기 데이터 삭제'는 클라우드 데이터는 지우지 않아요. 올리지 못한 변경 ${pending}건은 사라지니 먼저 동기화하세요.</p>`);
  $('#aSync').onclick = syncNow;
  $('#aOut').onclick = async () => { await sb.auth.signOut(); S.user = null; setSync('off'); openAccount(); toast('로그아웃했어요'); };
  $('#aWipe').onclick = async e => { if (!twoTap(e.target, pending ? `미동기화 ${pending}건도 삭제됨 — 한 번 더` : '한 번 더 누르면 삭제')) return;
    const wid = S.user.id; await sb.auth.signOut(); S.user = null; await DB.clear('places'); await setMeta('pullCursor:' + wid, '1970-01-01T00:00:00Z'); await DB.clear('photos'); await DB.clear('snapshots'); await setMeta('owner', null); await setMeta('photoDeletes', []);
    S.places = []; S.sel.clear(); setSync('off'); renderAll(); openAccount(); toast('이 기기의 데이터를 지웠어요'); };
}
$('#btnAcct').onclick = () => S.view === 'account' ? closeSheet() : openAccount();
window.addEventListener('online', () => scheduleSync(500));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(500); });

// ---------- 설정·데이터 ----------
function openMenu() {
  setView('menu');
  const nSample = live().filter(p => p.origin === 'sample').length, nUser = live().filter(p => p.origin !== 'sample').length;
  openSheet('<h2>설정·데이터</h2>', `
  <div class="sec"><h3>데이터 현황</h3><dl class="kv"><dt>내 데이터</dt><dd>${nUser}곳</dd><dt>가상 데이터</dt><dd>${nSample}곳</dd><dt>저장 위치</dt><dd>${S.user ? '이 기기 + 클라우드(' + esc(S.user.email) + ')' : '이 기기만'}</dd></dl>
    <div class="btns" style="margin-top:8px"><button class="btn danger" id="mSampleDel" ${nSample ? '' : 'disabled'}>가상 데이터 ${nSample}곳 일괄 삭제</button></div>
    <p class="note">가상 데이터는 기능 체험용 예시예요. 삭제해도 내 데이터는 그대로예요.</p></div>
  <div class="sec"><h3>백업·복원</h3><div class="btns"><button class="btn pri" id="mExport">백업 파일 저장</button><button class="btn" id="mImport">백업에서 복원</button><button class="btn" id="mSnap">자동 스냅샷 보기</button></div>
    <p class="note">백업 파일에는 장소·사진·방문 이력이 모두 들어가요. 아이폰에서는 '파일에 저장'으로 iCloud Drive에 보관하세요. 마지막 백업: <span id="mLast">—</span></p></div>
  <div class="sec"><h3>지도 스타일</h3><div class="chips wrap">${Object.entries(STYLES).filter(([k, v]) => hasGL || v.raster).map(([k, v]) => `<button class="chip ${S.settings.tiles === k ? 'on' : ''}" data-t="${k}">${v.ko}</button>`).join('')}</div>
    <h3 style="margin-top:10px">지도 글자</h3><div class="chips wrap">${[['ja','일본어'],['ko','한국어 (있으면)']].map(([k, t]) => `<button class="chip ${S.settings.labelLang === k ? 'on' : ''}" data-lang="${k}">${t}</button>`).join('')}</div>
    <p class="note">한국어는 OpenStreetMap에 한국어 이름이 등록된 곳만 바뀌고, 나머지는 일본어로 보여요.</p></div>
  <div class="sec"><h3>기본 길안내 앱</h3><div class="chips wrap">${Object.entries(NAVS).map(([k, v]) => `<button class="chip ${(S.settings.navApp || 'yahoo') === k ? 'on' : ''}" data-nav="${k}">${v.ko}</button>`).join('')}</div>
    <p class="note">장소 화면의 첫 번째(초록) 길안내 버튼이 이 앱으로 열려요. Yahoo!カーナビ는 휴대폰에 앱이 설치돼 있어야 열려요 (PC에서는 열리지 않음).</p></div>
  <div class="sec"><h3>차량·알림</h3><label class="f" for="mCar">완속 충전 시 차량 최대 수전 출력(kW, 선택)</label><input id="mCar" type="number" inputmode="decimal" value="${S.settings.carMaxKw ?? ''}" placeholder="차량 사양서로 확인한 값만">
    <label class="f" for="mStale">'재확인 필요' 표시 기준(일)</label><input id="mStale" type="number" inputmode="numeric" value="${S.settings.staleDays}"></div>
  <div class="sec"><h3>초기 데이터</h3><div class="btns"><button class="btn" id="mSeed">사용자 제공 장소 2곳 다시 넣기</button>${nSample ? '' : '<button class="btn" id="mSampleAdd">가상 데이터 다시 넣기</button>'}</div></div>
  <div class="sec"><h3>정보</h3><p class="note">버전 ${APP_VERSION} · 데이터 형식 ${SCHEMA}<br>지도: OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors (대체: 国土地理院 地理院タイル) · 주소 검색: Nominatim (버튼을 누를 때만, 초당 1회 이하) · 지도 라이브러리: Leaflet</p></div>`, true);
  (async () => { const t = await getMeta('lastBackup', null); const el = $('#mLast'); if (el) el.textContent = t ? fmtTime(t) : '없음'; })();
  $('#shBody').onclick = async e => {
    const t = e.target.closest('[data-t]'); if (t) { S.settings.tiles = setTiles(t.dataset.t); await setMeta('settings', S.settings); openMenu(); return; }
    const nv = e.target.closest('[data-nav]'); if (nv) { S.settings.navApp = nv.dataset.nav; await setMeta('settings', S.settings); openMenu(); return; }
    const lg = e.target.closest('[data-lang]'); if (lg) { S.settings.labelLang = lg.dataset.lang; await setMeta('settings', S.settings); const gl = tileLayer?.getMaplibreMap?.(); if (gl) applyLabels(gl); openMenu(); return; }
    const id = e.target.id;
    if (id === 'mExport') exportAll(e.target);
    if (id === 'mImport') $('#fileImport').click();
    if (id === 'mSnap') openSnapshots();
    if (id === 'mSampleDel' && twoTap(e.target, '한 번 더 누르면 가상 데이터 삭제')) { for (const p of live().filter(p => p.origin === 'sample')) await removePlace(p); await setMeta('samplesRemoved', true); openMenu(); toast('가상 데이터를 모두 지웠어요'); }
    if (id === 'mSampleAdd') { await addSamples(); await setMeta('samplesRemoved', false); openMenu(); toast('가상 데이터를 넣었어요'); }
    if (id === 'mSeed') { for (const s of SEED) { const old = S.places.find(x => x.id === s.id); if (!old || old.deleted) { if (old) S.places = S.places.filter(x => x !== old); const p = {photos:[], visits:[], fav:false, deleted:false, created: Date.now(), schema: SCHEMA, ...clone(s)}; S.places.push(p); await save(p); } } renderAll(); openMenu(); toast('사용자 제공 장소를 넣었어요'); }
  };
  $('#mCar').onchange = async e => { S.settings.carMaxKw = num(e.target.value); await setMeta('settings', S.settings); toast('저장했어요'); };
  $('#mStale').onchange = async e => { S.settings.staleDays = num(e.target.value) || 90; await setMeta('settings', S.settings); renderAll(); toast('저장했어요'); };
}
async function openSnapshots() {
  const all = (await DB.all('snapshots')).sort((a, b) => b.at - a.at);
  openSheet('<h2>자동 스냅샷</h2><div class="sub">기기 안에 하루 한 번, 복원 직전에 자동 저장 (사진 제외, 최근 10개)</div>',
    all.map(s => `<div class="row"><div class="t"><b>${esc(s.day)}</b><span>장소 ${s.places.length}곳</span></div><button class="btn sm" data-snap="${esc(s.day)}">이 시점으로 합치기</button></div>`).join('') || '<p class="note">아직 없어요.</p>');
  $('#shBody').onclick = async e => { const d = e.target.closest('[data-snap]')?.dataset.snap; if (!d) return; if (!twoTap(e.target, '한 번 더 누르면 복원')) return;
    const s = all.find(x => x.day === d); const k = await restoreFrom({places: s.places}, false); closeSheet(); toast(`${k}곳을 복원했어요`); };
}
$('#btnMenu').onclick = () => S.view === 'menu' ? closeSheet() : openMenu();
async function addSamples() { for (const s of SAMPLES) if (!S.places.find(x => x.id === s.id)) { const p = {photos:[], visits:[], fav:false, deleted:false, created: Date.now(), schema: SCHEMA, ...clone(s)}; S.places.push(p); await save(p, {silent:true}); } renderAll(); }
$('#sampleDel').onclick = () => openMenu();

// 아이폰 Safari는 user-scalable=no를 무시하므로 화면 전체 확대 제스처를 직접 막음 (지도 두 손가락 확대는 지도가 따로 처리)
['gesturestart','gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), {passive:false}));
let lastTouch = 0;
document.addEventListener('touchend', e => { const now = Date.now(); if (now - lastTouch < 350 && !e.target.closest('input,textarea,select')) e.preventDefault(); lastTouch = now; }, {passive:false});

// ---------- 시작 ----------
(async () => {
  try { await DB.open(); }
  catch { document.body.insertAdjacentHTML('beforeend', '<div class="fatal">이 브라우저에서 저장소(IndexedDB)를 열 수 없어요. 개인정보 보호 브라우징을 끄거나 Safari로 열어 주세요. 데이터가 저장되지 않으므로 앱을 멈췄어요.</div>'); return; }
  const raw = await DB.all('places');
  for (const p of raw) { if ((p.schema || 1) < SCHEMA) { migrate(p); await DB.put('places', p); } }
  S.places = raw;
  const savedSet = await getMeta('settings', {});
  if ((savedSet.mapV || 1) < 2) { savedSet.tiles = 'clean'; savedSet.mapV = 2; } // 구형 지도 설정 → 새 기본 지도
  S.settings = {...S.settings, ...savedSet};
  await setMeta('settings', S.settings);
  await setMeta('appVersion', APP_VERSION);
  S.settings.tiles = setTiles(S.settings.tiles);
  if (!(await getMeta('seeded', false))) {
    for (const s of SEED) if (!S.places.find(p => p.id === s.id)) { const p = {photos:[], visits:[], fav:false, deleted:false, created: Date.now(), schema: SCHEMA, ...clone(s), updated: 0, _dirty: true}; S.places.push(p); await DB.put('places', p); }
    await setMeta('seeded', true);
  }
  if (!(await getMeta('samplesRemoved', false)) && !(await getMeta('samplesAdded', false))) { await addSamples(); await setMeta('samplesAdded', true); }
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
  renderAll();
  const pts = live(); if (pts.length) map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])).pad(0.2), {maxZoom: 13});
  takeSnapshot();
  checkImportHash(); window.addEventListener('hashchange', checkImportHash);
  if (sb) {
    const {data} = await sb.auth.getSession();
    if (data.session?.user) await onSignedIn(data.session.user); else setSync('off');
    sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_OUT') { S.user = null; setSync('off'); } if (ev === 'TOKEN_REFRESHED' && session?.user && !S.user) onSignedIn(session.user); });
  }
  // 앱 업데이트: 새 버전이 준비되면 알림. 데이터(IndexedDB)는 업데이트와 무관하게 유지됨.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try { const reg = await navigator.serviceWorker.register('sw.js');
      const notify = w => w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { $('#updBar').style.display = 'flex'; } });
      if (reg.installing) notify(reg.installing); reg.addEventListener('updatefound', () => notify(reg.installing));
      $('#updGo').onclick = () => { reg.waiting?.postMessage('skip'); location.reload(); };
    } catch {}
  }
})();
})();
