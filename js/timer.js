const timerDateLabelEl = document.getElementById("timer-date-label");
const timerTotalEl = document.getElementById("timer-total-label");
const timerStatusEl = document.getElementById("timer-status");
const toggleBtn = document.getElementById("timer-toggle-btn");

const historyToggleBtn = document.getElementById("history-toggle-btn");
const historyChevronEl = document.getElementById("history-chevron");
const historyPanelEl = document.getElementById("history-panel");
const historyListEl = document.getElementById("history-list");
const historyMoreBtn = document.getElementById("history-more-btn");

const INITIAL_VISIBLE_COUNT = 5;
const TIMER_RETENTION_DAYS = 30;
const TIMER_CLEANUP_LAST_RUN_KEY = "study_timer_last_cleanup_date";
const TIMER_SYNC_QUEUE_KEY = "study_timer_sync_queue_v1";
const TIMER_DELETED_IDS_KEY = "study_timer_deleted_ids_v1";

let isHistoryOpen = false;
let showAllHistory = false;
let hasTimerUserMutated = false;
let isSyncingQueue = false;

function getJstDateStr(ms = Date.now()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(new Date(ms));
}

function formatJstDate(ms) {
  const formatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(new Date(ms));
}

function formatJstTime(ms) {
  const formatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  return formatter.format(new Date(ms));
}

function formatSessionRange(startMs, endMs) {
  const startDate = formatJstDate(startMs);
  const endDate = formatJstDate(endMs);
  const startTime = formatJstTime(startMs);
  const endTime = formatJstTime(endMs);

  if (startDate === endDate) {
    return `${startDate} ${startTime} 〜 ${endTime}`;
  }
  return `${startDate} ${startTime} 〜 ${endDate} ${endTime}`;
}

function getTotalKey(dateStr) {
  return `study_timer_total_${dateStr}`;
}

function getRunningKey(dateStr) {
  return `study_timer_running_${dateStr}`;
}

function getSessionsKey(dateStr) {
  return `study_timer_sessions_${dateStr}`;
}

function parseDateStrToUtcMs(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

// JSTの「翌日 00:00:00.000」の UNIX タイムスタンプ（ms）を返す
function getNextJstMidnightMs(ms) {
  const jstDateStr = getJstDateStr(ms);
  const baseUtcMs = parseDateStrToUtcMs(jstDateStr);
  if (baseUtcMs === null) return ms + 24 * 60 * 60 * 1000;
  // JST (UTC+9) の翌日 00:00 は UTC の翌日 15:00（= 当日 00:00 UTC - 9h + 24h）
  return baseUtcMs - 9 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000;
}

function extractTimerDateFromKey(key) {
  const prefixes = [
    "study_timer_sessions_",
    "study_timer_total_",
    "study_timer_running_"
  ];
  for (let i = 0; i < prefixes.length; i++) {
    const p = prefixes[i];
    if (key.startsWith(p)) {
      const dateStr = key.slice(p.length);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { prefix: p, dateStr };
      }
    }
  }
  return null;
}

