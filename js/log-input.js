let activeMenus = loadLocalMenus();
let counts = {};
let extraItems = [];
let loadRequestId = 0;
let hasLogUserMutated = false;
let cloudMeasuredMinutes = null;

const dateEl = document.getElementById("log-date");
const hoursEl = document.getElementById("study-hours");
const minsEl = document.getElementById("study-mins");
const priorityListEl = document.getElementById("priority-list");
const priorityCountEl = document.getElementById("priority-count");
const extraListEl = document.getElementById("extra-list");
const freeMemoEl = document.getElementById("free-memo");
const saveBtn = document.getElementById("save-btn");
const clearBtn = document.getElementById("clear-btn");
const statusEl = document.getElementById("status");
const timerSummaryEl = document.getElementById("timer-summary");

function formatHoursMinutes(totalMinutes) {
  const safeMin = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const h = Math.floor(safeMin / 60);
  const m = safeMin % 60;
  return `${h}時間${m}分`;
}

function getLocalMeasuredMinutesForDate(dateStr) {
  if (!dateStr) return 0;
  try {
    const raw = localStorage.getItem(`study_timer_total_${dateStr}`);
    return Math.max(0, Math.floor(Number(raw) || 0));
  } catch (e) {
    return 0;
  }
}

function getMeasuredMinutesForDate(dateStr) {
  const localMins = getLocalMeasuredMinutesForDate(dateStr);
  if (localMins > 0) return localMins;
  if (cloudMeasuredMinutes !== null && cloudMeasuredMinutes !== undefined) {
    return Math.max(0, Math.floor(Number(cloudMeasuredMinutes) || 0));
  }
  return localMins;
}

function renderTimerSummary(dateStr) {
  if (!timerSummaryEl) return;
  const mins = getMeasuredMinutesForDate(dateStr);
  timerSummaryEl.textContent = `計測時間は${formatHoursMinutes(mins)}です。`;
}

const applyTimerBtn = document.getElementById("apply-timer-btn");

if (applyTimerBtn) {
  applyTimerBtn.addEventListener("click", () => {
    const dateStr = dateEl ? dateEl.value : "";
    if (!dateStr) return;

    hasLogUserMutated = true;

    const mins = getMeasuredMinutesForDate(dateStr);
    const h = Math.min(15, Math.floor(mins / 60));
    const m = mins % 60;

    if (hoursEl) {
      hoursEl.value = String(h);
    }
    if (minsEl) {
      minsEl.value = String(m);
    }
  });
}

if (hoursEl) {
  hoursEl.addEventListener("change", () => {
    hasLogUserMutated = true;
  });
  hoursEl.addEventListener("input", () => {
    hasLogUserMutated = true;
  });
}

if (minsEl) {
  minsEl.addEventListener("change", () => {
    hasLogUserMutated = true;
  });
  minsEl.addEventListener("input", () => {
    hasLogUserMutated = true;
  });
}

if (freeMemoEl) {
  freeMemoEl.addEventListener("input", () => {
    hasLogUserMutated = true;
  });
}

function updateSaveButtonLabel(hasExistingRecord) {
  if (!saveBtn) return;
  saveBtn.textContent = hasExistingRecord ? "変更する" : "保存する";
}

function initTimeSelects() {
  if (hoursEl) {
    hoursEl.value = "0";
  }
  if (minsEl) {
    minsEl.value = "0";
  }
}

function resetToMenuSet(menuList) {
  activeMenus = (Array.isArray(menuList) ? menuList : []).map((m) => Object.assign({}, m));
  counts = {};
  activeMenus.forEach((item) => {
    counts[item.id] = 0;
  });
  extraItems = [];
  if (hoursEl) hoursEl.value = "0";
  if (minsEl) minsEl.value = "0";
  if (freeMemoEl) freeMemoEl.value = "";
}

function syncOverflowItems() {
  const nonOverflow = extraItems.filter((x) => !x.autoOverflow);
  const overflowList = [];

  activeMenus.forEach((item) => {
    const current = Number(counts[item.id] || 0);
    const target = Number(item.targetQty || 0);
    if (current > target) {
      overflowList.push({
        label: item.label,
        unit: item.unit,
        qty: current - target,
        autoOverflow: true,
        sourceId: item.id
      });
    }
  });

  extraItems = overflowList.concat(nonOverflow);
}

