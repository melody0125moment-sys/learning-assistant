const STATUS_MENUS_KEY =
  typeof STORAGE_MENUS_KEY !== "undefined" ? STORAGE_MENUS_KEY : "study_log_menus_v2";
const STATUS_GAS_URL = typeof GAS_URL !== "undefined" ? GAS_URL : "";

const weekTotalEl = document.getElementById("week-total");
const monthTotalEl = document.getElementById("month-total");
const weekDetailBtn = document.getElementById("week-detail-btn");
const monthDetailBtn = document.getElementById("month-detail-btn");
const weekDetailPanel = document.getElementById("week-detail-panel");
const monthDetailPanel = document.getElementById("month-detail-panel");
const yearSelectEl = document.getElementById("status-year-select");
const monthSelectEl = document.getElementById("status-month-select");
const menuStatusListEl = document.getElementById("menu-status-list");

const chartYearLabelEl = document.getElementById("chart-year-label");
const studyTimeChartEl = document.getElementById("study-time-chart");
const chartMenuSelectEl = document.getElementById("chart-menu-select");
const menuQtyChartEl = document.getElementById("menu-qty-chart");

let weekDetailOpen = false;
let monthDetailOpen = false;
let latestRenderedEntries = [];
let latestRenderedMenus = [];

function formatMinutesToLabel(totalMins) {
  const safe = Math.max(0, Math.floor(Number(totalMins) || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}時間${m}分`;
}

function formatDiffMinutesToLabel(diffMins) {
  const diff = Math.round(Number(diffMins) || 0);
  if (diff === 0) return "±0分";
  const sign = diff > 0 ? "+" : "-";
  const absMins = Math.abs(diff);
  const h = Math.floor(absMins / 60);
  const m = absMins % 60;
  return `${sign}${h}時間${m}分`;
}

function getTodayParts() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return { y, m, d, str: `${y}-${m}-${d}`, dateObj: new Date(y, now.getMonth(), now.getDate()) };
}

// 月曜始まりで「今週の月曜〜日曜」の範囲を取得
function getCurrentWeekRange(todayObj) {
  const day = todayObj.getDay(); // 0:日, 1:月 ... 6:土
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() + diffToMon);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start, end };
}

// 月曜始まりで「前週の月曜〜日曜」の範囲を取得
function getPreviousWeekRange(currentWeekRange) {
  const start = new Date(
    currentWeekRange.start.getFullYear(),
    currentWeekRange.start.getMonth(),
    currentWeekRange.start.getDate() - 7
  );
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start, end };
}

function getPreviousMonthInfo(year, monthIndex) {
  const prevDateObj = new Date(year, monthIndex - 1, 1);
  return {
    year: prevDateObj.getFullYear(),
    monthIndex: prevDateObj.getMonth(),
    ym: toYmStr(prevDateObj)
  };
}

function parseDateStrLocal(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function isDateInRange(dateStr, startObj, endObj) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return false;
  return d >= startObj && d <= endObj;
}

function isDateInCurrentMonth(dateStr, year, monthIndex) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return false;
  return d.getFullYear() === year && d.getMonth() === monthIndex;
}

function isDateInYear(dateStr, year) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return false;
  return d.getFullYear() === year;
}

function toYmStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getYearMonthStrings(year) {
  const list = [];
  for (let m = 1; m <= 12; m++) {
    list.push(`${year}-${String(m).padStart(2, "0")}`);
  }
  return list;
}

function normalizeEntryFromStateOrRecord(dateStr, rawMinutes, stateObj) {
  const state = stateObj && typeof stateObj === "object" ? stateObj : {};
  const hasHoursOrMins = state.hours !== undefined || state.mins !== undefined;
  const computedMins = hasHoursOrMins
    ? Number(state.hours || 0) * 60 + Number(state.mins || 0)
    : Number(rawMinutes || 0);

  return {
    date: dateStr,
    minutes: Number.isFinite(computedMins) && computedMins > 0 ? computedMins : 0,
    menus: Array.isArray(state.menus) ? state.menus : [],
    counts: state.counts && typeof state.counts === "object" ? state.counts : {},
    extraItems: Array.isArray(state.extraItems) ? state.extraItems : []
  };
}

async function fetchMonthRecordsFromSheet(ymStr) {
  if (!STATUS_GAS_URL || STATUS_GAS_URL.includes("ここにGAS")) return {};
  try {
    const res = await fetch(`${STATUS_GAS_URL}?month=${encodeURIComponent(ymStr)}`);
    const json = await res.json();
    if (json && json.ok && json.records && typeof json.records === "object") {
      return json.records;
    }
  } catch (e) {}
  return {};
}

async function fetchLatestMenusForStatus() {
  if (typeof fetchMenusFromSheet === "function") {
    const sheetMenus = await fetchMenusFromSheet();
    if (Array.isArray(sheetMenus) && sheetMenus.length > 0) {
      return sheetMenus;
    }
  }
  return loadMasterMenusForStatus();
}

function mergeEntriesByDate(localEntries, sheetRecordsMap) {
  const mergedMap = new Map();

  localEntries.forEach((entry) => {
    mergedMap.set(entry.date, entry);
  });

  if (sheetRecordsMap && typeof sheetRecordsMap === "object") {
    Object.entries(sheetRecordsMap).forEach(([dateStr, rec]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !rec || typeof rec !== "object") return;
      mergedMap.set(dateStr, normalizeEntryFromStateOrRecord(dateStr, rec.minutes, rec.state));
    });
  }

  return Array.from(mergedMap.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function collectLocalLogEntries() {
  const entries = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("study_log_cache_")) continue;
      const dateStr = key.replace("study_log_cache_", "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const state = JSON.parse(raw);
      if (!state || typeof state !== "object") continue;

      const hours = Number(state.hours || 0);
      const mins = Number(state.mins || 0);
      const totalMinutes = hours * 60 + mins;

      entries.push({
        date: dateStr,
        minutes: totalMinutes,
        menus: Array.isArray(state.menus) ? state.menus : [],
        counts: state.counts && typeof state.counts === "object" ? state.counts : {},
        extraItems: Array.isArray(state.extraItems) ? state.extraItems : []
      });
    }
  } catch (e) {}

  entries.sort((a, b) => b.date.localeCompare(a.date));
  return entries;
}

function loadMasterMenusForStatus() {
  if (typeof loadLocalMenus === "function") {
    return loadLocalMenus();
  }
  try {
    const raw = localStorage.getItem(STATUS_MENUS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

let statusLoadSeq = 0;

function initYearMonthSelects() {
  if (!yearSelectEl || !monthSelectEl) return;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const startYear = 2025;
  const endYear = Math.max(startYear, currentYear);

  const prevYear = Number(yearSelectEl.value) || currentYear;
  const prevMonth = Number(monthSelectEl.value) || currentMonth;

  yearSelectEl.innerHTML = "";
  for (let y = startYear; y <= endYear; y++) {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    yearSelectEl.appendChild(opt);
  }

  const targetYear =
    prevYear >= startYear && prevYear <= endYear ? prevYear : currentYear;
  yearSelectEl.value = String(targetYear);

  const rebuildMonthOptions = (selectedYear, preferredMonth) => {
    const maxM = selectedYear === currentYear ? currentMonth : 12;
    monthSelectEl.innerHTML = "";
    for (let m = 1; m <= maxM; m++) {
      const opt = document.createElement("option");
      opt.value = String(m);
      opt.textContent = String(m);
      monthSelectEl.appendChild(opt);
    }
    const nextM =
      preferredMonth >= 1 && preferredMonth <= maxM
        ? preferredMonth
        : Math.min(currentMonth, maxM);
    monthSelectEl.value = String(nextM);
  };

  rebuildMonthOptions(targetYear, prevMonth);

  if (!yearSelectEl.dataset.boundYm) {
    yearSelectEl.dataset.boundYm = "1";
    yearSelectEl.addEventListener("change", () => {
      const yVal = Number(yearSelectEl.value) || currentYear;
      const mVal = Number(monthSelectEl.value) || 1;
      rebuildMonthOptions(yVal, mVal);
      initStatusPage();
    });

    monthSelectEl.addEventListener("change", () => {
      initStatusPage();
    });
  }
}

function getSelectedYearMonth() {
  const todayInfo = getTodayParts();
  const y = yearSelectEl ? Number(yearSelectEl.value) : todayInfo.y;
  const m = monthSelectEl ? Number(monthSelectEl.value) : todayInfo.dateObj.getMonth() + 1;
  const safeY = Number.isFinite(y) && y >= 2025 ? y : todayInfo.y;
  const safeM = Number.isFinite(m) && m >= 1 && m <= 12 ? m : todayInfo.dateObj.getMonth() + 1;
  return {
    year: safeY,
    monthIndex: safeM - 1,
    ym: `${safeY}-${String(safeM).padStart(2, "0")}`
  };
}

function escapeSvgText(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildMonthlyStudyMinutes(allEntries, year) {
  const monthlyMins = Array(12).fill(0);
  allEntries.forEach((entry) => {
    const d = parseDateStrLocal(entry.date);
    if (!d || d.getFullYear() !== year) return;
    monthlyMins[d.getMonth()] += Number(entry.minutes || 0);
  });
  return monthlyMins;
}

// 対象年の記録で実際に qty > 0 の学習履歴があるメニューだけを返す
function getYearActiveMenus(allEntries, masterMenus, year) {
  const yearEntries = allEntries.filter((entry) => isDateInYear(entry.date, year));
  const menuInfoMap = new Map();

  masterMenus.forEach((m) => {
    if (m && m.id) {
      menuInfoMap.set(String(m.id), {
        id: String(m.id),
        label: m.label || String(m.id),
        unit: m.unit || "",
        mainCategory: m.mainCategory || "",
        subCategory: m.subCategory || "",
        yearQty: 0,
        yearDays: 0
      });
    }
  });

  yearEntries.forEach((entry) => {
    const counts = entry && entry.counts && typeof entry.counts === "object" ? entry.counts : {};
    const entryMenus = Array.isArray(entry.menus) && entry.menus.length > 0 ? entry.menus : [];

    entryMenus.forEach((m) => {
      if (!m || !m.id) return;
      const id = String(m.id);
      if (!menuInfoMap.has(id)) {
        menuInfoMap.set(id, {
          id,
          label: m.label || id,
          unit: m.unit || "",
          mainCategory: m.mainCategory || "",
          subCategory: m.subCategory || "",
          yearQty: 0,
          yearDays: 0
        });
      }
    });

    Object.entries(counts).forEach(([rawId, rawQty]) => {
      const id = String(rawId || "");
      const qty = Number(rawQty || 0);
      if (!id || qty <= 0) return;
      if (!menuInfoMap.has(id)) {
        menuInfoMap.set(id, {
          id,
          label: id,
          unit: "",
          mainCategory: "",
          subCategory: "",
          yearQty: 0,
          yearDays: 0
        });
      }
      const info = menuInfoMap.get(id);
      info.yearQty += qty;
      info.yearDays += 1;
    });
  });

  return Array.from(menuInfoMap.values()).filter((item) => item.yearQty > 0);
}

function collectChartMenuOptions(allEntries, masterMenus, year) {
  return getYearActiveMenus(allEntries, masterMenus, year).map((item) => ({
    id: item.id,
    label: item.label,
    unit: item.unit
  }));
}

function buildMonthlyMenuQty(allEntries, masterMenus, year, menuId) {
  const monthlyQty = Array(12).fill(0);
  if (!menuId) return monthlyQty;

  allEntries.forEach((entry) => {
    const d = parseDateStrLocal(entry.date);
    if (!d || d.getFullYear() !== year) return;
    const qty = Number((entry.counts && entry.counts[menuId]) || 0);
    if (qty > 0) {
      monthlyQty[d.getMonth()] += qty;
    }
  });

  return monthlyQty;
}

function renderSvgBarChart(containerEl, values, formatValueText, accentColor = "#4f775d") {
  if (!containerEl) return;

  const width = 600;
  const height = 210;
  const padLeft = 10;
  const padRight = 10;
  const padTop = 24;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...values.map((v) => Number(v || 0)));
  const colW = plotW / 12;
  const barW = Math.max(12, colW * 0.56);

  const barsSvg = values
    .map((rawVal, idx) => {
      const val = Number(rawVal || 0);
      const ratio = val / maxVal;
      const barH = val > 0 ? Math.max(4, ratio * plotH) : 0;
      const x = padLeft + idx * colW + (colW - barW) / 2;
      const y = padTop + (plotH - barH);
      const labelY = Math.max(12, y - 5);
      const valText = val > 0 ? formatValueText(val) : "";
      const monthLabel = `${idx + 1}月`;

      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${accentColor}" opacity="${val > 0 ? "0.9" : "0.15"}"></rect>
          ${
            valText
              ? `<text x="${(x + barW / 2).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="10" fill="#333">${escapeSvgText(valText)}</text>`
              : ""
          }
          <text x="${(x + barW / 2).toFixed(1)}" y="${(height - 8).toFixed(1)}" text-anchor="middle" font-size="11" fill="#555">${monthLabel}</text>
        </g>
      `;
    })
    .join("");

  const baseLineY = padTop + plotH;
  containerEl.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="auto" role="img" style="display:block;max-width:100%;">
      <line x1="${padLeft}" y1="${baseLineY}" x2="${width - padRight}" y2="${baseLineY}" stroke="#d8dde2" stroke-width="1" />
      ${barsSvg}
    </svg>
  `;
}

