#!/usr/bin/env python3
"""Generates grade-rules.json (the rules-engine source of truth).

Edit the build_*.py parts, then run:  python3 build_rules.py && python3 test_grade_rules.py
Every threshold carries status (published|assumption), interpretation (false|true, 1:1 with status),
source_url and checked_date. Centering numbers copied verbatim from a grader page are 'published'.
Every mapping of grader prose onto TenCheck severity enums is 'assumption' (interpretation: true),
with the grader's own words kept in basis_quote.
"""
import json, os
from rules_common import D1, SEV
from rules_psa import psa
from rules_cgc import cgc
from rules_sgc import sgc
from rules_schema import FINDINGS, RETAKE, RETAKE_COPY, ALGORITHM, GLARE_OPENING, SLEEVE_BAND, ENCLOSED_VETO_FLOOR
from rules_precheck import CV_PRECHECKS

HERE = os.path.dirname(os.path.abspath(__file__))

def main():
    out = {
      "schema_version": "grade-rules/1.0.0",
      "generated_date": D1,
      "binding_rule": "It cannot absolutely cannot make up a score on its own it must use the actual data laid over their parameters to give a score period. (Alex, relayed by Chief of Staff)",
      "status_semantics": {"published": "copied from the grader's own page; interpretation:false",
                           "assumption": "TenCheck interpretation or design choice; interpretation:true"},
      "severity_order": SEV,
      "diamond_cut_order": FINDINGS["cut"]["diamond_cut"],
      "findings_schema": FINDINGS,
      "retake_rules": RETAKE,
      "retake_copy": RETAKE_COPY,
      "glare_opening": GLARE_OPENING,
      "sleeve_band": SLEEVE_BAND,
      "enclosed_veto_floor": ENCLOSED_VETO_FLOOR,
      "cv_prechecks": CV_PRECHECKS,
      "graders": {"psa": psa(), "cgc": cgc(), "sgc": sgc()},
      "algorithm": ALGORITHM,
      "disclaimer": "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    }
    with open(os.path.join(HERE, "grade-rules.json"), "w") as f:
        json.dump(out, f, indent=2, ensure_ascii=False); f.write("\n")
    print("wrote grade-rules.json")

if __name__ == "__main__":
    main()
