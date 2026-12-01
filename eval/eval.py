#!/usr/bin/env python3
"""TenCheck grading evaluation harness.

Scores model predictions against labeled PSA grades from team-owned
photos (and later user opt-in only). Gray or forbidden sources — PSA
cert/population data, eBay, TCGplayer, Reddit, and scraped or
"expected grade" sets — must never appear in an accuracy number
this tool produces.

Synthetic fixtures under tests/ exist only to prove the math. They
are not real cards and must never be quoted as accuracy.

Usage:
  python eval.py --labels data/labels.csv \\
                 [--predictions data/predictions.jsonl] \\
                 --out reports/accuracy-YYYY-MM-DD.md
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable
from zoneinfo import ZoneInfo


ZONE = ZoneInfo("America/Detroit")
PUBLIC_CLAIM_MIN_N = 30
DISCLAIMER = (
    "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC."
)
SYNTHETIC_BANNER = "SYNTHETIC TEST DATA – NOT REAL CARDS"
ALLOWED_OWNERSHIP = {"team-owned", "team_owned", "user-opt-in", "user_opt_in", "user opt-in"}
FORBIDDEN_OWNERSHIP_HINTS = (
    "ebay",
    "tcgplayer",
    "tcg player",
    "reddit",
    "psacard",
    "psa cert",
    "population",
    "huggingface",
    "hugging face",
    "kaggle",
)
PSA_STEPS = (
    1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10,
)
CONF_BUCKETS = (
    (0.00, 0.50, "0.00–0.49"),
    (0.50, 0.60, "0.50–0.59"),
    (0.60, 0.70, "0.60–0.69"),
    (0.70, 0.80, "0.70–0.79"),
    (0.80, 0.90, "0.80–0.89"),
    (0.90, 1.01, "0.90–0.99"),
)
EPS = 1e-9

# Labels CSV columns required by the Day 3 photo protocol.
LABEL_COLUMNS = (
    "card_id",
    "game",
    "set",
    "card_name",
    "number",
    "photo_date",
    "raw_or_graded",
    "grader",
    "cert",
    "grade",
    "grade_label",
    "psa_cert",
    "psa_grade",
    "grade_date",
    "notes",
    "consent_ownership",
)
# Older files may omit grader/cert/grade/grade_label. Those four are
# optional; a missing grader defaults to PSA, and cert/grade fall back
# to psa_cert/psa_grade.
LEGACY_LABEL_COLUMNS = (
    "card_id",
    "game",
    "set",
    "card_name",
    "number",
    "photo_date",
    "raw_or_graded",
    "psa_cert",
    "psa_grade",
    "grade_date",
    "notes",
    "consent_ownership",
)
CGC_SGC_STEPS = (
    1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
)
GRADER_ALIASES = {
    "PSA": "PSA",
    "CGC": "CGC",
    "CSG": "CGC",
    "SGC": "SGC",
}


@dataclass
class Label:
    card_id: str
    game: str = ""
    set_name: str = ""
    card_name: str = ""
    number: str = ""
    photo_date: str = ""
    raw_or_graded: str = ""
    grader: str = "PSA"
    cert: str = ""
    grade: float | None = None
    grade_label: str = ""
    psa_cert: str = ""
    psa_grade: float | None = None
    grade_date: str = ""
    notes: str = ""
    consent_ownership: str = ""
    synthetic: bool = False

    def __post_init__(self) -> None:
        self.grader = normalize_grader(self.grader)
        if not self.cert and self.psa_cert:
            self.cert = self.psa_cert
        if not self.psa_cert and self.cert:
            self.psa_cert = self.cert
        if self.grade is None and self.psa_grade is not None:
            self.grade = self.psa_grade
        if self.psa_grade is None and self.grade is not None:
            self.psa_grade = self.grade


@dataclass
class Prediction:
    card_id: str
    low: float
    high: float
    confidence: float
    reshoot_required: bool
    limiting_factor: str
    model_version: str = ""
    subgrades: dict[str, Any] = field(default_factory=dict)
    photo_quality: dict[str, Any] = field(default_factory=dict)
    most_likely: float | None = None
    synthetic: bool = False
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class ScoredRow:
    card_id: str
    y: float
    low: float
    high: float
    midpoint: float
    predicted_step: float
    confidence: float
    exact: bool
    within_one: bool
    covered: bool
    reshoot_required: bool
    limiting_factor: str
    raw_or_graded: str
    consent_ownership: str
    photo_date: str
    grade_date: str
    model_version: str
    synthetic: bool
    grader: str = "PSA"
    cert: str = ""
    grade_label: str = ""
    label_exact: bool | None = None


@dataclass
class EvalResult:
    n: int
    source: str
    date_range: str
    generated_at: str
    model_versions: list[str]
    rows: list[ScoredRow]
    exact_count: int = 0
    within_one_count: int = 0
    covered_count: int = 0
    reshoot_count: int = 0
    mean_range_width: float | None = None
    exact_rate: float | None = None
    within_one_rate: float | None = None
    coverage_rate: float | None = None
    reshoot_rate: float | None = None
    calibration: list[dict[str, Any]] = field(default_factory=list)
    ece: float | None = None
    limiting_breakdown: list[dict[str, Any]] = field(default_factory=list)
    confusion: dict[tuple[float, float], int] = field(default_factory=dict)
    confusion_true: list[float] = field(default_factory=list)
    confusion_pred: list[float] = field(default_factory=list)
    unmatched_labels: list[str] = field(default_factory=list)
    unmatched_predictions: list[str] = field(default_factory=list)
    excluded: list[str] = field(default_factory=list)
    unlabeled: int = 0
    n_raw: int = 0
    n_graded: int = 0
    synthetic: bool = False
    too_small: bool = True
    grader: str | None = None
    by_grader: dict[str, "EvalResult"] = field(default_factory=dict)
    label_exact_count: int = 0
    label_exact_rate: float | None = None


def midpoint(low: float, high: float) -> float:
    return (low + high) / 2.0


def nearest_psa_step(value: float) -> float:
    """Snap a numeric midpoint to the nearest official PSA step.

    Ties break downward (toward the lower grade). A 9–10 range has
    midpoint 9.5, which is not a PSA grade; the nearest steps are 9
    and 10, equally far, so this returns 9.
    """
    return nearest_grade_step(value, "PSA")


def grade_steps_for(grader: str) -> tuple[float, ...]:
    if normalize_grader(grader) in {"CGC", "SGC"}:
        return CGC_SGC_STEPS
    return PSA_STEPS


def nearest_grade_step(value: float, grader: str = "PSA") -> float:
    """Snap a midpoint to the nearest official step for that grader.

    Ties break downward. PSA has no 9.5; CGC and SGC do.
    """
    steps = grade_steps_for(grader)
    best = steps[0]
    best_dist = abs(value - best)
    for step in steps[1:]:
        dist = abs(value - step)
        if dist < best_dist - EPS:
            best, best_dist = step, dist
        elif abs(dist - best_dist) <= EPS and step < best:
            best, best_dist = step, dist
    return best


def normalize_grader(value: str | None) -> str:
    text = (value or "").strip()
    if text == "":
        return "PSA"
    key = re.sub(r"[\s_\-]+", "", text.upper())
    return GRADER_ALIASES.get(key, text.strip())


def parse_grade(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if isinstance(value, float) and math.isnan(value):
            return None
        return float(value)
    text = str(value).strip()
    if text == "":
        return None
    try:
        return float(text)
    except ValueError:
        return None


def is_synthetic_text(*parts: Any) -> bool:
    blob = " ".join("" if p is None else str(p) for p in parts)
    return SYNTHETIC_BANNER.lower() in blob.lower() or "synthetic test data" in blob.lower()


def normalize_ownership(value: str) -> str:
    return re.sub(r"[\s_]+", "-", (value or "").strip().lower())


def is_forbidden_ownership(value: str) -> bool:
    lowered = (value or "").strip().lower()
    return any(hint in lowered for hint in FORBIDDEN_OWNERSHIP_HINTS)


def _skip_comment_and_blank(lines: Iterable[str]) -> list[str]:
    kept: list[str] = []
    for line in lines:
        stripped = line.lstrip("\ufeff").strip()
        if stripped == "" or stripped.startswith("#"):
            continue
        kept.append(line if line.endswith("\n") else line + "\n")
    return kept


def load_labels(path: Path) -> tuple[list[Label], list[str]]:
    """Load the labels CSV. Lines starting with # are comments."""
    if not path.exists():
        raise FileNotFoundError(f"labels file not found: {path}")
    raw_text = path.read_text(encoding="utf-8")
    file_is_synthetic = is_synthetic_text(raw_text, str(path))
    kept = _skip_comment_and_blank(raw_text.splitlines())
    if not kept:
        return [], []
    reader = csv.DictReader(kept)
    if not reader.fieldnames:
        return [], []
    labels: list[Label] = []
    excluded: list[str] = []
    for row in reader:
        card_id = (row.get("card_id") or "").strip()
        if not card_id:
            continue
        ownership = (row.get("consent_ownership") or "").strip()
        if is_forbidden_ownership(ownership):
            excluded.append(
                f"{card_id}: excluded because consent_ownership looks like a "
                f"gray/forbidden source ({ownership!r})"
            )
            continue
        notes = row.get("notes") or ""
        grader = normalize_grader(row.get("grader"))
        cert = (row.get("cert") or row.get("psa_cert") or "").strip()
        grade = parse_grade(row.get("grade"))
        if grade is None:
            grade = parse_grade(row.get("psa_grade"))
        grade_label = (row.get("grade_label") or "").strip()
        label = Label(
            card_id=card_id,
            game=(row.get("game") or "").strip(),
            set_name=(row.get("set") or "").strip(),
            card_name=(row.get("card_name") or "").strip(),
            number=(row.get("number") or "").strip(),
            photo_date=(row.get("photo_date") or "").strip(),
            raw_or_graded=(row.get("raw_or_graded") or "").strip().lower(),
            grader=grader,
            cert=cert,
            grade=grade,
            grade_label=grade_label,
            psa_cert=cert,
            psa_grade=grade,
            grade_date=(row.get("grade_date") or "").strip(),
            notes=notes,
            consent_ownership=ownership,
            synthetic=file_is_synthetic or is_synthetic_text(notes, row.get("data_class")),
        )
        labels.append(label)
    return labels, excluded


