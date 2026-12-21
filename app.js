// Y3T Pro Main Application Engine
// Instant Local Auto-Save + Optional Multi-Device Cloud Auto-Sync (Supabase REST)

const STORAGE_KEY = 'y3t_pro_state_v1';
const SYNC_CFG_KEY = 'y3t_pro_sync_cfg_v1';

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getDefaultState() {
  return {
    updatedAt: Date.now(),
    cycle: 1,
    week: 1,
    day: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()],
    routines: buildDefaultRoutines(),
    logs: {},       // key: `${cycle}-${week}-${day}` -> { date, restDay, condition: {sleep,fatigue,pain,bw}, exercises: { [exId]: { skipped, memo, sets: [{type,kg,reps,rpe,done}] } } }
    dateMap: {},    // key: 'YYYY-MM-DD' -> { cycle, week, day, completedSets, totalSets, restDay, volume, bw }
    settings: {
      sound: true,
      wakeLock: false,
      startMonday: todayStr(),
      barWeight: 15,
      plates: [25, 20, 15, 10, 5, 2.5, 1.25],
      customExercises: [],
    },
  };
}

let state = loadLocalState();
let syncCfg = loadSyncCfg();
let syncStatus = syncCfg.enabled ? 'synced' : 'local'; // local | syncing | synced | error
let syncTimer = null;

let ui = {
  tab: 'workout',        // workout | focus | calendar | analytics | tools
  toolsSub: 'sync',      // sync | plate | editor | settings
  condOpen: false,
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  analyticsEx: '스미스 인클라인 프레스 (30°)',
  plateTarget: 60,
  plateBar: 15,
  modal: null,           // { type: 'swap'|'add', exIndex }
  modalCat: '전체',
  modalSearch: '',
  restSec: 0,
  restInterval: null,
  workoutStart: null,
  workoutElapsed: 0,
  workoutInterval: null,
  wakeLockObj: null,
};

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw);
    const def = getDefaultState();
    return {
      ...def,
      ...parsed,
      settings: { ...def.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return getDefaultState();
  }
}

function loadSyncCfg() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveSyncCfg(cfg) {
  syncCfg = cfg;
  localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
}

function saveState(skipCloud = false) {
  state.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!skipCloud && isCloudEnabled()) {
    scheduleCloudPush();
  }
}

function showToast(msg) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

// ---------- Cloud Auto-Sync (GitHub Secret Gist + Supabase REST) ----------
function isCloudEnabled() {
  if (!syncCfg.enabled) return false;
  if (syncCfg.provider === 'github') return !!syncCfg.ghToken;
  return !!(syncCfg.url && syncCfg.key && syncCfg.syncId);
}

function scheduleCloudPush() {
  syncStatus = 'syncing';
  updateSyncPill();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => cloudPush(), 1100);
}

async function ensureGitHubGistId() {
  if (syncCfg.gistId) return syncCfg.gistId;
  const headers = {
    Authorization: `Bearer ${syncCfg.ghToken}`,
    Accept: 'application/vnd.github+json',
  };
  const listRes = await fetch('https://api.github.com/gists?per_page=100', { headers });
  if (!listRes.ok) throw new Error(`GitHub HTTP ${listRes.status}`);
  const gists = await listRes.json();
  const found = gists.find((g) => g.files && g.files['y3t-pro-sync.json']);
  if (found) {
    saveSyncCfg({ ...syncCfg, gistId: found.id });
    return found.id;
  }
  const createRes = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description: 'Y3T Pro Auto Sync (Private)',
      public: false,
      files: { 'y3t-pro-sync.json': { content: JSON.stringify(state) } },
    }),
  });
  if (!createRes.ok) throw new Error(`GitHub Create HTTP ${createRes.status}`);
  const created = await createRes.json();
  saveSyncCfg({ ...syncCfg, gistId: created.id });
  return created.id;
}

async function cloudPush() {
  if (!isCloudEnabled()) return;
  try {
    if (syncCfg.provider === 'github') {
      const gistId = await ensureGitHubGistId();
      const res = await fetch(`https://api.github.com/gists/${gistId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${syncCfg.ghToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          files: { 'y3t-pro-sync.json': { content: JSON.stringify(state) } },
        }),
      });
      if (!res.ok) throw new Error(`GitHub PATCH HTTP ${res.status}`);
    } else {
      const base = syncCfg.url.replace(/\/$/, '');
      const res = await fetch(`${base}/rest/v1/y3t_sync`, {
        method: 'POST',
        headers: {
          apikey: syncCfg.key,
          Authorization: `Bearer ${syncCfg.key}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          id: syncCfg.syncId,
          payload: state,
          updated_at: state.updatedAt,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }
    syncStatus = 'synced';
  } catch (err) {
    console.error('Cloud push failed:', err);
    syncStatus = 'error';
  }
  updateSyncPill();
}

async function cloudPull(silent = true) {
  if (!isCloudEnabled()) return;
  syncStatus = 'syncing';
  updateSyncPill();
  try {
    let remote = null;
    if (syncCfg.provider === 'github') {
      const gistId = await ensureGitHubGistId();
      const res = await fetch(`https://api.github.com/gists/${gistId}`, {
        headers: {
          Authorization: `Bearer ${syncCfg.ghToken}`,
          Accept: 'application/vnd.github+json',
        },
      });
      if (!res.ok) throw new Error(`GitHub GET HTTP ${res.status}`);
      const gist = await res.json();
      const raw = gist.files?.['y3t-pro-sync.json']?.content;
      if (raw) remote = JSON.parse(raw);
    } else {
      const base = syncCfg.url.replace(/\/$/, '');
      const res = await fetch(
        `${base}/rest/v1/y3t_sync?id=eq.${encodeURIComponent(syncCfg.syncId)}&select=payload,updated_at`,
        {
          headers: {
            apikey: syncCfg.key,
            Authorization: `Bearer ${syncCfg.key}`,
          },
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (rows.length > 0 && rows[0].payload) remote = rows[0].payload;
    }

    if (remote) {
      if ((remote.updatedAt || 0) > (state.updatedAt || 0)) {
        state = { ...getDefaultState(), ...remote };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        render();
        if (!silent) showToast('☁️ 다른 기기의 최신 기록을 불러왔습니다!');
      } else if ((state.updatedAt || 0) > (remote.updatedAt || 0)) {
        await cloudPush();
      }
    } else {
      await cloudPush();
    }
    syncStatus = 'synced';
  } catch (err) {
    console.error('Cloud pull failed:', err);
    syncStatus = 'error';
    if (!silent) showToast('⚠️ 동기화 연결을 확인해 주세요. (토큰/권한 확인)');
  }
  updateSyncPill();
}

function updateSyncPill() {
  const el = document.getElementById('syncPill');
  if (!el) return;
  if (!syncCfg.enabled) {
    el.className = 'sync-pill offline';
    el.textContent = '📱 로컬 자동저장';
  } else if (syncStatus === 'syncing') {
    el.className = 'sync-pill syncing';
    el.textContent = '🔄 동기화 중...';
  } else if (syncStatus === 'error') {
    el.className = 'sync-pill error';
    el.textContent = '⚠️ 동기화 오류';
  } else {
    el.className = 'sync-pill';
    el.textContent = '☁️ 자동 동기화됨';
  }
}

// ---------- Audio Beep & Wake Lock ----------
function playBeep() {
  if (!state.settings.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1174].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.18, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16);
      osc.stop(ctx.currentTime + i * 0.16 + 0.15);
    });
  } catch {}
}

async function applyWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (state.settings.wakeLock && !ui.wakeLockObj) {
      ui.wakeLockObj = await navigator.wakeLock.request('screen');
    } else if (!state.settings.wakeLock && ui.wakeLockObj) {
      await ui.wakeLockObj.release();
      ui.wakeLockObj = null;
    }
  } catch {}
}

