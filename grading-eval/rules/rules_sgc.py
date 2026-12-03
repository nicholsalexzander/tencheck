"""SGC steps, built ONLY from SGC's own wording.
Source: live browser capture of https://gosgc.com/card-grading/scale on 2026-12-02 (all 20 grade tabs, verbatim):
  ../sgc-live/sgc-scale-2026-12-02.md   (copy saved at sources/sgc-scale-2026-12-02.md)
Alex 2026-12-02 (relayed via Chief): "Fix the SGC issue I don't want it to use PSA rules I want it to use its own rules
if SGC is picked as the grading option."  No SGC value is read from PSA or CGC data: there is no proxy_of anywhere.

Rules for turning SGC prose into limits (every mapping is an assumption, interpretation:true; see grade-rules.md section 6):
  * What SGC states as a number (centering ratios) is recorded as published in `stated_ratio`.
  * Counts: "a / one" = 1, "a few" = 3, "some" = 3 (fewer than all four corners).  Plural "flaw(s)" at 9.5 = 1 (monotonic with 9).
  * Severity words: "tiny / slight nick / very minor / under close examination" -> slight (zoom-only), at grades 10-8.
    "minor / small / light / slight ... may be evident" -> minor.  "slightly rounded / minor rounding / modest / noticeable / more evident" -> moderate.
    "heavy / poorer / rounded and/or fraying / pinhole / stronger" -> heavy.  Missing portions -> severe.
  * Wording silent on a defect type at a grade -> the type gets the nearest higher SGC grade's limit (never a looser one
    than a higher grade) for lower grades, and 'none' for grades 10-8.5 where SGC names no allowance.
  * 6.5, 5.5, 4.5, 3.5, 2.5 are defined by SGC only as the high end of the grade below ("high-end overall quality and eye appeal").
    No measurable criteria exist, so the engine never outputs them (listed in `unmodeled_grades`); results round DOWN to the whole grade.
"""
import json
from rules_common import *

CAPTURE = "../sgc-live/sgc-scale-2026-12-02.md"
CAPTURE_COPY = "sources/sgc-scale-2026-12-02.md"
D = D_SGC   # 2026-12-02
# SGC back-centering limits (locked). SGC states ONE ratio per grade and names no face.
# Alex 2026-12-02 (relayed via Chief): "A: keep the current SGC back centering limits, labeled as our interpretation".
# Policy (unchanged from the 2026-12-01 both-faces decision): 50 at 10 PRI on both faces;
# 10 GM and 9.5 front 55 / back 75; Mint 9 down to 1.5 published front ratio, back 90; Poor 1 has no figure.
# These back numbers are TenCheck's interpretation, not SGC text.
# A "same_ratio" option (apply SGC's front ratio to the back) was considered and rejected; it is not a switch.

