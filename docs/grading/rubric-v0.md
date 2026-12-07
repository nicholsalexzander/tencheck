# TenCheck Grading Rubric v0

**Status:** Draft for Grading Lead review. Not a PSA grade, not affiliated with PSA.  
**Date of this draft:** 2026-11-27  
**Purpose:** Give a vision model a written, testable way to estimate a PSA-style grade range from phone photos, with subgrade scoring, a weakest-attribute combination rule, photo-quality gates, and a JSON schema an engineer can wire into an API.

This rubric is a model of PSA's *published* overall-grade standards. PSA does not publish official numeric subgrades (unlike some other graders). The four attribute scores defined here are an internal TenCheck device for explaining and constraining a predicted overall range. They are not PSA subgrades.

---

## 1. Sources consulted (2026-11-27)

Primary sources, all publicly published. No account was created and nothing was paid for.

| Source | URL | What was used | Checked |
|---|---|---|---|
| PSA Grading Standards (official) | https://www.psacard.com/gradingstandards | Full PSA 10 definition; MK qualifier; ungradable/N-codes; eye-appeal / subjectivity section; centering footnote | 2026-11-27 |
| PSA “Introducing PSA Half Grades” (official article, 16 Jan 2008) | https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards | Half-point rules, no 9.5, centering emphasis, qualifiers bar half-points | 2026-11-27 |
| PSA “Grading Your Cards” (27 Mar 1996 article still hosted on psacard.com) | https://www.psacard.com/Articles/ArticleView/117/grading-your-cards | Historical centering measurement language, 5% leeway example, qualifier list. **Not treated as current official ceilings** (see §2.3) | 2026-11-27 |
| GameStop official PSA submission page (republishes the grade-definition text) | https://www.gamestop.com/card-grading-service | Full grade paragraphs for PSA 10 through 1, half-point blurb, MK and MC | 2026-11-27 |

**Verification note.** The official standards page is a tabbed UI and, on 2026-11-27, a direct fetch of https://www.psacard.com/gradingstandards returned the PSA 10 paragraph, the eye-appeal essay, the centering footnote, MK, and the ungradable/N-code text, but not every lower-grade tab in the same extract. The complete 9–1 paragraphs below are taken from GameStop's official PSA-partner page, which republishes that text, and they match GradePeek's quotations attributed to the official page (GradePeek states it read https://www.psacard.com/gradingstandards on 2026-10-07: https://gradepeek.com/learn/psa-grading-standards-explained). If a later official-page check differs, the official page controls.

Older hobby guides sometimes still quote a PSA 10 front limit of 60/40, or a “55/45 to 60/40” band. The current official 10 line is **approximately 55/45 front, 75/25 back**. Do not use the older 60/40-for-10 figure.

---

## 2. Published PSA standards the model must respect

### 2.1 What PSA actually grades

PSA assigns **one overall numeric grade** (whole grades 1–10, plus half-points 1.5 through 8.5; **there is no PSA 9.5**). GameStop's republication of the standards, describing what a graded card is, states that grading is “a detailed assessment of the card’s condition, including its corners, edges, surfaces, and centering.”

The official standards describe those attributes in prose. **Centering is the only attribute with published numeric tolerances.** Corners, edges, and surface are described qualitatively (sharpness, fraying, rounding, chipping, notching, gloss, scratches, print defects, stains, creases, focus).

PSA is explicit that most of grading is objective, but a residual subjective element remains, especially near a centering line:

> “While it's true that a large part of grading is objective (locating print defects, staining, surface wrinkles, measuring centering, etc.), the other component of grading is somewhat subjective. The best way to define the subjective element is to do so by posing a question: What will the market accept for this particular issue?”  
> — https://www.psacard.com/gradingstandards, checked 2026-11-27

> “The key point to remember is that the graders reserve the right, based on the strength or weakness of the eye appeal, to make a judgment call on the grade of a particular card.”  
> — same page, 2026-11-27

> “\*Centering Note: At the grader's sole discretion, a small variance may be permitted on occasion based on the card’s overall eye appeal.”  
> — same page, 2026-11-27

**Product implication:** TenCheck must never output a single guaranteed number. Eye-appeal discretion cuts both ways and cannot be predicted from a phone photo with certainty. Model that uncertainty as a **range plus a confidence**.

### 2.2 Current centering tolerances (front / back)

Ratios are “wider-border share / narrower-border share.” 50/50 is perfect. Both left/right and top/bottom are measured; the **worse axis on that face** is the one that counts. A card must clear the published limit on **both** faces to be eligible for that grade on centering alone. Passing centering never *earns* a 10; it only stops centering from capping the card below that grade.