function renderPriority() {
  priorityListEl.innerHTML = "";

  if (priorityCountEl) {
    const achievedCount = activeMenus.filter(
      (item) => Number(counts[item.id] || 0) >= Number(item.targetQty || 0)
    ).length;
    priorityCountEl.textContent =
      activeMenus.length > 0 ? `${achievedCount}/${activeMenus.length}` : "";
  }

  if (activeMenus.length === 0) {
    const msg = document.createElement("p");
    msg.className = "empty-msg";
    msg.textContent = "メニューが登録されていません。「メニュー管理」から追加してください。";
    priorityListEl.appendChild(msg);
    return;
  }

  activeMenus.forEach((item, idx) => {
    const doneQty = Number(counts[item.id] || 0);
    const targetQty = Number(item.targetQty || 0);
    const isDone = doneQty >= targetQty;

    const card = document.createElement("div");
    card.className =
      "item-card" +
      (item.important ? " is-important" : "") +
      (isDone ? " is-done" : "");

    const indicator = createLeftIndicator(idx, Boolean(item.important));

    const textCol = document.createElement("div");
    textCol.style.minWidth = "0";
    const title = document.createElement("div");
    title.className = "item-title";
    title.textContent = item.label;

    const meta = document.createElement("div");
    meta.className = "item-meta";

    const statusSpan = document.createElement("span");
    statusSpan.className = "status-tag";
    statusSpan.textContent = isDone ? "達成" : "未達成";

    const targetBadge = document.createElement("span");
    targetBadge.className = "target-pill";
    targetBadge.textContent = `達成基準：${targetQty}${item.unit}`;

    statusSpan.className = "status-tag" + (isDone ? " is-achieved" : " is-pending");
    statusSpan.textContent = isDone ? "✓ 達成！" : "未達成";

    meta.appendChild(statusSpan);
    meta.appendChild(targetBadge);
    textCol.appendChild(title);
    textCol.appendChild(meta);

    if (item.detail) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "menu-detail-toggle";
      toggleBtn.textContent = "詳細を見る";

      const detailBox = document.createElement("div");
      detailBox.className = "menu-detail-box";
      detailBox.textContent = item.detail;

      toggleBtn.addEventListener("click", () => {
        const isOpen = detailBox.classList.toggle("is-open");
        toggleBtn.textContent = isOpen ? "詳細を閉じる" : "詳細を見る";
      });

      textCol.appendChild(toggleBtn);
      textCol.appendChild(detailBox);
    }

    const leftGroup = document.createElement("div");
    leftGroup.className = "menu-left-group";
    leftGroup.appendChild(indicator);
    leftGroup.appendChild(textCol);

    const box = document.createElement("div");
    box.className = "count-box";

    const sel = document.createElement("select");
    sel.setAttribute("aria-label", `${item.label}の達成した数`);
    const maxVal = Math.max(20, targetQty + 5);
    for (let n = 0; n <= maxVal; n++) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = String(n);
      if (n === doneQty) opt.selected = true;
      sel.appendChild(opt);
    }

    const unitLabel = document.createElement("span");
    unitLabel.className = "count-unit-label";
    unitLabel.textContent = item.unit;

    sel.addEventListener("change", () => {
      hasLogUserMutated = true;
      counts[item.id] = Number(sel.value);
      syncOverflowItems();
      renderAll();
    });

    box.appendChild(sel);
    box.appendChild(unitLabel);
    card.appendChild(leftGroup);
    card.appendChild(box);
    priorityListEl.appendChild(card);
  });
}

