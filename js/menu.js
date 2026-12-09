let menus = loadLocalMenus();
let formImportant = false;

const mainCatEl = document.getElementById("menu-main-cat");
const subCatEl = document.getElementById("menu-sub-cat");
const nameEl = document.getElementById("menu-name");
const targetEl = document.getElementById("menu-target");
const unitEl = document.getElementById("menu-unit");
const formImpBtn = document.getElementById("form-imp-btn");
const addBtn = document.getElementById("add-btn");
const listEl = document.getElementById("menu-list");
const syncStatusEl = document.getElementById("sync-status");
const detailEl = document.getElementById("menu-detail");

const CATEGORY_MAP_STORAGE_KEY = "study_log_category_map_v1";

function loadCategoryMap() {
  const map = {};

  const ensureMain = (mainName) => {
    const key = String(mainName || "").trim();
    if (!key) return null;
    if (!Array.isArray(map[key])) {
      map[key] = [];
    }
    return map[key];
  };

  try {
    const raw = localStorage.getItem(CATEGORY_MAP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        Object.entries(parsed).forEach(([mainName, subs]) => {
          const list = ensureMain(mainName);
          if (list && Array.isArray(subs)) {
            subs.forEach((subName) => {
              const s = String(subName || "").trim();
              if (s && !list.includes(s)) list.push(s);
            });
          }
        });
      }
    }
  } catch (e) {}

  menus.forEach((m) => {
    const mainName = String(m.mainCategory || "").trim();
    const subName = String(m.subCategory || "").trim();
    if (mainName) {
      const list = ensureMain(mainName);
      if (list && subName && !list.includes(subName)) {
        list.push(subName);
      }
    }
  });

  return map;
}

function getSubOptionsForMain(categoryMap, mainName) {
  const key = String(mainName || "").trim();
  if (key && Array.isArray(categoryMap[key])) {
    return categoryMap[key];
  }
  const allSubs = new Set();
  Object.values(categoryMap).forEach((subs) => {
    if (Array.isArray(subs)) {
      subs.forEach((s) => s && allSubs.add(String(s)));
    }
  });
  return Array.from(allSubs);
}

function fillCategorySelect(selectEl, options, selectedValue = "") {
  if (!selectEl) return;
  const currentVal = selectedValue || selectEl.value;
  selectEl.innerHTML = "";

  const emptyOpt = document.createElement("option");
  emptyOpt.value = "";
  emptyOpt.textContent = "選択してください";
  selectEl.appendChild(emptyOpt);

  options.forEach((optVal) => {
    const opt = document.createElement("option");
    opt.value = optVal;
    opt.textContent = optVal;
    if (optVal === currentVal) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  });
}

function refreshCategorySelects(selectedMain = "", selectedSub = "") {
  const categoryMap = loadCategoryMap();
  const mainOptions = Object.keys(categoryMap);
  fillCategorySelect(mainCatEl, mainOptions, selectedMain);

  const activeMain = mainCatEl ? mainCatEl.value : selectedMain;
  const subOptions = getSubOptionsForMain(categoryMap, activeMain);
  fillCategorySelect(subCatEl, subOptions, selectedSub);
}

if (mainCatEl) {
  mainCatEl.addEventListener("change", () => {
    const categoryMap = loadCategoryMap();
    const subOptions = getSubOptionsForMain(categoryMap, mainCatEl.value);
    fillCategorySelect(subCatEl, subOptions, "");
  });
}

function setSyncStatus(msg) {
  syncStatusEl.textContent = msg;
}

function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function updateFormImpButton() {
  formImpBtn.classList.toggle("is-active", formImportant);
  formImpBtn.setAttribute("aria-pressed", String(formImportant));
}

formImpBtn.addEventListener("click", () => {
  formImportant = !formImportant;
  updateFormImpButton();
});

