# NAD_AccStack — Dziennik kroków projektu (Step-by-Step Log)

Ten plik dokumentuje chronologicznie wszystkie kroki wykonane przy budowie projektu **NAD_AccStack** (wielojęzycznego kalkulatora Net Auditory Distance opartego na metodologii prof. Katarzyny Dziubalskiej-Kołaczyk oraz protokole proweniencji inspirowanym BootLoops / AccStack).

---

## Krok 1 — Audyt źródeł i metodologii NAD (2026-12-08)
* Przeanalizowano oryginalne repozytorium **AMU NAD Calculator**: `https://github.com/apiejh/kalkulator_NAD` oraz lokalną kopię w `C:\Users\lszos\Desktop\NAD\kalkulator_NAD-master_old`. Potwierdzono identyczność `js/calculator.js` (12 323 B).
* Przeanalizowano portal badawczy `https://alokon1.web.amu.edu.pl/` (instrukcja użycia NAD, podsumowanie badań nad (mor)fonotaktyką w 11 językach, lista publikacji) oraz lokalne materiały (`Idub_nad.docx`, `Idub_turkish.docx`, `Publications.docx`, `15 years of (Mor)phonotactics_07.09.pptx`).
* Zweryfikowano obie skale NAD:
  * **Classic NAD (2014):** MOA `0–5`, POA `0–5`, ogólny symbol samogłoski `V` (`MOA=0, POA=0`).
  * **Revised NAD (2019+, profile `eng-new`, `pl-new`):** 17-stopniowa skala MOA (rozdzielenie obstruentów bezdźwięcznych 17–15 i dźwięcznych 14–12, sonorantów 11–6 oraz 5 poziomów samogłosek 5–1) × 9-stopniowa skala POA (obejmująca również samogłoski, w tym labialno-welarne `w`/`u` = `(1+7)/2 = 4`).
* Zidentyfikowano 4 ograniczenia techniczne w oryginalnym `calculator.js`:
  1. jednoznakowe parsowanie klastrów z kolizyjną mapą `tempSymbols()` (blokowało dodanie m.in. `Slovak/slov.json` ze znakami `ts`, `dz`, `l̩`),
  2. błąd przypisania `else if (i = cluster.length)` w `identifyCluster()` (linia 95),
  3. hardkodowane założenie istnienia `"w"` w `modifyNAD()`,
  4. konieczność ręcznego tworzenia osobnego pliku HTML klawiatury dla każdego nowego języka.