| Grade | Name | Front (published) | Back (published) | Official wording quality |
|---|---|---|---|---|
| 10 | Gem Mint (GEM-MT) | approximately 55/45 or better | 75/25 or better | “tolerance not to exceed approximately 55/45 percent on the front, and 75/25 percent on the reverse.” Official page, 2026-11-27 |
| 9 | Mint (MINT) | approximately 60/40 or better | 90/10 or better | “approximately 60/40 or better on the front and 90/10 or better on the reverse.” |
| 8 | Near Mint–Mint (NM-MT) | approximately 65/35 or better | 90/10 or better | “approximately 65/35 or better … 90/10 or better on the reverse.” |
| 7 | Near Mint (NM) | approximately 70/30 or better | 90/10 or better | “approximately 70/30 or better on the front and 90/10 or better on the back.” |
| 6 | Excellent–Mint (EX-MT) | 80/20 or better | 90/10 or better | “must be 80/20 or better … 90/10 or better on the reverse.” (no “approximately”) |
| 5 | Excellent (EX) | 85/15 or better | 90/10 or better | “must be 85/15 or better … 90/10 or better on the back.” |
| 4 | Very Good–Excellent (VG-EX) | 85/15 or better | 90/10 or better | same 85/15 / 90/10 language as a 5 |
| 3 | Very Good (VG) | 90/10 or better | 90/10 or better | “90/10 or better on the front and back.” |
| 2 | Good (GOOD) | 90/10 or better | 90/10 or better | same 90/10 front and back |
| 1.5 | Fair (FR) | approximately 90/10 or better | approximately 90/10 or better | “The centering must be approximately 90/10 or better on the front and back.” |
| 1 | Poor (PR) | *not stated in the current 1 paragraph* | *not stated* | The current Poor paragraph describes wear, missing pieces, and destructive defects; it does not restate a centering ratio. Do not invent one. |

PSA 5 and PSA 4 share the same published centering ceiling (85/15 front, 90/10 back). The distinction between those grades is in corners, surface, gloss, and creasing, not in the centering number.

### 2.3 How to treat “approximately,” the 5% leeway, and older text

- For grades 10, 9, 8, 7, and 1.5, PSA itself writes **“approximately.”** Treat measurements within about 1–2 points of a published line as *borderline*, not as a settled call.
- A 1996 article still hosted on psacard.com states: “Centering is determined by comparing the measurements of the borders from left to right and top to bottom. The centering is designated as the percent of difference at the most off-center part of the card. A 5% leeway is given to the front centering minimum standards for cards which grade NM7 or better.” Its example: a card that otherwise meets Mint 9 and measures 60/40 “automatically meets” the front standard; a 65/35 front “may be deemed” to meet Mint 9 “if the eye appeal of the card is good.” Source: https://www.psacard.com/Articles/ArticleView/117/grading-your-cards, checked 2026-11-27. That article also used a now-outdated GEM-MT 10 front band of “approximately 55/45 to 60/40,” and it carries a closing note that the standards “were based on those used by” PSA. **Do not use the 1996 numeric bands as current official ceilings. Do not auto-upgrade a card by applying the 5% leeway.** If a front measurement sits in that discretionary zone, widen the predicted range and lower confidence.
- The current official footnote (“a small variance may be permitted on occasion”) is the live discretion rule. TenCheck should never assume the variance will be granted, and should never assume it will be withheld.

### 2.4 Official attribute language, by grade (abridged from the published paragraphs)

Use these as the scoring descriptions. Quotes are from the official 10 paragraph and from GameStop's 2026-11-27 republication of the remaining official paragraphs.

**PSA 10 — Gem Mint.** “A virtually perfect card.” “Four perfectly sharp corners, sharp focus and full original gloss.” “Free of staining of any kind,” with an allowance for “a slight printing imperfection, if it doesn't impair the overall appeal of the card.” Centering: approximately 55/45 front, 75/25 back.

**PSA 9 — Mint.** “A superb condition card that exhibits only one of the following minor flaws: a very slight wax stain on reverse, a minor printing imperfection or slightly off white borders.” Centering: approximately 60/40 front, 90/10 back. The published list is short; a soft corner, a surface scratch, or *two* of the listed minor flaws is outside this paragraph.

**PSA 8 — NM-MT.** “A super high-end card that appears Mint 9 at first glance, but upon closer inspection, the card can exhibit the following: a very slight wax stain on reverse, slightest fraying at one or two corners, a minor printing imperfection, and/or slightly off-white borders.” Centering: approximately 65/35 front, 90/10 back. First grade that expressly allows any corner fraying, and only the slightest, on one or two corners.

**PSA 7 — NM.** “Just a slight surface wear visible upon close inspection. There may be slight fraying on some corners. Picture focus may be slightly out-of register. A minor printing blemish is acceptable. Slight wax staining is acceptable on the back of the card only. Most of the original gloss is retained.” Centering: approximately 70/30 front, 90/10 back.