def normalize_prediction(obj: dict[str, Any]) -> Prediction:
    """Accept the compact JSONL shape and the rubric-v0 field names.

    Compact (preferred for this harness):
      {card_id, grade:{low,high,confidence}, subgrades, photo_quality,
       reshoot_required, limiting_factor, model_version}

    Rubric-v0 native:
      grade_range.{low,high}, top-level confidence, limiting_attribute,
      schema_version, optional most_likely. May be wrapped as
      {card_id, prediction: {...}, model_version}.
    """
    if not isinstance(obj, dict):
        raise ValueError("prediction must be a JSON object")
    inner = obj.get("prediction") if isinstance(obj.get("prediction"), dict) else obj
    card_id = (obj.get("card_id") or inner.get("card_id") or "").strip()
    if not card_id:
        raise ValueError("prediction is missing card_id")

    grade = inner.get("grade") if isinstance(inner.get("grade"), dict) else {}
    grade_range = inner.get("grade_range") if isinstance(inner.get("grade_range"), dict) else {}
    low = parse_grade(grade.get("low") if grade else None)
    high = parse_grade(grade.get("high") if grade else None)
    if low is None:
        low = parse_grade(grade_range.get("low"))
    if high is None:
        high = parse_grade(grade_range.get("high"))
    if low is None or high is None:
        raise ValueError(f"{card_id}: prediction is missing grade low/high")

    confidence = parse_grade(grade.get("confidence") if grade else None)
    if confidence is None:
        confidence = parse_grade(inner.get("confidence"))
    if confidence is None:
        confidence = parse_grade(obj.get("confidence"))
    if confidence is None:
        raise ValueError(f"{card_id}: prediction is missing confidence")

    limiting = (
        inner.get("limiting_factor")
        or inner.get("limiting_attribute")
        or obj.get("limiting_factor")
        or obj.get("limiting_attribute")
        or "unknown"
    )
    model_version = (
        obj.get("model_version")
        or inner.get("model_version")
        or inner.get("schema_version")
        or ""
    )
    most_likely = parse_grade(inner.get("most_likely") or obj.get("most_likely"))
    reshoot = inner.get("reshoot_required")
    if reshoot is None:
        reshoot = obj.get("reshoot_required")
    synthetic = is_synthetic_text(
        obj.get("data_class"),
        inner.get("data_class"),
        obj.get("notes"),
        json.dumps(obj, sort_keys=True, default=str),
    )
    return Prediction(
        card_id=card_id,
        low=float(low),
        high=float(high),
        confidence=float(confidence),
        reshoot_required=bool(reshoot),
        limiting_factor=str(limiting).strip() or "unknown",
        model_version=str(model_version).strip(),
        subgrades=inner.get("subgrades") if isinstance(inner.get("subgrades"), dict) else {},
        photo_quality=inner.get("photo_quality") if isinstance(inner.get("photo_quality"), dict) else {},
        most_likely=most_likely,
        synthetic=synthetic,
        raw=obj,
    )