// ---------- Workout Log Helpers ----------
function logKey(c = state.cycle, w = state.week, d = state.day) {
  return `${c}-${w}-${d}`;
}

function getCurrentExercises() {
  const wk = state.routines[state.week] || state.routines[1];
  return wk[state.day] || [];
}

function ensureDayLog(c = state.cycle, w = state.week, d = state.day) {
  const k = logKey(c, w, d);
  if (!state.logs[k]) {
    state.logs[k] = {
      date: todayStr(),
      restDay: false,
      condition: { sleep: '', fatigue: '', pain: '', bw: '' },
      exercises: {},
    };
  }
  const exList = (state.routines[w] || state.routines[1])[d] || [];
  exList.forEach((ex) => {
    if (!state.logs[k].exercises[ex.id]) {
      const sets = [];
      for (let i = 0; i < (ex.warmups || 0); i++) {
        sets.push({ type: 'W', kg: '', reps: '', rpe: '', done: false });
      }
      for (let i = 0; i < (ex.sets || 3); i++) {
        sets.push({ type: 'N', kg: '', reps: '', rpe: '', done: false });
      }
      state.logs[k].exercises[ex.id] = { skipped: false, memo: '', sets };
    }
  });
  return state.logs[k];
}

function updateDateSummary() {
  const log = ensureDayLog();
  const exList = getCurrentExercises();
  let completed = 0, total = 0, volume = 0;
  exList.forEach((ex) => {
    const exLog = log.exercises[ex.id];
    if (!exLog || exLog.skipped) return;
    exLog.sets.forEach((s) => {
      total++;
      if (s.done) {
        completed++;
        const kg = parseFloat(s.kg) || 0;
        const rp = parseInt(s.reps, 10) || 0;
        volume += kg * rp;
      }
    });
  });
  const dStr = log.date || todayStr();
  state.dateMap[dStr] = {
    cycle: state.cycle,
    week: state.week,
    day: state.day,
    completedSets: completed,
    totalSets: total,
    restDay: !!log.restDay,
    volume: Math.round(volume),
    bw: log.condition?.bw || '',
  };
}

// Historical 1RM & PR & Coaching Engine
function getExerciseHistory(exName) {
  const entries = [];
  Object.entries(state.logs).forEach(([k, log]) => {
    const [c, w, d] = k.split('-');
    const exList = (state.routines[w] || state.routines[1])?.[d] || [];
    exList.forEach((ex) => {
      if (ex.name !== exName) return;
      const exLog = log.exercises?.[ex.id];
      if (!exLog || exLog.skipped) return;
      let best1rm = 0, bestKg = 0, bestReps = 0, vol = 0, allHitTop = true, workingCount = 0;
      exLog.sets.forEach((s) => {
        if (!s.done || s.type === 'W') return;
        const kg = parseFloat(s.kg) || 0;
        const rp = parseInt(s.reps, 10) || 0;
        if (kg <= 0 || rp <= 0) return;
        workingCount++;
        vol += kg * rp;
        const rm = calc1RM(kg, rp);
        if (rm > best1rm) { best1rm = rm; bestKg = kg; bestReps = rp; }
        if (rp < ex.repMax) allHitTop = false;
      });
      if (workingCount > 0) {
        entries.push({
          key: k, cycle: Number(c), week: Number(w), day: d,
          date: log.date || '', best1rm, bestKg, bestReps, vol, allHitTop,
        });
      }
    });
  });
  return entries.sort((a, b) => (a.date > b.date ? 1 : -1));
}

function getSmartRecommendation(ex) {
  const hist = getExerciseHistory(ex.name);
  if (hist.length === 0) return null;
  const last = hist[hist.length - 1];
  const sameWeek = [...hist].reverse().find((h) => h.week === state.week && h.key !== logKey());
  let recKg = last.bestKg;
  let reason = '직전 기록 기준';

  if (sameWeek) {
    if (sameWeek.allHitTop) {
      recKg = round25(sameWeek.bestKg + 2.5);
      reason = `지난 ${state.week}주차 목표 상한 달성 → +2.5kg 증량 추천`;
    } else {
      recKg = sameWeek.bestKg;
      reason = `지난 ${state.week}주차 무게 유지 후 횟수 증량`;
    }
  } else if (last.best1rm > 0) {
    const targetMid = Math.round((ex.repMin + ex.repMax) / 2);
    recKg = round25(last.best1rm / (1 + targetMid / 30));
    reason = `추정 1RM(${last.best1rm}kg) 기반 ${targetMid}회 맞춤 추천`;
  }

  // Plateau detection: last 3 sessions with no 1RM increase
  let plateau = false;
  if (hist.length >= 3) {
    const recent3 = hist.slice(-3);
    if (recent3[2].best1rm <= recent3[0].best1rm) {
      plateau = true;
    }
  }
  return { recKg, reason, best1rm: Math.max(...hist.map((h) => h.best1rm)), plateau };
}

function isSetPR(exName, kg, reps) {
  const rm = calc1RM(kg, reps);
  if (rm <= 0) return false;
  const hist = getExerciseHistory(exName).filter((h) => h.key !== logKey());
  if (hist.length === 0) return false;
  const prevMax = Math.max(...hist.map((h) => h.best1rm));
  return rm > prevMax;
}

// ---------- Rest Timer ----------
function startRestTimer(sec) {
  clearInterval(ui.restInterval);
  ui.restSec = sec;
  renderTimerOnly();
  ui.restInterval = setInterval(() => {
    ui.restSec--;
    if (ui.restSec <= 0) {
      ui.restSec = 0;
      clearInterval(ui.restInterval);
      playBeep();
      showToast('⏰ 휴식 종료! 다음 세트를 시작하세요.');
    }
    renderTimerOnly();
  }, 1000);
}

function stopRestTimer() {
  clearInterval(ui.restInterval);
  ui.restSec = 0;
  renderTimerOnly();
}

function renderTimerOnly() {
  const el = document.getElementById('restReadout');
  if (el) {
    const m = Math.floor(ui.restSec / 60);
    const s = ui.restSec % 60;
    el.textContent = ui.restSec > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00';
  }
}

