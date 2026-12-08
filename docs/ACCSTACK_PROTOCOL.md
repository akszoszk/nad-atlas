# Protokół proweniencji i weryfikacji (styl BootLoops / AccStack)

Projekt **NAD_AccStack** adaptuje kluczowe zasady metodologii **AccStack** (Schwartz, Ryan, Gordon, Pater, Hyman 2026) i **BootLoops** (arXiv:2610.02286) do badań nad zbitkami spółgłoskowymi:

1. **Jawne rozdzielenie poziomów weryfikacji (*Provenance Tiers*):**
   * `UAM Curated Reference` (13 profili): zweryfikowane przez zespół UAM Poznań w oparciu o literaturę fonologiczną danego języka; 100% zgodności z `apiejh/kalkulator_NAD`.
   * `PHOIBLE 2.0 Auto-Mapped` (2 175 języków): wygenerowane deterministycznie z cech dystynktywnych **PHOIBLE 2.0** (Moran & McCloy 2019), powiązane z **Glottolog** (rodzina, makroobszar, Glottocode) oraz pełnymi cytowaniami z `phoible_sources.bib`.
2. **Deterministyczne reguły zamiast „zgadywania” przez LLM:**
   * Wartości MOA i POA dla każdego z 2 175 języków są wyliczane przez jawny, audytowalny kod (`scripts/02_build_languages.py`) z wektora 37 cech dystynktywnych PHOIBLE — nie są halucynowane przez model językowy.
3. **Kontrola *Planted Truth* (zgodna z dyscypliną BootLoops):**
   * Ten sam deterministyczny maper został przetestowany na inwentarzach PHOIBLE dla języka polskiego (`poli1260`) i angielskiego (`stan1293`) i porównany z ręcznymi profilami UAM (`pl-new`, `eng-new`).
   * Wynik (zapisany w `docs/planted_truth_audit.json`): **43/43 fonemów (100%) zgodnych dokładnie w SON, MOA i POA**.
4. **Dalsza ścieżka weryfikacji eksperckiej (jak w AccStack):**
   * Badacz otwierający dowolny język z PHOIBLE widzi link do Glottolog, numer inwentarza PHOIBLE oraz cytowania gramatyk źródłowych.
   * Może na żywo skorygować dowolne wartości POA/MOA (np. artykulację zębową vs dziąsłową lub specyficzne alofony) i wyeksportować zweryfikowany plik JSON (`Export Profile JSON`), promując język do poziomu `UAM Curated`.