function syncMenuChartSelect(options) {
  if (!chartMenuSelectEl) return;
  const prevVal = chartMenuSelectEl.value;
  chartMenuSelectEl.innerHTML = "";

  if (options.length === 0) {
    chartMenuSelectEl.disabled = true;
    return;
  }

  chartMenuSelectEl.disabled = false;
  options.forEach((optItem) => {
    const opt = document.createElement("option");
    opt.value = optItem.id;
    opt.textContent = optItem.unit ? `${optItem.label}（${optItem.unit}）` : optItem.label;
    chartMenuSelectEl.appendChild(opt);
  });

  if (options.some((o) => o.id === prevVal)) {
    chartMenuSelectEl.value = prevVal;
  } else {
    chartMenuSelectEl.value = options[0].id;
  }
}

function renderYearlyCharts(allEntries, masterMenus, year) {
  if (chartYearLabelEl) {
    chartYearLabelEl.textContent = `${year}年`;
  }

  const monthlyMins = buildMonthlyStudyMinutes(allEntries, year);
  renderSvgBarChart(
    studyTimeChartEl,
    monthlyMins,
    (mins) => {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h > 0 && m > 0) return `${h}h${m}m`;
      if (h > 0) return `${h}h`;
      return `${m}m`;
    },
    "#4f775d"
  );

  const menuOptions = collectChartMenuOptions(allEntries, masterMenus, year);
  syncMenuChartSelect(menuOptions);

  const selectedMenuId = chartMenuSelectEl ? chartMenuSelectEl.value : "";
  const selectedMenu = menuOptions.find((o) => o.id === selectedMenuId);
  const unit = selectedMenu ? selectedMenu.unit : "";
  const monthlyQty = buildMonthlyMenuQty(allEntries, masterMenus, year, selectedMenuId);

  renderSvgBarChart(
    menuQtyChartEl,
    monthlyQty,
    (qty) => `${qty}${unit}`,
    "#4f775d"
  );
}