function toggleWorkoutTimer() {
  if (ui.workoutStart) {
    clearInterval(ui.workoutInterval);
    ui.workoutStart = null;
    render();
  } else {
    ui.workoutStart = Date.now() - ui.workoutElapsed * 1000;
    ui.workoutInterval = setInterval(() => {
      ui.workoutElapsed = Math.floor((Date.now() - ui.workoutStart) / 1000);
      const el = document.getElementById('workoutElapsed');
      if (el) {
        const m = Math.floor(ui.workoutElapsed / 60);
        const s = ui.workoutElapsed % 60;
        el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }, 1000);
    render();
  }
}

// ---------- Actions ----------
function autoFillWeights() {
  const log = ensureDayLog();
  const exList = getCurrentExercises();
  let filled = 0;
  exList.forEach((ex) => {
    const rec = getSmartRecommendation(ex);
    if (!rec) return;
    const exLog = log.exercises[ex.id];
    const warmups = exLog.sets.filter((s) => s.type === 'W');
    const wuCalc = calcWarmupWeights(rec.recKg, warmups.length);
    let wi = 0;
    exLog.sets.forEach((s) => {
      if (s.type === 'W') {
        if (!s.kg && wuCalc[wi]) { s.kg = wuCalc[wi].kg; s.reps = wuCalc[wi].reps; filled++; }
        wi++;
      } else if (s.type === 'D') {
        if (!s.kg) { s.kg = round25(rec.recKg * 0.75); s.reps = ex.repMin; filled++; }
      } else {
        if (!s.kg) { s.kg = rec.recKg; s.reps = ex.repMin; filled++; }
      }
    });
  });
  saveState();
  render();
  showToast(filled > 0 ? `⚖️ ${filled}개 세트에 추천 무게를 채웠습니다.` : '채울 이전 기록이 없거나 이미 입력되어 있습니다.');
}

function autoFillWarmups() {
  const log = ensureDayLog();
  const exList = getCurrentExercises();
  let count = 0;
  exList.forEach((ex) => {
    const exLog = log.exercises[ex.id];
    const firstWork = exLog.sets.find((s) => s.type === 'N' && parseFloat(s.kg) > 0);
    if (!firstWork) return;
    const warmups = exLog.sets.filter((s) => s.type === 'W');
    const wuCalc = calcWarmupWeights(firstWork.kg, warmups.length);
    warmups.forEach((s, idx) => {
      if (wuCalc[idx]) {
        s.kg = wuCalc[idx].kg;
        s.reps = wuCalc[idx].reps;
        count++;
      }
    });
  });
  saveState();
  render();
  showToast(count > 0 ? `🔥 워밍업 ${count}세트 무게를 자동 계산했습니다.` : '본세트 무게를 먼저 입력해 주세요.');
}

function addDeloadWeek() {
  const nextW = Math.max(...Object.keys(state.routines).map(Number)) + 1;
  const base = JSON.parse(JSON.stringify(state.routines[1]));
  Object.keys(base).forEach((d) => {
    base[d].forEach((ex) => {
      ex.sets = Math.max(1, Math.round(ex.sets * 0.6));
      ex.rpe = '6~7';
      ex.cue = '디로딩 주간 · 평소의 70% 무게로 피로 회복';
    });
  });
  state.routines[nextW] = base;
  state.week = nextW;
  saveState();
  render();
  showToast(`🌿 ${nextW}주차 디로딩 주간이 추가되었습니다.`);
}

// ---------- SVG Chart Helper ----------
function renderLineChart(points, color = '#38bdf8', unit = 'kg') {
  if (!points || points.length === 0) {
    return `<div class="muted" style="padding:24px;text-align:center;">기록이 1개 이상 쌓이면 그래프가 표시됩니다.</div>`;
  }
  const w = 520, h = 160, pad = 28;
  const vals = points.map((p) => p.y);
  const minV = Math.min(...vals) * 0.95;
  const maxV = Math.max(...vals) * 1.05 || 10;
  const range = maxV - minV || 1;

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? w / 2 : pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.y - minV) / range) * (h - pad * 2);
    return { x, y, ...p };
  });

  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const dots = coords.map((c) => `
    <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="${color}" stroke="#090f1a" stroke-width="2"/>
    <text x="${c.x.toFixed(1)}" y="${(c.y - 9).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="700">${c.y}${unit}</text>
    <text x="${c.x.toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#64748b" font-size="9">${c.label}</text>
  `).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="rgba(148,163,184,0.2)"/>
      ${coords.length > 1 ? `<polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" points="${poly}"/>` : ''}
      ${dots}
    </svg>
  `;
}

// ---------- Render Views ----------
function renderWorkoutView() {
  const log = ensureDayLog();
  const exList = getCurrentExercises();
  const weekKeys = Object.keys(state.routines).map(Number).sort((a, b) => a - b);
  const wMeta = WEEK_META[state.week] || { name: `${state.week}주차 디로딩`, desc: '피로 회복 · 평소 대비 세트 60% · 무게 70% · RPE 6~7' };

  let doneCount = 0, totalCount = 0;
  exList.forEach((ex) => {
    const el = log.exercises[ex.id];
    if (!el || el.skipped) return;
    el.sets.forEach((s) => { totalCount++; if (s.done) doneCount++; });
  });

  // Assign letter badges (A, B, C1, C2...)
  const badges = [];
  let charCode = 65;
  for (let i = 0; i < exList.length; i++) {
    const ex = exList[i];
    const prev = exList[i - 1];
    if (prev && prev.supersetNext) {
      badges.push(String.fromCharCode(charCode - 1) + '2');
    } else if (ex.supersetNext) {
      badges.push(String.fromCharCode(charCode) + '1');
      charCode++;
    } else {
      badges.push(String.fromCharCode(charCode));
      charCode++;
    }
  }

  const weekTabsHtml = weekKeys.map((w) => {
    const label = WEEK_META[w]?.name || `${w}주차 디로딩`;
    return `<button class="pill-tab ${state.week === w ? 'active' : ''}" onclick="setWeek(${w})">${label}</button>`;
  }).join('') + `<button class="pill-tab" onclick="addDeloadWeek()">＋ 디로딩 추가</button>`;

  const dayTabsHtml = DAYS.map((d) =>
    `<button class="pill-tab ${state.day === d.id ? 'active' : ''}" onclick="setDay('${d.id}')">${d.label}</button>`
  ).join('');

  const sundayHtml = state.day === 'sun' && exList.length === 0 ? `
    <div class="panel" style="text-align:center;">
      <div style="font-size:28px;margin-bottom:6px;">☀️</div>
      <div style="font-weight:700;margin-bottom:6px;">일요일은 자유 운동 날이에요</div>
      <div class="muted" style="margin-bottom:14px;">푹 쉬어도 되고, 부족한 부위 루틴을 가져와 운동할 수 있어요.</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;">
        ${DAYS.slice(0, 6).map((d) => `<button class="btn btn-sm" onclick="importDayToSunday('${d.id}')">📋 ${d.label} 가져오기</button>`).join('')}
      </div>
    </div>
  ` : '';

  const cardsHtml = exList.map((ex, idx) => {
    const exLog = log.exercises[ex.id];
    const rec = getSmartRecommendation(ex);
    const hasPR = exLog.sets.some((s) => s.done && s.type !== 'W' && isSetPR(ex.name, s.kg, s.reps));
    const isSuperset = ex.supersetNext || (exList[idx - 1] && exList[idx - 1].supersetNext);

    const rowsHtml = exLog.sets.map((s, si) => {
      const typeLabel = s.type === 'W' ? 'W' : s.type === 'D' ? 'D' : (si + 1);
      const phKg = rec ? rec.recKg : 'kg';
      const phRep = ex.repMin;
      return `
        <tr class="set-row ${s.done ? 'done' : ''}">
          <td><button class="set-type-btn ${s.type}" onclick="cycleSetType('${ex.id}',${si})" title="탭하여 본세트/W/D 전환">${typeLabel}</button></td>
          <td>
            <div class="stepper-mini">
              <button class="step-btn" onclick="stepVal('${ex.id}',${si},'kg',-2.5)">−</button>
              <input class="num-input" type="number" step="0.5" placeholder="${phKg}" value="${s.kg}"
                onchange="updateSet('${ex.id}',${si},'kg',this.value)"/>
              <button class="step-btn" onclick="stepVal('${ex.id}',${si},'kg',2.5)">+</button>
            </div>
          </td>
          <td>
            <div class="stepper-mini">
              <button class="step-btn" onclick="stepVal('${ex.id}',${si},'reps',-1)">−</button>
              <input class="num-input" style="width:48px" type="number" placeholder="${phRep}" value="${s.reps}"
                onchange="updateSet('${ex.id}',${si},'reps',this.value)"/>
              <button class="step-btn" onclick="stepVal('${ex.id}',${si},'reps',1)">+</button>
            </div>
          </td>
          <td>
            <input class="num-input" style="width:44px" type="number" step="0.5" placeholder="${ex.rpe}" value="${s.rpe}"
              onchange="updateSet('${ex.id}',${si},'rpe',this.value)"/>
          </td>
          <td>
            <button class="done-btn ${s.done ? 'checked' : ''}" onclick="toggleSetDone('${ex.id}',${si},${ex.rest || 60},${!!ex.supersetNext})">✓</button>
          </td>
          <td>
            <button style="color:var(--text-dim);font-size:15px;padding:4px;" onclick="removeSet('${ex.id}',${si})">×</button>
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="ex-card ${isSuperset ? 'superset-linked' : ''} ${exLog.skipped ? 'skipped' : ''}">
        <div class="ex-head">
          <div class="ex-title-wrap">
            <span class="ex-badge">${badges[idx]}</span>
            <span class="ex-name">${ex.name}</span>
            <span class="muscle-pill">${ex.muscle}</span>
            ${hasPR ? `<span class="pr-pill">🏆 NEW PR</span>` : ''}
          </div>
          <button class="btn btn-sm" onclick="openExerciseModal('swap', ${idx})">🔄 변경</button>
        </div>
        <div class="ex-meta">
          ${ex.warmups ? `웜업 ${ex.warmups} + ` : ''}본 ${ex.sets}세트 × ${ex.repMin}~${ex.repMax}회 · RPE ${ex.rpe} · ${ex.supersetNext ? '쉬지 않고 다음 운동(슈퍼세트)' : `휴식 ${ex.rest}초`}
          ${ex.dropLast ? ' · 마지막 드롭' : ''}
        </div>
        ${ex.cue ? `<div class="ex-cue">💡 ${ex.cue}</div>` : ''}
        ${rec ? `<div class="coach-tip">🤖 코치: ${rec.reason}${rec.plateau ? ' · ⚠️ 3회 정체기 감지! (무게 -10% 디로딩 또는 대체 운동 추천)' : ''}</div>` : ''}
        <table class="set-table">
          <thead><tr><th>세트</th><th>kg</th><th>회</th><th>RPE</th><th>완료</th><th></th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="ex-footer">
          <button class="btn btn-sm" onclick="addSet('${ex.id}','N')">+ 본세트</button>
          <button class="btn btn-sm" onclick="addSet('${ex.id}','W')">+ 웜업</button>
          <button class="btn btn-sm" onclick="addSet('${ex.id}','D')">+ 드롭</button>
          ${ex.restPause ? `<button class="btn btn-sm btn-primary" onclick="startRestTimer(10)">⏱ 레스트포즈 10초</button>` : ''}
          <button class="btn btn-sm" onclick="toggleSkipEx('${ex.id}')">${exLog.skipped ? '↩ 다시 포함' : '⏭ 건너뛰기'}</button>
        </div>
        <input class="input" placeholder="메모 (기구 세팅, 자세, 컨디션)" value="${exLog.memo || ''}"
          onchange="updateExMemo('${ex.id}', this.value)"/>
      </div>
    `;
  }).join('');

  return `
    <div class="tab-strip">${weekTabsHtml}</div>
    <div class="phase-banner">
      <span>${wMeta.desc}</span>
      <strong>완료 ${doneCount}/${totalCount}세트</strong>
    </div>
    <div class="tab-strip">${dayTabsHtml}</div>

    <div class="timer-bar">
      <div class="timer-presets">
        ${[10, 30, 60, 90, 120, 180].map((s) =>
          `<button class="timer-chip" onclick="startRestTimer(${s})">${s >= 60 ? `${s / 60}분` : `${s}초`}</button>`
        ).join('')}
      </div>
      <div class="timer-readout">
        <span id="restReadout">${ui.restSec > 0 ? `${Math.floor(ui.restSec / 60)}:${String(ui.restSec % 60).padStart(2, '0')}` : '0:00'}</span>
        ${ui.restSec > 0 ? `<button class="btn btn-sm btn-danger" onclick="stopRestTimer()">정지</button>` : ''}
      </div>
    </div>

    <div class="action-row">
      <button class="btn btn-sm btn-primary" onclick="autoFillWeights()">⚖️ 기록 보고 무게 채우기</button>
      <button class="btn btn-sm" onclick="autoFillWarmups()">🔥 워밍업 자동 계산</button>
      <button class="btn btn-sm ${log.restDay ? 'btn-green' : ''}" onclick="toggleRestDay()">😴 ${log.restDay ? '휴식일 해제' : '이 날은 쉬기'}</button>
      <button class="btn btn-sm" onclick="ui.condOpen=!ui.condOpen;render()">🙂 컨디션·체중</button>
      <button class="btn btn-sm" onclick="toggleWorkoutTimer()">${ui.workoutStart ? `⏹ <span id="workoutElapsed">${String(Math.floor(ui.workoutElapsed/60)).padStart(2,'0')}:${String(ui.workoutElapsed%60).padStart(2,'0')}</span>` : '▶ 운동 시작'}</button>
    </div>

    ${ui.condOpen ? `
      <div class="condition-box">
        <div class="muted">오늘 컨디션 및 체중 (자동 저장됨)</div>
        <div class="condition-grid">
          <div class="field-group"><label>수면 (1~5)</label>
            <select class="input" onchange="updateCond('sleep',this.value)">
              <option value="">-</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${log.condition.sleep==n?'selected':''}>${n}</option>`).join('')}
            </select>
          </div>
          <div class="field-group"><label>피로 (1~5)</label>
            <select class="input" onchange="updateCond('fatigue',this.value)">
              <option value="">-</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${log.condition.fatigue==n?'selected':''}>${n}</option>`).join('')}
            </select>
          </div>
          <div class="field-group"><label>통증 (1~5)</label>
            <select class="input" onchange="updateCond('pain',this.value)">
              <option value="">-</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${log.condition.pain==n?'selected':''}>${n}</option>`).join('')}
            </select>
          </div>
          <div class="field-group"><label>체중 (kg)</label>
            <input class="input" type="number" step="0.1" placeholder="예: 74.5" value="${log.condition.bw || ''}" onchange="updateCond('bw',this.value)"/>
          </div>
        </div>
      </div>
    ` : ''}

    ${sundayHtml}
    <div class="exercise-list two-col">${cardsHtml}</div>
    <div style="display:flex;gap:8px;margin-top:14px;">
      <button class="btn" style="flex:1;" onclick="openExerciseModal('add', -1)">＋ 운동 추가</button>
      <button class="btn" style="flex:1;" onclick="ui.tab='tools';ui.toolsSub='editor';render()">✏️ 루틴 순서·삭제</button>
    </div>
  `;
}

