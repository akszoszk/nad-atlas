#!/usr/bin/env python3
"""
Step 2: Build the NAD_AccStack multilingual database.

Combines:
1. All UAM Curated NAD language profiles from Desktop/NAD (including Slovak!),
   preserving 100% mathematical parity with Dziubalska-Kolaczyk et al. (2014, 2019).
2. All open-access phonological inventories from PHOIBLE 2.0 (Moran & McCloy 2019)
   enriched with Glottolog metadata (family, macroarea, coordinates) and full
   bibliographic citations from phoible_sources.bib (AccStack provenance standard).

Each PHOIBLE language is deterministically mapped onto BOTH:
- Revised NAD scale (17-point MOA x 9-point POA, including specific vowels)
- Classic NAD scale (5-point MOA x 5-point POA, with generic V)

Outputs compact chunked JSON files under web/data/ for instant static hosting on web.amu.edu.pl.
"""

from __future__ import annotations

import csv
import io
import json
import pathlib
import re
import unicodedata
import zipfile
from collections import defaultdict
from datetime import datetime, timezone

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data_raw"
OUT_DATA = BASE_DIR / "web" / "data"
OUT_CHUNKS = OUT_DATA / "chunks"
OUT_CHUNKS.mkdir(parents=True, exist_ok=True)

UAM_DB_DIR = pathlib.Path(r"C:\Users\lszos\Desktop\NAD\kalkulator_NAD-master_old\kalkulator_NAD-master\db")
UAM_SLOVAK_JSON = pathlib.Path(r"C:\Users\lszos\Desktop\NAD\Slovak\slov.json")

# Map legacy single-char placeholder keys back to true IPA symbols per UAM language
# (from original calculator.js tempSymbols())
LEGACY_KEY_TO_IPA_BY_LANG = {
    "pl": {"T": "t͡ʂ", "D": "d͡ʐ", "J": "j̃", "W": "w̃"},
    "pl-new": {"T": "t͡ʂ", "D": "d͡ʐ"},
    "de": {"P": "pf"},
    "hr": {"T": "t̪", "D": "d̪", "C": "ʦ̪", "Q": "ʣ̪"},
    "ge": {"B": "p’", "S": "t’", "K": "k’", "Q": "q’", "Z": "ʦ’", "X": "ʧ’"},
    "rus": {"T": "t͡ʂ", "D": "d͡ʐ"},
    "ukr": {"T": "t͡ʂ", "D": "d͡ʐ"},
    "bel": {"T": "t͡ʂ", "D": "d͡ʐ"},
    "custom": {"T": "t̪", "D": "d̪", "C": "ʦ̪", "Q": "ʣ̪"},
}

# Curated metadata for UAM reference languages
# Note: English and Polish bundle BOTH Classic (default, without vowels V) and Revised (extended, with vowels 17x9)
# so researchers can switch seamlessly with a single toggle.
UAM_METADATA = [
    ("eng", "English (AMU Curated)", "stan1293", "eng", "Indo-European", "Eurasia", "classic", "eng-new",
     "Dziubalska-Kołaczyk, K., Pietrala, D., & Aperliński, G. (2014/2019). NAD Phonotactic Calculator (English Basic & Extended/Revised). AMU Poznań."),
    ("pl", "Polish (AMU Curated)", "poli1260", "pol", "Indo-European", "Eurasia", "classic", "pl-new",
     "Dziubalska-Kołaczyk, K., Pietrala, D., & Aperliński, G. (2014/2019). NAD Phonotactic Calculator (Polish Basic & Extended/Revised). AMU Poznań."),
    ("de", "German (AMU Curated)", "stan1295", "deu", "Indo-European", "Eurasia", "classic", None,
     "Dziubalska-Kołaczyk, K. et al. / AMU Poznań & University of Vienna (German NAD profile)."),
    ("ukr", "Ukrainian (AMU Curated)", "ukra1253", "ukr", "Indo-European", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Ukrainian profile; Kononenko-Szoszkiewicz et al.)."),
    ("rus", "Russian (AMU Curated)", "russ1263", "rus", "Indo-European", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Russian profile)."),
    ("hr", "Croatian (AMU Curated)", "croa1245", "hrv", "Indo-European", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Croatian profile)."),
    ("slov", "Slovak (AMU Draft)", "slov1269", "slk", "Indo-European", "Eurasia", "classic", None,
     "AMU Poznań / Slovak NAD draft (from Desktop/NAD/Slovak/slov.json; includes syllabic sonorants ṛ, l̩ and affricates ts, dz)."),
    ("bel", "Belarusian (AMU Curated)", "bela1254", "bel", "Indo-European", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Belarusian profile)."),
    ("ge", "Georgian (AMU Curated)", "nucl1302", "kat", "Kartvelian", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Georgian profile, incl. ejectives)."),
    ("turk", "Turkish (AMU Curated)", "nucl1301", "tur", "Turkic", "Eurasia", "classic", None,
     "AMU Poznań NAD Phonotactic Calculator (Turkish profile; IDUB project, Dziubalska-Kołaczyk et al.)."),
    ("custom", "User-Defined (Universal IPA Sandbox)", "", "", "Custom", "Global", "classic", None,
     "Editable IPA sandbox from AMU Poznań NAD Calculator (customize any MOA/POA value live)."),
]

