"""CGC steps. Read live on cgccards.com 2026-12-01 (standard card grading scale)."""
from rules_common import *

Q = {
 "P10": "A Pristine 10 is a virtually flawless card to the naked eye. The centering is 50/50, and the card has flawless color and registration. All cards that merit a CGC Pristine 10 grade will receive a special CGC Cards Pristine 10 label. (Page intro:) The CGC Cards Pristine 10 label is reserved exclusively for the best of the best - cards that are flawless under 10-times magnification.",
 "G10": "A Gem Mint 10 is a card that has received a 10 grade overall; however, one of the grading criteria does not meet the requirements of a Pristine 10. Corners will appear perfect to the naked eye and Mint+ under 10x magnification. The surface is free of print spots and should also display perfect gloss, devoid of any surface flaws. Centering is not to exceed approximately 55/45, and reverse centering is not to exceed 75/25.",
 9.5: "A Mint+ 9.5 is a card that displays premium eye appeal for a Mint card. Qualities such as exceptional centering, surface qualities/color or other key elements can elevate a card to a Mint+ grade.",
 9: "A Mint card has four sharp corners with only minor wear visible. Slight minor flaws on the edges may be visible. The surface must have all original gloss; however, a small number of specks or one minor spot or surface defect is allowed. For TCG cards, cards will have only a few minor manufacturing or handling defects. For sports and non-sports cards, centering must be 60/40 or better for the front of the card, and 90/10 for the back.",
 8.5: "A card graded 8.5 has relatively smooth edges with only minor touches of wear. It must have original color borders and gloss. One of the following very minor flaws is allowed: corners are sharp to the naked eye but reveal slight imperfections under magnification; a small amount of minor print spots; subtle focus imperfections of the image. A very slight diamond cut is allowed. TCG cards could show small handing defects.",
 8: "A card graded 8 must have relatively smooth edges with only minor touches of wear. It must have original color borders and gloss. One of the following very minor flaws is allowed: corners are sharp to the naked eye but reveal slight imperfections under magnification; a small amount of minor print spots; subtle focus imperfections of the image. A very slight diamond cut is allowed. TCG cards could have small-to-moderate handling defects. For sports and non-sports cards, centering must be 65/35 or better.",
 7.5: "A card graded 7.5 may also have a touch of wear on two or three corners or slightly rough edges. The image may be slightly out of register. A slight diamond cut is allowed, and very slight wax staining is allowed on the reverse. TCG cards could have a moderate defect or a number of small handling defects. For sports and non-sports cards, 65/35 centering is allowed.",
 7: "A card graded 7 may also have a touch of wear on three or more corners and/or slightly rough edges. The image may be slightly out of register. A slight diamond cut is allowed, and very slight wax staining is allowed on the reverse. For sports and non-sports cards, centering should be 70/30 or better.",
 6.5: "For a grade of 6.5, no more than one slightly \"dinged\" corner is allowed, or no more than two of the following flaws: two or three fuzzy corners; slightly rough edges; noticeable print spots. A moderate diamond cut is allowed, and light wax staining on the front is acceptable.",
 6: "For a grade of 6, no more than one \"dinged\" corner is allowed or no more than two of the following flaws: two or three fuzzy corners; slightly rough edges; noticeable print spots. A moderate diamond cut is allowed, and wax staining on the front is acceptable. For sports and non-sports cards, centering may be no worse than 75/25.",
 5.5: "At 5.5, the corners may exhibit light \"fuzzyness\" and very minor rounding. The corners may come to a point but may have one or two \"dinged\" corners. There may also be chipping on the edges, minor border discoloration, noticeable print spots and/or color or focus imperfections on the surface.",
 5: "At 5, the corners may exhibit \"fuzzyness\" and very minor rounding. The corners may come to a point but may have two to three \"dinged\" corners. There may also be chipping on the edges, minor border discoloration, noticeable print spots and/or color or focus imperfections on the surface. On cards with scratch-off surfaces, the coating may be removed, but the surface is not damaged.",
 4.5: "At 4.5, the corners may display slight rounding. Noticeable surface flaws may include scuffing, scratches or one light crease. While some original surface gloss may be visible, the borders may be off-white, and a small amount of minor staining is allowed. For sports and non-sports cards, the centering is 85/15, and an extremely noticeable diamond cut is allowed.",
 4: "At 4, corners may display slight rounding. Noticeable surface flaws may include scuffing, scratches and one or more light creases. While some original surface gloss may be visible, borders may be off-white, and some minor staining is allowed. An extremely noticeable diamond cut is allowed.",
 3.5: "A Very Good+ card may have 90/10 centering and four rounded corners, but not extreme rounding. The surface may exhibit one moderate crease or more than one light crease, and may also display scuffing or scratches and loss of original gloss. The edges may have moderate wear, and moderate staining of the stock can be visible.",
 3: "A Very Good card can have four rounded corners, but not extreme rounding. The surface may exhibit one moderate crease or more than one light crease, and may also display scuffing or scratches and loss of original gloss. The edges may have moderate wear, and heavier staining of the stock can be visible on both the front and back of the card.",
 2.5: "A card graded Good+ may have heavier creasing, but the creasing does not travel across the surface from edge to edge. The card may also have some surface damage such as one small writing mark on the back. An extremely heavy diamond cut resulting in a near miscut is allowed.",
 2: "A card graded Good can have heavier creasing that may travel across the surface of the card from edge to edge. The card may also have some surface damage such as a small amount of writing on the front or back. An extremely heavy diamond cut resulting in a near miscut is allowed.",
 1.5: "A Fair card can have one catastrophic flaw such as a staple hole, small area of missing surface, severe creasing and/or writing on the surface. The card may be miscut.",
 1: "A Poor card may suffer from major surface damage such as severe creasing that breaks the surface, and/or it may be missing a small portion of the cardstock itself such as a portion of the corner that has been torn away from the card. The card will have multiple catastrophic flaws.",
}

