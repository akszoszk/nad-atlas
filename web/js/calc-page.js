/**
 * NAD Atlas — Clean Calculator Page Controller
 * Supports:
 * - Scrollable <select> with optional quick filter + ?lang=<id> routing from World Map
 * - Optional (Mor)phonotactic status tagging (Phonotactic / Morphonotactic / Both)
 *   via inline per-row selector OR input shorthand ([P], [M], [B], '+' boundary, or CSV tag)
 * - Dziubalska-Kołaczyk's Preferability Index (NAD Product + Scalar Rank) & Detailed MOA/POA/S/O Indices
 */
(function () {
  "use strict";

  const state = {
    catalog: null,
    chunksCache: {},
    currentLang: null,
    currentScale: "classic",
    workingSegments: {},
    lastResults: [],
    morphTagsByIndex: {}, // preserves user's manual row-level status choices across re-renders
  };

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
    1: "Bilabial", 2: "Labio-dental", 3: "Dental", 3.5: "Labial-palatal",
    4: "Alveolar / Lab-vel", 5: "Post-alveolar", 6: "Palatal",
    7: "Velar", 8: "Radical / Uvular", 9: "Glottal",
  };

  const CLASSIC_POA_LABELS = {
    1: "Bilabial", 1.5: "Labio-dental", 2: "Alveolar / Dental",
    2.25: "Labial-velar", 2.3: "Retroflex / Alveolar", 2.5: "Post-alveolar",
    2.6: "Alveolo-palatal", 3: "Palatal", 3.5: "Velar", 4: "Radical / Uvular", 5: "Glottal",
  };

  const $ = (sel) => document.querySelector(sel);

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load " + src));
      document.head.appendChild(s);
    });
  }

  async function loadCatalog() {
    if (!window.__NAD_CATALOG__) await loadScript("data/catalog.js");
    return window.__NAD_CATALOG__;
  }

  async function loadChunk(chunkKey) {
    if (!state.chunksCache[chunkKey]) {
      window.__NAD_CHUNKS__ = window.__NAD_CHUNKS__ || {};
      if (!window.__NAD_CHUNKS__[chunkKey]) await loadScript(`data/chunks/${chunkKey}.js`);
      state.chunksCache[chunkKey] = window.__NAD_CHUNKS__[chunkKey];
    }
    return state.chunksCache[chunkKey];
  }

  /**
   * Parse optional (mor)phonotactic annotation from a single input line.
   * Supports:
   *   - "klV [P]" / "klV, phonotactic" / "klV\tP"  -> status = "phonotactic"
   *   - "Vst [M]" / "s+trV" / "Vst, morphonotactic" -> status = "morphonotactic" (strips '+' before NAD calc)
   *   - "Vst [B]" / "Vst, both"                    -> status = "both"
   */
  function parseClusterLine(rawLine) {
    let text = rawLine.trim();
    let status = "";
    let rawDisplay = text;

    // Bracket tag: [P], [M], [B]
    const br = text.match(/\s*\[(p|m|b|phonotactic|morphonotactic|both)\]\s*$/i);
    if (br) {
      const code = br[1].toLowerCase();
      status = code.startsWith("p") ? "phonotactic" : code.startsWith("m") ? "morphonotactic" : "both";
      text = text.slice(0, br.index).trim();
    } else if (/[,;\t]/.test(text)) {
      const parts = text.split(/[,;\t]+/).map((s) => s.trim());
      if (parts.length >= 2) {
        const tag = parts[1].toLowerCase();
        if (tag === "p" || tag.startsWith("phono")) status = "phonotactic";
        else if (tag === "m" || tag.startsWith("morph")) status = "morphonotactic";
        else if (tag === "b" || tag === "both" || tag.includes("both")) status = "both";
        if (status) text = parts[0];
      }
    }

    // Morpheme boundary '+' inside cluster automatically marks morphonotactic if not explicitly tagged
    if (text.includes("+")) {
      if (!status) status = "morphonotactic";
      rawDisplay = text;
      text = text.replace(/\+/g, "");
    } else {
      rawDisplay = text;
    }

    return { clusterForCalc: text, displayCluster: rawDisplay, parsedStatus: status };
  }

  function populateLanguageSelect(filterText, keepId) {
    const sel = $("#lang-select");
    const q = (filterText || "").trim().toLowerCase();
    const langs = state.catalog.languages.filter((l) => {
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        (l.glottocode && l.glottocode.toLowerCase().includes(q)) ||
        (l.iso6393 && l.iso6393.toLowerCase().includes(q)) ||
        (l.macroarea && l.macroarea.toLowerCase().includes(q)) ||
        (l.family && l.family.toLowerCase().includes(q))
      );
    });

    const uam = langs.filter((l) => l.tier === "uam_curated");
    const phoible = langs.filter((l) => l.tier !== "uam_curated");

    sel.innerHTML = "";
    if (uam.length) {
      const grp = document.createElement("optgroup");
      grp.label = `★ UAM Curated Reference (${uam.length})`;
      uam.forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l.id;
        opt.textContent = l.name;
        grp.appendChild(opt);
      });
      sel.appendChild(grp);
    }
    if (phoible.length) {
      const grp = document.createElement("optgroup");
      grp.label = `World Languages — PHOIBLE 2.0 (${phoible.length})`;
      phoible.forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l.id;
        opt.textContent = `${l.name} (${l.macroarea} · ${l.glottocode})`;
        grp.appendChild(opt);
      });
      sel.appendChild(grp);
    }
    if (!uam.length && !phoible.length) {
      sel.innerHTML = '<option value="">No matching languages</option>';
      return;
    }

    if (keepId && langs.some((l) => l.id === keepId)) sel.value = keepId;
    else if (langs.length > 0 && q) sel.value = langs[0].id;
  }

  function syncScaleToggleButtons() {
    const avail = (state.currentLang && state.currentLang.scales) || ["classic"];
    const btnCls = $("#btn-scale-classic");
    const btnRev = $("#btn-scale-revised");
    if (!btnCls || !btnRev) return;

    const hasClassic = avail.includes("classic");
    const hasRevised = avail.includes("revised");
    btnCls.disabled = !hasClassic;
    btnRev.disabled = !hasRevised;
    btnRev.title = hasRevised
      ? "Revised NAD (2019+): 17×9 scale with individual vowels"
      : "This UAM curated profile only has a Basic (no vowels) table — choose the PHOIBLE version of this language for Extended vowel-specific NAD";

    btnCls.classList.toggle("active", state.currentScale === "classic");
    btnRev.classList.toggle("active", state.currentScale === "revised");
  }

  async function selectLanguage(langId) {
    const meta = state.catalog.languages.find((l) => l.id === langId);
    if (!meta) return;

    const chunk = await loadChunk(meta.chunk);
    const full = chunk[langId];
    if (!full) return;

    state.currentLang = full;
    if ($("#lang-select").value !== langId) $("#lang-select").value = langId;

    const avail = full.scales || Object.keys(full.segments);
    // Keep user's current scale choice if supported, otherwise default to Basic/Classic (without vowels)
    if (!avail.includes(state.currentScale)) {
      state.currentScale = avail.includes("classic") ? "classic" : avail[0];
    }
    syncScaleToggleButtons();

    resetWorkingSegments();
    renderProvenance();
    renderKeyboard();
    updateInputHint();
    if ($("#clusters-input").value.trim()) runCalculation();
  }

  function resetWorkingSegments() {
    state.workingSegments = JSON.parse(
      JSON.stringify(state.currentLang.segments[state.currentScale] || {})
    );
  }

  function renderProvenance() {
    const L = state.currentLang;
    const isUam = L.tier === "uam_curated";
    const badge = $("#prov-badge");
    badge.className = "badge " + (isUam ? "badge-uam" : "badge-phoible");
    badge.textContent = isUam ? "UAM Curated" : L.sourceDb;
    $("#prov-name").textContent = L.name;

    const parts = [];
    if (L.glottocode) {
      parts.push(`<a href="https://glottolog.org/resource/languoid/id/${esc(L.glottocode)}" target="_blank" rel="noopener">${esc(L.glottocode)} ↗</a>`);
    }
    if (L.family) parts.push(esc(L.family));
    if (L.macroarea) parts.push(esc(L.macroarea));
    if (L.phoibleUrl) {
      parts.push(`<a href="${esc(L.phoibleUrl)}" target="_blank" rel="noopener">PHOIBLE ${esc(L.primaryInventoryId)}</a>`);
    }
    $("#prov-meta").innerHTML = parts.join(" · ");
    $("#prov-cite").textContent = L.citation || "";
    $("#prov-cite").title = L.citation || "";
  }

  function updateInputHint() {
    const vowels = Object.keys(state.workingSegments).filter((k) => state.workingSegments[k].isVowel);
    const exV = vowels.includes("V") ? "V" : vowels[0] || "a";
    $("#input-hint").innerHTML =
      `One cluster per line. Vowel(s): <code>${esc(vowels.slice(0, 7).join(", "))}${vowels.length > 7 ? "…" : ""}</code> · ` +
      `e.g. <code>kl${esc(exV)}</code>, <code>${esc(exV)}st</code>, <code>${esc(exV)}nd${esc(exV)}</code>.`;
  }

  function renderKeyboard() {
    const container = $("#keyboard-container");
    const entries = Object.entries(state.workingSegments);
    const cons = entries.filter(([, s]) => !s.isVowel);
    const vows = entries.filter(([, s]) => s.isVowel);

    $("#keyboard-title").textContent = `IPA Matrix — ${cons.length} Consonants / ${vows.length} Vowels`;

    if (state.currentScale === "revised") {
      const poas = Array.from(new Set(entries.map(([, s]) => s.poa))).filter((p) => p > 0).sort((a, b) => a - b);
      const grid = {};
      entries.forEach(([sym, s]) => {
        const k = `${s.poa}|${s.moa}`;
        (grid[k] = grid[k] || []).push({ sym, s });
      });

      let html = `<table class="ipa-table"><thead>
        <tr>
          <th class="group-obs" colspan="6">Obstruent</th>
          <th class="group-son" colspan="6">Sonorant</th>
          <th class="group-vow" colspan="5">Vowel</th>
          <th rowspan="2">POA</th><th rowspan="2">Place</th>
        </tr><tr>`;
      REVISED_MOA_COLS.forEach((c) => {
        html += `<th class="group-${c.group}">${c.sub ? c.sub + " " + c.label : c.label}</th>`;
      });
      html += `</tr><tr>`;
      REVISED_MOA_COLS.forEach((c) => {
        html += `<td><input class="num-edit moa-col-edit" type="number" step="0.1" value="${c.moa}" data-orig-moa="${c.moa}"/></td>`;
      });
      html += `<td colspan="2" style="font-size:0.7rem;color:var(--muted);">MOA ↓ / POA →</td></tr></thead><tbody>`;

      poas.forEach((poa) => {
        html += `<tr>`;
        REVISED_MOA_COLS.forEach((c) => {
          const items = grid[`${poa}|${c.moa}`] || [];
          html += items.length
            ? `<td>${items.map(({ sym, s }) =>
                `<button type="button" class="ipa-btn ${s.isVowel ? "vowel-btn" : ""}" data-ipa="${esc(sym)}" title="${esc(sym)} (MOA=${s.moa}, POA=${s.poa})">${esc(sym)}</button>`
              ).join("")}</td>`
            : `<td class="empty-cell"></td>`;
        });
        html += `<td><input class="num-edit poa-row-edit" type="number" step="0.1" value="${poa}" data-orig-poa="${poa}"/></td>`;
        html += `<th class="poa-label">${esc(REVISED_POA_LABELS[poa] || "POA " + poa)}</th></tr>`;
      });
      container.innerHTML = html + `</tbody></table>`;
    } else {
      const moas = Array.from(new Set(cons.map(([, s]) => s.moa))).sort((a, b) => b - a);
      const poas = Array.from(new Set(cons.map(([, s]) => s.poa))).sort((a, b) => a - b);
      const moaLbl = (m) => m >= 5 ? "Stop" : m >= 4.4 ? "Affr" : m >= 3.8 ? "Fric" : m >= 2.9 ? "Nasal" : m >= 2.4 ? "Lateral" : m >= 1.8 ? "Rhotic" : m >= 0.9 ? "Glide" : "Syll";
      const grid = {};
      cons.forEach(([sym, s]) => {
        const k = `${s.poa}|${s.moa}`;
        (grid[k] = grid[k] || []).push({ sym, s });
      });
      const vBtns = vows.map(([sym]) => `<button type="button" class="ipa-btn vowel-btn" data-ipa="${esc(sym)}">${esc(sym)}</button>`).join("");

      let html = `<table class="ipa-table"><thead><tr>`;
      moas.forEach((m) => (html += `<th class="group-${m >= 4 ? "obs" : "son"}">${moaLbl(m)}</th>`));
      html += `<th class="group-vow" colspan="2">Vowel: ${vBtns}</th></tr><tr>`;
      moas.forEach((m) => (html += `<td><input class="num-edit moa-col-edit" type="number" step="0.1" value="${m}" data-orig-moa="${m}"/></td>`));
      html += `<th>POA</th><th>Place</th></tr></thead><tbody>`;
      poas.forEach((poa) => {
        html += `<tr>`;
        moas.forEach((m) => {
          const items = grid[`${poa}|${m}`] || [];
          html += items.length
            ? `<td>${items.map(({ sym, s }) =>
                `<button type="button" class="ipa-btn" data-ipa="${esc(sym)}" title="${esc(sym)} (MOA=${s.moa}, POA=${s.poa})">${esc(sym)}</button>`
              ).join("")}</td>`
            : `<td class="empty-cell"></td>`;
        });
        html += `<td><input class="num-edit poa-row-edit" type="number" step="0.1" value="${poa}" data-orig-poa="${poa}"/></td>`;
        html += `<th class="poa-label">${esc(CLASSIC_POA_LABELS[poa] || "POA " + poa)}</th></tr>`;
      });
      container.innerHTML = html + `</tbody></table>`;
    }

    container.querySelectorAll("button.ipa-btn").forEach((b) =>
      b.addEventListener("click", () => {
        const ta = $("#clusters-input");
        const s = ta.selectionStart ?? ta.value.length;
        const e = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, s) + b.dataset.ipa + ta.value.slice(e);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = s + b.dataset.ipa.length;
      })
    );

    container.querySelectorAll("input.moa-col-edit").forEach((inp) =>
      inp.addEventListener("change", () => {
        const o = parseFloat(inp.dataset.origMoa), n = parseFloat(inp.value);
        if (Number.isNaN(n)) return;
        Object.values(state.workingSegments).forEach((s) => { if (Math.abs(s.moa - o) < 1e-6) s.moa = n; });
        inp.dataset.origMoa = String(n);
        if ($("#clusters-input").value.trim()) runCalculation();
      })
    );

    container.querySelectorAll("input.poa-row-edit").forEach((inp) =>
      inp.addEventListener("change", () => {
        const o = parseFloat(inp.dataset.origPoa), n = parseFloat(inp.value);
        if (Number.isNaN(n)) return;
        Object.values(state.workingSegments).forEach((s) => { if (Math.abs(s.poa - o) < 1e-6) s.poa = n; });
        inp.dataset.origPoa = String(n);
        if ($("#clusters-input").value.trim()) runCalculation();
      })
    );
  }

  function loadExamples() {
    const segs = state.workingSegments;
    const vowels = Object.keys(segs).filter((k) => segs[k].isVowel);
    const v = vowels.includes("V") ? "V" : vowels.includes("a") ? "a" : vowels[0] || "V";
    const id = state.currentLang ? state.currentLang.id : "";
    const withMorph = $("#opt-morphonotactics").checked;
    let ex;
    if (id === "uam_pl-new" || id === "uam_pl") {
      ex = withMorph
        ? [`kl${v} [P]`, `pr${v} [P]`, `st${v} [B]`, `${v}st [B]`, `${v}nd${v} [P]`, `s+tr${v}`, `t͡ʂt${v} [M]`]
        : [`kl${v}`, `pr${v}`, `st${v}`, `${v}st`, `${v}nd${v}`, `str${v}`, `t͡ʂt${v}`];
    } else if (id === "uam_slov") {
      ex = ["klV", "tsrV", "dzvV", "vl̩V", "Vst", "VndV"];
    } else if (id === "uam_eng-new" || id === "uam_eng") {
      ex = withMorph
        ? [`kl${v} [P]`, `st${v} [P]`, `pɹ${v} [P]`, `${v}st [B]`, `${v}nd${v} [P]`, `stɹ${v} [P]`, `${v}k+st`]
        : [`kl${v}`, `st${v}`, `pɹ${v}`, `${v}st`, `${v}nd${v}`, `stɹ${v}`, `${v}kst`];
    } else {
      const obs = Object.keys(segs).filter((k) => !segs[k].isVowel && segs[k].son === 0);
      const son = Object.keys(segs).filter((k) => !segs[k].isVowel && segs[k].son === 1);
      const c1 = obs[0] || Object.keys(segs)[0], c2 = son[0] || obs[1] || c1, c3 = obs[1] || c1;
      ex = [`${c1}${c2}${v}`, `${c2}${c1}${v}`, `${v}${c2}${c1}`, `${v}${c2}${c1}${v}`, `${c3}${c1}${c2}${v}`];
    }
    state.morphTagsByIndex = {};
    $("#clusters-input").value = ex.join("\n");
    runCalculation();
  }

  function renderMorphSummary(results) {
    const el = $("#morph-summary");
    const showMorph = $("#opt-morphonotactics").checked;
    if (!showMorph || !results.length) {
      el.style.display = "none";
      el.innerHTML = "";
      return;
    }

    const groups = [
      { key: "phonotactic", label: "Phonotactic" },
      { key: "morphonotactic", label: "Morphonotactic" },
      { key: "both", label: "Both" },
    ];
    const parts = groups
      .map((g) => {
        const items = results.filter((r) => r.ok && r.morphStatus === g.key);
        if (!items.length) return "";
        const pref = items.filter((r) => r.preferred).length;
        const pct = Math.round((100 * pref) / items.length);
        const prods = items.map((r) => r.nadProduct).filter((p) => p !== null);
        const mean = prods.length ? (prods.reduce((a, b) => a + b, 0) / prods.length).toFixed(2) : "—";
        return `<span class="badge badge-uam">${g.label}: ${items.length} (${pct}% preferred · mean ${mean})</span>`;
      })
      .filter(Boolean);

    if (parts.length) {
      el.style.display = "flex";
      el.innerHTML = `<span class="dropdown-meta" style="font-weight:600;">By (Mor)phonotactic Status:</span> ` + parts.join(" ");
    } else {
      el.style.display = "flex";
      el.innerHTML = `<span class="dropdown-meta">Select <strong>Phonotactic</strong>, <strong>Morphonotactic</strong>, or <strong>Both</strong> in the Status column below (or tag lines with <code>[P]</code>, <code>[M]</code>, <code>[B]</code>, <code>+</code>) to compare group preferability.</span>`;
    }
  }

  function formatDetailIndices(d) {
    if (!d) return "—";
    const parts = [];
    if (d.vc) parts.push(`VC(${d.vc.moa}+${d.vc.poa}+${d.vc.so})`);
    if (d.c1c2) parts.push(`C1C2(${d.c1c2.moa}+${d.c1c2.poa}+${d.c1c2.so})`);
    if (d.c2c3) parts.push(`C2C3(${d.c2c3.moa}+${d.c2c3.poa}+${d.c2c3.so})`);
    if (d.cv) parts.push(`CV(${d.cv.moa}+${d.cv.poa}+${d.cv.so})`);
    return parts.join(" · ") || "—";
  }

  function renderResultsTable() {
    const res = state.lastResults;
    const showMorph = $("#opt-morphonotactics").checked;
    const showDetail = $("#opt-detailed-indices").checked;
    const sortByRank = $("#opt-sort-rank").checked;

    // Build dynamic header
    const thead = $("#results-thead");
    thead.innerHTML = `<tr>
      <th>IPA Cluster</th>
      ${showMorph ? "<th>(Mor)phonotactic Status</th>" : ""}
      <th>Tokens</th>
      <th>Structure</th>
      <th>NAD(VC)</th>
      <th>NAD(C1C2)</th>
      <th>NAD(C2C3)</th>
      <th>NAD(CV)</th>
      <th>NAD Product<br><span style="font-weight:400;font-size:0.68rem;">(Pref. Index)</span></th>
      ${showDetail ? "<th>Rank</th><th>MOA + POA + S/O Breakdown</th>" : ""}
      <th>Preferred?</th>
      <th>B&amp;B Condition</th>
    </tr>`;

    if (!res.length) {
      $("#results-summary").innerHTML = "";
      $("#morph-summary").style.display = "none";
      $("#results-tbody").innerHTML =
        '<tr><td colspan="13" style="text-align:center;color:var(--muted);padding:24px;">No clusters entered.</td></tr>';
      return;
    }

    const valid = res.filter((r) => r.ok);
    const pref = valid.filter((r) => r.preferred).length;
    const prods = valid.map((r) => r.nadProduct).filter((p) => p !== null);
    const mean = prods.length ? (prods.reduce((a, b) => a + b, 0) / prods.length).toFixed(2) : "—";
    const maxP = prods.length ? Math.max(...prods) : null;
    const minP = prods.length ? Math.min(...prods) : null;

    $("#results-summary").innerHTML = `
      <span class="badge badge-uam">Evaluated: ${res.length}</span>
      <span class="badge badge-yes">Preferred: ${pref} (${valid.length ? Math.round((100 * pref) / valid.length) : 0}%)</span>
      <span class="badge badge-no">Dispreferred: ${valid.length - pref}</span>
      <span class="dropdown-meta">Preferability Index (NAD product) — Mean: <strong>${mean}</strong>${maxP !== null ? ` · Range: <strong>${minP} … ${maxP}</strong>` : ""}</span>
    `;

    renderMorphSummary(res);

    const ordered = sortByRank
      ? [...res].sort((a, b) => {
          const av = a.nadProduct === null ? -9999 : a.nadProduct;
          const bv = b.nadProduct === null ? -9999 : b.nadProduct;
          return bv - av;
        })
      : res;

    const f = window.NADEngine.fmt;
    const tbody = $("#results-tbody");
    tbody.innerHTML = ordered
      .map((r) => {
        const cls = !r.ok ? "row-err" : r.preferred ? "row-pref" : "row-dispref";
        const b = !r.ok
          ? '<span class="badge badge-warn">Error</span>'
          : r.preferred
          ? '<span class="badge badge-yes">Yes</span>'
          : '<span class="badge badge-no">No</span>';

        const morphCell = showMorph
          ? `<td>
              <select class="morph-row-select" data-row-idx="${r._rowIdx}" style="padding:4px 6px;font-size:0.8rem;min-width:132px;">
                <option value="" ${!r.morphStatus ? "selected" : ""}>— Unspecified</option>
                <option value="phonotactic" ${r.morphStatus === "phonotactic" ? "selected" : ""}>Phonotactic</option>
                <option value="morphonotactic" ${r.morphStatus === "morphonotactic" ? "selected" : ""}>Morphonotactic</option>
                <option value="both" ${r.morphStatus === "both" ? "selected" : ""}>Both</option>
              </select>
            </td>`
          : "";

        const detailCells = showDetail
          ? `<td class="mono-cell"><strong>${r.prefRank !== null ? "#" + r.prefRank : "—"}</strong></td>
             <td class="cond-cell">${esc(formatDetailIndices(r.detail))}</td>`
          : "";

        return `<tr class="${cls}">
          <td class="ipa-cell">${esc(r.displayCluster || r.input)}</td>
          ${morphCell}
          <td class="mono-cell">${esc(r.tokens.join(" · ") || "—")}</td>
          <td><strong>${esc(r.cvStructure)}</strong></td>
          <td class="mono-cell">${f(r.nadVC)}</td>
          <td class="mono-cell">${f(r.nadC1C2)}</td>
          <td class="mono-cell">${f(r.nadC2C3)}</td>
          <td class="mono-cell">${f(r.nadCV)}</td>
          <td class="mono-cell"><strong>${f(r.nadProduct)}</strong></td>
          ${detailCells}
          <td>${b}</td>
          <td class="cond-cell">${esc(r.condition || "—")}</td>
        </tr>`;
      })
      .join("");

    // Bind inline row-level (mor)phonotactic status changes
    tbody.querySelectorAll("select.morph-row-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const idx = Number(sel.dataset.rowIdx);
        state.morphTagsByIndex[idx] = sel.value;
        const target = state.lastResults.find((x) => x._rowIdx === idx);
        if (target) target.morphStatus = sel.value;
        renderMorphSummary(state.lastResults);
      });
    });
  }

  function runCalculation() {
    if (!state.currentLang) return;
    const lines = $("#clusters-input").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const incSon = $("#include-sonority").checked;

    let anyAutoTagged = false;
    const res = lines.map((line, idx) => {
      const parsed = parseClusterLine(line);
      if (parsed.parsedStatus) anyAutoTagged = true;
      const evaluated = window.NADEngine.evaluateCluster(parsed.clusterForCalc, state.workingSegments, {
        includeSonority: incSon,
        aliases: state.currentLang.aliases || {},
      });
      evaluated._rowIdx = idx;
      evaluated.displayCluster = parsed.displayCluster;
      evaluated.morphStatus = parsed.parsedStatus || state.morphTagsByIndex[idx] || "";
      return evaluated;
    });

    if (anyAutoTagged && !$("#opt-morphonotactics").checked) {
      $("#opt-morphonotactics").checked = true;
    }

    window.NADEngine.assignPreferabilityRanks(res);
    state.lastResults = res;
    renderResultsTable();
  }

  function download(content, name, mime) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function init() {
    state.catalog = await loadCatalog();
    const params = new URLSearchParams(window.location.search);
    let initialId = params.get("lang") || "uam_eng";
    if (initialId === "uam_eng-new") initialId = "uam_eng";
    if (initialId === "uam_pl-new") initialId = "uam_pl";
    const validInitial = state.catalog.languages.some((l) => l.id === initialId) ? initialId : "uam_eng";

    populateLanguageSelect("", validInitial);
    await selectLanguage(validInitial);
    renderResultsTable();

    $("#lang-select").addEventListener("change", (e) => {
      if (e.target.value) selectLanguage(e.target.value);
    });

    $("#lang-filter").addEventListener("input", (e) => {
      populateLanguageSelect(e.target.value, state.currentLang ? state.currentLang.id : "");
      const selVal = $("#lang-select").value;
      if (selVal && state.currentLang && selVal !== state.currentLang.id) selectLanguage(selVal);
    });

    // Basic (no vowels, V) <-> Extended (with vowels, 17x9) toggle buttons
    ["#btn-scale-classic", "#btn-scale-revised"].forEach((sel) => {
      const btn = $(sel);
      if (!btn) return;
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const nextScale = btn.dataset.scale;
        if (nextScale === state.currentScale) return;
        state.currentScale = nextScale;
        syncScaleToggleButtons();
        resetWorkingSegments();
        renderKeyboard();
        updateInputHint();
        if ($("#clusters-input").value.trim()) runCalculation();
      });
    });

    $("#include-sonority").addEventListener("change", () => {
      if ($("#clusters-input").value.trim()) runCalculation();
    });

    ["#opt-morphonotactics", "#opt-detailed-indices", "#opt-sort-rank"].forEach((sel) => {
      $(sel).addEventListener("change", () => renderResultsTable());
    });

    $("#btn-calculate").addEventListener("click", () => {
      runCalculation();
      if (state.currentLang && window.goatcounter && typeof window.goatcounter.count === "function") {
        window.goatcounter.count({
          path: `/nad-atlas/event/calc/${state.currentLang.id}/${state.currentScale}`,
          title: `Calc: ${state.currentLang.name} (${state.currentScale})`,
          event: true,
        });
      }
    });
    $("#btn-examples").addEventListener("click", loadExamples);
    $("#btn-clear-input").addEventListener("click", () => {
      state.morphTagsByIndex = {};
      $("#clusters-input").value = "";
      $("#clusters-input").focus();
    });
    $("#btn-clear-results").addEventListener("click", () => {
      state.lastResults = [];
      state.morphTagsByIndex = {};
      renderResultsTable();
    });
    $("#btn-reset-values").addEventListener("click", () => {
      resetWorkingSegments();
      renderKeyboard();
      if ($("#clusters-input").value.trim()) runCalculation();
    });
    $("#btn-export-profile").addEventListener("click", () => {
      download(
        JSON.stringify({ id: state.currentLang.id, name: state.currentLang.name, scale: state.currentScale, segments: state.workingSegments }, null, 2),
        `nad_profile_${state.currentLang.id}.json`,
        "application/json"
      );
    });
    $("#btn-export-csv").addEventListener("click", () => {
      if (!state.lastResults.length) return;
      const head = [
        "Language", "Glottocode", "Scale", "Cluster", "Morphonotactic_Status", "Tokens", "Structure",
        "NAD_VC", "NAD_C1C2", "NAD_C2C3", "NAD_CV", "NAD_Product_PrefIndex", "Preferability_Rank",
        "MOA_C1C2", "POA_C1C2", "SO_C1C2", "MOA_CV", "POA_CV", "SO_CV",
        "Preferred", "Condition",
      ];
      const rows = state.lastResults.map((r) => [
        state.currentLang.name, state.currentLang.glottocode || "", state.currentScale,
        r.displayCluster || r.input, r.morphStatus || "", r.tokens.join(" "), r.cvStructure,
        r.nadVC ?? "", r.nadC1C2 ?? "", r.nadC2C3 ?? "", r.nadCV ?? "",
        r.nadProduct ?? "", r.prefRank ?? "",
        r.detail?.c1c2?.moa ?? "", r.detail?.c1c2?.poa ?? "", r.detail?.c1c2?.so ?? "",
        r.detail?.cv?.moa ?? "", r.detail?.cv?.poa ?? "", r.detail?.cv?.so ?? "",
        r.ok ? (r.preferred ? "Yes" : "No") : "Error", r.condition || "",
      ]);
      const csv = "\uFEFF" + [head, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
      download(csv, `nad_${state.currentLang.id}_${state.currentScale}.csv`, "text/csv;charset=utf-8");
    });
    $("#btn-export-json").addEventListener("click", () => {
      if (!state.lastResults.length) return;
      download(
        JSON.stringify({ tool: "NAD Atlas", language: state.currentLang.name, scale: state.currentScale, results: state.lastResults }, null, 2),
        `nad_${state.currentLang.id}.json`,
        "application/json"
      );
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
