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

const tplCatMain = document.getElementById("tpl-cat-main");
const tplCatSub = document.getElementById("tpl-cat-sub");
const tplStatusMenuRow = document.getElementById("tpl-status-menu-row");
const tplImplementedMenusWrap = document.getElementById("tpl-implemented-menus-wrap");

let weekDetailOpen = false;
let monthDetailOpen = false;
let latestRenderedEntries = [];
let latestRenderedMenus = [];
let hasUserSelectedYear = false;
let chartYearSelectEl = null;
let chartYearWrapEl = null;
let chartYearUnitEl = null;

const openMainCategories = new Set();
const openSubCategories = new Set();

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

const WEEKDAY_LABELS_JA = ["日", "月", "火", "水", "木", "金", "土"];

function formatDateWithWeekday(dateStr) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return String(dateStr || "");
  const weekday = WEEKDAY_LABELS_JA[d.getDay()] || "";
  return `${dateStr}（${weekday}）`;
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
  if (monthCacheMap.has(ymStr)) {
    return monthCacheMap.get(ymStr);
  }
  try {
    const res = await fetch(`${STATUS_GAS_URL}?month=${encodeURIComponent(ymStr)}`);
    const json = await res.json();
    if (json && json.ok && json.records && typeof json.records === "object") {
      monthCacheMap.set(ymStr, json.records);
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
let isSheetLoading = false;
const monthCacheMap = new Map();

// 記録データが存在する年＋現在年を集める
function collectAvailableYears(entries = []) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const yearSet = new Set([currentYear]);

  entries.forEach((entry) => {
    const d = parseDateStrLocal(entry && entry.date);
    if (!d) return;
    const hasMins = Number(entry.minutes || 0) > 0;
    const hasCount =
      entry.counts &&
      typeof entry.counts === "object" &&
      Object.values(entry.counts).some((v) => Number(v || 0) > 0);
    if (hasMins || hasCount) {
      yearSet.add(d.getFullYear());
    }
  });

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("study_log_cache_")) continue;
      const dateStr = key.replace("study_log_cache_", "");
      const d = parseDateStrLocal(dateStr);
      if (d) yearSet.add(d.getFullYear());
    }
  } catch (e) {}

  return Array.from(yearSet).sort((a, b) => b - a);
}

// 「年間推移グラフ [2026 v] 年」の形にして、選択肢は数字だけにする
function ensureAndSyncChartYearSelect(availableYears, selectedYear) {
  if (!chartYearLabelEl && !chartYearSelectEl) return null;

  if (!chartYearSelectEl) {
    chartYearSelectEl = document.getElementById("chart-year-select");
  }

  if (!chartYearSelectEl && chartYearLabelEl) {
    const wrap = document.createElement("div");
    wrap.className = "chart-year-picker";

    const sel = document.createElement("select");
    sel.id = "chart-year-select";
    sel.className = "compact-select chart-year-select";
    sel.setAttribute("aria-label", "グラフを表示する年");

    const unitSpan = document.createElement("span");
    unitSpan.className = "ym-unit chart-year-unit";
    unitSpan.textContent = "年";

    wrap.appendChild(sel);
    wrap.appendChild(unitSpan);
    chartYearLabelEl.replaceWith(wrap);

    chartYearWrapEl = wrap;
    chartYearSelectEl = sel;
    chartYearUnitEl = unitSpan;

    sel.addEventListener("change", () => {
      hasUserSelectedYear = true;
      const nextYear = Number(sel.value) || selectedYear;
      if (yearSelectEl) {
        const currentYear = new Date().getFullYear();
        const currentMonth = new Date().getMonth() + 1;
        const maxM = nextYear === currentYear ? currentMonth : 12;
        const mVal = Number(monthSelectEl && monthSelectEl.value) || 1;
        if (monthSelectEl) {
          monthSelectEl.innerHTML = "";
          for (let m = 1; m <= maxM; m++) {
            const opt = document.createElement("option");
            opt.value = String(m);
            opt.textContent = String(m);
            monthSelectEl.appendChild(opt);
          }
          monthSelectEl.value = String(Math.min(mVal, maxM));
        }
        yearSelectEl.value = String(nextYear);
      }
      renderYearlyCharts(latestRenderedEntries, latestRenderedMenus, nextYear);
      renderMenuSummarySection(latestRenderedEntries, latestRenderedMenus);
    });
  }

  const prevVal = Number(chartYearSelectEl.value);
  chartYearSelectEl.innerHTML = "";
  availableYears.forEach((y) => {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    chartYearSelectEl.appendChild(opt);
  });

  const targetVal =
    hasUserSelectedYear && availableYears.includes(prevVal)
      ? prevVal
      : availableYears.includes(selectedYear)
      ? selectedYear
      : availableYears[0];

  chartYearSelectEl.value = String(targetVal);
  return targetVal;
}