**PSA 6 — EX-MT.** Visible surface wear or a printing defect that “does not detract from its overall appeal.” A very light scratch only on close inspection. “Slightly graduated” corner fraying. Some gloss loss, minor reverse wax stain, “very slight notching on edges,” some off-white borders. Centering: 80/20 front, 90/10 back.

**PSA 5 — EX.** “Very minor rounding of the corners is becoming evident.” More visible surface wear or print defects. “Minor chipping on edges.” More apparent gloss loss. Several light scratches on close inspection that “do not detract from the appeal of the card.” Off-white borders possible. Centering: 85/15 front, 90/10 back.

**PSA 4 — VG-EX.** Corners “may be slightly rounded.” “Noticeable but modest” surface wear. Light scuffing or light scratches. Some original gloss retained. Slightly off-white borders. “A light crease may be visible.” Centering: 85/15 front, 90/10 back.

**PSA 3 — VG.** Some rounding of corners, “though not extreme.” Surface wear, possible light scuffing or scratches. Focus somewhat off-register; edges may show noticeable wear. “Much, but not all, of the card's original gloss will be lost.” Borders somewhat yellowed or discolored. A crease may be visible. Printing defects possible. Slight stain on the front; more prominent reverse wax stain. Centering: 90/10 front and back.

**PSA 2 — Good.** “Accelerated rounding” of corners; surface wear “starting to become obvious.” Scratching, scuffing, light staining, or chipping of enamel on the front. Several creases possible. Original gloss may be completely absent. Considerable discoloration possible. Centering: 90/10 front and back.

**PSA 1.5 — Fair.** Extreme corner wear, possibly affecting framing of the picture. Advanced surface wear (scuffing, scratching, pitting, chipping, staining). Focus possibly quite out of register; borders may be brown and dirty. One or more heavy creases. **Must be fully intact:** “it cannot achieve this grade if it is missing solid pieces of the card as a result of a major tear, etc.,” including removal of the back layer or an entire corner. Centering: approximately 90/10 front and back.

**PSA 1 — Poor.** Defects may have advanced so far that “the eye appeal of the card has nearly vanished in its entirety.” May be missing one or two small pieces; major creasing that nearly breaks through all layers; extreme discoloration or dirtiness that may make the issue hard to identify; noticeable warping or another destructive defect.

### 2.5 Half-point grades

Official 2008 announcement (https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards, checked 2026-11-27), consistent with the current half-point blurb:

- Half-points exist from **1.5 through 8.5**. **No PSA 9.5** (“We felt it was unnecessary to add a third ‘Mint’ grade since PSA already had a Mint 9 and Gem Mint 10”).
- A half-point is **not the midpoint** between two whole grades. It rewards a card that is high-end *within* the whole grade.
- “In general, the centering may be the most important factor.” “In most cases, a card would have to exhibit centering that is five to ten percentage points better than the tolerance listed within a particular grade, at minimum.” Other attributes (corners, print) can sometimes carry a lower-grade card to the half-point even with only marginal centering.
- **Qualified cards cannot receive a half-point.** The card must first be unqualified. The 2008 article lists qualifiers: OC (off-center), PD (print defects), ST (stain), OF (out of focus), MK (mark), MC (miscut).

Current official / GameStop text also states: “While PSA graders will evaluate all of the attributes possessed by a card in order to determine if the card may be eligible, there will be a clear focus on centering.”

### 2.6 Qualifiers and no-grades

From the official standards page and the GameStop republication (2026-11-27), plus the 2008 qualifier list and the 1996 qualifier examples (historical, still useful as published PSA language):

| Code | Meaning | Notes |
|---|---|---|
| MK | Marks | Official: “Any and all cards with writing, ink marks, pencil marks, etc. or evidence of the impression left from the act of writing will be designated ‘MK.’” |
| MC | Miscut | Official/GameStop: atypical cut for the issue, which may result in portions of the card being cut off or more than one card being visible. Distinct from the N8 ungradable/Authentic path for severe factory miscuts. |
| OC | Off-center | Listed in the 2008 half-grade article. The 1996 article's example: a Mint 9 that is more than 65/35 off-center on the front “would be graded ‘Mint 9 OC.’” Whether a modern grader uses OC versus a lower numeric grade is not a hard published rule; flag both possibilities. |
| ST | Stain | 2008 list / 1996 article. |
| PD | Print defect | 2008 list / 1996 article. |
| OF | Out of focus | 2008 list / 1996 article. |

**Ungradable / N-codes** (official page): N1 trimming, N2 restoration, N3 recoloring, N4 questionable authenticity, N5 altered stock (including crease pressing, scratch removal, enhanced gloss, foreign substances), N6 minimum size, N7 cleaning, N8 miscut, N9 issue not graded. Some of these may be encapsulated as Authentic or Authentic Altered if requested. The model should flag suspected alteration or authenticity issues as `ungradable_risk` and must not invent an N-code with certainty from a phone photo.

