const STORAGE_KEY = "study_tracker_word_notes_v1";
const PAGE_SIZE = 10;

const tabButtons = document.querySelectorAll(".lang-tab");
const wordForm = document.getElementById("word-form");
const wordInput = document.getElementById("word-input");
const posInput = document.getElementById("pos-input");
const meaningInput = document.getElementById("meaning-input");
const noteInput = document.getElementById("note-input");
const clearWordBtn = document.getElementById("btn-clear-word");
const submitWordBtn = document.getElementById("btn-submit-word");
const cancelEditBtn = document.getElementById("btn-cancel-edit");
const listHeading = document.getElementById("list-heading");
const wordCount = document.getElementById("word-count");
const wordList = document.getElementById("word-list");
const wordEmpty = document.getElementById("word-empty");
const toggleMoreBtn = document.getElementById("btn-toggle-more");

let currentLang = "en";
let editingId = null;
let visibleCount = PAGE_SIZE;
let hasWordUserMutated = false;

function loadAllNotes() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { en: [], ko: [] };
    const parsed = JSON.parse(raw);
    return {
      en: Array.isArray(parsed.en) ? parsed.en : [],
      ko: Array.isArray(parsed.ko) ? parsed.ko : [],
    };
  } catch {
    return { en: [], ko: [] };
  }
}

function saveAllNotes(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

async function syncWordsToSheet(data) {
  if (typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  const cleanData = {
    en: Array.isArray(data && data.en) ? data.en : [],
    ko: Array.isArray(data && data.ko) ? data.ko : [],
  };
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "saveWords",
        notes: cleanData,
      }),
    });
  } catch (e) {}
}

