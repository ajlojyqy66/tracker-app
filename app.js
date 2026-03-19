/**
 * Tracker — app.js
 * Nutrition-first personal tracker with floating cigarette tool.
 * Vanilla JS, localStorage, no dependencies.
 *
 * 1.  Storage & keys
 * 2.  Date utilities
 * 3.  Theme
 * 4.  Toast & modal helpers
 * 5.  Navigation
 * 6.  Bar chart renderer (with target line)
 * 7.  Cigarette tracker (FAB + popup)
 * 8.  Food database & parser
 * 9.  Nutrition tracker — state, rollover, entry, presets, render
 * 10. History / charts view
 * 11. Settings
 * 12. Init
 */

'use strict';

/* ═══════════════════════════════════════════════
   1. STORAGE & KEYS
═══════════════════════════════════════════════ */

const KEYS = {
  NUT:      'dt_nut2',   // { date, entries[], history:{}, presets[], supplements:{} }
  CIG:      'dt_cig2',   // { date, count, history:{}, actions[] }
  SETTINGS: 'dt_set2',   // { calTarget, proTarget, themeMode }
};

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch(e) { console.error(e); }
}


/* ═══════════════════════════════════════════════
   2. DATE UTILITIES
═══════════════════════════════════════════════ */

function todayStr() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
function yesterdayStr() {
  const d = new Date(); d.setDate(d.getDate()-1);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
function fmtDate(str) {
  if (!str) return '';
  const [,m,d] = str.split('-').map(Number);
  return `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]} ${d}`;
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
}
function dayLabel(str) {
  if (str === todayStr())     return 'Today';
  if (str === yesterdayStr()) return 'Yesterday';
  return fmtDate(str);
}
function lastNDays(n) {
  const days = [];
  for (let i = n-1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate()-i);
    days.push([d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'));
  }
  return days;
}


/* ═══════════════════════════════════════════════
   3. THEME
═══════════════════════════════════════════════ */

function applyTheme(mode) {
  document.documentElement.setAttribute('data-theme', mode);
  // Update meta theme-color for iOS status bar
  const dark = mode === 'dark' || (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.getElementById('meta-theme').content = dark ? '#0d0d0f' : '#f2f2f7';
  // Sync seg-ctrl buttons in settings if visible
  ['theme-light','theme-dark','theme-auto'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.classList.toggle('active', id === `theme-${mode}`);
  });
}

function loadTheme() {
  const s = loadSettings();
  applyTheme(s.themeMode || 'dark');
}

// Listen for system theme changes when mode === 'auto'
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (loadSettings().themeMode === 'auto') applyTheme('auto');
});


/* ═══════════════════════════════════════════════
   4. TOAST & MODAL HELPERS
═══════════════════════════════════════════════ */

let _toastTimer = null;
function toast(msg, ms = 2400) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// Close modals on backdrop tap
document.querySelectorAll('.modal-backdrop').forEach(el => {
  el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});


/* ═══════════════════════════════════════════════
   5. NAVIGATION
═══════════════════════════════════════════════ */

const navItems = document.querySelectorAll('.nav-item');
const views    = document.querySelectorAll('.view');

function switchView(name) {
  views.forEach(v    => v.classList.toggle('active', v.id === `view-${name}`));
  navItems.forEach(n => n.classList.toggle('active', n.dataset.view === name));
  if (name === 'nut')      renderNut();
  if (name === 'charts')   renderCharts();
  if (name === 'settings') renderSettings();
}
navItems.forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));


/* ═══════════════════════════════════════════════
   6. BAR CHART RENDERER
═══════════════════════════════════════════════ */

const BAR_H = 88; // usable bar height in px

/**
 * Render a bar chart.
 * @param {string}   containerId  - id of .bar-chart element
 * @param {string[]} days         - YYYY-MM-DD array, oldest first
 * @param {number[]} values       - parallel values
 * @param {string}   colorClass   - '' | 'blue' | 'green'
 * @param {number}   [targetVal]  - draw a dashed target line
 * @param {string}   [targetLbl]  - label for the target line
 * @param {string}   [targetClr]  - CSS colour for target line
 */
function renderBarChart(containerId, days, values, colorClass, targetVal, targetLbl, targetClr) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const dataMax  = Math.max(...values, 1);
  const scaleMax = targetVal ? Math.max(dataMax, targetVal * 1.08) : dataMax;

  el.innerHTML = days.map((d, i) => {
    const v       = values[i] || 0;
    const h       = Math.round((v / scaleMax) * BAR_H);
    const isToday = d === todayStr();
    const overT   = targetVal && v > targetVal;
    return `
      <div class="bar-col">
        <div class="bar-inner ${colorClass} ${isToday?'today':''} ${overT?'':'dim'}"
             style="height:${Math.max(h, v>0?2:0)}px">
          <span class="bar-lbl">${d.slice(5).replace('-','/')}</span>
        </div>
      </div>`;
  }).join('');

  // Remove old target line
  const container = el.closest('.chart-container') || el.parentElement;
  const old = container.querySelector('.chart-target-line');
  if (old) old.remove();

  if (targetVal && targetVal > 0) {
    const linePx = Math.round((targetVal / scaleMax) * BAR_H);
    const bottom = linePx + 22; // 22 = label area below bars
    const color  = targetClr || '#4a9edd';
    const lineEl = document.createElement('div');
    lineEl.className = 'chart-target-line';
    lineEl.style.bottom = `${bottom}px`;
    lineEl.style.setProperty('--ctl-color', color);
    lineEl.innerHTML = `<div class="ctl-line"></div><div class="ctl-label">${targetLbl || targetVal}</div>`;
    container.appendChild(lineEl);
  }
}