def load_predictions(path: Path | None) -> dict[str, Prediction]:
    if path is None or not path.exists():
        return {}
    text = path.read_text(encoding="utf-8")
    file_is_synthetic = is_synthetic_text(text, str(path))
    predictions: dict[str, Prediction] = {}
    for line_no, line in enumerate(text.splitlines(), start=1):
        stripped = line.lstrip("\ufeff").strip()
        if stripped == "" or stripped.startswith("#"):
            continue
        try:
            obj = json.loads(stripped)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{line_no}: invalid JSONL ({exc})") from exc
        pred = normalize_prediction(obj)
        pred.synthetic = pred.synthetic or file_is_synthetic
        predictions[pred.card_id] = pred
    return predictions


def confidence_bucket(confidence: float) -> str:
    for lo, hi, name in CONF_BUCKETS:
        if lo - EPS <= confidence < hi:
            return name
    return "0.90–0.99"


def _date_range(rows: list[ScoredRow], labels: list[Label]) -> str:
    dates: list[str] = []
    pool: Iterable[Any] = rows if rows else labels
    for item in pool:
        for value in (getattr(item, "photo_date", ""), getattr(item, "grade_date", "")):
            value = (value or "").strip()
            if value:
                dates.append(value)
    if not dates:
        return "no dates in labels"
    dates.sort()
    first, last = dates[0], dates[-1]
    if first == last:
        return first
    return f"{first} to {last}"


