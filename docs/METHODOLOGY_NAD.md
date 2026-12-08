# Metodologia NAD (Net Auditory Distance) — Katarzyna Dziubalska-Kołaczyk

Kalkulator **NAD_AccStack** implementuje w 100% wiernie zasady modelu **Beats-and-Binding (B&B) Phonology** oraz **Net Auditory Distance (NAD)** (Dziubalska-Kołaczyk 2002, 2009, 2014, 2019), zachowując pełną zgodność obliczeniową z oryginalnym kalkulatorem UAM (`apiejh/kalkulator_NAD`).

## 1. Wzór na dystans audytywny między parą segmentów (Dziubalska-Kołaczyk 2014, 2019)

Dla dwóch sąsiednich spółgłosek $C_1, C_2$:

$$\text{NAD}(C_1, C_2) = |\text{MOA}_1 - \text{MOA}_2| + |\text{POA}_1 - \text{POA}_2| + \text{S/O}$$

Dla pary spółgłoska–samogłoska $(C, V)$:
* w **Classic NAD (2014)** (dla ogólnego symbolu samogłoski `V`, dla którego nie liczy się POA):
  $$\text{NAD}(C, V) = |\text{MOA}_C - \text{MOA}_V| + \text{S/O}$$
* w **Revised NAD (2019+)** (gdzie konkretne samogłoski mają własne wartości MOA i POA):
  $$\text{NAD}(C, V) = |\text{MOA}_C - \text{MOA}_V| + |\text{POA}_C - \text{POA}_V| + \text{S/O}$$

gdzie $\text{S/O} = 1$, gdy włączony jest parametr sonorant/obstruent i jeden segment jest obstruentem, a drugi sonorantem (w przeciwnym razie $0$).

## 2. Dwie skale parametrów

### A. Classic NAD (Dziubalska-Kołaczyk 2014)
* **MOA (0–5):** Stop `5`, Affricate `4.5`, Fricative `4`, Nasal `3`, Lateral `2.5`, Rhotic `2`, Glide `1`, Vowel `V` = `0`.
* **POA (0–5):** Bilabial `1`, Labio-dental `1.5`, Dental/Alveolar `2`, Post-alveolar `2.5`, Palatal `3`, Velar `3.5`, Radical `4`, Glottal `5`, Vowel `V` = `0`. Spółgłoski labialno-welarne (`w`) = średnia `(1 + 3.5)/2 = 2.25`.

### B. Revised NAD (Dziubalska-Kołaczyk 2019+, profile `eng-new`, `pl-new` i domyślna skala dla PHOIBLE)
* **MOA (1–17):**
  * Obstruenty bezdźwięczne (`son = 0`): Stop `17`, Affricate `16`, Fricative `15`
  * Obstruenty dźwięczne (`son = 0`): Stop `14`, Affricate `13`, Fricative `12`
  * Sonoranty spółgłoskowe (`son = 1`): Nasal `11`, Trill `10`, Lateral `9`, Flap `8`, Rhotic Approximant `7`, Glide `6`
  * Samogłoski (`son = 1`, `isVowel = true`): High Interior `5` (`ɨ`), Mid Interior `4` (`ə, ʌ`), High Peripheral `3` (`i, u, ʊ`), Mid Peripheral `2` (`e, ɛ, ɔ, ɒ`), Low `1` (`a, æ, ɑ`)
* **POA (1–9):**
  * `1` Bilabial · `2` Labio-dental · `3` Inter-dental/Dental · `4` Alveolar (oraz labialno-welarne `w`, `u`, `ʊ` = `(1+7)/2 = 4`) · `5` Post-alveolar / Alveolo-palatal · `6` Palatal (oraz samogłoski przednie i centralne) · `7` Velar (oraz samogłoski tylne nielabialno-wysokie `ɔ, o, ɒ`) · `8` Radical / Uvular (oraz niskie tylne `ɑ`) · `9` Glottal (`ʔ, h`).

## 3. Warunki preferencyjności (well-formedness) w poszczególnych pozycjach wyrazowych

| Pozycja | Struktura | Warunek preferencyjności (Preferred = Yes) | NAD Product |
| :--- | :--- | :--- | :--- |
| Nagłos 2-elementowy | `CCV` | $\text{NAD}(C_1, C_2) \ge \text{NAD}(C_2, V)$ | $\text{NAD}(C_1, C_2) - \text{NAD}(C_2, V)$ |
| Wygłos 2-elementowy | `VCC` | $\text{NAD}(C_1, C_2) \ge \text{NAD}(V, C_1)$ | $\text{NAD}(C_1, C_2) - \text{NAD}(V, C_1)$ |
| Śródgłos 2-elementowy | `VCCV` | $\text{NAD}(V, C_1) \ge \text{NAD}(C_1, C_2) < \text{NAD}(C_2, V)$ i $\text{NAD}(C_1, C_2) > 0$ | $\frac{(\text{VC} - C_1C_2) + (\text{CV} - C_1C_2)}{2}$ |
| Nagłos 3-elementowy | `CCCV` | $\text{NAD}(C_1, C_2) < \text{NAD}(C_2, C_3) \ge \text{NAD}(C_3, V)$ | $\frac{(C_2C_3 - C_1C_2) + (C_2C_3 - \text{CV})}{2}$ |
| Wygłos 3-elementowy | `VCCC` | $\text{NAD}(V, C_1) \le \text{NAD}(C_1, C_2) > \text{NAD}(C_2, C_3)$ | $\frac{(C_1C_2 - \text{VC}) + (C_1C_2 - C_2C_3)}{2}$ |
| Śródgłos 3-elementowy | `VCCCV` | $\text{NAD}(V, C_1) \ge \text{NAD}(C_1, C_2)$ oraz $\text{NAD}(C_2, C_3) < \text{NAD}(C_3, V)$ | nie dotyczy (`-`) |
