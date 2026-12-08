let menus = loadLocalMenus();
let formImportant = false;

const nameEl = document.getElementById("menu-name");
const targetEl = document.getElementById("menu-target");
const unitEl = document.getElementById("menu-unit");
const formImpBtn = document.getElementById("form-imp-btn");
const addBtn = document.getElementById("add-btn");
const listEl = document.getElementById("menu-list");
const syncStatusEl = document.getElementById("sync-status");

function setSyncStatus(msg) {
  syncStatusEl.textContent = msg;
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
    row.className = "menu-row" + (item.important ? " is-important" : "");

    const indicator = createLeftIndicator(idx, Boolean(item.important));
    const info = document.createElement("div");
    const actions = document.createElement("div");
    actions.className = "menu-actions";

    const impBtn = document.createElement("button");
    impBtn.type = "button";
    impBtn.className = "btn-imp" + (item.important ? " is-active" : "");
    impBtn.textContent = "重要";
    impBtn.addEventListener("click", () => {
      menus[idx].important = !menus[idx].important;
      persistMenus(menus, setSyncStatus);
      render();
    });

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
      const editWrap = document.createElement("div");
      editWrap.className = "edit-inline-grid";

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.className = "edit-name-input";
      nameInput.value = item.label;
      nameInput.setAttribute("aria-label", "メニュー名");

      const targetInput = document.createElement("input");
      targetInput.type = "number";
      targetInput.min = "1";
      targetInput.className = "edit-target-input";
      targetInput.value = String(item.targetQty);
      targetInput.setAttribute("aria-label", "達成基準");

      const unitInput = document.createElement("input");
      unitInput.type = "text";
      unitInput.className = "edit-unit-input";
      unitInput.value = item.unit;
      unitInput.setAttribute("aria-label", "単位");

      const commitEdit = () => {
        const nextLabel = nameInput.value.trim();
        const nextUnit = unitInput.value.trim();
        const nextTarget = Math.max(1, Number(targetInput.value || 1));
        if (!nextLabel || !nextUnit) return;

        menus[idx] = {
          id: item.id,
          label: nextLabel,
          unit: nextUnit,
          targetQty: nextTarget,
          important: Boolean(item.important)
        };
        persistMenus(menus, setSyncStatus);
        render();
      };

      [nameInput, targetInput, unitInput].forEach((inp) => {
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") commitEdit();
        });
      });

      editWrap.appendChild(nameInput);
      editWrap.appendChild(targetInput);
      editWrap.appendChild(unitInput);
      info.appendChild(editWrap);

      const saveEditBtn = document.createElement("button");
      saveEditBtn.type = "button";
      saveEditBtn.className = "btn-edit";
      saveEditBtn.textContent = "完了";
      saveEditBtn.addEventListener("click", commitEdit);

      actions.appendChild(saveEditBtn);
      actions.appendChild(impBtn);
      actions.appendChild(delBtn);
    } else {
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

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn-edit";
      editBtn.textContent = "編集";
      editBtn.addEventListener("click", () => {
        menus[idx].editing = true;
        render();
      });

      actions.appendChild(editBtn);
      actions.appendChild(impBtn);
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
  const label = nameEl.value.trim();
  const unit = unitEl.value.trim();
  const targetQty = Math.max(1, Number(targetEl.value || 1));
  if (!label || !unit) return;

  menus.push({
    id: "menu_" + Date.now(),
    label: label,
    unit: unit,
    targetQty: targetQty,
    important: formImportant
  });

  persistMenus(menus, setSyncStatus);
  nameEl.value = "";
  targetEl.value = "1";
  unitEl.value = "";
  formImportant = false;
  updateFormImpButton();
  render();
});

async function initMenus() {
  updateFormImpButton();
  render();

  const sheetMenus = await fetchMenusFromSheet();
  if (sheetMenus && sheetMenus.length > 0) {
    menus = sheetMenus;
    try {
      localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(menus));
    } catch (e) {}
    render();
  }
}

initMenus();