# Preferred PHOIBLE source priority when a Glottocode has multiple inventories
SOURCE_PRIORITY = {"ph": 1, "ea": 2, "spa": 3, "upsid": 4, "saphon": 5, "aa": 6, "ra": 7, "er": 8}

SOURCE_FULL_NAMES = {
    "ph": "PHOIBLE primary literature (Moran & McCloy)",
    "ea": "Eurasian Phonological Inventories (Nikolaev et al.)",
    "spa": "Stanford Phonology Archive",
    "upsid": "UCLA Phonological Segment Inventory Database (Maddieson)",
    "saphon": "South American Phonological Inventory Database (Michael et al.)",
    "aa": "Alphabets of Africa (Chanard)",
    "ra": "Rama / Australian & Pacific Inventories",
    "er": "North American Phonological Inventories",
}


def parse_bibtex(bib_path: pathlib.Path) -> dict[str, str]:
    """Extract compact Author (Year). Title citation strings from phoible_sources.bib."""
    text = bib_path.read_text(encoding="utf-8", errors="replace")
    citations: dict[str, str] = {}
    entries = re.split(r"\n(?=@\w+\{)", text)
    for entry in entries:
        m = re.match(r"@\w+\{([^,]+),", entry.strip())
        if not m:
            continue
        key = m.group(1).strip()

        def get_field(fname: str) -> str:
            fm = re.search(rf"\b{fname}\s*=\s*\{{([^{{}}]*(?:\{{[^{{}}]*\}}[^{{}}]*)*)\}}", entry, re.IGNORECASE | re.DOTALL)
            if not fm:
                fm = re.search(rf'\b{fname}\s*=\s*"([^"]*)"', entry, re.IGNORECASE | re.DOTALL)
            if not fm:
                return ""
            val = re.sub(r"\s+", " ", fm.group(1)).strip()
            val = val.replace("{", "").replace("}", "")
            return val

        author = get_field("author") or get_field("editor") or "Unknown"
        year = get_field("year") or "n.d."
        title = get_field("title") or ""
        if len(author) > 70:
            author = author.split(" and ")[0].strip() + " et al."
        if len(title) > 120:
            title = title[:117] + "..."
        citations[key] = f"{author} ({year}). {title}".strip()
    return citations


def has_plus(val: str) -> bool:
    """PHOIBLE encodes contour/complex features like '-,+' or '+,-'; check if '+' occurs."""
    return "+" in (val or "")


def first_plus(val: str) -> bool:
    """Check if the primary (first) value is '+'."""
    if not val:
        return False
    return val.split(",")[0].strip() == "+"


