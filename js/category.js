const CATEGORY_DATA_KEY = typeof STORAGE_CATEGORY_DATA_KEY !== "undefined"
    ? STORAGE_CATEGORY_DATA_KEY
    : "study_log_category_data_v1";
const MENUS_KEY_FALLBACK = typeof STORAGE_MENUS_KEY !== "undefined"
    ? STORAGE_MENUS_KEY
    : "study_log_menus_v2";

const newMainCatInput = document.getElementById("new-main-cat-input");
const addMainCatBtn = document.getElementById("add-main-cat-btn");
const categoryListEl = document.getElementById("category-list");
let hasCategoryMutated = false;

function generateCatId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadMenusForCategories() {
    try {
        const raw = localStorage.getItem(MENUS_KEY_FALLBACK);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function normalizeCategoryData(raw) {
    if (typeof sanitizeCategoryData === "function") {
        return sanitizeCategoryData(raw);
    }
    const mains = Array.isArray(raw && raw.mains) ? raw.mains : [];
    const subs = Array.isArray(raw && raw.subs) ? raw.subs : [];
    return { mains, subs };
}

function loadCategoryData() {
    const data = normalizeCategoryData(
        typeof loadLocalCategoryData === "function" ? loadLocalCategoryData() : null
    );

    // 既存メニューに名前だけ入っている場合の補完
    const menus = loadMenusForCategories();
    menus.forEach((m) => {
        const mainName = String(m.mainCategory || "").trim();
        const subName = String(m.subCategory || "").trim();
        if (!mainName) return;

        let mainObj = data.mains.find((item) => item.name === mainName);
        if (!mainObj) {
            mainObj = {
                id: String(m.mainCategoryId || "").trim() || generateCatId("m"),
                name: mainName
            };
            data.mains.push(mainObj);
        }

        if (subName) {
            const existsSub = data.subs.some(
                (s) => s.mainId === mainObj.id && s.name === subName
            );
            if (!existsSub) {
                data.subs.push({
                    id: String(m.subCategoryId || "").trim() || generateCatId("s"),
                    mainId: mainObj.id,
                    name: subName
                });
            }
        }
    });

    return data;
}

function saveCategoryData(data) {
    const cleanData = normalizeCategoryData(data);
    try {
        localStorage.setItem(CATEGORY_DATA_KEY, JSON.stringify(cleanData));
    } catch (e) { }

    if (typeof persistCategoryData === "function") {
        persistCategoryData(cleanData);
    }
}

function addMainCategory(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return;
    hasCategoryMutated = true;
    const data = loadCategoryData();
    const duplicate = data.mains.some((m) => m.name === trimmed);
    if (!duplicate) {
        data.mains.push({
            id: generateCatId("m"),
            name: trimmed
        });
    }
    saveCategoryData(data);
    renderCategories();
}

function deleteMainCategory(mainId) {
    const data = loadCategoryData();
    const exists = data.mains.some((m) => m.id === mainId);
    if (!exists) return;
    hasCategoryMutated = true;
    data.mains = data.mains.filter((m) => m.id !== mainId);
    data.subs = data.subs.filter((s) => s.mainId !== mainId);
    saveCategoryData(data);
    renderCategories();
}

function addSubCategory(mainId, subName) {
    const trimmedSub = String(subName || "").trim();
    if (!mainId || !trimmedSub) return;
    hasCategoryMutated = true;
    const data = loadCategoryData();
    const parentMain = data.mains.find((m) => m.id === mainId);
    if (!parentMain) return;

    const duplicate = data.subs.some(
        (s) => s.mainId === mainId && s.name === trimmedSub
    );
    if (!duplicate) {
        data.subs.push({
            id: generateCatId("s"),
            mainId: mainId,
            name: trimmedSub
        });
    }
    saveCategoryData(data);
    renderCategories();
}

function deleteSubCategory(subId) {
    hasCategoryMutated = true;
    const data = loadCategoryData();
    data.subs = data.subs.filter((s) => s.id !== subId);
    saveCategoryData(data);
    renderCategories();
}

function renameMainCategory(mainId, nextName) {
    const trimmed = String(nextName || "").trim();
    if (!mainId || !trimmed) return;
    hasCategoryMutated = true;
    const data = loadCategoryData();
    const target = data.mains.find((m) => m.id === mainId);
    if (!target) return;
    target.name = trimmed;
    saveCategoryData(data);
    renderCategories();
}

function renameSubCategory(subId, nextName) {
    const trimmed = String(nextName || "").trim();
    if (!subId || !trimmed) return;
    hasCategoryMutated = true;
    const data = loadCategoryData();
    const target = data.subs.find((s) => s.id === subId);
    if (!target) return;
    target.name = trimmed;
    saveCategoryData(data);
    renderCategories();
}

function renderCategories() {
    if (!categoryListEl) return;
    categoryListEl.innerHTML = "";

    const data = loadCategoryData();

    if (data.mains.length === 0) {
        const empty = document.createElement("p");
        empty.className = "sub-caption";
        empty.textContent = "まだメインカテゴリが登録されていません。上のフォームから追加してください。";
        categoryListEl.appendChild(empty);
        return;
    }

    data.mains.forEach((mainObj) => {
        const subs = data.subs.filter((s) => s.mainId === mainObj.id);

        const groupCard = document.createElement("div");
        groupCard.className = "cat-group-card";

        const header = document.createElement("div");
        header.className = "cat-group-header";

        const title = document.createElement("div");
        title.className = "cat-group-title";
        title.textContent = mainObj.name;

        const editMainBtn = document.createElement("button");
        editMainBtn.type = "button";
        editMainBtn.className = "btn-edit";
        editMainBtn.textContent = "名称変更";
        editMainBtn.addEventListener("click", () => {
            startInlineRename(title, mainObj.name, (nextName) => {
                renameMainCategory(mainObj.id, nextName);
            });
        });

        const delMainBtn = document.createElement("button");
        delMainBtn.type = "button";
        delMainBtn.className = "btn-del";
        delMainBtn.textContent = "削除";
        delMainBtn.addEventListener("click", () => {
            deleteMainCategory(mainObj.id);
        });

        const mainActions = document.createElement("div");
        mainActions.className = "cat-group-actions";
        mainActions.appendChild(editMainBtn);
        mainActions.appendChild(delMainBtn);

        header.appendChild(title);
        header.appendChild(mainActions);

        const subAddRow = document.createElement("div");
        subAddRow.className = "subcat-add-row";

        const subInput = document.createElement("input");
        subInput.type = "text";

        const addSubBtn = document.createElement("button");
        addSubBtn.type = "button";
        addSubBtn.className = "btn-subcat-add";
        addSubBtn.textContent = "サブ追加";

        const commitSubAdd = () => {
            const val = subInput.value.trim();
            if (!val) return;
            addSubCategory(mainObj.id, val);
            subInput.value = "";
        };

        addSubBtn.addEventListener("click", commitSubAdd);
        subInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") commitSubAdd();
        });

        subAddRow.appendChild(subInput);
        subAddRow.appendChild(addSubBtn);

        const chipList = document.createElement("div");
        chipList.className = "subcat-chip-list";

        if (subs.length === 0) {
            const noSub = document.createElement("span");
            noSub.className = "cat-empty-sub";
            noSub.textContent = "サブカテゴリ未登録";
            chipList.appendChild(noSub);
        } else {
            subs.forEach((subObj) => {
                const chip = document.createElement("span");
                chip.className = "subcat-chip";

                const labelSpan = document.createElement("span");
                labelSpan.textContent = subObj.name;

                const editSubBtn = document.createElement("button");
        editSubBtn.type = "button";
        editSubBtn.className = "subcat-edit-btn";
        editSubBtn.setAttribute("aria-label", `${subObj.name} を名称変更`);
        editSubBtn.title = "名称変更";
        editSubBtn.innerHTML = '<i class="fa-solid fa-pencil" aria-hidden="true"></i>';
                editSubBtn.addEventListener("click", () => {
                    startInlineRename(labelSpan, subObj.name, (nextName) => {
                        renameSubCategory(subObj.id, nextName);
                    });
                });

                const removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "subcat-remove-btn";
                removeBtn.setAttribute("aria-label", `${subObj.name} を削除`);
                removeBtn.textContent = "×";
                removeBtn.addEventListener("click", () => {
                    deleteSubCategory(subObj.id);
                });

                chip.appendChild(labelSpan);
                chip.appendChild(editSubBtn);
                chip.appendChild(removeBtn);
                chipList.appendChild(chip);
            });
        }

        groupCard.appendChild(header);
        groupCard.appendChild(subAddRow);
        groupCard.appendChild(chipList);
        categoryListEl.appendChild(groupCard);
    });
}

