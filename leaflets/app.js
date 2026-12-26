"use strict";

/* עלונימייל — אתר עלונים סטטי. טוען catalog.json יחסית לדף; אין שרת ואין שליחת נתונים. */

var BUNDLE_KEY = "alonimail_leaflet_bundle";
var QUEUE_KEY = "alonimail_leaflet_submissions";
var MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/* סדר הפרשות המלא לפי חומשים — לניווט הארכיון ולטופס ההעלאה. */
var CHUMASHIM = [
  { name: "בראשית", parashot: ["בראשית","נח","לך לך","וירא","חיי שרה","תולדות","ויצא","וישלח","וישב","מקץ","ויגש","ויחי"] },
  { name: "שמות",   parashot: ["שמות","וארא","בא","בשלח","יתרו","משפטים","תרומה","תצוה","כי תשא","ויקהל","פקודי"] },
  { name: "ויקרא",  parashot: ["ויקרא","צו","שמיני","תזריע","מצורע","אחרי מות","קדושים","אמור","בהר","בחוקותי"] },
  { name: "במדבר",  parashot: ["במדבר","נשא","בהעלותך","שלח","קרח","חוקת","בלק","פנחס","מטות","מסעי"] },
  { name: "דברים",  parashot: ["דברים","ואתחנן","עקב","ראה","שופטים","כי תצא","כי תבוא","נצבים","וילך","האזינו","וזאת הברכה"] }
];
var PARASHA_CHUMASH = {};
CHUMASHIM.forEach(function (c) {
  c.parashot.forEach(function (p) { PARASHA_CHUMASH[p] = c.name; });
});

/* שמות מקור ידידותיים; מקור לא מוכר מוצג כפי שהוא בקטלוג. */
var SOURCE_LABELS = {
  ladaat: "לדעת",
  shimonyosef: "שמעון יוסף",
  tashma: "תשמע",
  yiddishevinkel: "יידישע ווינקל",
  gilyoines: "גיליונות",
  alonolam: "עלון עולם",
  beinenu: "בינינו"
};

var state = {
  items: [],
  byId: {},
  bundle: loadJson(BUNDLE_KEY, []),
  queue: loadJson(QUEUE_KEY, [])
};

function $(id) { return document.getElementById(id); }

function loadJson(key, fallback) {
  try {
    var raw = localStorage.getItem(key);
    var parsed = raw ? JSON.parse(raw) : fallback;
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (e) { return fallback; }
}
function saveJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* אחסון מלא/חסום — ממשיכים בלי שמירה */ }
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function sourceLabel(source) { return SOURCE_LABELS[source] || source || "—"; }
function itemId(item, index) {
  return item.id || ((item.source || "item") + "-" + index);
}
function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "") + " MB";
}
function pagesLabel(pages) {
  if (!pages) return "מספר דפים לא ידוע";
  return pages === 1 ? "דף אחד" : pages + " דפים";
}
function uniqueSorted(values) {
  var seen = {}, out = [];
  values.forEach(function (v) { if (v && !seen[v]) { seen[v] = true; out.push(v); } });
  return out.sort(function (a, b) { return String(a).localeCompare(String(b), "he"); });
}

/* ---------------- קטלוג ---------------- */

function loadCatalog() {
  fetch("catalog.json", { cache: "no-cache" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      var items = Array.isArray(data) ? data : (data.items || []);
      state.items = items.map(function (item, i) {
        var copy = Object.assign({}, item);
        copy.id = itemId(item, i);
        copy.chumash = copy.chumash || PARASHA_CHUMASH[copy.parasha] || "";
        copy.year = copy.year || "";
        return copy;
      });
      state.byId = {};
      state.items.forEach(function (item) { state.byId[item.id] = item; });
      /* חבילה שמורה: משאירים רק פריטים שעדיין בקטלוג */
      state.bundle = state.bundle.filter(function (id) { return state.byId[id]; });
      saveJson(BUNDLE_KEY, state.bundle);

      if (data.parasha_target) {
        $("heroTitle").textContent = "עלוני פרשת " + String(data.parasha_target).split(" ")[0];
      }
      if (data.generated) {
        $("catalogMeta").textContent = "הקטלוג עודכן: " + data.generated + " · " + state.items.length + " עלונים";
      }
      buildFilters();
      renderStats();
      renderGrid();
      renderBundle();
      renderArchive();
    })
    .catch(function () {
      $("resultsInfo").textContent = "";
      $("errorState").hidden = false;
    });
}