---

## 3. Per-subgrade scoring (TenCheck internal)

Score four attributes independently on the PSA numeric scale, including half-points where they exist. Each subgrade is a **distribution**, not a single forced number: report `score`, `low`, `high`, and `confidence` (0–1).

### 3.1 Centering

1. Detect the card quad and the inner frame / artwork boundary on front and, when present, back.
2. Measure left, right, top, and bottom border widths.
3. Convert each axis to a wider/narrower ratio (example: 0.55 / 0.45 → 55/45).
4. `face_ratio` = the worse of the two axes on that face.
5. Map `front_ratio` and `back_ratio` through the table in §2.2 to a **centering ceiling** (the highest grade whose published limit both faces still meet).
6. If a face cannot be measured reliably (glare, crop, sleeve edge, extreme angle, missing back), do not fake a precise ratio. Set the centering interval wide and drop confidence. If the back is missing, **do not allow a predicted range whose floor is 10**, because a 10 has a published reverse tolerance of 75/25 that has not been observed. A 9 is also fragile without a back (published reverse 90/10 is loose, but stains and surface issues live on the back). See §6.

Borderline rule: if the worse measured ratio is within 2 points of a published line, or in the historical 5% discretionary zone for grades 7+, the centering `low` and `high` should straddle that line.

### 3.2 Corners

Score the four corners, then take the **weakest corner** as the corners subgrade (a single ding caps the attribute). Map to published language:

| Corners subgrade | Observable criteria (from published prose) |
|---|---|
| 10 | Four perfectly sharp corners; no whitening or softness visible even at the corner tips. |
| 9 | Still sharp; no fraying. (Fraying is not in the published 9 flaw list.) |
| 8 | Slightest fraying at one or two corners only; otherwise looks 9 at arm's length. |
| 7 | Slight fraying on some corners (more than two, or slightly more than “slightest”). |
| 6 | Slightly graduated fraying. |
| 5 | Very minor rounding becoming evident. |
| 4 | Slightly rounded corners. |
| 3 | Rounding evident but not extreme. |
| 2 | Accelerated rounding. |
| 1.5–1 | Extreme wear, possibly affecting framing; at 1, possible missing corner / destructive wear. |

Fingers, sleeves, or blur covering a corner is a photo-quality fail, not a free pass on that corner.

### 3.3 Edges

| Edges subgrade | Observable criteria |
|---|---|
| 10–9 | Clean, sharp edges; no notching or chipping. (9 still has no published allowance for edge wear.) |
| 8 | No published allowance for notching; any visible edge chip should usually cap this attribute at 7 or below. |
| 7 | No explicit notching language; keep this tight — visible notching is a 6-and-under description. |
| 6 | Very slight notching on edges. |
| 5 | Minor chipping on edges. |
| 4–3 | Noticeable edge wear (3: “edges may exhibit noticeable wear”). |
| 2–1 | Chipping of enamel, advanced wear, possible missing pieces. |

Dark-border Pokémon cards and many chrome/Prizm parallels show edge chipping more readily. Call this out in `evidence` when relevant; do not invent a looser standard for those issues. The published standard does not give a different numeric edge tolerance by set.

### 3.4 Surface

Inspect both faces (when present) for gloss, scratches, print defects, stains, wrinkles, dents, fingerprints, scuffs, and creases. Tilt / glare is both a defect detector and a photo-quality risk.

| Surface subgrade | Observable criteria |
|---|---|
| 10 | Full original gloss; no staining of any kind; at most a slight print imperfection that does not impair appeal; sharp focus. |
| 9 | At most **one** minor flaw from: very slight reverse wax stain, minor print imperfection, or slightly off-white borders. No scratches in the published 9 list. |
| 8 | The 8 list still does not include a scratch; a visible scratch should generally cap surface at 7 or below. Print / reverse wax / off-white borders may appear in combination (“and/or”). |
| 7 | Slight surface wear on close inspection; minor print blemish; slight reverse-only wax stain; most original gloss retained; focus may be slightly out of register. |
| 6 | Visible surface wear or a print defect that does not detract from appeal; very light scratch only on close inspection; some gloss loss. |
| 5 | More visible wear or print defects; several light scratches on close inspection; more apparent gloss loss. |
| 4 | Noticeable but modest wear; light scuffing or scratches; some gloss retained; a light crease may be visible. |
| 3 | Apparent wear, possible scratches; much gloss lost; possible crease; possible front stain. |
| 2 | Obvious wear; several creases possible; gloss may be absent; discoloration. |
| 1.5 | Advanced wear, heavy creases, but still fully intact. |
| 1 | Destructive surface: break-through creases, extreme dirt/discoloration, warping, missing pieces. |