/* ═══════════════════════════════════════════════
   7. CIGARETTE TRACKER
═══════════════════════════════════════════════ */

let cigState = load(KEYS.CIG, { date: todayStr(), count: 0, history: {}, actions: [] });
function saveCig() { save(KEYS.CIG, cigState); }

/** Safe archive-then-reset. Always archives before clearing. */
function cigArchive(archiveDate, newDate) {
  cigState.history[archiveDate] = cigState.count;
  saveCig();
  cigState.date    = newDate;
  cigState.count   = 0;
  cigState.actions = [];
  saveCig();
}

function cigCheckRollover() {
  const today = todayStr();
  if (cigState.date !== today) cigArchive(cigState.date, today);
}

function cigAdd() {
  cigCheckRollover();
  cigState.count++;
  cigState.actions.push({ type:'add', val:1 });
  saveCig();
  updateCigFab();
  updateCigPopup();
}

function cigUndo() {
  cigCheckRollover();
  const lastIdx = cigState.actions.map(a=>a.type).lastIndexOf('add');
  if (lastIdx === -1 || cigState.count === 0) return;
  cigState.count = Math.max(0, cigState.count - cigState.actions[lastIdx].val);
  cigState.actions.splice(lastIdx, 1);
  saveCig();
  updateCigFab();
  updateCigPopup();
  toast('Undone');
}

/** Merge history with today for chart/list rendering. */
function cigAllHistory() {
  return { ...cigState.history, [cigState.date]: cigState.count };
}

// ── FAB ──
function updateCigFab() {
  cigCheckRollover();
  document.getElementById('cig-fab-count').textContent = cigState.count;
}

// ── Popup ──
let _cigPopupOpen = false;

function openCigPopup() {
  _cigPopupOpen = true;
  document.getElementById('cig-popup').classList.add('open');
  document.getElementById('cig-popup-backdrop').classList.add('open');
  updateCigPopup();
}
function closeCigPopup() {
  _cigPopupOpen = false;
  document.getElementById('cig-popup').classList.remove('open');
  document.getElementById('cig-popup-backdrop').classList.remove('open');
}

function updateCigPopup() {
  document.getElementById('cig-popup-count').textContent = cigState.count;
  document.getElementById('cig-popup-date').textContent  = fmtDate(cigState.date) || todayStr();
  document.getElementById('cig-undo-btn').disabled =
    cigState.actions.filter(a => a.type === 'add').length === 0;
}

document.getElementById('cig-fab').addEventListener('click', () => {
  if (_cigPopupOpen) closeCigPopup(); else openCigPopup();
});
document.getElementById('cig-popup-close').addEventListener('click', closeCigPopup);
document.getElementById('cig-popup-backdrop').addEventListener('click', closeCigPopup);
document.getElementById('cig-add-btn').addEventListener('click', cigAdd);
document.getElementById('cig-undo-btn').addEventListener('click', cigUndo);


/* ═══════════════════════════════════════════════
   8. FOOD DATABASE & PARSER
═══════════════════════════════════════════════ */

