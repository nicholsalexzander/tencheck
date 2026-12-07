#!/usr/bin/env python3
"""Validator + golden tests for grade-rules.json.  Run: python3 test_grade_rules.py -v"""
import copy, json, os, re, unittest
from rules_engine import Engine, load, retake_user_message
from rules_precheck import PASSING_PRECHECK, cheap_cv_skip_reasons, first_failing_reason

HERE = os.path.dirname(os.path.abspath(__file__))
RULES = load()
E = Engine(RULES)
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def provenance_objects(rules):
    """Yield (path, obj) for every object that is a threshold and must carry provenance."""
    yield "findings_schema.severity_scale", rules["findings_schema"]["severity_scale"]
    for r in rules["retake_rules"]:
        yield f"retake_rules.{r['id']}", r
    if "cv_prechecks" in rules:
        yield "cv_prechecks", rules["cv_prechecks"]
        yield "cv_prechecks.missing_block", rules["cv_prechecks"]["missing_block"]
        for c in rules["cv_prechecks"]["checks"]:
            yield f"cv_prechecks.checks.{c['id']}", c
    yield "algorithm.range", rules["algorithm"]["range"]
    yield "algorithm.confidence", rules["algorithm"]["confidence"]
    for gk, g in rules["graders"].items():
        yield f"{gk}.half_grades", g["half_grades"]
        for q in g["qualifiers"]:
            yield f"{gk}.qualifier.{q['code']}", q
        for sg in g["special_grades"]:
            yield f"{gk}.special.{sg['key']}", sg
        for s in g["steps"]:
            for attr in ("centering", "corners", "edges", "surface", "cut"):
                if attr in s:
                    yield f"{gk}.{s['label']}.{attr}", s[attr]
            if "tcg" in s["centering"]:
                yield f"{gk}.{s['label']}.centering.tcg", s["centering"]["tcg"]


class Validate(unittest.TestCase):
    def test_top_level(self):
        for k in ("schema_version", "generated_date", "findings_schema", "retake_rules", "cv_prechecks", "graders", "algorithm", "severity_order", "diamond_cut_order"):
            self.assertIn(k, RULES)
        self.assertEqual(set(RULES["graders"]), {"psa", "cgc", "sgc"})
        self.assertIn("Not affiliated with PSA/Collectors, CGC or SGC", RULES["disclaimer"])

    def test_every_threshold_has_provenance(self):
        n = 0
        for path, o in provenance_objects(RULES):
            n += 1
            with self.subTest(path=path):
                self.assertIn(o.get("status"), ("published", "assumption"))
                self.assertIs(o.get("interpretation"), o["status"] == "assumption")
                self.assertTrue(o.get("source_url"))
                self.assertRegex(o.get("checked_date", ""), DATE)
        self.assertGreater(n, 200)

    def test_enums_and_numbers(self):
        sev = RULES["severity_order"]; cuts = RULES["diamond_cut_order"]
        fs = RULES["findings_schema"]
        stypes = set(fs["surface"]["types"])
        def lim(l, where):
            self.assertIn(l["max_severity"], sev, where)
            for k, v in l["max_counts"].items():
                self.assertIn(k, sev, where); self.assertIsInstance(v, int, where)
        for gk, g in RULES["graders"].items():
            for s in g["steps"]:
                w = f"{gk}:{s['label']}"
                self.assertIn(s["grade"], g["numeric_steps"], w)
                c = s["centering"]
                for f in ("front_max", "back_max"):
                    self.assertTrue(c[f] is None or (isinstance(c[f], (int, float)) and 50 <= c[f] <= 100), w)
                lim(s["corners"], w); lim(s["edges"], w); lim(s["surface"]["default"], w)
                for key, l in s["surface"]["rules"].items():
                    self.assertIn(key.split("@")[0], stypes, w); lim(l, w)
                    if "@" in key: self.assertIn(key.split("@")[1], ("front", "back"), w)
                for grp in s["surface"]["groups"]:
                    for t in grp["types"]:
                        self.assertIn(t.split("@")[0], stypes, w)
                if "cut" in s:
                    self.assertIn(s["cut"]["max"], cuts, w)
                for t in s.get("forbidden_corner_types", []):
                    self.assertIn(t, fs["corners"]["types"])

    def test_sgc_centering_both_faces_assumption(self):
        for s in RULES["graders"]["sgc"]["steps"]:
            c = s["centering"]
            self.assertIs(c["interpretation"], True, s["label"])
            if s["label"].startswith("10 PRI"):
                self.assertEqual((c["front_max"], c["back_max"]), (50, 50), s["label"])
            elif s["grade"] == 10 or s["grade"] == 9.5:  # 10 GM and 9.5 inherit Gem 55/75
                self.assertEqual((c["front_max"], c["back_max"]), (55, 75), s["label"])
            elif s["grade"] == 1:
                self.assertIsNone(c["front_max"]); self.assertIsNone(c["back_max"])
            else:
                self.assertEqual(c["back_max"], 90, s["label"])

    def test_published_centering_values(self):
        psa = {s["grade"]: s["centering"] for s in RULES["graders"]["psa"]["steps"]}
        self.assertEqual((psa[10]["front_max"], psa[10]["back_max"]), (55, 75))
        self.assertEqual((psa[9]["front_max"], psa[9]["back_max"]), (60, 90))
        self.assertEqual((psa[6]["front_max"], psa[5]["front_max"], psa[3]["front_max"]), (80, 85, 90))
        cgc = {s["label"]: s["centering"] for s in RULES["graders"]["cgc"]["steps"]}
        self.assertEqual((cgc["Gem Mint 10"]["front_max"], cgc["Gem Mint 10"]["back_max"], cgc["Gem Mint 10"]["status"]), (55, 75, "published"))
        self.assertEqual((cgc["Pristine 10"]["front_max"], cgc["Pristine 10"]["back_max"]), (50, 50))
        self.assertEqual((cgc["Mint 9"]["front_max"], cgc["Mint 9"]["back_max"], cgc["Mint 9"]["status"]), (60, 90, "published"))
        self.assertEqual((cgc["Excellent+ 5.5"]["front_max"], cgc["Excellent+ 5.5"]["back_max"]), (75, 90))
        self.assertEqual((cgc["Excellent 5"]["front_max"], cgc["Excellent 5"]["back_max"]), (75, 90))
        sgc = {s["grade"]: s["centering"]["front_max"] for s in RULES["graders"]["sgc"]["steps"] if s["grade"] != 10}
        self.assertEqual([sgc[g] for g in (9, 8, 7, 6, 5, 4, 3, 2, 1.5)], [60, 65, 70, 75, 80, 85, 90, 90, 90])

    def test_no_forbidden_labels(self):
        for g in RULES["graders"].values():
            for s in g["steps"]:
                self.assertNotIn("Gold", s["label"]); self.assertNotIn("Perfect", s["label"])
        self.assertNotIn(9.5, RULES["graders"]["psa"]["numeric_steps"])
        self.assertTrue(RULES["graders"]["psa"]["half_grades"]["no_9_5"])

    def test_retake_floor(self):
        r = {x["id"]: x["threshold"] for x in RULES["retake_rules"]}
        self.assertEqual(r["finding_confidence"], 0.80)
        self.assertEqual(r["not_a_card"], 0.80)
        self.assertEqual(r["range_too_wide"], 1.0)
        self.assertEqual(RULES["algorithm"]["range"]["certain_confidence"], 0.90)


# ---------------- golden findings ----------------
def photo(face):
    return {"face": face, "card_long_side_px": 2400, "native_px_per_mm": 27, "blur_laplacian_var": 220, "corner_blur_laplacian_var_min": 150,
            "glare_fraction": 0.002, "glare_in_corner_or_border": False, "quad_detected": True, "quad_fit_residual_px": 0.8,
            "max_corner_angle_dev_deg": 2.0, "rectified_aspect_error_pct": 0.4, "frame_margin_pct": 5.0, "occlusion": False}


