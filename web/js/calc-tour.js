/**
 * NAD Atlas — Interactive Spotlight Guided Tour for the NAD Calculator
 * Zero-dependency walkthrough highlighting each key workflow step with
 * dimmed backdrop, glowing focus ring, keyboard support, and auto-open drawers.
 */
(function () {
  "use strict";

  const STEPS = [
    {
      target: "#tour-lang-picker",
      title: "1. Choose Any of 2,186 Languages",
      body:
        "Start with one of <strong>11 AMU Curated reference profiles</strong> (English, Polish, Slovak, German, etc.) or explore <strong>2,175 world languages</strong> from PHOIBLE 2.0. Type in the compact <em>Filter</em> box to search by language name, family, region, or Glottocode.",
    },
    {
      target: "#tour-scale-toggle",
      title: "2. Toggle Basic vs. Extended NAD",
      body:
        "The calculator starts in <strong>Basic NAD</strong> (without vowels — uses generic <code>V</code>, 5×5 scale). Click <strong>Extended (with vowels)</strong> anytime to switch to Revised NAD (17×9 scale with individual vowels).",
    },
    {
      target: "#tour-input-card",
      title: "3. Enter Clusters — or Extract from Full IPA Words",
      body:
        "Type consonant clusters directly (<code>klV</code>, <code>Vst</code>, <code>VndV</code>) or click <strong>Examples</strong>. Want to analyze real words? Switch to the <strong>Extract from IPA Words</strong> tab to paste full IPA words and extract all clusters &amp; frequencies automatically.",
    },
    {
      target: "#tour-ipa-card",
      title: "4. Interactive IPA Matrix & Live MOA/POA Editing",
      body:
        "Click any IPA symbol to insert it into your input box. You can also edit <strong>MOA</strong> (top row) or <strong>POA</strong> (right column) values inline to test alternative phonetic classifications and export your customized table.",
    },
    {
      target: "#advanced-options-panel",
      fallbackTarget: "#tour-advanced-wrap",
      title: "5. Optional Research Modules (Progressive Disclosure)",
      body:
        "Advanced options stay neatly tucked away until you need them. Open <strong>Research Options</strong> anytime to toggle S/O sonority, tag clusters as <em>Phonotactic / Morphonotactic / Both</em>, view <em>Preferability Rank</em> &amp; <em>MOA/POA/S/O breakdowns</em>, or sort by Preferability Index.",
      onEnter() {
        const panel = document.getElementById("advanced-options-panel");
        const btn = document.getElementById("btn-advanced-options");
        if (panel && panel.style.display === "none") {
          panel.dataset.openedByTour = "1";
          panel.style.display = "flex";
          if (btn) btn.setAttribute("aria-expanded", "true");
        }
      },
      onLeave() {
        const panel = document.getElementById("advanced-options-panel");
        const btn = document.getElementById("btn-advanced-options");
        if (panel && panel.dataset.openedByTour === "1") {
          delete panel.dataset.openedByTour;
          panel.style.display = "none";
          if (btn) btn.setAttribute("aria-expanded", "false");
        }
      },
    },
    {
      target: "#tour-results-card",
      title: "6. Results, Preferability Index & Export",
      body:
        "See every cluster's pairwise distances, B&amp;B well-formedness verdict (<strong>Preferred: Yes / No</strong>), and continuous <strong>Preferability Index (NAD Product)</strong>. Download the complete table anytime as Excel-ready <strong>CSV</strong> or <strong>JSON</strong>.",
    },
  ];

  let active = false;
  let currentIndex = -1;
  let backdropEl = null;
  let ringEl = null;
  let popoverEl = null;

  function ensureElements() {
    if (backdropEl) return;

    backdropEl = document.createElement("div");
    backdropEl.id = "nad-tour-backdrop";
    backdropEl.className = "tour-backdrop";
    backdropEl.addEventListener("click", endTour);

    ringEl = document.createElement("div");
    ringEl.id = "nad-tour-ring";
    ringEl.className = "tour-spotlight-ring";

    popoverEl = document.createElement("div");
    popoverEl.id = "nad-tour-popover";
    popoverEl.className = "tour-popover";
    popoverEl.setAttribute("role", "dialog");
    popoverEl.setAttribute("aria-modal", "true");
    popoverEl.setAttribute("aria-label", "NAD Calculator guided tour");

    document.body.appendChild(backdropEl);
    document.body.appendChild(ringEl);
    document.body.appendChild(popoverEl);
  }

  function getTargetEl(step) {
    let el = document.querySelector(step.target);
    if (!el || el.offsetParent === null) {
      el = step.fallbackTarget ? document.querySelector(step.fallbackTarget) : el;
    }
    return el;
  }

  function positionElements() {
    if (!active || currentIndex < 0 || currentIndex >= STEPS.length) return;
    const step = STEPS[currentIndex];
    const el = getTargetEl(step);
    if (!el) return;

    const r = el.getBoundingClientRect();
    const pad = 8;
    const top = Math.max(4, r.top - pad);
    const left = Math.max(4, r.left - pad);
    const width = Math.min(window.innerWidth - 8, r.width + pad * 2);
    const height = Math.min(window.innerHeight - 8, r.height + pad * 2);

    ringEl.style.top = `${top}px`;
    ringEl.style.left = `${left}px`;
    ringEl.style.width = `${width}px`;
    ringEl.style.height = `${height}px`;

    // Position popover cleanly below or above the highlighted element
    const popW = Math.min(390, window.innerWidth - 24);
    popoverEl.style.width = `${popW}px`;
    const popH = popoverEl.offsetHeight || 200;

    let popTop = r.bottom + pad + 12;
    if (popTop + popH > window.innerHeight - 12) {
      popTop = Math.max(12, r.top - pad - popH - 12);
    }
    let popLeft = r.left;
    if (popLeft + popW > window.innerWidth - 12) {
      popLeft = window.innerWidth - popW - 12;
    }
    if (popLeft < 12) popLeft = 12;

    popoverEl.style.top = `${popTop}px`;
    popoverEl.style.left = `${popLeft}px`;
  }

  function renderStep(idx) {
    if (currentIndex >= 0 && STEPS[currentIndex] && STEPS[currentIndex].onLeave) {
      STEPS[currentIndex].onLeave();
    }

    currentIndex = idx;
    const step = STEPS[idx];
    if (step.onEnter) step.onEnter();

    const isFirst = idx === 0;
    const isLast = idx === STEPS.length - 1;
    const dots = STEPS.map(
      (_, i) => `<span class="tour-dot ${i === idx ? "active" : i < idx ? "done" : ""}"></span>`
    ).join("");

    popoverEl.innerHTML = `
      <div class="tour-pop-head">
        <span class="tour-step-pill">Step ${idx + 1} of ${STEPS.length}</span>
        <button type="button" class="tour-close-btn" id="tour-btn-skip" title="Close tour (Esc)">✕</button>
      </div>
      <h3 class="tour-pop-title">${step.title}</h3>
      <p class="tour-pop-body">${step.body}</p>
      <div class="tour-pop-foot">
        <div class="tour-dots">${dots}</div>
        <div class="tour-pop-btns">
          ${isFirst ? "" : '<button type="button" class="btn btn-sm" id="tour-btn-prev">← Back</button>'}
          <button type="button" class="btn btn-sm btn-primary" id="tour-btn-next">
            ${isLast ? "Finish Tour ✓" : "Next →"}
          </button>
        </div>
      </div>
    `;

    popoverEl.querySelector("#tour-btn-skip").addEventListener("click", endTour);
    const prevBtn = popoverEl.querySelector("#tour-btn-prev");
    if (prevBtn) prevBtn.addEventListener("click", () => renderStep(idx - 1));
    popoverEl.querySelector("#tour-btn-next").addEventListener("click", () => {
      if (isLast) endTour();
      else renderStep(idx + 1);
    });

    const targetEl = getTargetEl(step);
    if (targetEl) {
      const rect = targetEl.getBoundingClientRect();
      const inView = rect.top >= 78 && rect.bottom <= window.innerHeight - 20;
      if (!inView) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(positionElements, 320);
      }
    }
    positionElements();
  }

  function onKeyDown(e) {
    if (!active) return;
    if (e.key === "Escape") endTour();
    else if (e.key === "ArrowRight") {
      if (currentIndex < STEPS.length - 1) renderStep(currentIndex + 1);
      else endTour();
    } else if (e.key === "ArrowLeft" && currentIndex > 0) {
      renderStep(currentIndex - 1);
    }
  }

  function startTour() {
    ensureElements();
    active = true;
    backdropEl.classList.add("open");
    ringEl.classList.add("open");
    popoverEl.classList.add("open");
    window.addEventListener("resize", positionElements);
    window.addEventListener("scroll", positionElements, true);
    document.addEventListener("keydown", onKeyDown);
    renderStep(0);

    if (window.goatcounter && typeof window.goatcounter.count === "function") {
      window.goatcounter.count({
        path: "/nad-atlas/event/tour/start",
        title: "Calculator Guided Tour Started",
        event: true,
      });
    }
  }

  function endTour() {
    if (!active) return;
    if (currentIndex >= 0 && STEPS[currentIndex] && STEPS[currentIndex].onLeave) {
      STEPS[currentIndex].onLeave();
    }
    active = false;
    currentIndex = -1;
    if (backdropEl) backdropEl.classList.remove("open");
    if (ringEl) ringEl.classList.remove("open");
    if (popoverEl) popoverEl.classList.remove("open");
    window.removeEventListener("resize", positionElements);
    window.removeEventListener("scroll", positionElements, true);
    document.removeEventListener("keydown", onKeyDown);
    try {
      localStorage.setItem("nad_calc_tour_seen", "1");
    } catch (_) {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    const startBtn = document.getElementById("btn-start-tour");
    if (startBtn) startBtn.addEventListener("click", startTour);
  });

  window.NADTour = { start: startTour, end: endTour };
})();