function appendImplementedMenus(panelEl, entries, masterMenus) {
  if (!panelEl) return;

  const menuTotals = new Map();
  masterMenus.forEach((m) => {
    if (m && m.id) {
      menuTotals.set(String(m.id), {
        label: m.label || String(m.id),
        unit: m.unit || "",
        qty: 0
      });
    }
  });

  entries.forEach((entry) => {
    const counts = entry && entry.counts && typeof entry.counts === "object" ? entry.counts : {};
    const eMenus = Array.isArray(entry.menus) && entry.menus.length > 0 ? entry.menus : [];
    eMenus.forEach((m) => {
      if (!m || !m.id) return;
      const id = String(m.id);
      if (!menuTotals.has(id)) {
        menuTotals.set(id, { label: m.label || id, unit: m.unit || "", qty: 0 });
      }
    });

    Object.entries(counts).forEach(([rawId, rawQty]) => {
      const id = String(rawId || "");
      const qty = Number(rawQty || 0);
      if (!id || qty <= 0) return;
      if (!menuTotals.has(id)) {
        menuTotals.set(id, { label: id, unit: "", qty: 0 });
      }
      menuTotals.get(id).qty += qty;
    });
  });

  const activeMenusList = Array.from(menuTotals.values()).filter((x) => x.qty > 0);
  if (activeMenusList.length === 0) return;

  const mHeading = document.createElement("div");
  mHeading.className = "detail-sub-heading";
  mHeading.textContent = "実施したメニュー";
  panelEl.appendChild(mHeading);

  const mList = document.createElement("ul");
  mList.className = "detail-mini-list";
  activeMenusList.forEach((item) => {
    const li = document.createElement("li");
    li.className = "detail-mini-item";

    const nSpan = document.createElement("span");
    nSpan.textContent = item.label;

    const qSpan = document.createElement("span");
    qSpan.textContent = `${item.qty}${item.unit}`;

    li.appendChild(nSpan);
    li.appendChild(qSpan);
    mList.appendChild(li);
  });
  panelEl.appendChild(mList);
}