## Krok 2 — Utworzenie struktury projektu `NAD_AccStack`
Utworzono katalog `C:\Users\lszos\Desktop\NAD_AccStack\` o strukturze:
* `data_raw/` — surowe zbiory open-access + `manifest.json` z sumami kontrolnymi SHA-256,
* `scripts/` — powtarzalny pipeline Pythona (`01_fetch_phoible.py`, `02_build_languages.py`, `03_verify_nad.py`),
* `docs/` — dokumentacja metodologii NAD, protokołu AccStack, audytu *planted truth* oraz instrukcja wdrożenia na hosting UAM (`web.amu.edu.pl`),
* `web/` — gotowa, w 100% statyczna strona internetowa (HTML/CSS/JS + podzielone na paczki dane JSON).

## Krok 3 — Pobranie otwartych zbiorów językoznawczych (`scripts/01_fetch_phoible.py`)
Pobrano i zindeksowano (SHA-256 w `data_raw/manifest.json`):
* `phoible.csv.zip` — **PHOIBLE 2.0** (Moran & McCloy 2019, CC BY-SA 3.0): 105 484 wierszy, 3 020 inwentarzy, 2 176 Glottocodów, 37 cech dystynktywnych dla każdego fonemu,
* `cldf_languages.csv` — metadane **Glottolog** (rodzina językowa, makroobszar, współrzędne, ISO 639-3),
* `InventoryID-Bibtex.csv` oraz `phoible_sources.bib` — pełna bibliografia źródeł dla każdego inwentarza.

## Krok 4 — Budowa wielojęzycznego katalogu i mapowania cech (`scripts/02_build_languages.py`)
* Zaimportowano wszystkie **13 profili UAM Curated** z `Desktop/NAD` (w tym niepodpięty dotąd szkic języka słowackiego `Slovak/slov.json` jako `uam_slov`).
* Zbudowano deterministyczne mapowanie 37 cech dystynktywnych PHOIBLE 2.0 na **Revised NAD (17×9 z samogłoskami)** oraz projekcję na **Classic NAD (5×5 z ogólnym `V`)** dla **2 175 języków świata** (łącznie **2 188 języków**).
* Dodano bezpieczne, jednoznaczne aliasy szerokiego IPA (np. w języku włoskim `s -> s̪`, `t -> t̪`, tylko gdy dany język nie kontrastuje obu wariantów).
* Podzielono dane na `web/data/catalog.json` (650 KB) oraz **27 lekkich paczek** w `web/data/chunks/` (łącznie 9,62 MB) — zoptymalizowane pod szybki upload na hosting uniwersytecki (`web.amu.edu.pl`) i błyskawiczne ładowanie w przeglądarce.
* **Audyt *Planted Truth* (zgodnie z dyscypliną BootLoops):** porównano automatyczne mapowanie PHOIBLE 2.0 z ręcznymi tabelami referencyjnymi UAM:
  * `poli1260` (polski vs `uam_pl-new`): **SON 19/19, MOA 19/19, POA 19/19 (100%)**,
  * `stan1293` (angielski vs `uam_eng-new`): **SON 24/24, MOA 24/24, POA 24/24 (100%)**.
  Pełny raport zapisano w `docs/planted_truth_audit.json`.

## Krok 5 — Budowa nowego silnika NAD i interfejsu WWW (`web/`)
* `web/js/nad-engine.js` — czysty, niezależny silnik obliczeniowy zgodny w 100% ze wzorami Dziubalskiej-Kołaczyk dla wszystkich 6 pozycji (`CCV`, `VCC`, `VCCV`, `CCCV`, `VCCC`, `VCCCV`), z tokenizerem *longest-match* (obsługującym dowolne wieloznakowe IPA) i naprawionym wykrywaniem samogłosek wewnętrznych.
* `web/index.html`, `web/css/styles.css`, `web/js/app.js` — nowy, responsywny interfejs badawczy z:
  * wyszukiwarką **2 188 języków** (nazwa, Glottocode, ISO 639-3, rodzina, makroobszar),
  * szybkimi przyciskami dla wszystkich profili UAM (w tym słowackiego),
  * przełącznikiem skali (**Revised NAD 17×9** / **Classic NAD 5×5**) i parametru sonorant/obstruent,
  * panelem proweniencji **AccStack** (tier weryfikacji, link do Glottolog i PHOIBLE, pełne cytowania bibliograficzne),
  * automatycznie generowaną, edytowalną na żywo **klawiaturą artykulacyjną IPA (MOA × POA)** dla każdego z 2 188 języków,
  * obliczeniami wsadowymi (batch), statystykami podsumowującymi, jawnym rozpisaniem warunku nierówności B&B oraz eksportem do **CSV** (z UTF-8 BOM dla Excela) i **JSON**,
  * skryptem `run_local.bat` do uruchomienia lokalnego podglądu jednym kliknięciem.

## Krok 6 — Zautomatyzowana weryfikacja i testy regresyjne (`scripts/03_verify_nad.py`)
* **42/42 testów zgodności** z oryginalnym `apiejh/kalkulator_NAD` (wszystkie 6 typów zbitek, `includeSonority = true/false`, Revised i Classic, wieloznakowe `t͡ʂ`, `pf`, `p’`, `iː`): **100% PASSED**.
* **Testy języka słowackiego** (`klV`, `tsrV`, `dzvV`, `vl̩V`) oraz **kontrola pozytywna** błędu z oryginału (`kVl` poprawnie odrzucone jako `not a cluster`): **100% PASSED**.
* **Testy wielojęzyczne PHOIBLE 2.0** (włoski `stra` / `strV`, litewski `kɫäː` / `klʲV`, francuski `pʁa`): **100% PASSED**.

## Krok 7 — Tryb 100% lokalny (`file:///`) oraz pełna modernizacja portalu z identyfikacją wizualną NAD
* Dodano lustrzane pliki JS (`web/data/catalog.js` oraz `web/data/chunks/*.js`) i automatyczny fallback w `web/js/app.js` — dzięki temu **dwukrotne kliknięcie `otworz_kalkulator.html` lub `web/index.html` otwiera całą stronę z 2 188 językami bezpośrednio z dysku bez uruchamiania lokalnego serwera** (omijając ograniczenia CORS dla `file:///`), a po wgraniu na `web.amu.edu.pl` działa równolegle przez standardowy `fetch()` na `.json`.
* Zastosowano oryginalne logo projektu (`C:\Users\lszos\Desktop\NAD\NAD_logo-removebg-preview.png` → `web/img/nad-logo.png`) oraz oficjalną paletę kolorystyczną z `colours.jpg` i `alokon1.web.amu.edu.pl`:
  * **Burgundy / Deep Wine:** `#660B3B`, `#613A43`, `#2B0814`
  * **Cream:** `#FAF7F3`, `#E9DCCD`
  * **Petal:** `#E3BAB3`
  * **Fresh Sage:** `#849974` (dla Preferred = Yes i sonorantów)
  * **Charcoal:** `#36384C`
