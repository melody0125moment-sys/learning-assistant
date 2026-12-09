const homeDateLabelEl = document.getElementById("home-date-label");
const homeTimerTotalEl = document.getElementById("home-timer-total");
const homeAchievementValueEl = document.getElementById("home-achievement-value");
const homeAchievementBadgeEl = document.getElementById("home-achievement-badge");
const homeTodayLogLinkEl = document.getElementById("home-today-log-link");

function getHomeTodayJstStr() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(new Date());
}

function formatHomeHoursMinutes(totalMinutes) {
  const safeMin = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const h = Math.floor(safeMin / 60);
  const m = safeMin % 60;
  return `${h}時間${m}分`;
}

function loadLocalTimerTotal(dateStr) {
  try {
    const rawTotal = localStorage.getItem(`study_timer_total_${dateStr}`);
    if (rawTotal !== null) {
      return Math.max(0, Math.floor(Number(rawTotal) || 0));
    }
    const rawSessions = localStorage.getItem(`study_timer_sessions_${dateStr}`);
    if (rawSessions) {
      const sessions = JSON.parse(rawSessions);
      if (Array.isArray(sessions)) {
        return sessions.reduce((acc, s) => acc + Math.max(0, Number(s.minutes || 0)), 0);
      }
    }
  } catch (e) {}
  return 0;
}