function renderExtras() {
  extraListEl.innerHTML = "";

  if (extraItems.length === 0) {
    const msg = document.createElement("p");
    msg.className = "empty-msg";
    msg.textContent = "追加でやった項目はまだありません。";
    extraListEl.appendChild(msg);
    return;
  }

  extraItems.forEach((ex, idx) => {
    const card = document.createElement("div");
    card.className = "extra-item-card";

    const info = document.createElement("div");
    const title = document.createElement("div");
    title.className = "extra-item-title";
    title.textContent = ex.label;

    const sub = document.createElement("div");
    sub.className = "extra-item-sub";
    sub.textContent = `追加した数：${ex.qty}${ex.unit}`;

    info.appendChild(title);
    info.appendChild(sub);

    const actions = document.createElement("div");
    actions.className = "extra-item-actions";

    const sel = document.createElement("select");
    for (let q = 1; q <= 20; q++) {
      const opt = document.createElement("option");
      opt.value = String(q);
      opt.textContent = `${q}${ex.unit}`;
      if (q === Number(ex.qty)) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener("change", () => {
      hasLogUserMutated = true;
      extraItems[idx].qty = Number(sel.value);
      renderExtras();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-remove";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      hasLogUserMutated = true;
      extraItems.splice(idx, 1);
      renderExtras();
    });

    actions.appendChild(sel);
    actions.appendChild(delBtn);

    card.appendChild(info);
    card.appendChild(actions);
    extraListEl.appendChild(card);
  });
}

function renderAll() {
  renderPriority();
  renderExtras();
}

async function getLatestMenusForNewDate() {
  const local = loadLocalMenus();
  const sheetMenus = await fetchMenusFromSheet();
  if (sheetMenus && sheetMenus.length > 0) {
    try {
      localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(sheetMenus));
    } catch (e) { }
    return sheetMenus;
  }
  return local;
}