function renderFocusView() {
  const log = ensureDayLog();
  const exList = getCurrentExercises();
  let activeEx = null, activeSetIdx = -1;
  for (const ex of exList) {
    const exLog = log.exercises[ex.id];
    if (!exLog || exLog.skipped) continue;
    const idx = exLog.sets.findIndex((s) => !s.done);
    if (idx !== -1) { activeEx = ex; activeSetIdx = idx; break; }
  }

  if (!activeEx) {
    return `
      <div class="focus-card">
        <div style="font-size:48px;margin-bottom:8px;">🎉</div>
        <h2 style="margin:0 0 8px;">오늘의 모든 세트를 완료했습니다!</h2>
        <div class="muted" style="margin-bottom:18px;">수고하셨습니다. 분석 탭에서 오늘의 볼륨과 1RM 변화를 확인해 보세요.</div>
        <button class="btn btn-primary" onclick="ui.tab='analytics';render()">📊 분석 보러 가기</button>
      </div>
    `;
  }

  const exLog = log.exercises[activeEx.id];
  const s = exLog.sets[activeSetIdx];
  const rec = getSmartRecommendation(activeEx);
  const kgVal = s.kg || (rec ? rec.recKg : 20);
  const repVal = s.reps || activeEx.repMin;

  return `
    <div class="focus-card">
      <div class="muted" style="margin-bottom:4px;">집중 모드 · 세트 ${activeSetIdx + 1} / ${exLog.sets.length} (${s.type === 'W' ? '웜업' : s.type === 'D' ? '드롭' : '본세트'})</div>
      <h2 style="margin:0 0 6px;">${activeEx.name}</h2>
      <div class="muscle-pill" style="display:inline-block;margin-bottom:10px;">${activeEx.muscle} · 목표 ${activeEx.repMin}~${activeEx.repMax}회 · RPE ${activeEx.rpe}</div>
      ${ui.restSec > 0 ? `<div style="font-size:28px;font-weight:900;color:var(--accent);margin:8px 0;">⏱ 휴식 <span id="restReadout">${Math.floor(ui.restSec/60)}:${String(ui.restSec%60).padStart(2,'0')}</span></div>` : ''}

      <div class="focus-big-controls">
        <div class="focus-box">
          <div class="muted">무게 (kg)</div>
          <div class="focus-val">${kgVal}</div>
          <div class="focus-step-row">
            <button onclick="stepVal('${activeEx.id}',${activeSetIdx},'kg',-2.5)">−2.5</button>
            <button onclick="stepVal('${activeEx.id}',${activeSetIdx},'kg',2.5)">+2.5</button>
          </div>
        </div>
        <div class="focus-box">
          <div class="muted">횟수 (회)</div>
          <div class="focus-val">${repVal}</div>
          <div class="focus-step-row">
            <button onclick="stepVal('${activeEx.id}',${activeSetIdx},'reps',-1)">−1</button>
            <button onclick="stepVal('${activeEx.id}',${activeSetIdx},'reps',1)">+1</button>
          </div>
        </div>
      </div>

      <button class="focus-done-btn" onclick="completeFocusSet('${activeEx.id}',${activeSetIdx},${kgVal},${repVal},${activeEx.rest || 60},${!!activeEx.supersetNext})">✓ 세트 완료</button>
      <div style="display:flex;gap:8px;margin-top:12px;">
        <button class="btn" style="flex:1;" onclick="toggleSkipEx('${activeEx.id}')">⏭ 이 운동 건너뛰기</button>
        <button class="btn" style="flex:1;" onclick="ui.tab='workout';render()">📋 목록 보기</button>
      </div>
    </div>
  `;
}

