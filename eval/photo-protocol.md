# TenCheck photo protocol (v0)

A short, phone-friendly checklist for photographing cards you own. Front and back of one card at a time. These photos, plus the official PSA grade when it comes back, are how we build the test set.

**Only photograph cards you own.** Do not download or copy photos from PSA cert or population pages, eBay, TCGplayer, Reddit, or any other marketplace or social feed.

Prefer **raw cards, before they go to PSA**. Take the photos first, then ship. File dates should predate the cert.

---

## Setup

1. **Background.** Plain and uncluttered. Use a dark surface for light-border cards, a light surface (a sheet of paper is fine) for dark-border or chrome cards.
2. **Lighting.** Even, diffuse light. Daylight by a window or a single lamp. Avoid mixed color temperatures (lamp plus window). Do not use on-camera flash.
3. **Sleeve.** Take the card out of the sleeve, top-loader, or card saver. If you cannot, still take the photos and write `in sleeve` or `in toploader` in `notes`. Sleeved or slabbed shots are not used for headline accuracy.
4. **Angle.** Hold the phone directly above the card, parallel to the table. No tilt, no keystone. All four corners must be in the frame, with a little margin around the edges.

---

## Shoot

5. **Front.** One sharp photo, filling the frame. Look at the screen before you move on.
6. **Back.** Same distance, same angle, same light.
7. **Optional tilt.** If the card is chrome, Prizm, or very shiny and a glare spot will not go away, take one extra gentle-tilt shot (`_front_tilt`, and `_back_tilt` if needed) so surface scratches can be seen.

### Glare and focus check (before you put the card away)

- Zoom in on all four corners. They must be sharp, not smeared.
- No corner or edge is cut off.
- No fingers, labels, or table clutter covering the card.
- No hot white glare washing out a border or hiding a patch of the surface. Move the lamp or yourself and retake if you see one.

---

## File naming

Rename (or set the camera/files app name) before you shoot the next card. Use the same `card_id` you will put in the labels spreadsheet.

```
<card_id>_front.jpg
<card_id>_back.jpg
<card_id>_front_tilt.jpg    (optional)
<card_id>_back_tilt.jpg     (optional)
```

Example: `tc001_front.jpg`, `tc001_back.jpg`.

Rules: short stable ids (`tc001`, `tc002`, …). Never reuse an id. Front and back of the same card share one id. Note your phone model once per session (for example `iPhone 16`) in that session's first `notes` cell, or in a sidecar text file.

---

## Labels CSV

After the shoot, add one row per card to `data/labels.csv` (template below; a blank copy already lives at that path). Leave `psa_grade`, `psa_cert`, and `grade_date` **blank** until you have the official PSA result — or, for a card you already had graded, until you have recorded **your own** cert and grade. Do not guess a grade.

### Columns

| Column | What to enter |
|---|---|
| `card_id` | Same id as the filenames, e.g. `tc001` |
| `game` | `pokemon`, `baseball`, `basketball`, `football`, `hockey`, or `other` |
| `set` | Set name, e.g. `Base Set`, `2023 Prizm` |
| `card_name` | e.g. `Charizard`, `Patrick Mahomes` |
| `number` | Set number, e.g. `4`, `1/99` |
| `photo_date` | Date you took the photos, `YYYY-MM-DD` |
| `raw_or_graded` | `raw` if the card was not in a slab; `graded` if you photographed an already-graded / slabbed card |
| `psa_cert` | **Your own cert number only, and only for a card you own.** Leave blank if none yet. Never copy a cert from a PSA lookup, eBay, or anyone else's card. |
| `psa_grade` | Official PSA overall grade (`8`, `8.5`, `9`, `10`, …). Leave blank until you have it. Do not coerce `8.5` to `8`. There is no PSA 9.5. |
| `grade_date` | `YYYY-MM-DD` when the official grade was issued or when you recorded it |
| `notes` | Sleeve, leftover glare, phone model, anything unusual |
| `consent_ownership` | `team-owned` for your cards. Later: `user-opt-in` only with a written license |

### Header (copy this if you start a new file)

```
card_id,game,set,card_name,number,photo_date,raw_or_graded,psa_cert,psa_grade,grade_date,notes,consent_ownership
```

Every team-owned row should have `consent_ownership=team-owned`.

### What not to put in this file

- Photos or certs you do not own.
- Grades guessed by a model, a friend, or an “expected PSA grade” dataset.
- Anything sourced from PSA cert/population data, eBay, TCGplayer, Reddit, Kaggle, or Hugging Face scrapes.

`raw` front-and-back phone photos with a later official PSA grade are the only records that count toward a published accuracy number. Slab photos may be kept with `raw_or_graded=graded` for study, but they are a different domain. Until at least 30 labeled raw records exist, the eval harness will refuse any public accuracy claim. Until then, n starts at 0.

Protocol version: `tencheck-capture-v0`. 2026-11-27.
