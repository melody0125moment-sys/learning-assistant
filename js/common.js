const GAS_URL = "https://script.google.com/macros/s/AKfycbx6yllqb1mYnu-gXhfe0Cf6TSuYF-H4Doy2KTj3rDHDSWhMeqd34jHlRwXcW5bn3oZw/exec";
const STORAGE_MENUS_KEY = "study_log_menus_v2";
const STORAGE_CATEGORY_DATA_KEY = "study_log_category_data_v1";
const STORAGE_CATEGORY_MAP_KEY = "study_log_category_map_v1";

// ★スロット＋丸数字バッジのDOMを生成する
function createLeftIndicator(index, important) {
  const wrap = document.createElement("div");
  wrap.className = "menu-left";

  const starSlot = document.createElement("span");
  starSlot.className = "star-slot";
  starSlot.textContent = important ? "★" : "";

  const circle = document.createElement("span");
  circle.className = "rank-badge";
  circle.textContent = String(index + 1);

  wrap.appendChild(starSlot);
  wrap.appendChild(circle);
  return wrap;
}

function clampPositiveInt(value, fallback = 1) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.floor(num);
}

function sanitizeMenusForSave(list) {
  return (Array.isArray(list) ? list : []).map((m) => ({
    id: String(m.id || ""),
    label: String(m.label || ""),
    unit: String(m.unit || ""),
    targetQty: clampPositiveInt(m.targetQty, 1),
    important: Boolean(m.important),
    detail: String(m.detail || ""),
    updatedDate: String(m.updatedDate || ""),
    mainCategoryId: String(m.mainCategoryId || ""),
    subCategoryId: String(m.subCategoryId || ""),
    mainCategory: String(m.mainCategory || ""),
    subCategory: String(m.subCategory || "")
  }));
}

function loadLocalMenus() {
  try {
    const raw = localStorage.getItem(STORAGE_MENUS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return sanitizeMenusForSave(parsed);
    }
  } catch (e) {}
  return [];
}

let menuSaveQueue = Promise.resolve();

function persistMenus(list, onStatus) {
  const cleanList = sanitizeMenusForSave(list);
  try {
    localStorage.setItem(STORAGE_MENUS_KEY, JSON.stringify(cleanList));
  } catch (e) {}

  if (!GAS_URL || GAS_URL.includes("ここにGAS")) {
    return Promise.resolve();
  }

  menuSaveQueue = menuSaveQueue
    .catch(() => {})
    .then(async () => {
      if (typeof onStatus === "function") {
        onStatus("スプレッドシートへ同期しています...");
      }
      try {
        await fetch(GAS_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "saveMenus", menus: cleanList })
        });
        if (typeof onStatus === "function") {
          onStatus("メニューシートと同期しました。");
        }
      } catch (err) {
        if (typeof onStatus === "function") {
          onStatus("シート同期中にエラーが発生しました。");
        }
      }
    });

  return menuSaveQueue;
}

async function fetchMenusFromSheet() {
  if (!GAS_URL || GAS_URL.includes("ここにGAS")) return null;
  try {
    const res = await fetch(`${GAS_URL}?type=menus`);
    const json = await res.json();
    if (json.ok && Array.isArray(json.menus)) {
      return sanitizeMenusForSave(json.menus);
    }
  } catch (e) {}
  return null;
}

function sanitizeCategoryData(rawData) {
  const mains = [];
  const subs = [];
  const mainIdSet = new Set();

  if (rawData && typeof rawData === "object" && !Array.isArray(rawData)) {
    if (Array.isArray(rawData.mains) || Array.isArray(rawData.subs)) {
      (Array.isArray(rawData.mains) ? rawData.mains : []).forEach((m, idx) => {
        if (!m || typeof m !== "object") return;
        const name = String(m.name || "").trim();
        if (!name) return;
        const id = String(m.id || "").trim() || `m_${Date.now()}_${idx + 1}`;
        if (mainIdSet.has(id)) return;
        mainIdSet.add(id);
        mains.push({ id, name });
      });

      const subIdSet = new Set();
      (Array.isArray(rawData.subs) ? rawData.subs : []).forEach((s, idx) => {
        if (!s || typeof s !== "object") return;
        const name = String(s.name || "").trim();
        const mainId = String(s.mainId || "").trim();
        if (!name || !mainId || !mainIdSet.has(mainId)) return;
        const id = String(s.id || "").trim() || `s_${Date.now()}_${idx + 1}`;
        if (subIdSet.has(id)) return;
        subIdSet.add(id);
        subs.push({ id, mainId, name });
      });

      return { mains, subs };
    }

    // 旧マップ形式 { "メイン名": ["サブ名"] } の互換変換
    Object.entries(rawData).forEach(([mainName, subList], mIdx) => {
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

function loadLocalCategoryData() {
  try {
    const raw = localStorage.getItem(STORAGE_CATEGORY_DATA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return sanitizeCategoryData(parsed);
    }
  } catch (e) {}

  try {
    const oldRaw = localStorage.getItem(STORAGE_CATEGORY_MAP_KEY);
    if (oldRaw) {
      return sanitizeCategoryData(JSON.parse(oldRaw));
    }
  } catch (e) {}

  return { mains: [], subs: [] };
}

async function persistCategoryData(dataObj) {
  const cleanData = sanitizeCategoryData(dataObj);
  try {
    localStorage.setItem(STORAGE_CATEGORY_DATA_KEY, JSON.stringify(cleanData));
  } catch (e) {}

  if (!GAS_URL || GAS_URL.includes("ここにGAS")) return;
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "saveCategories", categoryData: cleanData })
    });
  } catch (err) {}
}