function attachSmoothLongPress(row, initialIndex) {
  let holdTimer = null;
  let dragging = false;
  let startY = 0;
  let currentOffsetY = 0;
  let fromIndex = initialIndex;
  let targetIndex = initialIndex;
  let stepHeight = 0;
  let rafId = null;
  let pendingY = null;

  const getClientY = (e) => {
    if (e.touches && e.touches.length > 0) return e.touches[0].clientY;
    if (e.changedTouches && e.changedTouches.length > 0) return e.changedTouches[0].clientY;
    return e.clientY;
  };

  const applyVisualPositions = () => {
    const rows = Array.from(listEl.querySelectorAll(".menu-row"));
    rows.forEach((r, i) => {
      if (i === fromIndex) {
        r.style.transform = `translate3d(0, ${currentOffsetY}px, 0) scale(1.015)`;
        return;
      }
      r.classList.add("is-shifting");
      if (targetIndex > fromIndex && i > fromIndex && i <= targetIndex) {
        r.style.transform = `translate3d(0, ${-stepHeight}px, 0)`;
      } else if (targetIndex < fromIndex && i >= targetIndex && i < fromIndex) {
        r.style.transform = `translate3d(0, ${stepHeight}px, 0)`;
      } else {
        r.style.transform = "translate3d(0, 0, 0)";
      }
    });
  };

  const updateFrame = () => {
    rafId = null;
    if (!dragging || pendingY === null) return;

    currentOffsetY = pendingY - startY;
    const shiftedSteps = Math.round(currentOffsetY / stepHeight);
    targetIndex = Math.max(0, Math.min(menus.length - 1, fromIndex + shiftedSteps));
    applyVisualPositions();
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    pendingY = getClientY(e);
    if (!rafId) {
      rafId = requestAnimationFrame(updateFrame);
    }
  };

  const cleanupListeners = () => {
    window.removeEventListener("mousemove", onPointerMove);
    window.removeEventListener("touchmove", onPointerMove);
    window.removeEventListener("mouseup", onPointerUp);
    window.removeEventListener("touchend", onPointerUp);
  };

  const onPointerUp = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    cleanupListeners();

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (!dragging) return;
    dragging = false;

    const rows = Array.from(listEl.querySelectorAll(".menu-row"));
    rows.forEach((r) => {
      r.classList.remove("is-dragging", "is-shifting");
      r.style.transform = "";
    });

    if (targetIndex !== fromIndex) {
      const moved = menus.splice(fromIndex, 1)[0];
      menus.splice(targetIndex, 0, moved);
      persistMenus(menus, setSyncStatus);
      render();
    }
  };

  const onPointerDown = (e) => {
    if (e.target.closest("button, input, textarea")) return;
    if (e.target.closest("button, input")) return;
    if (menus.length <= 1) return;

    const y = getClientY(e);
    holdTimer = setTimeout(() => {
      const rows = Array.from(listEl.querySelectorAll(".menu-row"));
      const rect = row.getBoundingClientRect();
      const gap = 10;
      stepHeight = rect.height + gap;
      fromIndex = rows.indexOf(row);
      targetIndex = fromIndex;
      startY = y;
      currentOffsetY = 0;
      pendingY = y;
      dragging = true;

      row.classList.add("is-dragging");
      window.addEventListener("mousemove", onPointerMove, { passive: false });
      window.addEventListener("touchmove", onPointerMove, { passive: false });
      window.addEventListener("mouseup", onPointerUp);
      window.addEventListener("touchend", onPointerUp);
    }, 280);
  };

  row.addEventListener("mousedown", onPointerDown);
  row.addEventListener("touchstart", onPointerDown, { passive: true });
  row.addEventListener("mouseup", () => {
    if (!dragging && holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
      cleanupListeners();
    }
  });
  row.addEventListener("touchend", () => {
    if (!dragging && holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
      cleanupListeners();
    }
  });
}

