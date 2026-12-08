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

  /**
   * Standard IPA vowel base characters used when extracting clusters from full IPA words
   * in Basic (Classic) mode where the inventory only has generic "V".
   */
  const IPA_VOWEL_CHARS = new Set(
    "aeiouyæøœɶɑɒʌɔɛɜɞəɘɵɤɯɪʏʊɨʉɐɚɝAEIOUYV".split("")
  );
  const COMBINING_RE = /[\u0300-\u036F\u02D0\u02D1\u02B0-\u02FF]/;
  const TIE_LIGATURE_MAP = [
    ["t\u0361\u0283", "\u02A7"], // t͡ʃ -> ʧ
    ["t\u0283", "\u02A7"],       // tʃ -> ʧ
    ["d\u0361\u0292", "\u02A4"], // d͡ʒ -> ʤ
    ["d\u0292", "\u02A4"],       // dʒ -> ʤ
    ["t\u0361s", "\u02A6"],      // t͡s -> ʦ
    ["d\u0361z", "\u02A3"],      // d͡z -> ʣ
  ];

  /**
   * Tokenize a single full IPA word for consonant cluster extraction.
   * Supports prosodic markers (ˈ ˌ . / [ ]), optional '+' morpheme boundary,
   * automatic IPA-vowel -> 'V' folding in Basic (generic-V) mode, and common affricate ligatures.
   */
  function tokenizeWordForExtraction(rawWord, segments, aliases) {
    const cleaned = String(rawWord || "")
      .trim()
      .replace(/[/[\]ˈˌ.()"'‘’“”|‖,;:!?]/g, "")
      .replace(/\s+/g, "");

    if (!cleaned) return { ok: false, error: "empty", tokens: [], cleaned: "" };

    const segs = segments || {};
    const aliasMap = aliases || {};
    const vowelKeys = Object.keys(segs).filter((k) => segs[k] && segs[k].isVowel);
    const isGenericVMode = vowelKeys.length === 1 && vowelKeys[0] === "V";

    const allKeys = Array.from(
      new Set([...Object.keys(segs), ...Object.keys(aliasMap)])
    ).filter(Boolean).sort((a, b) => b.length - a.length);

    const tokens = [];
    let pos = 0;

    while (pos < cleaned.length) {
      const ch = cleaned[pos];

      // Preserve explicit morpheme boundary '+'
      if (ch === "+") {
        tokens.push({ isBoundary: true, display: "+" });
        pos += 1;
        continue;
      }

      // Skip standalone length/prosodic marks if left over after a matched segment
      if (ch === "\u02D0" || ch === "\u02D1") {
        pos += 1;
        continue;
      }

      // 1. Longest-match against language inventory & aliases
      let matched = null;
      for (let i = 0; i < allKeys.length; i++) {
        const key = allKeys[i];
        if (cleaned.startsWith(key, pos)) {
          matched = key;
          break;
        }
      }

      // 2. Check affricate ligature / tie-bar normalization if it matches a LONGER span than direct match
      //    (e.g., prevents 'tʃ' from splitting into 't' + 'ʃ' when 'ʧ' is the language's affricate key)
      let ligMatched = false;
      for (let i = 0; i < TIE_LIGATURE_MAP.length; i++) {
        const [seq, lig] = TIE_LIGATURE_MAP[i];
        if (cleaned.startsWith(seq, pos) && segs[lig] && (!matched || seq.length > matched.length)) {
          tokens.push({ symbol: lig, display: lig, seg: segs[lig], isBoundary: false });
          pos += seq.length;
          ligMatched = true;
          break;
        }
      }
      if (ligMatched) continue;

      const nextThree = cleaned.slice(pos, pos + 3);
      if (nextThree.length === 3 && (nextThree[1] === "\u0361" || nextThree[1] === "\u035C")) {
        const untied = nextThree[0] + nextThree[2];
        if (segs[untied] && (!matched || 3 > matched.length)) {
          tokens.push({ symbol: untied, display: untied, seg: segs[untied], isBoundary: false });
          pos += 3;
          continue;
        }
      }

      if (matched) {
        const canonical = aliasMap[matched] || matched;
        const seg = segs[canonical];
        if (seg) {
          tokens.push({ symbol: canonical, display: canonical, seg, isBoundary: false });
          pos += matched.length;
          continue;
        }
      }

      // 3. ASCII 'g' -> IPA 'ɡ' fallback if unambiguous
      if (ch === "g" && segs["\u0261"] && !segs["g"]) {
        tokens.push({ symbol: "\u0261", display: "\u0261", seg: segs["\u0261"], isBoundary: false });
        pos += 1;
        continue;
      }

      // 4. Generic-V folding in Basic (Classic) mode: map any IPA vowel (+ diacritics/length) to 'V'
      if (isGenericVMode && IPA_VOWEL_CHARS.has(ch)) {
        let end = pos + 1;
        while (end < cleaned.length && COMBINING_RE.test(cleaned[end])) {
          end += 1;
        }
        tokens.push({ symbol: "V", display: "V", seg: segs["V"], isBoundary: false });
        pos = end;
        continue;
      }

      // 5. In Extended mode, fallback for IPA vowel with combining diacritic (strip diacritic if base vowel exists)
      if (!isGenericVMode && IPA_VOWEL_CHARS.has(ch) && segs[ch]) {
        let end = pos + 1;
        while (end < cleaned.length && COMBINING_RE.test(cleaned[end])) {
          end += 1;
        }
        tokens.push({ symbol: ch, display: ch, seg: segs[ch], isBoundary: false });
        pos = end;
        continue;
      }

      return {
        ok: false,
        error: `unknown symbol "${ch}" in "${rawWord}"`,
        tokens: [],
        cleaned,
      };
    }

    return { ok: true, error: null, tokens, cleaned };
  }

  /**
   * Extract B&B consonant clusters (CCV, CCCV, VCC, VCCC, VCCV, VCCCV) from a list of full IPA words.
   * Preserves morpheme boundaries ('+'), tracks token frequency & source example words,
   * and transparently reports 4+C clusters and unrecognized words.
   */
  function extractClustersFromWords(rawText, segments, options) {
    const opts = options || {};
    const aliases = opts.aliases || {};
    const deduplicate = opts.deduplicate !== false;
    const positions = Object.assign({ initial: true, medial: true, final: true }, opts.positions || {});

    const rawWords = String(rawText || "")
      .split(/[\r\n\t,;]+|\s+/)
      .map((w) => w.trim())
      .filter(Boolean);

    const extracted = [];
    const byCluster = new Map();
    const longClusters = [];
    const errors = [];
    let wordsProcessed = 0;
    let totalClusterTokens = 0;

    rawWords.forEach((word) => {
      const tok = tokenizeWordForExtraction(word, segments, aliases);
      if (!tok.ok) {
        errors.push({ word, error: tok.error });
        return;
      }
      wordsProcessed += 1;

      // Keep only phonological segments with boundary-before flags
      const seq = [];
      let pendingBoundary = false;
      tok.tokens.forEach((t) => {
        if (t.isBoundary) {
          pendingBoundary = true;
        } else {
          seq.push({
            symbol: t.symbol,
            display: t.display,
            isVowel: Boolean(t.seg.isVowel),
            boundaryBefore: pendingBoundary,
          });
          pendingBoundary = false;
        }
      });

      const n = seq.length;
      let i = 0;
      while (i < n) {
        if (seq[i].isVowel) {
          i += 1;
          continue;
        }
        let j = i;
        while (j < n && !seq[j].isVowel) j += 1;
        const cLen = j - i;

        if (cLen >= 2) {
          const hasLeftV = i > 0 && seq[i - 1].isVowel;
          const hasRightV = j < n && seq[j].isVowel;
          let position = null;
          if (i === 0 && hasRightV) position = "initial";
          else if (j === n && hasLeftV) position = "final";
          else if (hasLeftV && hasRightV) position = "medial";

          if (position && positions[position]) {
            let str = "";
            let hasBoundary = false;
            if (position === "final" || position === "medial") {
              str += seq[i - 1].display;
            }
            for (let k = i; k < j; k++) {
              if (k > i && seq[k].boundaryBefore) {
                str += "+";
                hasBoundary = true;
              }
              str += seq[k].display;
            }
            if (position === "initial" || position === "medial") {
              str += seq[j].display;
            }

            if (cLen > 3) {
              longClusters.push({ cluster: str, length: cLen, position, word });
            } else {
              totalClusterTokens += 1;
              const struct =
                (position === "final" || position === "medial" ? "V" : "") +
                "C".repeat(cLen) +
                (position === "initial" || position === "medial" ? "V" : "");

              if (deduplicate) {
                if (!byCluster.has(str)) {
                  const item = {
                    cluster: str,
                    structure: struct,
                    position,
                    hasBoundary,
                    freq: 1,
                    examples: [word],
                  };
                  byCluster.set(str, item);
                  extracted.push(item);
                } else {
                  const item = byCluster.get(str);
                  item.freq += 1;
                  if (item.examples.length < 3 && !item.examples.includes(word)) {
                    item.examples.push(word);
                  }
                }
              } else {
                extracted.push({
                  cluster: str,
                  structure: struct,
                  position,
                  hasBoundary,
                  freq: 1,
                  examples: [word],
                });
              }
            }
          }
        }
        i = j;
      }
    });

    return {
      wordsInput: rawWords.length,
      wordsProcessed,
      totalClusterTokens,
      clusters: extracted,
      longClusters,
      errors,
    };
  }

  return {
    calcPairNAD,
    calcPairBreakdown,
    tokenizeCluster,
    tokenizeWordForExtraction,
    extractClustersFromWords,
    identifyClusterTokens,
    evaluateCluster,
    assignPreferabilityRanks,
    roundNAD,
    fmt,
  };
});