* Dodano rozbudowane opisy na stronie (sekcja wstępna Hero, rozwijana instrukcja użycia, legenda wszystkich kolumn tabeli wyników, tabele porównawcze Classic vs Revised NAD i warunków w 6 pozycjach).
* Zintegrowano pełną bazę **34 publikacji** z abstraktami i linkami z `https://alokon1.web.amu.edu.pl/publications/` (`web/data/publications.js`) z wyszukiwarką i filtrem roczników.
* Dodano zakładkę **Team & Collaborators** ze zdjęciami wszystkich 9 członków zespołu (`web/img/team/`) oraz listą 16 współpracowników międzynarodowych, a także zakładkę **Collaborate & Contact** (`alokon1@amu.edu.pl`).

## Krok 8 — Wybór nazwy **NAD Atlas** i przebudowa na czysty układ wielostronicowy (Etap 1: Strona główna)
* Wybrano docelową nazwę projektu: **NAD Atlas** (*Global Net Auditory Distance Calculator & Phonotactic Map*).
* Dodano dokładne współrzędne geograficzne (`lat`, `lon` z Glottolog) dla **2 183 / 2 188 języków** do `catalog.json` i `catalog.js` (przygotowanie pod osobną interaktywną mapę świata w Etapie 3).
* Zaprojektowano nowy, minimalistyczny system stylów (`web/css/styles.css`) z dużą ilością oddechu, czytelnością i paletą Burgundy / Cream / Petal / Fresh Sage / Charcoal.
* Utworzono czystą stronę główną `web/index.html`: krótkie wprowadzenie, sekcję **Origins & Credits to NAD Calculator v1** (Dziubalska-Kołaczyk, Pietrala, Aperliński, Krynicki, `apiejh/kalkulator_NAD`), zwięzły opis metodologii **NAD + AccStack / BootLoops** oraz komplet cytowań.

## Krok 9 — Interaktywna Mapa Świata (`map.html`), mini-mapa w Hero (`index.html`) oraz odchudzone podstrony (`calculator.html`, `publications.html`, `team.html`)
* Pobrano wektorową mapę kontynentów **Natural Earth 110m** (Public Domain) i zoptymalizowano ją do lekkiego pliku `web/data/world-land.js` (48 KB, 112 pierścieni lądowych) — działa w 100% offline (`file:///`) i online (`web.amu.edu.pl`) bez zewnętrznych serwerów kafelków.
* Zastąpiono duże logo po prawej stronie Hero w `web/index.html` żywą **interaktywną mini-mapą świata z zaznaczonymi 2 183 językami** (kliknięcie otwiera pełną `map.html`).
* Zbudowano osobną stronę **Interactive World Map** (`web/map.html` + `web/js/map-renderer.js`): wyszukiwarka języka, podział i filtrowanie na **6 regionów Glottolog** (z paskami udziału procentowego), tryb **Concentration / Density Heatmap** pokazujący zagęszczenie języków, filtr rodzin i tieru proweniencji, zoom/pan oraz przycisk **„Open in NAD Calculator →”** (`calculator.html?lang=<id>`).
* Przebudowano `web/calculator.html` (`web/js/calc-page.js`): czysty, odchudzony układ ze **zwykłym przewijanym polem wyboru języka (`<select>` ze scrollem)**, opcjonalnym filtrem tekstowym, obsługą parametru `?lang=` z mapy i 1-liniowym paskiem proweniencji.
* Wydzielono osobne, lekkie podstrony `web/publications.html` (34 publikacje z wyszukiwarką) i `web/team.html` (zespół ze zdjęciami, współpracownicy, kontakt `alokon1@amu.edu.pl`).