function buildWeekDetailContent(panelEl, weekEntries, masterMenus, prevWeekSummary) {
  if (!panelEl) return;
  panelEl.innerHTML = "";

  const prevList = document.createElement("ul");
  prevList.className = "detail-mini-list";

  const prevTotalLi = document.createElement("li");
  prevTotalLi.className = "detail-mini-item";
  const prevTotalLabel = document.createElement("span");
  prevTotalLabel.textContent = "前週の合計";
  const prevTotalVal = document.createElement("span");
  prevTotalVal.textContent = formatMinutesToLabel(prevWeekSummary.prevWeekMinutes);
  prevTotalLi.appendChild(prevTotalLabel);
  prevTotalLi.appendChild(prevTotalVal);

  const diffLi = document.createElement("li");
  diffLi.className = "detail-mini-item";
  const diffLabel = document.createElement("span");
  diffLabel.textContent = "前週との差";
  const diffVal = document.createElement("span");
  diffVal.textContent = formatDiffMinutesToLabel(
    prevWeekSummary.currentWeekMinutes - prevWeekSummary.prevWeekMinutes
  );
  diffLi.appendChild(diffLabel);
  diffLi.appendChild(diffVal);

  prevList.appendChild(prevTotalLi);
  prevList.appendChild(diffLi);
  panelEl.appendChild(prevList);

  if (!Array.isArray(weekEntries) || weekEntries.length === 0) {
    const p = document.createElement("p");
    p.className = "empty-msg";
    p.textContent = "この期間の記録はまだありません。";
    panelEl.appendChild(p);
    return;
  }

  const dayHeading = document.createElement("div");
  dayHeading.className = "detail-sub-heading";
  dayHeading.textContent = "日別の勉強時間";
  panelEl.appendChild(dayHeading);

  const dayList = document.createElement("ul");
  dayList.className = "detail-mini-list";
  [...weekEntries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((entry) => {
      const li = document.createElement("li");
      li.className = "detail-mini-item";

      const dSpan = document.createElement("span");
      dSpan.textContent = entry.date;

      const tSpan = document.createElement("span");
      tSpan.textContent = formatMinutesToLabel(entry.minutes);

      li.appendChild(dSpan);
      li.appendChild(tSpan);
      dayList.appendChild(li);
    });
  panelEl.appendChild(dayList);

  appendImplementedMenus(panelEl, weekEntries, masterMenus);
}

function buildMonthDetailContent(panelEl, monthEntries, masterMenus, prevMonthSummary) {
  if (!panelEl) return;
  panelEl.innerHTML = "";

  const prevList = document.createElement("ul");
  prevList.className = "detail-mini-list";

  const prevTotalLi = document.createElement("li");
  prevTotalLi.className = "detail-mini-item";
  const prevTotalLabel = document.createElement("span");
  prevTotalLabel.textContent = "前月の合計";
  const prevTotalVal = document.createElement("span");
  prevTotalVal.textContent = formatMinutesToLabel(prevMonthSummary.prevMonthMinutes);
  prevTotalLi.appendChild(prevTotalLabel);
  prevTotalLi.appendChild(prevTotalVal);

  const diffLi = document.createElement("li");
  diffLi.className = "detail-mini-item";
  const diffLabel = document.createElement("span");
  diffLabel.textContent = "前月との差";
  const diffVal = document.createElement("span");
  diffVal.textContent = formatDiffMinutesToLabel(
    prevMonthSummary.currentMonthMinutes - prevMonthSummary.prevMonthMinutes
  );
  diffLi.appendChild(diffLabel);
  diffLi.appendChild(diffVal);

  prevList.appendChild(prevTotalLi);
  prevList.appendChild(diffLi);
  panelEl.appendChild(prevList);

  if (!Array.isArray(monthEntries) || monthEntries.length === 0) {
    const p = document.createElement("p");
    p.className = "empty-msg";
    p.textContent = "この期間の記録はまだありません。";
    panelEl.appendChild(p);
    return;
  }

  appendImplementedMenus(panelEl, monthEntries, masterMenus);
}

function renderDetailPanels(allEntries, masterMenus, todayInfo, weekRange) {
  const prevWeekRange = getPreviousWeekRange(weekRange);
  const prevMonthInfo = getPreviousMonthInfo(todayInfo.y, todayInfo.dateObj.getMonth());

  const weekEntries = allEntries.filter((entry) =>
    isDateInRange(entry.date, weekRange.start, weekRange.end)
  );
  const prevWeekEntries = allEntries.filter((entry) =>
    isDateInRange(entry.date, prevWeekRange.start, prevWeekRange.end)
  );
  const monthEntries = allEntries.filter((entry) =>
    isDateInCurrentMonth(entry.date, todayInfo.y, todayInfo.dateObj.getMonth())
  );
  const prevMonthEntries = allEntries.filter((entry) =>
    isDateInCurrentMonth(entry.date, prevMonthInfo.year, prevMonthInfo.monthIndex)
  );

  const currentWeekMinutes = weekEntries.reduce((sum, e) => sum + Number(e.minutes || 0), 0);
  const prevWeekMinutes = prevWeekEntries.reduce((sum, e) => sum + Number(e.minutes || 0), 0);
  const currentMonthMinutes = monthEntries.reduce((sum, e) => sum + Number(e.minutes || 0), 0);
  const prevMonthMinutes = prevMonthEntries.reduce((sum, e) => sum + Number(e.minutes || 0), 0);

  if (weekDetailPanel) {
    weekDetailPanel.hidden = !weekDetailOpen;
    if (weekDetailOpen) {
      buildWeekDetailContent(weekDetailPanel, weekEntries, masterMenus, {
        currentWeekMinutes,
        prevWeekMinutes
      });
    }
  }
  if (weekDetailBtn) {
    weekDetailBtn.classList.toggle("is-open", weekDetailOpen);
    weekDetailBtn.setAttribute("aria-expanded", String(weekDetailOpen));
    weekDetailBtn.textContent = weekDetailOpen ? "閉じる" : "詳細";
  }

  if (monthDetailPanel) {
    monthDetailPanel.hidden = !monthDetailOpen;
    if (monthDetailOpen) {
      buildMonthDetailContent(monthDetailPanel, monthEntries, masterMenus, {
        currentMonthMinutes,
        prevMonthMinutes
      });
    }
  }
  if (monthDetailBtn) {
    monthDetailBtn.classList.toggle("is-open", monthDetailOpen);
    monthDetailBtn.setAttribute("aria-expanded", String(monthDetailOpen));
    monthDetailBtn.textContent = monthDetailOpen ? "閉じる" : "詳細";
  }
}

function renderStatus(allEntries, masterMenus) {
  const todayInfo = getTodayParts();
  const weekRange = getCurrentWeekRange(todayInfo.dateObj);

  let weekMinutes = 0;
  let monthMinutes = 0;

  allEntries.forEach((entry) => {
    if (isDateInRange(entry.date, weekRange.start, weekRange.end)) {
      weekMinutes += entry.minutes;
    }
    if (isDateInCurrentMonth(entry.date, todayInfo.y, todayInfo.dateObj.getMonth())) {
      monthMinutes += entry.minutes;
    }
  });

  if (weekTotalEl) weekTotalEl.textContent = formatMinutesToLabel(weekMinutes);
  if (monthTotalEl) monthTotalEl.textContent = formatMinutesToLabel(monthMinutes);
  latestRenderedEntries = allEntries;
  latestRenderedMenus = masterMenus;
  renderDetailPanels(allEntries, masterMenus, todayInfo, weekRange);

  const selectedYm = getSelectedYearMonth();
  renderYearlyCharts(allEntries, masterMenus, selectedYm.year);

  // 対象年に学習履歴（qty > 0）があるメニューだけを対象にする
  const yearActiveMenus = getYearActiveMenus(allEntries, masterMenus, selectedYm.year);
  const filteredEntries = allEntries.filter((entry) =>
    isDateInCurrentMonth(entry.date, selectedYm.year, selectedYm.monthIndex)
  );

  const menuStatsMap = new Map();
  yearActiveMenus.forEach((m) => {
    menuStatsMap.set(m.id, {
      id: m.id,
      label: m.label,
      unit: m.unit,
      mainCategory: m.mainCategory || "",
      subCategory: m.subCategory || "",
      totalQty: 0,
      loggedDays: 0
    });
  });

  filteredEntries.forEach((entry) => {
    const counts = entry && entry.counts && typeof entry.counts === "object" ? entry.counts : {};
    menuStatsMap.forEach((stat, menuId) => {
      const qty = Number(counts[menuId] || 0);
      if (qty > 0) {
        stat.totalQty += qty;
        stat.loggedDays += 1;
      }
    });
  });

  if (!menuStatusListEl) return;
  menuStatusListEl.innerHTML = "";

  const rows = Array.from(menuStatsMap.values());
  if (rows.length === 0) {
    const empty = document.createElement("p");
    empty.className = "sub-caption";
    empty.textContent = `${selectedYm.year}年の学習履歴があるメニューはありません。`;
    menuStatusListEl.appendChild(empty);
    return;
  }

  rows.forEach((stat) => {
    const row = document.createElement("div");
    row.className = "status-menu-row";

    const left = document.createElement("div");
    const catLine = [stat.mainCategory, stat.subCategory].filter(Boolean).join(" / ");
    if (catLine) {
      const catEl = document.createElement("div");
      catEl.className = "menu-category";
      catEl.textContent = catLine;
      left.appendChild(catEl);
    }

    const titleEl = document.createElement("div");
    titleEl.className = "menu-title";
    titleEl.textContent = stat.label;
    left.appendChild(titleEl);

    const right = document.createElement("div");
    right.className = "status-menu-metrics";
    right.textContent = `合計 ${stat.totalQty}${stat.unit}（実施 ${stat.loggedDays}日）`;

    row.appendChild(left);
    row.appendChild(right);
    menuStatusListEl.appendChild(row);
  });
}

async function initStatusPage() {
  initYearMonthSelects();

  const seq = ++statusLoadSeq;
  const localEntries = collectLocalLogEntries();
  const initialMenus = loadMasterMenusForStatus();

  renderStatus(mergeEntriesByDate(localEntries, {}), initialMenus);

  const todayInfo = getTodayParts();
  const weekRange = getCurrentWeekRange(todayInfo.dateObj);
  const prevWeekRange = getPreviousWeekRange(weekRange);
  const prevMonthInfo = getPreviousMonthInfo(todayInfo.y, todayInfo.dateObj.getMonth());
  const selectedYm = getSelectedYearMonth();
  const currentYm = `${todayInfo.y}-${todayInfo.m}`;
  const targetMonths = Array.from(
    new Set([
      currentYm,
      prevMonthInfo.ym,
      selectedYm.ym,
      ...getYearMonthStrings(selectedYm.year),
      toYmStr(weekRange.start),
      toYmStr(weekRange.end),
      toYmStr(prevWeekRange.start),
      toYmStr(prevWeekRange.end)
    ])
  );

  const [monthMaps, latestMenus] = await Promise.all([
    Promise.all(targetMonths.map((ym) => fetchMonthRecordsFromSheet(ym))),
    fetchLatestMenusForStatus()
  ]);

  if (seq !== statusLoadSeq) return;

  if (Array.isArray(latestMenus) && latestMenus.length > 0) {
    try {
      localStorage.setItem(STATUS_MENUS_KEY, JSON.stringify(latestMenus));
    } catch (e) {}
  }

  const combinedSheetRecords = {};
  monthMaps.forEach((recMap) => {
    if (recMap && typeof recMap === "object") {
      Object.assign(combinedSheetRecords, recMap);
    }
  });

  renderStatus(mergeEntriesByDate(localEntries, combinedSheetRecords), latestMenus);
}

if (chartMenuSelectEl && !chartMenuSelectEl.dataset.boundChartMenu) {
  chartMenuSelectEl.dataset.boundChartMenu = "1";
  chartMenuSelectEl.addEventListener("change", () => {
    const { year } = getSelectedYearMonth();
    renderYearlyCharts(latestRenderedEntries, latestRenderedMenus, year);
  });
}

if (weekDetailBtn) {
  weekDetailBtn.addEventListener("click", () => {
    weekDetailOpen = !weekDetailOpen;
    const todayInfo = getTodayParts();
    const weekRange = getCurrentWeekRange(todayInfo.dateObj);
    renderDetailPanels(latestRenderedEntries, latestRenderedMenus, todayInfo, weekRange);
  });
}

if (monthDetailBtn) {
  monthDetailBtn.addEventListener("click", () => {
    monthDetailOpen = !monthDetailOpen;
    const todayInfo = getTodayParts();
    const weekRange = getCurrentWeekRange(todayInfo.dateObj);
    renderDetailPanels(latestRenderedEntries, latestRenderedMenus, todayInfo, weekRange);
  });
}

initStatusPage();