TCG_NOTE = "CGC publishes this centering sentence for sports and non-sports cards only; TenCheck applies the same limits to TCG cards."


def tcg(f, b):
    return {"front_max": f, "back_max": b, **prov("assumption", CGC, D1, None, TCG_NOTE)}


def C_pub(f, b, quote, approx=False, with_tcg=True):
    """Both faces published in CGC's own words."""
    return cent(f, b, "published", CGC, D1, quote, None, approx, tcg(f, b) if with_tcg else None)


def C_single(f, quote):
    """CGC gives one ratio without naming a face: front-only reading + back 90 inherited from Mint 9 => assumption."""
    return cent(f, 90, "assumption", CGC, D1, quote,
                "Ratio is CGC's; applying it to the FRONT (and back 90/10 inherited from Mint 9) is TenCheck's reading, same convention as SGC.",
                False, tcg(f, 90))


def C_inh(f, b, why):
    return cent(f, b, "assumption", CGC, D1, None, f"CGC states no centering for this step; TenCheck uses {why}.")


def cut(m):
    return block({"max": m}, CGC, D1, "diamond cut wording on this step (enum mapping is TenCheck's)")


S9 = {"print_spot": L("minor", slight=3, minor=1), "scratch": L("minor", minor=1), "scuff": L("minor", minor=1),
      "dent": L("minor", minor=1), "print_line": L("minor", minor=1), "gloss_loss": L("none"), "border_discoloration": L("none")}


def S(**kw):
    d = dict(S9)
    d.update({k.replace("__", "@"): v for k, v in kw.items()})
    return d