function loadLocalMenus() {
  try {
    const raw = localStorage.getItem("study_log_menus_v2");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function loadTodayLogState(dateStr) {
  try {
    const rawLog = localStorage.getItem(`study_log_${dateStr}`);
    if (rawLog) {
      const parsed = JSON.parse(rawLog);
      if (parsed && typeof parsed === "object") {
        if (parsed.state && typeof parsed.state === "object") return parsed.state;
        return parsed;
      }
    }
  } catch (e) {}
  return null;
}

function computeAchievement(dateStr) {
  const logState = loadTodayLogState(dateStr);
  const baseMenus = (logState && Array.isArray(logState.menus) && logState.menus.length > 0)
    ? logState.menus
    : loadLocalMenus();
  const counts = (logState && logState.counts && typeof logState.counts === "object")
    ? logState.counts
    : {};

  const totalCount = baseMenus.length;
  if (totalCount === 0) {
    return { doneCount: 0, totalCount: 0, badgeText: "" };
  }

  let doneCount = 0;
  let importantItems = [];

  baseMenus.forEach((m) => {
    const target = Math.max(1, Number(m.targetQty || 1));
    const current = Number(counts[m.id] || 0);
    const isDone = current >= target;
    if (isDone) doneCount += 1;
    if (m.important) {
      importantItems.push(isDone);
    }
  });

  const importantDone = importantItems.length > 0 && importantItems.every(Boolean);

  let badgeText = "";
  let badgeType = "";
  if (importantDone) {
    badgeText = "重要項目達成";
    badgeType = "important";
  }

  return { doneCount, totalCount, badgeText, badgeType };
}

function renderHomeSummary(dateStr) {
  if (homeDateLabelEl) {
    homeDateLabelEl.textContent = `本日：${dateStr}`;
  }
  if (homeTimerTotalEl) {
    homeTimerTotalEl.textContent = formatHomeHoursMinutes(loadLocalTimerTotal(dateStr));
  }

  const achievement = computeAchievement(dateStr);
  if (homeAchievementValueEl) {
    homeAchievementValueEl.textContent = `${achievement.doneCount}/${achievement.totalCount}項目`;
  }
  if (homeAchievementBadgeEl) {
    homeAchievementBadgeEl.classList.remove("is-important");
    if (achievement.badgeText) {
      homeAchievementBadgeEl.textContent = achievement.badgeText;
      homeAchievementBadgeEl.classList.add("is-important");
      homeAchievementBadgeEl.hidden = false;
    } else {
      homeAchievementBadgeEl.textContent = "";
      homeAchievementBadgeEl.hidden = true;
    }
  }
}

async function syncHomeFromSheet(dateStr) {
  if (typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }

  try {
    const timerRes = await fetch(`${GAS_URL}?type=timer&date=${encodeURIComponent(dateStr)}`);
    const timerJson = await timerRes.json();
    if (timerJson && timerJson.ok && Array.isArray(timerJson.sessions)) {
      const sumMins = timerJson.sessions.reduce(
        (acc, s) => acc + Math.max(0, Number(s.minutes || 0)),
        0
      );
      try {
        localStorage.setItem(`study_timer_sessions_${dateStr}`, JSON.stringify(timerJson.sessions));
        localStorage.setItem(`study_timer_total_${dateStr}`, String(sumMins));
      } catch (e) {}
    }
  } catch (e) {}

  try {
    const menuRes = await fetch(`${GAS_URL}?type=menus`);
    const menuJson = await menuRes.json();
    if (menuJson && menuJson.ok && Array.isArray(menuJson.menus)) {
      try {
        const existingRaw = localStorage.getItem("study_log_menus_v2");
        if (!existingRaw) {
          localStorage.setItem("study_log_menus_v2", JSON.stringify(menuJson.menus));
        }
      } catch (e) {}
    }
  } catch (e) {}

  try {
    const logRes = await fetch(`${GAS_URL}?date=${encodeURIComponent(dateStr)}`);
    const logJson = await logRes.json();
    if (logJson && logJson.ok && logJson.record) {
      try {
        localStorage.setItem(`study_log_${dateStr}`, JSON.stringify(logJson.record));
      } catch (e) {}
    }
  } catch (e) {}

  renderHomeSummary(dateStr);
}

const todayStr = getHomeTodayJstStr();

if (homeTodayLogLinkEl) {
  homeTodayLogLinkEl.addEventListener("click", () => {
    try {
      sessionStorage.setItem("selected_log_date", todayStr);
      localStorage.setItem("selected_log_date", todayStr);
    } catch (e) {}
  });
}

renderHomeSummary(todayStr);
syncHomeFromSheet(todayStr);

(() => {
  const weekEl = document.getElementById("home-week-total");
  const monthEl = document.getElementById("home-month-total");
  if (!weekEl && !monthEl) return;

  const gasUrl = typeof GAS_URL !== "undefined" ? GAS_URL : "";

  function formatMins(totalMins) {
    const safe = Math.max(0, Math.floor(Number(totalMins) || 0));
    return `${Math.floor(safe / 60)}時間${safe % 60}分`;
  }

  function toYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function toYm(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function parseYmd(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function getWeekRange(todayObj) {
    const day = todayObj.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() + diffToMon);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return { start, end };
  }

  function extractMins(rawMinutes, stateObj) {
    const st = stateObj && typeof stateObj === "object" ? stateObj : {};
    if (st.hours !== undefined || st.mins !== undefined) {
      const m = Number(st.hours || 0) * 60 + Number(st.mins || 0);
      return Number.isFinite(m) && m > 0 ? m : 0;
    }
    const m = Number(rawMinutes || 0);
    return Number.isFinite(m) && m > 0 ? m : 0;
  }

  function collectLocalMinsMap() {
    const map = new Map();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith("study_log_cache_")) continue;
        const dateStr = key.replace("study_log_cache_", "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const state = JSON.parse(raw);
        map.set(dateStr, extractMins(0, state));
      }
    } catch (e) {}
    return map;
  }

  function renderTotals(minsMap) {
    const now = new Date();
    const todayObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const { start, end } = getWeekRange(todayObj);
    const curY = todayObj.getFullYear();
    const curM = todayObj.getMonth();

    let weekSum = 0;
    let monthSum = 0;

    minsMap.forEach((mins, dateStr) => {
      const d = parseYmd(dateStr);
      if (!d) return;
      if (d >= start && d <= end) weekSum += mins;
      if (d.getFullYear() === curY && d.getMonth() === curM) monthSum += mins;
    });

    if (weekEl) weekEl.textContent = formatMins(weekSum);
    if (monthEl) monthEl.textContent = formatMins(monthSum);
  }

  async function syncHomePeriodTotals() {
    const minsMap = collectLocalMinsMap();
    renderTotals(minsMap);

    if (!gasUrl || gasUrl.includes("ここにGAS")) return;

    const now = new Date();
    const todayObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const { start, end } = getWeekRange(todayObj);
    const targetMonths = Array.from(new Set([toYm(todayObj), toYm(start), toYm(end)]));

    await Promise.all(
      targetMonths.map(async (ym) => {
        try {
          const res = await fetch(`${gasUrl}?month=${encodeURIComponent(ym)}`);
          const json = await res.json();
          if (json && json.ok && json.records && typeof json.records === "object") {
            Object.entries(json.records).forEach(([dateStr, rec]) => {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !rec) return;
              minsMap.set(dateStr, extractMins(rec.minutes, rec.state));
            });
          }
        } catch (e) {}
      })
    );

    renderTotals(minsMap);
  }

  syncHomePeriodTotals();
})();