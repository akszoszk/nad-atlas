/**
 * NAD_AccStack Core Calculation Engine
 * Implements Katarzyna Dziubalska-Kołaczyk's Beats-and-Binding (B&B)
 * Net Auditory Distance (NAD) Principle (Classic 2014 & Revised 2019+).
 *
 * Pure JS (works identically in browser via window.NADEngine and in Node.js via module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NADEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function roundNAD(val) {
    return Math.round((val + 1e-9) * 100) / 100;
  }

  function fmt(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "-";
    const r = roundNAD(val);
    return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
  }

  function calcPairBreakdown(a, b, includeSonority) {
    const moa = roundNAD(Math.abs(Number(a.moa) - Number(b.moa)));
    const poa = (Number(a.poa) === 0 || Number(b.poa) === 0)
      ? 0
      : roundNAD(Math.abs(Number(a.poa) - Number(b.poa)));
    const so = (includeSonority && Number(a.son) !== Number(b.son)) ? 1 : 0;
    return { moa, poa, so, nad: roundNAD(moa + poa + so) };
  }

  /**
   * Pairwise Net Auditory Distance between two adjacent segments.
   * Exact formula from Dziubalska-Kołaczyk (2014, 2019) & apiejh/kalkulator_NAD:
   *   NAD(C1, C2) = |MOA1 - MOA2| + |POA1 - POA2| + S/O
   *   NAD(C, V)   = |MOA_C - MOA_V| + S/O  (Classic generic V where POA = 0)
   *               = |MOA_C - MOA_V| + |POA_C - POA_V| + S/O (Revised NAD)
   */
  function calcPairNAD(a, b, includeSonority) {
    let nad;
    if (Number(a.poa) === 0 || Number(b.poa) === 0) {
      nad = Math.abs(Number(a.moa) - Number(b.moa));
    } else {
      nad =
        Math.abs(Number(a.moa) - Number(b.moa)) +
        Math.abs(Number(a.poa) - Number(b.poa));
    }
    if (includeSonority && Number(a.son) !== Number(b.son)) {
      nad += 1;
    }
    return nad;
  }

  /**
   * Longest-match IPA tokenizer.
   * Replaces legacy single-char tempSymbols() so multi-codepoint IPA segments
   * (affricates like t͡ʂ, tʃ, ts, dz, ejectives p’, syllabic l̩, aspirated pʰ, etc.)
   * are tokenized accurately with zero symbol collisions across languages.
   */
  function tokenizeCluster(rawInput, segments, aliases) {
    const cleaned = String(rawInput || "")
      .trim()
      .replace(/^[/[\]]+|[/[\]]+$/g, "")
      .replace(/\s+/g, "");

    if (!cleaned) {
      return { ok: false, error: "no cluster specified", tokens: [], cleaned: "" };
    }

    const aliasMap = aliases || {};
    const allKeys = Array.from(
      new Set([...Object.keys(segments || {}), ...Object.keys(aliasMap)])
    ).sort((a, b) => b.length - a.length);

    // Also accept tie-bar variants (tʃ <-> t͡ʃ, ts <-> t͡s) and ASCII g <-> IPA ɡ if unambiguous
    const tokens = [];
    let pos = 0;
    while (pos < cleaned.length) {
      let matched = null;
      for (let i = 0; i < allKeys.length; i++) {
        const key = allKeys[i];
        if (cleaned.startsWith(key, pos)) {
          matched = key;
          break;
        }
      }
      if (!matched) {
        // Fallback: check ASCII 'g' -> IPA 'ɡ' if 'g' is not in inventory but 'ɡ' is
        const ch = cleaned[pos];
        if (ch === "g" && segments["ɡ"] && !segments["g"]) {
          tokens.push({ symbol: "ɡ", display: "ɡ", seg: segments["ɡ"] });
          pos += 1;
          continue;
        }
        // Fallback: skip tie bar U+0361 / U+035C if user pasted tied affricate for untied key (e.g. t͡s -> ts)
        const nextTwo = cleaned.slice(pos, pos + 3);
        if (nextTwo.length === 3 && (nextTwo[1] === "\u0361" || nextTwo[1] === "\u035C")) {
          const untied = nextTwo[0] + nextTwo[2];
          if (segments[untied]) {
            tokens.push({ symbol: untied, display: nextTwo, seg: segments[untied] });
            pos += 3;
            continue;
          }
        }
        return {
          ok: false,
          error: `contains illegal character: "${cleaned[pos]}"`,
          tokens: [],
          cleaned,
        };
      }
      const canonical = aliasMap[matched] || matched;
      const seg = segments[canonical];
      if (!seg) {
        return {
          ok: false,
          error: `contains illegal character: "${matched}"`,
          tokens: [],
          cleaned,
        };
      }
      tokens.push({ symbol: canonical, display: matched, seg });
      pos += matched.length;
    }

    return { ok: true, error: null, tokens, cleaned };
  }

  /**
   * Identify B&B cluster structure (CCV, VCC, VCCV, CCCV, VCCC, VCCCV).
   * Fixes the original calculator.js assignment bug (i = cluster.length) so
   * internal vowels (e.g. kVl) are strictly rejected as "not a cluster".
   */
  function identifyClusterTokens(tokens) {
    if (!tokens || tokens.length === 0) {
      return { ok: false, type: "no cluster specified" };
    }
    let initialVowel = 0;
    let finalVowel = 0;
    let noOfConsonants = 0;
    const len = tokens.length;

    for (let i = 0; i < len; i++) {
      if (tokens[i].seg.isVowel) {
        if (i === 0) {
          initialVowel += 1;
        } else if (i === len - 1) {
          finalVowel += 1;
        } else {
          return { ok: false, type: "not a cluster" };
        }
      } else {
        noOfConsonants += 1;
      }
    }

    if (initialVowel === 1 && finalVowel === 1) {
      if (noOfConsonants < 2) return { ok: false, type: "not a cluster" };
      if (noOfConsonants === 2) return { ok: true, type: "VCCV" };
      if (noOfConsonants === 3) return { ok: true, type: "VCCCV" };
      return { ok: false, type: "cluster too big" };
    }
    if (initialVowel === 1 && finalVowel === 0) {
      if (noOfConsonants < 2) return { ok: false, type: "not a cluster" };
      if (noOfConsonants === 2) return { ok: true, type: "VCC" };
      if (noOfConsonants === 3) return { ok: true, type: "VCCC" };
      return { ok: false, type: "cluster too big" };
    }
    if (initialVowel === 0 && finalVowel === 1) {
      if (noOfConsonants < 2) return { ok: false, type: "not a cluster" };
      if (noOfConsonants === 2) return { ok: true, type: "CCV" };
      if (noOfConsonants === 3) return { ok: true, type: "CCCV" };
      return { ok: false, type: "cluster too big" };
    }
    return { ok: false, type: "position of vowel(s) not specified" };
  }

  /**
   * Evaluate a single cluster string against a language segment table.
   */
  function evaluateCluster(rawInput, segments, options) {
    const opts = options || {};
    const includeSonority = opts.includeSonority !== false;
    const aliases = opts.aliases || {};

    const tok = tokenizeCluster(rawInput, segments, aliases);
    if (!tok.ok) {
      return {
        ok: false,
        input: String(rawInput || "").trim(),
        tokens: [],
        cvStructure: tok.error,
        nadVC: null,
        nadC1C2: null,
        nadC2C3: null,
        nadCV: null,
        nadProduct: null,
        preferred: null,
        condition: "",
      };
    }

    const id = identifyClusterTokens(tok.tokens);
    if (!id.ok) {
      return {
        ok: false,
        input: tok.cleaned,
        tokens: tok.tokens.map((t) => t.display),
        cvStructure: id.type,
        nadVC: null,
        nadC1C2: null,
        nadC2C3: null,
        nadCV: null,
        nadProduct: null,
        preferred: null,
        condition: "",
      };
    }

    const segs = tok.tokens.map((t) => t.seg);
    let nadVC = null;
    let nadC1C2 = null;
    let nadC2C3 = null;
    let nadCV = null;
    let nadProduct = null;
    let preferred = false;
    let condition = "";
    const detail = { vc: null, c1c2: null, c2c3: null, cv: null };

    // Epsilon for floating-point safety (e.g. 0.3 + 0.6 vs 0.9)
    const EPS = 1e-9;

    switch (id.type) {
      case "CCV":
        nadC1C2 = calcPairNAD(segs[0], segs[1], includeSonority);
        nadCV = calcPairNAD(segs[1], segs[2], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.cv = calcPairBreakdown(segs[1], segs[2], includeSonority);
        nadProduct = nadC1C2 - nadCV;
        preferred = nadC1C2 + EPS >= nadCV;
        condition = `NAD(C1C2) ${fmt(nadC1C2)} ${preferred ? "≥" : "<"} NAD(CV) ${fmt(nadCV)}`;
        break;

      case "VCC":
        nadVC = calcPairNAD(segs[0], segs[1], includeSonority);
        nadC1C2 = calcPairNAD(segs[1], segs[2], includeSonority);
        detail.vc = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[1], segs[2], includeSonority);
        nadProduct = nadC1C2 - nadVC;
        preferred = nadC1C2 + EPS >= nadVC;
        condition = `NAD(C1C2) ${fmt(nadC1C2)} ${preferred ? "≥" : "<"} NAD(VC) ${fmt(nadVC)}`;
        break;

      case "VCCV":
        nadVC = calcPairNAD(segs[0], segs[1], includeSonority);
        nadC1C2 = calcPairNAD(segs[1], segs[2], includeSonority);
        nadCV = calcPairNAD(segs[2], segs[3], includeSonority);
        detail.vc = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[1], segs[2], includeSonority);
        detail.cv = calcPairBreakdown(segs[2], segs[3], includeSonority);
        nadProduct = ((nadVC - nadC1C2) + (nadCV - nadC1C2)) / 2;
        preferred = nadVC + EPS >= nadC1C2 && nadC1C2 + EPS < nadCV && nadC1C2 > EPS;
        condition = `NAD(VC) ${fmt(nadVC)} ≥ NAD(C1C2) ${fmt(nadC1C2)} < NAD(CV) ${fmt(nadCV)} (C1C2 > 0)`;
        break;

      case "CCCV":
        nadC1C2 = calcPairNAD(segs[0], segs[1], includeSonority);
        nadC2C3 = calcPairNAD(segs[1], segs[2], includeSonority);
        nadCV = calcPairNAD(segs[2], segs[3], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.c2c3 = calcPairBreakdown(segs[1], segs[2], includeSonority);
        detail.cv = calcPairBreakdown(segs[2], segs[3], includeSonority);
        nadProduct = ((nadC2C3 - nadC1C2) + (nadC2C3 - nadCV)) / 2;
        preferred = nadC1C2 + EPS < nadC2C3 && nadC2C3 + EPS >= nadCV;
        condition = `NAD(C1C2) ${fmt(nadC1C2)} < NAD(C2C3) ${fmt(nadC2C3)} ≥ NAD(CV) ${fmt(nadCV)}`;
        break;

      case "VCCC":
        nadVC = calcPairNAD(segs[0], segs[1], includeSonority);
        nadC1C2 = calcPairNAD(segs[1], segs[2], includeSonority);
        nadC2C3 = calcPairNAD(segs[2], segs[3], includeSonority);
        detail.vc = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[1], segs[2], includeSonority);
        detail.c2c3 = calcPairBreakdown(segs[2], segs[3], includeSonority);
        nadProduct = ((nadC1C2 - nadVC) + (nadC1C2 - nadC2C3)) / 2;
        preferred = nadVC <= nadC1C2 + EPS && nadC1C2 > nadC2C3 + EPS;
        condition = `NAD(VC) ${fmt(nadVC)} ≤ NAD(C1C2) ${fmt(nadC1C2)} > NAD(C2C3) ${fmt(nadC2C3)}`;
        break;

      case "VCCCV":
        nadVC = calcPairNAD(segs[0], segs[1], includeSonority);
        nadC1C2 = calcPairNAD(segs[1], segs[2], includeSonority);
        nadC2C3 = calcPairNAD(segs[2], segs[3], includeSonority);
        nadCV = calcPairNAD(segs[3], segs[4], includeSonority);
        detail.vc = calcPairBreakdown(segs[0], segs[1], includeSonority);
        detail.c1c2 = calcPairBreakdown(segs[1], segs[2], includeSonority);
        detail.c2c3 = calcPairBreakdown(segs[2], segs[3], includeSonority);
        detail.cv = calcPairBreakdown(segs[3], segs[4], includeSonority);
        nadProduct = null; // Not defined for VCCCV in Dziubalska-Kołaczyk (2014)
        preferred = nadVC + EPS >= nadC1C2 && nadC2C3 + EPS < nadCV;
        condition = `NAD(VC) ${fmt(nadVC)} ≥ NAD(C1C2) ${fmt(nadC1C2)} & NAD(C2C3) ${fmt(nadC2C3)} < NAD(CV) ${fmt(nadCV)}`;
        break;
    }

    return {
      ok: true,
      input: tok.cleaned,
      tokens: tok.tokens.map((t) => t.display),
      cvStructure: id.type,
      nadVC: nadVC === null ? null : roundNAD(nadVC),
      nadC1C2: nadC1C2 === null ? null : roundNAD(nadC1C2),
      nadC2C3: nadC2C3 === null ? null : roundNAD(nadC2C3),
      nadCV: nadCV === null ? null : roundNAD(nadCV),
      nadProduct: nadProduct === null ? null : roundNAD(nadProduct),
      preferred,
      condition,
      detail,
    };
  }

  /**
   * Compute Scalar Preferability Ranks (Orzechowska & Dziubalska-Kołaczyk 2022, Table 7):
   * Assigns dense rank 1..K in descending order of NAD product (1 = most preferred).
   */
  function assignPreferabilityRanks(results) {
    const distinct = Array.from(
      new Set(
        results
          .filter((r) => r.ok && r.nadProduct !== null)
          .map((r) => r.nadProduct)
      )
    ).sort((a, b) => b - a);
    const rankMap = new Map(distinct.map((val, idx) => [val, idx + 1]));
    results.forEach((r) => {
      r.prefRank = (r.ok && r.nadProduct !== null) ? rankMap.get(r.nadProduct) : null;
    });
    return { totalRanks: distinct.length };
  }

  return {
    calcPairNAD,
    calcPairBreakdown,
    tokenizeCluster,
    identifyClusterTokens,
    evaluateCluster,
    assignPreferabilityRanks,
    roundNAD,
    fmt,
  };
});