async function loadRecord(dateStr) {
  const reqId = ++loadRequestId;
  hasLogUserMutated = false;
  cloudMeasuredMinutes = null;
  try {
    sessionStorage.setItem("selected_log_date", dateStr);
  } catch (e) {}
  const localMenus = loadLocalMenus();
  resetToMenuSet(localMenus);
  renderTimerSummary(dateStr);

  let hasCache = false;
  try {
    const cachedRaw = localStorage.getItem(`study_log_cache_${dateStr}`);
    if (cachedRaw) {
      const cachedState = JSON.parse(cachedRaw);
      if (cachedState && typeof cachedState === "object") {
        hasCache = true;
        if (Array.isArray(cachedState.menus) && cachedState.menus.length > 0) {
          activeMenus = cachedState.menus.map((m) => Object.assign({}, m));
          counts = {};
          activeMenus.forEach((item) => {
            counts[item.id] = 0;
          });
        }
        if (cachedState.hours !== undefined && hoursEl) hoursEl.value = String(cachedState.hours);
        if (cachedState.mins !== undefined && minsEl) minsEl.value = String(cachedState.mins);
        if (cachedState.memo !== undefined && freeMemoEl) freeMemoEl.value = String(cachedState.memo);

        if (cachedState.counts && typeof cachedState.counts === "object") {
          const idToLabel = new Map(
            (Array.isArray(cachedState.menus) ? cachedState.menus : []).map((m) => [
              String(m.id),
              m.label
            ])
          );
          const countByLabel = new Map();
          Object.keys(cachedState.counts).forEach((k) => {
            const lbl = idToLabel.get(String(k));
            if (lbl) countByLabel.set(lbl, Number(cachedState.counts[k]));
          });

          activeMenus.forEach((item) => {
            const keyStr = String(item.id);
            if (cachedState.counts[keyStr] !== undefined) {
              counts[item.id] = Number(cachedState.counts[keyStr]);
            } else if (cachedState.counts[item.id] !== undefined) {
              counts[item.id] = Number(cachedState.counts[item.id]);
            } else if (countByLabel.has(item.label)) {
              counts[item.id] = Number(countByLabel.get(item.label));
            }
          });
        }
        if (Array.isArray(cachedState.extraItems)) {
          extraItems = cachedState.extraItems;
        }
      }
    }
  } catch (e) {}

  if (hasCache) {
    updateSaveButtonLabel(true);
    renderAll();
  } else {
    updateSaveButtonLabel(false);
    // その日初めて開くときはキャッシュが無いが、メニュー自体は
    // ローカルに保存されている。シートの応答を待たずにまず表示し、
    // 応答が返ってきたら最新状態に差し替える。待ってしまうと、
    // GASの初回アクセスが遅い日に「読み込み中...」のままになる。
    if (activeMenus.length > 0) {
      renderAll();
    } else {
      priorityListEl.innerHTML = '<p class="empty-msg">読み込み中...</p>';
      extraListEl.innerHTML = '<p class="empty-msg">読み込み中...</p>';
    }
  }

  const hasGas = GAS_URL && !GAS_URL.includes("ここにGAS");
  if (!hasGas) {
    renderAll();
    statusEl.textContent = `${dateStr} の記録を表示しています。`;
    return;
  }

  statusEl.textContent = `${dateStr} の記録を確認中...`;

  try {
    const recordFetch =
      typeof fetchWithTimeout === "function"
        ? fetchWithTimeout(`${GAS_URL}?date=${encodeURIComponent(dateStr)}`)
        : fetch(`${GAS_URL}?date=${encodeURIComponent(dateStr)}`);
    const [sheetMenus, recordJson] = await Promise.all([
      fetchMenusFromSheet(),
      recordFetch.then((r) => r.json())
    ]);

    if (reqId !== loadRequestId || dateEl.value !== dateStr) return;

    const json = recordJson;
    if (json && json.ok && json.record) {
      cloudMeasuredMinutes = Math.max(0, Number(json.record.minutes || 0));
      renderTimerSummary(dateStr);
    }

    if (hasLogUserMutated) {
      statusEl.textContent = "入力中のため、シートの記録では上書きしていません。";
      return;
    }

    let latestMenus = localMenus;
    if (sheetMenus && sheetMenus.length > 0) {
      try {
        localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(sheetMenus));
      } catch (e) { }
      latestMenus = sheetMenus;
    }

    resetToMenuSet(latestMenus);

    if (json && json.ok && json.record) {
      const totalMin = Math.max(0, Number(json.record.minutes || 0));
      if (hoursEl) hoursEl.value = String(Math.floor(totalMin / 60));
      if (minsEl) minsEl.value = String(totalMin % 60);
      if (freeMemoEl) freeMemoEl.value = json.record.memo || "";

      if (json.record.state) {
        if (Array.isArray(json.record.state.menus)) {
          const latestMap = new Map(latestMenus.map((m) => [m.id, m]));
          activeMenus = json.record.state.menus.map((m) => {
            const savedItem = Object.assign({}, m);
            const latestItem = latestMap.get(savedItem.id);
            if (latestItem && latestItem.updatedDate && dateStr >= latestItem.updatedDate) {
              return Object.assign({}, latestItem);
            }
            return savedItem;
          });
        }
        if (Array.isArray(latestMenus) && latestMenus.length > 0) {
          const existingIds = new Set(activeMenus.map((m) => m.id));
          latestMenus.forEach((lm) => {
            if (!existingIds.has(lm.id) && (!lm.updatedDate || dateStr >= lm.updatedDate)) {
              activeMenus.push(Object.assign({}, lm));
            }
          });
        }

        counts = {};
        const savedCounts =
          json.record.state.counts && typeof json.record.state.counts === "object"
            ? json.record.state.counts
            : {};
        const savedMenuLabelById = new Map(
          (Array.isArray(json.record.state.menus) ? json.record.state.menus : []).map((m) => [
            m.id,
            m.label
          ])
        );
        const countByLabel = new Map();
        Object.keys(savedCounts).forEach((k) => {
          const lbl = savedMenuLabelById.get(k);
          if (lbl) countByLabel.set(lbl, Number(savedCounts[k]));
        });

        activeMenus.forEach((item) => {
          if (savedCounts[item.id] !== undefined) {
            counts[item.id] = Number(savedCounts[item.id]);
          } else if (countByLabel.has(item.label)) {
            counts[item.id] = Number(countByLabel.get(item.label));
          } else {
            counts[item.id] = 0;
          }
        });

        if (Array.isArray(json.record.state.extraItems)) {
          extraItems = json.record.state.extraItems;
        }
      }
      updateSaveButtonLabel(true);
      renderAll();
      statusEl.textContent = `${dateStr} の記録を表示しています。`;
    } else {
      updateSaveButtonLabel(hasCache);
      renderAll();
      statusEl.textContent = `${dateStr} は新規入力です。`;
    }
  } catch (err) {
    if (reqId !== loadRequestId || dateEl.value !== dateStr) return;
    if (!hasLogUserMutated) renderAll();
    statusEl.textContent = "読み込みに失敗しましたが、ローカルの項目で入力できます。";
  }
}

