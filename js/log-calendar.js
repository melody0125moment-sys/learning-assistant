(() => {
    const yearSelectEl = document.getElementById("cal-year");
    const monthSelectEl = document.getElementById("cal-month");
    const prevBtnEl = document.getElementById("cal-prev");
    const nextBtnEl = document.getElementById("cal-next");
    const gridEl = document.getElementById("calendar-grid");
    const statusEl = document.getElementById("cal-status");

    if (!yearSelectEl || !monthSelectEl || !gridEl) {
        return;
    }

    const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
    // 記録データがある最初の月。これより前は選べないようにする。
    const START_YEAR = 2026;
    const START_MONTH_INDEX0 = 11; // 2026年12月

    let currentRecordsMap = {};
    let latestMenusCache = null;
    let monthFetchSeq = 0;

    function formatDateKey(year, monthIndex0, day) {
        const y = String(year);
        const m = String(monthIndex0 + 1).padStart(2, "0");
        const d = String(day).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function formatMonthKey(year, monthIndex0) {
        const y = String(year);
        const m = String(monthIndex0 + 1).padStart(2, "0");
        return `${y}-${m}`;
    }

    function getMaxYearMonth() {
        const now = new Date();
        return {
            year: now.getFullYear(),
            monthIndex0: now.getMonth()
        };
    }

    function populateMonthSelect(selectedYear, preferredMonthIndex0) {
        const maxYM = getMaxYearMonth();
        const minMonth = selectedYear === START_YEAR ? START_MONTH_INDEX0 : 0;
        const maxMonth = selectedYear === maxYM.year ? maxYM.monthIndex0 : 11;

        monthSelectEl.innerHTML = "";
        for (let m = minMonth; m <= maxMonth; m++) {
            const opt = document.createElement("option");
            opt.value = String(m);
            opt.textContent = String(m + 1);
            monthSelectEl.appendChild(opt);
        }

        const clampedMonth = Math.min(Math.max(preferredMonthIndex0, minMonth), maxMonth);
        monthSelectEl.value = String(clampedMonth);
    }

    function initYearMonthSelects(initialYear, initialMonthIndex0) {
        const maxYM = getMaxYearMonth();
        const clampedInitialYear = Math.min(Math.max(initialYear, START_YEAR), maxYM.year);

        yearSelectEl.innerHTML = "";
        for (let y = START_YEAR; y <= maxYM.year; y++) {
            const opt = document.createElement("option");
            opt.value = String(y);
            opt.textContent = String(y);
            if (y === clampedInitialYear) opt.selected = true;
            yearSelectEl.appendChild(opt);
        }

        populateMonthSelect(clampedInitialYear, initialMonthIndex0);
    }

    function evaluateRecordStatus(record) {
        if (!record) return null;

        const state = record.state && typeof record.state === "object" ? record.state : {};
        const menus = Array.isArray(state.menus) && state.menus.length > 0
            ? state.menus
            : (Array.isArray(latestMenusCache) ? latestMenusCache : []);
        const counts = state.counts && typeof state.counts === "object" ? state.counts : {};

        let achievedCount = 0;
        let totalCount = menus.length;
        let importantTotal = 0;
        let importantAchieved = 0;

        if (menus.length > 0) {
            menus.forEach((m) => {
                const target = Number(m.targetQty || 1);
                const current = Number(counts[m.id] || 0);
                const isDone = current >= target;
                if (isDone) {
                    achievedCount += 1;
                }
                if (m.important) {
                    importantTotal += 1;
                    if (isDone) {
                        importantAchieved += 1;
                    }
                }
            });
        } else if (typeof record.completedItems === "string" && record.completedItems.trim() !== "") {
            achievedCount = record.completedItems.split(" / ").filter(Boolean).length;
            totalCount = achievedCount;
        }

        const isAllComplete = totalCount > 0 && achievedCount >= totalCount;
        const isImportantComplete = importantTotal > 0 && importantAchieved >= importantTotal;

        const subText = isImportantComplete
            ? "重要項目達成"
            : `（${achievedCount}項目達成）`;

        return {
            achievedCount,
            subText,
            isImportantComplete
        };
    }

    function renderCalendar(year, monthIndex0) {
        gridEl.innerHTML = "";

        const now = new Date();
        const todayKey = formatDateKey(now.getFullYear(), now.getMonth(), now.getDate());

        WEEKDAYS.forEach((w, idx) => {
            const dow = document.createElement("div");
            dow.className = "calendar-dow" + (idx === 0 ? " is-sun" : idx === 6 ? " is-sat" : "");
            dow.textContent = w;
            gridEl.appendChild(dow);
        });

        const firstDayOfWeek = new Date(year, monthIndex0, 1).getDay();
        const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();

        for (let b = 0; b < firstDayOfWeek; b++) {
            const blank = document.createElement("div");
            blank.className = "calendar-cell is-empty";
            gridEl.appendChild(blank);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = formatDateKey(year, monthIndex0, day);
            const dowIndex = new Date(year, monthIndex0, day).getDay();
            const info = evaluateRecordStatus(currentRecordsMap[dateKey]);
            const isFuture = dateKey > todayKey;

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className =
                "calendar-cell calendar-day" +
                (dowIndex === 0 ? " is-sun" : dowIndex === 6 ? " is-sat" : "") +
                (dateKey === todayKey ? " is-today" : "") +
                (isFuture ? " is-future" : "") +
                (info && info.isImportantComplete ? " is-important-complete" : "");
            btn.disabled = isFuture;
            btn.setAttribute(
                "aria-label",
                isFuture
                    ? `${year}年${monthIndex0 + 1}月${day}日はまだ選べません`
                    : `${year}年${monthIndex0 + 1}月${day}日の記録を開く`
            );

            const numSpan = document.createElement("span");
            numSpan.className = "calendar-day-num";
            numSpan.textContent = String(day);
            btn.appendChild(numSpan);

            if (info) {
                const isMobile = window.innerWidth <= 600;
                const badgeWrap = document.createElement("div");
                badgeWrap.className = "calendar-badge";

                const topLine = document.createElement("span");
                topLine.className = "calendar-badge-main";
                // スマホは達成項目数だけ、PCは前と同じ「記録済」＋内訳
                topLine.textContent = isMobile ? `${info.achievedCount}項目` : "記録済";
                badgeWrap.appendChild(topLine);

                if (!isMobile) {
                    const subLine = document.createElement("span");
                    subLine.className =
                        "calendar-badge-sub" +
                        (info.isImportantComplete ? " is-important-text" : "");
                    subLine.textContent = info.subText;
                    badgeWrap.appendChild(subLine);
                }

                btn.appendChild(badgeWrap);
            }

            if (!isFuture) {
                btn.addEventListener("click", () => {
                    window.location.href = `log-input.html?date=${encodeURIComponent(dateKey)}`;
                });
            }

            gridEl.appendChild(btn);
        }
    }

    function updateNavButtons(year, monthIndex0) {
        const maxYM = getMaxYearMonth();
        const isStartMonth = year === START_YEAR && monthIndex0 === START_MONTH_INDEX0;
        const isCurrentMonth = year === maxYM.year && monthIndex0 === maxYM.monthIndex0;
        if (prevBtnEl) prevBtnEl.disabled = isStartMonth;
        if (nextBtnEl) nextBtnEl.disabled = isCurrentMonth;
    }

    async function fetchMonthData(year, monthIndex0) {
        updateNavButtons(year, monthIndex0);
        const fetchId = ++monthFetchSeq;
        const monthKey = formatMonthKey(year, monthIndex0);
        const cacheKey = `study_log_month_${monthKey}`;

        try {
            const cachedRaw = localStorage.getItem(cacheKey);
            if (cachedRaw) {
                const cachedRecords = JSON.parse(cachedRaw);
                if (cachedRecords && typeof cachedRecords === "object") {
                    currentRecordsMap = cachedRecords;
                }
            }
        } catch (e) { }

        renderCalendar(year, monthIndex0);
        if (statusEl) {
            statusEl.textContent = `${monthKey} の記録を読み込み中...`;
        }

        if (typeof GAS_URL !== "string" || !GAS_URL) {
            if (statusEl) {
                statusEl.textContent = "日付を選ぶと学習記録の入力・変更画面に移動します。";
            }
            return;
        }

        try {
            const fetchJson = (url) =>
                (typeof fetchWithTimeout === "function" ? fetchWithTimeout(url) : fetch(url))
                    .then((r) => r.json());
            const promises = [
                fetchJson(`${GAS_URL}?month=${encodeURIComponent(monthKey)}`)
            ];
            if (!latestMenusCache) {
                promises.push(fetchJson(`${GAS_URL}?type=menus`));
            }

            const results = await Promise.all(promises);
            if (fetchId !== monthFetchSeq) return;

            const monthJson = results[0];
            if (results[1] && results[1].ok && Array.isArray(results[1].menus)) {
                latestMenusCache = results[1].menus;
            }

            currentRecordsMap = monthJson && monthJson.ok && monthJson.records ? monthJson.records : {};
            try {
                localStorage.setItem(cacheKey, JSON.stringify(currentRecordsMap));
            } catch (e) { }
            renderCalendar(year, monthIndex0);

            if (statusEl) {
                statusEl.textContent = "日付を選ぶと学習記録の入力・変更画面に移動します。";
            }
        } catch (err) {
            if (fetchId !== monthFetchSeq) return;
            renderCalendar(year, monthIndex0);
            if (statusEl) {
                statusEl.textContent = "記録の読み込みに失敗しましたが、日付選択から入力できます。";
            }
        }
    }

    function handleYearChange() {
        const y = Number(yearSelectEl.value);
        const currentM = Number(monthSelectEl.value);
        populateMonthSelect(y, currentM);
        fetchMonthData(y, Number(monthSelectEl.value));
    }

    function handleMonthChange() {
        const y = Number(yearSelectEl.value);
        const m = Number(monthSelectEl.value);
        fetchMonthData(y, m);
    }

    function moveMonth(delta) {
        const y = Number(yearSelectEl.value);
        const m = Number(monthSelectEl.value);
        const target = new Date(y, m + delta, 1);
        const targetYear = target.getFullYear();
        const targetMonth = target.getMonth();

        const maxYM = getMaxYearMonth();
        const targetKey = targetYear * 12 + targetMonth;
        const startKey = START_YEAR * 12 + START_MONTH_INDEX0;
        const maxKey = maxYM.year * 12 + maxYM.monthIndex0;
        if (targetKey < startKey || targetKey > maxKey) return;

        initYearMonthSelects(targetYear, targetMonth);
        fetchMonthData(targetYear, targetMonth);
    }

    yearSelectEl.addEventListener("change", handleYearChange);
    monthSelectEl.addEventListener("change", handleMonthChange);
    if (prevBtnEl) prevBtnEl.addEventListener("click", () => moveMonth(-1));
    if (nextBtnEl) nextBtnEl.addEventListener("click", () => moveMonth(1));

    const today = new Date();
    initYearMonthSelects(today.getFullYear(), today.getMonth());
    fetchMonthData(Number(yearSelectEl.value), Number(monthSelectEl.value));
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) {
            fetchMonthData(Number(yearSelectEl.value), Number(monthSelectEl.value), true);
        }
    });
})();