## Krok 10 — Przeniesienie Credits & Citations na `about.html`, sekcja „What Is NAD Used For?”, 3 warianty designu i podpis autora (`akszoszk`)
* Przeniesiono sekcje **Origins & Credits to the First NAD Calculator**, szczegółową metodologię **NAD + AccStack** oraz **Key Citations** na osobną podstronę `web/about.html` i dodano link `About & Citations` w nawigacji wszystkich stron.
* Na stronie głównej dodano sekcję **What Is NAD Used For?** z 6 głównymi obszarami badawczymi z publikacji zespołu (Corpus & Typology, Morphonotactics, L1/L2 Acquisition, Psycholinguistics & Lexical Access, Spontaneous Speech & Diachrony, Computational & Weighted Phonotactics).
* Dodano podpis **Developed by akszoszk (Alona Kononenko-Szoszkiewicz)** z linkami do `https://github.com/akszoszk` i `https://www.researchgate.net/profile/Alona-Kononenko-Szoszkiewicz` w stopce wszystkich stron, na `about.html` oraz na karcie w `team.html`.
* Przygotowano i otwarto lokalnie w Google Chrome **3 różne warianty projektu graficznego** strony głównej do wyboru:
  1. `web/design-1-editorial.html` — *Warm Academic Editorial* (Cream + Burgundy + Sage + Serif),
  2. `web/design-2-modern-lab.html` — *Minimalist Modern Research Lab* (czysta biel, nowoczesny geometric sans, siatka 01–06 i karty Bento),
  3. `web/design-3-atlas-showcase.html` — *Deep Wine & Interactive Atlas Showcase* (ciemny burgundowy hero z mapą jako głównym punktem + jasna sekcja badawcza).

## Krok 11 — Finalizacja Wariantu 3 (Deep Wine Atlas), poprawa wzoru NAD i instrukcja w kalkulatorze
* Zastosowano wybrany **Wariant 3 (*Deep Wine & Interactive Atlas Showcase*)** jako spójny styl całego portalu (`web/css/styles.css`, `web/index.html` + jednolity ciemnowinny nagłówek na wszystkich 6 stronach) i usunięto tymczasowe pliki `design-1/2/3*.html`.
* Poprawiono zapis wzoru NAD w `web/about.html` oraz `docs/METHODOLOGY_NAD.md` na dokładną notację z artykułów Dziubalskiej-Kołaczyk (2014, 2019): `NAD(C1, C2) = |MOA1 − MOA2| + |POA1 − POA2| + S/O` (bez symbolu `Δ`), `NAD(C, V) = |MOA_C − MOA_V| + S/O` (Classic) i `|MOA_C − MOA_V| + |POA_C − POA_V| + S/O` (Revised), wraz z pełną tabelą warunków w 6 pozycjach.
* Dodano rozbudowaną, zwijaną instrukcję użytkowania i wszystkich możliwości w `web/calculator.html` (wybór i filtrowanie języka ze scrollera lub mapy, skale Classic/Revised i S/O, zapis zbitek w 6 pozycjach, edycja MOA/POA na żywo, eksport CSV/JSON i profilu, proweniencja).
* Zoptymalizowano ładowanie `catalog.js` w `map-renderer.js` i `calc-page.js` (błyskawiczne renderowanie bez opóźnienia).