def cgc():
    steps = [
        step(10, "Pristine 10",
             cent(50, 50, "assumption", CGC, D1, "The centering is 50/50",
                  "CGC says 50/50 without naming a face; TenCheck applies it to front AND back (not front-only). Confirmed Alex 2026-12-01. Gem Mint 10 stays the published 55/45 front and 75/25 back. Engine adds measurement_tolerance_points."),
             block(L("none"), CGC, D1, "flawless under 10-times magnification"),
             block(L("none"), CGC, D1, "flawless under 10-times magnification"),
             surf(CGC, D1, "virtually flawless ... flawless color and registration ... flawless under 10x", L("none")),
             cut=cut("none"), quote=Q["P10"], url=CGC, date=D1, extra={"special_label": "pristine_10"}),
        step(10, "Gem Mint 10", C_pub(55, 75, "Centering is not to exceed approximately 55/45, and reverse centering is not to exceed 75/25.", True, with_tcg=False),
             block(L("slight", slight=2), CGC, D1, "Corners will appear perfect to the naked eye and Mint+ under 10x magnification"),
             block(L("slight", slight=1), CGC, D1, "one of the grading criteria does not meet the requirements of a Pristine 10", "No edge wording; one zoom-only edge flaw tolerated."),
             surf(CGC, D1, "free of print spots and should also display perfect gloss, devoid of any surface flaws", L("none")),
             cut=cut("none"), quote=Q["G10"], url=CGC, date=D1, extra={"special_label": "gem_mint_10"}),
        step(9.5, "Mint+ 9.5", C_inh(55, 75, "the Gem Mint 10 limits as 'exceptional centering'"),
             block(L("slight"), CGC, D1, "premium eye appeal for a Mint card"),
             block(L("slight", slight=2), CGC, D1, "premium eye appeal for a Mint card"),
             surf(CGC, D1, "exceptional centering, surface qualities/color", L("none"),
                  {"print_spot": L("slight", slight=1), "print_line": L("slight", slight=1), "scratch": L("slight", slight=1), "scuff": L("slight", slight=1)},
                  [{"types": ["print_spot", "print_line", "scratch", "scuff"], "min_severity": "slight", "max_items": 1}]),
             cut=cut("none"), quote=Q[9.5], url=CGC, date=D1),
        step(9, "Mint 9", C_pub(60, 90, "For sports and non-sports cards, centering must be 60/40 or better for the front of the card, and 90/10 for the back."),
             block(L("minor", minor=1), CGC, D1, "four sharp corners with only minor wear visible"),
             block(L("minor", minor=2), CGC, D1, "Slight minor flaws on the edges may be visible"),
             surf(CGC, D1, "all original gloss; however, a small number of specks or one minor spot or surface defect is allowed", L("none"), S9,
                  [{"types": ["print_spot", "print_line", "scratch", "scuff", "dent", "stain", "wax_stain"], "min_severity": "minor", "max_items": 1}]),
             cut=cut("none"), quote=Q[9], url=CGC, date=D1),
        step(8.5, "NM/Mint+ 8.5", C_inh(65, 90, "8's 65/35 front and Mint 9's 90/10 back"),
             block(L("minor", minor=1), CGC, D1, "corners are sharp to the naked eye but reveal slight imperfections under magnification"),
             block(L("minor"), CGC, D1, "relatively smooth edges with only minor touches of wear"),
             surf(CGC, D1, "original color borders and gloss; one of: slight corner imperfections; a small amount of minor print spots; subtle focus imperfections", L("none"),
                  S(print_spot=L("minor", minor=2), focus_registration=L("slight"))),
             cut=cut("very_slight"), quote=Q[8.5], url=CGC, date=D1),
        step(8, "NM/Mint 8", C_single(65, "For sports and non-sports cards, centering must be 65/35 or better."),
             block(L("minor", minor=1), CGC, D1, "corners are sharp to the naked eye but reveal slight imperfections under magnification"),
             block(L("minor"), CGC, D1, "relatively smooth edges with only minor touches of wear"),
             surf(CGC, D1, "one of: slight corner imperfections; a small amount of minor print spots; subtle focus imperfections; TCG small-to-moderate handling defects", L("none"),
                  S(print_spot=L("minor", minor=3), focus_registration=L("slight"), scratch=L("minor", minor=2), scuff=L("minor", minor=2))),
             cut=cut("very_slight"), quote=Q[8], url=CGC, date=D1),
        step(7.5, "Near Mint+ 7.5", C_single(65, "For sports and non-sports cards, 65/35 centering is allowed."),
             block(L("minor", minor=3), CGC, D1, "a touch of wear on two or three corners"),
             block(L("minor"), CGC, D1, "slightly rough edges"),
             surf(CGC, D1, "image slightly out of register; very slight wax staining on the reverse; TCG a moderate defect or a number of small handling defects", L("none"),
                  S(print_spot=L("minor"), focus_registration=L("slight"), scratch=L("moderate", moderate=1), scuff=L("moderate", moderate=1),
                    wax_stain__back=L("slight"), dent=L("moderate", moderate=1))),
             cut=cut("slight"), quote=Q[7.5], url=CGC, date=D1),
        step(7, "Near Mint 7", C_single(70, "For sports and non-sports cards, centering should be 70/30 or better."),
             block(L("minor"), CGC, D1, "a touch of wear on three or more corners"),
             block(L("minor"), CGC, D1, "slightly rough edges"),
             surf(CGC, D1, "image slightly out of register; very slight wax staining on the reverse", L("none"),
                  S(print_spot=L("minor"), focus_registration=L("slight"), scratch=L("moderate", moderate=1), scuff=L("moderate", moderate=1),
                    wax_stain__back=L("slight"), dent=L("moderate", moderate=1), gloss_loss=L("slight"))),
             cut=cut("slight"), quote=Q[7], url=CGC, date=D1),
        step(6.5, "Ex/NM+ 6.5", C_inh(75, 90, "6's 75/25 front and 90/10 back"),
             block(L("moderate", moderate=1), CGC, D1, "no more than one slightly \"dinged\" corner ... two or three fuzzy corners"),
             block(L("minor"), CGC, D1, "slightly rough edges"),
             surf(CGC, D1, "noticeable print spots; light wax staining on the front", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("slight"), scratch=L("moderate", moderate=1), scuff=L("moderate", moderate=1),
                    wax_stain=L("minor"), dent=L("moderate", moderate=1), gloss_loss=L("slight"), border_discoloration=L("slight"))),
             cut=cut("moderate"), quote=Q[6.5], url=CGC, date=D1),
        step(6, "Ex/NM 6", C_single(75, "For sports and non-sports cards, centering may be no worse than 75/25."),
             block(L("moderate", moderate=1), CGC, D1, "no more than one \"dinged\" corner ... two or three fuzzy corners"),
             block(L("minor"), CGC, D1, "slightly rough edges"),
             surf(CGC, D1, "noticeable print spots; wax staining on the front", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("slight"), scratch=L("moderate", moderate=2), scuff=L("moderate", moderate=2),
                    wax_stain=L("moderate"), dent=L("moderate", moderate=1), gloss_loss=L("minor"), border_discoloration=L("slight"))),
             cut=cut("moderate"), quote=Q[6], url=CGC, date=D1),
        step(5.5, "Excellent+ 5.5", C_inh(75, 90, "6's 75/25, stricter than inheriting 4.5's 85/15 (Alex 2026-12-01, all 7 as recommended)"),
             block(L("moderate", moderate=2), CGC, D1, "light fuzzyness and very minor rounding ... one or two dinged corners"),
             block(L("moderate"), CGC, D1, "chipping on the edges"),
             surf(CGC, D1, "minor border discoloration, noticeable print spots and/or color or focus imperfections", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("minor"), scratch=L("moderate", moderate=2), scuff=L("moderate", moderate=2),
                    wax_stain=L("moderate"), dent=L("moderate", moderate=1), gloss_loss=L("minor"), border_discoloration=L("minor"))),
             cut=cut("moderate"), quote=Q[5.5], url=CGC, date=D1),
        step(5, "Excellent 5", C_inh(75, 90, "6's 75/25, stricter than inheriting 4.5's 85/15 (Alex 2026-12-01, all 7 as recommended)"),
             block(L("moderate", moderate=3), CGC, D1, "fuzzyness and very minor rounding ... two to three dinged corners"),
             block(L("moderate"), CGC, D1, "chipping on the edges"),
             surf(CGC, D1, "minor border discoloration, noticeable print spots and/or color or focus imperfections", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("minor"), scratch=L("moderate", moderate=3), scuff=L("moderate", moderate=3),
                    wax_stain=L("moderate"), dent=L("moderate", moderate=2), gloss_loss=L("moderate"), border_discoloration=L("minor"))),
             cut=cut("moderate"), quote=Q[5], url=CGC, date=D1),
        step(4.5, "VG/Ex+ 4.5", C_single(85, "For sports and non-sports cards, the centering is 85/15"),
             block(L("moderate"), CGC, D1, "corners may display slight rounding"),
             block(L("moderate"), CGC, D1, "(no edge wording; inherits 5)"),
             surf(CGC, D1, "scuffing, scratches or one light crease; some gloss visible; borders off-white; small amount of minor staining", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("minor"), scratch=L("moderate"), scuff=L("moderate"), crease=L("minor", minor=1),
                    stain=L("minor", minor=1), wax_stain=L("moderate"), dent=L("moderate", moderate=2), gloss_loss=L("heavy"), border_discoloration=L("moderate"))),
             cut=cut("extremely_noticeable"), quote=Q[4.5], url=CGC, date=D1),
        step(4, "VG/Ex 4", C_inh(90, 90, "3.5's 90/10 (CGC gives no ratio at 4)"),
             block(L("moderate"), CGC, D1, "corners may display slight rounding"),
             block(L("moderate"), CGC, D1, "(no edge wording; inherits 4.5)"),
             surf(CGC, D1, "scuffing, scratches and one or more light creases; borders off-white; some minor staining", L("none"),
                  S(print_spot=L("moderate"), focus_registration=L("minor"), scratch=L("moderate"), scuff=L("moderate"), crease=L("minor"),
                    stain=L("minor"), wax_stain=L("moderate"), dent=L("moderate"), gloss_loss=L("heavy"), border_discoloration=L("moderate"))),
             cut=cut("extremely_noticeable"), quote=Q[4], url=CGC, date=D1),
        step(3.5, "Very Good+ 3.5", cent(90, 90, "assumption", CGC, D1, "A Very Good+ card may have 90/10 centering",
                                         "Ratio is CGC's; face not stated; TenCheck applies it to front and back."),
             block(L("heavy"), CGC, D1, "four rounded corners, but not extreme rounding"),
             block(L("moderate"), CGC, D1, "edges may have moderate wear"),
             surf(CGC, D1, "one moderate crease or more than one light crease; scuffing or scratches; loss of gloss; moderate staining", L("none"),
                  S(print_spot=L("heavy"), focus_registration=L("moderate"), scratch=L("heavy"), scuff=L("heavy"), crease=L("moderate", moderate=1),
                    stain=L("moderate"), wax_stain=L("moderate"), dent=L("moderate"), gloss_loss=L("heavy"), border_discoloration=L("heavy"))),
             cut=cut("extremely_noticeable"), quote=Q[3.5], url=CGC, date=D1),
        step(3, "Very Good 3", C_inh(90, 90, "3.5's 90/10"),
             block(L("heavy"), CGC, D1, "four rounded corners, but not extreme rounding"),
             block(L("moderate"), CGC, D1, "edges may have moderate wear"),
             surf(CGC, D1, "one moderate crease or more than one light crease; heavier staining front and back", L("none"),
                  S(print_spot=L("heavy"), focus_registration=L("moderate"), scratch=L("heavy"), scuff=L("heavy"), crease=L("moderate", moderate=1),
                    stain=L("heavy"), wax_stain=L("heavy"), dent=L("moderate"), gloss_loss=L("heavy"), border_discoloration=L("heavy"))),
             cut=cut("extremely_noticeable"), quote=Q[3], url=CGC, date=D1),
        step(2.5, "Good+ 2.5", C_inh(90, 90, "3.5's 90/10"),
             block(L("heavy"), CGC, D1, "(no corner wording; inherits 3)"),
             block(L("heavy"), CGC, D1, "(no edge wording)"),
             surf(CGC, D1, "heavier creasing, not edge to edge; one small writing mark on the back", L("none"),
                  S(print_spot=L("heavy"), focus_registration=L("heavy"), scratch=L("heavy"), scuff=L("heavy"), crease=L("heavy"),
                    stain=L("heavy"), wax_stain=L("heavy"), dent=L("heavy"), pitting=L("moderate"), gloss_loss=L("severe"),
                    border_discoloration=L("heavy"), writing__back=L("minor", slight=1), writing__front=L("none"))),
             cut=cut("near_miscut"), quote=Q[2.5], url=CGC, date=D1),
        step(2, "Good 2", C_inh(90, 90, "3.5's 90/10"),
             block(L("heavy"), CGC, D1, "(no corner wording)"),
             block(L("heavy"), CGC, D1, "(no edge wording)"),
             surf(CGC, D1, "heavier creasing that may travel edge to edge; small amount of writing on the front or back", L("none"),
                  S(print_spot=L("heavy"), focus_registration=L("heavy"), scratch=L("heavy"), scuff=L("heavy"), crease=L("severe"),
                    stain=L("heavy"), wax_stain=L("heavy"), dent=L("heavy"), pitting=L("heavy"), gloss_loss=L("severe"),
                    border_discoloration=L("severe"), writing=L("minor", slight=2))),
             cut=cut("near_miscut"), quote=Q[2], url=CGC, date=D1),
        step(1.5, "Fair 1.5", cent(None, None, "published", CGC, D1, None, "No centering limit stated; 'The card may be miscut.'"),
             block(L("severe"), CGC, D1, "one catastrophic flaw"),
             block(L("severe"), CGC, D1, "one catastrophic flaw"),
             surf(CGC, D1, "one catastrophic flaw such as a staple hole, small area of missing surface, severe creasing and/or writing", ANY,
                  {"surface_break": L("none"), "tear": L("none")},
                  [{"types": ["staple_hole", "missing_surface", "writing@front"], "min_severity": "moderate", "max_items": 1}]),
             cut=cut("miscut"), quote=Q[1.5], url=CGC, date=D1, extra={"forbidden_corner_types": ["missing_piece"]}),
        step(1, "Poor 1", cent(None, None, "published", CGC, D1, None, "No centering limit stated."),
             block(L("severe"), CGC, D1, "portion of the corner torn away"),
             block(L("severe"), CGC, D1, "multiple catastrophic flaws"),
             surf(CGC, D1, "severe creasing that breaks the surface; missing a small portion of the cardstock", ANY),
             cut=cut("miscut"), quote=Q[1], url=CGC, date=D1),
    ]
    return {
        "display_name": "CGC",
        "steps": steps,
        "numeric_steps": [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10],
        "half_grades": {"mode": "explicit_steps", **prov("published", CGC, D1, "Every half grade 1.5-9.5 has its own published definition on the scale page.",
                        "Defect limits inside each half step are still TenCheck interpretations (see each block).")},
        "special_grades": [
            {"grade": 10, "label": "Pristine 10", "key": "pristine_10", **prov("published", CGC, D1, Q["P10"])},
            {"grade": 10, "label": "Gem Mint 10", "key": "gem_mint_10", **prov("published", CGC, D1, Q["G10"])},
            {"grade": 10, "label": "Perfect 10", "key": "perfect_10", "assignable": False,
             **prov("published", CGC, D1, "Retired legacy label; never output.")},
        ],
        "qualifiers": [],
        "ignore_surface_types": [],
        "cut_handling": "Each CGC step has cut.max on the diamond_cut ladder.",
        "card_category_note": "CGC publishes centering for sports/non-sports only. card_category=='tcg' uses centering.tcg (assumption) when present.",
        "no_grade_flags": prov("published", CGC, D1, "Authentic AU; Authentic Altered AA (e.g. recoloring and trimming); Authentic ART",
                               "Engine never asserts AU/AA; suspected alteration => cannot_grade."),
    }