def map_phoible_segment_revised(row: dict[str, str]) -> dict | None:
    """
    Deterministic mapping from PHOIBLE 2.0 37-feature vector -> Dziubalska-Kolaczyk Revised NAD
    (17-point MOA x 9-point POA, including vowels).
    """
    seg_class = row["SegmentClass"]
    if seg_class not in ("consonant", "vowel"):
        return None  # skip suprasegmental 'tone'

    phoneme = row["Phoneme"].strip()
    if not phoneme:
        return None

    voiced = has_plus(row["periodicGlottalSource"])
    lx = 1 if voiced else 0

    if seg_class == "vowel":
        son = 1
        is_vowel = True
        is_high = has_plus(row["high"])
        is_low = has_plus(row["low"])
        is_front = has_plus(row["front"])
        is_back = has_plus(row["back"])
        is_round = has_plus(row["round"])

        # Revised MOA for vowels (1..5):
        # 5 = HI INT (ɨ, ʉ), 4 = MID INT (ə, ɜ, ʌ, ɘ, ɵ), 3 = HI PER (i, y, ɪ, u, ʊ, ɯ),
        # 2 = MID PER (e, ø, ɛ, œ, o, ɔ, ɤ), 1 = LOW (a, æ, ɑ, ɒ, ɶ)
        base_char = unicodedata.normalize("NFD", phoneme)[0]
        if is_low or base_char in ("a", "æ", "ɑ", "ɒ", "ɶ", "ɐ"):
            moa = 1
        elif is_high:
            if not is_front and not is_back:
                moa = 5  # HI INT (ɨ, ʉ)
            else:
                moa = 3  # HI PER (i, u, ɪ, ʊ, y, ɯ)
        else:
            # Mid vowels
            if (not is_front and not is_back) or base_char in ("ə", "ɜ", "ɞ", "ɘ", "ɵ", "ʌ"):
                moa = 4  # MID INT
            else:
                moa = 2  # MID PER

        # Revised POA for vowels (aligned with eng-new.json & pl-new.json):
        # High back rounded (u, ʊ) -> labial-velar (1+7)/2 = 4.0
        # Low back (ɑ) -> radical = 8
        # Back non-low (ɔ, o, ɒ, ɤ, ɯ) -> velar = 7
        # Front rounded (y, ø, œ) -> labial-palatal (1+6)/2 = 3.5  (or 6 if unrounded)
        # Front & central -> palatal = 6
        if is_back and is_low and not is_round:
            poa = 8  # radical (ɑ)
        elif is_high and is_back and is_round:
            poa = 4  # labial-velar (u, ʊ)
        elif is_back:
            poa = 7  # velar (ɔ, o, ɒ, ɯ, ɤ)
        elif is_front and is_round:
            poa = 3.5  # labial-palatal (y, ø, œ)
        else:
            poa = 6  # palatal (i, ɨ, e, ɛ, ə, ʌ, æ, a)

        return {"poa": poa, "moa": moa, "lx": lx, "son": son, "isVowel": is_vowel}

    # Consonant mapping
    is_vowel = False
    is_son = has_plus(row["sonorant"])
    son = 1 if is_son else 0

    is_nasal = has_plus(row["nasal"])
    is_trill = has_plus(row["trill"])
    is_lateral = has_plus(row["lateral"])
    is_tap = has_plus(row["tap"])
    is_approx = has_plus(row["approximant"])
    is_cont = has_plus(row["continuant"])
    is_delrel = has_plus(row["delayedRelease"])
    is_coronal = has_plus(row["coronal"])

    # Revised MOA for consonants (6..17):
    if is_son:
        if is_nasal:
            moa = 11  # NASAL
        elif is_trill:
            moa = 10  # TRILL
        elif is_lateral:
            moa = 9   # LATERAL
        elif is_tap:
            moa = 8   # FLAP / TAP
        elif is_coronal and is_approx:
            moa = 7   # RHOTIC APPROXIMANT (ɹ, ɻ)
        else:
            moa = 6   # GLIDE (j, w, ɥ, ʋ, ɰ)
    else:
        # Obstruent: Voiceless (17 stop, 16 affricate, 15 fricative)
        #            Voiced    (14 stop, 13 affricate, 12 fricative)
        is_affricate = (not first_plus(row["continuant"])) and is_delrel
        is_fricative = first_plus(row["continuant"]) and not is_affricate
        if is_affricate:
            moa = 13 if voiced else 16
        elif is_fricative:
            moa = 12 if voiced else 15
        else:
            moa = 14 if voiced else 17

    # Revised POA for consonants (1..9):
    is_labial = has_plus(row["labial"])
    is_labiodental = has_plus(row["labiodental"])
    is_dorsal = has_plus(row["dorsal"])
    is_anterior = has_plus(row["anterior"])
    is_distributed = has_plus(row["distributed"])
    is_front = has_plus(row["front"])
    is_back = has_plus(row["back"])
    is_high = has_plus(row["high"])
    is_epilaryngeal = has_plus(row["epilaryngealSource"])
    is_rtr = has_plus(row["retractedTongueRoot"])
    is_glottal = has_plus(row["spreadGlottis"]) or has_plus(row["constrictedGlottis"])

    nfd = unicodedata.normalize("NFD", phoneme)
    has_dental_diacritic = "\u032A" in nfd  # combining bridge below (̪)

    # Double articulations first (labial-velar / labial-palatal)
    if is_labial and is_dorsal and not is_coronal and not is_labiodental:
        if is_front and not is_back:
            poa = 3.5  # labial-palatal (1+6)/2
        else:
            poa = 4.0  # labial-velar (1+7)/2 (e.g. w, kp, gb)
    elif is_labiodental:
        poa = 2  # labio-dental
    elif is_labial and not is_coronal:
        poa = 1  # bilabial
    elif is_coronal:
        if has_dental_diacritic or (is_anterior and is_distributed and not has_plus(row["strident"]) and not (is_dorsal and is_front)):
            poa = 3  # inter-dental / dental (θ, ð, t̪, d̪)
        elif (not is_anterior) or (is_dorsal and is_front and has_plus(row["strident"])):
            poa = 5  # post-alveolar / retroflex / alveolo-palatal (ʃ, ʒ, ʧ, ʤ, ʂ, ɕ, ʑ, ɹ)
        else:
            poa = 4  # alveolar (t, d, s, z, n, l, r, ɾ)
    elif is_dorsal:
        if is_back and not is_high:
            poa = 8  # uvular / radical (q, ɢ, χ, ʁ, ɴ, ʀ)
        elif is_front and not is_back:
            poa = 6  # palatal (j, c, ɟ, ç, ʝ, ʎ, ɲ)
        else:
            poa = 7  # velar (k, ɡ, x, ɣ, ŋ)
    elif is_epilaryngeal or is_rtr:
        poa = 8  # radical / pharyngeal / epiglottal (ħ, ʕ)
    elif is_glottal:
        poa = 9  # glottal (ʔ, h, ɦ)
    else:
        poa = 4  # safe fallback

    return {"poa": poa, "moa": moa, "lx": lx, "son": son, "isVowel": is_vowel}