function render() {
  listEl.innerHTML = "";

  if (menus.length === 0) {
    const empty = document.createElement("p");
    empty.className = "sub-caption";
    empty.textContent = "まだメニューが登録されていません。上のフォームから追加してください。";
    listEl.appendChild(empty);
    return;
  }

  menus.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className =
      "menu-row" +
      (item.important ? " is-important" : "") +
      (item.editing ? " is-editing" : "");

    const indicator = createLeftIndicator(idx, Boolean(item.important));
    const info = document.createElement("div");
    const actions = document.createElement("div");
    actions.className = "menu-actions";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-del";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      menus.splice(idx, 1);
      persistMenus(menus, setSyncStatus);
      render();
    });

    if (item.editing) {
      let draftImportant = Boolean(item.important);

      const makeField = (labelText, controlEl) => {
        const wrap = document.createElement("div");
        wrap.className = "edit-field";

        const lbl = document.createElement("label");
        lbl.textContent = labelText;
        if (controlEl.id) lbl.htmlFor = controlEl.id;

        wrap.appendChild(lbl);
        wrap.appendChild(controlEl);
        return wrap;
      };

      const editWrap = document.createElement("div");
      editWrap.className = "edit-inline-grid";

      const categoryMap = loadCategoryMap();

      const mainCatInput = document.createElement("select");
      mainCatInput.id = `edit-main-cat-${idx}`;
      fillCategorySelect(mainCatInput, Object.keys(categoryMap), item.mainCategory || "");

      const subCatInput = document.createElement("select");
      subCatInput.id = `edit-sub-cat-${idx}`;
      fillCategorySelect(
        subCatInput,
        getSubOptionsForMain(categoryMap, item.mainCategory || ""),
        item.subCategory || ""
      );

      mainCatInput.addEventListener("change", () => {
        fillCategorySelect(subCatInput, getSubOptionsForMain(categoryMap, mainCatInput.value), "");
      });

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.id = `edit-name-${idx}`;
      nameInput.className = "edit-name-input";
      nameInput.value = item.label;

      const targetInput = document.createElement("input");
      targetInput.type = "number";
      targetInput.min = "1";
      targetInput.id = `edit-target-${idx}`;
      targetInput.className = "edit-target-input";
      targetInput.value = String(item.targetQty);

      const unitInput = document.createElement("input");
      unitInput.type = "text";
      unitInput.id = `edit-unit-${idx}`;
      unitInput.className = "edit-unit-input";
      unitInput.value = item.unit;

      const editImpBtn = document.createElement("button");
      editImpBtn.type = "button";
      editImpBtn.className = "important-toggle-form" + (draftImportant ? " is-active" : "");
      editImpBtn.textContent = "重要";
      editImpBtn.setAttribute("aria-pressed", String(draftImportant));
      editImpBtn.addEventListener("click", () => {
        draftImportant = !draftImportant;
        editImpBtn.classList.toggle("is-active", draftImportant);
        editImpBtn.setAttribute("aria-pressed", String(draftImportant));
      });

      const detailInput = document.createElement("textarea");
      detailInput.id = `edit-detail-${idx}`;
      detailInput.className = "edit-detail-input";
      detailInput.value = item.detail || "";

      const commitEdit = () => {
        const nextMainCat = mainCatInput.value.trim();
        const nextSubCat = subCatInput.value.trim();
        const nextLabel = nameInput.value.trim();
        const nextUnit = unitInput.value.trim();
        const nextTarget = Math.max(1, Number(targetInput.value || 1));
        const nextDetail = detailInput.value.trim();
        if (!nextLabel || !nextUnit) return;

        menus[idx] = {
          id: item.id,
          mainCategory: nextMainCat,
          subCategory: nextSubCat,
          label: nextLabel,
          unit: nextUnit,
          targetQty: nextTarget,
          important: draftImportant,
          detail: nextDetail, updatedDate: getTodayDateStr()
        };
        persistMenus(menus, setSyncStatus);
        render();
      };

      [nameInput, targetInput, unitInput].forEach((inp) => {
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") commitEdit();
        });
      });

      const catRow = document.createElement("div");
      catRow.className = "edit-sub-row";
      catRow.appendChild(makeField("メインカテゴリ", mainCatInput));
      catRow.appendChild(makeField("サブカテゴリ", subCatInput));

      const subRow = document.createElement("div");
      subRow.className = "edit-sub-row";
      subRow.appendChild(makeField("達成基準", targetInput));
      subRow.appendChild(makeField("単位", unitInput));
      subRow.appendChild(makeField("", editImpBtn));

      editWrap.appendChild(catRow);
      editWrap.appendChild(makeField("メニュー名", nameInput));
      editWrap.appendChild(subRow);
      editWrap.appendChild(makeField("詳細（任意）", detailInput));
      info.appendChild(editWrap);

      const saveEditBtn = document.createElement("button");
      saveEditBtn.type = "button";
      saveEditBtn.className = "btn-primary";
      saveEditBtn.textContent = "変更する";
      saveEditBtn.addEventListener("click", commitEdit);

      const cancelEditBtn = document.createElement("button");
      cancelEditBtn.type = "button";
      cancelEditBtn.className = "btn-cancel";
      cancelEditBtn.textContent = "やめる";
      cancelEditBtn.addEventListener("click", () => {
        delete menus[idx].editing;
        render();
      });

      actions.appendChild(saveEditBtn);
      actions.appendChild(cancelEditBtn);
    } else {
      const catText = [item.mainCategory, item.subCategory].filter(Boolean).join(" / ");
      if (catText) {
        const catEl = document.createElement("div");
        catEl.className = "menu-category";
        catEl.textContent = catText;
        info.appendChild(catEl);
      }

      const title = document.createElement("div");
      title.className = "menu-title";
      title.textContent = item.label;

      const sub = document.createElement("div");
      sub.className = "menu-sub";

      const pill = document.createElement("span");
      pill.className = "target-pill";
      pill.textContent = `達成基準：${item.targetQty}${item.unit}`;

      sub.appendChild(pill);
      info.appendChild(title);
      info.appendChild(sub);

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

        info.appendChild(toggleBtn);
        info.appendChild(detailBox);
      }
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn-edit";
      editBtn.textContent = "編集";
      editBtn.addEventListener("click", () => {
        menus[idx].editing = true;
        render();
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
    }

    const leftGroup = document.createElement("div");
    leftGroup.className = "menu-left-group";
    leftGroup.appendChild(indicator);
    leftGroup.appendChild(info);

    row.appendChild(leftGroup);
    row.appendChild(actions);
    attachSmoothLongPress(row, idx);
    listEl.appendChild(row);
  });
}