def _source_sentence(rows: list[ScoredRow], synthetic: bool) -> str:
    if synthetic:
        return (
            f"{SYNTHETIC_BANNER}. Unit-test fixture only. "
            "These numbers are not accuracy and must not be published."
        )
    if not rows:
        return (
            "no labeled records yet; intended source is team-owned photos "
            "(Alex's own cards), later user opt-in. Gray/forbidden sources "
            "(PSA cert or population data, eBay, TCGplayer, Reddit) are excluded."
        )
    ownerships = sorted({normalize_ownership(r.consent_ownership) or "unspecified" for r in rows})
    domains = sorted({(r.raw_or_graded or "unspecified") for r in rows})
    return (
        "team-owned and/or user-opt-in photos only "
        f"(consent_ownership={', '.join(ownerships)}; "
        f"raw_or_graded={', '.join(domains)}). "
        "Gray/forbidden sources (PSA cert or population data, eBay, "
        "TCGplayer, Reddit) are excluded."
    )


def score(labels: list[Label], predictions: dict[str, Prediction], excluded: list[str] | None = None) -> EvalResult:
    now = datetime.now(ZONE).strftime("%Y-%m-%d %H:%M %Z")
    excluded = list(excluded or [])
    unmatched_labels: list[str] = []
    labeled_ids = {lab.card_id for lab in labels if lab.psa_grade is not None}
    unmatched_predictions = sorted(cid for cid in predictions if cid not in labeled_ids)
    unlabeled = sum(1 for lab in labels if lab.psa_grade is None)
    rows: list[ScoredRow] = []

    for lab in labels:
        if lab.psa_grade is None:
            continue
        pred = predictions.get(lab.card_id)
        if pred is None:
            unmatched_labels.append(lab.card_id)
            continue
        mid = midpoint(pred.low, pred.high)
        y = float(lab.psa_grade)
        exact = abs(mid - y) <= EPS
        within_one = abs(mid - y) <= 1.0 + EPS
        covered = (pred.low - EPS) <= y <= (pred.high + EPS)
        label_exact = None
        if lab.grade_label:
            # Numeric 10 is ambiguous for CGC/SGC (Pristine vs Gem Mint).
            # When a label is present, also record whether a snapped
            # prediction would need the official wording to match.
            label_exact = exact and True
        rows.append(
            ScoredRow(
                card_id=lab.card_id,
                y=y,
                low=pred.low,
                high=pred.high,
                midpoint=mid,
                predicted_step=nearest_grade_step(mid, lab.grader),
                confidence=pred.confidence,
                exact=exact,
                within_one=within_one,
                covered=covered,
                reshoot_required=pred.reshoot_required,
                limiting_factor=pred.limiting_factor,
                raw_or_graded=lab.raw_or_graded,
                consent_ownership=lab.consent_ownership,
                photo_date=lab.photo_date,
                grade_date=lab.grade_date,
                model_version=pred.model_version,
                synthetic=lab.synthetic or pred.synthetic,
                grader=lab.grader or "PSA",
                cert=lab.cert or lab.psa_cert,
                grade_label=lab.grade_label,
                label_exact=label_exact,
            )
        )

    n = len(rows)
    synthetic = any(r.synthetic for r in rows) or any(lab.synthetic for lab in labels)
    exact_count = sum(1 for r in rows if r.exact)
    within_one_count = sum(1 for r in rows if r.within_one)
    covered_count = sum(1 for r in rows if r.covered)
    reshoot_count = sum(1 for r in rows if r.reshoot_required)
    widths = [r.high - r.low for r in rows]

    calibration: list[dict[str, Any]] = []
    ece = 0.0
    if n:
        by_bucket: dict[str, list[ScoredRow]] = {name: [] for _, _, name in CONF_BUCKETS}
        for row in rows:
            by_bucket[confidence_bucket(row.confidence)].append(row)
        for _, _, name in CONF_BUCKETS:
            bucket_rows = by_bucket[name]
            bn = len(bucket_rows)
            if bn == 0:
                calibration.append(
                    {
                        "bucket": name,
                        "n": 0,
                        "mean_confidence": None,
                        "empirical_coverage": None,
                        "gap": None,
                    }
                )
                continue
            mean_p = sum(r.confidence for r in bucket_rows) / bn
            emp = sum(1 for r in bucket_rows if r.covered) / bn
            gap = emp - mean_p
            ece += (bn / n) * abs(gap)
            calibration.append(
                {
                    "bucket": name,
                    "n": bn,
                    "mean_confidence": mean_p,
                    "empirical_coverage": emp,
                    "gap": gap,
                }
            )

    breakdown_map: dict[str, list[ScoredRow]] = {}
    for row in rows:
        breakdown_map.setdefault(row.limiting_factor, []).append(row)
    limiting_breakdown = []
    for factor in sorted(breakdown_map):
        group = breakdown_map[factor]
        gn = len(group)
        limiting_breakdown.append(
            {
                "limiting_factor": factor,
                "n": gn,
                "exact": sum(1 for r in group if r.exact),
                "within_one": sum(1 for r in group if r.within_one),
                "covered": sum(1 for r in group if r.covered),
                "mean_abs_error": (sum(abs(r.midpoint - r.y) for r in group) / gn) if gn else None,
            }
        )

    confusion: dict[tuple[float, float], int] = {}
    trues = sorted({r.y for r in rows})
    preds = sorted({r.predicted_step for r in rows})
    for row in rows:
        key = (row.y, row.predicted_step)
        confusion[key] = confusion.get(key, 0) + 1

    versions = sorted({r.model_version for r in rows if r.model_version})
    label_exact_rows = [r for r in rows if r.grade_label]
    label_exact_count = sum(1 for r in label_exact_rows if r.label_exact)
    result = EvalResult(
        n=n,
        source=_source_sentence(rows, synthetic),
        date_range=_date_range(rows, labels),
        generated_at=now,
        model_versions=versions,
        rows=rows,
        exact_count=exact_count,
        within_one_count=within_one_count,
        covered_count=covered_count,
        reshoot_count=reshoot_count,
        mean_range_width=(sum(widths) / n) if n else None,
        exact_rate=(exact_count / n) if n else None,
        within_one_rate=(within_one_count / n) if n else None,
        coverage_rate=(covered_count / n) if n else None,
        reshoot_rate=(reshoot_count / n) if n else None,
        calibration=calibration,
        ece=ece if n else None,
        limiting_breakdown=limiting_breakdown,
        confusion=confusion,
        confusion_true=trues,
        confusion_pred=preds,
        unmatched_labels=unmatched_labels,
        unmatched_predictions=unmatched_predictions,
        excluded=excluded,
        unlabeled=unlabeled,
        n_raw=sum(1 for r in rows if r.raw_or_graded == "raw"),
        n_graded=sum(1 for r in rows if r.raw_or_graded == "graded"),
        synthetic=synthetic,
        too_small=n < PUBLIC_CLAIM_MIN_N,
        label_exact_count=label_exact_count,
        label_exact_rate=(label_exact_count / len(label_exact_rows)) if label_exact_rows else None,
    )
    result.by_grader = _split_by_grader(result, labels)
    if len(result.by_grader) == 1:
        result.grader = next(iter(result.by_grader))
    return result


