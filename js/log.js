let activeMenus = loadLocalMenus();
let counts = {};
let extraItems = [];

const dateEl = document.getElementById("log-date");
const hoursEl = document.getElementById("study-hours");
const minsEl = document.getElementById("study-mins");
const priorityListEl = document.getElementById("priority-list");
const extraListEl = document.getElementById("extra-list");
const freeMemoEl = document.getElementById("free-memo");
const saveBtn = document.getElementById("save-btn");
const statusEl = document.getElementById("status");

function initTimeSelects() {
  hoursEl.innerHTML = "";
  for (let h = 0; h <= 15; h++) {
    const opt = document.createElement("option");
    opt.value = String(h);
    opt.textContent = String(h);
    hoursEl.appendChild(opt);
  }

  minsEl.innerHTML = "";
  for (let m = 0; m < 60; m += 5) {
    const opt = document.createElement("option");
    opt.value = String(m);
    opt.textContent = String(m);
    minsEl.appendChild(opt);
  }
}

function resetToMenuSet(menuList) {
  activeMenus = (Array.isArray(menuList) ? menuList : []).map((m) => Object.assign({}, m));
  counts = {};
  activeMenus.forEach((item) => {
    counts[item.id] = 0;
  });
  extraItems = [];
  hoursEl.value = "0";
  minsEl.value = "0";
  freeMemoEl.value = "";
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

    const currentSpan = document.createElement("span");
    currentSpan.textContent = `達成した数：${doneQty}${item.unit}`;

    meta.appendChild(statusSpan);
    meta.appendChild(targetBadge);
    meta.appendChild(currentSpan);

    textCol.appendChild(title);
    textCol.appendChild(meta);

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
      opt.textContent = `${n}${item.unit}`;
      if (n === doneQty) opt.selected = true;
      sel.appendChild(opt);
    }

    sel.addEventListener("change", () => {
      counts[item.id] = Number(sel.value);
      syncOverflowItems();
      renderAll();
    });

    box.appendChild(sel);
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
      extraItems[idx].qty = Number(sel.value);
      renderExtras();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-remove";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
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
    } catch (e) {}
    return sheetMenus;
  }
  return local;
}

async function loadRecord(dateStr) {
  const latestMenus = await getLatestMenusForNewDate();
  resetToMenuSet(latestMenus);
  renderAll();

  if (!GAS_URL || GAS_URL.includes("ここにGAS")) return;

  statusEl.textContent = `${dateStr} の記録を読み込んでいます...`;
  try {
    const res = await fetch(`${GAS_URL}?date=${encodeURIComponent(dateStr)}`);
    const json = await res.json();
    if (json.ok && json.record) {
      const totalMin = Number(json.record.minutes || 0);
      hoursEl.value = String(Math.min(15, Math.floor(totalMin / 60)));
      const nearestMin = Math.round((totalMin % 60) / 5) * 5;
      minsEl.value = String(nearestMin === 60 ? 0 : nearestMin);
      freeMemoEl.value = json.record.memo || "";

      if (json.record.state) {
        if (Array.isArray(json.record.state.menus)) {
          activeMenus = json.record.state.menus.map((m) => Object.assign({}, m));
        }
        counts = {};
        activeMenus.forEach((item) => {
          counts[item.id] =
            json.record.state.counts && json.record.state.counts[item.id] !== undefined
              ? Number(json.record.state.counts[item.id])
              : 0;
        });
        if (Array.isArray(json.record.state.extraItems)) {
          extraItems = json.record.state.extraItems;
        }
      }
      renderAll();
      statusEl.textContent = `${dateStr} の記録を表示しています。`;
    } else {
      statusEl.textContent = `${dateStr} は新規入力です。`;
    }
  } catch (err) {
    statusEl.textContent = "読み込みに失敗しました。";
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

  statusEl.textContent = "保存しています...";
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    statusEl.textContent = `${dateVal}（${timeLabel}）の記録を保存しました。`;
  } catch (err) {
    statusEl.textContent = "保存エラー: " + err.message;
  }
});

dateEl.addEventListener("change", () => {
  loadRecord(dateEl.value);
});

initTimeSelects();
const today = new Date().toISOString().slice(0, 10);
dateEl.value = today;
loadRecord(today);