Print lines, factory print dots, and registration issues are condition attributes (they can cap the grade) even though they are not “wear.”

---

## 4. Combining subgrades into a predicted PSA grade

PSA publishes an **overall** grade, not four official numbers. In the published definitions, a single disqualifying attribute keeps a card out of a higher grade (a visible scratch is outside the 9 and 8 paragraphs; a soft corner is outside the 9 paragraph; reverse centering worse than 75/25 is outside a 10). TenCheck therefore models the overall grade as **limited by the weakest attribute**, with a narrow, explicit exception for half-points and for documented eye-appeal discretion (which we treat as uncertainty, not as an upgrade).

### 4.1 Whole-grade floor (default rule)

Let `C, K, E, S` be the point estimates for centering, corners, edges, and surface, each already snapped to a legal PSA step (1, 1.5, …, 8.5, 9, 10).

```
whole_floor = floor_to_whole(min(C, K, E, S))
# floor_to_whole(8.5) -> 8; floor_to_whole(9) -> 9; floor_to_whole(10) -> 10
```

A card cannot be predicted above the weakest attribute's whole grade. This is the default combination rule.

### 4.2 Half-point eligibility (narrow, and still a range)

A half-point *above* `whole_floor` (only if `whole_floor` is in 2…8; never 9.5) may be included in the predicted range when **all** of the following hold:

1. No likely qualifier (MK, MC, OC, ST, PD, OF) is flagged.
2. The other three attributes are clearly stronger than `whole_floor` (typically at least one full grade higher, or visually high-end for that grade).
3. Centering is, in most cases, about 5–10 points better than the published tolerance for `whole_floor`, matching the 2008 language. If centering is only marginal, the half-point may still be mentioned as the top of a wider range, but confidence in the half-point must stay low.

The half-point is a **high-end-within-grade** call, not a midpoint. If the evidence is mixed, include both `N` and `N.5` in the range rather than picking one.

### 4.3 Qualifiers

If a single attribute would otherwise sink an otherwise strong card, the model may also output a possible qualified grade (for example `8 OC`) as an alternate interpretation. Do not treat a qualified grade as a half-point. MK and MC, when clearly present, should be flagged whenever the rest of the card is graded.

### 4.4 Always a range, never a guaranteed number

The API output is:

- `grade_range.low` and `grade_range.high` on the PSA scale (legal steps only; never 9.5).
- `confidence` = the model's estimated probability that the **eventual PSA overall grade falls inside that range**.
- Optional `most_likely` may be stored internally for the submit/don't engine, but **user-facing copy must not present `most_likely` as a guaranteed or official grade.** If product copy names a single number, it must be framed as the most likely value *inside a range*, with the confidence attached to the range.

Range construction:

1. Start from the weakest-attribute floor and the uncertainty intervals on each subgrade.
2. `low` = the lowest whole or half grade that is still plausible given the weakest attribute's `low`.
3. `high` = the highest grade that remains plausible if the weakest attribute's `high` and any eye-appeal discretion both break the card's way. Cap `high` at 10, and never at 9.5.
4. If photo quality is degraded, widen the range and/or force a reshoot (§6).
5. If the card is clearly mid-grade with no close calls, the range may be a single step wide (for example 7–8) at high confidence. A one-step range is still a range. A 10-only range is allowed only when front *and* back photos are high quality, centering is comfortably inside 55/45 and 75/25, and corners, edges, and surface show no disqualifying flaw — and even then `confidence` must be less than 1.0, because of grader discretion and unseen defects.

### 4.5 Confidence scale (draft)

| Confidence | Meaning | Typical range width |
|---|---|---|
| ≥ 0.85 | Photos are clean; attributes sit comfortably inside a band; no discretion zone. | 1 step (e.g. 8–9) |
| 0.70–0.84 | One borderline attribute or a mild photo issue. | 1–2 steps |
| 0.50–0.69 | Multiple borderlines, missing back with a high-grade possibility, or moderate glare/angle. | 2+ steps |
| < 0.50 | Do not use for a submit/don't verdict except to say “insufficient photo evidence.” Prefer `reshoot_required`. | wide or withheld |

These buckets are a starting prior. They must be **calibrated** on the labeled test set (see `test-set-plan.md`); do not publish them as proven until that work is done.

---

## 5. Submit-or-don't use of the range

The submit/don't verdict is a business decision that sits *on top of* the grade range (and on pricing, which is out of scope for this rubric). Draft rule:

- Use the **range**, not a point estimate, when comparing raw vs. PSA 9 / PSA 10 value.
- If the range includes both a break-even or losing grade and a profitable grade, the verdict must say so and must not hide the downside.
- If `reshoot_required` is true, the verdict is “reshoot,” not “submit” or “don't.”