saveBtn.addEventListener("click", async () => {
  const dateVal = dateEl.value;
  if (!dateVal) {
    statusEl.textContent = "日付を選択してください。";
    return;
  }

  const h = Number(hoursEl.value || 0);
  const m = Number(minsEl.value || 0);
  const totalMinutes = h * 60 + m;
  const timeLabel = `${h}時間${m}分`;

  const completedItems = activeMenus
    .filter((item) => Number(counts[item.id] || 0) >= Number(item.targetQty || 0))
    .map((item) => `${item.label}（${counts[item.id]}${item.unit}）`);

  const extraSummary = extraItems.map((ex) => `${ex.label}：${ex.qty}${ex.unit}`);

  const payload = {
    date: dateVal,
    minutes: totalMinutes,
    timeLabel: timeLabel,
    completedItems: completedItems,
    extraItems: extraSummary,
    memo: freeMemoEl.value.trim(),
    state: {
      hours: h,
      mins: m,
      menus: sanitizeMenusForSave(activeMenus),
      counts: counts,
      extraItems: extraItems
    }
  };

  try {
    localStorage.setItem(`study_log_cache_${dateVal}`, JSON.stringify(payload.state));
  } catch (e) {}

  statusEl.textContent = "保存しています...";
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    statusEl.textContent = `${dateVal}（${timeLabel}）の記録を保存しました。`;
    window.location.href = "log-calendar.html";
  } catch (err) {
    statusEl.textContent = "保存エラー: " + err.message;
  }
});

clearBtn.addEventListener("click", () => {
  loadRequestId++;
  hasLogUserMutated = false;
  cloudMeasuredMinutes = null;
  const dateVal = dateEl.value;
  resetToMenuSet(loadLocalMenus());
  renderAll();
  updateSaveButtonLabel(false);

  if (dateVal) {
    try {
      localStorage.removeItem(`study_log_cache_${dateVal}`);
    } catch (e) {}
    clearTimerStateForDate(dateVal);
    renderTimerSummary(dateVal);
    statusEl.textContent = `${dateVal} の入力内容をクリアしました。`;
  } else {
    renderTimerSummary("");
    statusEl.textContent = "入力内容をクリアしました。";
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
});

dateEl.addEventListener("change", () => {
  const nextDate = dateEl.value;
  try {
    sessionStorage.setItem("selected_log_date", nextDate);
  } catch (e) {}
  if (nextDate && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
    const url = new URL(window.location.href);
    url.searchParams.set("date", nextDate);
    window.history.replaceState({}, "", url.toString());
  }
  loadRecord(nextDate);
});

initTimeSelects();
const params = new URLSearchParams(window.location.search);
const paramDate = params.get("date");
let savedDate = null;
try {
  savedDate = sessionStorage.getItem("selected_log_date");
} catch (e) {}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const today = getTodayStr();
// 前日に選んだ日付が残っていると、その日初めて開いたときに
// 前日の記録を表示してしまう。過去の日付が残っていたら今日にする。
// 過去の記録を見たい場合はカレンダーから日付指定で開ける。
const initialDate =
  paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)
    ? paramDate
    : (savedDate && /^\d{4}-\d{2}-\d{2}$/.test(savedDate) && savedDate >= today
        ? savedDate
        : today);
// 記録データがある最初の月（2026年12月）から今日まで選べるようにする
dateEl.min = "2026-12-01";
dateEl.max = today;
dateEl.value = initialDate;
loadRecord(initialDate);

// アプリを閉じずに日付が変わった場合（スマホで翌日にそのまま開いた場合など）は、
// タスクキルしなくても今日の記録に切り替える。過去の日付を意図して
// 見ている場合や、入力途中の場合は勝手に切り替えない。
let lastKnownToday = today;
function checkDateRollover() {
  const currentToday = getTodayStr();
  if (currentToday === lastKnownToday) return;
  const wasShowingToday = dateEl.value === lastKnownToday;
  lastKnownToday = currentToday;
  dateEl.max = currentToday;
  if (!wasShowingToday) return;
  if (hasLogUserMutated) {
    statusEl.textContent = "日付が変わりました。入力内容を確認してから日付を切り替えてください。";
    return;
  }
  dateEl.value = currentToday;
  loadRecord(currentToday);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkDateRollover();
});
window.addEventListener("pageshow", checkDateRollover);
window.addEventListener("focus", checkDateRollover);