def clean(front=50.3, back=50.4, conf=0.95):
    ax = lambda v: {"value": v, "confidence": 0.95, "uncertainty_points": 0.3}
    return {
        "centering": {"front_lr": ax(front), "front_tb": ax(50.1), "back_lr": ax(back), "back_tb": ax(50.2)},
        "corners": [{"position": p, "severity": "none", "type": "none", "confidence": conf} for p in ("top_left", "top_right", "bottom_left", "bottom_right")],
        "edges": [{"position": p, "severity": "none", "type": "none", "confidence": conf} for p in ("top", "bottom", "left", "right")],
        "surface": [], "surface_scan_confidence": {"front": conf, "back": conf},
        "is_trading_card": {"value": True, "confidence": 0.95},
        "cut": {"diamond_cut": "none", "confidence": conf},
        "flags": {"holder_present": False, "multiple_cards_or_slab": False, "card_category": "sports",
                  "alteration_suspected": {"value": False, "confidence": 0.95}},
        "photo_quality": [photo("front"), photo("back")],
        "precheck": copy.deepcopy(PASSING_PRECHECK),
    }


def raw_id_pattern(all_ids):
    """Matches a rule id in user copy: any id with an underscore, or a one-word id as a word in a
    sentence (case-insensitive). "holder" is also English, so it only counts when not after
    or/a/the/any/its ("sleeve or holder" / "its holder" is fine copy; "Reason holder." is a leaked id)."""
    under = sorted(i for i in all_ids if "_" in i)
    words = sorted(i for i in all_ids if "_" not in i and i != "holder")
    parts = [r"\b(?:" + "|".join(under) + r")\b", r"\b(?:" + "|".join(words) + r")\b"]
    if "holder" in all_ids:
        parts.append(r"(?<!\bor )(?<!\ba )(?<!\bthe )(?<!\bany )(?<!\bits )\bholder\b")
    return re.compile("|".join(parts), re.IGNORECASE)


def failing_findings():
    """A few realistic failing photos, one per kind of retake, for the rendered-copy test."""
    out = []
    f = clean(); f["precheck"]["card_like"]["outline_confident"] = False; out.append(f)
    f = clean(); f["photo_quality"][0]["glare_in_corner_or_border"] = True; f["photo_quality"][0]["frame_margin_pct"] = 0; out.append(f)
    f = clean(); f["photo_quality"][1]["rectified_aspect_error_pct"] = 6.0; out.append(f)
    f = clean(); f["photo_quality"][0]["card_long_side_px"] = 500; out.append(f)
    f = clean(); f["photo_quality"][0]["blur_laplacian_var"] = 5; out.append(f)
    f = clean(); f["precheck"]["screen_moire"] = {"grid_score": 0.2}; out.append(f)
    f = clean(); f["is_trading_card"] = {"value": False, "confidence": 0.95}; out.append(f)
    return out


def G(grader, f):
    return E.grade(grader, f)


class Golden(unittest.TestCase):
    def assertGrade(self, f, expect):
        for grader, (grade, label_start) in expect.items():
            out = G(grader, f)
            with self.subTest(grader=grader):
                self.assertEqual(out["status"], "graded", out)
                self.assertEqual(out["grade"], grade, out)
                self.assertTrue(out["label"].startswith(label_start), out)
                self.assertLessEqual(out["range"]["low"], out["grade"]); self.assertGreaterEqual(out["range"]["high"], out["grade"])
                self.assertFalse(out["validated"])

    def test_flawless_50_50(self):
        self.assertGrade(clean(), {"psa": (10, "GEM-MT 10"), "cgc": (10, "Pristine 10"), "sgc": (10, "10 PRI")})

    def test_54_46_clean_is_gem_not_pristine(self):
        self.assertGrade(clean(front=54, back=70), {"psa": (10, "GEM-MT 10"), "cgc": (10, "Gem Mint 10"), "sgc": (10, "10 GM")})

    def test_back_80_20(self):
        # PSA/CGC enforce a 75/25 back for 10; CGC 9.5 inherits 75/25 (assumption) -> 9;
        # SGC now caps the back the same way (Alex 2026-12-01) -> 9, not 10 GM
        f = clean(front=52, back=80)
        self.assertGrade(f, {"psa": (9, "MINT 9"), "cgc": (9, "Mint 9"), "sgc": (9, "9 Mint")})

    def test_front_58(self):
        self.assertGrade(clean(front=58, back=60), {"psa": (9, "MINT 9"), "cgc": (9, "Mint 9"), "sgc": (9, "9 Mint")})

    def test_two_slight_corners(self):
        f = clean(front=52, back=55)
        for i in (0, 1):
            f["corners"][i].update(severity="slight", type="whitening")
        self.assertGrade(f, {"psa": (8.5, "NM-MT 8"), "cgc": (10, "Gem Mint 10"), "sgc": (8.5, "8.5 NM/MT+")})

    def test_light_crease(self):
        f = clean(front=52, back=55)
        f["surface"].append({"type": "crease", "face": "front", "severity": "minor", "count": 1, "confidence": 0.93})
        self.assertGrade(f, {"psa": (4.5, "VG-EX 4"), "cgc": (4.5, "VG/Ex+"), "sgc": (4, "4 VG/EX")})

    def test_psa_mk_qualifier_no_half(self):
        f = clean(front=52, back=55)
        f["surface"].append({"type": "writing", "face": "back", "severity": "minor", "count": 1, "confidence": 0.93})
        out = G("psa", f)
        self.assertEqual((out["grade"], out["qualifiers"]), (10, ["MK"]))
        self.assertEqual(G("cgc", f)["grade"], 2.5)

    def test_off_center_front_72(self):
        # CGC 6.5 has no published ratio and inherits 6's 75/25 (assumption) -> 6.5
        self.assertGrade(clean(front=72, back=60), {"psa": (6, "EX-MT 6"), "cgc": (6.5, "Ex/NM+ 6.5"), "sgc": (6, "6 EX/NM")})

    def test_missing_corner_piece_is_poor(self):
        f = clean()
        f["corners"][0].update(severity="severe", type="missing_piece")
        self.assertGrade(f, {"psa": (1, "PR 1"), "cgc": (1, "Poor 1"), "sgc": (1.5, "1.5 Fair")})   # SGC 1.5: "a small portion of the card may be missing"

    def test_centering_uncertainty_widens_range(self):
        f = clean(front=59.5, back=60)
        f["centering"]["front_lr"]["uncertainty_points"] = 0.8
        out = G("psa", f)
        self.assertEqual((out["grade"], out["range"]["low"], out["range"]["high"]), (9, 8, 9))
        self.assertNotEqual(out["range"]["confidence_label"], "high")

    def test_uncertain_corner_on_a_psa_10_asks_for_retake(self):
        # conf 0.85 (< certain 0.90) -> pessimistic 'slight' -> PSA 8; range 8-10 spans > 1 grade -> retake, never a guess
        f = clean(front=54, back=70)
        f["corners"][0].update(confidence=0.85)
        out = G("psa", f)
        self.assertEqual((out["status"], out["reasons"]), ("retake", ["range_too_wide"]))
        self.assertEqual(G("cgc", f)["grade"], 10)   # CGC Gem Mint tolerates slight corners under 10x

    def test_retakes(self):
        cases = {
            "finding_confidence": lambda f: f["corners"][2].update(confidence=0.79),
            "blur_corner": lambda f: f["photo_quality"][0].update(corner_blur_laplacian_var_min=20),
            "holder": lambda f: f["flags"].update(holder_present=True),
            "glare_critical": lambda f: f["photo_quality"][1].update(glare_in_corner_or_border=True),
            "skew": lambda f: f["photo_quality"][0].update(max_corner_angle_dev_deg=12),
            "centering_uncertainty": lambda f: f["centering"]["front_lr"].update(uncertainty_points=3),
            "missing_face": lambda f: f["photo_quality"].pop(),
            "missing_finding": lambda f: f["edges"].pop(),
        }
        for reason, mut in cases.items():
            f = clean(); mut(f)
            for grader in ("psa", "cgc", "sgc"):
                with self.subTest(reason=reason, grader=grader):
                    out = G(grader, f)
                    self.assertEqual(out["status"], "retake", out)
                    self.assertIn(reason, out["reasons"])
                    self.assertNotIn("grade", out)

    def test_missing_cut_and_alteration_are_missing_findings(self):
        f = clean(); f.pop("cut", None)
        self.assertEqual(G("cgc", f)["status"], "retake")
        self.assertEqual(G("cgc", f)["reasons"], ["missing_finding"])
        self.assertNotIn("grade", G("cgc", f))
        self.assertEqual(G("psa", f)["status"], "graded")  # PSA has no cut limit; SGC and CGC do (SGC 7 and 6 name diamond cut)
        self.assertEqual(G("sgc", f)["reasons"], ["missing_finding"])
        f = clean(); del f["flags"]["alteration_suspected"]
        for grader in ("psa", "cgc", "sgc"):
            self.assertEqual(G(grader, f)["status"], "retake")
            self.assertIn("missing_finding", G(grader, f)["reasons"])

    def test_alteration_cannot_grade(self):
        f = clean(); f["flags"]["alteration_suspected"] = {"value": True, "confidence": 0.9}
        self.assertEqual(G("psa", f)["status"], "cannot_grade")

    def test_tcg_uses_cgc_tcg_centering(self):
        f = clean(front=62, back=60); f["flags"]["card_category"] = "tcg"
        self.assertEqual(G("cgc", f)["grade"], 8.5)

    def test_tcg_centering_counts_as_assumption(self):
        # CGC Mint 9 centering is published for sports; for TCG the borrowed centering.tcg (assumption) binds
        f = clean(front=58, back=60)
        sports = G("cgc", f)["range"]["confidence"]
        f["flags"]["card_category"] = "tcg"
        tcg = G("cgc", f)
        self.assertEqual(tcg["grade"], 9)
        self.assertAlmostEqual(tcg["range"]["confidence"], round(sports * 0.90, 3))

    def test_cgc_front_80_uses_stricter_75(self):
        # 5 and 5.5 now take 6's 75/25, so 80/20 is a 4.5 (was 5.5 when they inherited 85)
        self.assertGrade(clean(front=80, back=60), {"cgc": (4.5, "VG/Ex+")})

    def _borderless(self, front=50.3, back=50.4, flag_conf=0.95, null_axes=False):
        f = clean(front=front, back=back)
        f["centering"]["design_borderless"] = {"value": True, "confidence": flag_conf}
        if null_axes:
            for k in ("front_lr", "front_tb", "back_lr", "back_tb"):
                f["centering"][k] = {"value": None, "confidence": 0, "uncertainty_points": 99}
        return f

    def test_borderless_skips_centering_no_retake(self):
        f = self._borderless(null_axes=True)
        for grader, grade, label in (("psa", 10, "GEM-MT 10"), ("cgc", 10, "Pristine 10"), ("sgc", 10, "10 PRI")):
            out = G(grader, f)
            with self.subTest(grader=grader):
                self.assertEqual(out["status"], "graded", out)
                self.assertEqual(out["grade"], grade)
                self.assertTrue(out["label"].startswith(label), out)
                self.assertIn("centering not measurable", out.get("notes", []))
                self.assertNotIn("centering", out["caps"])
                self.assertEqual((out["range"]["low"], out["range"]["high"]), (grade, grade))

    def test_borderless_low_confidence_retakes(self):
        f = self._borderless(flag_conf=0.85, null_axes=True)
        for grader in ("psa", "cgc", "sgc"):
            out = G(grader, f)
            self.assertEqual(out["status"], "retake", out)
            self.assertTrue(set(out["reasons"]) & {"centering_confidence", "missing_finding"}, out)
            self.assertNotIn("grade", out)

    def test_borderless_does_not_inflate_from_filled_50_50_or_use_bad_ratio(self):
        # A terrible measured ratio is ignored, not used to pull the grade down or invent a 50/50 pass.
        bad = self._borderless(front=80, back=80)
        measured = G("psa", clean(front=80, back=80))
        self.assertLess(measured["grade"], 10)
        out = G("psa", bad)
        self.assertEqual(out["status"], "graded")
        self.assertEqual(out["grade"], 10)
        self.assertIn("centering not measurable", out["notes"])
        self.assertNotIn("centering", out["caps"])
        # Findings stay at 0.95; the skip applies the assumption factor once (0.95 * 0.90).
        self.assertAlmostEqual(out["range"]["confidence"], 0.855)

    def test_borderless_blocks_half_point(self):
        f = self._borderless(front=52, back=55)
        f["corners"][0].update(severity="slight", type="whitening")
        f["corners"][1].update(severity="slight", type="whitening")
        # Same defects without the flag: PSA 8.5 (half-point). With the flag, no centering margin, so no +0.5.
        plain = clean(front=52, back=55)
        for i in (0, 1):
            plain["corners"][i].update(severity="slight", type="whitening")
        self.assertEqual(G("psa", plain)["grade"], 8.5)
        self.assertEqual(G("psa", f)["grade"], 8)
        self.assertEqual(G("psa", f).get("qualifiers"), [])

    def test_deterministic(self):
        f = clean(front=57, back=72); f["surface"].append({"type": "print_spot", "face": "front", "severity": "slight", "count": 2, "confidence": 0.88})
        outs = {json.dumps(G(g, copy.deepcopy(f)), sort_keys=True) for g in ("psa",) for _ in range(5)}
        self.assertEqual(len(outs), 1)