def revised_to_classic(seg: dict) -> dict:
    """Project a Revised NAD (17x9) consonant segment onto Classic NAD (5x5)."""
    if seg["isVowel"]:
        return {"poa": 0, "moa": 0, "lx": 1, "son": 1, "isVowel": True}

    moa_map = {
        17: 5.0, 14: 5.0,  # Stop
        16: 4.5, 13: 4.5,  # Affricate
        15: 4.0, 12: 4.0,  # Fricative
        11: 3.0,           # Nasal
        9: 2.5,            # Lateral liquid
        10: 2.0, 8: 2.0, 7: 2.0,  # Rhotic liquid
        6: 1.0,            # Glide
    }
    poa_map = {
        1: 1.0,    # bilabial
        2: 1.5,    # labiodental
        3: 2.0,    # dental
        4: 2.0,    # alveolar (except labial-velar -> handled below)
        3.5: 2.0,  # labial-palatal (1+3)/2
        5: 2.5,    # postalveolar
        6: 3.0,    # palatal
        7: 3.5,    # velar
        8: 4.0,    # radical / uvular
        9: 5.0,    # glottal
    }
    poa_rev = seg["poa"]
    # Preserve labial-velar average (1 + 3.5)/2 = 2.25 for classic scale when glide/labial-velar
    if poa_rev == 4.0 and seg["moa"] == 6:
        poa_cls = 2.25
    else:
        poa_cls = poa_map.get(poa_rev, 2.0)
    return {
        "poa": poa_cls,
        "moa": moa_map.get(seg["moa"], 3.0),
        "lx": seg["lx"],
        "son": seg["son"],
        "isVowel": False,
    }


