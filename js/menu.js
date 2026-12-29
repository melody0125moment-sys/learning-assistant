let menus = loadLocalMenus();
let formImportant = false;
let hasUserMutated = false;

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

const CATEGORY_DATA_STORAGE_KEY =
  typeof STORAGE_CATEGORY_DATA_KEY !== "undefined"
    ? STORAGE_CATEGORY_DATA_KEY
    : "study_log_category_data_v1";
const CATEGORY_MAP_STORAGE_KEY =
  typeof STORAGE_CATEGORY_MAP_KEY !== "undefined"
    ? STORAGE_CATEGORY_MAP_KEY
    : "study_log_category_map_v1";

function normalizeMenuCategoryData(raw) {
  if (typeof sanitizeCategoryData === "function") {
    return sanitizeCategoryData(raw);
  }

  const mains = [];
  const subs = [];
  const mainIdSet = new Set();

  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    if (Array.isArray(raw.mains) || Array.isArray(raw.subs)) {
      (Array.isArray(raw.mains) ? raw.mains : []).forEach((m, idx) => {
        if (!m || typeof m !== "object") return;
        const name = String(m.name || "").trim();
        if (!name) return;
        const id = String(m.id || "").trim() || `m_${idx + 1}`;
        if (mainIdSet.has(id)) return;
        mainIdSet.add(id);
        mains.push({ id, name });
      });

      const subIdSet = new Set();
      (Array.isArray(raw.subs) ? raw.subs : []).forEach((s, idx) => {
        if (!s || typeof s !== "object") return;
        const name = String(s.name || "").trim();
        const mainId = String(s.mainId || "").trim();
        if (!name || !mainId || !mainIdSet.has(mainId)) return;
        const id = String(s.id || "").trim() || `s_${idx + 1}`;
        if (subIdSet.has(id)) return;
        subIdSet.add(id);
        subs.push({ id, mainId, name });
      });

      return { mains, subs };
    }

    Object.entries(raw).forEach(([mainName, subList], mIdx) => {
      const mName = String(mainName || "").trim();
      if (!mName) return;
      const mId = `m_legacy_${mIdx + 1}`;
      mainIdSet.add(mId);
      mains.push({ id: mId, name: mName });

      if (Array.isArray(subList)) {
        subList.forEach((subName, sIdx) => {
          const sName = String(subName || "").trim();
          if (!sName) return;
          subs.push({
            id: `s_legacy_${mIdx + 1}_${sIdx + 1}`,
            mainId: mId,
            name: sName
          });
        });
      }
    });
  }

  return { mains, subs };
}

function loadCategoryMap() {
  let categoryData = { mains: [], subs: [] };

  try {
    const rawData = localStorage.getItem(CATEGORY_DATA_STORAGE_KEY);
    if (rawData) {
      categoryData = normalizeMenuCategoryData(JSON.parse(rawData));
    } else {
      const oldRaw = localStorage.getItem(CATEGORY_MAP_STORAGE_KEY);
      if (oldRaw) {
        categoryData = normalizeMenuCategoryData(JSON.parse(oldRaw));
      }
    }
  } catch (e) {}

  menus.forEach((m) => {
    const mainName = String(m.mainCategory || "").trim();
    const subName = String(m.subCategory || "").trim();
    if (!mainName) return;

    let mainObj = categoryData.mains.find((item) => item.name === mainName);
    if (!mainObj) {
      mainObj = {
        id: String(m.mainCategoryId || "").trim() || `m_menu_${categoryData.mains.length + 1}`,
        name: mainName
      };
      categoryData.mains.push(mainObj);
    }

    if (subName) {
      const existsSub = categoryData.subs.some(
        (s) => s.mainId === mainObj.id && s.name === subName
      );
      if (!existsSub) {
        categoryData.subs.push({
          id: String(m.subCategoryId || "").trim() || `s_menu_${categoryData.subs.length + 1}`,
          mainId: mainObj.id,
          name: subName
        });
      }
    }
  });

  return categoryData;
}

