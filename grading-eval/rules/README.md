# rules/ — TenCheck grading rules engine source of truth

- `grade-rules.json`: the generated file the Engineer encodes (schema_version `grade-rules/1.0.0`). Don't hand-edit it.
- `grade-rules.md`: the human-readable version, with sources, assumptions, retake cutoffs and resolved questions.
- `build_rules.py` (plus `rules_common.py`, `rules_psa.py`, `rules_cgc.py`, `rules_sgc.py`, `rules_schema.py`): edit these, then rebuild.
- `rules_engine.py`: the deterministic reference engine (findings in, grade out).
- `test_grade_rules.py`: the validator and golden tests.
- `sources/`: saved public page text (PSA/CGC pages 2026-12-01; SGC scale page capture 2026-12-02).

```
python3 build_rules.py && python3 test_grade_rules.py -v
```