function renderCalendarView() {
  const y = ui.calYear, m = ui.calMonth;
  const firstDow = new Date(y, m, 1).getDay();
  const lastDate = new Date(y, m + 1, 0).getDate();
  const today = todayStr();

  let cells = '';
  for (let i = 0; i < firstDow; i++) cells += `<div></div>`;
  for (let d = 1; d <= lastDate; d++) {
    const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const info = state.dateMap[ds];
    const cls = [
      'cal-cell',
      ds === today ? 'today' : '',
      info && info.completedSets > 0 ? 'done' : '',
      info && info.restDay ? 'rest' : '',
    ].join(' ');
    const badge = info
      ? (info.restDay ? '😴 쉼' : info.completedSets > 0 ? `✓ ${info.completedSets}세트` : '')
      : '';
    cells += `
      <button class="${cls}" onclick="jumpToDate('${ds}')">
        <span style="font-weight:700;">${d}</span>
        <span style="font-size:10px;color:var(--text-sub);">${info ? `${info.cycle}-${info.week}주` : ''}</span>
        <span style="font-size:10px;color:${info?.completedSets ? 'var(--green)' : 'var(--yellow)'};">${badge}</span>
      </button>
    `;
  }

  return `
    <div class="panel">
      <div class="panel-title">
        <span>📅 ${y}년 ${m + 1}월</span>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm" onclick="changeMonth(-1)">◀</button>
          <button class="btn btn-sm" onclick="ui.calYear=new Date().getFullYear();ui.calMonth=new Date().getMonth();render()">오늘</button>
          <button class="btn btn-sm" onclick="changeMonth(1)">▶</button>
        </div>
      </div>
      <div class="cal-grid">
        ${['일','월','화','수','목','금','토'].map(w => `<div class="cal-dow">${w}</div>`).join('')}
        ${cells}
      </div>
    </div>
  `;
}