async function fetchCategoryDataFromSheet() {
  if (!GAS_URL || GAS_URL.includes("ここにGAS")) return null;
  try {
    const res = await fetch(`${GAS_URL}?type=categories`);
    const json = await res.json();
    if (json.ok) {
      if (json.categoryData) {
        return sanitizeCategoryData(json.categoryData);
      }
      if (json.categoryMap) {
        return sanitizeCategoryData(json.categoryMap);
      }
    }
  } catch (e) {}
  return null;
}

// 共通パーツを読み込む関数
function loadComponent(id, file) {
  const placeholder = document.getElementById(id);
  if (!placeholder) return Promise.resolve();
  if (id === "header-placeholder" && document.querySelector(".site-header")) {
    return Promise.resolve();
  }

  return fetch(file)
    .then((response) => {
      if (!response.ok) throw new Error(`${file} の読み込みに失敗しました`);
      return response.text();
    })
    .then((data) => {
      placeholder.innerHTML = data;
    })
    .catch((error) => console.error(error));
}

function initHeaderMenu() {
  const hamburgerBtn =
    document.getElementById("menuToggle") ||
    document.getElementById("hamburgerBtn") ||
    document.querySelector(".menu-toggle");
  const globalMenu = document.getElementById("globalMenu");
  const menuOverlay = document.getElementById("menuOverlay");
  const menuIcon = document.getElementById("menuIcon");

  if (!hamburgerBtn || !globalMenu) return;

  const currentPath = window.location.pathname.split("/").pop() || "index.html";
  globalMenu.querySelectorAll("a").forEach((link) => {
    const hrefFile = (link.getAttribute("href") || "").split("#")[0];
    if (hrefFile && hrefFile === currentPath) {
      link.classList.add("is-current");
    }
  });

  const syncIcon = (isOpen) => {
    if (menuIcon) {
      menuIcon.className = isOpen ? "fa-solid fa-xmark" : "fa-solid fa-bars";
    }
  };

  const setMenuOpen = (open) => {
    hamburgerBtn.classList.toggle("active", open);
    globalMenu.classList.toggle("active", open);
    if (menuOverlay) menuOverlay.classList.toggle("active", open);
    hamburgerBtn.setAttribute("aria-expanded", String(open));
    hamburgerBtn.setAttribute("aria-label", open ? "メニューを閉じる" : "メニューを開く");
    document.body.style.overflow = open ? "hidden" : "";
    syncIcon(open);
  };

  const toggleMenu = () => {
    setMenuOpen(!globalMenu.classList.contains("active"));
  };

  hamburgerBtn.addEventListener("click", toggleMenu);

  if (menuOverlay) {
    menuOverlay.addEventListener("click", () => setMenuOpen(false));
  }

  globalMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMenuOpen(false);
  });
}

function initScrollTopButton() {
  let topBtn = document.querySelector(".page-top-btn") || document.getElementById("scroll-top-btn");
  if (!topBtn) {
    topBtn = document.createElement("button");
    topBtn.id = "scroll-top-btn";
    topBtn.type = "button";
    topBtn.className = "scroll-top-btn";
    topBtn.setAttribute("aria-label", "ページ上部へ戻る");
    topBtn.textContent = "↑";
    document.body.appendChild(topBtn);
  }

  topBtn.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  if (topBtn.classList.contains("scroll-top-btn")) {
    const toggleVisibility = () => {
      topBtn.classList.toggle("is-visible", window.scrollY > 240);
    };
    window.addEventListener("scroll", toggleVisibility, { passive: true });
    toggleVisibility();
  }
}

if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}

window.addEventListener("load", () => {
  window.scrollTo(0, 0);
});

document.addEventListener("DOMContentLoaded", async () => {
  await loadComponent("header-placeholder", "header.html");
  initHeaderMenu();
  initScrollTopButton();
});

(function () {
  const todayLogLink = document.getElementById("navTodayLogLink");
  if (!todayLogLink) return;

  function getTodayJstStr() {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    return formatter.format(new Date());
  }

  todayLogLink.addEventListener("click", () => {
    const todayStr = getTodayJstStr();
    try {
      sessionStorage.setItem("selected_log_date", todayStr);
      localStorage.setItem("selected_log_date", todayStr);
    } catch (e) {}
  });
})();

function sanitizeCategoryMap(raw) {
  return sanitizeCategoryData(raw);
}

async function persistCategoryMap(mapOrData) {
  return persistCategoryData(mapOrData);
}

async function fetchCategoryMapFromSheet() {
  return fetchCategoryDataFromSheet();
}

(() => {
  if (!window.navigator.standalone) return;

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.target.closest('a[href]');
    if (!link) return;

    if (link.target && link.target !== '_self') return;
    if (link.hasAttribute('download')) return;

    const rawHref = link.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) {
      return;
    }

    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;

    if (
      url.pathname === window.location.pathname &&
      url.search === window.location.search &&
      url.hash
    ) {
      return;
    }

    event.preventDefault();
    window.location.href = url.href;
  });
})();