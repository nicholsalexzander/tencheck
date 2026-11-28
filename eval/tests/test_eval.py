"""Unit tests for the TenCheck grading eval harness.

Uses a tiny fixture clearly labeled:
    SYNTHETIC TEST DATA – NOT REAL CARDS

These numbers prove the math. They are not accuracy and must never be
presented as TenCheck accuracy.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import eval as grading_eval  # noqa: E402


FIXTURES = Path(__file__).resolve().parent / "fixtures"
BANNER = "SYNTHETIC TEST DATA – NOT REAL CARDS"


class MidpointAndCoverageMath(unittest.TestCase):
    def test_midpoint(self):
        self.assertEqual(grading_eval.midpoint(8, 10), 9.0)
        self.assertEqual(grading_eval.midpoint(8, 9), 8.5)
        self.assertEqual(grading_eval.midpoint(9, 10), 9.5)
        self.assertEqual(grading_eval.midpoint(8, 8.5), 8.25)
        self.assertEqual(grading_eval.midpoint(7, 7), 7.0)

    def test_nearest_psa_step_ties_break_down(self):
        self.assertEqual(grading_eval.nearest_psa_step(9.0), 9)
        self.assertEqual(grading_eval.nearest_psa_step(9.5), 9)  # no PSA 9.5; tie → 9
        self.assertEqual(grading_eval.nearest_psa_step(8.25), 8)  # tie 8 vs 8.5 → 8
        self.assertEqual(grading_eval.nearest_psa_step(8.4), 8.5)
        self.assertEqual(grading_eval.nearest_psa_step(10), 10)
        self.assertEqual(grading_eval.nearest_psa_step(1), 1)


class SyntheticFixtureMath(unittest.TestCase):
    """Hand-checked expectations for tests/fixtures. NOT real cards."""

    @classmethod
    def setUpClass(cls):
        labels, excluded = grading_eval.load_labels(FIXTURES / "labels.csv")
        predictions = grading_eval.load_predictions(FIXTURES / "predictions.jsonl")
        cls.result = grading_eval.score(labels, predictions, excluded=excluded)
        cls.by_id = {row.card_id: row for row in cls.result.rows}

    def test_fixture_is_clearly_synthetic(self):
        self.assertTrue(self.result.synthetic)
        self.assertEqual(self.result.n, 6)
        self.assertTrue(all(row.synthetic for row in self.result.rows))
        report = grading_eval.render_report(self.result)
        self.assertIn(BANNER, report)
        self.assertIn("NOT AN ACCURACY NUMBER", report)
        self.assertIn("TOO SMALL FOR ANY PUBLIC CLAIM", report)

    def test_per_card_flags(self):
        # SYN-001: y=9, [8,10], mid=9 → exact, ±1, covered
        a = self.by_id["SYN-001"]
        self.assertEqual(a.midpoint, 9.0)
        self.assertTrue(a.exact)
        self.assertTrue(a.within_one)
        self.assertTrue(a.covered)
        self.assertFalse(a.reshoot_required)
        self.assertEqual(a.limiting_factor, "corners")

        # SYN-002: y=8, [9,10], mid=9.5 → not exact, |9.5-8|=1.5 so not ±1, not covered
        b = self.by_id["SYN-002"]
        self.assertEqual(b.midpoint, 9.5)
        self.assertFalse(b.exact)
        self.assertFalse(b.within_one)
        self.assertFalse(b.covered)
        self.assertEqual(b.limiting_factor, "centering")

        # SYN-003: y=10, [9,10], mid=9.5 → not exact, ±1, covered
        c = self.by_id["SYN-003"]
        self.assertEqual(c.midpoint, 9.5)
        self.assertFalse(c.exact)
        self.assertTrue(c.within_one)
        self.assertTrue(c.covered)
        self.assertEqual(c.limiting_factor, "surface")

        # SYN-004: y=7, [7,8], mid=7.5, reshoot
        d = self.by_id["SYN-004"]
        self.assertEqual(d.midpoint, 7.5)
        self.assertFalse(d.exact)
        self.assertTrue(d.within_one)
        self.assertTrue(d.covered)
        self.assertTrue(d.reshoot_required)
        self.assertEqual(d.limiting_factor, "edges")

        # SYN-005: y=8, [7,9], mid=8 → exact, ±1, covered
        e = self.by_id["SYN-005"]
        self.assertEqual(e.midpoint, 8.0)
        self.assertTrue(e.exact)
        self.assertTrue(e.within_one)
        self.assertTrue(e.covered)
        self.assertEqual(e.limiting_factor, "corners")

        # SYN-006: y=9, [8,8.5], mid=8.25 → not exact, ±1 (0.75), not covered
        f = self.by_id["SYN-006"]
        self.assertEqual(f.midpoint, 8.25)
        self.assertFalse(f.exact)
        self.assertTrue(f.within_one)
        self.assertFalse(f.covered)
        self.assertEqual(f.limiting_factor, "corners")

    def test_aggregate_counts(self):
        r = self.result
        self.assertEqual(r.exact_count, 2)
        self.assertEqual(r.within_one_count, 5)
        self.assertEqual(r.covered_count, 4)
        self.assertEqual(r.reshoot_count, 1)
        self.assertAlmostEqual(r.exact_rate, 2 / 6)
        self.assertAlmostEqual(r.within_one_rate, 5 / 6)
        self.assertAlmostEqual(r.coverage_rate, 4 / 6)
        self.assertAlmostEqual(r.reshoot_rate, 1 / 6)
        # Widths: 2, 1, 1, 1, 2, 0.5 → mean 7.5/6 = 1.25
        self.assertAlmostEqual(r.mean_range_width, 1.25)
        self.assertTrue(r.too_small)
        self.assertEqual(r.date_range, "2026-11-01 to 2026-11-20")

    def test_calibration_buckets(self):
        by_name = {b["bucket"]: b for b in self.result.calibration}
        # 0.55 → 0.50–0.59, coverage 1
        low = by_name["0.50–0.59"]
        self.assertEqual(low["n"], 1)
        self.assertAlmostEqual(low["mean_confidence"], 0.55)
        self.assertAlmostEqual(low["empirical_coverage"], 1.0)
        # 0.60 → 0.60–0.69, coverage 1
        mid = by_name["0.60–0.69"]
        self.assertEqual(mid["n"], 1)
        self.assertAlmostEqual(mid["mean_confidence"], 0.6)
        self.assertAlmostEqual(mid["empirical_coverage"], 1.0)
        # 0.70 → 0.70–0.79, coverage 0
        mid2 = by_name["0.70–0.79"]
        self.assertEqual(mid2["n"], 1)
        self.assertAlmostEqual(mid2["mean_confidence"], 0.7)
        self.assertAlmostEqual(mid2["empirical_coverage"], 0.0)
        # 0.80 and 0.85 → 0.80–0.89, mean p=0.825, coverage 1/2
        high = by_name["0.80–0.89"]
        self.assertEqual(high["n"], 2)
        self.assertAlmostEqual(high["mean_confidence"], 0.825)
        self.assertAlmostEqual(high["empirical_coverage"], 0.5)
        # 0.90 → 0.90–0.99, coverage 1
        top = by_name["0.90–0.99"]
        self.assertEqual(top["n"], 1)
        self.assertAlmostEqual(top["mean_confidence"], 0.9)
        self.assertAlmostEqual(top["empirical_coverage"], 1.0)
        empty = by_name["0.00–0.49"]
        self.assertEqual(empty["n"], 0)
        # ECE = (1/6)*|1-0.55| + (1/6)*|1-0.6| + (1/6)*|0-0.7|
        #      + (2/6)*|0.5-0.825| + (1/6)*|1-0.9|
        expected_ece = (
            (1 / 6) * abs(1 - 0.55)
            + (1 / 6) * abs(1 - 0.6)
            + (1 / 6) * abs(0 - 0.7)
            + (2 / 6) * abs(0.5 - 0.825)
            + (1 / 6) * abs(1 - 0.9)
        )
        self.assertAlmostEqual(self.result.ece, expected_ece)

    def test_limiting_factor_breakdown(self):
        by_f = {item["limiting_factor"]: item for item in self.result.limiting_breakdown}
        corners = by_f["corners"]  # SYN-001 exact+cov, SYN-005 exact+cov, SYN-006 miss both
        self.assertEqual(corners["n"], 3)
        self.assertEqual(corners["exact"], 2)
        self.assertEqual(corners["covered"], 2)
        self.assertEqual(corners["within_one"], 3)
        centering = by_f["centering"]
        self.assertEqual(centering["n"], 1)
        self.assertEqual(centering["exact"], 0)
        self.assertEqual(centering["covered"], 0)
        surface = by_f["surface"]
        self.assertEqual(surface["n"], 1)
        self.assertEqual(surface["exact"], 0)
        self.assertEqual(surface["covered"], 1)
        edges = by_f["edges"]
        self.assertEqual(edges["n"], 1)
        self.assertEqual(edges["exact"], 0)
        self.assertEqual(edges["covered"], 1)

    def test_confusion_matrix(self):
        # midpoints snapped: 9, 9, 9, 7.5, 8, 8
        # true/pred: (9,9), (8,9), (10,9), (7,7.5), (8,8), (9,8)
        c = self.result.confusion
        self.assertEqual(c[(9, 9)], 1)
        self.assertEqual(c[(8, 9)], 1)
        self.assertEqual(c[(10, 9)], 1)
        self.assertEqual(c[(7, 7.5)], 1)
        self.assertEqual(c[(8, 8)], 1)
        self.assertEqual(c[(9, 8)], 1)
        self.assertEqual(sum(c.values()), 6)


class EmptyLabelsReport(unittest.TestCase):
    def test_n_equals_zero_from_real_empty_labels(self):
        labels_path = ROOT / "data" / "labels.csv"
        labels, excluded = grading_eval.load_labels(labels_path)
        self.assertEqual(labels, [])
        self.assertEqual(excluded, [])
        result = grading_eval.score(labels, {}, excluded=excluded)
        self.assertEqual(result.n, 0)
        self.assertFalse(result.synthetic)
        self.assertTrue(result.too_small)
        self.assertIsNone(result.exact_rate)
        self.assertIsNone(result.coverage_rate)
        self.assertIsNone(result.ece)
        report = grading_eval.render_report(result)
        self.assertIn("**n = 0**", report)
        self.assertIn("TOO SMALL FOR ANY PUBLIC CLAIM", report)
        self.assertIn("**Data source:**", report)
        self.assertIn("**Date range:**", report)
        self.assertIn("n/a (n = 0)", report)
        self.assertNotIn(BANNER, report)
        # Must be a complete valid report, not an exception or stub
        self.assertIn("Exact match (midpoint)", report)
        self.assertIn("Range coverage", report)

    def test_cli_writes_n0_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "accuracy.md"
            result = grading_eval.run(ROOT / "data" / "labels.csv", None, out)
            self.assertEqual(result.n, 0)
            text = out.read_text(encoding="utf-8")
            self.assertIn("**n = 0**", text)
            self.assertIn("TOO SMALL FOR ANY PUBLIC CLAIM", text)
            self.assertTrue(text.startswith("# TenCheck grading accuracy report"))


class SchemaAndFilters(unittest.TestCase):
    def test_rubric_v0_field_names_are_accepted(self):
        pred = grading_eval.normalize_prediction(
            {
                "card_id": "tc999",
                "schema_version": "tencheck-grade-v0",
                "grade_range": {"low": 8, "high": 9},
                "confidence": 0.78,
                "limiting_attribute": "corners",
                "reshoot_required": False,
                "subgrades": {},
                "photo_quality": {"checks": [], "summary": "ok"},
            }
        )
        self.assertEqual(pred.low, 8)
        self.assertEqual(pred.high, 9)
        self.assertEqual(pred.confidence, 0.78)
        self.assertEqual(pred.limiting_factor, "corners")
        self.assertEqual(pred.model_version, "tencheck-grade-v0")

    def test_wrapped_prediction_is_accepted(self):
        pred = grading_eval.normalize_prediction(
            {
                "card_id": "tc998",
                "model_version": "wrap-1",
                "prediction": {
                    "grade": {"low": 7, "high": 8, "confidence": 0.6},
                    "reshoot_required": True,
                    "limiting_factor": "edges",
                    "subgrades": {},
                    "photo_quality": {},
                },
            }
        )
        self.assertEqual(pred.low, 7)
        self.assertTrue(pred.reshoot_required)
        self.assertEqual(pred.model_version, "wrap-1")

    def test_forbidden_source_rows_are_excluded(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.csv"
            path.write_text(
                "card_id,game,set,card_name,number,photo_date,raw_or_graded,"
                "psa_cert,psa_grade,grade_date,notes,consent_ownership\n"
                "bad1,pokemon,X,Y,1,2026-11-01,raw,,9,2026-11-02,,ebay\n"
                "ok1,pokemon,X,Y,2,2026-11-01,raw,,8,2026-11-02,,team-owned\n",
                encoding="utf-8",
            )
            labels, excluded = grading_eval.load_labels(path)
            self.assertEqual([lab.card_id for lab in labels], ["ok1"])
            self.assertEqual(len(excluded), 1)
            self.assertIn("bad1", excluded[0])
            self.assertIn("forbidden", excluded[0].lower())

    def test_unmatched_label_does_not_count_toward_n(self):
        labels = [
            grading_eval.Label(card_id="only-label", psa_grade=9, consent_ownership="team-owned", raw_or_graded="raw"),
        ]
        result = grading_eval.score(labels, {})
        self.assertEqual(result.n, 0)
        self.assertEqual(result.unmatched_labels, ["only-label"])
        report = grading_eval.render_report(result)
        self.assertIn("**n = 0**", report)
        self.assertIn("only-label", report)


class SyntheticReportMustNotLookOfficial(unittest.TestCase):
    def test_writing_a_fixture_report_keeps_the_banner(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "synthetic.md"
            result = grading_eval.run(
                FIXTURES / "labels.csv",
                FIXTURES / "predictions.jsonl",
                out,
            )
            text = out.read_text(encoding="utf-8")
            self.assertTrue(result.synthetic)
            self.assertTrue(text.startswith(f"# {BANNER}"))
            self.assertIn("NOT AN ACCURACY NUMBER", text)
            self.assertNotIn("# TenCheck grading accuracy report", text)


class MultiGraderCompat(unittest.TestCase):
    def _pred(self, card_id, low, high, confidence=0.8):
        return grading_eval.Prediction(
            card_id=card_id,
            low=low,
            high=high,
            confidence=confidence,
            reshoot_required=False,
            limiting_factor="none",
            model_version="unit-test",
            synthetic=True,
        )

    def test_missing_grader_column_defaults_to_psa(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.csv"
            path.write_text(
                "card_id,game,set,card_name,number,photo_date,raw_or_graded,"
                "psa_cert,psa_grade,grade_date,notes,consent_ownership\n"
                "c1,pokemon,X,Y,1,2026-11-01,raw,CERT1,9,2026-11-02,,team-owned\n",
                encoding="utf-8",
            )
            labels, excluded = grading_eval.load_labels(path)
            self.assertEqual(excluded, [])
            self.assertEqual(len(labels), 1)
            lab = labels[0]
            self.assertEqual(lab.grader, "PSA")
            self.assertEqual(lab.grade, 9)
            self.assertEqual(lab.psa_grade, 9)
            self.assertEqual(lab.cert, "CERT1")
            self.assertEqual(lab.psa_cert, "CERT1")

    def test_grader_cert_grade_columns_alias_psa_fields(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.csv"
            path.write_text(
                "card_id,game,set,card_name,number,photo_date,raw_or_graded,"
                "grader,cert,grade,grade_label,grade_date,notes,consent_ownership\n"
                "c1,pokemon,X,Y,1,2026-11-01,raw,CGC,CGC123,9.5,Mint+,2026-11-02,,"
                "team-owned\n",
                encoding="utf-8",
            )
            labels, excluded = grading_eval.load_labels(path)
            self.assertEqual(excluded, [])
            lab = labels[0]
            self.assertEqual(lab.grader, "CGC")
            self.assertEqual(lab.cert, "CGC123")
            self.assertEqual(lab.psa_cert, "CGC123")
            self.assertEqual(lab.grade, 9.5)
            self.assertEqual(lab.psa_grade, 9.5)
            self.assertEqual(lab.grade_label, "Mint+")

    def test_constructed_label_without_grader_is_psa(self):
        lab = grading_eval.Label(
            card_id="x",
            psa_grade=8,
            consent_ownership="team-owned",
            raw_or_graded="raw",
        )
        self.assertEqual(lab.grader, "PSA")
        self.assertEqual(lab.grade, 8)

    def test_normalize_grader_aliases(self):
        self.assertEqual(grading_eval.normalize_grader(""), "PSA")
        self.assertEqual(grading_eval.normalize_grader(None), "PSA")
        self.assertEqual(grading_eval.normalize_grader("psa"), "PSA")
        self.assertEqual(grading_eval.normalize_grader("cgc"), "CGC")
        self.assertEqual(grading_eval.normalize_grader("CSG"), "CGC")
        self.assertEqual(grading_eval.normalize_grader("sgc"), "SGC")

    def test_cgc_and_sgc_keep_9_5_psa_does_not(self):
        self.assertEqual(grading_eval.nearest_psa_step(9.5), 9)
        self.assertEqual(grading_eval.nearest_grade_step(9.5, "PSA"), 9)
        self.assertEqual(grading_eval.nearest_grade_step(9.5, "CGC"), 9.5)
        self.assertEqual(grading_eval.nearest_grade_step(9.5, "SGC"), 9.5)
        labels = [
            grading_eval.Label(
                card_id="cgc95",
                grader="CGC",
                grade=9.5,
                grade_label="Mint+",
                consent_ownership="team-owned",
                raw_or_graded="raw",
            )
        ]
        preds = {"cgc95": self._pred("cgc95", 9, 10)}
        result = grading_eval.score(labels, preds)
        self.assertEqual(result.n, 1)
        self.assertEqual(result.rows[0].predicted_step, 9.5)
        self.assertTrue(result.rows[0].exact)
        self.assertTrue(result.rows[0].covered)
        self.assertEqual(result.grader, "CGC")

    def test_accuracy_is_reported_per_grader_never_pooled(self):
        labels = [
            grading_eval.Label(
                card_id="psa-a",
                grader="PSA",
                psa_grade=9,
                consent_ownership="team-owned",
                raw_or_graded="raw",
            ),
            grading_eval.Label(
                card_id="psa-b",
                grader="PSA",
                psa_grade=8,
                consent_ownership="team-owned",
                raw_or_graded="raw",
            ),
            grading_eval.Label(
                card_id="cgc-a",
                grader="CGC",
                grade=10,
                grade_label="Gem Mint 10",
                consent_ownership="team-owned",
                raw_or_graded="raw",
            ),
            grading_eval.Label(
                card_id="cgc-b",
                grader="CGC",
                grade=9,
                consent_ownership="team-owned",
                raw_or_graded="raw",
            ),
        ]
        preds = {
            "psa-a": self._pred("psa-a", 9, 9),
            "psa-b": self._pred("psa-b", 8, 8),
            "cgc-a": self._pred("cgc-a", 8, 8),
            "cgc-b": self._pred("cgc-b", 8, 8),
        }
        result = grading_eval.score(labels, preds)
        self.assertEqual(result.n, 4)
        self.assertEqual(set(result.by_grader), {"PSA", "CGC"})
        self.assertEqual(result.by_grader["PSA"].n, 2)
        self.assertEqual(result.by_grader["CGC"].n, 2)
        self.assertEqual(result.by_grader["PSA"].exact_count, 2)
        self.assertEqual(result.by_grader["CGC"].exact_count, 0)
        self.assertTrue(result.by_grader["PSA"].too_small)
        self.assertTrue(result.by_grader["CGC"].too_small)
        report = grading_eval.render_report(result)
        self.assertIn("never pooled", report.lower())
        self.assertIn("## PSA", report)
        self.assertIn("## CGC", report)
        self.assertIn("**n = 2**", report)
        self.assertIn("unvalidated", report.lower())
        self.assertIn("2 / 2", report)
        self.assertIn("0 / 2", report)
        self.assertIn(grading_eval.DISCLAIMER, report)
        # The pooled 2/4 exact rate must not be the headline figure.
        self.assertNotIn("2 / 4 (50.0%)", report)
        self.assertIn("Pooled headline", report)


if __name__ == "__main__":
    unittest.main()