const FOOD_DB = [
  { name:'egg',           aliases:['yumurta'],                               kcal100:155, pro100:13,   unit:60  },
  { name:'chicken',       aliases:['tavuk','chicken breast','piliç'],        kcal100:165, pro100:31,   unit:150 },
  { name:'beef',          aliases:['et','köfte'],                            kcal100:250, pro100:26,   unit:120 },
  { name:'tuna',          aliases:['ton balığı','tonbalığı'],                kcal100:132, pro100:28,   unit:80  },
  { name:'salmon',        aliases:['somon'],                                 kcal100:208, pro100:20,   unit:150 },
  { name:'whey',          aliases:['whey protein','protein powder','shake'], kcal100:375, pro100:75,   unit:30  },
  { name:'sucuk',         aliases:['sujuk','turkish sausage'],               kcal100:450, pro100:22,   unit:40  },
  { name:'cheese',        aliases:['peynir','beyaz peynir','feta','kaşar'],  kcal100:350, pro100:22,   unit:30  },
  { name:'yogurt',        aliases:['yoğurt','greek yogurt'],                 kcal100:61,  pro100:3.5,  unit:200 },
  { name:'ayran',         aliases:[],                                        kcal100:35,  pro100:2,    unit:250 },
  { name:'milk',          aliases:['süt','sütü'],                            kcal100:62,  pro100:3.2,  unit:250 },
  { name:'içli köfte',    aliases:['icli kofte','kibbeh'],                   kcal100:230, pro100:10,   unit:60  },
  { name:'kebab',         aliases:['adana','urfa','şiş','doner','döner','iskender'], kcal100:270, pro100:22, unit:200 },
  { name:'bread',         aliases:['ekmek','toast','white bread'],           kcal100:265, pro100:9,    unit:30  },
  { name:'pasta',         aliases:['makarna','spaghetti','noodle'],          kcal100:158, pro100:5.5,  unit:100 },
  { name:'rice',          aliases:['pilav','pirinç'],                        kcal100:130, pro100:2.7,  unit:100 },
  { name:'oats',          aliases:['oat','yulaf','oatmeal','porridge'],      kcal100:368, pro100:13,   unit:40  },
  { name:'potato',        aliases:['patates'],                               kcal100:77,  pro100:2,    unit:150 },
  { name:'fries',         aliases:['french fries','chips','patates kızartması'], kcal100:312, pro100:3.4, unit:150 },
  { name:'bulgur',        aliases:['bulgur wheat'],                          kcal100:151, pro100:5.6,  unit:100 },
  { name:'butter',        aliases:['tereyağ','tereyağı'],                    kcal100:717, pro100:0.9,  unit:10  },
  { name:'peanut butter', aliases:['pb','fıstık ezmesi'],                    kcal100:590, pro100:25,   unit:30  },
  { name:'walnuts',       aliases:['ceviz','walnut'],                        kcal100:654, pro100:15,   unit:30  },
  { name:'almonds',       aliases:['badem'],                                 kcal100:579, pro100:21,   unit:30  },
  { name:'olive oil',     aliases:['zeytinyağı'],                            kcal100:884, pro100:0,    unit:10  },
  { name:'banana',        aliases:['muz'],                                   kcal100:89,  pro100:1.1,  unit:120 },
  { name:'apple',         aliases:['elma'],                                  kcal100:52,  pro100:0.3,  unit:180 },
  { name:'orange',        aliases:['portakal'],                              kcal100:47,  pro100:0.9,  unit:130 },
  { name:'date',          aliases:['hurma','dates'],                         kcal100:282, pro100:2.5,  unit:20  },
  { name:'soup',          aliases:['çorba','corba','lentil soup','mercimek'],kcal100:55,  pro100:3,    unit:300 },
  { name:'lahmacun',      aliases:[],                                        kcal100:235, pro100:10,   unit:100 },
  { name:'pide',          aliases:['kiymali pide'],                          kcal100:255, pro100:12,   unit:120 },
  { name:'borek',         aliases:['börek'],                                 kcal100:320, pro100:9,    unit:100 },
  { name:'hummus',        aliases:['humus'],                                 kcal100:177, pro100:8,    unit:60  },
  { name:'tea',           aliases:['çay','cay'],                             kcal100:2,   pro100:0,    unit:250 },
  { name:'coffee',        aliases:['kahve'],                                 kcal100:5,   pro100:0.3,  unit:250 },
  { name:'juice',         aliases:['meyve suyu'],                            kcal100:45,  pro100:0.5,  unit:250 },
  { name:'chocolate',     aliases:['çikolata'],                              kcal100:535, pro100:6,    unit:30  },
  { name:'cookie',        aliases:['bisküvi','biscuit'],                     kcal100:480, pro100:7,    unit:30  },
  { name:'cake',          aliases:['pasta','kek'],                           kcal100:350, pro100:5,    unit:80  },
  { name:'baklava',       aliases:[],                                        kcal100:429, pro100:6,    unit:60  },
];

const SERVING_MAP = {
  bowl:1.5, plate:1.8, glass:1.0, cup:1.0, slice:1.0, spoon:0.15,
  tablespoon:0.15, handful:0.3, portion:1.5, piece:1.0, bar:1.0,
  large:1.8, small:0.6, double:2.0, triple:3.0,
};

function parseItem(raw) {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  let grams = null;
  const gm = text.match(/(\d+\.?\d*)\s*(?:g|gr|gram)\b/);
  if (gm) grams = parseFloat(gm[1]);
  let qty = 1;
  const qm = text.match(/^(\d+\.?\d*)\s/);
  if (qm) qty = parseFloat(qm[1]);
  let servingMul = 1;
  for (const [k,mul] of Object.entries(SERVING_MAP)) { if (text.includes(k)) { servingMul = mul; break; } }
  if (/\bhalf\b|\byarım\b/.test(text)) qty = 0.5;
  if (/^a\s+|^bir\s+/.test(text)) qty = 1;

  let found = null, matchType = 'unknown';
  found = FOOD_DB.find(f => text.includes(f.name));
  if (found) { matchType = 'found'; }
  if (!found) { for (const f of FOOD_DB) { if (f.aliases.some(a => text.includes(a))) { found=f; matchType='found'; break; } } }
  if (!found) {
    const words = text.split(/[\s,]+/);
    for (const f of FOOD_DB) {
      if (words.some(w => w.length>3 && (f.name.includes(w)||f.aliases.some(a=>a.includes(w))))) { found=f; matchType='approx'; break; }
    }
  }
  if (!found) {
    const isLight = /tea|water|coffee|çay|\bsu\b|juice/.test(text);
    return { name:raw.trim(), kcal:isLight?10:200, pro:isLight?0:8, match:'unknown', original:raw };
  }
  let kcal, pro;
  if (grams !== null) {
    kcal = (found.kcal100/100)*grams; pro = (found.pro100/100)*grams;
  } else {
    const eg = qty*servingMul*found.unit;
    kcal = (found.kcal100/100)*eg; pro = (found.pro100/100)*eg;
  }
  return { name:raw.trim(), kcal:Math.round(kcal), pro:Math.round(pro*10)/10, match:matchType, original:raw };
}