class NotACard(unittest.TestCase):
    """Identity gate: is_trading_card must be true at confidence >= 0.80 (inclusive) or the result is a retake."""

    def _rule(self):
        return next(x for x in RULES["retake_rules"] if x["id"] == "not_a_card")

    def _assert_retake(self, f):
        for grader in ("psa", "cgc", "sgc"):
            out = G(grader, copy.deepcopy(f))
            with self.subTest(grader=grader):
                self.assertEqual(out["status"], "retake", out)
                self.assertEqual(out["reasons"], ["not_a_card"], out)
                self.assertNotIn("grade", out)
                self.assertNotIn("label", out)
                self.assertNotIn("caps", out)
                self.assertNotIn("range", out)

    def test_schema_threshold_and_user_message(self):
        fs = RULES["findings_schema"]["is_trading_card"]
        self.assertEqual(fs["type"], "{value: bool, confidence: 0-1}")
        self.assertTrue(fs["required"])
        defn = fs["definition"].lower()
        for needle in ("screen", "screenshot", "phone", "monitor", "tv",
                       "printout", "proxy", "sleeve", "toploader", "slab"):
            self.assertIn(needle, defn, needle)
        self.assertIn("never assign a grade", defn)
        r = self._rule()
        self.assertEqual(r["threshold"], 0.80)
        self.assertEqual(r["status"], "assumption")
        self.assertIs(r["interpretation"], True)
        self.assertEqual(r["checked_date"], "2026-12-02")
        self.assertIn("inclusive", r["notes"])
        self.assertIn("Calibrate on labeled photos", r["notes"])
        msg = r["user_message"]
        low = msg.lower()
        self.assertIn("loose trading card", low)
        self.assertIn("sleeve", low)
        self.assertIn("toploader", low)
        self.assertIn("slab", low)
        self.assertIn("screen", low)
        self.assertIn("printout", low)
        self.assertNotIn("PSA", msg)
        self.assertNotIn("psa", low)

    def test_false_gives_retake(self):
        f = clean()
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        self._assert_retake(f)

    def test_missing_gives_retake(self):
        f = clean()
        del f["is_trading_card"]
        self._assert_retake(f)
        f = clean()
        f["is_trading_card"] = {"value": True}  # confidence missing
        self._assert_retake(f)

    def test_confidence_0_79_gives_retake(self):
        f = clean()
        f["is_trading_card"] = {"value": True, "confidence": 0.79}
        self._assert_retake(f)

    def test_confidence_0_80_grades_normally(self):
        # Inclusive boundary: value true and confidence >= 0.80 may grade.
        f = clean()
        f["is_trading_card"] = {"value": True, "confidence": 0.80}
        for grader in ("psa", "cgc", "sgc"):
            out = G(grader, f)
            gold = G(grader, clean())
            with self.subTest(grader=grader):
                self.assertEqual(out["status"], "graded", out)
                self.assertEqual(out["grade"], gold["grade"])
                self.assertEqual(out["label"], gold["label"])
                self.assertEqual(out["qualifiers"], gold["qualifiers"])
                self.assertEqual((out["range"]["low"], out["range"]["high"]),
                                 (gold["range"]["low"], gold["range"]["high"]))

    def test_runs_before_borderless_and_centering(self):
        f = clean()
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        f["photo_quality"].pop()
        for k in ("front_lr", "front_tb", "back_lr", "back_tb"):
            f["centering"][k] = {"value": None, "confidence": 0, "uncertainty_points": 99}
        f["centering"]["design_borderless"] = {"value": True, "confidence": 0.5}
        self._assert_retake(f)

    def test_all_three_graders_share_the_gate(self):
        # Same reason, no grade, for every grader; message lives on the shared rule.
        f = clean()
        f["is_trading_card"] = {"value": False, "confidence": 0.95}
        self._assert_retake(f)
        self.assertTrue(self._rule()["user_message"])