function renderAnalyticsView() {
  // 1. Exercise 1RM chart
  const allExNames = Array.from(new Set([
    ...EXERCISE_LIBRARY.map((e) => e.name),
    ...Object.values(state.routines).flatMap((w) => Object.values(w).flat().map((e) => e.name)),
  ]));
  const hist = getExerciseHistory(ui.analyticsEx);
  const rmPoints = hist.slice(-10).map((h) => ({ label: h.date.slice(5) || `C${h.cycle}W${h.week}`, y: h.best1rm }));

  // 2. Volume trend by date
  const volPoints = Object.entries(state.dateMap)
    .filter(([, v]) => v.volume > 0)
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .slice(-10)
    .map(([d, v]) => ({ label: d.slice(5), y: v.volume }));

  // 3. Bodyweight trend
  const bwPoints = Object.entries(state.dateMap)
    .filter(([, v]) => parseFloat(v.bw) > 0)
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .slice(-10)
    .map(([d, v]) => ({ label: d.slice(5), y: parseFloat(v.bw) }));

  // 4. Muscle recovery (last 7 days working sets)
  const muscleSets = {};
  MUSCLE_GROUPS.forEach((m) => (muscleSets[m] = 0));
  const now = Date.now();
  Object.entries(state.logs).forEach(([k, log]) => {
    const dt = log.date ? new Date(log.date).getTime() : now;
    if (now - dt > 7 * 86400 * 1000) return;
    const [, w, d] = k.split('-');
    const exList = (state.routines[w] || state.routines[1])?.[d] || [];
    exList.forEach((ex) => {
      const exLog = log.exercises?.[ex.id];
      if (!exLog || exLog.skipped) return;
      const doneWork = exLog.sets.filter((s) => s.done && s.type !== 'W').length;
      if (doneWork === 0) return;
      const info = getMuscleInfo(ex.name, ex.muscle);
      muscleSets[info.primary] = (muscleSets[info.primary] || 0) + doneWork;
      info.secondary.forEach((sec) => {
        muscleSets[sec] = (muscleSets[sec] || 0) + doneWork * 0.5;
      });
    });
  });

  const recRows = MUSCLE_GROUPS.map((m) => {
    const sets = Math.round(muscleSets[m] * 10) / 10;
    const pct = Math.min(100, (sets / 16) * 100);
    const col = sets >= 14 ? 'var(--red)' : sets >= 8 ? 'var(--yellow)' : 'var(--green)';
    return `
      <div class="rec-row">
        <span>${m}</span>
        <div class="rec-bar-bg"><div class="rec-bar-fill" style="width:${pct}%;background:${col};"></div></div>
        <span style="text-align:right;font-weight:700;">${sets}세트</span>
      </div>
    `;
  }).join('');

  // 5. PR Hall of Fame
  const prs = [];
  allExNames.forEach((name) => {
    const h = getExerciseHistory(name);
    if (h.length > 0) {
      const best = h.reduce((a, b) => (b.best1rm > a.best1rm ? b : a));
      prs.push({ name, ...best });
    }
  });
  prs.sort((a, b) => b.best1rm - a.best1rm);

  return `
    <div class="panel">
      <div class="panel-title">
        <span>📈 종목별 추정 1RM 추이</span>
      </div>
      <select class="input" style="margin-bottom:10px;" onchange="ui.analyticsEx=this.value;render()">
        ${allExNames.map((n) => `<option value="${n}" ${n === ui.analyticsEx ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
      ${renderLineChart(rmPoints, '#38bdf8', 'kg')}
    </div>

    <div class="panel">
      <div class="panel-title"><span>🔥 일자별 총 볼륨 (kg)</span></div>
      ${renderLineChart(volPoints, '#818cf8', '')}
    </div>

    <div class="panel">
      <div class="panel-title"><span>⚖️ 체중 추이 (kg)</span></div>
      ${renderLineChart(bwPoints, '#34d399', 'kg')}
    </div>

    <div class="panel">
      <div class="panel-title"><span>💪 최근 7일 부위별 누적 세트 & 회복도</span></div>
      <div class="muted" style="margin-bottom:10px;">초록: 여유 · 노랑: 적정(8~14세트) · 빨강: 고피로(14세트+)</div>
      ${recRows}
    </div>

    <div class="panel">
      <div class="panel-title"><span>🏆 개인 최고 기록 (PR) 명예의 전당</span></div>
      ${prs.length === 0 ? '<div class="muted">아직 완료된 본세트 기록이 없습니다.</div>' : prs.slice(0, 8).map((p) => `
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;">
          <span>${p.name}</span>
          <strong style="color:var(--yellow);">1RM ${p.best1rm}kg (${p.bestKg}kg × ${p.bestReps}회)</strong>
        </div>
      `).join('')}
    </div>
  `;
}

function renderToolsView() {
  const subTabs = [
    ['sync', '☁️ 멀티 기기 동기화'],
    ['plate', '🔩 원판 계산기'],
    ['editor', '✏️ 루틴 편집'],
    ['settings', '⚙️ 설정·백업'],
  ];
  const tabBar = `<div class="tab-strip">${subTabs.map(([id, label]) =>
    `<button class="pill-tab ${ui.toolsSub === id ? 'active' : ''}" onclick="ui.toolsSub='${id}';render()">${label}</button>`
  ).join('')}</div>`;

  if (ui.toolsSub === 'sync') {
    const sql = `create table if not exists y3t_sync (
  id text primary key,
  payload jsonb not null,
  updated_at bigint not null
);
alter table y3t_sync enable row level security;
create policy "allow_all" on y3t_sync for all using (true) with check (true);`;

    return `
      ${tabBar}
      <div class="panel">
        <div class="panel-title">
          <span>🐙 GitHub 비공개 자동 동기화 (추천)</span>
          <span class="sync-pill ${syncCfg.enabled && syncCfg.provider === 'github' ? '' : 'offline'}">${syncCfg.enabled && syncCfg.provider === 'github' ? '연결됨' : '미연결'}</span>
        </div>
        <div class="muted" style="margin-bottom:12px;">
          다른 사이트 가입 없이 <strong>GitHub 비공개 Gist(Secret Gist)</strong>에 기록을 자동 저장합니다. 아이폰·갤럭시·아이패드에 같은 토큰만 입력하면 자동으로 동기화됩니다.
        </div>
        <div class="field-group" style="margin-bottom:12px;">
          <label>GitHub Personal Access Token (gist 권한)</label>
          <input id="ghToken" class="input" type="password" placeholder="ghp_xxxxxxxxxxxx" value="${syncCfg.ghToken || ''}"/>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button class="btn btn-primary" onclick="saveAndConnectGitHub()">🐙 GitHub 연결 및 동기화</button>
          <button class="btn" onclick="cloudPull(false)">🔄 지금 동기화</button>
          ${syncCfg.enabled ? `<button class="btn btn-danger" onclick="disconnectSync()">연결 해제</button>` : ''}
        </div>
        <details>
          <summary style="cursor:pointer;font-size:13px;font-weight:700;color:var(--accent);">📖 1분 만에 GitHub 토큰 발급받기</summary>
          <ol class="muted" style="padding-left:18px;margin:8px 0;">
            <li>GitHub 로그인 → <strong>Settings → Developer settings → Personal access tokens → Tokens (classic)</strong></li>
            <li><strong>Generate new token (classic)</strong> 클릭</li>
            <li>Expiration(만료기간)을 <strong>No expiration</strong>으로 선택하고, 아래 권한 중 <strong>gist</strong> 하나만 체크 후 생성</li>
            <li>생성된 <code>ghp_...</code> 토큰을 아이폰·갤럭시·아이패드 위 입력칸에 동일하게 붙여넣기</li>
          </ol>
        </details>
      </div>

      <div class="panel">
        <div class="panel-title"><span>⚡ 기기 간 빠른 코드 전송 (토큰 없이)</span></div>
        <div class="muted" style="margin-bottom:10px;">카카오톡 나에게 보내기 등으로 코드를 복사해 다른 기기에 붙여넣으면 즉시 복원됩니다.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn" onclick="copySyncCode()">📋 동기화 코드 복사</button>
          <button class="btn" onclick="pasteSyncCode()">📥 동기화 코드 붙여넣기</button>
        </div>
      </div>

      <details class="panel">
        <summary style="cursor:pointer;font-size:14px;font-weight:700;">☁️ (선택) Supabase로 동기화하기</summary>
        <div style="margin-top:12px;">
          <div class="field-group" style="margin-bottom:8px;">
            <label>Supabase Project URL</label>
            <input id="syncUrl" class="input" placeholder="https://xxxxx.supabase.co" value="${syncCfg.url || ''}"/>
          </div>
          <div class="field-group" style="margin-bottom:8px;">
            <label>Supabase Anon Key</label>
            <input id="syncKey" class="input" type="password" placeholder="eyJhbGciOi..." value="${syncCfg.key || ''}"/>
          </div>
          <div class="field-group" style="margin-bottom:12px;">
            <label>내 동기화 ID</label>
            <input id="syncId" class="input" placeholder="예: my-y3t-2026" value="${syncCfg.syncId || 'my-y3t-main'}"/>
          </div>
          <button class="btn btn-sm btn-primary" onclick="saveAndConnectSync()">Supabase 연결</button>
          <div class="code-block" style="margin-top:10px;">${sql}</div>
        </div>
      </details>
    `;
  }

  if (ui.toolsSub === 'plate') {
    const target = parseFloat(ui.plateTarget) || 0;
    const bar = parseFloat(ui.plateBar) || 0;
    let rem = Math.max(0, (target - bar) / 2);
    const perSide = [];
    state.settings.plates.forEach((p) => {
      while (rem >= p - 0.001) {
        perSide.push(p);
        rem -= p;
      }
    });
    const colors = { 25: '#ef4444', 20: '#3b82f6', 15: '#eab308', 10: '#22c55e', 5: '#a855f7', 2.5: '#64748b', 1.25: '#94a3b8' };
    const heights = { 25: 90, 20: 84, 15: 74, 10: 64, 5: 54, 2.5: 44, 1.25: 38 };
    const discs = perSide.map((p) =>
      `<div class="plate-disc" style="width:18px;height:${heights[p] || 50}px;background:${colors[p] || '#475569'};">${p}</div>`
    ).join('');

    return `
      ${tabBar}
      <div class="panel">
        <div class="panel-title"><span>🔩 원판 계산기</span></div>
        <div class="condition-grid" style="grid-template-columns:1fr 1fr;">
          <div class="field-group"><label>목표 무게 (kg)</label>
            <input class="input" type="number" step="2.5" value="${ui.plateTarget}" onchange="ui.plateTarget=this.value;render()"/>
          </div>
          <div class="field-group"><label>기구 / 봉 무게</label>
            <select class="input" onchange="ui.plateBar=this.value;render()">
              <option value="15" ${ui.plateBar==15?'selected':''}>스미스 봉 (15kg)</option>
              <option value="20" ${ui.plateBar==20?'selected':''}>바벨 봉 (20kg)</option>
              <option value="0" ${ui.plateBar==0?'selected':''}>재머암 / 봉 없음 (0kg)</option>
            </select>
          </div>
        </div>
        <div class="barbell-visual">
          ${[...perSide].reverse().map((p) => `<div class="plate-disc" style="width:18px;height:${heights[p]||50}px;background:${colors[p]||'#475569'};">${p}</div>`).join('')}
          <div style="width:90px;height:12px;background:#cbd5e1;border-radius:4px;margin:0 4px;"></div>
          ${discs}
        </div>
        <div style="text-align:center;font-weight:700;">
          한쪽당: ${perSide.length ? perSide.map((p) => `${p}kg`).join(' + ') : '원판 없음'}
          ${rem > 0.1 ? `<div class="muted">남은 무게(한쪽): ${rem.toFixed(2)}kg</div>` : ''}
        </div>
      </div>
    `;
  }

  if (ui.toolsSub === 'editor') {
    const exList = getCurrentExercises();
    return `
      ${tabBar}
      <div class="panel">
        <div class="panel-title">
          <span>✏️ ${state.week}주차 · ${DAYS.find((d) => d.id === state.day)?.label} 루틴 편집</span>
          <button class="btn btn-sm btn-danger" onclick="resetDefaultRoutines()">기본 루틴 복원</button>
        </div>
        ${exList.map((ex, idx) => `
          <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--bg-input);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>${idx + 1}. ${ex.name}</strong>
              <div style="display:flex;gap:4px;">
                <button class="btn btn-sm" onclick="moveEx(${idx},-1)">↑</button>
                <button class="btn btn-sm" onclick="moveEx(${idx},1)">↓</button>
                <button class="btn btn-sm btn-danger" onclick="deleteEx(${idx})">삭제</button>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
              <div class="field-group"><label>웜업</label><input class="input" type="number" value="${ex.warmups}" onchange="editExField(${idx},'warmups',Number(this.value))"/></div>
              <div class="field-group"><label>본세트</label><input class="input" type="number" value="${ex.sets}" onchange="editExField(${idx},'sets',Number(this.value))"/></div>
              <div class="field-group"><label>휴식(초)</label><input class="input" type="number" value="${ex.rest}" onchange="editExField(${idx},'rest',Number(this.value))"/></div>
              <div class="field-group"><label>슈퍼세트</label>
                <button class="btn btn-sm ${ex.supersetNext ? 'btn-primary' : ''}" onclick="editExField(${idx},'supersetNext',!state.routines[state.week][state.day][${idx}].supersetNext)">${ex.supersetNext ? 'ON' : 'OFF'}</button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // settings
  return `
    ${tabBar}
    <div class="panel">
      <div class="panel-title"><span>⚙️ 앱 설정 & 데이터 백업</span></div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        <label style="display:flex;justify-content:space-between;align-items:center;">
          <span>🔔 휴식 끝 알림음</span>
          <input type="checkbox" ${state.settings.sound ? 'checked' : ''} onchange="state.settings.sound=this.checked;saveState();if(this.checked)playBeep();"/>
        </label>
        <label style="display:flex;justify-content:space-between;align-items:center;">
          <span>📱 운동 중 화면 켜짐 유지 (Wake Lock)</span>
          <input type="checkbox" ${state.settings.wakeLock ? 'checked' : ''} onchange="state.settings.wakeLock=this.checked;saveState();applyWakeLock();"/>
        </label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
          <button class="btn" onclick="playBeep()">🔔 알림음 테스트</button>
          <button class="btn" onclick="exportJSON()">💾 JSON 백업</button>
          <button class="btn" onclick="document.getElementById('importFile').click()">📂 JSON 복원</button>
          <input id="importFile" type="file" accept=".json" style="display:none" onchange="importJSON(event)"/>
          <button class="btn" onclick="exportCSV()">📊 CSV 내보내기</button>
        </div>
      </div>
    </div>
  `;
}

function renderModal() {
  if (!ui.modal) return '';
  const cats = ['전체', '가슴', '등', '어깨', '이두', '삼두', '하체', '복근'];
  const list = EXERCISE_LIBRARY.filter((e) =>
    (ui.modalCat === '전체' || e.cat === ui.modalCat) &&
    (!ui.modalSearch || e.name.toLowerCase().includes(ui.modalSearch.toLowerCase()))
  );

  return `
    <div class="modal-backdrop" onclick="if(event.target===this){ui.modal=null;render();}">
      <div class="modal-box">
        <div class="panel-title">
          <span>${ui.modal.type === 'swap' ? '🔄 운동 변경' : '＋ 운동 추가'}</span>
          <button class="btn btn-sm" onclick="ui.modal=null;render()">닫기</button>
        </div>
        <input class="input" placeholder="운동 이름 검색..." value="${ui.modalSearch}"
          oninput="ui.modalSearch=this.value;render()" style="margin-bottom:8px;"/>
        <div class="tab-strip">
          ${cats.map((c) => `<button class="pill-tab ${ui.modalCat === c ? 'active' : ''}" onclick="ui.modalCat='${c}';render()">${c}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:46vh;overflow-y:auto;">
          ${list.map((e) => `
            <button class="btn" style="justify-content:space-between;" onclick="selectModalExercise('${e.name.replace(/'/g, "\\'")}','${e.primary}')">
              <span>${e.name}</span>
              <span class="muscle-pill">${e.primary}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

// ---------- Event Handlers ----------
window.setCycle = (delta) => { state.cycle = Math.max(1, state.cycle + delta); saveState(); render(); };
window.setWeek = (w) => { state.week = w; saveState(); render(); };
window.setDay = (d) => { state.day = d; saveState(); render(); };

window.updateSet = (exId, si, field, val) => {
  const log = ensureDayLog();
  log.exercises[exId].sets[si][field] = val;
  updateDateSummary();
  saveState();
};

window.stepVal = (exId, si, field, delta) => {
  const log = ensureDayLog();
  const s = log.exercises[exId].sets[si];
  const cur = parseFloat(s[field]) || 0;
  s[field] = Math.max(0, Math.round((cur + delta) * 10) / 10);
  updateDateSummary();
  saveState();
  render();
};

window.cycleSetType = (exId, si) => {
  const log = ensureDayLog();
  const order = ['N', 'W', 'D'];
  const cur = log.exercises[exId].sets[si].type;
  log.exercises[exId].sets[si].type = order[(order.indexOf(cur) + 1) % 3];
  saveState();
  render();
};

window.toggleSetDone = (exId, si, restSec, isSuperset) => {
  const log = ensureDayLog();
  const s = log.exercises[exId].sets[si];
  const ex = getCurrentExercises().find((e) => e.id === exId);
  if (!s.done) {
    if (!s.kg) {
      const rec = getSmartRecommendation(ex);
      if (rec) s.kg = rec.recKg;
    }
    if (!s.reps && ex) s.reps = ex.repMin;
    s.done = true;
    if (ex && s.type !== 'W' && isSetPR(ex.name, s.kg, s.reps)) {
      showToast(`🏆 NEW PR! ${ex.name} 추정 1RM ${calc1RM(s.kg, s.reps)}kg 달성!`);
    }
    if (!isSuperset && restSec > 0) startRestTimer(restSec);
  } else {
    s.done = false;
  }
  updateDateSummary();
  saveState();
  render();
};

window.completeFocusSet = (exId, si, kg, reps, restSec, isSuperset) => {
  const log = ensureDayLog();
  const s = log.exercises[exId].sets[si];
  s.kg = kg;
  s.reps = reps;
  toggleSetDone(exId, si, restSec, isSuperset);
};

window.addSet = (exId, type) => {
  const log = ensureDayLog();
  const sets = log.exercises[exId].sets;
  const last = sets[sets.length - 1] || { kg: '', reps: '' };
  sets.push({ type, kg: type === 'D' && last.kg ? round25(last.kg * 0.75) : last.kg, reps: last.reps, rpe: '', done: false });
  saveState();
  render();
};

window.removeSet = (exId, si) => {
  const log = ensureDayLog();
  if (log.exercises[exId].sets.length <= 1) return;
  log.exercises[exId].sets.splice(si, 1);
  updateDateSummary();
  saveState();
  render();
};

window.toggleSkipEx = (exId) => {
  const log = ensureDayLog();
  log.exercises[exId].skipped = !log.exercises[exId].skipped;
  updateDateSummary();
  saveState();
  render();
};

window.updateExMemo = (exId, val) => {
  const log = ensureDayLog();
  log.exercises[exId].memo = val;
  saveState();
};

window.toggleRestDay = () => {
  const log = ensureDayLog();
  log.restDay = !log.restDay;
  updateDateSummary();
  saveState();
  render();
};

window.updateCond = (field, val) => {
  const log = ensureDayLog();
  log.condition[field] = val;
  updateDateSummary();
  saveState();
};

window.importDayToSunday = (srcDay) => {
  const src = state.routines[state.week][srcDay] || [];
  state.routines[state.week].sun = JSON.parse(JSON.stringify(src)).map((e, i) => ({ ...e, id: `sun_${Date.now()}_${i}` }));
  saveState();
  render();
  showToast('📋 일요일 자유 운동에 루틴을 가져왔습니다.');
};

window.openExerciseModal = (type, exIndex) => {
  ui.modal = { type, exIndex };
  ui.modalSearch = '';
  render();
};

window.selectModalExercise = (name, muscle) => {
  const arr = state.routines[state.week][state.day];
  if (ui.modal.type === 'swap' && ui.modal.exIndex >= 0) {
    arr[ui.modal.exIndex].name = name;
    arr[ui.modal.exIndex].muscle = muscle;
  } else {
    arr.push(mkEx(`c_${Date.now()}`, name, muscle, 0, 3, 8, 12, '8~9', 60, ''));
  }
  ui.modal = null;
  saveState();
  render();
};

window.changeMonth = (delta) => {
  ui.calMonth += delta;
  if (ui.calMonth < 0) { ui.calMonth = 11; ui.calYear--; }
  if (ui.calMonth > 11) { ui.calMonth = 0; ui.calYear++; }
  render();
};

window.jumpToDate = (ds) => {
  const info = state.dateMap[ds];
  if (info) {
    state.cycle = info.cycle;
    state.week = info.week;
    state.day = info.day;
    ui.tab = 'workout';
    render();
    showToast(`📅 ${ds} 기록으로 이동했습니다.`);
  }
};

window.moveEx = (idx, dir) => {
  const arr = state.routines[state.week][state.day];
  const ni = idx + dir;
  if (ni < 0 || ni >= arr.length) return;
  [arr[idx], arr[ni]] = [arr[ni], arr[idx]];
  saveState();
  render();
};

window.deleteEx = (idx) => {
  state.routines[state.week][state.day].splice(idx, 1);
  saveState();
  render();
};

window.editExField = (idx, field, val) => {
  state.routines[state.week][state.day][idx][field] = val;
  saveState();
  render();
};

window.resetDefaultRoutines = () => {
  if (!confirm('기본 Y3T 1~3주차 루틴으로 복원할까요?')) return;
  state.routines = buildDefaultRoutines();
  saveState();
  render();
  showToast('기본 루틴을 복원했습니다.');
};

window.saveAndConnectGitHub = () => {
  const ghToken = document.getElementById('ghToken').value.trim();
  if (!ghToken) return showToast('GitHub 토큰을 입력해 주세요.');
  saveSyncCfg({ ...syncCfg, enabled: true, provider: 'github', ghToken, gistId: '' });
  cloudPull(false);
  render();
};

window.saveAndConnectSync = () => {
  const url = document.getElementById('syncUrl').value.trim();
  const key = document.getElementById('syncKey').value.trim();
  const syncId = document.getElementById('syncId').value.trim();
  if (!url || !key || !syncId) return showToast('URL, Anon Key, 동기화 ID를 모두 입력해 주세요.');
  saveSyncCfg({ ...syncCfg, enabled: true, provider: 'supabase', url, key, syncId });
  cloudPull(false);
  render();
};

window.disconnectSync = () => {
  saveSyncCfg({ ...syncCfg, enabled: false });
  syncStatus = 'local';
  render();
  showToast('클라우드 동기화를 해제했습니다.');
};

window.copySyncCode = async () => {
  const code = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
  await navigator.clipboard.writeText(code);
  showToast('📋 동기화 코드를 복사했습니다! 다른 기기에 붙여넣으세요.');
};

window.pasteSyncCode = () => {
  const code = prompt('다른 기기에서 복사한 동기화 코드를 붙여넣으세요:');
  if (!code) return;
  try {
    const parsed = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    state = { ...getDefaultState(), ...parsed };
    saveState();
    render();
    showToast('✅ 동기화 코드에서 모든 설정과 기록을 복원했습니다!');
  } catch {
    showToast('⚠️ 올바른 동기화 코드가 아닙니다.');
  }
};

window.exportJSON = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `y3t-pro-backup-${todayStr()}.json`;
  a.click();
};

window.importJSON = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      state = { ...getDefaultState(), ...JSON.parse(reader.result) };
      saveState();
      render();
      showToast('📂 백업 파일을 성공적으로 복원했습니다.');
    } catch {
      showToast('⚠️ JSON 파일 형식이 올바르지 않습니다.');
    }
  };
  reader.readAsText(file);
};

window.exportCSV = () => {
  const rows = [['Date', 'Cycle', 'Week', 'Day', 'Exercise', 'SetType', 'Weight(kg)', 'Reps', 'RPE', 'Est1RM']];
  Object.entries(state.logs).forEach(([k, log]) => {
    const [c, w, d] = k.split('-');
    const exList = (state.routines[w] || state.routines[1])?.[d] || [];
    exList.forEach((ex) => {
      const exLog = log.exercises?.[ex.id];
      if (!exLog) return;
      exLog.sets.forEach((s) => {
        if (!s.done) return;
        rows.push([log.date || '', c, w, d, `"${ex.name}"`, s.type, s.kg, s.reps, s.rpe, calc1RM(s.kg, s.reps)]);
      });
    });
  });
  const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `y3t-pro-log-${todayStr()}.csv`;
  a.click();
};

window.forceReloadApp = async () => {
  showToast('🔄 최신 버전을 불러오는 중...');
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {}
  const base = window.location.origin + window.location.pathname;
  window.location.replace(`${base}?v=${Date.now()}`);
};

// ---------- Main Render ----------
function render() {
  const root = document.getElementById('app');
  let bodyHtml = '';
  if (ui.tab === 'workout') bodyHtml = renderWorkoutView();
  else if (ui.tab === 'focus') bodyHtml = renderFocusView();
  else if (ui.tab === 'calendar') bodyHtml = renderCalendarView();
  else if (ui.tab === 'analytics') bodyHtml = renderAnalyticsView();
  else bodyHtml = renderToolsView();

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-header">
        <div class="brand-row">
          <span class="brand-title">🏋️ Y3T Pro</span>
          <button id="syncPill" class="sync-pill offline" onclick="ui.tab='tools';ui.toolsSub='sync';render()"></button>
        </div>
        <div class="header-controls">
          <div class="cycle-stepper">
            <span>사이클</span>
            <button onclick="setCycle(-1)">−</button>
            <span>${state.cycle}</span>
            <button onclick="setCycle(1)">+</button>
          </div>
          <button class="btn btn-sm" onclick="ui.tab='tools';ui.toolsSub='plate';render()">🔩 원판</button>
          <button class="btn btn-sm" onclick="forceReloadApp()" title="최신 버전으로 새로고침">🔄</button>
        </div>
      </header>
      <main>${bodyHtml}</main>
    </div>

    <nav class="bottom-nav">
      <button class="nav-item ${ui.tab === 'workout' ? 'active' : ''}" onclick="ui.tab='workout';render()">
        <span class="nav-ic">🏋️</span><span>운동</span>
      </button>
      <button class="nav-item ${ui.tab === 'focus' ? 'active' : ''}" onclick="ui.tab='focus';render()">
        <span class="nav-ic">🎯</span><span>집중</span>
      </button>
      <button class="nav-item ${ui.tab === 'calendar' ? 'active' : ''}" onclick="ui.tab='calendar';render()">
        <span class="nav-ic">📅</span><span>달력</span>
      </button>
      <button class="nav-item ${ui.tab === 'analytics' ? 'active' : ''}" onclick="ui.tab='analytics';render()">
        <span class="nav-ic">📊</span><span>분석</span>
      </button>
      <button class="nav-item ${ui.tab === 'tools' ? 'active' : ''}" onclick="ui.tab='tools';render()">
        <span class="nav-ic">⚙️</span><span>동기화·설정</span>
      </button>
    </nav>
    ${renderModal()}
  `;
  updateSyncPill();
}

// Init
window.addEventListener('focus', () => { if (syncCfg.enabled) cloudPull(true); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
render();
if (syncCfg.enabled) cloudPull(true);
