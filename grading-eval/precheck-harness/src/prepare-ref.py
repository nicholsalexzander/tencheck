#!/usr/bin/env python3
"""Copy a fetched refs/<sha> tree into work/<sha> and rewrite @tencheck/shared imports."""
from __future__ import annotations
import shutil, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
REL_FROM_CV = "../../../../../../shared.ts"


def prepare(ref: str) -> Path:
    src = HERE / "refs" / ref
    if not src.exists():
        raise SystemExit(
            f"No fetched tree at {src}. Place the read-only snapshot of "
            "apps/web/src/server/grading/cv and packages/shared/src/grading there first."
        )
    dst = HERE / "work" / ref
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst, symlinks=True)
    shim = dst / "shared.ts"
    shim.write_text(
        "export * from \"./packages/shared/src/grading/cv-prechecks.ts\";\n"
        "export * from \"./packages/shared/src/grading/grade-rules.ts\";\n"
        "export * from \"./packages/shared/src/grading/findings.ts\";\n"
    )
    cv = dst / "apps/web/src/server/grading/cv"
    for p in cv.glob("*.ts"):
        t = p.read_text()
        if '@tencheck/shared' not in t:
            continue
        t = t.replace('from "@tencheck/shared"', f'from "{REL_FROM_CV}"')
        t = t.replace("from '@tencheck/shared'", f'from "{REL_FROM_CV}"')
        p.write_text(t)
        print("rewrote", p.relative_to(dst))
    # record ref
    (dst / "REF").write_text(ref + "\n")
    print("prepared", dst)
    return dst


if __name__ == "__main__":
    prepare(sys.argv[1] if len(sys.argv) > 1 else "d8926d820e44d2e80a1f4416233efa6eb43590ce")