## Krok 12 — W pełni aktywna, powiększona mapa świata w Hero (`index.html`), linki do Glottolog i rozbudowana sekcja „What Is NAD Used For?”
* Przekształcono mapę w sekcji Hero na `web/index.html` ze statycznego podglądu w **większą (`410 px`, proporcjonalną `0.78fr / 1.32fr` w kontenerze `1360 px`), w pełni aktywną mapę interaktywną**: zoom kółkiem myszy i przyciskami `+` / `−` / `⟳`, przeciąganie (pan), dymek (tooltip) po najechaniu na dowolną kropkę oraz kliknięcie punktu wyświetlające kartę języka z bezpośrednim linkiem **Glottolog ↗** (`https://glottolog.org/resource/languoid/id/<glottocode>`) i przyciskiem **Open in Calculator →**.
* Dodano również klikalny link i przycisk **Glottolog ↗** na pełnej mapie `web/map.html`.
* Rozbudowano sekcję **What Is NAD Used For?** na `web/index.html`: dodano przystępne wprowadzenie koncepcyjne do *Beats-and-Binding* i zasady NAD oraz pogłębione opisy z konkretnymi przykładami i hipotezami z publikacji zespołu we wszystkich 6 obszarach (Typology & Corpora, Morphonotactics, L1/L2 Acquisition, Psycholinguistics, Spontaneous Speech & Diachrony, Computational & Weighted Phonotactics).

## Krok 13 — Skrócona instrukcja, opcjonalne tagowanie (mor)fonotaktyczne, Indeks Preferencyjności (Rank + szczegółowe MOA/POA/S/O) oraz 3 warianty mapy z granicami państw
* Skrócono instrukcję w `web/calculator.html` do zwięzłej, zwiniętej domyślnie 3-kolumnowej karty „Quick guide”.
* Dodano w `web/calculator.html` i `web/js/calc-page.js` **opcjonalną klasyfikację (mor)fonotaktyczną** każdego klastra (`Phonotactic` / `Morphonotactic` / `Both`):
  * wybór ręczny w kolumnie `Status` w tabeli wyników **lub** skrótowy zapis na wejściu (`[P]`, `[M]`, `[B]`, granica morfemu `+`),
  * automatyczne statystyki porównawcze (liczba, % preferowanych, średni `NAD product` osobno dla grup Phonotactic / Morphonotactic / Both — bezpośredni test hipotezy H2) oraz zapis w eksporcie CSV/JSON.