class RetakeCopy(unittest.TestCase):
    """PR #27 round 3: every retake rule has plain copy and a display priority; no copy names a rule id."""

    def test_every_rule_has_copy_and_priority(self):
        ids = [r["id"] for r in RULES["retake_rules"]]
        cv = RULES["cv_prechecks"]
        all_ids = set(ids) | {"model_output_invalid", cv["missing_block"]["reason_id"]}
        for c in cv["checks"]:
            all_ids.add(c["reason_id"])
            if c.get("shape_reason_id"):
                all_ids.add(c["shape_reason_id"])
            if c.get("sleeve_reason_id"):
                all_ids.add(c["sleeve_reason_id"])
        pat = raw_id_pattern(all_ids)
        # The pattern itself: an id with an underscore anywhere, and a one-word id anywhere in a
        # sentence; "holder" only as plain English ("sleeve or holder", "a holder").
        for bad in ("Retake: quad", "Please fix the skew.", "aspect", "Reason holder.", "precheck_holder", "x Framing x"):
            self.assertIsNotNone(pat.search(bad), bad)
        for ok in (
            "Take it out of any stand, sleeve or holder, and retake.",
            "Remove the card from a holder.",
            "Remove the card from its holder or sleeve and retake.",
        ):
            self.assertIsNone(pat.search(ok), ok)
        copy_ = RULES["retake_copy"]
        for r in RULES["retake_rules"]:
            self.assertGreater(len(r["user_message"].strip()), 10, r["id"])
            self.assertEqual(copy_["priority"].index(r["id"]), r["message_priority"], r["id"])
        # Check what the user is actually shown: the rendered message for no reason, an unknown
        # reason, every single reason, every pair, and the reasons the engine returns for real
        # failing findings.
        sets = [[], ["something_unknown"]] + [[i] for i in sorted(all_ids)]
        sets += [[a, b] for a in sorted(all_ids) for b in sorted(all_ids)]
        for f in failing_findings():
            for grader in ("psa", "cgc", "sgc"):
                out = G(grader, f)
                self.assertEqual(out["status"], "retake", out)
                sets.append(out["reasons"])
        for reasons in sets:
            m = retake_user_message(reasons, RULES)
            self.assertGreater(len(m), 10, reasons)
            self.assertIsNone(pat.search(m), (reasons, m))
            self.assertNotIn("Retake required.", m)
        by = {r["id"]: r for r in RULES["retake_rules"]}
        glare = "There's a reflection on the card. Tilt it or move away from the light and retake."
        self.assertEqual(by["glare_global"]["user_message"], glare)
        self.assertEqual(by["glare_critical"]["user_message"], glare)
        self.assertTrue(by["aspect"]["user_message"].startswith("This card size isn't supported yet."))
        self.assertLess(by["framing"]["message_priority"], by["glare_global"]["message_priority"])
        self.assertLess(by["resolution"]["message_priority"], by["occlusion"]["message_priority"])
        self.assertLess(by["native_density"]["message_priority"], by["occlusion"]["message_priority"])
        self.assertIn("model_output_invalid", copy_["priority"])
        self.assertEqual(
            copy_["extra_user_messages"]["holder_sleeve"],
            "Remove the card from its holder or sleeve and retake.",
        )
        too_small = by["resolution"]["user_message"]
        self.assertEqual(retake_user_message(["occlusion", "resolution"], RULES), too_small)
        self.assertEqual(
            retake_user_message(["occlusion"], RULES, hints={"holder_signal_count": 1}),
            copy_["extra_user_messages"]["holder_sleeve"],
        )
        self.assertEqual(
            retake_user_message(
                ["occlusion"], RULES, hints={"quad_fit_residual_px": 52, "max_side_residual_px": 0.41}
            ),
            copy_["extra_user_messages"]["holder_sleeve"],
        )
        self.assertEqual(
            retake_user_message(["occlusion", "resolution"], RULES, hints={"holder_signal_count": 1}),
            too_small,
        )


class GlareOpening(unittest.TestCase):
    """PR #27 round 4: the 1.5 mm glare opening is a rules value, ON by default (Alex, 2026-12-06)."""

    def test_on_by_default_as_a_dated_assumption(self):
        g = RULES["glare_opening"]
        self.assertIs(g["enabled"], True)
        self.assertEqual(g["radius_mm"], 1.5)
        self.assertEqual(g["status"], "assumption")
        self.assertIs(g["interpretation"], True)
        self.assertRegex(g["checked_date"], DATE)
        self.assertEqual(g["checked_date"], "2026-12-06")
        self.assertIn("enabled per Alex 2026-12-06", g["notes"])
        self.assertTrue(g["derivation"].strip())
        self.assertEqual(sorted(g["applies_to"]), ["glare_critical", "glare_global"])


SLEEVE_COPY = "If the card is in a sleeve or holder, take it out. Otherwise, try a darker background."


class SleeveBand(unittest.TestCase):
    """PR #27 round 5-6: the sleeve-band rule is a rules value, ON by default (Alex, 2026-12-06)."""

    def _card_like(self):
        return [c for c in RULES["cv_prechecks"]["checks"] if c["id"] == "card_like"][0]

    def test_on_by_default_as_a_dated_assumption(self):
        g = RULES["sleeve_band"]
        self.assertIs(g["enabled"], True)
        self.assertIn("enabled per Alex 2026-12-06", g["notes"])
        self.assertEqual(g["status"], "assumption")
        self.assertIs(g["interpretation"], True)
        self.assertRegex(g["checked_date"], DATE)
        self.assertEqual(g["checked_date"], "2026-12-07")
        self.assertTrue(g["derivation"].strip())
        self.assertIn("6 of 9", g["derivation"])
        self.assertIn("10 of 36", g["derivation"])
        self.assertIn("1.03x", g["derivation"])
        self.assertEqual(
            sorted(g["threshold"]),
            ["band_trim", "luma_min", "scale_max", "scale_min", "side_spread_max", "tone_tolerance",
             "uniform_fraction_min"],
        )

    def test_copy_does_not_assume_a_holder(self):
        c = self._card_like()
        self.assertEqual(c["sleeve_reason_id"], "precheck_sleeve_band")
        self.assertEqual(c["sleeve_user_message"], SLEEVE_COPY)

    def test_band_hit_is_its_own_retake_after_the_other_checks(self):
        f = clean()
        f["precheck"]["card_like"]["outline_confident"] = False
        f["precheck"]["card_like"]["sleeve_band"] = True
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_sleeve_band")
        self._assert_only_reason(f, "precheck_sleeve_band")
        # A screen keeps its own reason.
        f2 = copy.deepcopy(f)
        f2["precheck"]["screen_moire"]["grid_score"] = 0.5
        self.assertEqual(first_failing_reason(f2["precheck"], RULES), "precheck_screen")
        f3 = copy.deepcopy(f)
        f3["precheck"]["card_like"]["aspect_error_pct"] = 30.0
        # Not on the frame: measure fails first (not_card_like). Frame-touching: sleeve still wins.
        self.assertEqual(first_failing_reason(f3["precheck"], RULES), "precheck_not_card_like")
        f3["precheck"]["card_like"]["frame_margin_pct"] = 0.24
        self.assertEqual(first_failing_reason(f3["precheck"], RULES), "precheck_sleeve_band")

    def test_band_flag_without_unconfirmed_outline_changes_nothing(self):
        f = clean()
        f["precheck"]["card_like"]["sleeve_band"] = True
        self.assertIsNone(first_failing_reason(f["precheck"], RULES))
        f["precheck"]["card_like"]["outline_confident"] = False
        f["precheck"]["card_like"]["sleeve_band"] = False
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_card_not_found")

    def _assert_only_reason(self, f, reason):
        for grader in ("psa", "cgc", "sgc"):
            out = G(grader, copy.deepcopy(f))
            self.assertEqual(out["status"], "retake", grader)
            self.assertEqual(out["reasons"], [reason], grader)