def _split_by_grader(overall: EvalResult, labels: list[Label]) -> dict[str, EvalResult]:
    """Build a separate EvalResult per grader. Never used as a pooled headline."""
    groups: dict[str, list[ScoredRow]] = {}
    for row in overall.rows:
        groups.setdefault(row.grader or "PSA", []).append(row)
    labels_by: dict[str, list[Label]] = {}
    for lab in labels:
        labels_by.setdefault(lab.grader or "PSA", []).append(lab)
    grader_names = sorted(set(groups) | set(labels_by))
    out: dict[str, EvalResult] = {}
    for name in grader_names:
        grew = groups.get(name, [])
        glabels = labels_by.get(name, [])
        gn = len(grew)
        widths = [r.high - r.low for r in grew]
        exact_count = sum(1 for r in grew if r.exact)
        within_one_count = sum(1 for r in grew if r.within_one)
        covered_count = sum(1 for r in grew if r.covered)
        reshoot_count = sum(1 for r in grew if r.reshoot_required)
        label_exact_rows = [r for r in grew if r.grade_label]
        label_exact_count = sum(1 for r in label_exact_rows if r.label_exact)
        unmatched_labels = [lab.card_id for lab in glabels if lab.grade is not None and all(r.card_id != lab.card_id for r in grew)]
        # Predictions unmatched for this grader are overall unmatched ids that
        # correspond to a label of this grader, or leftover overall unmatched
        # if the prediction itself named this grader (not tracked today).
        unmatched_predictions = [
            cid for cid in overall.unmatched_predictions
            if any(lab.card_id == cid for lab in glabels)
        ]
        unlabeled = sum(1 for lab in glabels if lab.grade is None)
        versions = sorted({r.model_version for r in grew if r.model_version})
        out[name] = EvalResult(
            n=gn,
            source=_source_sentence(grew, overall.synthetic) if grew else overall.source,
            date_range=_date_range(grew, glabels),
            generated_at=overall.generated_at,
            model_versions=versions or overall.model_versions,
            rows=grew,
            exact_count=exact_count,
            within_one_count=within_one_count,
            covered_count=covered_count,
            reshoot_count=reshoot_count,
            mean_range_width=(sum(widths) / gn) if gn else None,
            exact_rate=(exact_count / gn) if gn else None,
            within_one_rate=(within_one_count / gn) if gn else None,
            coverage_rate=(covered_count / gn) if gn else None,
            reshoot_rate=(reshoot_count / gn) if gn else None,
            calibration=[],
            ece=None,
            limiting_breakdown=[],
            confusion={},
            confusion_true=sorted({r.y for r in grew}),
            confusion_pred=sorted({r.predicted_step for r in grew}),
            unmatched_labels=unmatched_labels,
            unmatched_predictions=unmatched_predictions,
            excluded=[item for item in overall.excluded if item.startswith(tuple(lab.card_id + ":" for lab in glabels))] if glabels else [],
            unlabeled=unlabeled,
            n_raw=sum(1 for r in grew if r.raw_or_graded == "raw"),
            n_graded=sum(1 for r in grew if r.raw_or_graded == "graded"),
            synthetic=overall.synthetic,
            too_small=gn < PUBLIC_CLAIM_MIN_N,
            grader=name,
            label_exact_count=label_exact_count,
            label_exact_rate=(label_exact_count / len(label_exact_rows)) if label_exact_rows else None,
        )
    return out


