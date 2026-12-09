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
        localStorage.setItem("study_log_menus_v2", JSON.stringify(menuJson.menus));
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