class EnclosedVetoFloor(unittest.TestCase):
    """Veto-only enclosing floor of 0.75, default OFF (assumption, Grading Lead 2026-12-07)."""

    def test_off_by_default_as_a_dated_assumption(self):
        g = RULES["enclosed_veto_floor"]
        self.assertIs(g["enabled"], False)
        self.assertEqual(g["full_support"], 0.75)
        self.assertEqual(g["status"], "assumption")
        self.assertIs(g["interpretation"], True)
        self.assertRegex(g["checked_date"], DATE)
        self.assertEqual(g["checked_date"], "2026-12-07")
        self.assertIn("TENCHECK_ENCLOSED_VETO_FLOOR", g["notes"])
        self.assertIn("0.75", g["definition"])
        self.assertIn("default OFF", g["notes"])
        self.assertIn("enclosed_veto_floor.enabled", g["notes"])
        self.assertIn("unset uses the JSON enabled value", g["notes"])
        self.assertIn("no Python port", g["notes"])
        self.assertIn("enclosedByObject", g["definition"])
        self.assertIn("overrides enabled in both directions", g["definition"])


class HolderSpecularLuma(unittest.TestCase):
    def test_edge_specular_bands_use_luma_not_hsv_v(self):
        holder = [c for c in RULES["cv_prechecks"]["checks"] if c["id"] == "holder_plastic"][0]
        m = holder["measurement"]
        self.assertIn("Rec.601 luma >= 250", m)
        self.assertIn("isGlarePixel is unchanged", m)
        self.assertIn("max channel >= 250", m)
        self.assertNotIn("same definition as card-vision.ts isGlarePixel", m)
        self.assertNotIn("V=max(R,G,B) in 0-255 and S=0 if V==0 else (V-min)/V*100 (same definition", m)