function getSubOptionsForMain(categoryData, mainName) {
  const data = normalizeMenuCategoryData(categoryData);
  const key = String(mainName || "").trim();
  if (!key) {
    return [];
  }

  const matchedMains = data.mains.filter((m) => m.name === key);
  if (matchedMains.length === 0) return [];

  const mainIds = new Set(matchedMains.map((m) => m.id));
  const result = [];
  data.subs.forEach((s) => {
    if (mainIds.has(s.mainId)) {
      const subName = String(s.name || "").trim();
      if (subName && !result.includes(subName)) {
        result.push(subName);
      }
    }
  });
  return result;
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
  const categoryData = loadCategoryMap();
  const mainOptions = categoryData.mains
    .map((m) => String(m.name || "").trim())
    .filter((name, idx, arr) => name && arr.indexOf(name) === idx);
  fillCategorySelect(mainCatEl, mainOptions, selectedMain);

  const activeMain = mainCatEl ? mainCatEl.value : selectedMain;
  const subOptions = getSubOptionsForMain(categoryData, activeMain);
  fillCategorySelect(subCatEl, subOptions, selectedSub);
}

if (mainCatEl) {
  mainCatEl.addEventListener("change", () => {
    const categoryData = loadCategoryMap();
    const subOptions = getSubOptionsForMain(categoryData, mainCatEl.value);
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
  let startScrollY = 0;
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

  const updateDragPosition = () => {
    if (!dragging || pendingY === null) return;

    // 指の移動分に、ドラッグ開始後にページがスクロールした分を足す。
    // これがないと、画面端で自動スクロールしても移動先が画面内までに
    // 限られてしまう。
    const nextOffsetY = pendingY - startY + (window.scrollY - startScrollY);
    const shiftedSteps = Math.round(nextOffsetY / stepHeight);
    const nextTargetIndex = Math.max(
      0,
      Math.min(menus.length - 1, fromIndex + shiftedSteps)
    );

    if (nextOffsetY === currentOffsetY && nextTargetIndex === targetIndex) return;
    currentOffsetY = nextOffsetY;
    targetIndex = nextTargetIndex;
    applyVisualPositions();
  };

  // ドラッグ中は毎フレーム回し、指が画面の上端・下端に近い間は
  // ページを自動でスクロールさせる。指を止めたままでも、スクロール分が
  // updateDragPosition に反映されて移動先が進んでいく。
  const dragFrame = () => {
    rafId = null;
    if (!dragging || pendingY === null) return;

    const edgeSize = 80;
    const maxScrollSpeed = 14;
    let scrollDelta = 0;

    if (pendingY < edgeSize) {
      scrollDelta = -Math.ceil(((edgeSize - pendingY) / edgeSize) * maxScrollSpeed);
    } else if (pendingY > window.innerHeight - edgeSize) {
      scrollDelta = Math.ceil(
        ((pendingY - (window.innerHeight - edgeSize)) / edgeSize) * maxScrollSpeed
      );
    }

    if (scrollDelta !== 0) {
      window.scrollBy(0, scrollDelta);
    }

    updateDragPosition();
    rafId = requestAnimationFrame(dragFrame);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    pendingY = getClientY(e);
  };

  const cleanupListeners = () => {
    window.removeEventListener("mousemove", onPointerMove);
    window.removeEventListener("touchmove", onPointerMove);
    window.removeEventListener("mouseup", onPointerUp);
    window.removeEventListener("touchend", onPointerUp);
    window.removeEventListener("touchcancel", onPointerUp);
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
    // 指を離す直前の移動がまだフレームに反映されていない場合に備える
    updateDragPosition();
    dragging = false;

    const rows = Array.from(listEl.querySelectorAll(".menu-row"));
    rows.forEach((r) => {
      r.classList.remove("is-dragging", "is-shifting");
      r.style.transform = "";
    });

    if (targetIndex !== fromIndex) {
      hasUserMutated = true;
      const moved = menus.splice(fromIndex, 1)[0];
      menus.splice(targetIndex, 0, moved);
      persistMenus(menus, setSyncStatus);
      render();
    }
  };

  const onPointerDown = (e) => {
    if (e.target.closest("button, input, textarea, select, a, label")) return;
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
      startScrollY = window.scrollY;
      currentOffsetY = 0;
      pendingY = y;
      dragging = true;

      row.classList.add("is-dragging");
      window.addEventListener("mousemove", onPointerMove, { passive: false });
      window.addEventListener("touchmove", onPointerMove, { passive: false });
      window.addEventListener("mouseup", onPointerUp);
      window.addEventListener("touchend", onPointerUp);
      window.addEventListener("touchcancel", onPointerUp);
      if (!rafId) {
        rafId = requestAnimationFrame(dragFrame);
      }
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
      hasUserMutated = true;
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

      const categoryData = loadCategoryMap();
      const mainOptions = categoryData.mains
        .map((m) => String(m.name || "").trim())
        .filter((name, i, arr) => name && arr.indexOf(name) === i);

      const mainCatInput = document.createElement("select");
      mainCatInput.id = `edit-main-cat-${idx}`;
      fillCategorySelect(mainCatInput, mainOptions, item.mainCategory || "");

      const subCatInput = document.createElement("select");
      subCatInput.id = `edit-sub-cat-${idx}`;
      fillCategorySelect(
        subCatInput,
        getSubOptionsForMain(categoryData, mainCatInput.value || item.mainCategory || ""),
        item.subCategory || ""
      );

      mainCatInput.addEventListener("change", () => {
        fillCategorySelect(subCatInput, getSubOptionsForMain(categoryData, mainCatInput.value), "");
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

        hasUserMutated = true;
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
        const isInitiallyOpen = Boolean(item.detailOpen);

        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "menu-detail-toggle";
        toggleBtn.textContent = isInitiallyOpen ? "詳細を閉じる" : "詳細を見る";

        const detailBox = document.createElement("div");
        detailBox.className = "menu-detail-box" + (isInitiallyOpen ? " is-open" : "");
        detailBox.textContent = item.detail;

        toggleBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const nextOpen = !detailBox.classList.contains("is-open");
          item.detailOpen = nextOpen;
          detailBox.classList.toggle("is-open", nextOpen);
          toggleBtn.textContent = nextOpen ? "詳細を閉じる" : "詳細を見る";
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

  hasUserMutated = true;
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

  const [sheetMenus, sheetCategoryData] = await Promise.all([
    typeof fetchMenusFromSheet === "function" ? fetchMenusFromSheet() : Promise.resolve(null),
    typeof fetchCategoryDataFromSheet === "function" ? fetchCategoryDataFromSheet() : Promise.resolve(null)
  ]);

  if (!hasUserMutated && sheetCategoryData) {
    const cleanData =
      typeof sanitizeCategoryData === "function"
        ? sanitizeCategoryData(sheetCategoryData)
        : normalizeMenuCategoryData(sheetCategoryData);
    try {
      localStorage.setItem(CATEGORY_DATA_STORAGE_KEY, JSON.stringify(cleanData));
    } catch (e) {}
  }

  if (!hasUserMutated && Array.isArray(sheetMenus)) {
    const prevById = new Map(
      menus.filter((m) => m && m.id).map((m) => [String(m.id), m])
    );
    menus = sheetMenus.map((m) => {
      if (!m || typeof m !== "object") return m;
      const prev = m.id ? prevById.get(String(m.id)) : null;
      return {
        ...m,
        detailOpen: prev ? Boolean(prev.detailOpen) : Boolean(m.detailOpen),
        editing: prev ? Boolean(prev.editing) : Boolean(m.editing)
      };
    });
    try {
      localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(menus));
    } catch (e) {}
  }

  refreshCategorySelects();
  render();
}

initMenus();