def load_single_uam_file(code: str) -> tuple[dict, dict]:
    json_path = UAM_SLOVAK_JSON if code == "slov" else (UAM_DB_DIR / f"{code}.json")
    raw = json.loads(json_path.read_text(encoding="utf-8"))["segments"]
    remap = LEGACY_KEY_TO_IPA_BY_LANG.get(code, {})
    segments = {}
    aliases = {}
    for k, v in raw.items():
        ipa_key = remap.get(k, k)
        segments[ipa_key] = {
            "poa": float(v["poa"]),
            "moa": float(v["moa"]),
            "lx": int(v.get("lx", 0)),
            "son": int(v.get("son", 0)),
            "isVowel": bool(v.get("isVowel", False)),
        }
        if ipa_key != k:
            aliases[k] = ipa_key
    if code == "eng-new":
        for long_v, short_v in [("ɛː", "ɛ"), ("uː", "u"), ("ɔː", "ɔ"), ("ɑː", "ɑ"), ("iː", "i")]:
            if short_v in segments:
                aliases[long_v] = short_v
    return segments, aliases


def load_uam_languages() -> tuple[list[dict], dict[str, dict]]:
    """Load all 11 curated UAM NAD language profiles (English & Polish bundle BOTH Classic + Revised!)."""
    catalog_entries = []
    chunk_data = {}

    # Load Glottolog coordinates for UAM languages too
    glotto_coords = {}
    with (RAW_DIR / "cldf_languages.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["Latitude"] and row["Longitude"]:
                glotto_coords[row["Glottocode"]] = (round(float(row["Latitude"]), 3), round(float(row["Longitude"]), 3))

    for code, name, glotto, iso, family, macroarea, default_scale, rev_code, citation in UAM_METADATA:
        json_path = UAM_SLOVAK_JSON if code == "slov" else (UAM_DB_DIR / f"{code}.json")
        if not json_path.exists():
            print(f"  [WARN] Missing UAM file: {json_path}")
            continue

        classic_segs, classic_aliases = load_single_uam_file(code)
        seg_bundle = {"classic": classic_segs}
        alias_bundle = dict(classic_aliases)
        scales = ["classic"]

        if rev_code and (UAM_DB_DIR / f"{rev_code}.json").exists():
            rev_segs, rev_aliases = load_single_uam_file(rev_code)
            seg_bundle["revised"] = rev_segs
            alias_bundle.update(rev_aliases)
            scales.append("revised")

        lang_id = f"uam_{code}"
        ref_segs = seg_bundle.get("revised", classic_segs)
        n_cons = sum(1 for s in ref_segs.values() if not s["isVowel"])
        n_vow = sum(1 for s in ref_segs.values() if s["isVowel"])

        lat_lon = glotto_coords.get(glotto, (None, None))
        entry_meta = {
            "id": lang_id,
            "name": name,
            "glottocode": glotto,
            "iso6393": iso,
            "family": family,
            "macroarea": macroarea,
            "lat": lat_lon[0],
            "lon": lat_lon[1],
            "tier": "uam_curated",
            "defaultScale": default_scale,
            "scales": scales,
            "consonants": n_cons,
            "vowels": n_vow,
            "chunk": "uam",
            "sourceDb": "AMU Poznań NAD",
        }
        catalog_entries.append(entry_meta)
        chunk_data[lang_id] = {
            **entry_meta,
            "citation": citation,
            "sources": [{"db": "AMU Poznań NAD", "citation": citation}],
            "notes": (
                "Draft Slovak NAD profile imported from Desktop/NAD/Slovak/slov.json (multi-char ts, dz, l̩ supported natively)."
                if code == "slov"
                else (
                    "Verified AMU reference profile supporting both Basic/Classic NAD (without vowels, generic V) and Extended/Revised NAD (with vowels, 17x9 MOA/POA)."
                    if len(scales) == 2
                    else "Verified AMU reference profile — exact 100% parity with original AMU NAD Calculator (apiejh/kalkulator_NAD)."
                )
            ),
            "aliases": alias_bundle,
            "segments": seg_bundle,
        }
    return catalog_entries, chunk_data


def build_phoible_languages(uam_chunk: dict) -> tuple[list[dict], dict[str, dict], dict]:
    """Process PHOIBLE 2.0 -> AccStack-style multilingual catalog + planted-truth audit."""
    # 1. Load Glottolog language metadata
    glotto_meta = {}
    with (RAW_DIR / "cldf_languages.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            glotto_meta[row["Glottocode"]] = {
                "name": row["Name"],
                "macroarea": row["Macroarea"] or "Unknown",
                "family": row["Family_Name"] or "Isolate / Unclassified",
                "iso6393": row["ISO639P3code"] or "",
                "lat": float(row["Latitude"]) if row["Latitude"] else None,
                "lon": float(row["Longitude"]) if row["Longitude"] else None,
            }

    # 2. Load InventoryID -> BibTeX keys and full citations
    inv_bibkeys = defaultdict(list)
    with (RAW_DIR / "InventoryID-Bibtex.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            inv_bibkeys[row["InventoryID"]].append(row["BibtexKey"])
    bib_citations = parse_bibtex(RAW_DIR / "phoible_sources.bib")

    # 3. Group all PHOIBLE rows by Glottocode -> InventoryID
    by_glotto: dict[str, dict[str, list[dict]]] = defaultdict(lambda: defaultdict(list))
    with zipfile.ZipFile(RAW_DIR / "phoible.csv.zip") as z:
        with z.open("phoible.csv") as f:
            reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8"))
            for row in reader:
                gc = row["Glottocode"].strip()
                if not gc or gc == "NA":
                    continue
                by_glotto[gc][row["InventoryID"]].append(row)

    catalog_entries = []
    chunks_by_letter: dict[str, dict] = defaultdict(dict)

    # Planted-truth audit containers
    audit_report = {}

    for gc, invs in sorted(by_glotto.items()):
        # Pick best inventory: must have consonants & vowels; prefer curated source priority, then reasonable size
        def inv_score(item):
            inv_id, rows = item
            src = rows[0]["Source"]
            n_c = sum(1 for r in rows if r["SegmentClass"] == "consonant")
            n_v = sum(1 for r in rows if r["SegmentClass"] == "vowel")
            has_both = 0 if (n_c >= 5 and n_v >= 2) else 1
            return (has_both, SOURCE_PRIORITY.get(src, 99), -n_c)

        best_inv_id, best_rows = min(invs.items(), key=inv_score)
        src_code = best_rows[0]["Source"]
        gm = glotto_meta.get(gc, {})
        lang_name = gm.get("name") or best_rows[0]["LanguageName"] or gc
        family = gm.get("family") or "Isolate / Unclassified"
        macroarea = gm.get("macroarea") or "Unknown"
        iso = gm.get("iso6393") or (best_rows[0]["ISO6393"] if best_rows[0]["ISO6393"] != "NA" else "")

        rev_segments = {}
        cls_segments = {}
        for r in best_rows:
            mapped = map_phoible_segment_revised(r)
            if not mapped:
                continue
            ph = r["Phoneme"].strip()
            # Keep first occurrence if duplicate phoneme glyph
            if ph not in rev_segments:
                rev_segments[ph] = mapped
                if not mapped["isVowel"]:
                    cls_segments[ph] = revised_to_classic(mapped)

        if sum(1 for s in rev_segments.values() if not s["isVowel"]) < 3:
            continue

        # Always include generic vowel V in Classic NAD, and also as convenience option in Revised
        cls_segments["V"] = {"poa": 0, "moa": 0, "lx": 1, "son": 1, "isVowel": True}

        n_cons = sum(1 for s in rev_segments.values() if not s["isVowel"])
        n_vow = sum(1 for s in rev_segments.values() if s["isVowel"])

        # Collect bibliographic citations across all inventories of this language (AccStack provenance!)
        all_sources = []
        seen_keys = set()
        for inv_id, rows in invs.items():
            s_code = rows[0]["Source"]
            bkeys = inv_bibkeys.get(inv_id, [])
            for bk in bkeys:
                if (inv_id, bk) in seen_keys:
                    continue
                seen_keys.add((inv_id, bk))
                all_sources.append({
                    "inventoryId": inv_id,
                    "primary": inv_id == best_inv_id,
                    "db": f"PHOIBLE 2.0 ({s_code.upper()})",
                    "bibkey": bk,
                    "citation": bib_citations.get(bk, bk),
                })
        if not all_sources:
            all_sources.append({
                "inventoryId": best_inv_id,
                "primary": True,
                "db": f"PHOIBLE 2.0 ({src_code.upper()})",
                "bibkey": "",
                "citation": f"{SOURCE_FULL_NAMES.get(src_code, src_code)} via PHOIBLE 2.0 (Moran & McCloy 2019), Inventory {best_inv_id}.",
            })

        # Determine chunk key by normalized first letter of language name
        first_ch = unicodedata.normalize("NFKD", lang_name)[0].lower()
        chunk_key = f"p_{first_ch}" if ("a" <= first_ch <= "z") else "p_other"
        lang_id = f"phoible_{gc}"

        entry_meta = {
            "id": lang_id,
            "name": lang_name,
            "glottocode": gc,
            "iso6393": iso,
            "family": family,
            "macroarea": macroarea,
            "lat": round(gm["lat"], 3) if gm.get("lat") is not None else None,
            "lon": round(gm["lon"], 3) if gm.get("lon") is not None else None,
            "tier": "phoible_auto",
            "defaultScale": "classic",
            "scales": ["classic", "revised"],
            "consonants": n_cons,
            "vowels": n_vow,
            "inventoriesInPhoible": len(invs),
            "chunk": chunk_key,
            "sourceDb": f"PHOIBLE ({src_code.upper()})",
        }
        catalog_entries.append(entry_meta)
        # Generate unambiguous broad-IPA aliases (strip dental/retracted/advanced/apical/laminal/tie-bar diacritics
        # ONLY when the broad form is not already a distinct phoneme AND maps to a unique narrow phoneme).
        STRIP_DIACRITICS = {"\u032A", "\u0320", "\u031F", "\u033A", "\u033B", "\u0361", "\u035C"}
        broad_candidates: dict[str, list[str]] = defaultdict(list)
        for ph in rev_segments:
            nfd = unicodedata.normalize("NFD", ph)
            broad = unicodedata.normalize("NFC", "".join(ch for ch in nfd if ch not in STRIP_DIACRITICS))
            if broad and broad != ph and broad not in rev_segments:
                broad_candidates[broad].append(ph)
        phoible_aliases = {b: cands[0] for b, cands in broad_candidates.items() if len(cands) == 1}

        chunks_by_letter[chunk_key][lang_id] = {
            **entry_meta,
            "primaryInventoryId": best_inv_id,
            "glottologUrl": f"https://glottolog.org/resource/languoid/id/{gc}",
            "phoibleUrl": f"https://phoible.org/inventories/view/{best_inv_id}",
            "citation": all_sources[0]["citation"],
            "sources": all_sources[:8],
            "notes": (
                f"Auto-mapped from PHOIBLE 2.0 inventory {best_inv_id} ({SOURCE_FULL_NAMES.get(src_code, src_code)}) "
                "using deterministic distinctive-feature rules aligned with Dziubalska-Kołaczyk's Revised (17x9) and Classic (5x5) NAD scales. "
                "Per AccStack verification protocol, researchers should verify language-specific coronal/allophonic details against the cited grammar."
            ),
            "aliases": phoible_aliases,
            "segments": {
                "revised": rev_segments,
                "classic": cls_segments,
            },
        }

        # Planted-truth audit against UAM curated English & Polish Revised NAD!
        if gc in ("stan1293", "poli1260"):
            uam_key = "uam_eng" if gc == "stan1293" else "uam_pl"
            uam_segs = uam_chunk[uam_key]["segments"]["revised"]
            overlap = sorted(set(uam_segs.keys()) & set(rev_segments.keys()))
            moa_exact = sum(1 for k in overlap if uam_segs[k]["moa"] == rev_segments[k]["moa"])
            poa_exact = sum(1 for k in overlap if uam_segs[k]["poa"] == rev_segments[k]["poa"])
            son_exact = sum(1 for k in overlap if uam_segs[k]["son"] == rev_segments[k]["son"])
            diffs = [
                {"phoneme": k, "uam": uam_segs[k], "phoible_auto": rev_segments[k]}
                for k in overlap
                if (uam_segs[k]["moa"] != rev_segments[k]["moa"] or uam_segs[k]["poa"] != rev_segments[k]["poa"])
            ]
            audit_report[gc] = {
                "uam_reference": uam_key,
                "phoible_inventory": best_inv_id,
                "overlap_phonemes": len(overlap),
                "son_exact": f"{son_exact}/{len(overlap)}",
                "moa_exact": f"{moa_exact}/{len(overlap)}",
                "poa_exact": f"{poa_exact}/{len(overlap)}",
                "differences": diffs,
            }

    return catalog_entries, chunks_by_letter, audit_report


def main() -> None:
    print("Loading UAM curated languages...")
    uam_catalog, uam_chunk = load_uam_languages()
    print(f"  Loaded {len(uam_catalog)} UAM curated profiles.")

    print("Building PHOIBLE 2.0 multilingual catalog...")
    phoible_catalog, phoible_chunks, audit_report = build_phoible_languages(uam_chunk)
    print(f"  Built {len(phoible_catalog)} PHOIBLE languages across {len(phoible_chunks)} chunks.")

    # Write chunks (.json for HTTP hosting + .js mirrors for direct file:/// local opening!)
    uam_json_str = json.dumps(uam_chunk, ensure_ascii=False, separators=(",", ":"))
    (OUT_CHUNKS / "uam.json").write_text(uam_json_str, encoding="utf-8")
    (OUT_CHUNKS / "uam.js").write_text(
        f"window.__NAD_CHUNKS__=window.__NAD_CHUNKS__||{{}};window.__NAD_CHUNKS__['uam']={uam_json_str};",
        encoding="utf-8",
    )
    total_chunk_bytes = (OUT_CHUNKS / "uam.json").stat().st_size
    for ck, data in sorted(phoible_chunks.items()):
        s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        p = OUT_CHUNKS / f"{ck}.json"
        p.write_text(s, encoding="utf-8")
        (OUT_CHUNKS / f"{ck}.js").write_text(
            f"window.__NAD_CHUNKS__=window.__NAD_CHUNKS__||{{}};window.__NAD_CHUNKS__['{ck}']={s};",
            encoding="utf-8",
        )
        total_chunk_bytes += p.stat().st_size

    # Write master catalog (.json + .js mirror for direct file:/// opening)
    all_entries = uam_catalog + sorted(phoible_catalog, key=lambda x: x["name"].lower())
    families = sorted({e["family"] for e in all_entries if e["family"]})
    macroareas = sorted({e["macroarea"] for e in all_entries if e["macroarea"]})

    catalog_obj = {
        "version": "1.0.0",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "stats": {
            "totalLanguages": len(all_entries),
            "uamCurated": len(uam_catalog),
            "phoibleAuto": len(phoible_catalog),
            "families": len(families),
            "macroareas": macroareas,
        },
        "families": families,
        "macroareas": macroareas,
        "languages": all_entries,
    }
    catalog_str = json.dumps(catalog_obj, ensure_ascii=False, separators=(",", ":"))
    catalog_path = OUT_DATA / "catalog.json"
    catalog_path.write_text(catalog_str, encoding="utf-8")
    (OUT_DATA / "catalog.js").write_text(f"window.__NAD_CATALOG__={catalog_str};", encoding="utf-8")

    # Write planted-truth audit report
    audit_path = BASE_DIR / "docs" / "planted_truth_audit.json"
    audit_path.write_text(json.dumps(audit_report, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"\n=== BUILD COMPLETE ===")
    print(f"Catalog: {catalog_path} ({catalog_path.stat().st_size / 1024:.1f} KB)")
    print(f"Chunks:  {len(phoible_chunks) + 1} files ({total_chunk_bytes / (1024 * 1024):.2f} MB total)")
    print(f"\n=== PLANTED-TRUTH AUDIT (PHOIBLE auto vs UAM Revised) ===")
    for gc, rep in audit_report.items():
        print(f"  {gc} ({rep['uam_reference']}): overlap={rep['overlap_phonemes']} | SON={rep['son_exact']} | MOA={rep['moa_exact']} | POA={rep['poa_exact']}")
        for d in rep["differences"]:
            print(f"    diff '{d['phoneme']}': UAM(moa={d['uam']['moa']},poa={d['uam']['poa']}) vs AUTO(moa={d['phoible_auto']['moa']},poa={d['phoible_auto']['poa']})")


if __name__ == "__main__":
    main()