function parseMeal(text) {
  return text.split(/,|\band\b|\bwith\b|\bve\b|\n|\+/i)
    .map(s=>s.trim()).filter(Boolean).map(parseItem).filter(Boolean);
}


/* ═══════════════════════════════════════════════
   9. NUTRITION TRACKER
═══════════════════════════════════════════════ */

// ── Supplement definitions (fixed list) ──
const SUPPLEMENTS = [
  { id: 'htp', label: '5-HTP' },
  { id: 'mag', label: 'Magnesium' },
];

// ── State ──
// supplements: { htp: bool, mag: bool } — today's checked states
let nutState = load(KEYS.NUT, {
  date:        todayStr(),
  entries:     [],
  history:     {},
  presets:     [],
  supplements: { htp: false, mag: false },
});

// Ensure supplements field exists on loaded state (migration for older data)
if (!nutState.supplements) nutState.supplements = { htp: false, mag: false };

function saveNut() { save(KEYS.NUT, nutState); }

// ── Rollover ──
function nutArchive(archiveDate, newDate) {
  const kcal = nutState.entries.reduce((s,e)=>s+e.kcal,0);
  const pro  = nutState.entries.reduce((s,e)=>s+e.pro,0);
  // 1. Archive current day — include supplement states in the history snapshot
  nutState.history[archiveDate] = { kcal, pro, supplements: { ...nutState.supplements } };
  saveNut();
  // 2. Reset for new day
  nutState.date        = newDate;
  nutState.entries     = [];
  nutState.supplements = { htp: false, mag: false };
  saveNut();
}

function nutCheckRollover() {
  const today = todayStr();
  if (nutState.date !== today) nutArchive(nutState.date, today);
}

// ── New Day (manual) ──
function nutNewDay(confirmed) {
  if (!confirmed) { openModal('nut-newday-modal'); return; }
  nutCheckRollover();
  const today = todayStr();
  nutArchive(nutState.date, today); // always archive before reset
  renderNut();
  toast('Previous day saved. New day started.');
}

document.getElementById('nut-newday-cancel').addEventListener('click',  () => closeModal('nut-newday-modal'));
document.getElementById('nut-newday-confirm').addEventListener('click', () => { closeModal('nut-newday-modal'); nutNewDay(true); });

// ── Settings helpers ──
function loadSettings() {
  return load(KEYS.SETTINGS, { calTarget:2000, proTarget:140, themeMode:'dark' });
}

// ── Entry helpers ──
function nutTotals() {
  return {
    kcal: Math.round(nutState.entries.reduce((s,e)=>s+e.kcal,0)),
    pro:  Math.round(nutState.entries.reduce((s,e)=>s+e.pro,0)*10)/10,
  };
}

function addEntry(entry) {
  nutState.entries.push(entry);
  saveNut();
}

function deleteEntry(id) {
  nutState.entries = nutState.entries.filter(e=>e.id!==id);
  saveNut();
  renderNut();
  toast('Entry removed');
}
window.deleteEntry = deleteEntry;

// ── Edit entry modal ──
let _editEntryId = null;

function openEditEntry(id) {
  const entry = nutState.entries.find(e=>e.id===id);
  if (!entry) return;
  _editEntryId = id;
  document.getElementById('edit-entry-label').value = entry.desc;
  document.getElementById('edit-entry-kcal').value  = entry.kcal;
  document.getElementById('edit-entry-pro').value   = entry.pro;
  openModal('edit-entry-modal');
}
window.openEditEntry = openEditEntry;

document.getElementById('edit-entry-cancel').addEventListener('click', () => { _editEntryId=null; closeModal('edit-entry-modal'); });
document.getElementById('edit-entry-save').addEventListener('click', () => {
  if (!_editEntryId) return;
  const entry = nutState.entries.find(e=>e.id===_editEntryId);
  if (!entry) return;
  entry.desc = document.getElementById('edit-entry-label').value.trim() || entry.desc;
  entry.kcal = parseFloat(document.getElementById('edit-entry-kcal').value) || 0;
  entry.pro  = parseFloat(document.getElementById('edit-entry-pro').value)  || 0;
  saveNut();
  _editEntryId = null;
  closeModal('edit-entry-modal');
  renderNut();
  toast('Entry updated');
});

// ── Entry mode toggle ──
let _entryMode = 'estimate'; // 'estimate' | 'manual'