function renderStats() {
  var parashot = uniqueSorted(state.items.map(function (i) { return i.parasha; }));
  var sources = uniqueSorted(state.items.map(function (i) { return i.source; }));
  var languages = uniqueSorted(state.items.map(function (i) { return i.language; }));
  var stats = [
    ["עלונים במאגר", state.items.length],
    ["פרשות", parashot.length],
    ["מקורות", sources.length],
    ["שפות", languages.length]
  ];
  $("stats").innerHTML = stats.map(function (s) {
    return '<div class="stat"><small>' + esc(s[0]) + "</small><b>" + esc(s[1]) + "</b></div>";
  }).join("");
}

function fillSelect(select, values, labelFn) {
  var current = select.value;
  var first = select.options[0];
  select.innerHTML = "";
  select.appendChild(first);
  values.forEach(function (v) {
    var opt = document.createElement("option");
    opt.value = v;
    opt.textContent = labelFn ? labelFn(v) : v;
    select.appendChild(opt);
  });
  select.value = current;
}

function buildFilters() {
  /* פרשות בסדר התורה, לא א"ב */
  var present = {};
  state.items.forEach(function (i) { if (i.parasha) present[i.parasha] = true; });
  var ordered = [];
  CHUMASHIM.forEach(function (c) {
    c.parashot.forEach(function (p) { if (present[p]) { ordered.push(p); delete present[p]; } });
  });
  Object.keys(present).sort().forEach(function (p) { ordered.push(p); });

  fillSelect($("parashaFilter"), ordered);
  fillSelect($("languageFilter"), uniqueSorted(state.items.map(function (i) { return i.language; })));
  fillSelect($("sourceFilter"), uniqueSorted(state.items.map(function (i) { return i.source; })), sourceLabel);
}

/* ---------------- סינון, מיון, כרטיסים ---------------- */