function initYearMonthSelects(entries = []) {
  if (!yearSelectEl || !monthSelectEl) return;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const availableYears = collectAvailableYears(entries);
  const latestYear = availableYears[0] || currentYear;

  const prevYear = hasUserSelectedYear ? Number(yearSelectEl.value) : latestYear;
  const prevMonth = Number(monthSelectEl.value) || currentMonth;

  yearSelectEl.innerHTML = "";
  availableYears.forEach((y) => {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    yearSelectEl.appendChild(opt);
  });

  const targetYear = availableYears.includes(prevYear) ? prevYear : latestYear;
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
  ensureAndSyncChartYearSelect(availableYears, targetYear);

  if (!yearSelectEl.dataset.boundYm) {
    yearSelectEl.dataset.boundYm = "1";
    yearSelectEl.addEventListener("change", () => {
      hasUserSelectedYear = true;
      const yVal = Number(yearSelectEl.value) || latestYear;
      const mVal = Number(monthSelectEl.value) || 1;
      rebuildMonthOptions(yVal, mVal);
      if (chartYearSelectEl) {
        chartYearSelectEl.value = String(yVal);
      }
      initStatusPage();
    });

    monthSelectEl.addEventListener("change", () => {
      initStatusPage();
    });
  }
}

function getSelectedYearMonth() {
  const todayInfo = getTodayParts();
  const rawYear =
    chartYearSelectEl && hasUserSelectedYear
      ? Number(chartYearSelectEl.value)
      : yearSelectEl
      ? Number(yearSelectEl.value)
      : todayInfo.y;
  const m = monthSelectEl ? Number(monthSelectEl.value) : todayInfo.dateObj.getMonth() + 1;
  const safeY = Number.isFinite(rawYear) && rawYear >= 2000 ? rawYear : todayInfo.y;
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
  const height = 240;
  const padLeft = 8;
  const padRight = 8;
  const padTop = 32;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...values.map((v) => Number(v || 0)));
  const colW = plotW / 12;
  const barW = Math.max(14, colW * 0.56);

  const barsSvg = values
    .map((rawVal, idx) => {
      const val = Number(rawVal || 0);
      const ratio = val / maxVal;
      const barH = val > 0 ? Math.max(5, ratio * plotH) : 0;
      const x = padLeft + idx * colW + (colW - barW) / 2;
      const y = padTop + (plotH - barH);
      const labelY = Math.max(16, y - 7);
      const valText = val > 0 ? formatValueText(val) : "";
      const monthLabel = `${idx + 1}月`;

      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${accentColor}" opacity="${val > 0 ? "0.9" : "0.15"}"></rect>
          ${
            valText
              ? `<text x="${(x + barW / 2).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="14" font-weight="700" fill="#333">${escapeSvgText(valText)}</text>`
              : ""
          }
          <text x="${(x + barW / 2).toFixed(1)}" y="${(height - 10).toFixed(1)}" text-anchor="middle" font-size="15" font-weight="600" fill="#444">${monthLabel}</text>
        </g>
      `;
    })
    .join("");

  const baseLineY = padTop + plotH;
  containerEl.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" role="img" style="display:block;width:100%;height:auto;max-width:100%;">
      <line x1="${padLeft}" y1="${baseLineY}" x2="${width - padRight}" y2="${baseLineY}" stroke="#d8dde2" stroke-width="1" />
      ${barsSvg}
    </svg>
  `;
}

function syncMenuChartSelect(options) {
  if (!chartMenuSelectEl) return;
  chartMenuSelectEl.classList.add("compact-select", "chart-menu-select");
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
  const availableYears = collectAvailableYears(allEntries);
  const activeYear = ensureAndSyncChartYearSelect(availableYears, year) || year;

  const monthlyMins = buildMonthlyStudyMinutes(allEntries, activeYear);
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

  const menuOptions = collectChartMenuOptions(allEntries, masterMenus, activeYear);
  syncMenuChartSelect(menuOptions);

  const selectedMenuId = chartMenuSelectEl ? chartMenuSelectEl.value : "";
  const selectedMenu = menuOptions.find((o) => o.id === selectedMenuId);
  const unit = selectedMenu ? selectedMenu.unit : "";
  const monthlyQty = buildMonthlyMenuQty(allEntries, masterMenus, activeYear, selectedMenuId);

  renderSvgBarChart(
    menuQtyChartEl,
    monthlyQty,
    (qty) => `${qty}${unit}`,
    "#4f775d"
  );
}

function appendImplementedMenus(panelEl, entries, masterMenus) {
  if (!panelEl || !tplImplementedMenusWrap || !tplCatMain || !tplCatSub) return;

  const masterMap = new Map();
  masterMenus.forEach((m) => {
    if (m && m.id) {
      masterMap.set(String(m.id), m);
    }
  });

  const menuTotals = new Map();
  masterMenus.forEach((m) => {
    if (m && m.id) {
      menuTotals.set(String(m.id), {
        id: String(m.id),
        label: m.label || String(m.id),
        unit: m.unit || "",
        mainCategory: m.mainCategory || "",
        subCategory: m.subCategory || "",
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
        menuTotals.set(id, {
          id,
          label: m.label || id,
          unit: m.unit || "",
          mainCategory: m.mainCategory || "",
          subCategory: m.subCategory || "",
          qty: 0
        });
      }
    });

    Object.entries(counts).forEach(([rawId, rawQty]) => {
      const id = String(rawId || "");
      const qty = Number(rawQty || 0);
      if (!id || qty <= 0) return;
      if (!menuTotals.has(id)) {
        const ref = masterMap.get(id);
        menuTotals.set(id, {
          id,
          label: (ref && ref.label) || id,
          unit: (ref && ref.unit) || "",
          mainCategory: (ref && ref.mainCategory) || "",
          subCategory: (ref && ref.subCategory) || "",
          qty: 0
        });
      }
      menuTotals.get(id).qty += qty;
    });
  });

  const activeMenusList = Array.from(menuTotals.values()).filter((x) => x.qty > 0);
  if (activeMenusList.length === 0) return;

  const wrapFrag = tplImplementedMenusWrap.content.cloneNode(true);
  const treeEl = wrapFrag.querySelector(".implemented-cat-tree");
  if (!treeEl) return;

  const tree = new Map();
  activeMenusList.forEach((item) => {
    const mainName = String(item.mainCategory || "").trim() || "カテゴリなし";
    const subName = String(item.subCategory || "").trim() || "その他";
    if (!tree.has(mainName)) tree.set(mainName, new Map());
    const subMap = tree.get(mainName);
    if (!subMap.has(subName)) subMap.set(subName, []);
    subMap.get(subName).push(item);
  });

  tree.forEach((subMap, mainName) => {
    const mainFrag = tplCatMain.content.cloneNode(true);
    const mainGroup = mainFrag.querySelector(".cat-main-group");
    const mainBtn = mainFrag.querySelector(".cat-main-toggle");
    const mainTitle = mainFrag.querySelector(".cat-main-title");
    const subContainer = mainFrag.querySelector(".cat-sub-container");

    mainTitle.textContent = mainName;
    bindAccordionToggle(mainBtn, subContainer, mainGroup, openMainCategories, mainName);

    subMap.forEach((itemsInSub, subName) => {
      const subFrag = tplCatSub.content.cloneNode(true);
      const subGroup = subFrag.querySelector(".cat-sub-group");
      const subBtn = subFrag.querySelector(".cat-sub-toggle");
      const subTitle = subFrag.querySelector(".cat-sub-title");
      const menuListWrap = subFrag.querySelector(".cat-menu-list");

      subTitle.textContent = `${subName}（${itemsInSub.length}）`;
      bindAccordionToggle(
        subBtn,
        menuListWrap,
        subGroup,
        openSubCategories,
        `${mainName}::${subName}`
      );

      itemsInSub.forEach((item) => {
        const li = document.createElement("div");
        li.className = "detail-mini-item";

        const nSpan = document.createElement("span");
        nSpan.textContent = item.label;

        const qSpan = document.createElement("span");
        qSpan.textContent = `${item.qty}${item.unit}`;

        li.appendChild(nSpan);
        li.appendChild(qSpan);
        menuListWrap.appendChild(li);
      });

      subContainer.appendChild(subFrag);
    });

    treeEl.appendChild(mainFrag);
  });

  panelEl.appendChild(wrapFrag);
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
    p.textContent = isSheetLoading ? "読み込み中..." : "この期間の記録はまだありません。";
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
      dSpan.textContent = formatDateWithWeekday(entry.date);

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
    p.textContent = isSheetLoading ? "読み込み中..." : "この期間の記録はまだありません。"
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

function bindAccordionToggle(btnEl, panelEl, groupEl, stateSet, stateKey) {
  if (!btnEl || !panelEl || !groupEl) return;
  const syncState = (isOpen) => {
    groupEl.classList.toggle("is-open", isOpen);
    panelEl.hidden = !isOpen;
    btnEl.setAttribute("aria-expanded", String(isOpen));
  };

  syncState(stateSet.has(stateKey));
  btnEl.addEventListener("click", () => {
    const nextOpen = !groupEl.classList.contains("is-open");
    if (nextOpen) {
      stateSet.add(stateKey);
    } else {
      stateSet.delete(stateKey);
    }
    syncState(nextOpen);
  });
}

function renderMenuSummarySection(allEntries, masterMenus) {
  if (!menuStatusListEl) return;
  const selectedYm = getSelectedYearMonth();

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

  menuStatusListEl.innerHTML = "";

  const rows = Array.from(menuStatsMap.values());
  if (rows.length === 0) {
    const empty = document.createElement("p");
    empty.className = "sub-caption";
    empty.textContent = `${selectedYm.year}年の学習履歴があるメニューはありません。`;
    menuStatusListEl.appendChild(empty);
    return;
  }

  const tree = new Map();
  rows.forEach((stat) => {
    const mainName = String(stat.mainCategory || "").trim() || "カテゴリなし";
    const subName = String(stat.subCategory || "").trim() || "その他";
    if (!tree.has(mainName)) tree.set(mainName, new Map());
    const subMap = tree.get(mainName);
    if (!subMap.has(subName)) subMap.set(subName, []);
    subMap.get(subName).push(stat);
  });

  tree.forEach((subMap, mainName) => {
    const mainFrag = tplCatMain ? tplCatMain.content.cloneNode(true) : null;
    if (!mainFrag) return;

    const mainGroup = mainFrag.querySelector(".cat-main-group");
    const mainBtn = mainFrag.querySelector(".cat-main-toggle");
    const mainTitle = mainFrag.querySelector(".cat-main-title");
    const subContainer = mainFrag.querySelector(".cat-sub-container");

    mainTitle.textContent = mainName;
    bindAccordionToggle(mainBtn, subContainer, mainGroup, openMainCategories, mainName);

    subMap.forEach((menuStats, subName) => {
      const subFrag = tplCatSub ? tplCatSub.content.cloneNode(true) : null;
      if (!subFrag) return;

      const subGroup = subFrag.querySelector(".cat-sub-group");
      const subBtn = subFrag.querySelector(".cat-sub-toggle");
      const subTitle = subFrag.querySelector(".cat-sub-title");
      const menuListWrap = subFrag.querySelector(".cat-menu-list");

      subTitle.textContent = `${subName}（${menuStats.length}）`;
      bindAccordionToggle(
        subBtn,
        menuListWrap,
        subGroup,
        openSubCategories,
        `${mainName}::${subName}`
      );

      menuStats.forEach((stat) => {
        const rowFrag = tplStatusMenuRow ? tplStatusMenuRow.content.cloneNode(true) : null;
        if (!rowFrag) return;

        const catEl = rowFrag.querySelector(".menu-category");
        const titleEl = rowFrag.querySelector(".menu-title");
        const metricsEl = rowFrag.querySelector(".status-menu-metrics");
        const catLine = [stat.mainCategory, stat.subCategory].filter(Boolean).join(" / ");

        if (catEl) {
          catEl.textContent = catLine;
          catEl.hidden = !catLine;
        }
        if (titleEl) titleEl.textContent = stat.label;
        if (metricsEl) {
          metricsEl.textContent = `合計 ${stat.totalQty}${stat.unit}（実施 ${stat.loggedDays}日）`;
        }

        menuListWrap.appendChild(rowFrag);
      });

      subContainer.appendChild(subFrag);
    });

    menuStatusListEl.appendChild(mainFrag);
  });
}

function renderStatus(allEntries, masterMenus) {
  initYearMonthSelects(allEntries);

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
  renderMenuSummarySection(allEntries, masterMenus);
}

async function initStatusPage() {
  const seq = ++statusLoadSeq;
  const localEntries = collectLocalLogEntries();
  const initialMenus = loadMasterMenusForStatus();

  isSheetLoading = true;
  const initialMerged = mergeEntriesByDate(localEntries, {});
  initYearMonthSelects(initialMerged);
  renderStatus(initialMerged, initialMenus);

  const todayInfo = getTodayParts();
  const weekRange = getCurrentWeekRange(todayInfo.dateObj);
  const prevWeekRange = getPreviousWeekRange(weekRange);
  const prevMonthInfo = getPreviousMonthInfo(todayInfo.y, todayInfo.dateObj.getMonth());
  const selectedYm = getSelectedYearMonth();
  const currentYm = `${todayInfo.y}-${todayInfo.m}`;

  // 毎回2025年からの全月を取らず、今すぐ必要な月（現在月・前月・選択月・週範囲）だけに絞る
  const targetMonths = Array.from(
    new Set([
      currentYm,
      prevMonthInfo.ym,
      selectedYm.ym,
      toYmStr(weekRange.start),
      toYmStr(weekRange.end),
      toYmStr(prevWeekRange.start),
      toYmStr(prevWeekRange.end)
    ])
  );

  try {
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

    isSheetLoading = false;
    renderStatus(mergeEntriesByDate(localEntries, combinedSheetRecords), latestMenus);
  } catch (e) {
    if (seq !== statusLoadSeq) return;
    isSheetLoading = false;
    renderStatus(mergeEntriesByDate(localEntries, {}), initialMenus);
  }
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