document.querySelectorAll('#entry-mode-ctrl button').forEach(btn => {
  btn.addEventListener('click', () => {
    _entryMode = btn.dataset.mode;
    document.querySelectorAll('#entry-mode-ctrl button').forEach(b => b.classList.toggle('active', b===btn));
    document.getElementById('entry-estimate').style.display = _entryMode==='estimate' ? 'block' : 'none';
    document.getElementById('entry-manual').style.display   = _entryMode==='manual'   ? 'block' : 'none';
    // Hide parsed preview when switching away
    if (_entryMode !== 'estimate') {
      document.getElementById('parsed-preview-card').style.display = 'none';
      _parsedItems = [];
    }
  });
});

// ── Parsed items state (estimate mode) ──
let _parsedItems = [];

function parseMealAndShow() {
  const text = document.getElementById('meal-text-input').value.trim();
  if (!text) { toast('Type a meal description first'); return; }
  _parsedItems = parseMeal(text);
  if (!_parsedItems.length) { toast('Could not parse that'); return; }
  renderParsedPreview();
  document.getElementById('parsed-preview-card').style.display = 'block';
  document.getElementById('parsed-preview-card').scrollIntoView({ behavior:'smooth', block:'nearest' });
}

function renderParsedPreview() {
  document.getElementById('parsed-items-list').innerHTML = _parsedItems.map((item,i) => `
    <div class="parsed-item">
      <div class="pi-name">${item.name}</div>
      <span class="pi-badge ${item.match}">${item.match}</span>
      <div class="pi-edit-group">
        <div>
          <input class="pi-input" type="number" inputmode="decimal" id="pi-kcal-${i}" value="${item.kcal}" />
          <div class="pi-input-label">kcal</div>
        </div>
        <div>
          <input class="pi-input" type="number" inputmode="decimal" id="pi-pro-${i}" value="${item.pro}" />
          <div class="pi-input-label">g pro</div>
        </div>
      </div>
    </div>`).join('');
  updateParsedTotals();
  _parsedItems.forEach((_,i) => {
    document.getElementById(`pi-kcal-${i}`).addEventListener('input', updateParsedTotals);
    document.getElementById(`pi-pro-${i}`).addEventListener('input',  updateParsedTotals);
  });
}

function updateParsedTotals() {
  let k=0, p=0;
  _parsedItems.forEach((_,i) => {
    k += parseFloat(document.getElementById(`pi-kcal-${i}`)?.value||0);
    p += parseFloat(document.getElementById(`pi-pro-${i}`)?.value||0);
  });
  document.getElementById('parsed-totals-row').innerHTML = `
    <div class="parsed-total-item"><div class="ptv color-cal">${Math.round(k)}</div><div class="ptl">kcal</div></div>
    <div class="parsed-total-item"><div class="ptv color-pro">${p.toFixed(1)}</div><div class="ptl">g protein</div></div>`;
}

function saveParsedMeal() {
  nutCheckRollover();
  let totalKcal=0, totalPro=0;
  _parsedItems.forEach((item,i) => {
    item.kcal = parseFloat(document.getElementById(`pi-kcal-${i}`)?.value||0);
    item.pro  = parseFloat(document.getElementById(`pi-pro-${i}`)?.value||0);
    totalKcal += item.kcal; totalPro += item.pro;
  });
  addEntry({
    id:   Date.now(), time: Date.now(),
    desc: document.getElementById('meal-text-input').value.trim(),
    kcal: Math.round(totalKcal), pro: Math.round(totalPro*10)/10,
    type: 'estimate',
  });
  _parsedItems = [];
  document.getElementById('parsed-preview-card').style.display = 'none';
  document.getElementById('meal-text-input').value = '';
  renderNut();
  toast('Meal saved');
}

function saveManualEntry() {
  nutCheckRollover();
  const label = document.getElementById('manual-label').value.trim() || 'Custom entry';
  const kcal  = parseFloat(document.getElementById('manual-kcal').value) || 0;
  const pro   = parseFloat(document.getElementById('manual-pro').value)  || 0;
  if (kcal === 0 && pro === 0) { toast('Enter at least calories or protein'); return; }
  addEntry({ id:Date.now(), time:Date.now(), desc:label, kcal, pro, type:'manual' });
  document.getElementById('manual-label').value = '';
  document.getElementById('manual-kcal').value  = '';
  document.getElementById('manual-pro').value   = '';
  renderNut();
  toast('Entry added');
}

// ── Presets ──
function getPresets() { return nutState.presets || []; }

function saveAsPreset() {
  const name  = document.getElementById('manual-label').value.trim() || 'Preset';
  const kcal  = parseFloat(document.getElementById('manual-kcal').value) || 0;
  const pro   = parseFloat(document.getElementById('manual-pro').value)  || 0;
  if (kcal === 0 && pro === 0) { toast('Enter values first'); return; }
  nutState.presets = nutState.presets || [];
  nutState.presets.push({ id:Date.now(), name, kcal, pro });
  saveNut();
  renderPresets();
  toast(`"${name}" saved as preset`);
}

function addPresetToLog(id) {
  nutCheckRollover();
  const preset = getPresets().find(p=>p.id===id);
  if (!preset) return;
  addEntry({ id:Date.now(), time:Date.now(), desc:preset.name, kcal:preset.kcal, pro:preset.pro, type:'manual' });
  renderNut();
  toast(`${preset.name} added`);
}
window.addPresetToLog = addPresetToLog;