if (addMainCatBtn && newMainCatInput) {
    const commitMainAdd = () => {
        const val = newMainCatInput.value.trim();
        if (!val) return;
        addMainCategory(val);
        newMainCatInput.value = "";
    };

    addMainCatBtn.addEventListener("click", commitMainAdd);
    newMainCatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") commitMainAdd();
    });
}

function startInlineRename(targetEl, currentName, onCommit) {
    if (!targetEl || targetEl.dataset.editing === "true") return;
    targetEl.dataset.editing = "true";

    const originalText = targetEl.textContent;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "inline-rename-input";
    input.value = currentName;

    targetEl.textContent = "";
    targetEl.appendChild(input);
    input.focus();
    input.select();

    let finished = false;
    const finish = (shouldSave) => {
        if (finished) return;
        finished = true;
        delete targetEl.dataset.editing;

        const nextVal = input.value.trim();
        if (shouldSave && nextVal && nextVal !== currentName) {
            onCommit(nextVal);
        } else {
            targetEl.textContent = originalText;
        }
    };

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            finish(true);
        } else if (e.key === "Escape") {
            e.preventDefault();
            finish(false);
        }
    });

    input.addEventListener("blur", () => {
        finish(true);
    });
}

async function initCategories() {
    renderCategories();

    if (typeof fetchCategoryDataFromSheet === "function") {
        const sheetData = await fetchCategoryDataFromSheet();
        if (!hasCategoryMutated && sheetData && (sheetData.mains.length > 0 || sheetData.subs.length > 0)) {
            const localData = loadCategoryData();
            const merged = normalizeCategoryData(sheetData);

            localData.mains.forEach((m) => {
                if (!merged.mains.some((item) => item.id === m.id || item.name === m.name)) {
                    merged.mains.push(m);
                }
            });

            localData.subs.forEach((s) => {
                const parent = merged.mains.find((m) => m.id === s.mainId || m.name === s.mainName);
                const resolvedMainId = parent ? parent.id : s.mainId;
                if (
                    resolvedMainId &&
                    !merged.subs.some(
                        (item) => item.id === s.id || (item.mainId === resolvedMainId && item.name === s.name)
                    )
                ) {
                    merged.subs.push({
                        id: s.id,
                        mainId: resolvedMainId,
                        name: s.name
                    });
                }
            });

            try {
                localStorage.setItem(CATEGORY_DATA_KEY, JSON.stringify(merged));
            } catch (e) { }
            if (!hasCategoryMutated) {
                renderCategories();
            }
        }
    }
}

initCategories();