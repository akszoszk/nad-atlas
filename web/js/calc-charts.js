/**
 * NAD Atlas — Live Publication-Ready Statistical Charts & Spearman Correlation Engine
 * Pure zero-dependency vector SVG renderer + 2x Retina PNG export.
 *
 * Charts:
 *   1. "dist"    — NAD Product Distribution (Preferred vs Dispreferred histogram)
 *   2. "morph"   — (Mor)phonotactic Comparison (Phonotactic vs Morphonotactic vs Both)
 *   3. "scatter" — NAD Product vs Frequency Scatter Plot + Spearman rho & p-value
 */
(function (root) {
  "use strict";

  function escXml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ==================== EXACT DESCRIPTIVE & SPEARMAN STATISTICS ==================== */

  function averageRanks(arr) {
    const n = arr.length;
    const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks = new Array(n);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j += 1;
      const avgRank = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
      i = j + 1;
    }
    return ranks;
  }

  function logGamma(z) {
    const p = [
      676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012,
      9.9843695780195716e-6, 1.5056327351493116e-7,
    ];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1;
    let x = 0.99999999999980993;
    for (let i = 0; i < p.length; i++) x += p[i] / (z + i + 1);
    const t = z + p.length - 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function betacf(a, b, x) {
    const MAXIT = 150;
    const EPS = 3e-7;
    const FPMIN = 1e-30;
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - (qab * x) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }

  function regIncBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
    return 1 - (bt * betacf(b, a, 1 - x)) / b;
  }

  function computeSpearman(xs, ys) {
    const n = xs.length;
    if (n < 3) return { n, rho: null, p: null };
    const rx = averageRanks(xs);
    const ry = averageRanks(ys);
    const mx = rx.reduce((a, b) => a + b, 0) / n;
    const my = ry.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx2 = 0, dy2 = 0;
    for (let i = 0; i < n; i++) {
      const a = rx[i] - mx;
      const b = ry[i] - my;
      num += a * b;
      dx2 += a * a;
      dy2 += b * b;
    }
    if (dx2 === 0 || dy2 === 0) return { n, rho: null, p: null };
    const rho = Math.max(-1, Math.min(1, num / Math.sqrt(dx2 * dy2)));
    let p = null;
    if (Math.abs(rho) >= 0.9999999) {
      p = 0;
    } else {
      const df = n - 2;
      const t = Math.abs(rho) * Math.sqrt(df / (1 - rho * rho));
      const x = df / (df + t * t);
      p = regIncBeta(df / 2, 0.5, x);
    }
    return { n, rho, p };
  }

  function fmtP(p) {
    if (p === null || p === undefined || Number.isNaN(p)) return "—";
    if (p < 0.001) return "< 0.001";
    return p.toFixed(3);
  }

  function descriptiveStats(vals) {
    if (!vals.length) return null;
    const s = [...vals].sort((a, b) => a - b);
    const n = s.length;
    const mean = s.reduce((a, b) => a + b, 0) / n;
    const mid = Math.floor(n / 2);
    const median = n % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    const variance = n > 1 ? s.reduce((a, v) => a + (v - mean) * (v - mean), 0) / (n - 1) : 0;
    return { n, mean, median, sd: Math.sqrt(variance), min: s[0], max: s[n - 1] };
  }

  /* ==================== SVG CHART BUILDERS (820 x 400) ==================== */

  const W = 820;
  const H = 400;
  const FONT_SANS = "Inter, Segoe UI, system-ui, sans-serif";
  const FONT_SERIF = "Georgia, Cambria, serif";
  const FONT_IPA = "Charis SIL, Noto Sans, Segoe UI, sans-serif";
  const COL_PREF = "#4a7340";
  const COL_DISPREF = "#8f2242";
  const COL_BURG = "#2b0814";
  const COL_MUTED = "#65606b";
  const COL_GRID = "#e8dfd5";

  function svgWrap(title, subtitle, innerSvg) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="width:100%;height:auto;display:block;font-family:${FONT_SANS};">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" rx="10"/>
  <text x="24" y="30" fill="${COL_BURG}" font-family="${FONT_SERIF}" font-size="16" font-weight="700">${escXml(title)}</text>
  <text x="24" y="49" fill="${COL_MUTED}" font-size="11.5">${escXml(subtitle)}</text>
  ${innerSvg}
  <text x="${W - 20}" y="${H - 10}" text-anchor="end" fill="#9a919c" font-size="9.5">NAD Atlas · AMU Poznań (Dziubalska-Kołaczyk B&amp;B NAD)</text>
</svg>`;
  }

  function renderDistributionChart(results, langName, scale) {
    const valid = results.filter((r) => r.ok && r.nadProduct !== null && r.nadProduct !== undefined);
    if (!valid.length) {
      return { ok: false, emptyHtml: "Calculate at least one cluster with a defined NAD Product (CCV, VCC, VCCV, CCCV, VCCC) to view the distribution." };
    }

    const vals = valid.map((r) => r.nadProduct);
    const st = descriptiveStats(vals);
    const prefCount = valid.filter((r) => r.preferred).length;
    const prefPct = Math.round((100 * prefCount) / valid.length);

    const minV = Math.min(st.min, 0);
    const maxV = Math.max(st.max, 0);
    const span = Math.max(1, maxV - minV);
    const numBins = Math.min(12, Math.max(5, Math.ceil(Math.sqrt(valid.length) * 1.6)));
    const binW = span / numBins;

    const bins = Array.from({ length: numBins }, (_, i) => ({
      lo: minV + i * binW,
      hi: minV + (i + 1) * binW,
      pref: 0,
      dispref: 0,
    }));

    valid.forEach((r) => {
      let idx = Math.floor((r.nadProduct - minV) / binW);
      if (idx >= numBins) idx = numBins - 1;
      if (idx < 0) idx = 0;
      if (r.preferred) bins[idx].pref += 1;
      else bins[idx].dispref += 1;
    });

    const maxCnt = Math.max(1, ...bins.map((b) => b.pref + b.dispref));
    const padL = 58, padR = 32, padT = 76, padB = 64;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const barSlot = plotW / numBins;
    const barW = Math.max(12, barSlot - 8);

    let g = "";
    // Y gridlines
    const yTicks = Math.min(5, maxCnt);
    for (let t = 0; t <= yTicks; t++) {
      const val = Math.round((maxCnt * t) / yTicks);
      const y = padT + plotH - (val / maxCnt) * plotH;
      g += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${COL_GRID}" stroke-width="1"/>`;
      g += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${COL_MUTED}" font-size="10.5">${val}</text>`;
    }

    // Bars (stacked dispreferred + preferred)
    bins.forEach((b, i) => {
      const x = padL + i * barSlot + (barSlot - barW) / 2;
      const tot = b.pref + b.dispref;
      const hDis = (b.dispref / maxCnt) * plotH;
      const hPref = (b.pref / maxCnt) * plotH;
      const yBase = padT + plotH;

      if (b.dispref > 0) {
        g += `<rect x="${x.toFixed(1)}" y="${(yBase - hDis).toFixed(1)}" width="${barW.toFixed(1)}" height="${hDis.toFixed(1)}" fill="${COL_DISPREF}" opacity="0.88" rx="2"/>`;
      }
      if (b.pref > 0) {
        g += `<rect x="${x.toFixed(1)}" y="${(yBase - hDis - hPref).toFixed(1)}" width="${barW.toFixed(1)}" height="${hPref.toFixed(1)}" fill="${COL_PREF}" opacity="0.9" rx="2"/>`;
      }
      if (tot > 0) {
        g += `<text x="${(x + barW / 2).toFixed(1)}" y="${(yBase - hDis - hPref - 5).toFixed(1)}" text-anchor="middle" fill="${COL_BURG}" font-size="10.5" font-weight="600">${tot}</text>`;
      }
      const lbl = `${b.lo.toFixed(1)}`;
      g += `<text x="${(x + barW / 2).toFixed(1)}" y="${(yBase + 16).toFixed(1)}" text-anchor="middle" fill="${COL_MUTED}" font-size="9.5">${lbl}</text>`;
    });

    // Zero reference line
    if (minV < 0 && maxV > 0) {
      const zeroX = padL + ((0 - minV) / span) * plotW;
      g += `<line x1="${zeroX.toFixed(1)}" y1="${padT - 6}" x2="${zeroX.toFixed(1)}" y2="${padT + plotH}" stroke="#36384c" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      g += `<text x="${zeroX.toFixed(1)}" y="${padT - 10}" text-anchor="middle" fill="#36384c" font-size="10" font-weight="700">0</text>`;
    }

    // Axes + legend
    g += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#b8a99a" stroke-width="1.2"/>`;
    g += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#b8a99a" stroke-width="1.2"/>`;
    g += `<text x="${padL + plotW / 2}" y="${H - 22}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="600">NAD Product (Preferability Index)</text>`;
    g += `<text x="16" y="${padT + plotH / 2}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="600" transform="rotate(-90 16 ${padT + plotH / 2})">Number of Clusters</text>`;

    // Legend top-right
    g += `<rect x="${W - 230}" y="18" width="11" height="11" rx="2" fill="${COL_PREF}"/>`;
    g += `<text x="${W - 214}" y="27" fill="${COL_BURG}" font-size="10.5">Preferred (${prefCount})</text>`;
    g += `<rect x="${W - 125}" y="18" width="11" height="11" rx="2" fill="${COL_DISPREF}"/>`;
    g += `<text x="${W - 109}" y="27" fill="${COL_BURG}" font-size="10.5">Dispreferred (${valid.length - prefCount})</text>`;

    const scaleLbl = scale === "revised" ? "Extended NAD (17×9)" : "Basic NAD (5×5, V)";
    const sub = `${langName} · ${scaleLbl} · n=${st.n} · Preferred: ${prefPct}% · Mean=${st.mean.toFixed(2)}, Median=${st.median.toFixed(2)}, SD=${st.sd.toFixed(2)}`;
    return {
      ok: true,
      svg: svgWrap("NAD Product Distribution (Preferability Index)", sub, g),
      statsHtml: `<span class="badge badge-uam">n = ${st.n}</span> <span class="badge badge-yes">Preferred: ${prefPct}%</span> <span class="dropdown-meta">Mean: <strong>${st.mean.toFixed(2)}</strong> · Median: <strong>${st.median.toFixed(2)}</strong> · SD: <strong>${st.sd.toFixed(2)}</strong> · Range: <strong>${st.min} … ${st.max}</strong></span>`,
    };
  }

  function renderMorphComparisonChart(results, langName, scale) {
    const groupsDef = [
      { key: "phonotactic", label: "Phonotactic", color: "#4a7340" },
      { key: "morphonotactic", label: "Morphonotactic", color: "#660b3b" },
      { key: "both", label: "Both", color: "#36384c" },
    ];

    const groups = groupsDef
      .map((gd) => {
        const items = results.filter((r) => r.ok && r.morphStatus === gd.key);
        const prods = items.map((r) => r.nadProduct).filter((v) => v !== null && v !== undefined);
        const pref = items.filter((r) => r.preferred).length;
        return {
          ...gd,
          n: items.length,
          prefPct: items.length ? (100 * pref) / items.length : 0,
          mean: prods.length ? prods.reduce((a, b) => a + b, 0) / prods.length : 0,
        };
      })
      .filter((g) => g.n > 0);

    if (!groups.length) {
      return {
        ok: false,
        emptyHtml:
          `No clusters have a <strong>(Mor)phonotactic status</strong> yet. ` +
          `Tag rows as <em>Phonotactic [P]</em>, <em>Morphonotactic [M]</em>, or <em>Both [B]</em> — or click ` +
          `<button type="button" class="btn btn-sm btn-primary" id="btn-chart-load-demo" style="margin-left:6px;">Load Demo Dataset (Freq + P/M/B)</button>`,
      };
    }

    let g = "";
    // Left Panel: % Preferred (0..100%)
    const lX = 56, lW = 310, pT = 82, pH = 235;
    g += `<text x="${lX + lW / 2}" y="70" text-anchor="middle" fill="${COL_BURG}" font-size="12" font-weight="700">% Preferred Clusters</text>`;
    [0, 25, 50, 75, 100].forEach((pct) => {
      const y = pT + pH - (pct / 100) * pH;
      g += `<line x1="${lX}" y1="${y}" x2="${lX + lW}" y2="${y}" stroke="${COL_GRID}" stroke-width="1"/>`;
      g += `<text x="${lX - 8}" y="${y + 4}" text-anchor="end" fill="${COL_MUTED}" font-size="10">${pct}%</text>`;
    });
    const lSlot = lW / groups.length;
    const lBarW = Math.min(64, lSlot * 0.55);
    groups.forEach((gr, i) => {
      const x = lX + i * lSlot + (lSlot - lBarW) / 2;
      const h = (gr.prefPct / 100) * pH;
      const y = pT + pH - h;
      g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${lBarW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" fill="${gr.color}" rx="4" opacity="0.9"/>`;
      g += `<text x="${(x + lBarW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="700">${Math.round(gr.prefPct)}%</text>`;
      g += `<text x="${(x + lBarW / 2).toFixed(1)}" y="${pT + pH + 17}" text-anchor="middle" fill="${COL_BURG}" font-size="10.5" font-weight="600">${gr.label}</text>`;
      g += `<text x="${(x + lBarW / 2).toFixed(1)}" y="${pT + pH + 31}" text-anchor="middle" fill="${COL_MUTED}" font-size="9.5">(n=${gr.n})</text>`;
    });
    g += `<line x1="${lX}" y1="${pT + pH}" x2="${lX + lW}" y2="${pT + pH}" stroke="#b8a99a" stroke-width="1.2"/>`;

    // Right Panel: Mean NAD Product (signed around 0)
    const rX = 456, rW = 325;
    g += `<text x="${rX + rW / 2}" y="70" text-anchor="middle" fill="${COL_BURG}" font-size="12" font-weight="700">Mean NAD Product (Preferability Index)</text>`;
    const maxAbs = Math.max(1, ...groups.map((gr) => Math.abs(gr.mean))) * 1.25;
    const minY = Math.min(0, -maxAbs);
    const maxY = Math.max(0, maxAbs);
    const spanY = maxY - minY;
    const yOf = (v) => pT + pH - ((v - minY) / spanY) * pH;
    const yZero = yOf(0);

    [-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].forEach((v) => {
      const y = yOf(v);
      g += `<line x1="${rX}" y1="${y.toFixed(1)}" x2="${rX + rW}" y2="${y.toFixed(1)}" stroke="${v === 0 ? "#36384c" : COL_GRID}" stroke-width="${v === 0 ? 1.4 : 1}" ${v === 0 ? "" : ""}/>`;
      g += `<text x="${rX - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${COL_MUTED}" font-size="10">${v.toFixed(1)}</text>`;
    });

    const rSlot = rW / groups.length;
    const rBarW = Math.min(64, rSlot * 0.55);
    groups.forEach((gr, i) => {
      const x = rX + i * rSlot + (rSlot - rBarW) / 2;
      const yVal = yOf(gr.mean);
      const yTop = Math.min(yZero, yVal);
      const h = Math.max(2, Math.abs(yVal - yZero));
      g += `<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${rBarW.toFixed(1)}" height="${h.toFixed(1)}" fill="${gr.color}" rx="4" opacity="0.9"/>`;
      const lblY = gr.mean >= 0 ? yTop - 6 : yTop + h + 13;
      g += `<text x="${(x + rBarW / 2).toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="700">${gr.mean >= 0 ? "+" : ""}${gr.mean.toFixed(2)}</text>`;
      g += `<text x="${(x + rBarW / 2).toFixed(1)}" y="${pT + pH + 17}" text-anchor="middle" fill="${COL_BURG}" font-size="10.5" font-weight="600">${gr.label}</text>`;
      g += `<text x="${(x + rBarW / 2).toFixed(1)}" y="${pT + pH + 31}" text-anchor="middle" fill="${COL_MUTED}" font-size="9.5">(n=${gr.n})</text>`;
    });

    const scaleLbl = scale === "revised" ? "Extended NAD (17×9)" : "Basic NAD (5×5, V)";
    const sub = `${langName} · ${scaleLbl} · Dressler & Dziubalska-Kołaczyk (Mor)phonotactics Hypothesis H2`;
    const badges = groups.map((gr) => `<span class="badge badge-uam">${gr.label}: ${Math.round(gr.prefPct)}% pref · mean ${gr.mean.toFixed(2)} (n=${gr.n})</span>`).join(" ");
    return {
      ok: true,
      svg: svgWrap("Phonotactic vs. Morphonotactic vs. Both", sub, g),
      statsHtml: badges,
    };
  }

  function renderScatterChart(results, langName, scale, useLogY) {
    const pts = results.filter(
      (r) =>
        r.ok &&
        r.nadProduct !== null &&
        r.nadProduct !== undefined &&
        r.freq !== null &&
        r.freq !== undefined &&
        Number(r.freq) > 0
    );

    if (pts.length < 3) {
      return {
        ok: false,
        emptyHtml:
          `Need at least <strong>3 clusters with frequency values</strong> to plot NAD vs. Frequency and compute Spearman ρ. ` +
          `Upload a CSV with a <code>freq</code> column, extract from IPA words, paste <code>klV, 142, P</code>, or click ` +
          `<button type="button" class="btn btn-sm btn-primary" id="btn-chart-load-demo" style="margin-left:6px;">Load Demo Dataset (Freq + P/M/B)</button>`,
      };
    }

    const xs = pts.map((p) => p.nadProduct);
    const rawYs = pts.map((p) => Number(p.freq));
    const ys = useLogY ? rawYs.map((v) => Math.log10(v)) : rawYs;
    const sp = computeSpearman(xs, rawYs);

    const padL = 68, padR = 36, padT = 72, padB = 58;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const padX = Math.max(0.5, (maxX - minX) * 0.1);
    const xLo = minX - padX, xHi = maxX + padX;

    const minY = useLogY ? Math.min(...ys) : Math.min(0, ...ys);
    const maxY = Math.max(...ys);
    const padY = Math.max(0.15, (maxY - minY) * 0.14);
    const yLo = useLogY ? minY - padY : Math.max(0, minY);
    const yHi = maxY + padY;

    const xOf = (v) => padL + ((v - xLo) / (xHi - xLo)) * plotW;
    const yOf = (v) => padT + plotH - ((v - yLo) / (yHi - yLo)) * plotH;

    let g = "";
    // Gridlines
    for (let i = 0; i <= 4; i++) {
      const yVal = yLo + ((yHi - yLo) * i) / 4;
      const y = yOf(yVal);
      g += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${COL_GRID}" stroke-width="1"/>`;
      const yLbl = useLogY ? Math.round(Math.pow(10, yVal)).toLocaleString() : Math.round(yVal).toLocaleString();
      g += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${COL_MUTED}" font-size="10">${yLbl}</text>`;

      const xVal = xLo + ((xHi - xLo) * i) / 4;
      const x = xOf(xVal);
      g += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${COL_GRID}" stroke-width="1"/>`;
      g += `<text x="${x.toFixed(1)}" y="${padT + plotH + 17}" text-anchor="middle" fill="${COL_MUTED}" font-size="10">${xVal.toFixed(1)}</text>`;
    }

    // Zero vertical reference
    if (xLo < 0 && xHi > 0) {
      const zx = xOf(0);
      g += `<line x1="${zx.toFixed(1)}" y1="${padT}" x2="${zx.toFixed(1)}" y2="${padT + plotH}" stroke="#36384c" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.6"/>`;
    }

    // OLS visual trend line
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < xs.length; i++) {
      sxx += (xs[i] - mx) * (xs[i] - mx);
      sxy += (xs[i] - mx) * (ys[i] - my);
    }
    if (sxx > 1e-9) {
      const slope = sxy / sxx;
      const intercept = my - slope * mx;
      const tx1 = minX, tx2 = maxX;
      const ty1 = Math.max(yLo, Math.min(yHi, intercept + slope * tx1));
      const ty2 = Math.max(yLo, Math.min(yHi, intercept + slope * tx2));
      g += `<line x1="${xOf(tx1).toFixed(1)}" y1="${yOf(ty1).toFixed(1)}" x2="${xOf(tx2).toFixed(1)}" y2="${yOf(ty2).toFixed(1)}" stroke="#660b3b" stroke-width="1.8" stroke-dasharray="5 4" opacity="0.65"/>`;
    }

    // Scatter points + IPA labels
    const showLabels = pts.length <= 28;
    pts.forEach((p, idx) => {
      const cx = xOf(p.nadProduct);
      const cy = yOf(ys[idx]);
      const col = p.preferred ? COL_PREF : COL_DISPREF;
      g += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${col}" stroke="#ffffff" stroke-width="1.5" opacity="0.92"><title>${escXml(p.displayCluster || p.input)}: NAD=${p.nadProduct}, Freq=${p.freq}</title></circle>`;
      if (showLabels) {
        g += `<text x="${(cx + 8).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" fill="${COL_BURG}" font-family="${FONT_IPA}" font-size="10.5">${escXml(p.displayCluster || p.input)}</text>`;
      }
    });

    // Axes & labels
    g += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#b8a99a" stroke-width="1.2"/>`;
    g += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#b8a99a" stroke-width="1.2"/>`;
    g += `<text x="${padL + plotW / 2}" y="${H - 20}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="600">NAD Product (Preferability Index)</text>`;
    g += `<text x="18" y="${padT + plotH / 2}" text-anchor="middle" fill="${COL_BURG}" font-size="11" font-weight="600" transform="rotate(-90 18 ${padT + plotH / 2})">Cluster Frequency${useLogY ? " (log10)" : ""}</text>`;

    // Legend
    g += `<circle cx="${W - 216}" cy="24" r="5" fill="${COL_PREF}"/>`;
    g += `<text x="${W - 206}" y="28" fill="${COL_BURG}" font-size="10.5">Preferred</text>`;
    g += `<circle cx="${W - 128}" cy="24" r="5" fill="${COL_DISPREF}"/>`;
    g += `<text x="${W - 118}" y="28" fill="${COL_BURG}" font-size="10.5">Dispreferred</text>`;

    const rhoStr = sp.rho !== null ? `${sp.rho >= 0 ? "+" : ""}${sp.rho.toFixed(3)}` : "—";
    const pStr = fmtP(sp.p);
    const scaleLbl = scale === "revised" ? "Extended NAD (17×9)" : "Basic NAD (5×5, V)";
    const sub = `${langName} · ${scaleLbl} · Spearman ρ = ${rhoStr} (p = ${pStr}, n = ${sp.n})`;

    return {
      ok: true,
      svg: svgWrap("NAD Preferability vs. Cluster Frequency", sub, g),
      statsHtml: `<span class="badge badge-uam">Spearman ρ = ${rhoStr}</span> <span class="badge ${sp.p !== null && sp.p < 0.05 ? "badge-yes" : "badge-phoible"}">p = ${pStr}</span> <span class="dropdown-meta">n = <strong>${sp.n}</strong> clusters with frequency</span>`,
    };
  }

  function exportSvg(svgString, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svgString], { type: "image/svg+xml;charset=utf-8" }));
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function exportPng(svgString, filename) {
    const img = new Image();
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = W * 2;
      canvas.height = H * 2;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(pngBlob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, "image/png");
    };
    img.src = url;
  }

  root.NADCharts = {
    computeSpearman,
    descriptiveStats,
    renderDistributionChart,
    renderMorphComparisonChart,
    renderScatterChart,
    exportSvg,
    exportPng,
  };
})(typeof window !== "undefined" ? window : globalThis);