class CvPrecheck(unittest.TestCase):
    """Deterministic CV pre-checks run before is_trading_card and before grading."""

    def _assert_only(self, f, reason):
        for grader in ("psa", "cgc", "sgc"):
            out = G(grader, copy.deepcopy(f))
            with self.subTest(grader=grader, reason=reason):
                self.assertEqual(out["status"], "retake", out)
                self.assertEqual(out["reasons"], [reason], out)
                self.assertNotIn("grade", out)
                self.assertNotIn("label", out)
                self.assertNotIn("caps", out)
                self.assertNotIn("range", out)

    def test_schema_paths_and_messages(self):
        sec = RULES["cv_prechecks"]
        self.assertIs(sec["skip_vision_call_on_fail"], True)
        self.assertEqual(sec["order"], ["card_like", "screen_moire", "holder_plastic"])
        self.assertIn("false reject of a real card is worse", sec["policy"].lower())
        ids = [c["id"] for c in sec["checks"]]
        self.assertEqual(ids, ["card_like", "screen_moire", "holder_plastic"])
        reasons = {c["id"]: c["reason_id"] for c in sec["checks"]}
        self.assertEqual(reasons["card_like"], "precheck_not_card_like")
        self.assertEqual(reasons["screen_moire"], "precheck_screen")
        self.assertEqual(reasons["holder_plastic"], "precheck_holder")
        self.assertEqual(sec["checks"][1]["threshold"], 0.06)
        self.assertEqual(sec["checks"][1]["direction"], "greater_than")
        ht = sec["checks"][2]["threshold"]
        self.assertIsInstance(ht, dict)
        self.assertEqual(ht["min_signals"], 2)
        self.assertEqual(ht["require_outer_or_label"], 1)
        self.assertEqual(ht["inner_peak_abs_frac"], 0.01)
        self.assertEqual(ht["gap_frac_min"], 0.018)
        self.assertEqual(ht["gap_frac_max"], 0.25)
        self.assertEqual(ht["gap_std_max_frac"], 0.04)
        self.assertEqual(ht["min_sides"], 3)
        self.assertEqual(ht["band_print_energy_max"], 12.0)
        self.assertEqual(ht["band_colorfulness_max"], 15.0)
        self.assertEqual(ht["peak_grad_min"], 4.0)
        self.assertIn("outside the fitted card", sec["checks"][2]["measurement"].lower())
        self.assertIn("require_outer_or_label", sec["checks"][2]["fail_if"])
        self.assertEqual(sec["missing_block"]["reason_id"], "precheck_missing")
        self.assertEqual(sec["missing_block"]["behavior"], "fail_closed")
        for c in sec["checks"] + [sec["missing_block"]]:
            self.assertEqual(c["status"], "assumption")
            self.assertIs(c["interpretation"], True)
            self.assertEqual(c["checked_date"], "2026-12-02")
            self.assertIn("Calibrate on labeled photos", c["notes"])
        for c in sec["checks"]:
            msg = c["user_message"]
            self.assertTrue(msg)
            self.assertNotIn("PSA", msg)
            self.assertNotIn("psa", msg.lower())
        cases = [x["case"] for x in sec["must_not_reject"]]
        self.assertEqual(cases, [
            "holo_foil", "borderless_or_full_art", "dark_or_black_borders",
            "glare_or_hotspots", "slight_perspective_tilt",
            "off_white_or_cream_vintage_stock", "textured_or_etched_foil",
        ])
        self.assertIn("double outline", sec["checks"][2]["measurement"].lower())

    def test_missing_block_fails_closed(self):
        f = clean()
        del f["precheck"]
        self._assert_only(f, "precheck_missing")

    def test_card_like_fail_is_only_reason(self):
        f = clean()
        f["precheck"]["card_like"] = {
            "quad_detected": False, "aspect_error_pct": 40, "print_energy": 0, "colorfulness": 0,
        }
        # Also trip later gates; pre-check must win and be the only reason.
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        f["photo_quality"].pop()
        for k in ("front_lr", "front_tb", "back_lr", "back_tb"):
            f["centering"][k] = {"value": None, "confidence": 0, "uncertainty_points": 99}
        self._assert_only(f, "precheck_not_card_like")

    def test_card_not_found_when_outline_not_confident(self):
        f = clean()
        # Numbers would pass card_like, but the outline is not confirmed: shape retake, never graded.
        f["precheck"]["card_like"] = {
            "quad_detected": True, "aspect_error_pct": 3.0, "print_energy": 9.0, "colorfulness": 20.0,
            "outline_confident": False,
        }
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        self._assert_only(f, "precheck_card_not_found")

    def test_unconfirmed_outline_is_reported_after_the_other_checks(self):
        # Unconfirmed + not card-shaped, inset 2.7%: keep not_card_like.
        f = clean()
        f["precheck"]["card_like"] = {
            "quad_detected": True, "aspect_error_pct": 30.0, "print_energy": 9.0, "colorfulness": 20.0,
            "outline_confident": False, "frame_margin_pct": 2.7,
        }
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_not_card_like")
        # Frame-touching unconfirmed outline that is also not card-shaped: edges wording.
        f = clean()
        f["precheck"]["card_like"] = {
            "quad_detected": True, "aspect_error_pct": 30.0, "print_energy": 9.0, "colorfulness": 20.0,
            "outline_confident": False, "frame_margin_pct": 0.24,
        }
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_card_not_found")
        # Unconfirmed outline on a screen: the screen reason wins.
        f = clean()
        f["precheck"]["card_like"]["outline_confident"] = False
        f["precheck"]["screen_moire"]["grid_score"] = 0.5
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_screen")
        # Unconfirmed outline on an otherwise clean card-like photo: card_not_found, before not_a_card.
        f = clean()
        f["precheck"]["card_like"]["outline_confident"] = False
        f["is_trading_card"] = None
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_card_not_found")
        self._assert_only(f, "precheck_card_not_found")

    def test_outline_confident_true_or_missing_keeps_old_result(self):
        f = clean()
        f["precheck"]["card_like"]["outline_confident"] = True
        self.assertIsNone(first_failing_reason(f["precheck"], RULES))
        self.assertNotEqual(G("psa", copy.deepcopy(f))["status"], "retake")
        del f["precheck"]["card_like"]["outline_confident"]
        self.assertIsNone(first_failing_reason(f["precheck"], RULES))

    def test_fitted_unconfirmed_fallback_is_card_not_found(self):
        # Scan A: front quad fitted, not confident, aspect 41.87%, frame_margin 0.24%, 1105x2400.
        f = clean()
        f["precheck"]["card_like"] = {
            "quad_detected": True, "aspect_error_pct": 41.87, "print_energy": 15.0, "colorfulness": 25.0,
            "quad_source": "fitted", "outline_confident": False, "frame_margin_pct": 0.24,
        }
        self.assertEqual(first_failing_reason(f["precheck"], RULES), "precheck_card_not_found")
        self._assert_only(f, "precheck_card_not_found")
        sure = clean()
        sure["precheck"]["card_like"]["aspect_error_pct"] = 41.87
        sure["precheck"]["card_like"]["outline_confident"] = True
        self.assertEqual(first_failing_reason(sure["precheck"], RULES), "precheck_not_card_like")
        missing = clean()
        missing["precheck"]["card_like"]["aspect_error_pct"] = 41.87
        self.assertEqual(first_failing_reason(missing["precheck"], RULES), "precheck_not_card_like")
        # Non-card / monitor with unused margin of 2.7% or more stays not_card_like.
        inset = clean()
        inset["precheck"]["card_like"] = {
            "quad_detected": True, "aspect_error_pct": 41.87, "print_energy": 15.0, "colorfulness": 25.0,
            "quad_source": "fitted", "outline_confident": False, "frame_margin_pct": 2.7,
        }
        self.assertEqual(first_failing_reason(inset["precheck"], RULES), "precheck_not_card_like")
        self._assert_only(inset, "precheck_not_card_like")

    def test_cheap_cv_skip_reasons_match_engine_photo_quality(self):
        f = clean()
        self.assertEqual(cheap_cv_skip_reasons(f["photo_quality"], RULES), [])
        f["photo_quality"][0]["card_long_side_px"] = 1100
        f["photo_quality"][0]["native_px_per_mm"] = 1100 / 88.9
        self.assertEqual(cheap_cv_skip_reasons(f["photo_quality"], RULES), ["native_density", "resolution"])
        g = clean()
        g["photo_quality"][1]["occlusion"] = True
        self.assertEqual(cheap_cv_skip_reasons(g["photo_quality"], RULES), ["occlusion"])
        # Same ids the engine would report for those photos (complete findings, is_trading_card true).
        self.assertEqual(
            [r for r in E.retake_reasons(f) if r in ("resolution", "native_density", "occlusion")],
            cheap_cv_skip_reasons(f["photo_quality"], RULES),
        )

    def test_shape_message_is_specific(self):
        card_like = [c for c in RULES["cv_prechecks"]["checks"] if c["id"] == "card_like"][0]
        self.assertEqual(card_like["shape_reason_id"], "precheck_card_not_found")
        self.assertIn("stand", card_like["shape_user_message"])
        self.assertNotIn("doesn't look like a trading card", card_like["shape_user_message"])
        # Never invite a tight crop (round 4).
        self.assertIn("with a little space around all four edges", card_like["shape_user_message"])

    def test_screen_moire_fail_is_only_reason(self):
        f = clean()
        f["precheck"]["screen_moire"] = {"grid_score": 0.20}
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        self._assert_only(f, "precheck_screen")

    def test_holder_plastic_fail_is_only_reason(self):
        f = clean()
        f["precheck"]["holder_plastic"] = {
            "rigid_outer_edge": True, "double_outline": True,
            "edge_specular_bands": False, "slab_label": False, "signal_count": 2,
        }
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        self._assert_only(f, "precheck_holder")

    def test_holder_one_signal_does_not_fail(self):
        f = clean()
        f["precheck"]["holder_plastic"] = {
            "rigid_outer_edge": False, "double_outline": False,
            "edge_specular_bands": True, "slab_label": False, "signal_count": 1,
        }
        for grader in ("psa", "cgc", "sgc"):
            self.assertEqual(G(grader, f)["status"], "graded")

    def test_double_outline_plus_specular_does_not_fail(self):
        # require_outer_or_label: these two signals alone must not fail a loose card.
        f = clean()
        f["precheck"]["holder_plastic"] = {
            "rigid_outer_edge": False, "double_outline": True,
            "edge_specular_bands": True, "slab_label": False, "signal_count": 2,
        }
        for grader in ("psa", "cgc", "sgc"):
            self.assertEqual(G(grader, f)["status"], "graded", G(grader, f))

    def test_screen_boundary_0_06_passes(self):
        f = clean()
        f["precheck"]["screen_moire"] = {"grid_score": 0.06}  # greater_than, not >=
        self.assertEqual(G("psa", f)["status"], "graded")
        f["precheck"]["screen_moire"] = {"grid_score": 0.0600001}
        self._assert_only(f, "precheck_screen")

    def test_order_precheck_then_not_a_card_then_photo_quality(self):
        # All pre-checks pass, identity fails: not_a_card, not a pre-check reason.
        f = clean()
        f["is_trading_card"] = {"value": False, "confidence": 0.99}
        f["photo_quality"].pop()
        self._assert_only(f, "not_a_card")
        # Pre-checks and identity pass, photo-quality fails.
        f = clean()
        f["photo_quality"][0]["blur_laplacian_var"] = 1
        out = G("psa", f)
        self.assertEqual(out["status"], "retake")
        self.assertIn("blur_global", out["reasons"])
        self.assertNotIn("precheck_not_card_like", out["reasons"])
        self.assertNotIn("not_a_card", out["reasons"])

    def test_passing_prechecks_flow_on_and_grade(self):
        f = clean()
        gold = G("psa", f)
        self.assertEqual(gold["status"], "graded")
        self.assertEqual(gold["grade"], 10)

    def test_must_not_reject_cases_are_represented(self):
        # Measurements that stand in for each must_not_reject case still grade.
        cases = {
            "holo_foil": {"screen_moire": {"grid_score": 0.004}},
            "borderless_or_full_art": {"card_like": {
                "quad_detected": True, "aspect_error_pct": 1.0,
                "print_energy": 12.0, "colorfulness": 30.0,
            }},
            "dark_or_black_borders": {"card_like": {
                "quad_detected": True, "aspect_error_pct": 0.8,
                "print_energy": 10.0, "colorfulness": 40.0,
            }},
            "glare_or_hotspots": {"holder_plastic": {
                "rigid_outer_edge": False, "double_outline": False,
                "edge_specular_bands": True, "slab_label": False, "signal_count": 1,
            }},
            "slight_perspective_tilt": {"card_like": {
                "quad_detected": True, "aspect_error_pct": 12.0,
                "print_energy": 8.0, "colorfulness": 15.0,
            }},
            "off_white_or_cream_vintage_stock": {"card_like": {
                "quad_detected": True, "aspect_error_pct": 0.5,
                "print_energy": 2.0, "colorfulness": 4.0,
            }},
            "textured_or_etched_foil": {"screen_moire": {"grid_score": 0.0}},
        }
        documented = {x["case"] for x in RULES["cv_prechecks"]["must_not_reject"]}
        self.assertEqual(documented, set(cases))
        for name, patch in cases.items():
            f = clean()
            for k, v in patch.items():
                f["precheck"][k] = v
            with self.subTest(case=name):
                out = G("psa", f)
                self.assertEqual(out["status"], "graded", out)
                self.assertEqual(out["grade"], 10)


# ---------------- SGC: own rules only (Alex 2026-12-02) ----------------
SGC_CAPTURE = os.path.join(HERE, "sources", "sgc-scale-2026-12-02.md")
SGC_URL = "https://gosgc.com/card-grading/scale"
SGC_DATE = "2026-12-02"


def sgc_capture_text():
    """grade key -> verbatim text from the saved 2026-12-02 capture."""
    with open(SGC_CAPTURE, encoding="utf-8") as fh:
        raw = fh.read()
    out = {}
    for part in re.split(r"\n## Grade ", raw)[1:]:
        head, body = part.split("\n", 1)
        out[head.split(" \u2014 ")[0].strip()] = body.strip()
    return out