function deletePreset(id) {
  nutState.presets = (nutState.presets||[]).filter(p=>p.id!==id);
  saveNut();
  renderPresets();
  renderPresetsManager();
}
window.deletePreset = deletePreset;

function renderPresets() {
  const presets = getPresets();
  const el      = document.getElementById('presets-list');
  if (!el) return;
  if (presets.length === 0) {
    el.innerHTML = '<div class="preset-empty">No presets yet. Create one in Manual entry mode.</div>';
    return;
  }
  el.innerHTML = presets.map(p => `
    <div class="preset-item">
      <div class="preset-info">
        <div class="preset-name">${p.name}</div>
        <div class="preset-macros">${p.kcal} kcal &middot; ${p.pro}g protein</div>
      </div>
      <button class="preset-add-btn" onclick="addPresetToLog(${p.id})">+ Add</button>
    </div>`).join('');
}

function renderPresetsManager() {
  const presets = getPresets();
  const el = document.getElementById('presets-manager-list');
  if (!el) return;
  if (presets.length === 0) {
    el.innerHTML = '<div class="preset-empty">No presets saved yet.</div>'; return;
  }
  el.innerHTML = presets.map(p => `
    <div class="preset-item">
      <div class="preset-info">
        <div class="preset-name">${p.name}</div>
        <div class="preset-macros">${p.kcal} kcal &middot; ${p.pro}g protein</div>
      </div>
      <button class="preset-del-btn" onclick="deletePreset(${p.id})">✕</button>
    </div>`).join('');
}

document.getElementById('save-as-preset-btn').addEventListener('click', saveAsPreset);
document.getElementById('manual-save-btn').addEventListener('click', saveManualEntry);
document.getElementById('parse-meal-btn').addEventListener('click', parseMealAndShow);
document.getElementById('meal-text-input').addEventListener('keydown', e => {
  if (e.key==='Enter'&&!e.shiftKey) { e.preventDefault(); parseMealAndShow(); }
});
document.getElementById('parsed-save-btn').addEventListener('click', saveParsedMeal);
document.getElementById('parsed-cancel-btn').addEventListener('click', () => {
  _parsedItems = [];
  document.getElementById('parsed-preview-card').style.display = 'none';
  document.getElementById('meal-text-input').value = '';
});
document.getElementById('manage-presets-btn').addEventListener('click', () => {
  renderPresetsManager(); openModal('presets-modal');
});
document.getElementById('presets-modal-close').addEventListener('click', () => {
  closeModal('presets-modal'); renderPresets();
});

// ── Supplements ──

function toggleSupplement(id) {
  if (!nutState.supplements) nutState.supplements = {};
  nutState.supplements[id] = !nutState.supplements[id];
  saveNut();
  renderSupplementCard();
}
window.toggleSupplement = toggleSupplement;

function renderSupplementCard() {
  const el = document.getElementById('supp-card-wrap');
  if (!el) return;
  const supps = nutState.supplements || {};
  const rows = SUPPLEMENTS.map(s => {
    const checked = !!supps[s.id];
    const cls     = checked ? 'supp-row checked' : 'supp-row';
    const check   = checked ? '✓' : '';
    const status  = checked ? 'Taken' : 'Not yet';
    // Use single quotes inside the onclick so there is no attribute-quote conflict
    return `<button class="${cls}" onclick='toggleSupplement("${s.id}")' aria-pressed="${checked}" aria-label="${s.label}">
        <span class="supp-check">${check}</span>
        <span class="supp-label">${s.label}</span>
        <span class="supp-status">${status}</span>
      </button>`;
  }).join('');
  el.innerHTML = `<div class="card supp-card"><div class="card-title">SUPPLEMENTS</div>${rows}</div>`;
}