async function pullWordsFromSheet() {
  if (typeof GAS_URL === "undefined" || !GAS_URL || GAS_URL.includes("ここにGAS")) {
    return;
  }
  try {
    const res = await fetch(`${GAS_URL}?type=words`);
    const json = await res.json();
    if (!json || !json.ok || !json.notes) return;
    if (hasWordUserMutated) return;

    const remoteEn = Array.isArray(json.notes.en) ? json.notes.en : [];
    const remoteKo = Array.isArray(json.notes.ko) ? json.notes.ko : [];
    const localData = loadAllNotes();

    const mergeLang = (remoteList, localList) => {
      const map = new Map();
      remoteList.forEach((item) => {
        if (item && item.id) map.set(String(item.id), item);
      });
      localList.forEach((item) => {
        if (item && item.id) map.set(String(item.id), item);
      });
      return Array.from(map.values()).sort(
        (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
      );
    };

    const mergedData = {
      en: mergeLang(remoteEn, localData.en || []),
      ko: mergeLang(remoteKo, localData.ko || []),
    };

    saveAllNotes(mergedData);
    renderNotes();
  } catch (e) {}
}

function resetFormState() {
  editingId = null;
  wordForm.reset();
  submitWordBtn.textContent = "追加する";
  cancelEditBtn.hidden = true;
}

function startEditNote(item) {
  editingId = item.id;
  renderNotes();
}

function saveInlineEdit(id, values) {
  const word = values.word.trim();
  const pos = values.pos.trim();
  const meaning = values.meaning.trim();
  const note = values.note.trim();

  if (!word && !pos && !meaning && !note) {
    return;
  }

  const allNotes = loadAllNotes();
  hasWordUserMutated = true;
  const list = allNotes[currentLang] || [];

  allNotes[currentLang] = list.map((item) =>
    item.id === id
      ? { ...item, word, pos, meaning, note, updatedAt: Date.now() }
      : item
  );
  saveAllNotes(allNotes);
  editingId = null;
  renderNotes();
  syncWordsToSheet(allNotes);
}

function setActiveTab(lang) {
  currentLang = lang;
  visibleCount = PAGE_SIZE;
  resetFormState();
  tabButtons.forEach((btn) => {
    const isSelected = btn.dataset.lang === lang;
    btn.classList.toggle("is-active", isSelected);
    btn.setAttribute("aria-selected", String(isSelected));
  });
  listHeading.textContent = lang === "en" ? "英語のメモ" : "韓国語のメモ";
  renderNotes();
}

function updateToggleMoreButton(totalCount) {
  if (totalCount <= PAGE_SIZE && visibleCount > 0) {
    toggleMoreBtn.hidden = true;
    return;
  }

  if (totalCount === 0) {
    toggleMoreBtn.hidden = true;
    return;
  }

  toggleMoreBtn.hidden = false;
  if (visibleCount > PAGE_SIZE || visibleCount >= totalCount) {
    toggleMoreBtn.textContent = "閉じる";
  } else {
    toggleMoreBtn.textContent = "もっと見る";
  }
}

function renderNotes() {
  const allNotes = loadAllNotes();
  const items = allNotes[currentLang] || [];

  wordCount.textContent = `${items.length}件`;
  wordList.innerHTML = "";

  if (items.length === 0) {
    wordEmpty.hidden = false;
    updateToggleMoreButton(0);
    return;
  }

  wordEmpty.hidden = true;
  const displayItems = items.slice(0, visibleCount);

 displayItems.forEach((item) => {
    const li = document.createElement("li");
    li.className = "word-item";

    if (editingId === item.id) {
      const inlineForm = document.createElement("form");
      inlineForm.className = "word-inline-form";

      const createField = (labelText, inputEl) => {
        const row = document.createElement("div");
        row.className = "word-inline-row";
        const label = document.createElement("label");
        label.className = "word-inline-label";
        label.textContent = labelText;
        row.appendChild(label);
        row.appendChild(inputEl);
        return row;
      };

      const editWordInput = document.createElement("input");
      editWordInput.type = "text";
      editWordInput.className = "form-input";
      editWordInput.value = item.word || "";

      const editPosInput = document.createElement("select");
      editPosInput.className = "form-input";
      const posOptions = [
        { value: "", label: "選択しない" },
        { value: "名詞", label: "名詞" },
        { value: "動詞", label: "動詞" },
        { value: "形容詞", label: "形容詞" },
        { value: "副詞", label: "副詞" },
        { value: "表現・フレーズ", label: "表現・フレーズ" },
        { value: "その他", label: "その他" },
      ];
      posOptions.forEach((opt) => {
        const optionEl = document.createElement("option");
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        editPosInput.appendChild(optionEl);
      });
      editPosInput.value = item.pos || "";

      const editMeaningInput = document.createElement("input");
      editMeaningInput.type = "text";
      editMeaningInput.className = "form-input";
      editMeaningInput.value = item.meaning || "";

      const editNoteTextarea = document.createElement("textarea");
      editNoteTextarea.className = "form-textarea";
      editNoteTextarea.rows = 2;
      editNoteTextarea.value = item.note || "";

      inlineForm.appendChild(createField("単語・表現", editWordInput));
      inlineForm.appendChild(createField("品詞", editPosInput));
      inlineForm.appendChild(createField("訳", editMeaningInput));
      inlineForm.appendChild(createField("補足", editNoteTextarea));

      const inlineActions = document.createElement("div");
      inlineActions.className = "word-inline-actions";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn-inline-cancel";
      cancelBtn.textContent = "キャンセル";
      cancelBtn.addEventListener("click", () => {
        editingId = null;
        renderNotes();
      });

      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn-inline-save";
      saveBtn.textContent = "変更する";

      inlineActions.appendChild(cancelBtn);
      inlineActions.appendChild(saveBtn);
      inlineForm.appendChild(inlineActions);

      inlineForm.addEventListener("submit", (event) => {
        event.preventDefault();
        saveInlineEdit(item.id, {
          word: editWordInput.value,
          pos: editPosInput.value,
          meaning: editMeaningInput.value,
          note: editNoteTextarea.value,
        });
      });

      li.appendChild(inlineForm);
      wordList.appendChild(li);
      editWordInput.focus();
      return;
    }

    const mainDiv = document.createElement("div");
    mainDiv.className = "word-item-main";

    const topDiv = document.createElement("div");
    topDiv.className = "word-item-top";

    if (item.word) {
      const wordSpan = document.createElement("span");
      wordSpan.className = "word-text";
      wordSpan.textContent = item.word;
      topDiv.appendChild(wordSpan);
    }

    if (item.pos) {
      const posSpan = document.createElement("span");
      posSpan.className = "word-pos";
      posSpan.textContent = item.pos;
      topDiv.appendChild(posSpan);
    }

    if (topDiv.children.length > 0) {
      mainDiv.appendChild(topDiv);
    }

    if (item.meaning) {
      const meaningDiv = document.createElement("div");
      meaningDiv.className = "word-meaning";
      meaningDiv.textContent = item.meaning;
      mainDiv.appendChild(meaningDiv);
    }

    if (item.note) {
      const noteP = document.createElement("p");
      noteP.className = "word-note";
      noteP.textContent = item.note;
      mainDiv.appendChild(noteP);
    }

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "word-item-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-edit-word";
    editBtn.textContent = "編集";
    editBtn.addEventListener("click", () => {
      startEditNote(item);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-delete-word";
    deleteBtn.textContent = "削除";
    deleteBtn.addEventListener("click", () => {
      deleteNote(item.id);
    });

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(deleteBtn);

    li.appendChild(mainDiv);
    li.appendChild(actionsDiv);
    wordList.appendChild(li);
  });

  updateToggleMoreButton(items.length);
}

function deleteNote(id) {
  hasWordUserMutated = true;
  const allNotes = loadAllNotes();
  allNotes[currentLang] = (allNotes[currentLang] || []).filter((item) => item.id !== id);
  saveAllNotes(allNotes);
  if (editingId === id) {
    resetFormState();
  }
  renderNotes();
  syncWordsToSheet(allNotes);
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveTab(btn.dataset.lang);
  });
});

clearWordBtn.addEventListener("click", () => {
  wordForm.reset();
  wordInput.focus();
});

cancelEditBtn.addEventListener("click", () => {
  resetFormState();
});

toggleMoreBtn.addEventListener("click", () => {
  const allNotes = loadAllNotes();
  const totalCount = (allNotes[currentLang] || []).length;

  if (visibleCount > PAGE_SIZE || visibleCount >= totalCount) {
    visibleCount = 0;
  } else {
    visibleCount = Math.min(totalCount, visibleCount + PAGE_SIZE);
  }

  renderNotes();
});

wordForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const word = wordInput.value.trim();
  const pos = posInput.value.trim();
  const meaning = meaningInput.value.trim();
  const note = noteInput.value.trim();

  if (!word && !pos && !meaning && !note) {
    wordInput.focus();
    return;
  }

  const allNotes = loadAllNotes();
  hasWordUserMutated = true;
  const list = allNotes[currentLang] || [];

  if (editingId) {
    allNotes[currentLang] = list.map((item) =>
      item.id === editingId
        ? { ...item, word, pos, meaning, note, updatedAt: Date.now() }
        : item
    );
  } else {
    const newItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      word,
      pos,
      meaning,
      note,
      createdAt: Date.now(),
    };
    list.unshift(newItem);
    allNotes[currentLang] = list;
  }

  saveAllNotes(allNotes);
  resetFormState();
  wordInput.focus();
  renderNotes();
  syncWordsToSheet(allNotes);
});

renderNotes();
pullWordsFromSheet();