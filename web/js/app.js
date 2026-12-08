/**
 * NAD_AccStack Web UI Controller
 * Static-hostable frontend (no backend required; ready for web.amu.edu.pl).
 */
(function () {
  "use strict";

  const state = {
    catalog: null,
    chunksCache: {},
    currentLang: null,
    currentScale: "revised",
    workingSegments: {},
    lastResults: [],
    catalogPage: 1,
    catalogPerPage: 40,
  };

  // Canonical Revised NAD matrix columns & rows (Dziubalska-Kołaczyk 2019+)
  const REVISED_MOA_COLS = [
    { moa: 17, label: "Stop", group: "obs", sub: "VL" },
    { moa: 16, label: "Affr", group: "obs", sub: "VL" },
    { moa: 15, label: "Fric", group: "obs", sub: "VL" },
    { moa: 14, label: "Stop", group: "obs", sub: "VD" },
    { moa: 13, label: "Affr", group: "obs", sub: "VD" },
    { moa: 12, label: "Fric", group: "obs", sub: "VD" },
    { moa: 11, label: "Nasal", group: "son" },
    { moa: 10, label: "Trill", group: "son" },
    { moa: 9, label: "Lateral", group: "son" },
    { moa: 8, label: "Flap", group: "son" },
    { moa: 7, label: "Rhot.App", group: "son" },
    { moa: 6, label: "Glide", group: "son" },
    { moa: 5, label: "Hi Int", group: "vow" },
    { moa: 4, label: "Mid Int", group: "vow" },
    { moa: 3, label: "Hi Per", group: "vow" },
    { moa: 2, label: "Mid Per", group: "vow" },
    { moa: 1, label: "Low", group: "vow" },
  ];

  const REVISED_POA_LABELS = {
    1: "Bilabial",
    2: "Labio-dental",
    3: "Dental",
    3.5: "Labial-palatal",
    4: "Alveolar / Lab-vel",
    5: "Post-alveolar",
    6: "Palatal",
    7: "Velar",
    8: "Radical / Uvular",
    9: "Glottal",
  };

  const CLASSIC_POA_LABELS = {
    1: "Bilabial",
    1.5: "Labio-dental",
    2: "Alveolar / Dental",
    2.25: "Labial-velar",
    2.3: "Retroflex / Alveolar",
    2.5: "Post-alveolar",
    2.6: "Alveolo-palatal",
    3: "Palatal",
    3.5: "Velar",
    4: "Radical / Uvular",
    5: "Glottal",
  };

  const QUICK_UAM_IDS = [
    "uam_eng-new",
    "uam_pl-new",
    "uam_eng",
    "uam_pl",
    "uam_de",
    "uam_ukr",
    "uam_rus",
    "uam_hr",
    "uam_slov",
    "uam_bel",
    "uam_ge",
    "uam_turk",
    "uam_custom",
  ];

  const $ = (sel) => document.querySelector(sel);

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load script ${src}`));
      document.head.appendChild(s);
    });
  }

  async function loadCatalogData() {
    // Direct file:/// opening uses JS mirror to bypass browser file:// CORS restriction
    if (window.location.protocol === "file:") {
      if (!window.__NAD_CATALOG__) {
        await loadScript("data/catalog.js");
      }
      return window.__NAD_CATALOG__;
    }
    try {
      const resp = await fetch("data/catalog.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } catch (_) {
      await loadScript("data/catalog.js");
      return window.__NAD_CATALOG__;
    }
  }

  async function init() {
    bindTabs();
    bindControls();

    try {
      state.catalog = await loadCatalogData();
      if (!state.catalog) throw new Error("Catalog data empty");
    } catch (err) {
      $("#prov-name").textContent = "Could not load language catalog.";
      $("#prov-citation").textContent = String(err);
      return;
    }

    const st = state.catalog.stats;
    $("#stat-total").textContent = st.totalLanguages.toLocaleString();
    $("#stat-uam").textContent = st.uamCurated.toLocaleString();
    $("#stat-phoible").textContent = st.phoibleAuto.toLocaleString();
    $("#stat-families").textContent = st.families.toLocaleString();
    $("#nav-lang-count").textContent = st.totalLanguages.toLocaleString();

    renderQuickChips();
    populateCatalogFilters();
    renderCatalogTable();
    initPublications();

    // Default to English Revised (matches original AMU NAD Calculator default)
    await selectLanguage("uam_eng-new");
  }

  // ==================== PUBLICATIONS TAB ====================
  function initPublications() {
    const pubs = window.__NAD_PUBLICATIONS__ || [];
    const navCount = $("#nav-pub-count");
    if (navCount) navCount.textContent = pubs.length;

    const yearSel = $("#pub-year");
    if (yearSel) {
      const years = Array.from(new Set(pubs.map((p) => p.year).filter(Boolean))).sort((a, b) => b - a);
      years.forEach((y) => {
        yearSel.innerHTML += `<option value="${y}">${y}</option>`;
      });
      yearSel.addEventListener("change", renderPublications);
    }
    const searchEl = $("#pub-search");
    if (searchEl) searchEl.addEventListener("input", renderPublications);

    renderPublications();
  }

  function renderPublications() {
    const listEl = $("#publications-list");
    if (!listEl) return;
    const pubs = window.__NAD_PUBLICATIONS__ || [];
    const q = ($("#pub-search")?.value || "").trim().toLowerCase();
    const yr = $("#pub-year")?.value || "";

    const filtered = pubs.filter((p) => {
      if (yr && String(p.year) !== yr) return false;
      if (q) {
        return (
          p.title.toLowerCase().includes(q) ||
          (p.abstract && p.abstract.toLowerCase().includes(q))
        );
      }
      return true;
    });

    const countEl = $("#pub-showing-count");
    if (countEl) countEl.textContent = `Showing ${filtered.length} of ${pubs.length} publications`;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="padding:18px;color:#615c66;">No publications match your filter.</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map(
        (p) => `<details class="pub-item">
          <summary>
            <span>${escapeHtml(p.title)}</span>
            ${p.year ? `<span class="pub-year-pill">${p.year}</span>` : ""}
          </summary>
          <div class="pub-abstract">
            ${p.abstract ? `<p style="margin:0;">${escapeHtml(p.abstract)}</p>` : '<p style="margin:0;font-style:italic;">Abstract not provided.</p>'}
            ${p.url ? `<a class="pub-link" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">Open full publication / PDF →</a>` : ""}
          </div>
        </details>`
      )
      .join("");
  }

  function bindTabs() {
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const target = $(`#tab-${btn.dataset.tab}`);
        if (target) target.classList.add("active");
      });
    });
  }

  function bindControls() {
    const searchInput = $("#lang-search");
    const dropdown = $("#lang-dropdown");

    searchInput.addEventListener("input", () => renderSearchDropdown(searchInput.value));
    searchInput.addEventListener("focus", () => renderSearchDropdown(searchInput.value));
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) dropdown.classList.remove("open");
    });

    $("#scale-select").addEventListener("change", (e) => {
      state.currentScale = e.target.value;
      resetWorkingSegments();
      renderKeyboard();
      updateInputHint();
      if ($("#clusters-input").value.trim()) runCalculation();
    });

    $("#include-sonority").addEventListener("change", () => {
      if ($("#clusters-input").value.trim()) runCalculation();
    });

    $("#btn-calculate").addEventListener("click", runCalculation);
    $("#btn-clear-input").addEventListener("click", () => {
      $("#clusters-input").value = "";
      $("#clusters-input").focus();
    });
    $("#btn-clear-results").addEventListener("click", () => {
      state.lastResults = [];
      $("#results-summary").innerHTML = "";
      $("#results-tbody").innerHTML =
        '<tr><td colspan="10" style="text-align:center;color:#667085;padding:24px;">Table cleared.</td></tr>';
    });
    $("#btn-examples").addEventListener("click", loadExampleClusters);
    $("#btn-reset-values").addEventListener("click", () => {
      resetWorkingSegments();
      renderKeyboard();
      if ($("#clusters-input").value.trim()) runCalculation();
    });
    $("#btn-export-profile").addEventListener("click", exportCurrentProfileJSON);
    $("#btn-export-csv").addEventListener("click", exportResultsCSV);
    $("#btn-export-json").addEventListener("click", exportResultsJSON);

    // Catalog filters
    ["#cat-search", "#cat-tier", "#cat-macroarea", "#cat-family"].forEach((sel) => {
      $(sel).addEventListener("input", () => {
        state.catalogPage = 1;
        renderCatalogTable();
      });
      $(sel).addEventListener("change", () => {
        state.catalogPage = 1;
        renderCatalogTable();
      });
    });
  }

  function renderQuickChips() {
    const wrap = $("#uam-quick-chips");
    const byId = Object.fromEntries(state.catalog.languages.map((l) => [l.id, l]));
    wrap.innerHTML = QUICK_UAM_IDS.filter((id) => byId[id])
      .map((id) => {
        const l = byId[id];
        const shortName = l.name
          .replace(" (Classic NAD)", "")
          .replace(" (Classic NAD — draft)", " ★")
          .replace(" (Revised NAD)", " (Rev)")
          .replace("User-Defined (Universal IPA Sandbox)", "Custom IPA");
        return `<button type="button" class="chip" data-lang-id="${l.id}">${escapeHtml(shortName)}</button>`;
      })
      .join("");

    wrap.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => selectLanguage(btn.dataset.langId));
    });
  }

  function renderSearchDropdown(query) {
    const dropdown = $("#lang-dropdown");
    const q = (query || "").trim().toLowerCase();
    const langs = state.catalog ? state.catalog.languages : [];

    let matches;
    if (!q) {
      matches = langs.slice(0, 25);
    } else {
      matches = langs
        .filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (l.glottocode && l.glottocode.toLowerCase().includes(q)) ||
            (l.iso6393 && l.iso6393.toLowerCase().includes(q)) ||
            (l.family && l.family.toLowerCase().includes(q))
        )
        .sort((a, b) => {
          const aExact = a.name.toLowerCase().startsWith(q) ? 0 : 1;
          const bExact = b.name.toLowerCase().startsWith(q) ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          if (a.tier !== b.tier) return a.tier === "uam_curated" ? -1 : 1;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 40);
    }

    if (matches.length === 0) {
      dropdown.innerHTML = '<div class="dropdown-item">No matching language found.</div>';
    } else {
      dropdown.innerHTML = matches
        .map((l) => {
          const badge =
            l.tier === "uam_curated"
              ? '<span class="badge badge-uam">UAM</span>'
              : '<span class="badge badge-phoible">PHOIBLE</span>';
          const meta = [l.glottocode, l.family, l.macroarea].filter(Boolean).join(" · ");
          return `<div class="dropdown-item" data-id="${l.id}">
            <div>
              <strong>${escapeHtml(l.name)}</strong>
              <div class="dropdown-meta">${escapeHtml(meta)} (${l.consonants}C / ${l.vowels}V)</div>
            </div>
            ${badge}
          </div>`;
        })
        .join("");

      dropdown.querySelectorAll(".dropdown-item[data-id]").forEach((el) => {
        el.addEventListener("click", () => {
          dropdown.classList.remove("open");
          selectLanguage(el.dataset.id);
        });
      });
    }
    dropdown.classList.add("open");
  }

  async function loadChunk(chunkKey) {
    if (!state.chunksCache[chunkKey]) {
      if (window.location.protocol === "file:") {
        window.__NAD_CHUNKS__ = window.__NAD_CHUNKS__ || {};
        if (!window.__NAD_CHUNKS__[chunkKey]) {
          await loadScript(`data/chunks/${chunkKey}.js`);
        }
        state.chunksCache[chunkKey] = window.__NAD_CHUNKS__[chunkKey];
      } else {
        try {
          const resp = await fetch(`data/chunks/${chunkKey}.json`);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          state.chunksCache[chunkKey] = await resp.json();
        } catch (_) {
          window.__NAD_CHUNKS__ = window.__NAD_CHUNKS__ || {};
          if (!window.__NAD_CHUNKS__[chunkKey]) {
            await loadScript(`data/chunks/${chunkKey}.js`);
          }
          state.chunksCache[chunkKey] = window.__NAD_CHUNKS__[chunkKey];
        }
      }
    }
    return state.chunksCache[chunkKey];
  }

  async function selectLanguage(langId) {
    const meta = state.catalog.languages.find((l) => l.id === langId);
    if (!meta) return;

    const chunk = await loadChunk(meta.chunk);
    const fullLang = chunk[langId];
    if (!fullLang) return;

    state.currentLang = fullLang;
    $("#lang-search").value = fullLang.name;

    // Highlight quick chip
    document.querySelectorAll("#uam-quick-chips .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.langId === langId);
    });

    // Configure available scales
    const scaleSel = $("#scale-select");
    const avail = fullLang.scales || Object.keys(fullLang.segments);
    scaleSel.innerHTML = avail
      .map((sc) => {
        const label =
          sc === "revised"
            ? "Revised NAD (17-pt MOA × 9-pt POA, vowel-specific)"
            : "Classic NAD (5-pt MOA × 5-pt POA, generic V)";
        return `<option value="${sc}">${label}</option>`;
      })
      .join("");
    state.currentScale = fullLang.defaultScale || avail[0];
    scaleSel.value = state.currentScale;

    resetWorkingSegments();
    renderProvenance();
    renderKeyboard();
    updateInputHint();
    if ($("#clusters-input").value.trim()) runCalculation();
  }

  function resetWorkingSegments() {
    const rawSegs = state.currentLang.segments[state.currentScale] || {};
    state.workingSegments = JSON.parse(JSON.stringify(rawSegs));
  }

  function renderProvenance() {
    const L = state.currentLang;
    const box = $("#provenance-box");
    const isUam = L.tier === "uam_curated";
    box.className = "provenance-box " + (isUam ? "" : "tier-phoible");

    $("#prov-name").textContent = L.name;
    const badge = $("#prov-badge");
    badge.className = "badge " + (isUam ? "badge-uam" : "badge-phoible");
    badge.textContent = isUam ? "UAM Curated Reference" : "PHOIBLE 2.0 Auto-Mapped";

    const links = [];
    if (L.glottocode) {
      links.push(
        `Glottocode: <a href="https://glottolog.org/resource/languoid/id/${escapeHtml(L.glottocode)}" target="_blank" rel="noopener">${escapeHtml(L.glottocode)}</a>`
      );
    }
    if (L.iso6393) links.push(`ISO 639-3: <code>${escapeHtml(L.iso6393)}</code>`);
    if (L.family) links.push(`Family: ${escapeHtml(L.family)}`);
    if (L.macroarea) links.push(`Area: ${escapeHtml(L.macroarea)}`);
    if (L.phoibleUrl) {
      links.push(
        `<a href="${escapeHtml(L.phoibleUrl)}" target="_blank" rel="noopener">PHOIBLE Inventory ${escapeHtml(L.primaryInventoryId)}</a>`
      );
    }
    $("#prov-meta-text").innerHTML = links.join(" · ");

    const cites = (L.sources || []).slice(0, 3).map((s) => escapeHtml(s.citation)).join(" | ");
    $("#prov-citation").innerHTML = `<strong>Source(s):</strong> ${cites || escapeHtml(L.citation)}`;
    $("#prov-notes").textContent = L.notes || "";
  }

  function updateInputHint() {
    const segs = state.workingSegments;
    const vowels = Object.keys(segs).filter((k) => segs[k].isVowel);
    const exV = vowels.includes("V") ? "V" : vowels[0] || "a";
    $("#input-hint").innerHTML =
      `Write one cluster per line. Available vowel marker(s): <code>${escapeHtml(vowels.slice(0, 8).join(", "))}${vowels.length > 8 ? "…" : ""}</code>. ` +
      `Example format: <code>kl${escapeHtml(exV)}</code> (initial), <code>${escapeHtml(exV)}st</code> (final), <code>${escapeHtml(exV)}nd${escapeHtml(exV)}</code> (medial).`;
  }

  /**
   * Dynamically render an authentic interactive MOA × POA articulatory table for ANY language.
   */
  function renderKeyboard() {
    const container = $("#keyboard-container");
    const segs = state.workingSegments;
    const isRevised = state.currentScale === "revised";
    const entries = Object.entries(segs);

    const consonants = entries.filter(([, s]) => !s.isVowel);
    const vowels = entries.filter(([, s]) => s.isVowel);

    $("#keyboard-title").textContent = `${state.currentLang.name} — ${
      isRevised ? "Revised NAD Matrix (MOA 1–17 × POA 1–9)" : "Classic NAD Matrix (MOA × POA)"
    } · ${consonants.length}C / ${vowels.length}V`;

    if (isRevised) {
      renderRevisedMatrix(container, entries);
    } else {
      renderClassicMatrix(container, consonants, vowels);
    }

    // Bind IPA button clicks -> insert at cursor
    container.querySelectorAll("button.ipa-btn").forEach((btn) => {
      btn.addEventListener("click", () => insertAtCursor($("#clusters-input"), btn.dataset.ipa));
    });

    // Bind live MOA / POA edits
    container.querySelectorAll("input.moa-col-edit").forEach((inp) => {
      inp.addEventListener("change", () => {
        const oldMoa = parseFloat(inp.dataset.origMoa);
        const newMoa = parseFloat(inp.value);
        if (Number.isNaN(newMoa)) return;
        Object.values(state.workingSegments).forEach((s) => {
          if (Math.abs(s.moa - oldMoa) < 1e-6) s.moa = newMoa;
        });
        inp.dataset.origMoa = String(newMoa);
        if ($("#clusters-input").value.trim()) runCalculation();
      });
    });

    container.querySelectorAll("input.poa-row-edit").forEach((inp) => {
      inp.addEventListener("change", () => {
        const oldPoa = parseFloat(inp.dataset.origPoa);
        const newPoa = parseFloat(inp.value);
        if (Number.isNaN(newPoa)) return;
        Object.values(state.workingSegments).forEach((s) => {
          if (Math.abs(s.poa - oldPoa) < 1e-6) s.poa = newPoa;
        });
        inp.dataset.origPoa = String(newPoa);
        if ($("#clusters-input").value.trim()) runCalculation();
      });
    });
  }

  function renderRevisedMatrix(container, entries) {
    // Collect active MOA columns (always show standard 17 columns if present or non-empty)
    const moaCols = REVISED_MOA_COLS;
    const poas = Array.from(new Set(entries.map(([, s]) => s.poa)))
      .filter((p) => p > 0)
      .sort((a, b) => a - b);

    const grid = {};
    entries.forEach(([sym, s]) => {
      const key = `${s.poa}|${s.moa}`;
      if (!grid[key]) grid[key] = [];
      grid[key].push({ sym, s });
    });

    let html = `<table class="ipa-table"><thead>
      <tr>
        <th class="group-obs" colspan="6">Obstruent (son=0)</th>
        <th class="group-son" colspan="6">Sonorant (son=1)</th>
        <th class="group-vow" colspan="5">Vowel (son=1)</th>
        <th rowspan="2">POA</th>
        <th rowspan="2">Place</th>
      </tr>
      <tr>`;
    moaCols.forEach((c) => {
      const lbl = c.sub ? `${c.sub} ${c.label}` : c.label;
      html += `<th class="group-${c.group}">${lbl}</th>`;
    });
    html += `</tr><tr>`;
    moaCols.forEach((c) => {
      html += `<td><input class="num-edit moa-col-edit" type="number" step="0.1" value="${c.moa}" data-orig-moa="${c.moa}" title="Edit MOA value for this column"/></td>`;
    });
    html += `<td colspan="2" style="font-size:0.72rem;color:#667085;">MOA ↓ / POA →</td></tr></thead><tbody>`;

    poas.forEach((poa) => {
      html += `<tr>`;
      moaCols.forEach((c) => {
        const items = grid[`${poa}|${c.moa}`] || [];
        if (items.length === 0) {
          html += `<td class="empty-cell"></td>`;
        } else {
          const btns = items
            .map(
              ({ sym, s }) =>
                `<button type="button" class="ipa-btn ${s.isVowel ? "vowel-btn" : ""}" data-ipa="${escapeHtml(sym)}" title="${escapeHtml(sym)} (MOA=${s.moa}, POA=${s.poa}, son=${s.son})">${escapeHtml(sym)}</button>`
            )
            .join("");
          html += `<td>${btns}</td>`;
        }
      });
      const plabel = REVISED_POA_LABELS[poa] || `POA ${poa}`;
      html += `<td><input class="num-edit poa-row-edit" type="number" step="0.1" value="${poa}" data-orig-poa="${poa}" title="Edit POA value for this row"/></td>`;
      html += `<th class="poa-label">${escapeHtml(plabel)}</th></tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
  }

  function renderClassicMatrix(container, consonants, vowels) {
    const moas = Array.from(new Set(consonants.map(([, s]) => s.moa))).sort((a, b) => b - a);
    const poas = Array.from(new Set(consonants.map(([, s]) => s.poa))).sort((a, b) => a - b);

    const moaLabel = (m) => {
      if (m >= 5) return "Stop";
      if (m >= 4.4) return "Affr";
      if (m >= 3.8) return "Fric";
      if (m >= 2.9) return "Nasal";
      if (m >= 2.4) return "Lateral";
      if (m >= 1.8) return "Rhotic";
      if (m >= 0.9) return "Glide";
      return "Syll.Son";
    };

    const grid = {};
    consonants.forEach(([sym, s]) => {
      const key = `${s.poa}|${s.moa}`;
      if (!grid[key]) grid[key] = [];
      grid[key].push({ sym, s });
    });

    const vowelBtns = vowels
      .map(
        ([sym, s]) =>
          `<button type="button" class="ipa-btn vowel-btn" data-ipa="${escapeHtml(sym)}" title="Vowel ${escapeHtml(sym)} (MOA=${s.moa}, POA=${s.poa})">${escapeHtml(sym)}</button>`
      )
      .join("");

    let html = `<table class="ipa-table"><thead><tr>`;
    moas.forEach((m) => {
      const grp = m >= 4 ? "obs" : "son";
      html += `<th class="group-${grp}">${moaLabel(m)}</th>`;
    });
    html += `<th class="group-vow" colspan="2">Vowel: ${vowelBtns}</th></tr><tr>`;
    moas.forEach((m) => {
      html += `<td><input class="num-edit moa-col-edit" type="number" step="0.1" value="${m}" data-orig-moa="${m}"/></td>`;
    });
    html += `<th>POA</th><th>Place</th></tr></thead><tbody>`;

    poas.forEach((poa) => {
      html += `<tr>`;
      moas.forEach((m) => {
        const items = grid[`${poa}|${m}`] || [];
        if (items.length === 0) {
          html += `<td class="empty-cell"></td>`;
        } else {
          const btns = items
            .map(
              ({ sym, s }) =>
                `<button type="button" class="ipa-btn" data-ipa="${escapeHtml(sym)}" title="${escapeHtml(sym)} (MOA=${s.moa}, POA=${s.poa}, son=${s.son})">${escapeHtml(sym)}</button>`
            )
            .join("");
          html += `<td>${btns}</td>`;
        }
      });
      const plabel = CLASSIC_POA_LABELS[poa] || `POA ${poa}`;
      html += `<td><input class="num-edit poa-row-edit" type="number" step="0.1" value="${poa}" data-orig-poa="${poa}"/></td>`;
      html += `<th class="poa-label">${escapeHtml(plabel)}</th></tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
  }

  function insertAtCursor(textarea, text) {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + text.length;
  }

  function loadExampleClusters() {
    const segs = state.workingSegments;
    const vowels = Object.keys(segs).filter((k) => segs[k].isVowel);
    const v = vowels.includes("V") ? "V" : vowels.includes("a") ? "a" : vowels[0] || "V";

    const id = state.currentLang ? state.currentLang.id : "";
    let examples;
    if (id === "uam_pl-new" || id === "uam_pl") {
      examples = [`kl${v}`, `pr${v}`, `st${v}`, `${v}st`, `${v}nd${v}`, `str${v}`, `t͡ʂt${v}`, `${v}kst${v}`];
    } else if (id === "uam_slov") {
      examples = ["klV", "tsV", "dzV", "Vst", "VndV", "strV", "vl̩V"];
    } else if (id === "uam_eng-new" || id === "uam_eng") {
      examples = [`kl${v}`, `st${v}`, `pɹ${v}`, `${v}st`, `${v}nd${v}`, `stɹ${v}`, `${v}kst`, `${v}nstr${v}`];
    } else {
      // Auto-construct realistic examples from this language's own inventory!
      const stops = Object.keys(segs).filter((k) => !segs[k].isVowel && segs[k].son === 0);
      const sons = Object.keys(segs).filter((k) => !segs[k].isVowel && segs[k].son === 1);
      const c1 = stops[0] || Object.keys(segs)[0];
      const c2 = sons[0] || stops[1] || c1;
      const c3 = stops[1] || stops[0];
      examples = [`${c1}${c2}${v}`, `${c2}${c1}${v}`, `${v}${c2}${c1}`, `${v}${c2}${c1}${v}`, `${c3}${c1}${c2}${v}`];
    }
    $("#clusters-input").value = examples.join("\n");
    runCalculation();
  }

  function runCalculation() {
    if (!state.currentLang) return;
    const lines = $("#clusters-input")
      .value.split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const includeSonority = $("#include-sonority").checked;
    const aliases = state.currentLang.aliases || {};

    const results = lines.map((line) =>
      window.NADEngine.evaluateCluster(line, state.workingSegments, {
        includeSonority,
        aliases,
      })
    );
    state.lastResults = results;
    renderResults(results);
  }

  function renderResults(results) {
    const tbody = $("#results-tbody");
    const summary = $("#results-summary");

    if (results.length === 0) {
      summary.innerHTML = "";
      tbody.innerHTML =
        '<tr><td colspan="10" style="text-align:center;color:#667085;padding:24px;">No clusters entered.</td></tr>';
      return;
    }

    const valid = results.filter((r) => r.ok);
    const prefCount = valid.filter((r) => r.preferred).length;
    const disprefCount = valid.length - prefCount;
    const prods = valid.map((r) => r.nadProduct).filter((p) => p !== null);
    const meanProd = prods.length ? (prods.reduce((a, b) => a + b, 0) / prods.length).toFixed(2) : "—";

    summary.innerHTML = `
      <span class="badge badge-uam">Evaluated: ${results.length}</span>
      <span class="badge badge-yes">Preferred: ${prefCount} (${valid.length ? Math.round((100 * prefCount) / valid.length) : 0}%)</span>
      <span class="badge badge-no">Dispreferred: ${disprefCount}</span>
      ${results.length - valid.length > 0 ? `<span class="badge badge-warn">Errors: ${results.length - valid.length}</span>` : ""}
      <span class="dropdown-meta">Mean NAD product: <strong>${meanProd}</strong></span>
    `;

    const f = window.NADEngine.fmt;
    tbody.innerHTML = results
      .map((r) => {
        const cls = !r.ok ? "row-err" : r.preferred ? "row-pref" : "row-dispref";
        const prefBadge = !r.ok
          ? '<span class="badge badge-warn">Error</span>'
          : r.preferred
          ? '<span class="badge badge-yes">Yes</span>'
          : '<span class="badge badge-no">No</span>';
        return `<tr class="${cls}">
          <td class="ipa-cell">${escapeHtml(r.input)}</td>
          <td class="mono-cell">${escapeHtml(r.tokens.join(" · ") || "—")}</td>
          <td><strong>${escapeHtml(r.cvStructure)}</strong></td>
          <td class="mono-cell">${f(r.nadVC)}</td>
          <td class="mono-cell">${f(r.nadC1C2)}</td>
          <td class="mono-cell">${f(r.nadC2C3)}</td>
          <td class="mono-cell">${f(r.nadCV)}</td>
          <td class="mono-cell"><strong>${f(r.nadProduct)}</strong></td>
          <td>${prefBadge}</td>
          <td class="cond-cell">${escapeHtml(r.condition || "—")}</td>
        </tr>`;
      })
      .join("");
  }

  // ==================== CATALOG TAB ====================
  function populateCatalogFilters() {
    const areaSel = $("#cat-macroarea");
    state.catalog.macroareas.forEach((m) => {
      areaSel.innerHTML += `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`;
    });

    const famSel = $("#cat-family");
    state.catalog.families.forEach((f) => {
      famSel.innerHTML += `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`;
    });
  }

  function renderCatalogTable() {
    const q = ($("#cat-search").value || "").trim().toLowerCase();
    const tier = $("#cat-tier").value;
    const area = $("#cat-macroarea").value;
    const fam = $("#cat-family").value;

    const filtered = state.catalog.languages.filter((l) => {
      if (tier && l.tier !== tier) return false;
      if (area && l.macroarea !== area) return false;
      if (fam && l.family !== fam) return false;
      if (q) {
        return (
          l.name.toLowerCase().includes(q) ||
          (l.glottocode && l.glottocode.toLowerCase().includes(q)) ||
          (l.iso6393 && l.iso6393.toLowerCase().includes(q)) ||
          (l.family && l.family.toLowerCase().includes(q))
        );
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / state.catalogPerPage));
    if (state.catalogPage > totalPages) state.catalogPage = 1;
    const start = (state.catalogPage - 1) * state.catalogPerPage;
    const slice = filtered.slice(start, start + state.catalogPerPage);

    $("#catalog-showing-count").textContent = `Showing ${start + 1}–${Math.min(
      start + slice.length,
      filtered.length
    )} of ${filtered.length.toLocaleString()} languages`;

    const tbody = $("#catalog-tbody");
    tbody.innerHTML = slice
      .map((l) => {
        const badge =
          l.tier === "uam_curated"
            ? '<span class="badge badge-uam">UAM Curated</span>'
            : `<span class="badge badge-phoible">${escapeHtml(l.sourceDb)}</span>`;
        return `<tr>
          <td><strong>${escapeHtml(l.name)}</strong></td>
          <td class="mono-cell">${
            l.glottocode
              ? `<a href="https://glottolog.org/resource/languoid/id/${escapeHtml(l.glottocode)}" target="_blank" rel="noopener">${escapeHtml(l.glottocode)}</a>`
              : "—"
          }</td>
          <td class="mono-cell">${escapeHtml(l.iso6393 || "—")}</td>
          <td>${escapeHtml(l.family)}</td>
          <td>${escapeHtml(l.macroarea)}</td>
          <td class="mono-cell">${l.consonants}C / ${l.vowels}V</td>
          <td>${badge}</td>
          <td><button type="button" class="btn btn-sm btn-primary open-in-calc" data-id="${l.id}">Open</button></td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".open-in-calc").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await selectLanguage(btn.dataset.id);
        document.querySelector('.nav-tab[data-tab="calculator"]').click();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    // Pagination buttons
    const pag = $("#catalog-pagination");
    pag.innerHTML = `
      <button class="btn btn-sm" id="pag-prev" ${state.catalogPage <= 1 ? "disabled" : ""}>← Previous</button>
      <span class="dropdown-meta" style="padding:6px 10px;">Page ${state.catalogPage} of ${totalPages}</span>
      <button class="btn btn-sm" id="pag-next" ${state.catalogPage >= totalPages ? "disabled" : ""}>Next →</button>
    `;
    $("#pag-prev").addEventListener("click", () => {
      if (state.catalogPage > 1) {
        state.catalogPage--;
        renderCatalogTable();
      }
    });
    $("#pag-next").addEventListener("click", () => {
      if (state.catalogPage < totalPages) {
        state.catalogPage++;
        renderCatalogTable();
      }
    });
  }

  // ==================== EXPORTS ====================
  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportResultsCSV() {
    if (!state.lastResults.length) return;
    const header = [
      "Language",
      "Glottocode",
      "Scale",
      "IncludeSonority",
      "IPA_Cluster",
      "Tokens",
      "CV_Structure",
      "NAD_VC",
      "NAD_C1C2",
      "NAD_C2C3",
      "NAD_CV",
      "NAD_Product",
      "Preferred",
      "Condition",
    ];
    const incSon = $("#include-sonority").checked;
    const rows = state.lastResults.map((r) => [
      state.currentLang.name,
      state.currentLang.glottocode || "",
      state.currentScale,
      incSon,
      r.input,
      r.tokens.join(" "),
      r.cvStructure,
      r.nadVC ?? "",
      r.nadC1C2 ?? "",
      r.nadC2C3 ?? "",
      r.nadCV ?? "",
      r.nadProduct ?? "",
      r.ok ? (r.preferred ? "Yes" : "No") : "Error",
      r.condition || "",
    ]);
    const csv =
      "\uFEFF" +
      [header, ...rows]
        .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");
    downloadBlob(csv, `nad_results_${state.currentLang.id}_${state.currentScale}.csv`, "text/csv;charset=utf-8");
  }

  function exportResultsJSON() {
    if (!state.lastResults.length) return;
    const payload = {
      tool: "NAD_AccStack v1.0",
      language: state.currentLang.name,
      glottocode: state.currentLang.glottocode,
      scale: state.currentScale,
      includeSonority: $("#include-sonority").checked,
      citation: state.currentLang.citation,
      results: state.lastResults,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `nad_results_${state.currentLang.id}_${state.currentScale}.json`,
      "application/json;charset=utf-8"
    );
  }

  function exportCurrentProfileJSON() {
    if (!state.currentLang) return;
    const payload = {
      id: state.currentLang.id,
      name: state.currentLang.name,
      glottocode: state.currentLang.glottocode,
      scale: state.currentScale,
      citation: state.currentLang.citation,
      segments: state.workingSegments,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `nad_profile_${state.currentLang.id}_${state.currentScale}.json`,
      "application/json;charset=utf-8"
    );
  }

  document.addEventListener("DOMContentLoaded", init);
})();