Q = {
    "10PRI": 'A "virtually flawless" card. 50/50 centering, crisp focus, four sharp corners*, free of stains, no breaks in surface gloss, no print or refractor lines, and no visible wear under magnification.',
    "10GM": '55/45 or better centering, sharp focus, four sharp corners*, free of stains, no breaks in surface gloss, no print or refractor lines, and no visible wear. A slight print spot visible under close scrutiny is allowable if it does not detract from the aesthetics of the card.',
    9.5: 'Is a card that at first glance appears to be Gem Mint 10 upon close inspection it may have a tiny flaw(s) that keeps it from grading GEM MT 10.',
    9: '60/40 or better centering, sharp focus and four sharp corners*. A minor flaw may exist upon close examination. A minor flaw may be, but is not limited to: a slight nick to one corner, a small gloss break or surface scratch, a minor print line or minor refractor line, a minor focus or color imperfection, or a small print spot.',
    8.5: '65/35 or better centering, four sharp corners*. A few minor flaws may exist upon close examination. A minor flaw may be, but is not limited to: a slight nick to one corner, a small gloss break or surface scratch, a minor print line or minor refractor line, a minor focus or color imperfection, or a small print spot.',
    8: '65/35 or better centering, corners sharp to the naked eye but may exhibit slight wear under closer examination. A few small flaws may exist upon close examination. A small flaw may be, but is not limited to: very minor wear on one corner, a gloss break or surface scratch, a print line or refractor line, a focus or color imperfection, or a print spot.',
    7.5: '70/30 or better centering, a few small flaws may exist upon close examination. A small flaw may be, but is not limited to: very minor wear on one corner, a gloss break or surface scratch, a print line or refractor line, a focus or color imperfection, or a print spot.',
    7: '70/30 or better centering, slight wear on some corners, minor scratching, some print spots or speckling, and print lines or refractor lines are acceptable. Card may exhibit a slightly skewed (diamond) cut.',
    6.5: 'An EX/NM card that exhibits high-end overall quality and eye appeal.',
    6: '75/25 or better centering, slight fuzzing of corners may be evident, skewed cut may be more evident, focus or register may be off, and slight notching of edges may exist.',
    5.5: 'An EX card that exhibits high-end overall quality and eye appeal.',
    5: '80/20 or better centering, minor rounding or fuzzing of corners, roughness or chipping along edge (no layering), one VERY slight surface or "spider" crease may exist on one side of the card, gloss may be lost from surface with some scratching that does not detract from the aesthetics of the card.',
    4.5: 'A VG/EX card that exhibits high-end overall quality and eye appeal.',
    4: '85/15 or better centering, corners are slightly rounded with modest surface wear. Light hairline crease may show on one or both sides. A light tear or surface break may exist.',
    3.5: 'A VG card that exhibits high-end overall quality and eye appeal.',
    3: '90/10 or better centering, corners more rounded--but not excessive, stronger creasing may exist. Poorer focus, registration, and discoloration, and staining are more noticeable.',
    2.5: 'A GOOD card that exhibits high-end overall quality and eye appeal.',
    2: 'Centered 90/10 or better. This card usually exhibits one or more of these characteristics: heavy print spots, heavy crease(s), pinhole(s), color or focus imperfections or discoloration, surface scuffing or tear, rounded and/or fraying corners, ink or pencil marking(s), and lack of all or some original gloss.',
    1.5: 'Centered 90/10 or better. This card usually exhibits several of these characteristics: heavy print spots, heavy crease(s), pinhole(s), color or focus imperfections or discoloration, surface scuffing or tears, rounded and/or fraying corners, ink or pencil marking(s), and lack of all or some original gloss, a small portion of the card may be missing.',
    1: 'This card usually exhibits many of these characteristics: heavy print spots, heavy crease(s), pinhole(s), color or focus imperfections or discoloration, surface scuffing or tears, rounded and/or fraying corners, ink or pencil marking(s), and lack of all or some original gloss, small portions of the card may be missing.',
}

DISPLAY_LABEL = "SGC back centering: TenCheck interpretation"
BACK_DECISION = (
    'Decided 2026-12-02, Alex (relayed via Chief): "A: keep the current SGC back centering limits, labeled as our interpretation". '
    "The back limits are TenCheck's interpretation, not SGC text: 50 at 10 PRI on both faces, "
    "front 55 / back 75 at 10 GM and 9.5, published front ratio and back 90 from Mint 9 down to 1.5, no figure at Poor 1."
)
FACE_NOTE = ("SGC publishes one ratio per grade and does not name a face. "
             "Alex 2026-12-01 ('All 7 as recommended', relayed via Chief): check both faces. "
             "The stated ratio is applied to the front. " + BACK_DECISION +
             " Engine adds measurement_tolerance_points at 50.")


def fr(g, text):
    """A fragment must be a verbatim substring of grade g's captured text."""
    assert text in Q[g], (g, text)
    return text