---

## 6. Photo-quality checks

Run these **before** trusting any subgrade. Each check returns `pass`, `degrade_confidence`, or `reshoot_required`, plus a short reason.

| Check | What to detect | Default action |
|---|---|---|
| Blur / focus | Motion blur or soft focus, especially at corners and edges. | Reshoot if any corner or a long edge is unreadable; otherwise degrade. |
| Glare / specular bloom | Hot spots that hide gloss, scratches, or print lines, or that wash out a border (centering becomes unmeasurable). | Reshoot if glare covers a corner, a material stretch of edge, or enough surface that scratches could be hidden; otherwise degrade and widen surface `low`. |
| Angle / perspective | Card not reasonably orthogonal; keystone distortion that biases centering. | Reshoot if measured centering would change grade bands under a plausible perspective correction; otherwise degrade centering confidence. |
| Crop / framing | Any corner or edge cut off, or too little margin to judge edge chipping. | Reshoot. |
| Occlusion | Fingers, labels, reflections of the photographer, or objects covering the card. | Reshoot if a corner/edge/surface region is hidden. |
| Sleeve / toploader / card saver | Card is in a sleeve, top-loader, or semi-rigid holder. Holder scratches, haze, and seams can be mistaken for card defects; true corner/edge wear can be hidden. | **Reshoot out of the holder** for any range whose `high` is 8 or above. For obviously mid/low-grade cards, a held-in-sleeve estimate may be allowed at reduced confidence, with `holder_present: true`. |
| Missing back photo | Only a front is provided. | Reshoot required if the proposed `high` is 9 or 10, or if the front suggests a possible reverse stain/centering issue. Otherwise allow a wider range, cap `high` at 8 unless the user is clearly informed that the back is ungraded, and set `missing_back: true`. A 10 must not be the sole or floor prediction without a back. |
| Resolution | Effective card long-edge below ~1200 px (about 13.5 px/mm), heavy compression, or obvious upscaling. | Degrade; reshoot if corners cannot be judged. |
| Lighting / color | Mixed light, strong color cast, or uneven illumination that can hide stains or off-white borders. | Degrade; reshoot if stain/border color cannot be judged. |
| Multiple cards or slab already graded | Image is a PSA slab, or several cards in one frame. | Reshoot: one raw card, front, filling the frame. Slab photos are out of domain for this product (see `test-set-plan.md`). |
| Suspected alteration | Uneven edges that look cut, reccolored borders, residue, pressed creases. | Do not assign a high-confidence numeric grade. Flag `ungradable_risk`. Request clearer photos; still do not claim an N-code as fact. |

**Fail-closed rule:** if a check is `reshoot_required`, the API still may return whatever partial observations it has, but `reshoot_required` must be true, `confidence` must be low, and the submit/don't verdict must not run.

Recommended capture guidance (return this in `capture_guidance` when asking for a reshoot): plain contrasting background; card out of sleeve and top-loader; front and back; camera square to the card; even diffuse light; no on-camera flash bounce; all four corners in frame; optional gentle tilt shots if glare is unavoidable on chrome or textured cards.

---

## 7. Draft vision-model prompt

Use as the system prompt (or an equivalent structured instruction set) for the grading model. The model should return **only** the JSON object in §8.