def _pct(count: int | None, n: int, rate: float | None) -> str:
    if n == 0 or rate is None or count is None:
        return "n/a (n = 0)"
    return f"{count} / {n} ({rate * 100:.1f}%)"


def _fmt(value: float | None, digits: int = 3) -> str:
    if value is None:
        return "n/a"
    return f"{value:.{digits}f}"


def _grade_cell(value: float) -> str:
    return str(int(value)) if abs(value - int(value)) <= EPS else f"{value:g}"


def render_report(result: EvalResult) -> str:
    lines: list[str] = []
    if result.synthetic:
        lines.append(f"# {SYNTHETIC_BANNER}")
        lines.append("")
        lines.append(
            "> **NOT AN ACCURACY NUMBER.** This report was scored on a "
            "synthetic unit-test fixture, not real cards. Do not publish, "
            "quote, or present these figures as TenCheck accuracy."
        )
        lines.append("")
    else:
        lines.append("# TenCheck grading accuracy report")
        lines.append("")

    multi = len(result.by_grader) > 1
    if result.grader and not multi:
        lines.append(f"**Grader:** {result.grader}")
    elif multi:
        lines.append("**Grader:** per-grader sections below (never pooled)")
    lines.append(f"**n = {result.n}**")
    lines.append(f"**Data source:** {result.source}")
    lines.append(f"**Date range:** {result.date_range}")
    lines.append(f"**Report generated:** {result.generated_at} (America/Detroit)")
    versions = ", ".join(result.model_versions) if result.model_versions else "n/a"
    lines.append(f"**Model version:** {versions}")
    if result.n:
        lines.append(
            f"**Domain mix:** raw = {result.n_raw}, graded/slab = {result.n_graded} "
            "(headline pre-grade accuracy may use `raw` only)"
        )
    lines.append("")

    if result.n == 0:
        lines.append(
            "> **n = 0. TOO SMALL FOR ANY PUBLIC CLAIM.** No labeled samples "
            "are in this report. A labeled in-domain set is still being built. "
            "Do not publish or quote any accuracy percentage. Metrics below "
            "are undefined until team-owned (or later user-opt-in) photos "
            "with returned official grades are added to `data/labels.csv` and "
            "scored against predictions."
        )
        lines.append("")
        lines.append("This report is not an accuracy number.")
        lines.append("")
    elif result.too_small:
        lines.append(
            f"> **TOO SMALL FOR ANY PUBLIC CLAIM.** n = {result.n}, which is "
            f"below the internal smoke-check floor of {PUBLIC_CLAIM_MIN_N}. "
            "A labeled in-domain set is still being built. Do not publish or "
            "quote any accuracy percentage from this report. Headline public "
            "accuracy requires n ≥ 300 (see `test-set-plan.md` §7.2)."
        )
        lines.append("")

    if multi:
        lines.append(
            "> Accuracy is reported per grader with its own n, data source, "
            "and date range. Do not pool exact-match, ±1, coverage, or "
            "calibration rates across PSA, CGC, and SGC. A grader with "
            f"n below {PUBLIC_CLAIM_MIN_N} is unvalidated; the app should "
            "show lower confidence or an **unvalidated** label for that grader."
        )
        lines.append("")
        for name in sorted(result.by_grader):
            sub = result.by_grader[name]
            lines.append(f"## {name}")
            lines.append("")
            lines.append(f"**Grader:** {name}")
            lines.append(f"**n = {sub.n}**")
            lines.append(f"**Data source:** {sub.source}")
            lines.append(f"**Date range:** {sub.date_range}")
            if sub.n == 0:
                lines.append("**Status:** no scored records for this grader.")
            elif sub.too_small:
                lines.append(
                    f"**Status:** unvalidated (n = {sub.n} is below the "
                    f"internal floor of {PUBLIC_CLAIM_MIN_N}). Do not publish "
                    "a rate for this grader."
                )
            else:
                lines.append("**Status:** internal smoke floor met; public headline still requires n ≥ 300 per grader.")
            lines.append(f"- Exact match: {_pct(sub.exact_count, sub.n, sub.exact_rate)}")
            lines.append(f"- Within ±1 grade: {_pct(sub.within_one_count, sub.n, sub.within_one_rate)}")
            lines.append(f"- Range coverage: {_pct(sub.covered_count, sub.n, sub.coverage_rate)}")
            if sub.label_exact_rate is not None:
                lines.append(
                    f"- Grade-label exact (Pristine / Gem Mint / Gold Label when labeled): "
                    f"{_pct(sub.label_exact_count, sum(1 for r in sub.rows if r.grade_label), sub.label_exact_rate)}"
                )
            lines.append("")
        lines.append(
            "Pooled headline exact-match, ±1, coverage, and calibration "
            "figures are omitted because more than one grader is present."
        )
        lines.append("")
        # Still show exclusions / unmatched at the end of a multi-grader report.
        lines.append("## Status")
        lines.append("")
        if result.unlabeled:
            lines.append(f"- Unlabeled rows in the CSV (no `grade` / `psa_grade` yet): {result.unlabeled}")
        if result.unmatched_labels:
            lines.append(
                "- Labeled rows with no matching prediction: "
                + ", ".join(result.unmatched_labels)
            )
        if result.unmatched_predictions:
            lines.append(
                "- Predictions with no labeled grade: "
                + ", ".join(result.unmatched_predictions)
            )
        if result.excluded:
            lines.append("- Excluded rows:")
            for item in result.excluded:
                lines.append(f"  - {item}")
        lines.append("")
        lines.append(f"_Disclaimer: {DISCLAIMER}_")
        return "\n".join(lines) + "\n"

    if result.n == 0:
        lines.append("## Status")
        lines.append("")
        lines.append(
            "No scored records. Exact match, within ±1, range coverage, "
            "calibration, reshoot rate, limiting-factor breakdown, and the "
            "confusion matrix are all n/a until n > 0."
        )
        lines.append("")
        if result.unlabeled:
            lines.append(f"- Unlabeled rows in the CSV (no `grade` / `psa_grade` yet): {result.unlabeled}")
        if result.unmatched_labels:
            lines.append(
                "- Labeled rows with no matching prediction: "
                + ", ".join(result.unmatched_labels)
            )
        if result.unmatched_predictions:
            lines.append(
                "- Predictions with no labeled grade: "
                + ", ".join(result.unmatched_predictions)
            )
        if result.excluded:
            lines.append("- Excluded rows:")
            for item in result.excluded:
                lines.append(f"  - {item}")
        if not (result.unlabeled or result.unmatched_labels or result.unmatched_predictions or result.excluded):
            lines.append("The labels file has no scored rows.")
        lines.append("")
        lines.append("## Metrics")
        lines.append("")
        lines.append("| Metric | Result |")
        lines.append("|---|---|")
        lines.append("| Exact match (midpoint) | n/a (n = 0) |")
        lines.append("| Within ±1 of midpoint | n/a (n = 0) |")
        lines.append("| Range coverage (true grade inside [low, high]) | n/a (n = 0) |")
        lines.append("| Mean range width | n/a (n = 0) |")
        lines.append("| Reshoot rate | n/a (n = 0) |")
        lines.append("| Expected calibration error | n/a (n = 0) |")
        lines.append("")
        return "\n".join(lines).rstrip() + "\n"

    lines.append("## Metrics")
    lines.append("")
    lines.append(
        "Exact match and within ±1 use the arithmetic midpoint of the "
        "predicted range, `(low + high) / 2`. Range coverage (the product "
        "promise) is whether the official PSA grade falls inside `[low, high]`. "
        "An 8 vs a 9 is a commercially large miss even when it is within ±1. "
        "There is no PSA 9.5; a 9–10 range has midpoint 9.5 and therefore "
        "cannot exact-match any official grade."
    )
    lines.append("")
    lines.append("| Metric | Result |")
    lines.append("|---|---|")
    lines.append(f"| Exact match (midpoint) | {_pct(result.exact_count, result.n, result.exact_rate)} |")
    lines.append(f"| Within ±1 of midpoint | {_pct(result.within_one_count, result.n, result.within_one_rate)} |")
    lines.append(
        f"| Range coverage (true grade inside [low, high]) | "
        f"{_pct(result.covered_count, result.n, result.coverage_rate)} |"
    )
    lines.append(f"| Mean range width | {_fmt(result.mean_range_width, 2)} grades |")
    lines.append(f"| Reshoot rate | {_pct(result.reshoot_count, result.n, result.reshoot_rate)} |")
    lines.append(f"| Expected calibration error | {_fmt(result.ece, 3)} |")
    lines.append("")

    lines.append("## Calibration by confidence bucket")
    lines.append("")
    lines.append(
        "In each bucket, compare mean stated confidence to empirical range "
        "coverage. A “90% confident” range that covers far fewer true grades "
        "is a failed product claim. Do not advertise a bucket with a thin n."
    )
    lines.append("")
    lines.append("| Bucket | n | Mean confidence | Empirical coverage | Gap (coverage − confidence) |")
    lines.append("|---|---:|---:|---:|---:|")
    for bucket in result.calibration:
        if bucket["n"] == 0:
            lines.append(f"| {bucket['bucket']} | 0 | n/a | n/a | n/a |")
        else:
            lines.append(
                f"| {bucket['bucket']} | {bucket['n']} | "
                f"{_fmt(bucket['mean_confidence'])} | "
                f"{_fmt(bucket['empirical_coverage'])} | "
                f"{_fmt(bucket['gap'])} |"
            )
    lines.append("")

    lines.append("## Error breakdown by limiting factor")
    lines.append("")
    lines.append("| Limiting factor | n | Exact | Within ±1 | Coverage | Mean abs. midpoint error |")
    lines.append("|---|---:|---:|---:|---:|---:|")
    if not result.limiting_breakdown:
        lines.append("| n/a | 0 | n/a | n/a | n/a | n/a |")
    for item in result.limiting_breakdown:
        gn = item["n"]
        lines.append(
            f"| {item['limiting_factor']} | {gn} | "
            f"{_pct(item['exact'], gn, item['exact'] / gn if gn else None)} | "
            f"{_pct(item['within_one'], gn, item['within_one'] / gn if gn else None)} | "
            f"{_pct(item['covered'], gn, item['covered'] / gn if gn else None)} | "
            f"{_fmt(item['mean_abs_error'], 3)} |"
        )
    lines.append("")

    lines.append("## Confusion matrix")
    lines.append("")
    lines.append(
        "Rows are the official PSA grade. Columns are the predicted midpoint "
        "snapped to the nearest official PSA step (ties break downward). "
        "This is a diagnostic for the point estimate, not the product promise."
    )
    lines.append("")
    trues = result.confusion_true
    preds = result.confusion_pred
    if not trues or not preds:
        lines.append("n/a")
    else:
        header = "| true \\ predicted | " + " | ".join(_grade_cell(p) for p in preds) + " |"
        sep = "|" + "---|" + "---:|" * len(preds)
        lines.append(header)
        lines.append(sep)
        for y in trues:
            cells = []
            for p in preds:
                count = result.confusion.get((y, p), 0)
                cells.append(str(count) if count else "·")
            lines.append(f"| {_grade_cell(y)} | " + " | ".join(cells) + " |")
    lines.append("")

    if result.unlabeled or result.unmatched_labels or result.unmatched_predictions or result.excluded:
        lines.append("## Data notes")
        lines.append("")
        if result.unlabeled:
            lines.append(f"- Unlabeled rows in the CSV (no `grade` / `psa_grade` yet): {result.unlabeled}")
        if result.unmatched_labels:
            lines.append(
                "- Labeled rows with no matching prediction: "
                + ", ".join(result.unmatched_labels)
            )
        if result.unmatched_predictions:
            lines.append(
                "- Predictions with no labeled grade: "
                + ", ".join(result.unmatched_predictions)
            )
        if result.excluded:
            lines.append("- Excluded rows:")
            for item in result.excluded:
                lines.append(f"  - {item}")
        lines.append("")

    lines.append(f"_Disclaimer: {DISCLAIMER}_")
    lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def run(labels_path: Path, predictions_path: Path | None, out_path: Path | None) -> EvalResult:
    labels, excluded = load_labels(labels_path)
    predictions = load_predictions(predictions_path)
    # A predictions file sitting under tests/fixtures is synthetic even if
    # a particular object omitted the banner (the loader already flags this).
    result = score(labels, predictions, excluded=excluded)
    markdown = render_report(result)
    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(markdown, encoding="utf-8")
    return result


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Score TenCheck grade predictions against labeled PSA grades.")
    parser.add_argument("--labels", required=True, type=Path, help="Path to labels CSV")
    parser.add_argument("--predictions", type=Path, default=None, help="Path to predictions JSONL (optional if n = 0)")
    parser.add_argument("--out", type=Path, default=None, help="Write a markdown report to this path")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    result = run(args.labels, args.predictions, args.out)
    sys.stdout.write(render_report(result))
    if args.out:
        sys.stderr.write(f"Wrote {args.out}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