def back_for(ratio):
    """Locked back_max for an SGC-stated (or inherited) front ratio. Not a policy switch."""
    if ratio == 50:
        return 50
    if ratio <= 55:
        return 75
    return 90


def C(g, ratio, quote_frag, label_note=None):
    """Centering with an SGC-stated ratio: block is an assumption (face reading), the number itself is published."""
    c = cent(ratio, back_for(ratio), "assumption", SGC, D, fr(g, quote_frag), FACE_NOTE + (" " + label_note if label_note else ""))
    c["stated_ratio"] = {"value": ratio, "status": "published", "quote": quote_frag, "source_url": SGC, "checked_date": D}
    c["display_label"] = DISPLAY_LABEL
    return c



def C_inh(front, quote_frag, note):
    """9.5-style inherited front ratio: same back policy and display_label as C()."""
    c = cent(front, back_for(front), "assumption", SGC, D, quote_frag, note)
    c["display_label"] = DISPLAY_LABEL
    return c


def C_none(note):
    """Poor 1: no published ratio, still carries the back-centering interpretation label."""
    c = cent(None, None, "assumption", SGC, D, None, note)
    c["display_label"] = DISPLAY_LABEL
    return c


def blk(g, limit, frag, note=None):
    return block(limit, SGC, D, fr(g, frag), note)


def cutb(g, mx, frag, note):
    b = block({"max": mx}, SGC, D, fr(g, frag) if frag else None, note)
    return b


SOFT = ["print_spot", "print_line", "scratch", "scuff", "dent", "gloss_loss", "focus_registration"]
STAIN = ["stain", "wax_stain", "border_discoloration"]


def rl(types, sev, **counts):
    return {t: L(sev, **counts) for t in types}


def surface(g, quote_frag, rules, groups=None, default=None, note=None):
    return surf(SGC, D, fr(g, quote_frag), default or L("none"), rules, groups or [], note)


def grp(types, n, min_sev="slight"):
    return [{"types": list(types), "min_severity": min_sev, "max_items": n}]