// ── Render Nutrition view ──
function renderNut() {
  nutCheckRollover();
  const settings = loadSettings();
  const totals   = nutTotals();
  const calT     = settings.calTarget;
  const proT     = settings.proTarget;

  // Header date
  document.getElementById('nut-header-date').textContent = fmtDate(nutState.date) || todayStr();

  // ── Progress section ──
  const calRem  = calT - totals.kcal;
  const proRem  = proT - totals.pro;
  const calPct  = calT > 0 ? Math.min(totals.kcal/calT*100, 100) : 0;
  const proPct  = proT > 0 ? Math.min(totals.pro/proT*100,  100) : 0;

  function calFillClass() {
    if (calPct >= 100) return 'over';
    if (calPct >= 85)  return 'warn';
    return '';
  }
  function calSubClass() {
    if (calRem < -200) return 'over';
    if (calRem < 200)  return 'warn';
    return '';
  }
  function calSubText() {
    if (calRem < 0) return `${Math.abs(Math.round(calRem))} kcal above target`;
    if (calRem === 0) return 'Calorie target reached!';
    return `${Math.round(calRem)} kcal remaining`;
  }
  function proSubClass() {
    if (proRem < 0) return 'over';
    if (proRem < 20) return 'warn';
    return '';
  }
  function proSubText() {
    if (proRem < 0) return `${Math.abs(Math.round(proRem))}g above target`;
    if (proRem === 0) return 'Protein target reached!';
    return `${Math.round(proRem)}g protein remaining`;
  }

  document.getElementById('nut-progress-section').innerHTML = `
    <div class="progress-card">
      <div class="progress-header">
        <span class="progress-label">Calories</span>
        <span class="progress-values">${totals.kcal} / ${calT} kcal</span>
      </div>
      <div class="progress-bar-wrap">
        <div class="progress-bar">
          <div class="progress-fill ${calFillClass()}" style="width:${calPct}%"></div>
        </div>
      </div>
      <div class="progress-sub ${calSubClass()}">${calSubText()}</div>
    </div>
    <div class="progress-card" style="margin-bottom:12px">
      <div class="progress-header">
        <span class="progress-label">Protein</span>
        <span class="progress-values">${totals.pro}g / ${proT}g</span>
      </div>
      <div class="progress-bar-wrap">
        <div class="progress-bar">
          <div class="progress-fill green ${proPct>=100?'over':''}" style="width:${proPct}%"></div>
        </div>
      </div>
      <div class="progress-sub ${proSubClass()}">${proSubText()}</div>
    </div>`;

  // New day button
  document.getElementById('nut-newday-section').innerHTML =
    `<button class="newday-btn" id="nut-newday-btn-el">↻ Start New Day</button>`;
  document.getElementById('nut-newday-btn-el').addEventListener('click', () => nutNewDay(false));

  // Insight
  let insight = '';
  const proRatio = proT > 0 ? totals.pro/proT : 0;
  if (proRatio < 0.5)        insight = 'Protein is still low for today.';
  else if (proRatio < 0.85)  insight = 'Getting close to your protein target.';
  else if (proRatio < 1.1)   insight = 'Protein target reached!';
  else                       insight = 'Protein well over target today.';
  if (calRem < -200)         insight += ' Calories are above target.';
  else if (calRem > 0)       insight += ` ${Math.round(calRem)} kcal still to go.`;
  document.getElementById('nut-insight-wrap').innerHTML = `<div class="insight-card">${insight}</div>`;

  // Meal log
  const logEl = document.getElementById('nut-meal-log');
  if (nutState.entries.length === 0) {
    logEl.innerHTML = '<div class="empty-state"><span class="es-icon">◈</span>No meals yet today.</div>';
  } else {
    logEl.innerHTML = [...nutState.entries].reverse().map(e => `
      <div class="log-entry">
        <div class="log-entry-header">
          <span class="log-time">${fmtTime(e.time)}</span>
          <span class="log-macros">
            ${e.kcal} kcal &middot; ${e.pro}g
            <span class="log-type-badge ${e.type||'manual'}">${e.type==='estimate'?'est':'manual'}</span>
          </span>
          <div class="log-actions">
            <button class="log-action-btn" onclick="openEditEntry(${e.id})">✎</button>
            <button class="log-action-btn log-del-btn" onclick="deleteEntry(${e.id})">✕</button>
          </div>
        </div>
        <div class="log-desc">${e.desc}</div>
      </div>`).join('');
  }

  renderPresets();
  renderSupplementCard();
}


/* ═══════════════════════════════════════════════
   10. HISTORY / CHARTS VIEW
═══════════════════════════════════════════════ */

function nutAllHistory() {
  // Merge saved history with today's live values
  const totals = nutTotals();
  return { ...nutState.history, [nutState.date]: { kcal:totals.kcal, pro:totals.pro } };
}