```
You are TenCheck's card-condition estimator. You are not PSA, you are not a PSA grader, and you do not issue a PSA grade. You estimate a plausible PSA overall grade RANGE from user phone photos, using PSA's publicly published standards, and you never claim a single guaranteed number.

Inputs may include a front image, a back image, and optional tilt/detail crops. If an image is missing or unusable, say so. Do not invent evidence you cannot see.

Follow this procedure in order:

1. Photo quality. Check for blur, glare, camera angle, crop, occlusion, sleeve/toploader/card-saver, missing back, low resolution, and mixed lighting. If a check fails badly, set reshoot_required=true and explain what to recapture. Do not run a high-confidence grade on a bad photo.

2. Identify the card only as far as the photo supports (game or sport, and any obvious set cues). Identification errors must not be dressed up as grading certainty.

3. Score four internal attributes separately, each as a low/high range and a point estimate on the PSA scale (legal steps: 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10). There is no 9.5.
   - Centering: measure left/right and top/bottom on each visible face. Use the worse axis on that face. Apply these published ceilings: 10 = approx. 55/45 front and 75/25 back; 9 = approx. 60/40 front and 90/10 back; 8 = approx. 65/35 front and 90/10 back; 7 = approx. 70/30 front and 90/10 back; 6 = 80/20 front and 90/10 back; 5 and 4 = 85/15 front and 90/10 back; 3, 2, and 1.5 = 90/10 front and back. PSA 1 has no published centering number in the current Poor paragraph. Treat values near a published line as borderline. Do not auto-apply any 5% centering leeway; if the card is in a discretion zone, widen the range.
   - Corners: four perfectly sharp = 10; no fraying for a 9; slightest fraying on one or two corners first appears at 8; slight fraying on some corners at 7; graduated fraying at 6; minor rounding at 5; slightly rounded at 4; more rounding at 3; accelerated rounding at 2; extreme or missing at 1.5–1. The weakest corner caps the attribute.
   - Edges: no chipping at 10–9; visible notching generally caps at 6 (very slight) or 5 (minor chipping) or below.
   - Surface: 10 is full gloss, no stains, only a slight non-impairing print allowance; 9 allows only one minor listed flaw (slight reverse wax stain, minor print imperfection, or slightly off-white borders) and does not list scratches or soft corners; a visible scratch generally caps surface at 7 or below; then follow the published wear ladder down through creases, gloss loss, and missing pieces. A Fair 1.5 card must still be fully intact.

4. Combine into an overall RANGE using the weakest-attribute rule: the overall grade is limited by the lowest of the four attributes. A half-point (2.5–8.5 only, never 9.5) may be included when the card looks high-end within the whole grade, usually with centering 5–10 points better than that grade's published tolerance, and only if no qualifier is likely. Eye-appeal discretion can move a borderline card either way; model that as a wider range, not as an upgrade.

5. Flag possible qualifiers (MK, MC, OC, ST, PD, OF) and ungradable risks (trimming, restoration, recoloring, cleaning, altered stock, authenticity). Do not assert an N-code as fact from a phone photo.

6. Output grade_range.low, grade_range.high, and confidence = your probability that a PSA overall grade would fall inside that range. Confidence must be < 1. Confidence must drop when photos are imperfect or attributes are near a line. If you include a most_likely value, it is only the mode inside the range, never a guarantee.

7. Return only valid JSON matching the required schema. Cite visible evidence in plain language. If you cannot see it, do not claim it.
```

---

## 8. JSON output schema