def sgc():
    # verbatim text per step key
    def stp(key, grade, label, centering, corners, edges, surf_b, cut_b, extra=None):
        ex = {"definition_capture_path": CAPTURE, "definition_capture_copy": CAPTURE_COPY}
        ex.update(extra or {})
        return step(grade, label, centering, corners, edges, surf_b, cut=cut_b, quote=Q[key], url=SGC, date=D, extra=ex)

    NOCUT = "SGC names no diamond-cut allowance at this grade (first mention is 7: 'slightly skewed (diamond) cut'), so none is allowed."
    MISS_CORNER = ["missing_piece"]

    steps = [
        stp("10PRI", 10, "10 PRI (Pristine)",
            C("10PRI", 50, "50/50 centering", "Pristine applied to BOTH faces (conservative), confirmed Alex 2026-12-01."),
            blk("10PRI", L("none"), "four sharp corners*", "The '*' has no footnote on the page; read literally, no corner wear."),
            blk("10PRI", L("none"), "no visible wear under magnification"),
            surface("10PRI", "free of stains, no breaks in surface gloss, no print or refractor lines", {},
                    note="Print spots are not mentioned at Pristine; none allowed. 'crisp focus' -> focus_registration none."),
            cutb("10PRI", "none", None, NOCUT),
            extra={"special_label": "pristine_10", "forbidden_corner_types": MISS_CORNER}),
        stp("10GM", 10, "10 GM (Gem)",
            C("10GM", 55, "55/45 or better centering"),
            blk("10GM", L("none"), "four sharp corners*", "The '*' has no footnote on the page; read literally, no corner wear."),
            blk("10GM", L("slight", slight=1), "no visible wear", "'Visible' read as naked-eye: one zoom-only edge flaw tolerated (assumption)."),
            surface("10GM", "A slight print spot visible under close scrutiny is allowable", {"print_spot": L("slight", slight=1)},
                    note="Only a print spot is allowed; stains, gloss breaks and print/refractor lines are listed as absent."),
            cutb("10GM", "none", None, NOCUT),
            extra={"special_label": "gem_mint_10", "forbidden_corner_types": MISS_CORNER}),
        stp(9.5, 9.5, "9.5 Mint+",
            C_inh(55, fr(9.5, "at first glance appears to be Gem Mint 10"),
                  "SGC states no ratio for 9.5. Inherits SGC's own 10 GM figure ('appears to be Gem Mint 10') = front 55; back 75. " + BACK_DECISION),
            blk(9.5, L("slight", slight=1), "it may have a tiny flaw(s)", "'tiny' = slight; 'flaw(s)' read as one per attribute so 9.5 is never looser than 9 (monotonic)."),
            blk(9.5, L("slight", slight=1), "it may have a tiny flaw(s)", "SGC names no edge defect; edges share the tiny-flaw allowance (assumption)."),
            surface(9.5, "it may have a tiny flaw(s)", rl(SOFT, "slight", slight=1), grp(SOFT, 1),
                    note="Flaw type is not named; soft surface types allowed at slight, one in total. Stains, creases and tears not allowed."),
            cutb(9.5, "none", None, NOCUT),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(9, 9, "9 Mint",
            C(9, 60, "60/40 or better centering"),
            blk(9, L("slight", slight=1), "a slight nick to one corner", "'four sharp corners*' plus the listed minor flaw 'a slight nick to one corner' (one corner, slight)."),
            blk(9, L("slight", slight=1), "A minor flaw may exist upon close examination", "SGC names no edge defect; an edge flaw counts as the one 'minor flaw' (assumption)."),
            surface(9, "A minor flaw may be, but is not limited to", rl(SOFT, "minor", minor=1), grp(SOFT, 1),
                    note="'A minor flaw' = one flaw in total across the soft types (gloss break/scratch, print line, focus/color, print spot; scuff and dent are scratch-family)."),
            cutb(9, "none", None, NOCUT),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(8.5, 8.5, "8.5 NM/MT+",
            C(8.5, 65, "65/35 or better centering"),
            blk(8.5, L("slight", slight=3), "a slight nick to one corner", "'A few minor flaws' with 'a slight nick to one corner' as the corner example: a few = 3 corners at slight."),
            blk(8.5, L("slight", slight=3), "A few minor flaws may exist upon close examination", "SGC names no edge defect; a few = 3 (assumption)."),
            surface(8.5, "A few minor flaws may exist upon close examination", rl(SOFT, "minor", minor=3), grp(SOFT, 3),
                    note="a few = 3 flaws in total across the soft types."),
            cutb(8.5, "none", None, NOCUT),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(8, 8, "8 NM/MT",
            C(8, 65, "65/35 or better centering"),
            blk(8, L("slight", slight=4), "corners sharp to the naked eye but may exhibit slight wear under closer examination", "Slight wear under closer examination may be on any corner (no count given)."),
            blk(8, L("slight", slight=3), "A few small flaws may exist upon close examination", "SGC names no edge defect; a few = 3 (assumption)."),
            surface(8, "A few small flaws may exist upon close examination", rl(SOFT, "minor", minor=3), grp(SOFT, 3),
                    note="'small' read as the same size as 'minor' at 8.5. Surface limits match 8.5; centering/corners separate them."),
            cutb(8, "none", None, NOCUT),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(7.5, 7.5, "7.5 NM+",
            C(7.5, 70, "70/30 or better centering"),
            blk(7.5, L("slight", slight=4), "very minor wear on one corner", "Only 'very minor wear on one corner' is named; never looser-than-8 is carried (8 allows slight on all corners)."),
            blk(7.5, L("slight", slight=3), "a few small flaws may exist upon close examination", "SGC names no edge defect; a few = 3 (assumption)."),
            surface(7.5, "a few small flaws may exist upon close examination", rl(SOFT, "minor", minor=3), grp(SOFT, 3),
                    note="Same list as 8."),
            cutb(7.5, "none", None, NOCUT),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(7, 7, "7 NRMT",
            C(7, 70, "70/30 or better centering"),
            blk(7, L("minor", minor=3), "slight wear on some corners", "'slight wear on some corners' (visible, not zoom-only) = minor on some (3) corners."),
            blk(7, L("slight", slight=3), "slight wear on some corners", "SGC names no edge defect at 7; carried from 7.5 (assumption)."),
            surface(7, "minor scratching, some print spots or speckling, and print lines or refractor lines are acceptable",
                    {**rl(["scratch", "scuff", "dent", "gloss_loss", "focus_registration", "print_line"], "minor"), "print_spot": L("minor", minor=3)},
                    note="'some print spots' = 3. Gloss/focus not named at 7: carried from 8 at minor."),
            cutb(7, "slight", "Card may exhibit a slightly skewed (diamond) cut", "'slightly skewed' -> diamond cut 'slight'."),
            extra={"forbidden_corner_types": MISS_CORNER, "forbidden_edge_types": ["chipping", "tear"]}),
        stp(6, 6, "6 EX/NM",
            C(6, 75, "75/25 or better centering"),
            blk(6, L("minor", minor=4), "slight fuzzing of corners may be evident", "'slight fuzzing ... may be evident' -> fuzzy corners at minor on any corner."),
            blk(6, L("minor", minor=4), "slight notching of edges may exist", "'slight notching' -> minor (may be evident at this grade)."),
            surface(6, "focus or register may be off",
                    {**rl(["scratch", "scuff", "dent", "gloss_loss", "print_line"], "minor"), "print_spot": L("minor", minor=3), "focus_registration": L("moderate")},
                    note="Focus/register off -> moderate. Other soft types carried from 7."),
            cutb(6, "moderate", "skewed cut may be more evident", "'skewed cut may be more evident' than 7's slight -> 'moderate'."),
            extra={"forbidden_corner_types": MISS_CORNER, "forbidden_edge_types": ["chipping", "tear"]}),
        stp(5, 5, "5 EX",
            C(5, 80, "80/20 or better centering"),
            blk(5, L("moderate", moderate=4), "minor rounding or fuzzing of corners", "SGC 'minor rounding' = TenCheck 'very minor rounding' = moderate."),
            blk(5, L("moderate", moderate=4), "roughness or chipping along edge (no layering)", "Roughness/chipping up to moderate; 'no layering' read as no tear."),
            surface(5, "one VERY slight surface or \"spider\" crease may exist on one side of the card",
                    {"crease": L("slight", slight=1), **rl(["scratch", "scuff", "dent", "gloss_loss"], "moderate"),
                     "print_line": L("minor"), "print_spot": L("minor", minor=3), "focus_registration": L("moderate")},
                    note="One very slight crease = crease slight, count 1 (both faces together). Gloss may be lost and some scratching = moderate."),
            cutb(5, "moderate", None, "SGC silent; carried from 6."),
            extra={"forbidden_corner_types": MISS_CORNER, "forbidden_edge_types": ["tear"]}),
        stp(4, 4, "4 VG/EX",
            C(4, 85, "85/15 or better centering"),
            blk(4, L("moderate", moderate=4), "corners are slightly rounded with modest surface wear", "'slightly rounded' = moderate; same band as 5 (SGC's 5 and 4 corner wording is near-synonymous)."),
            blk(4, L("moderate", moderate=4), "A light tear or surface break may exist", "SGC names no edge wording at 4 apart from a light tear; carried from 5, tear allowed up to moderate."),
            surface(4, "Light hairline crease may show on one or both sides",
                    {"crease": L("minor", minor=2), "tear": L("minor", minor=1), "surface_break": L("minor", minor=1),
                     **rl(["scratch", "scuff", "dent", "gloss_loss"], "moderate"),
                     "print_line": L("minor"), "print_spot": L("minor", minor=3), "focus_registration": L("moderate")},
                    note="Light hairline crease = crease minor, one or both sides = 2. A light tear or surface break = minor, 1."),
            cutb(4, "moderate", None, "SGC silent; carried from 5."),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(3, 3, "3 VG",
            C(3, 90, "90/10 or better centering"),
            blk(3, L("heavy", heavy=4), "corners more rounded--but not excessive", "'more rounded but not excessive' = heavy."),
            blk(3, L("moderate", moderate=4), "stronger creasing may exist", "SGC silent on edges at 3; carried from 4."),
            surface(3, "stronger creasing may exist. Poorer focus, registration, and discoloration, and staining are more noticeable",
                    {"crease": L("moderate"), "focus_registration": L("heavy"), **rl(STAIN, "moderate"),
                     "tear": L("minor", minor=1), "surface_break": L("minor", minor=1),
                     **rl(["scratch", "scuff", "dent", "gloss_loss"], "moderate"),
                     "print_line": L("minor"), "print_spot": L("minor", minor=3)},
                    note="'stronger creasing' = moderate; 'poorer focus, registration' = heavy; discoloration and staining 'more noticeable' = moderate."),
            cutb(3, "moderate", None, "SGC silent; carried from 4."),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(2, 2, "2 Good",
            C(2, 90, "Centered 90/10 or better"),
            blk(2, L("heavy", heavy=4), "rounded and/or fraying corners", "'rounded and/or fraying corners' = heavy."),
            blk(2, L("moderate", moderate=4), "This card usually exhibits one or more of these characteristics", "SGC names no edge defect at 2; carried from 3."),
            surface(2, "heavy print spots, heavy crease(s), pinhole(s), color or focus imperfections or discoloration, surface scuffing or tear",
                    {"print_spot": L("heavy"), "crease": L("heavy"), "pitting": L("heavy"), "focus_registration": L("heavy"), **rl(STAIN, "heavy"),
                     "scuff": L("heavy"), "gloss_loss": L("heavy"), "tear": L("heavy"), "surface_break": L("heavy"), "writing": L("heavy"),
                     "scratch": L("moderate"), "dent": L("moderate"), "print_line": L("minor")},
                    note="Pinhole(s) -> pitting. 'ink or pencil marking(s)' -> writing. 'lack of all or some original gloss' -> gloss_loss heavy. Scratch/dent/print line not named: carried."),
            cutb(2, "moderate", None, "SGC silent; carried from 3."),
            extra={"forbidden_corner_types": MISS_CORNER}),
        stp(1.5, 1.5, "1.5 Fair",
            C(1.5, 90, "Centered 90/10 or better"),
            blk(1.5, L("severe", severe=1), "a small portion of the card may be missing", "'a small portion' = one corner with missing_piece (severe, count 1); other corners up to heavy."),
            blk(1.5, L("severe", severe=1), "a small portion of the card may be missing", "Same reading for an edge."),
            surface(1.5, "This card usually exhibits several of these characteristics",
                    {**rl(["print_spot", "crease", "pitting", "focus_registration", "scuff", "scratch", "dent", "gloss_loss", "tear", "surface_break", "writing"], "severe"),
                     **rl(STAIN, "severe"), "missing_surface": L("severe", severe=1), "print_line": L("minor")},
                    note="'several of these characteristics' is not a measurable limit: every listed type is allowed up to severe. A small portion missing = missing_surface, count 1."),
            cutb(1.5, "moderate", None, "SGC silent; carried from 2."),
            extra={}),
        stp(1, 1, "1 Poor",
            C_none("SGC states no centering figure for Poor 1 (floor step: always passes). " + BACK_DECISION),
            blk(1, L("severe"), "small portions of the card may be missing", "Floor step: SGC lists 'many' characteristics, no limit."),
            blk(1, L("severe"), "small portions of the card may be missing", "Floor step: no limit."),
            surf(SGC, D, fr(1, "This card usually exhibits many of these characteristics"), L("severe"), {}, [],
                 "Floor step: no limit (staple holes and warping are not named by SGC at any grade, so they only reach this floor)."),
            None,
            extra={}),
    ]
    # step 1 has no cut block (floor): cut_ok passes when "cut" absent.
    for s in steps:
        if s.get("cut") is None:
            s.pop("cut", None)

    unmodeled = []
    for g, label, base in ((6.5, "6.5 EX/NM+", 6), (5.5, "5.5 EX+", 5), (4.5, "4.5 VG/EX+", 4), (3.5, "3.5 VG+", 3), (2.5, "2.5 GOOD+", 2)):
        unmodeled.append({
            "grade": g, "label": label, "base_grade": base, "definition_quote": Q[g],
            "definition_capture_path": CAPTURE, "definition_capture_copy": CAPTURE_COPY,
            "awardable": False,
            **prov("assumption", SGC, D, Q[g],
                   "SGC defines this grade only as the high end of the grade below ('high-end overall quality and eye appeal'). No measurable criterion, "
                   "so TenCheck never outputs it; a card that meets the base grade's limits gets the base grade."),
        })

    return {
        "display_name": "SGC",
        "steps": steps,
        "numeric_steps": [1, 1.5, 2, 3, 4, 5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10],
        "unmodeled_grades": unmodeled,
        "half_grades": {
            "mode": "explicit_steps",
            **prov("assumption", SGC, D,
                   "SGC lists 20 grades (10 PRI, 10 GM, 9.5 ... 1). 9.5, 8.5, 7.5 and 1.5 have their own wording and are explicit steps. "
                   "6.5, 5.5, 4.5, 3.5 and 2.5 are described only as the high end of the grade below.",
                   "No PSA-style half-point rule is applied to SGC. The five plus-grades without criteria are never output (round down).")},
        "special_grades": [
            {"grade": 10, "label": "10 PRI", "key": "pristine_10", **prov("published", SGC, D, Q["10PRI"])},
            {"grade": 10, "label": "10 GM", "key": "gem_mint_10", **prov("published", SGC, D, Q["10GM"])},
        ],
        "gold_label": "Not on SGC's scale page (2026-12-02 capture); never output 'Gold Label'.",
        "qualifiers": [],
        "ignore_surface_types": [],
        "cut_handling": "SGC names diamond cut at 7 ('slightly skewed') and 6 ('skewed cut may be more evident'). Grades 10-7.5 allow none; 5 and below carry 6's moderate. "
                        "Because SGC steps now limit diamond cut, a missing cut finding is a retake for SGC (same rule as CGC).",
        "source_capture": {
            "source_url": SGC, "checked_date": D, "capture_path": CAPTURE, "capture_copy": CAPTURE_COPY,
            "method": "Chief, real browser (Cloudflare interstitial auto-passed), all 20 grade tabs verbatim.",
            "page_last_updated": None,
            "note": "The page shows no last-updated date. The '*' after 'four sharp corners' (10 PRI, 10 GM, 9, 8.5) has no footnote anywhere on the page.",
            "alex_quote": "Fix the SGC issue I don't want it to use PSA rules I want it to use its own rules if SGC is picked as the grading option. (Alex 2026-12-02, relayed via Chief)",
        },
        "back_centering": {
            "display_label": DISPLAY_LABEL,
            "back_limits": {"10 PRI": 50, "10 GM": 75, "9.5": 75, "9_through_1.5": 90, "1": None},
            **prov("assumption", SGC, D, None, BACK_DECISION),
        },
        "no_grade_flags": prov("assumption", SGC, D, None, "SGC no-grade codes not on the scale page; suspected alteration => cannot_grade."),
    }