// 1か月（30日）より前の古い日次タイマーデータを削除して軽く保つ
function cleanupExpiredTimerStorage(currentDateStr = getJstDateStr()) {
  try {
    const lastCleanup = localStorage.getItem(TIMER_CLEANUP_LAST_RUN_KEY);
    if (lastCleanup === currentDateStr) return;

    const currentUtcMs = parseDateStrToUtcMs(currentDateStr);
    if (currentUtcMs === null) return;

    const cutoffMs = currentUtcMs - TIMER_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    const keysToRemove = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const parsed = extractTimerDateFromKey(key);
      if (!parsed) continue;

      const keyUtcMs = parseDateStrToUtcMs(parsed.dateStr);
      if (keyUtcMs !== null && keyUtcMs < cutoffMs) {
        if (parsed.prefix === "study_timer_running_") {
          const raw = localStorage.getItem(key);
          const ts = Number(raw);
          if (Number.isFinite(ts) && ts > 0) continue;
        }
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(TIMER_CLEANUP_LAST_RUN_KEY, currentDateStr);
  } catch (e) {}
}

function loadDeletedIdsMap() {
  try {
    const raw = localStorage.getItem(TIMER_DELETED_IDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveDeletedIdsMap(mapObj) {
  try {
    localStorage.setItem(TIMER_DELETED_IDS_KEY, JSON.stringify(mapObj));
  } catch (e) {}
}

function markSessionDeleted(sessionId) {
  if (!sessionId) return;
  const mapObj = loadDeletedIdsMap();
  mapObj[String(sessionId)] = Date.now();
  saveDeletedIdsMap(mapObj);
}

function unmarkSessionDeleted(sessionId) {
  if (!sessionId) return;
  const mapObj = loadDeletedIdsMap();
  if (Object.prototype.hasOwnProperty.call(mapObj, String(sessionId))) {
    delete mapObj[String(sessionId)];
    saveDeletedIdsMap(mapObj);
  }
}

function isSessionRecentlyDeleted(sessionId, maxAgeMs = 10 * 60 * 1000) {
  if (!sessionId) return false;
  const mapObj = loadDeletedIdsMap();
  const ts = Number(mapObj[String(sessionId)] || 0);
  if (!ts) return false;
  if (Date.now() - ts > maxAgeMs) {
    delete mapObj[String(sessionId)];
    saveDeletedIdsMap(mapObj);
    return false;
  }
  return true;
}

function loadSessions(dateStr) {
  if (!dateStr) return [];
  try {
    const raw = localStorage.getItem(getSessionsKey(dateStr));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveSessions(dateStr, sessions) {
  if (!dateStr) return;
  try {
    localStorage.setItem(getSessionsKey(dateStr), JSON.stringify(sessions));
  } catch (e) {}
}

function recalcAndSaveTotalMinutes(dateStr, sessions) {
  const sumMins = sessions.reduce((acc, s) => acc + Math.max(0, Number(s.minutes || 0)), 0);
  try {
    localStorage.setItem(getTotalKey(dateStr), String(sumMins));
  } catch (e) {}
  return sumMins;
}

function loadSyncQueue() {
  try {
    const raw = localStorage.getItem(TIMER_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveSyncQueue(queue) {
  try {
    localStorage.setItem(TIMER_SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {}
}

function enqueueTimerSync(dateStr, sessions, options = {}) {
  if (!dateStr) return;
  const queue = loadSyncQueue();
  const existingIdx = queue.findIndex((item) => item && item.date === dateStr);
  const prevDeleteIds =
    existingIdx >= 0 && Array.isArray(queue[existingIdx].deleteSessionIds)
      ? queue[existingIdx].deleteSessionIds
      : [];
  const nextDeleteIds = Array.from(
    new Set(
      prevDeleteIds.concat(
        Array.isArray(options.deleteSessionIds) ? options.deleteSessionIds.map(String) : []
      )
    )
  );

  const nextEntry = {
    date: dateStr,
    sessions: Array.isArray(sessions) ? sessions : [],
    deleteSessionIds: nextDeleteIds,
    allowEmpty: Boolean(options.allowEmpty),
    queuedAt: Date.now()
  };

  if (existingIdx >= 0) {
    queue[existingIdx] = nextEntry;
  } else {
    queue.push(nextEntry);
  }
  saveSyncQueue(queue);
}

async function flushTimerSyncQueue() {
  if (isSyncingQueue) return;
  if (typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  const queue = loadSyncQueue();
  if (queue.length === 0) return;

  isSyncingQueue = true;
  const remaining = [];

  try {
    for (let i = 0; i < queue.length; i++) {
      const entry = queue[i];
      if (!entry || !entry.date) continue;
      const sessions = Array.isArray(entry.sessions) ? entry.sessions : [];
      const deleteSessionIds = Array.isArray(entry.deleteSessionIds) ? entry.deleteSessionIds : [];

      // 意図的な削除（allowEmpty: true または deleteSessionIds あり）以外は、空配列でクラウドを上書きしない
      if (sessions.length === 0 && !entry.allowEmpty && deleteSessionIds.length === 0) {
        continue;
      }

      try {
        await fetch(GAS_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "saveTimer",
            date: entry.date,
            sessions: sessions,
            deleteSessionIds: deleteSessionIds,
            allowEmpty: Boolean(entry.allowEmpty)
          })
        });
      } catch (e) {
        remaining.push(entry);
      }
    }
    saveSyncQueue(remaining);
  } finally {
    isSyncingQueue = false;
  }
}

async function syncTimerToSheet(dateStr, sessions, options = {}) {
  if (!dateStr || typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const deleteSessionIds = Array.isArray(options.deleteSessionIds) ? options.deleteSessionIds : [];
  if (safeSessions.length === 0 && !options.allowEmpty && deleteSessionIds.length === 0) {
    return;
  }
  enqueueTimerSync(dateStr, safeSessions, options);
  await flushTimerSyncQueue();
}

function mergeSessionLists(remoteSessions, localSessions) {
  const mergedMap = new Map();
  (Array.isArray(remoteSessions) ? remoteSessions : []).forEach((s) => {
    if (!s || typeof s !== "object") return;
    const key = s.id ? String(s.id) : `${s.dateStr || ""}_${s.startMs}_${s.endMs}`;
    if (s.id && isSessionRecentlyDeleted(s.id)) return;
    mergedMap.set(key, s);
  });
  (Array.isArray(localSessions) ? localSessions : []).forEach((s) => {
    if (!s || typeof s !== "object") return;
    const key = s.id ? String(s.id) : `${s.dateStr || ""}_${s.startMs}_${s.endMs}`;
    if (s.id && isSessionRecentlyDeleted(s.id)) return;
    mergedMap.set(key, s);
  });
  return Array.from(mergedMap.values()).sort(
    (a, b) => Number(a.endMs || 0) - Number(b.endMs || 0)
  );
}

async function pullTimerFromSheet(dateStr) {
  if (!dateStr || typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  await flushTimerSyncQueue();
  try {
    const res = await fetch(`${GAS_URL}?type=timer&date=${encodeURIComponent(dateStr)}`);
    const json = await res.json();
    if (!json || !json.ok || !Array.isArray(json.sessions)) return;

    const remoteSessions = json.sessions;
    const localSessions = loadSessions(dateStr);

    if (remoteSessions.length === 0 && localSessions.length === 0) return;

    const mergedSessions = mergeSessionLists(remoteSessions, localSessions);
    saveSessions(dateStr, mergedSessions);
    recalcAndSaveTotalMinutes(dateStr, mergedSessions);
    renderTimerUI();
  } catch (e) {}
}

function loadTotalMinutes(dateStr) {
  if (!dateStr) return 0;
  try {
    const raw = localStorage.getItem(getTotalKey(dateStr));
    if (raw !== null) {
      return Math.max(0, Math.floor(Number(raw) || 0));
    }
  } catch (e) {}
  return recalcAndSaveTotalMinutes(dateStr, loadSessions(dateStr));
}

function loadRunningStart(dateStr) {
  if (!dateStr) return null;
  try {
    const raw = localStorage.getItem(getRunningKey(dateStr));
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  } catch (e) {
    return null;
  }
}

function findActiveRunningSession(currentDateStr = getJstDateStr()) {
  const todayStart = loadRunningStart(currentDateStr);
  if (todayStart) {
    return { dateStr: currentDateStr, startMs: todayStart };
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("study_timer_running_")) {
        const raw = localStorage.getItem(key);
        const ts = Number(raw);
        if (Number.isFinite(ts) && ts > 0) {
          const dateStr = key.replace("study_timer_running_", "");
          return { dateStr, startMs: ts };
        }
      }
    }
  } catch (e) {}

  return null;
}

function saveRunningStart(dateStr, startMs) {
  if (!dateStr) return;
  try {
    if (startMs) {
      localStorage.setItem(getRunningKey(dateStr), String(startMs));
    } else {
      localStorage.removeItem(getRunningKey(dateStr));
    }
  } catch (e) {}
}

function formatHoursMinutes(totalMinutes) {
  const safeMin = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const h = Math.floor(safeMin / 60);
  const m = safeMin % 60;
  return `${h}時間${m}分`;
}

function formatElapsedDisplay(elapsedMs) {
  const safeMs = Math.max(0, Number(elapsedMs) || 0);
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) {
    return `0時間0分（${secs}秒）`;
  }
  return `${formatHoursMinutes(mins)}（${secs}秒）`;
}

function calcSessionMinutes(elapsedMs) {
  const safeMs = Math.max(0, Number(elapsedMs) || 0);
  // 1分（60,000ms）経過するごとに1分換算
  return Math.floor(safeMs / 60000);
}

// 深夜0:00（JST）をまたぐ場合、日ごとに分割して各日のセッション配列を作る
function buildSplitSessionsByDate(startMs, endMs, baseIdPrefix) {
  const safeStart = Math.max(0, Number(startMs) || 0);
  const safeEnd = Math.max(safeStart, Number(endMs) || safeStart);
  const segmentsByDate = new Map();

  let cursor = safeStart;
  let partIdx = 0;

  while (cursor < safeEnd) {
    const nextMidnight = getNextJstMidnightMs(cursor);
    const segEnd = Math.min(safeEnd, nextMidnight);
    const dateStr = getJstDateStr(cursor);
    const elapsedMs = Math.max(0, segEnd - cursor);
    const minutes = calcSessionMinutes(elapsedMs);

    if (!segmentsByDate.has(dateStr)) {
      segmentsByDate.set(dateStr, []);
    }
    segmentsByDate.get(dateStr).push({
      id: `${baseIdPrefix}_p${partIdx}_${Math.random().toString(36).slice(2, 7)}`,
      dateStr,
      startMs: cursor,
      endMs: segEnd,
      minutes
    });

    cursor = segEnd;
    partIdx += 1;
  }

  return segmentsByDate;
}

// 保存されている全日付から直近セッションを新しい順（endMs 降順）に集める
function collectRecentSessions() {
  const collected = [];
  const seenIds = new Set();

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("study_timer_sessions_")) continue;
      const dateStr = key.replace("study_timer_sessions_", "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

      const list = loadSessions(dateStr);
      list.forEach((s) => {
        if (!s || typeof s !== "object") return;
        const uniqueKey = s.id ? String(s.id) : `${dateStr}_${s.startMs}_${s.endMs}`;
        if (seenIds.has(uniqueKey)) return;
        seenIds.add(uniqueKey);
        collected.push({
          ...s,
          dateStr: s.dateStr || dateStr
        });
      });
    }
  } catch (e) {}

  collected.sort((a, b) => Number(b.endMs || 0) - Number(a.endMs || 0));
  return collected;
}

function renderHistory(dateStr) {
  if (!historyListEl || !historyMoreBtn) return;

  // 日付を問わず、直近の終了時刻から順に並べる
  const sessions = collectRecentSessions();
  historyListEl.innerHTML = "";

  if (sessions.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "history-empty";
    emptyEl.textContent = "計測履歴はまだありません。";
    historyListEl.appendChild(emptyEl);
    historyMoreBtn.hidden = true;
    return;
  }

  const visibleSessions = showAllHistory ? sessions : sessions.slice(0, INITIAL_VISIBLE_COUNT);

  visibleSessions.forEach((session) => {
    const li = document.createElement("li");
    li.className = "history-item";

    const infoDiv = document.createElement("div");

    const rangeSpan = document.createElement("span");
    rangeSpan.className = "history-range";
    rangeSpan.textContent = formatSessionRange(session.startMs, session.endMs);

    const durSpan = document.createElement("span");
    durSpan.className = "history-duration";
    durSpan.textContent = `(${Number(session.minutes || 0)}分)`;

    infoDiv.appendChild(rangeSpan);
    infoDiv.appendChild(durSpan);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-history-delete";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      hasTimerUserMutated = true;
      const targetDate = session.dateStr || getJstDateStr(session.endMs) || dateStr;
      if (session.id) {
        markSessionDeleted(session.id);
      }
      const currentSessions = loadSessions(targetDate);
      const nextSessions = currentSessions.filter((item) => item.id !== session.id);
      saveSessions(targetDate, nextSessions);
      recalcAndSaveTotalMinutes(targetDate, nextSessions);
      const remainingAll = collectRecentSessions();
      if (remainingAll.length <= INITIAL_VISIBLE_COUNT) {
        showAllHistory = false;
      }
      renderTimerUI();
      syncTimerToSheet(targetDate, nextSessions, {
        allowEmpty: nextSessions.length === 0,
        deleteSessionIds: session.id ? [String(session.id)] : []
      });
    });

    li.appendChild(infoDiv);
    li.appendChild(delBtn);
    historyListEl.appendChild(li);
  });

  if (sessions.length > INITIAL_VISIBLE_COUNT) {
    historyMoreBtn.hidden = false;
    historyMoreBtn.textContent = showAllHistory ? "閉じる" : "もっと見る";
  } else {
    historyMoreBtn.hidden = true;
  }
}

function renderTimerUI() {
  const dateStr = getJstDateStr();
  cleanupExpiredTimerStorage(dateStr);

  try {
    sessionStorage.setItem("selected_log_date", dateStr);
  } catch (e) {}

  if (timerDateLabelEl) {
    timerDateLabelEl.textContent = `日付：${dateStr}`;
  }

  const totalMins = loadTotalMinutes(dateStr);
  const activeRunning = findActiveRunningSession(dateStr);
  const isRunning = Boolean(activeRunning);

  timerTotalEl.textContent = `本日の計測合計：${formatHoursMinutes(totalMins)}`;

  if (isRunning) {
    const currentElapsedMs = Math.max(0, Date.now() - activeRunning.startMs);
    toggleBtn.textContent = "終了";
    toggleBtn.classList.remove("is-start");
    toggleBtn.classList.add("is-stop");
    timerStatusEl.textContent = `現在の計測時間：${formatElapsedDisplay(currentElapsedMs)}`;
  } else {
    toggleBtn.textContent = "開始";
    toggleBtn.classList.remove("is-stop");
    toggleBtn.classList.add("is-start");
    timerStatusEl.textContent = "待機中";
  }

  renderHistory(dateStr);
}

toggleBtn.addEventListener("click", () => {
  hasTimerUserMutated = true;
  const dateStr = getJstDateStr();
  const activeRunning = findActiveRunningSession(dateStr);

  if (!activeRunning) {
    saveRunningStart(dateStr, Date.now());
    renderTimerUI();
  } else {
    const endMs = Date.now();
    const runningStartMs = activeRunning.startMs;
    const runningKeyDateStr = activeRunning.dateStr || dateStr;
    const baseIdPrefix = `${runningStartMs}_${endMs}`;

    const splitMap = buildSplitSessionsByDate(runningStartMs, endMs, baseIdPrefix);
    splitMap.forEach((newSegs, segDateStr) => {
      newSegs.forEach((s) => {
        if (s && s.id) unmarkSessionDeleted(s.id);
      });
      const existing = loadSessions(segDateStr);
      const updated = mergeSessionLists(existing, newSegs);
      saveSessions(segDateStr, updated);
      recalcAndSaveTotalMinutes(segDateStr, updated);
      syncTimerToSheet(segDateStr, updated);
    });

    saveRunningStart(runningKeyDateStr, null);
    if (runningKeyDateStr !== dateStr) {
      saveRunningStart(dateStr, null);
    }
    renderTimerUI();
  }
});

historyToggleBtn.addEventListener("click", () => {
  isHistoryOpen = !isHistoryOpen;
  if (!isHistoryOpen) {
    showAllHistory = false;
  }
  historyPanelEl.hidden = !isHistoryOpen;
  historyToggleBtn.setAttribute("aria-expanded", String(isHistoryOpen));
  historyChevronEl.textContent = isHistoryOpen ? "▲" : "▼";
  if (isHistoryOpen) {
    renderHistory(getJstDateStr());
  }
});

historyMoreBtn.addEventListener("click", () => {
  if (showAllHistory) {
    showAllHistory = false;
    isHistoryOpen = false;
    historyPanelEl.hidden = true;
    historyToggleBtn.setAttribute("aria-expanded", "false");
    historyChevronEl.textContent = "▼";
  } else {
    showAllHistory = true;
    renderHistory(getJstDateStr());
  }
});

renderTimerUI();
pullTimerFromSheet(getJstDateStr());

const THIRTY_MIN_MS = 30 * 60 * 1000;
let focusTargetTime = null;
let focusStartTime = null;
let alarmIntervalId = null;
let audioCtx = null;

const btn30mTimer = document.getElementById("btn-30m-timer");
const activeLabel30m = document.getElementById("mobile-30m-active-label");
const runningText30m = document.getElementById("mobile-30m-running-text");
const btn30mCancel = document.getElementById("btn-30m-cancel");
const alarmTopPopup = document.getElementById("alarm-top-popup");
const btnAlarmStop = document.getElementById("btn-alarm-stop");

function reset30mTimerState() {
  focusTargetTime = null;
  focusStartTime = null;
  if (btn30mTimer) {
    btn30mTimer.hidden = false;
    btn30mTimer.textContent = "30分タイマー";
  }
  if (activeLabel30m) {
    activeLabel30m.hidden = true;
  }
  if (runningText30m) {
    runningText30m.hidden = true;
    runningText30m.textContent = "";
  }
  if (btn30mCancel) {
    btn30mCancel.hidden = true;
  }
}

function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSoftChime() {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(523.25, now); // 控えめなC5

  // かなり静かな音量に設定
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.025, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.62);
}

function formatHourMinuteJp(ms) {
  const d = new Date(ms);
  return `${d.getHours()}時${d.getMinutes()}分`;
}

function startAlarmLoop() {
  stopAlarmLoop();
  if (alarmTopPopup) {
    alarmTopPopup.hidden = false;
  }
  playSoftChime();
  alarmIntervalId = setInterval(() => {
    playSoftChime();
  }, 4000);
}

function stopAlarmLoop() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
  if (alarmTopPopup) {
    alarmTopPopup.hidden = true;
  }
}

function update30mTimerState() {
  if (!focusTargetTime || !focusStartTime) return;

  const now = Date.now();
  const elapsedMins = Math.max(0, Math.floor((now - focusStartTime) / 60000));
  if (runningText30m) {
    runningText30m.textContent = `通知時刻：${formatHourMinuteJp(focusTargetTime)}（${elapsedMins}分経過）`;
  }

  if (now >= focusTargetTime) {
    reset30mTimerState();
    startAlarmLoop();
  }
}

if (btn30mTimer) {
  btn30mTimer.addEventListener("click", async () => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (e) {}
    }
    stopAlarmLoop();

    if (toggleBtn && toggleBtn.classList.contains("is-start")) {
      toggleBtn.click();
    }

    const now = Date.now();
    focusStartTime = now;
    focusTargetTime = now + THIRTY_MIN_MS;

    btn30mTimer.hidden = true;
    if (activeLabel30m) {
      activeLabel30m.hidden = false;
    }
    if (runningText30m) {
      runningText30m.hidden = false;
    }
    if (btn30mCancel) {
      btn30mCancel.hidden = false;
    }
    update30mTimerState();
  });
}

if (btn30mCancel) {
  btn30mCancel.addEventListener("click", () => {
    stopAlarmLoop();
    reset30mTimerState();
  });
}

if (btnAlarmStop) {
  btnAlarmStop.addEventListener("click", () => {
    stopAlarmLoop();
    if (btn30mTimer && !focusTargetTime) {
      btn30mTimer.textContent = "30分タイマー";
    }
  });
}

setInterval(() => {
  renderTimerUI();
  update30mTimerState();
}, 1000);