Draft schema for the grading endpoint. Field names are stable enough to implement against; v0 may still add fields, but should not silently change meanings.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "TenCheckGradeEstimateV0",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "schema_version",
    "disclaimer",
    "photo_quality",
    "subgrades",
    "grade_range",
    "confidence",
    "reshoot_required",
    "limiting_attribute"
  ],
  "properties": {
    "schema_version": { "const": "tencheck-grade-v0" },
    "disclaimer": {
      "type": "string",
      "const": "Estimate only. Not a PSA grade and not affiliated with PSA. Output is a range with a confidence, never a guaranteed grade."
    },
    "card_identification": {
      "type": "object",
      "properties": {
        "category": { "type": ["string", "null"], "description": "e.g. pokemon, baseball, basketball" },
        "notes": { "type": "string" }
      }
    },
    "photo_quality": {
      "type": "object",
      "required": ["checks", "summary"],
      "properties": {
        "checks": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["name", "status"],
            "properties": {
              "name": {
                "type": "string",
                "enum": [
                  "blur", "glare", "angle", "crop", "occlusion",
                  "holder", "missing_back", "resolution", "lighting",
                  "multiple_or_slab", "alteration_risk"
                ]
              },
              "status": { "type": "string", "enum": ["pass", "degrade_confidence", "reshoot_required"] },
              "reason": { "type": "string" }
            }
          }
        },
        "summary": { "type": "string" },
        "holder_present": { "type": "boolean" },
        "missing_back": { "type": "boolean" },
        "capture_guidance": { "type": "array", "items": { "type": "string" } }
      }
    },
    "centering_measurements": {
      "type": "object",
      "properties": {
        "front_lr": { "type": ["string", "null"], "description": "e.g. '56/44'" },
        "front_tb": { "type": ["string", "null"] },
        "front_worse": { "type": ["string", "null"] },
        "back_lr": { "type": ["string", "null"] },
        "back_tb": { "type": ["string", "null"] },
        "back_worse": { "type": ["string", "null"] },
        "measurable": { "type": "boolean" },
        "notes": { "type": "string" }
      }
    },
    "subgrades": {
      "type": "object",
      "required": ["centering", "corners", "edges", "surface"],
      "properties": {
        "centering": { "$ref": "#/$defs/subgrade" },
        "corners": { "$ref": "#/$defs/subgrade" },
        "edges": { "$ref": "#/$defs/subgrade" },
        "surface": { "$ref": "#/$defs/subgrade" }
      }
    },
    "limiting_attribute": {
      "type": "string",
      "enum": ["centering", "corners", "edges", "surface", "photo_quality", "multiple", "unknown"]
    },
    "grade_range": {
      "type": "object",
      "required": ["low", "high"],
      "properties": {
        "low": { "$ref": "#/$defs/psa_step" },
        "high": { "$ref": "#/$defs/psa_step" }
      }
    },
    "most_likely": {
      "description": "Optional internal mode inside the range. Never present as a guaranteed grade.",
      "$ref": "#/$defs/psa_step"
    },
    "confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 0.99,
      "description": "Estimated P(true PSA overall grade is inside grade_range)."
    },
    "possible_qualifiers": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["code", "likelihood"],
        "properties": {
          "code": { "type": "string", "enum": ["MK", "MC", "OC", "ST", "PD", "OF"] },
          "likelihood": { "type": "string", "enum": ["possible", "likely"] },
          "evidence": { "type": "string" }
        }
      }
    },
    "ungradable_risk": {
      "type": "object",
      "properties": {
        "flagged": { "type": "boolean" },
        "suspected": {
          "type": "array",
          "items": { "type": "string", "enum": ["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "unknown"] }
        },
        "evidence": { "type": "string" }
      }
    },
    "reshoot_required": { "type": "boolean" },
    "evidence_summary": { "type": "string" }
  },
  "$defs": {
    "psa_step": {
      "type": "number",
      "enum": [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10]
    },
    "subgrade": {
      "type": "object",
      "required": ["score", "low", "high", "confidence", "evidence"],
      "properties": {
        "score": { "$ref": "#/$defs/psa_step" },
        "low": { "$ref": "#/$defs/psa_step" },
        "high": { "$ref": "#/$defs/psa_step" },
        "confidence": { "type": "number", "minimum": 0, "maximum": 0.99 },
        "evidence": { "type": "string" }
      }
    }
  }
}
```

Example (illustrative only — not a real card):

```json
{
  "schema_version": "tencheck-grade-v0",
  "disclaimer": "Estimate only. Not a PSA grade and not affiliated with PSA. Output is a range with a confidence, never a guaranteed grade.",
  "photo_quality": {
    "checks": [
      {"name": "blur", "status": "pass"},
      {"name": "glare", "status": "degrade_confidence", "reason": "Small specular spot on upper-right front surface."},
      {"name": "angle", "status": "pass"},
      {"name": "holder", "status": "pass"},
      {"name": "missing_back", "status": "pass"}
    ],
    "summary": "Usable front and back; mild front glare near one edge.",
    "holder_present": false,
    "missing_back": false,
    "capture_guidance": []
  },
  "centering_measurements": {
    "front_lr": "58/42",
    "front_tb": "52/48",
    "front_worse": "58/42",
    "back_lr": "70/30",
    "back_tb": "60/40",
    "back_worse": "70/30",
    "measurable": true,
    "notes": "Front worse-axis 58/42 is outside the published 10 band and inside the 9 band, close enough to 55/45 to keep 10 in a low-confidence tail only if other attributes were perfect — they are not the limiter here."
  },
  "subgrades": {
    "centering": {"score": 9, "low": 8.5, "high": 9, "confidence": 0.8, "evidence": "Front 58/42, back 70/30; 10 front limit not met."},
    "corners": {"score": 8, "low": 8, "high": 9, "confidence": 0.7, "evidence": "Slight whitening on one top corner; other three appear sharp."},
    "edges": {"score": 9, "low": 8, "high": 9, "confidence": 0.65, "evidence": "No obvious chipping; mild glare on one long edge."},
    "surface": {"score": 9, "low": 8, "high": 9, "confidence": 0.7, "evidence": "Gloss looks strong; no crease or stain seen; glare could hide a light scratch."}
  },
  "limiting_attribute": "corners",
  "grade_range": {"low": 8, "high": 9},
  "most_likely": 8,
  "confidence": 0.78,
  "possible_qualifiers": [],
  "ungradable_risk": {"flagged": false, "suspected": [], "evidence": ""},
  "reshoot_required": false,
  "evidence_summary": "Weakest attribute is a slightly worn corner, which under the published 9 paragraph is not a listed 9 flaw. Centering already caps a 10. Predicted overall range 8–9."
}
```

---

## 9. Open implementation notes (for the Grading Lead)

1. This v0 models PSA's overall grade as limited by the weakest published attribute. That is a TenCheck rule, not a formula PSA prints. If later labeled data shows systematic exceptions (for example, frequent eye-appeal upgrades), adjust the *range and calibration*, not by quietly emitting a single optimistic number.
2. The 5% leeway / “approximately” language is a source of both hope and missed 10s. v0 treats it as uncertainty.
3. Phone photos will systematically under-detect gloss loss, light hairline scratches, and some edge chipping. The surface and edges `low` values should be allowed to sit below what a single still photo “looks like.” Calibration on real pre-grade phone photos is the only honest fix; see `test-set-plan.md`.
4. Re-check https://www.psacard.com/gradingstandards on any standards revision, and record the date next to every published accuracy number.

---

*End of rubric-v0. Draft only. 2026-11-27.*