function renderCharts() {
  nutCheckRollover();
  cigCheckRollover();
  const settings = loadSettings();
  const days7    = lastNDays(7);

  const nutH = nutAllHistory();
  const cigH = cigAllHistory();

  const vals7kcal = days7.map(d => nutH[d]?.kcal || 0);
  const vals7pro  = days7.map(d => nutH[d]?.pro  || 0);
  const vals7cig  = days7.map(d => cigH[d]        || 0);

  const avg7kcal = vals7kcal.reduce((a,b)=>a+b,0)/7;
  const avg7pro  = vals7pro.reduce((a,b)=>a+b,0)/7;
  const avg7cig  = vals7cig.reduce((a,b)=>a+b,0)/7;

  // Averages card
  document.getElementById('history-avg-card').innerHTML = `
    <div class="card-title">7-DAY AVERAGES</div>
    <div class="avg-grid">
      <div class="avg-item"><div class="av color-cal">${Math.round(avg7kcal)}</div><div class="al">kcal/day</div></div>
      <div class="avg-item"><div class="av color-pro">${avg7pro.toFixed(1)}g</div><div class="al">protein/day</div></div>
      <div class="avg-item"><div class="av color-cig">${avg7cig.toFixed(1)}</div><div class="al">cigs/day</div></div>
    </div>`;

  // Charts
  renderBarChart('chart-cal', days7, vals7kcal, 'blue', settings.calTarget, `${settings.calTarget} kcal`, '#4a9edd');
  renderBarChart('chart-pro', days7, vals7pro,  'green', settings.proTarget, `${settings.proTarget}g`,    '#52cc8f');
  renderBarChart('chart-cig', days7, vals7cig,  '');

  // Nutrition history list
  const nutHistDays = Object.keys(nutH).sort((a,b)=>b.localeCompare(a)).slice(0,14);
  const nutEl = document.getElementById('nut-history-list');
  if (nutHistDays.length === 0) {
    nutEl.innerHTML = '<div class="empty-state">No history yet.</div>';
  } else {
    nutEl.innerHTML = nutHistDays.map(d => {
      const h = nutH[d]||{};
      return `<div class="history-row">
        <div class="hr-date">${dayLabel(d)}<span>${d}</span></div>
        <div class="hr-val">
          <span class="v-cal">${h.kcal||0}</span>
          <span class="v-sep"> kcal</span>
          <span class="v-pro">${h.pro||0}g</span>
        </div>
      </div>`;
    }).join('');
  }

  // Cigarette history list
  const cigHistDays = Object.keys(cigH).sort((a,b)=>b.localeCompare(a)).slice(0,14);
  const cigEl = document.getElementById('cig-history-list');
  if (cigHistDays.length === 0) {
    cigEl.innerHTML = '<div class="empty-state">No cigarette history yet.</div>';
  } else {
    cigEl.innerHTML = cigHistDays.map(d => `
      <div class="history-row">
        <div class="hr-date">${dayLabel(d)}<span>${d}</span></div>
        <div class="hr-cig-val">${cigH[d]}</div>
      </div>`).join('');
  }
}


/* ═══════════════════════════════════════════════
   11. SETTINGS
═══════════════════════════════════════════════ */

function renderSettings() {
  const s = loadSettings();
  document.getElementById('set-cal-target').value = s.calTarget;
  document.getElementById('set-pro-target').value = s.proTarget;
  applyTheme(s.themeMode || 'dark');
}

function saveSettingsAction() {
  const s = loadSettings();
  s.calTarget = parseInt(document.getElementById('set-cal-target').value) || 2000;
  s.proTarget = parseInt(document.getElementById('set-pro-target').value) || 140;
  save(KEYS.SETTINGS, s);
  toast('Targets saved');
}

document.getElementById('save-settings-btn').addEventListener('click', saveSettingsAction);

// Theme buttons
['light','dark','auto'].forEach(mode => {
  document.getElementById(`theme-${mode}`).addEventListener('click', () => {
    const s = loadSettings();
    s.themeMode = mode;
    save(KEYS.SETTINGS, s);
    applyTheme(mode);
  });
});

// Export
document.getElementById('export-btn').addEventListener('click', () => {
  const data = { version:2, exported:new Date().toISOString(), nut:nutState, cig:cigState, settings:loadSettings() };
  const blob = new Blob([JSON.stringify(data,null,2)], { type:'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a'); a.href=url; a.download=`tracker-${todayStr()}.json`; a.click();
  URL.revokeObjectURL(url);
  toast('Data exported');
});

// Import
document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file-input').click());
document.getElementById('import-file-input').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const data = JSON.parse(ev.target.result);
      if (data.nut)      { save(KEYS.NUT, data.nut);      nutState = data.nut; }
      if (data.cig)      { save(KEYS.CIG, data.cig);      cigState = data.cig; }
      if (data.settings) { save(KEYS.SETTINGS, data.settings); applyTheme(data.settings.themeMode||'dark'); }
      toast('Data imported');
      renderNut(); updateCigFab();
    } catch { toast('Import failed — invalid file'); }
  };
  r.readAsText(file);
  e.target.value = '';
});

// Reset
document.getElementById('reset-btn').addEventListener('click', () => openModal('reset-modal'));
document.getElementById('reset-cancel').addEventListener('click', () => closeModal('reset-modal'));
document.getElementById('reset-confirm').addEventListener('click', () => {
  [KEYS.NUT, KEYS.CIG, KEYS.SETTINGS].forEach(k => localStorage.removeItem(k));
  nutState = { date:todayStr(), entries:[], history:{}, presets:[] };
  cigState = { date:todayStr(), count:0, history:{}, actions:[] };
  closeModal('reset-modal');
  toast('All data deleted');
  renderNut(); updateCigFab();
});


/* ═══════════════════════════════════════════════
   12. INIT
═══════════════════════════════════════════════ */

(function init() {
  // Theme
  loadTheme();

  // Rollover checks on startup
  cigCheckRollover();
  nutCheckRollover();

  // Render initial view
  renderNut();
  updateCigFab();

  // Periodic rollover check (every 60s) for long sessions
  setInterval(() => {
    const cigNeedsRoll = cigState.date !== todayStr();
    const nutNeedsRoll = nutState.date !== todayStr();
    cigCheckRollover();
    nutCheckRollover();
    updateCigFab();
    if (cigNeedsRoll || nutNeedsRoll) {
      const active = document.querySelector('.view.active')?.id;
      if (active === 'view-nut')    renderNut();
      if (active === 'view-charts') renderCharts();
    }
  }, 60_000);
})();