function filteredItems() {
  var q = $("searchInput").value.trim().toLowerCase();
  var parasha = $("parashaFilter").value;
  var language = $("languageFilter").value;
  var source = $("sourceFilter").value;
  var sort = $("sortSelect").value;

  var out = state.items.filter(function (item) {
    if (parasha && item.parasha !== parasha) return false;
    if (language && item.language !== language) return false;
    if (source && item.source !== source) return false;
    if (q) {
      var hay = [item.title, item.parasha, item.language, item.source, sourceLabel(item.source)]
        .join(" ").toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });

  var by = {
    "title": function (a, b) { return String(a.title).localeCompare(String(b.title), "he"); },
    "pages-asc": function (a, b) { return (a.pages || 0) - (b.pages || 0); },
    "pages-desc": function (a, b) { return (b.pages || 0) - (a.pages || 0); },
    "size-asc": function (a, b) { return (a.size_bytes || 0) - (b.size_bytes || 0); },
    "size-desc": function (a, b) { return (b.size_bytes || 0) - (a.size_bytes || 0); }
  };
  if (by[sort]) out = out.slice().sort(by[sort]);
  return out;
}

function cardHtml(item) {
  var inBundle = state.bundle.indexOf(item.id) !== -1;
  var thumb = item.thumb
    ? '<img src="' + esc(item.thumb) + '" alt="עמוד ראשון: ' + esc(item.title) + '" loading="lazy" onerror="this.outerHTML=\'<span class=&quot;thumb-fallback&quot;>אין תמונת עמוד ראשון</span>\'">'
    : '<span class="thumb-fallback">אין תמונת עמוד ראשון</span>';
  return '' +
    '<article class="card' + (inBundle ? " selected" : "") + '" data-id="' + esc(item.id) + '">' +
      '<div class="card-thumb">' + thumb + "</div>" +
      '<div class="card-body">' +
        '<h3 class="card-title">' + esc(item.title) + "</h3>" +
        '<div class="badges">' +
          (item.parasha ? '<span class="badge">פרשת ' + esc(item.parasha) + "</span>" : "") +
          (item.language ? '<span class="badge lang">' + esc(item.language) + "</span>" : "") +
          (item.source ? '<span class="badge src">' + esc(sourceLabel(item.source)) + "</span>" : "") +
        "</div>" +
        '<p class="card-meta">' + esc(pagesLabel(item.pages)) + " · " + esc(formatSize(item.size_bytes)) + "</p>" +
        '<div class="card-actions">' +
          (item.download_url
            ? '<a class="btn btn-primary" href="' + esc(item.download_url) + '" target="_blank" rel="noopener">הורדה</a>'
            : '<span class="btn btn-ghost" aria-disabled="true">אין קישור</span>') +
          '<button type="button" class="btn btn-ghost' + (inBundle ? " in-bundle" : "") + '" data-bundle="' + esc(item.id) + '" aria-pressed="' + inBundle + '">' +
            (inBundle ? "בחבילה ✓" : "הוספה לחבילה") +
          "</button>" +
        "</div>" +
      "</div>" +
    "</article>";
}

function renderGrid() {
  var items = filteredItems();
  $("grid").innerHTML = items.map(cardHtml).join("");
  $("emptyState").hidden = items.length > 0;
  var total = state.items.length;
  $("resultsInfo").textContent = items.length === total
    ? "מציג את כל " + total + " העלונים"
    : "מציג " + items.length + " מתוך " + total + " עלונים";
}

function clearFilters() {
  $("searchInput").value = "";
  $("parashaFilter").value = "";
  $("languageFilter").value = "";
  $("sourceFilter").value = "";
  $("sortSelect").value = "default";
  renderGrid();
}

/* ---------------- חבילה ---------------- */

function toggleBundle(id) {
  var i = state.bundle.indexOf(id);
  if (i === -1) state.bundle.push(id); else state.bundle.splice(i, 1);
  saveJson(BUNDLE_KEY, state.bundle);
  renderGrid();
  renderBundle();
}

function bundleItems() {
  return state.bundle.map(function (id) { return state.byId[id]; }).filter(Boolean);
}

function renderBundle() {
  var items = bundleItems();
  var badge = $("bundleCount");
  badge.textContent = items.length;
  badge.hidden = items.length === 0;

  if (!items.length) {
    $("bundleInfo").textContent = "עדיין לא נבחרו עלונים. לחצו „הוספה לחבילה” על כרטיס עלון.";
    $("bundleList").innerHTML = "";
    $("bundleActions").hidden = true;
    return;
  }
  var totalPages = items.reduce(function (s, i) { return s + (i.pages || 0); }, 0);
  var totalSize = items.reduce(function (s, i) { return s + (i.size_bytes || 0); }, 0);
  $("bundleInfo").textContent =
    items.length + " עלונים בחבילה · " + totalPages + " דפים · " + formatSize(totalSize) + " סך הכול";
  $("bundleList").innerHTML = items.map(function (item) {
    return '<li class="bundle-item">' +
      (item.thumb ? '<img src="' + esc(item.thumb) + '" alt="">' : "") +
      '<span class="grow"><b>' + esc(item.title) + "</b>" +
      "<small>פרשת " + esc(item.parasha || "—") + " · " + esc(item.language || "") + " · " +
        esc(pagesLabel(item.pages)) + " · " + esc(formatSize(item.size_bytes)) + "</small></span>" +
      (item.download_url
        ? '<a class="btn btn-ghost" href="' + esc(item.download_url) + '" target="_blank" rel="noopener">הורדה</a>'
        : "") +
      '<button type="button" class="btn btn-ghost btn-danger" data-remove="' + esc(item.id) + '">הסרה</button>' +
      "</li>";
  }).join("");
  $("bundleActions").hidden = false;
}

function downloadAll() {
  var items = bundleItems().filter(function (i) { return i.download_url; });
  items.forEach(function (item, idx) {
    setTimeout(function () {
      var a = document.createElement("a");
      a.href = item.download_url;
      a.target = "_blank";
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, idx * 700);
  });
}

function exportList() {
  var lines = bundleItems().map(function (item) {
    return item.title + " | פרשת " + (item.parasha || "") + " | " + (item.download_url || "");
  });
  var blob = new Blob(["עלונימייל — חבילת עלונים\n\n" + lines.join("\n") + "\n"],
    { type: "text/plain;charset=utf-8" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "alonimail-leaflets.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
}

/* ---------------- ארכיון: שנה ← חומש ← פרשה ---------------- */

function renderArchive() {
  var counts = {};   /* "year|parasha" -> count */
  var years = [];
  state.items.forEach(function (item) {
    var year = item.year || "ללא שנה";
    if (years.indexOf(year) === -1) years.push(year);
    var key = year + "|" + item.parasha;
    counts[key] = (counts[key] || 0) + 1;
  });
  if (!years.length) years = ["ללא שנה"];

  $("archiveTree").innerHTML = years.map(function (year) {
    var chumashHtml = CHUMASHIM.map(function (chumash) {
      var chips = chumash.parashot.map(function (parasha) {
        var n = counts[year + "|" + parasha] || 0;
        if (!n) return '<span class="parasha-chip empty-chip">' + esc(parasha) + "</span>";
        return '<button type="button" class="parasha-chip" data-archive-parasha="' + esc(parasha) + '">' +
          esc(parasha) + '<span class="count">' + n + "</span></button>";
      }).join("");
      return '<div class="archive-chumash"><h4>חומש ' + esc(chumash.name) + '</h4>' +
        '<div class="parasha-row">' + chips + "</div></div>";
    }).join("");
    return '<div class="archive-year"><h3>שנת ' + esc(year) + "</h3>" + chumashHtml + "</div>";
  }).join("");
}

function goToParasha(parasha) {
  clearFilters();
  $("parashaFilter").value = parasha;
  renderGrid();
  $("leaflets").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------------- אזור מפרסמים ---------------- */

function buildParashaOptions() {
  var select = $("upParasha");
  CHUMASHIM.forEach(function (chumash) {
    var group = document.createElement("optgroup");
    group.label = "חומש " + chumash.name;
    chumash.parashot.forEach(function (parasha) {
      var opt = document.createElement("option");
      opt.value = parasha;
      opt.textContent = parasha;
      group.appendChild(opt);
    });
    select.appendChild(group);
  });
}

function setFieldError(id, message) {
  var input = $(id);
  var error = document.querySelector('[data-error-for="' + id + '"]');
  if (message) {
    input.classList.add("invalid");
    if (error) { error.textContent = message; error.hidden = false; }
  } else {
    input.classList.remove("invalid");
    if (error) { error.textContent = ""; error.hidden = true; }
  }
  return !message;
}

function validateUpload() {
  var ok = true;
  var title = $("upTitle").value.trim();
  ok = setFieldError("upTitle", title.length >= 2 ? "" : "צריך שם עלון (לפחות 2 תווים).") && ok;
  ok = setFieldError("upParasha", $("upParasha").value ? "" : "בחרו פרשה.") && ok;
  ok = setFieldError("upLanguage", $("upLanguage").value ? "" : "בחרו שפה.") && ok;

  var email = $("upEmail").value.trim();
  var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  ok = setFieldError("upEmail", emailOk ? "" : "כתובת מייל לא תקינה.") && ok;

  var file = $("upFile").files[0];
  var fileError = "";
  if (!file) fileError = "בחרו קובץ PDF.";
  else if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") fileError = "הקובץ חייב להיות PDF.";
  else if (file.size === 0) fileError = "הקובץ ריק.";
  else if (file.size > MAX_UPLOAD_BYTES) fileError = "הקובץ גדול מ־50MB (" + formatSize(file.size) + ").";
  ok = setFieldError("upFile", fileError) && ok;
  return ok;
}

function renderQueue() {
  var wrap = $("queueWrap");
  wrap.hidden = state.queue.length === 0;
  $("queueList").innerHTML = state.queue.map(function (entry) {
    return '<li class="bundle-item">' +
      '<span class="grow"><b>' + esc(entry.title) + "</b>" +
      "<small>פרשת " + esc(entry.parasha) + " · " + esc(entry.language) + " · " +
        esc(entry.fileName) + " (" + esc(formatSize(entry.fileSize)) + ") · נשלח " +
        esc(new Date(entry.submittedAt).toLocaleString("he-IL")) + "</small></span>" +
      '<span class="status-chip">ממתין לבדיקה</span>' +
      '<button type="button" class="btn btn-ghost btn-danger" data-queue-remove="' + esc(entry.id) + '">מחיקה</button>' +
      "</li>";
  }).join("");
}

function submitUpload(event) {
  event.preventDefault();
  $("uploadSuccess").hidden = true;
  if (!validateUpload()) return;

  var file = $("upFile").files[0];
  var entry = {
    id: "sub-" + Date.now().toString(36),
    title: $("upTitle").value.trim(),
    parasha: $("upParasha").value,
    language: $("upLanguage").value,
    email: $("upEmail").value.trim(),
    notes: $("upNotes").value.trim(),
    fileName: file.name,
    fileSize: file.size,
    status: "pending-review",
    submittedAt: new Date().toISOString()
  };
  state.queue.unshift(entry);
  saveJson(QUEUE_KEY, state.queue);
  renderQueue();

  var success = $("uploadSuccess");
  success.textContent = "„" + entry.title + "” נכנס לתור הממתין לבדיקה (בדיקת כפילויות ותוכן). " +
    "בגרסת ההדגמה הזו שום דבר לא נשלח לשרת — הרשומה נשמרה ב־localStorage של דפדפן זה בלבד.";
  success.hidden = false;
  event.target.reset();
  $("fileInfo").textContent = "PDF בלבד, עד 50MB.";
}

/* ---------------- חיווט ---------------- */

function init() {
  ["searchInput", "parashaFilter", "languageFilter", "sourceFilter", "sortSelect"].forEach(function (id) {
    $(id).addEventListener("input", renderGrid);
    $(id).addEventListener("change", renderGrid);
  });
  $("toolbar").addEventListener("submit", function (e) { e.preventDefault(); });
  $("clearFilters").addEventListener("click", clearFilters);
  $("emptyClear").addEventListener("click", clearFilters);

  document.addEventListener("click", function (event) {
    var bundleBtn = event.target.closest("[data-bundle]");
    if (bundleBtn) { toggleBundle(bundleBtn.getAttribute("data-bundle")); return; }
    var removeBtn = event.target.closest("[data-remove]");
    if (removeBtn) { toggleBundle(removeBtn.getAttribute("data-remove")); return; }
    var archiveBtn = event.target.closest("[data-archive-parasha]");
    if (archiveBtn) { goToParasha(archiveBtn.getAttribute("data-archive-parasha")); return; }
    var queueBtn = event.target.closest("[data-queue-remove]");
    if (queueBtn) {
      var id = queueBtn.getAttribute("data-queue-remove");
      state.queue = state.queue.filter(function (e) { return e.id !== id; });
      saveJson(QUEUE_KEY, state.queue);
      renderQueue();
    }
  });

  $("downloadAll").addEventListener("click", downloadAll);
  $("exportList").addEventListener("click", exportList);
  $("clearBundle").addEventListener("click", function () {
    state.bundle = [];
    saveJson(BUNDLE_KEY, state.bundle);
    renderGrid();
    renderBundle();
  });

  buildParashaOptions();
  $("uploadForm").addEventListener("submit", submitUpload);
  ["upTitle", "upParasha", "upLanguage", "upEmail", "upFile"].forEach(function (id) {
    $(id).addEventListener("input", function () { setFieldError(id, ""); });
    $(id).addEventListener("change", function () { setFieldError(id, ""); });
  });
  $("upFile").addEventListener("change", function () {
    var file = $("upFile").files[0];
    $("fileInfo").textContent = file
      ? file.name + " · " + formatSize(file.size)
      : "PDF בלבד, עד 50MB.";
  });

  renderQueue();
  loadCatalog();
}

document.addEventListener("DOMContentLoaded", init);