* Zrewidowano **Indeks Preferencyjności (Index of Preferability)** wg Dziubalskiej-Kołaczyk & Orzechowskiej (2022, *Italian Journal of Linguistics*, s. 110, 118–119, 137): `NAD product` jest ciągłym indeksem stopnia preferencyjności; wdrożono automatyczne **rangowanie preferencyjności (Rank #1..N)**, opcję sortowania malejąco wg `NAD product` oraz opcjonalny podgląd **szczegółowych indeksów składowych** (`MOA + POA + S/O` dla każdego przejścia, eksportowane jako osobne kolumny do CSV pod analizy w R/Pythonie).
* Pobrano wektorowe granice **176 państw** (Natural Earth 110m → `web/data/world-countries.js`, 94,6 KB) i zbudowano 3 wyraźnie różne interaktywne warianty mapy na `web/map-styles-preview.html`:
  * **Option A:** *Cartographic Atlas* (granice państw, ciepły pergamin, etykiety regionów, burgundowe romby UAM),
  * **Option B:** *Dark Wine Cartography* (ciemnowinny ocean dopasowany do Hero Design 3, świecące punkty i złote romby UAM),
  * **Option C:** *Concentration Density + Clickable Regional Pills* (heatmapa gęstości + klikalne pigułki z liczbami języków w 6 regionach przybliżające mapę po kliknięciu).

## Krok 14 — Ustawienie Wariantu A mapy (*Cartographic Atlas*) jako docelowego w `index.html` i `map.html`
* Ustawiono wybraną **Mapę A (*Cartographic Atlas*)** z granicami 176 państw (`world-countries.js`), etykietami regionów, burgundowymi rombami UAM i legendą pod mapą jako docelową zarówno w `web/index.html`, jak i w `web/map.html`.
* Usunięto pliki robocze (`map-styles-preview.html`, starsze `world-land.js`), pozostawiając czysty, gotowy do publikacji na `web.amu.edu.pl` folder `web/` (6 stron: `index.html`, `calculator.html`, `map.html`, `publications.html`, `team.html`, `about.html`).

## Krok 15 — Domyślna wersja Basic (bez samogłosek) z przełącznikiem na Extended, przyjazny Quick guide, ciaśniejsze marginesy i nazwy sekcji na Home + Contact Us oraz 9 najnowszych publikacji (2025–2026)
* **Wersja Basic (bez samogłosek, `V`) jako domyślna + przełącznik `Basic ↔ Extended`:**
  * Scalono w `scripts/02_build_languages.py` duplikaty `uam_eng` + `uam_eng-new` oraz `uam_pl` + `uam_pl-new` w ujednolicone profile dwuskalowe (`English (UAM Curated)` i `Polish (UAM Curated)`) z domyślną skalą `classic` (katalog: **2 186 języków**, w tym **11** UAM Curated i **2 175** PHOIBLE 2.0, **2 181** z geolokalizacją; pełna zgodność `42/42 PASSED` w `03_verify_nad.py` oraz `100%` Planted Truth).
  * Dodano w `web/calculator.html` i `web/js/calc-page.js` wyraźny przełącznik 2-przyciskowy **`Basic (no vowels, V)`** (aktywny domyślnie) ↔ **`Extended (with vowels)`** (17×9 z indywidualnymi samogłoskami); dla profili UAM posiadających tylko tabelę Basic przycisk `Extended` elegancko się wygasza z podpowiedzią.
* **Przejrzysty, samowyjaśniający się Quick guide w `web/calculator.html`:**
  * Przepisano sekcję zwijaną (`How to use this calculator — what you can do here`) na 4 numerowane, intuicyjne karty krok po kroku (`1 Choose Language & Version`, `2 Enter Consonant Clusters`, `3 Analyze & Customize`, `4 Export Your Results`).
* **Ciaśniejsze marginesy, nazwane sekcje i sekcja `Contact Us` na stronie głównej (`web/index.html`):**
  * Zmniejszono pionowe odstępy między sekcjami (`.section` `46px → 14px`, `.page-shell` `44px/80px → 14px/24px`, `.site-footer` `margin-top` `40px → 14px`, `.pillars-grid` `gap` `20px → 14px`, lżejsze paddingi kart) oraz dodano wyraźne etykiety sekcji: `01 · Overview`, `02 · Research Applications`, `03 · Documentation & Citations`, `04 · Contact Us`.
  * Dodano na dole strony głównej sekcję **`Contact Us`** (`#contact-us`) z przyciskiem **`Open Contact Form (MS Outlook / Forms) ↗`** (`id="contact-ms-form"`, przygotowanym do podpięcia docelowego linku MS Forms/Outlook) oraz linkiem e-mail `alokon1@amu.edu.pl`.
* **Rozszerzenie archiwum publikacji (`web/data/publications.js`):**
  * Zweryfikowano w Crossref API i dodano **9 najnowszych publikacji (2025–2026)** (łącznie **43 publikacje**, wcześniej 34), m.in. Dziubalska-Kołaczyk, Orzechowska, Zydorowicz & Baumann (2026, *The Cambridge Handbook of Natural Linguistics*), Zydorowicz & Dressler (2026), Zydorowicz & Czaplewska (2026, *OUP*), Wrembel et al. (2026), Nader & Mohammed (2026), Orzechowska, Porębski & Nowak (2025, *Language and Speech*), Jaskuła (2025, *LingVaria*), Bauman (2025).
* **Szybki lokalny serwer z kompresją gzip (`scripts/serve_local.js`):**
  * Dodano lekki serwer Node.js z kompresją gzip dla podglądu lokalnego (`run_local.bat` automatycznie go używa, z fallbackiem na Pythona), eliminując zrywanie połączenia przy dużym pliku `catalog.js` na Windowsie. Zweryfikowano wszystkie 6 stron na żywo w przeglądarce (`0` błędów konsoli).

## Krok 16 — Finalizacja pod publikację na `https://alokon1-nad.web.amu.edu.pl/` (cytowania, stopki, `.htaccess` i bezpieczny skrypt FTP)
* Podmieniono link autora we wszystkich 6 podstronach z GitHuba na stronę osobistą `https://akszoszk.github.io/`.
* Zweryfikowano oficjalne zasady cytowania **AccStack** (`https://accstack.org/`), **BootLoops** (`arXiv:2610.02286`, `https://bootloops.ai/`), **PHOIBLE 2.0**, **Glottolog 5.3** oraz **Dziubalska-Kołaczyk (2019, DOI `10.1515/flih-2019-0006`)**; dodano wpis cytowania dla **NAD Atlas (v2)** z adresem `https://alokon1-nad.web.amu.edu.pl/` w `web/about.html` oraz ujednolicono klikalne linki licencji CC w stopkach wszystkich 6 stron.
* Dodano bezpieczny plik `web/.htaccess` (UTF-8, kompresja gzip, przekierowanie HTTPS) oraz interaktywny skrypt wysyłki na serwer UAM: `deploy_to_amu_ftp.bat` + `scripts/deploy_ftp.py` (hasło wpisywane lokalnie w terminalu, nigdy nie zapisywane na dysku ani w czacie) oraz zaktualizowano `docs/DEPLOYMENT_AMU.md`.
* **Wdrożenie produkcyjne zakończone sukcesem (2026-12-08):** wszystkie 6 podstron oraz zasoby JS/CSS/dane pod adresem `https://alokon1-nad.web.amu.edu.pl/` odpowiadają kodem `HTTP 200` z aktywną kompresją `gzip` z `.htaccess` (`catalog.js` skompresowany z `722 KB` do `86 KB`).

## Krok 17 — Korekta cytowań (`CITATION.cff`, `B&B Phonology 2002`, usunięcie `v1`/`v2`) oraz statystyki GoatCounter
* Zaktualizowano `CITATION.cff`, `README.md` oraz `web/about.html` (Alona Kononenko-Szoszkiewicz jako wyłączna autorka **NAD Atlas**, usunięto etykiety `v1`/`v2`, dodano fundamentalną monografię *Beats-and-Binding Phonology*, Dziubalska-Kołaczyk 2002).
* Wdrożono zgodne z RODO/GDPR (bez cookies) statystyki **GoatCounter** (`https://akszoszk.goatcounter.com`) dla wszystkich 3 witryn z rozdzielonymi prefiksami ścieżek:
  * **NAD Atlas** (`/nad-atlas/...` na wszystkich 6 podstronach + anonimowe zdarzenie `/nad-atlas/event/calc/<język>/<skala>` w `web/js/calc-page.js`),
  * **Strona osobista** (`akszoszk.github.io`: `/...`),
  * **NatLingLab** (`natlinglab2026.web.amu.edu.pl`: `/natlinglab/...`).
* Dodano wykluczenie bieżącego adresu IP w ustawieniach GoatCounter (`Ignore IPs`).

## Krok 18 — Ekstraktor zbitek spółgłoskowych z pełnych słów IPA (*Extract from IPA Words*)
* Rozszerzono `web/js/nad-engine.js` o funkcje `tokenizeWordForExtraction()` oraz `extractClustersFromWords()`:
  * automatycznie usuwa znaki prozodyczne (`ˈ`, `ˌ`, `.`, `/`, `[`, `]`),
  * w trybie **Basic** (bez samogłosek) automatycznie mapuje dowolne samogłoski IPA na uogólnione `V`, a w trybie **Extended** zachowuje konkretne samogłoski danego języka,
  * poprawnie scala ligatury/afrykaty (`tʃ` → `ʧ`, `dʒ` → `ʤ`, `t͡s` → `ts`), zachowuje granice morfemiczne `+` (automatyczne tagowanie *Morphonotactic*), zlicza frekwencję wyekstrahowanych zbitek oraz transparentnie raportuje klastry 4+C (np. `pstrɔŋk` → `pstrV`).
* Dodano w `web/calculator.html`, `web/js/calc-page.js` i `web/css/styles.css` czystą zakładkę **Extract from IPA Words** (z wyborem pozycji *Initial / Medial / Final*, opcją deduplikacji i zliczania frekwencji, przyciskiem *Sample Words* oraz automatyczną kolumną `Freq` i eksportem `Frequency` / `Source_Words` w CSV/JSON). Zweryfikowano na żywo w przeglądarce (`0` błędów konsoli, `42/42 PASSED`).

## Krok 19 — Prawo Hicka (uproszczony interfejs kalkulatora) oraz 6-krokowy interaktywny przewodnik z podświetleniem (*Spotlight Guided Tour*)
* Zastosowano **prawo Hicka** i progresywne odsłanianie opcji w `web/calculator.html`, `web/css/styles.css` i `web/js/calc-page.js`:
  * zredukowano główny pasek sterowania do **3 wyraźnych decyzji** (`1. Language + kompaktowy Filter`, `2. NAD Version: Basic / Extended`, `3. Research Options ▾`),
  * ukryto domyślnie zaawansowane moduły badawcze (`Include S/O (+1)`, `(Mor)phonotactic status`, `Preferability Rank & MOA/POA/S/O`, `Sort by Preferability Index`) w zwijanym panelu z dynamicznym licznikiem aktywnych opcji (`#advanced-active-badge`),
  * zastąpiono ciężką ramkę u góry spokojnym paskiem tytułowym z przyciskami **▶ Start Guided Tour** oraz **Quick Guide ▾**.
* Stworzono bez żadnych zewnętrznych bibliotek **6-krokowy interaktywny przewodnik z podświetleniem (`web/js/calc-tour.js`)**: przyciemnione tło, ramka podświetlająca kolejne sekcje kalkulatora, automatyczne otwieranie panelu *Research Options* w Kroku 5 (i jego zamykanie przy wyjściu), obsługa klawiatury (`←`, `→`, `Esc`) oraz anonimowe zdarzenie GoatCounter `/nad-atlas/event/tour/start`. Zweryfikowano na żywo w przeglądarce (`0` błędów konsoli, zero poziomego przepełnienia).

## Krok 20 — Ujednolicenie etykiet na `AMU Curated` oraz Etap 2: Import CSV/TXT + Wykresy statystyczne na żywo (SVG/PNG + korelacja Spearmana $\rho$)
* Zamieniono wszystkie widoczne dla użytkownika etykiety `UAM Curated` / `UAM Draft` na angielski skrót **`AMU Curated`** / **`AMU Draft`** (*Adam Mickiewicz University*) na wszystkich stronach, w `README.md`, `web/js/calc-page.js`, `web/js/calc-tour.js` oraz w `scripts/02_build_languages.py` (przebudowano `catalog.*` i `chunks/uam.*`; `42/42 PASSED`, 100% Planted Truth).
* Dodano **Import plików `.csv` / `.txt` (Batch Upload + drag & drop)** w `web/calculator.html` i `web/js/calc-page.js`: automatyczne wykrywanie nagłówków (`cluster`, `freq`, `status`) i separatorów (`,`, `;`, `\t`), a także obsługę wklejania `cluster, freq, P/M/B` prosto z Excela.
* Zbudowano moduł **wykresów statystycznych na żywo (`web/js/calc-charts.js`)** w czystym wektorowym SVG z eksportem **SVG** oraz **PNG (2× Retina)**:
  1. **NAD Product Distribution** (histogram preferowanych vs. niepreferowanych ze średnią, medianą i SD),
  2. **Phonotactic vs. Morphonotactic vs. Both** (dwupanelowe porównanie % preferowanych i średniego NAD Product — test hipotezy H2),
  3. **NAD vs. Frequency ($\rho$)** (wykres rozrzutu z opcjonalną skalą **Log10 Y**, linią trendu oraz dokładną korelacją rangową **Spearmana $\rho$** i dwustronnym **$p$-value**).
