# NAD Atlas — Global Net Auditory Distance (NAD) Phonotactic Calculator & World Map

**Live Application (GitHub Pages):** **[https://akszoszk.github.io/nad-atlas/](https://akszoszk.github.io/nad-atlas/)**

**NAD Atlas** is a modern, fully static multilingual phonotactic calculator and interactive world language atlas implementing **Net Auditory Distance (NAD)** within **Beats-and-Binding (B&B) Phonology** (Dziubalska-Kołaczyk, 2002, 2009, 2014, 2019). Developed by [Alona Kononenko-Szoszkiewicz (`akszoszk`)](https://akszoszk.github.io/) at Adam Mickiewicz University, Poznań, it preserves **100% computational parity (42/42 automated verification tests)** with the original AMU NAD Phonotactic Calculator ([`apiejh/kalkulator_NAD`](https://github.com/apiejh/kalkulator_NAD)) while scaling to **2,186 world languages** (**2,181 geolocated** on an interactive world map).

> **Adapted from AccStack & BootLoops Methodology:** The provenance architecture, deterministic feature-mapping pipeline, primary-source citation tracking, and planted-truth verification audit in NAD Atlas are directly inspired by and adapted from [**AccStack**](https://accstack.org/) (Schwartz, Ryan, Gordon, Pater, & Hyman, 2026) and [**BootLoops**](https://bootloops.ai/) ([`@BootLoops-ai/bootloops`](https://github.com/BootLoops-ai/bootloops) & [`@BootLoops-ai/skills`](https://github.com/BootLoops-ai/skills); Schwartz, 2026, `arXiv:2610.02286`).

---

## Key Features

- **2,186 Languages Across Explicit Provenance Tiers:**
  - **11 UAM Curated Reference Profiles:** English, Polish, German, Ukrainian, Russian, Croatian, Belarusian, Georgian, Turkish, Slovak (UAM draft), plus a User-Defined Universal IPA Sandbox.
  - **2,175 PHOIBLE 2.0 Auto-Mapped Inventories:** Deterministically derived from PHOIBLE 2.0's 37 distinctive features and linked to **Glottolog 5.3** coordinates, families, macroareas, and primary source grammars.
- **Basic & Extended NAD Toggle:**
  - **Basic / Classic NAD (Dziubalska-Kołaczyk, 2014):** 5-pt MOA × 5-pt POA scale with a generic vowel `V`.
  - **Extended / Revised NAD (Dziubalska-Kołaczyk, 2019+):** Fine-grained 17-pt MOA × 9-pt POA scale incorporating individual language-specific vowels.
- **Six B&B Word Positions:** Initial (`CCV`, `CCCV`), medial (`VCCV`, `VCCCV`), and final (`VCC`, `VCCC`).
- **Research & Export Modules:** Optional **(mor)phonotactic tagging** (*Phonotactic* / *Morphonotactic* / *Both*), **Preferability Index (NAD Product)** sorting, component-level MOA/POA/S/O indices, live-editable IPA matrices, and Excel-ready **CSV / JSON export**.
- **Interactive World Language Map:** 2,181 geolocated languages plotted over Natural Earth borders, filterable by Glottolog macroarea, concentration density, language family, and provenance tier.

---

## Methodology & Verification

Full formal specifications are documented in [`docs/METHODOLOGY_NAD.md`](docs/METHODOLOGY_NAD.md) and [`docs/ACCSTACK_PROTOCOL.md`](docs/ACCSTACK_PROTOCOL.md):

1. **Exact NAD Formulas (Dziubalska-Kołaczyk 2014, 2019):**
   - Adjacent consonants: `NAD(C1, C2) = |MOA1 − MOA2| + |POA1 − POA2| + S/O`
   - Classic NAD `(C, V)`: `NAD(C, V) = |MOA_C − MOA_V| + S/O`
   - Revised NAD `(C, V)`: `NAD(C, V) = |MOA_C − MOA_V| + |POA_C − POA_V| + S/O`
2. **AccStack / BootLoops-Inspired Open-Provenance Discipline:**
   - **Deterministic mapping (no LLM hallucination):** All MOA, POA, and S/O values across 2,175 PHOIBLE languages are computed by auditable code in [`scripts/02_build_languages.py`](scripts/02_build_languages.py).
   - **Planted-truth validation ([`docs/planted_truth_audit.json`](docs/planted_truth_audit.json)):** Tested against manually curated UAM Polish (`pl-new`) and English (`eng-new`) reference tables with **100% agreement (43/43 overlapping phonemes across SON, MOA, and POA)**.
   - **Exact parity suite ([`scripts/03_verify_nad.py`](scripts/03_verify_nad.py)):** **42/42 automated tests** verifying exact computational parity with `apiejh/kalkulator_NAD`.
   - **Expert-in-the-loop curation:** Linguists can inspect primary source grammar citations, adjust any phoneme's MOA/POA live in the browser, and export curated JSON profiles.

---

## Repository Structure

```text
nad-atlas/
├── web/                          # Deployed static site (GitHub Pages)
│   ├── index.html                # Homepage & hero interactive world atlas
│   ├── calculator.html           # NAD Calculator workspace
│   ├── map.html                  # Full Interactive World Language Map
│   ├── publications.html         # (Mor)phonotactics & NAD bibliography
│   ├── team.html                 # Research team & collaborators
│   ├── about.html                # Origins, methodology, credits & citations
│   ├── css/styles.css
│   ├── js/                       # nad-engine.js, calc-page.js, map-renderer.js, app.js
│   ├── img/                      # Logo & team portraits
│   └── data/                     # catalog.json/js, world-countries.js, publications.js & chunks/
├── docs/
│   ├── METHODOLOGY_NAD.md        # Complete NAD formulas (Classic 2014 + Revised 2019+)
│   ├── ACCSTACK_PROTOCOL.md      # AccStack / BootLoops provenance & validation protocol
│   └── planted_truth_audit.json  # 43/43 (100%) planted-truth audit report
├── data_raw/                     # PHOIBLE 2.0 & Glottolog raw sources + SHA-256 manifest
├── scripts/
│   ├── 01_fetch_phoible.py       # Fetch open sources & record checksums
│   ├── 02_build_languages.py     # Build 2,186-language catalog & JSON chunks
│   ├── 03_verify_nad.py          # 42 parity & regression tests
│   └── serve_local.js            # Local static preview helper
├── .github/workflows/deploy-pages.yml
├── CITATION.cff
└── README.md
```

---

## Run Locally & Reproduce

```bash
# Preview the static web application locally
python -m http.server 8088 --directory web
# Open http://localhost:8088/

# Reproduce data pipeline & verification suite
python scripts/01_fetch_phoible.py
python scripts/02_build_languages.py
python scripts/03_verify_nad.py
```

---

## Credits & Citations

When using NAD Atlas in academic research, please cite the foundational NAD literature, the open-access phonological databases, and the AccStack / BootLoops methodological frameworks:

- **NAD Atlas:** Kononenko-Szoszkiewicz, Alona. 2026. *NAD Atlas: Global Net Auditory Distance Phonotactic Calculator & World Language Map.* Adam Mickiewicz University, Poznań. Available online at [https://akszoszk.github.io/nad-atlas/](https://akszoszk.github.io/nad-atlas/) (Source: [github.com/akszoszk/nad-atlas](https://github.com/akszoszk/nad-atlas)).
- **B&B Phonology:** Dziubalska-Kołaczyk, Katarzyna. 2002. *Beats-and-Binding Phonology.* Frankfurt am Main: Peter Lang.
- **NAD Theory:** Dziubalska-Kołaczyk, Katarzyna. 2014. "Explaining phonotactics using NAD." *Language Sciences* 46: 6–17. [doi:10.1016/j.langsci.2014.06.003](https://doi.org/10.1016/j.langsci.2014.06.003).
- **NAD Phonotactic Calculator:** Dziubalska-Kołaczyk, Katarzyna, Dawid Pietrala, and Grzegorz Aperliński. 2014. *The NAD Phonotactic Calculator – an online tool to calculate cluster preference in English, Polish and other languages.* Faculty of English, Adam Mickiewicz University, Poznań. Repository: [github.com/apiejh/kalkulator_NAD](https://github.com/apiejh/kalkulator_NAD).
- **Revised NAD:** Dziubalska-Kołaczyk, Katarzyna. 2019. "On the structure, survival and change of consonant clusters." *Folia Linguistica Historica* 40(1) / *Folia Linguistica* 53: 107–127. [doi:10.1515/flih-2019-0006](https://doi.org/10.1515/flih-2019-0006).
- **Morphonotactics:** Dressler, Wolfgang U., and Katarzyna Dziubalska-Kołaczyk. 2006. "Proposing morphonotactics." *Italian Journal of Linguistics* 18(2): 249–266.
- **AccStack:** Schwartz, Matthew D., Kevin M. Ryan, Matthew K. Gordon, Joe Pater, and Larry M. Hyman. 2026. "AccStack: An agentically compiled catalog of word stress and tone, with sources." Available at [https://accstack.org/](https://accstack.org/) (Catalog: [https://accstack.org/catalog/](https://accstack.org/catalog/)).
- **BootLoops:** Schwartz, Matthew D. 2026. "BootLoops: an LLM-driven toolkit for exact quantitative science." arXiv preprint [arXiv:2610.02286](https://arxiv.org/abs/2610.02286) · Website: [https://bootloops.ai/](https://bootloops.ai/) · GitHub: [`@BootLoops-ai/bootloops`](https://github.com/BootLoops-ai/bootloops), [`@BootLoops-ai/skills`](https://github.com/BootLoops-ai/skills).
- **PHOIBLE 2.0:** Moran, Steven, and Daniel McCloy (eds.). 2019. *PHOIBLE 2.0.* Jena: Max Planck Institute for the Science of Human History. [https://phoible.org/](https://phoible.org/) (CC BY-SA 3.0).
- **Glottolog 5.3:** Hammarström, Harald, Robert Forkel, Martin Haspelmath, and Sebastian Bank. 2026. *Glottolog 5.3.* Leipzig: Max Planck Institute for Evolutionary Anthropology. [https://glottolog.org/](https://glottolog.org/) (CC BY 4.0).
- **Map Geometry:** Natural Earth. *1:110m Cultural Vectors (Admin 0 – Countries).* Public Domain · [naturalearthdata.com](https://www.naturalearthdata.com/).
