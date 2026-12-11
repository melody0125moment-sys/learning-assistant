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
let isHistoryOpen = false;
let showAllHistory = false;
let hasTimerUserMutated = false;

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

async function syncTimerToSheet(dateStr, sessions) {
  if (!dateStr || typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "saveTimer",
        date: dateStr,
        sessions: sessions
      })
    });
  } catch (e) {}
}

async function pullTimerFromSheet(dateStr) {
  if (!dateStr || typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  try {
    const res = await fetch(`${GAS_URL}?type=timer&date=${encodeURIComponent(dateStr)}`);
    const json = await res.json();
    if (!json || !json.ok || !Array.isArray(json.sessions)) return;
    if (hasTimerUserMutated) return;

    const remoteSessions = json.sessions;
    const localSessions = loadSessions(dateStr);

    if (remoteSessions.length === 0 && localSessions.length === 0) return;

    const mergedMap = new Map();
    remoteSessions.forEach((s) => {
      if (s && s.id) mergedMap.set(String(s.id), s);
    });
    localSessions.forEach((s) => {
      if (s && s.id) mergedMap.set(String(s.id), s);
    });

    const mergedSessions = Array.from(mergedMap.values()).sort(
      (a, b) => Number(a.endMs || 0) - Number(b.endMs || 0)
    );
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
  if (safeMs <= 0) return 0;
  // 1秒以上計測された場合は最低1分として記録する（1分未満でも0分固定にならないようにする）
  return Math.max(1, Math.round(safeMs / 60000));
}

function renderHistory(dateStr) {
  if (!historyListEl || !historyMoreBtn) return;

  // 新しい時刻（直近の終了時刻）から順に並べる
  const sessions = loadSessions(dateStr).slice().sort((a, b) => Number(b.endMs || 0) - Number(a.endMs || 0));
  historyListEl.innerHTML = "";

  if (sessions.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "history-empty";
    emptyEl.textContent = "本日の計測履歴はまだありません。";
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
      const currentSessions = loadSessions(dateStr);
      const nextSessions = currentSessions.filter((item) => item.id !== session.id);
      saveSessions(dateStr, nextSessions);
      recalcAndSaveTotalMinutes(dateStr, nextSessions);
      if (nextSessions.length <= INITIAL_VISIBLE_COUNT) {
        showAllHistory = false;
      }
      renderTimerUI();
      syncTimerToSheet(dateStr, nextSessions);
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
    const elapsedMs = Math.max(0, endMs - activeRunning.startMs);
    const elapsedMins = calcSessionMinutes(elapsedMs);
    const targetDateStr = activeRunning.dateStr || dateStr;

    const sessions = loadSessions(targetDateStr);
    sessions.push({
      id: `${activeRunning.startMs}_${endMs}_${Math.random().toString(36).slice(2, 7)}`,
      startMs: activeRunning.startMs,
      endMs: endMs,
      minutes: elapsedMins
    });
    saveSessions(targetDateStr, sessions);
    recalcAndSaveTotalMinutes(targetDateStr, sessions);
    saveRunningStart(targetDateStr, null);
    renderTimerUI();
    syncTimerToSheet(targetDateStr, sessions);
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
  btn30mTimer.addEventListener("click", () => {
    ensureAudioContext();
    stopAlarmLoop();

    const toggleBtnEl = document.getElementById("timer-toggle-btn");
    if (toggleBtnEl && toggleBtnEl.classList.contains("is-start")) {
      toggleBtnEl.click();
    }

    const now = Date.now();
    focusStartTime = now;
    focusTargetTime = now + THIRTY_MIN_MS;
    if (btn30mTimer) {
      btn30mTimer.hidden = true;
    }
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