addBtn.addEventListener("click", () => {
  const mainCategory = mainCatEl ? mainCatEl.value.trim() : "";
  const subCategory = subCatEl ? subCatEl.value.trim() : "";
  const label = nameEl.value.trim();
  const unit = unitEl.value.trim();
  const targetQty = Math.max(1, Number(targetEl.value || 1));
  const detail = detailEl ? detailEl.value.trim() : "";
  if (!label || !unit) return;

  menus.push({
    id: "menu_" + Date.now(),
    mainCategory: mainCategory,
    subCategory: subCategory,
    label: label,
    unit: unit,
    targetQty: targetQty,
    important: formImportant,
    detail: detail, updatedDate: getTodayDateStr()
  });

  persistMenus(menus, setSyncStatus);
  if (mainCatEl) mainCatEl.value = "";
  if (subCatEl) subCatEl.value = "";
  nameEl.value = "";
  targetEl.value = "1";
  unitEl.value = "";
  if (detailEl) detailEl.value = "";
  formImportant = false;
  updateFormImpButton();
  render();
});

async function initMenus() {
  updateFormImpButton();
  refreshCategorySelects();
  render();

  const sheetMenus = await fetchMenusFromSheet();
  if (sheetMenus && sheetMenus.length > 0) {
    menus = sheetMenus;
    try {
      localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(menus));
    } catch (e) { }
    refreshCategorySelects();
    render();
  }
}

initMenus();