def walk(o, path=""):
    yield path, o
    if isinstance(o, dict):
        for k, v in o.items():
            yield from walk(v, f"{path}.{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from walk(v, f"{path}[{i}]")


def sgc_key(step):
    return {"10 PRI (Pristine)": "10 PRI", "10 GM (Gem)": "10 GM"}.get(step["label"], str(step["grade"]))


class SgcOwnRules(unittest.TestCase):
    sgc = RULES["graders"]["sgc"]

    def test_no_proxy_or_borrowing_anywhere(self):
        text = json.dumps(self.sgc)
        for path, o in walk(self.sgc):
            if isinstance(o, dict):
                self.assertNotIn("proxy_of", o, path)
        for needle in ("proxy_of", "PROXY", "psacard.com", "gamestop.com", "cgccards.com", "psa:", "cgc:"):
            self.assertNotIn(needle, text, needle)
        for path, o in walk(self.sgc):
            if isinstance(o, dict) and "source_url" in o:
                self.assertEqual(o["source_url"], SGC_URL, path)
                self.assertEqual(o["checked_date"], SGC_DATE, path)
        self.assertNotEqual(self.sgc["half_grades"]["mode"], "rule")
        self.assertNotIn("eligible_base_grades", self.sgc["half_grades"])

    def test_every_sgc_grade_is_in_the_capture_and_cited(self):
        cap = sgc_capture_text()
        self.assertEqual(len(cap), 20)
        seen = set()
        for s in self.sgc["steps"]:
            k = sgc_key(s)
            seen.add(k)
            with self.subTest(grade=k):
                self.assertEqual(s["definition_quote"], cap[k])
                self.assertEqual(s["definition_source_url"], SGC_URL)
                self.assertEqual(s["definition_checked_date"], SGC_DATE)
                self.assertTrue(s["definition_capture_path"].endswith("sgc-scale-2026-12-02.md"))
                for attr in ("centering", "corners", "edges", "surface", "cut"):
                    if attr in s:
                        self.assertEqual(s[attr]["source_url"], SGC_URL)
                        self.assertEqual(s[attr]["checked_date"], SGC_DATE)
                        q = s[attr].get("basis_quote")
                        if q:
                            self.assertIn(q, cap[k], f"{k}.{attr} basis_quote is not verbatim")
        for u in self.sgc["unmodeled_grades"]:
            k = str(u["grade"])
            seen.add(k)
            self.assertEqual(u["definition_quote"], cap[k])
            self.assertFalse(u["awardable"])
        self.assertEqual(seen, set(cap), "all 20 SGC grades are either a step or an unmodeled plus-grade")
        self.assertEqual(self.sgc["source_capture"]["checked_date"], SGC_DATE)
        self.assertIsNone(self.sgc["source_capture"]["page_last_updated"])
        self.assertIn("Fix the SGC issue", self.sgc["source_capture"]["alex_quote"])

    def test_stated_ratios_match_the_capture_and_are_published(self):
        cap = sgc_capture_text()
        for s in self.sgc["steps"]:
            k = sgc_key(s)
            m = re.search(r"(\d\d)/(\d\d)", cap[k])
            c = s["centering"]
            with self.subTest(grade=k):
                if m:
                    ratio = int(m.group(1))
                    self.assertEqual(c["front_max"], ratio)
                    self.assertEqual(c["stated_ratio"]["value"], ratio)
                    self.assertEqual(c["stated_ratio"]["status"], "published")
                    self.assertIn(c["stated_ratio"]["quote"], cap[k])
                else:   # 9.5 inherits 10 GM's figure; 1 Poor has none
                    self.assertNotIn("stated_ratio", c)
                    self.assertIs(c["interpretation"], True)

    def test_centering_ratios_unchanged_from_2026_11_28_capture(self):
        old = {"10 PRI": 50, "10 GM": 55, "9": 60, "8": 65, "7": 70, "6": 75, "5": 80, "4": 85, "3": 90, "2": 90, "1.5": 90}
        got = {sgc_key(s): s["centering"]["front_max"] for s in self.sgc["steps"]}
        for k, v in old.items():
            self.assertEqual(got[k], v, k)
        self.assertEqual((got["8.5"], got["7.5"]), (65, 70))   # newly explicit steps, 12-02 text
        self.assertEqual(got["9.5"], 55)
        self.assertIsNone(got["1"])

    def test_plus_grades_without_criteria_are_never_output(self):
        unmodeled = {u["grade"] for u in self.sgc["unmodeled_grades"]}
        self.assertEqual(unmodeled, {6.5, 5.5, 4.5, 3.5, 2.5})
        awardable = {s["grade"] for s in self.sgc["steps"]}
        self.assertFalse(unmodeled & awardable)
        self.assertFalse(unmodeled & set(self.sgc["numeric_steps"]))
        seen = set()
        for front in (50.3, 52, 58, 63, 68, 72, 78, 83, 88):
            for sev, typ in (("none", "none"), ("slight", "whitening"), ("minor", "fuzzy"), ("moderate", "rounding"), ("heavy", "rounding")):
                for n in range(5):
                    f = clean(front=front, back=60)
                    for i in range(n):
                        f["corners"][i].update(severity=sev, type=typ)
                    out = G("sgc", f)
                    if out["status"] == "graded":
                        seen.add(out["grade"])
        self.assertFalse(seen & unmodeled, seen)

    def test_sgc_is_monotonic(self):
        sev = RULES["severity_order"]
        cuts = RULES["diamond_cut_order"]

        def bound(l, k):
            """most items at severity >= k that limit l can accept (4 = no bound)"""
            if sev.index(k) > sev.index(l["max_severity"]):
                return 0
            b = 4
            for k1, n in l["max_counts"].items():
                if sev.index(k1) <= sev.index(k):
                    b = min(b, n)
            return b

        def dominates(lo, hi, where):
            self.assertGreaterEqual(sev.index(lo["max_severity"]), sev.index(hi["max_severity"]), where)
            for k, n in lo["max_counts"].items():
                self.assertGreaterEqual(n, bound(hi, k), f"{where} count at {k}")

        st = self.sgc["steps"]
        for hi, lo in zip(st, st[1:]):
            w = f"{hi['label']} -> {lo['label']}"
            for attr in ("corners", "edges"):
                dominates(lo[attr], hi[attr], f"{w} {attr}")
            for face in ("front_max", "back_max"):
                a, b = hi["centering"][face], lo["centering"][face]
                if a is not None and b is not None:
                    self.assertGreaterEqual(b, a, f"{w} centering {face}")
            if "cut" in hi and "cut" in lo:
                self.assertGreaterEqual(cuts.index(lo["cut"]["max"]), cuts.index(hi["cut"]["max"]), f"{w} cut")
            types = set(hi["surface"]["rules"]) | set(lo["surface"]["rules"])
            for t in types:
                a = hi["surface"]["rules"].get(t, hi["surface"]["default"])
                b = lo["surface"]["rules"].get(t, lo["surface"]["default"])
                dominates(b, a, f"{w} surface {t}")
            dominates(lo["surface"]["default"], hi["surface"]["default"], f"{w} surface default")
        self.assertEqual([w for w in monotonic_warnings() if w.startswith("sgc")], [])

    def test_sgc_9_vs_9_5_warning_is_gone(self):
        by = {s["grade"]: s for s in self.sgc["steps"]}
        sev = RULES["severity_order"]
        for attr in ("corners", "edges"):
            self.assertGreaterEqual(sev.index(by[9][attr]["max_severity"]), sev.index(by[9.5][attr]["max_severity"]))
        self.assertEqual([w for w in monotonic_warnings() if "sgc" in w], [])

    # ---- golden: results come from SGC's own wording, not PSA's ----
    def test_golden_own_limits_differ_from_psa(self):
        f = clean(); f["corners"][0].update(severity="slight", type="whitening")
        self.assertEqual((G("sgc", f)["grade"], G("sgc", f)["label"]), (9.5, "9.5 Mint+"))     # tiny flaw(s) at 9.5
        self.assertEqual(G("psa", f)["grade"], 8.5)                                          # PSA 9 allows no corner flaw
        f = clean(front=52, back=55)
        for i in (0, 1):
            f["corners"][i].update(severity="slight", type="whitening")
        self.assertEqual(G("sgc", f)["grade"], 8.5)                                          # 8.5: a few minor flaws
        f = clean(); f["corners"][0].update(severity="minor", type="fuzzy")
        self.assertEqual(G("sgc", f)["grade"], 7)                                            # 7: slight wear on some corners
        self.assertEqual(G("cgc", f)["grade"], 9)
        f = clean(); f["surface"].append({"type": "print_line", "face": "front", "severity": "slight", "count": 1, "confidence": 0.93})
        self.assertEqual(G("sgc", f)["grade"], 9.5)                                          # 10 GM: no print or refractor lines
        self.assertEqual(G("psa", f)["grade"], 10)
        f = clean(); f["surface"].append({"type": "crease", "face": "front", "severity": "slight", "count": 1, "confidence": 0.93})
        self.assertEqual((G("sgc", f)["grade"], G("sgc", f)["label"]), (5, "5 EX"))          # one VERY slight crease
        f = clean(); f["surface"].append({"type": "scratch", "face": "front", "severity": "minor", "count": 3, "confidence": 0.93})
        self.assertEqual(G("sgc", f)["grade"], 8.5)                                          # a few minor flaws
        f = clean(); f["surface"].append({"type": "writing", "face": "back", "severity": "minor", "count": 1, "confidence": 0.93})
        self.assertEqual(G("sgc", f)["grade"], 2)                                            # SGC lists ink/pencil only at 2 and below; no MK qualifier
        self.assertEqual(G("sgc", f)["qualifiers"], [])

    def test_golden_diamond_cut_is_graded_for_sgc(self):
        for cut, grade in (("none", 10), ("very_slight", 7), ("slight", 7), ("moderate", 6)):
            f = clean(); f["cut"] = {"diamond_cut": cut, "confidence": 0.93}
            out = G("sgc", f)
            self.assertEqual(out["grade"], grade, (cut, out))
            if cut != "none":
                self.assertEqual(out["binding"], ["cut"])


    def test_sgc_back_centering_locked_as_tencheck_interpretation(self):
        """Fails if same_ratio is reintroduced or the locked back limits / label drift."""
        import inspect
        import rules_sgc as rs
        self.assertFalse(hasattr(rs, "BACK_POLICY"), "BACK_POLICY must not exist as a switch")
        src = inspect.getsource(rs)
        self.assertNotIn('BACK_POLICY = "same_ratio"', src)
        self.assertNotIn('if BACK_POLICY', src)
        self.assertNotIn('if rs.BACK_POLICY', src)
        # The function itself must implement the locked mapping, not echo the front ratio.
        self.assertEqual(rs.back_for(50), 50)
        self.assertEqual(rs.back_for(55), 75)
        self.assertEqual(rs.back_for(60), 90)
        self.assertEqual(rs.back_for(65), 90)
        self.assertEqual(rs.back_for(90), 90)
        self.assertNotEqual(rs.back_for(80), 80)
        self.assertEqual(rs.DISPLAY_LABEL, "SGC back centering: TenCheck interpretation")

        label = "SGC back centering: TenCheck interpretation"
        bc = self.sgc["back_centering"]
        self.assertEqual(bc["display_label"], label)
        self.assertEqual(bc["status"], "assumption")
        self.assertIs(bc["interpretation"], True)
        self.assertIn("Decided 2026-12-02", bc["notes"])
        self.assertIn("keep the current SGC back centering limits, labeled as our interpretation", bc["notes"])
        self.assertIn("not SGC text", bc["notes"])

        expected = {
            "10 PRI": 50, "10 GM": 75, "9.5": 75,
            "9": 90, "8.5": 90, "8": 90, "7.5": 90, "7": 90,
            "6": 90, "5": 90, "4": 90, "3": 90, "2": 90, "1.5": 90,
            "1": None,
        }
        quote = "keep the current SGC back centering limits, labeled as our interpretation"
        for s in self.sgc["steps"]:
            k = sgc_key(s)
            c = s["centering"]
            with self.subTest(grade=k):
                self.assertEqual(c["back_max"], expected[k], k)
                self.assertIs(c["interpretation"], True, k)
                self.assertEqual(c["status"], "assumption", k)
                self.assertEqual(c["display_label"], label, k)
                self.assertIn("Decided 2026-12-02", c["notes"], k)
                self.assertIn(quote, c["notes"], k)
                self.assertIn("TenCheck's interpretation, not SGC text", c["notes"], k)

    def test_golden_back_centering_policy(self):
        # Locked 2026-12-02: keep 75 at Gem / 90 below (Alex: labeled as our interpretation). Grades unchanged.
        self.assertEqual(G("sgc", clean(front=52, back=80))["grade"], 9)
        self.assertEqual(G("sgc", clean(front=54, back=70))["label"], "10 GM (Gem)")
        self.assertEqual(G("sgc", clean(front=50.3, back=50.4))["label"], "10 PRI (Pristine)")

    def test_sgc_half_steps_come_from_text_not_a_rule(self):
        # 8.5 and 7.5 exist because SGC wrote them; no PSA +0.5 rule, so a 6.5 is never produced
        f = clean(front=52, back=55); f["corners"][0].update(severity="minor", type="fuzzy"); f["corners"][1].update(severity="minor", type="fuzzy")
        out = G("sgc", f)
        self.assertEqual(out["grade"], 7)
        self.assertFalse(out["label"].endswith("+0.5"))
        out = G("sgc", clean(front=73, back=60))
        self.assertEqual(out["grade"], 6)

    def test_sgc_missing_piece_is_one_small_portion_at_1_5(self):
        f = clean(); f["corners"][0].update(severity="severe", type="missing_piece")
        self.assertEqual(G("sgc", f)["grade"], 1.5)
        f["corners"][1].update(severity="severe", type="missing_piece")
        self.assertEqual(G("sgc", f)["grade"], 1)

    def test_sgc_retake_and_cannot_grade_still_withhold_grades(self):
        f = clean(); f["corners"][0].update(confidence=0.5)
        out = G("sgc", f)
        self.assertEqual(out["status"], "retake"); self.assertNotIn("grade", out)
        f = clean(); f["flags"]["alteration_suspected"] = {"value": True, "confidence": 0.9}
        out = G("sgc", f)
        self.assertEqual(out["status"], "cannot_grade"); self.assertNotIn("grade", out)

def monotonic_warnings():
    """Report steps where a lower grade is stricter than a higher one on some key (not an error: the engine takes the highest passing step)."""
    sev = RULES["severity_order"]; w = []
    for gk, g in RULES["graders"].items():
        st = g["steps"]
        for a, b in zip(st, st[1:]):
            for attr in ("corners", "edges"):
                if sev.index(b[attr]["max_severity"]) < sev.index(a[attr]["max_severity"]):
                    w.append(f"{gk} {b['label']} {attr} stricter than {a['label']}")
            for f in ("front_max", "back_max"):
                x, y = a["centering"][f], b["centering"][f]
                if x is not None and y is not None and y < x:
                    w.append(f"{gk} {b['label']} centering {f} stricter than {a['label']}")
    return w



class ResolutionFloor(unittest.TestCase):
    """Grading Lead probe: a true 1200 px card measures 1199.6-1199.99 px / 13.494-13.498 px/mm."""

    def reasons(self, long_px, density):
        f = clean()
        for p in f["photo_quality"]:
            p["card_long_side_px"] = long_px
            p["native_px_per_mm"] = density
        return [r for r in E.retake_reasons(f) if r in ("resolution", "native_density")]

    def test_true_1200_px_card_passes(self):
        self.assertEqual(self.reasons(1199.6, 13.494), [])
        self.assertEqual(self.reasons(1199.99, 13.498), [])

    def test_clearly_under_still_retakes(self):
        self.assertEqual(self.reasons(1199.4, 13.4916), ["resolution"])
        self.assertCountEqual(self.reasons(1100, 1100 / 88.9), ["resolution", "native_density"])

    def test_thresholds_and_copy(self):
        r = {x["id"]: x for x in RULES["retake_rules"]}
        self.assertEqual(r["resolution"]["threshold"], 1200)
        self.assertEqual(r["native_density"]["threshold"], 13.49)
        self.assertEqual(r["resolution"]["checked_date"], "2026-12-05")
        self.assertIn("Move closer so the card fills most of the frame", r["resolution"]["user_message"])

if __name__ == "__main__":
    for line in monotonic_warnings():
        print("WARN monotonic:", line)
    unittest.main()
