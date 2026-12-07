#!/usr/bin/env python3
"""Reference rules engine. Reads ONLY grade-rules.json + a findings dict and returns a grade.
The language model never chooses a grade; this function does, deterministically.
TenCheck Engineer may port this to TypeScript; test_grade_rules.py pins its behaviour."""
import copy, json, math, os
from rules_precheck import first_failing_reason

HERE = os.path.dirname(os.path.abspath(__file__))


def load(path=os.path.join(HERE, "grade-rules.json")):
    with open(path) as f:
        return json.load(f)


class Engine:
    def __init__(self, rules):
        self.r = rules
        self.sev = rules["severity_order"]
        self.cut_order = rules["diamond_cut_order"]
        a = rules["algorithm"]["range"]
        self.certain = a["certain_confidence"]
        self.approx_tol = a["approx_tolerance_points"]
        self.meas_tol = a["measurement_tolerance_points"]
        self.floor = next(x["threshold"] for x in rules["retake_rules"] if x["id"] == "finding_confidence")

    # ---------- block checks ----------
    def si(self, s):
        return self.sev.index(s)

    def _limit_ok(self, limit, items):
        """items: list of (severity, weight)"""
        mx = self.si(limit["max_severity"])
        if any(self.si(s) > mx for s, _ in items):
            return False
        for k, n in limit["max_counts"].items():
            if sum(w for s, w in items if self.si(s) >= self.si(k)) > n:
                return False
        return True

    def centering_ok(self, block, f, card_category, optimistic=False):
        b = block.get("tcg") if card_category == "tcg" and block.get("tcg") else block
        for face, key in (("front", "front_max"), ("back", "back_max")):
            lim = b[key]
            if lim is None:
                continue
            if lim == 50:
                lim += self.meas_tol
            if optimistic and block.get("approximately"):
                lim += self.approx_tol
            if f[face] > lim:
                return False
        return True

    def ce_ok(self, block, items, forbidden):
        if any(i["type"] in (forbidden or []) for i in items):
            return False
        return self._limit_ok(block, [(i["severity"], 1) for i in items])

    def surface_ok(self, block, items, ignore):
        groups = {}
        keyed = []
        for i in items:
            if i["type"] in ignore:
                continue
            k = f'{i["type"]}@{i["face"]}'
            rk = k if k in block["rules"] else (i["type"] if i["type"] in block["rules"] else None)
            lim = block["rules"][rk] if rk else block["default"]
            groups.setdefault(json.dumps([rk, lim], sort_keys=True), (lim, []))[1].append((i["severity"], i.get("count", 1)))
            keyed.append((i, k))
        if not all(self._limit_ok(lim, its) for lim, its in groups.values()):
            return False
        for g in block["groups"]:
            sel = [(i, k) for i, k in keyed if (k in g["types"] or i["type"] in g["types"]) and self.si(i["severity"]) >= self.si(g["min_severity"])]
            if "max_items" in g and sum(i.get("count", 1) for i, _ in sel) > g["max_items"]:
                return False
            if "max_types" in g:
                kinds = {next(t for t in g["types"] if t in (k, i["type"])) for i, k in sel}
                if len(kinds) > g["max_types"]:
                    return False
        return True

    def cut_ok(self, step, cut):
        if "cut" not in step or cut is None:
            return True
        return self.cut_order.index(cut) <= self.cut_order.index(step["cut"]["max"])

    def attr_pass(self, g, step, F, attr, optimistic=False):
        if attr == "centering":
            if F.get("design_borderless"):
                raise RuntimeError("centering was excluded from the cap; attr_pass(centering) must not be called")
            return self.centering_ok(step["centering"], F["centering"], F["card_category"], optimistic)
        if attr == "corners":
            return self.ce_ok(step["corners"], F["corners"], step.get("forbidden_corner_types"))
        if attr == "edges":
            return self.ce_ok(step["edges"], F["edges"], step.get("forbidden_edge_types"))
        if attr == "surface":
            return self.surface_ok(step["surface"], F["surface"], g.get("ignore_surface_types", []))
        if attr == "cut":
            return self.cut_ok(step, F.get("cut"))

    ATTRS = ("centering", "corners", "edges", "surface", "cut")

    def _attrs(self, F):
        """Centering is omitted when not measurable so a filled 50/50 cannot inflate the cap."""
        if F.get("design_borderless"):
            return tuple(a for a in self.ATTRS if a != "centering")
        return self.ATTRS

    # ---------- core ----------
    def _grade(self, g, F, optimistic=False):
        steps = g["steps"]
        attrs = self._attrs(F)
        caps = {}
        for a in attrs:
            caps[a] = next((i for i, s in enumerate(steps) if self.attr_pass(g, s, F, a, optimistic)), len(steps) - 1)
        worst = max(caps.values())
        idx = next((i for i in range(worst, len(steps)) if all(self.attr_pass(g, steps[i], F, a, optimistic) for a in attrs)), len(steps) - 1)
        base = steps[idx]
        quals = []
        for q in g.get("qualifiers", []):
            t = q["trigger"]
            if "surface_type" in t and any(i["type"] == t["surface_type"] and self.si(i["severity"]) >= self.si(t["min_severity"]) for i in F["surface"]):
                quals.append(q["code"])
            if "cut_at_least" in t and F.get("cut") and self.cut_order.index(F["cut"]) >= self.cut_order.index(t["cut_at_least"]):
                quals.append(q["code"])
        grade, label = base["grade"], base["label"]
        hg = g["half_grades"]
        if hg["mode"] == "rule" and not quals and grade in hg["eligible_base_grades"]:
            up = next((s for s in steps if s["grade"] == grade + 1), None)
            c = base["centering"]
            m = hg["rule"]["centering_margin_points"]
            cent_ok = (F.get("design_borderless") is not True
                       and (c["front_max"] is None or F["centering"]["front"] <= c["front_max"] - m)
                       and (c["back_max"] is None or F["centering"]["back"] <= c["back_max"] - m))
            if up and cent_ok:
                fails = [a for a in self.ATTRS if a != "centering" and not self.attr_pass(g, up, F, a, optimistic)]
                if len(fails) == 1:
                    grade = grade + 0.5
                    label = f"{base['label']} +0.5"
        binding = [a for a in attrs if caps[a] == worst]
        return {"grade": grade, "label": label, "step_index": idx, "qualifiers": quals,
                "caps": {a: steps[caps[a]]["grade"] for a in attrs}, "binding": binding,
                "binding_status": sorted({self._block_status(steps[caps[a]], a, F) for a in binding if a in steps[caps[a]]}),
                "notes": (["centering not measurable"] if F.get("design_borderless") else [])}

    @staticmethod
    def _block_status(step, attr, F):
        """Status of the block that actually decided the cap. For TCG cards the CGC centering.tcg
        sub-object (an assumption) is what was applied, not the sports-card centering block."""
        b = step[attr]
        if attr == "centering" and F["card_category"] == "tcg" and b.get("tcg"):
            return b["tcg"]["status"]
        return b["status"]

    def _shift(self, F, direction):
        G = copy.deepcopy(F)
        for key in ("corners", "edges", "surface"):
            for i in G[key]:
                if i["confidence"] < self.certain:
                    j = max(0, min(len(self.sev) - 1, self.si(i["severity"]) + direction))
                    i["severity"] = self.sev[j]
        # a 'none' surface finding that drops to none stays; pessimistic cannot invent new defect types
        for face in ("front", "back"):
            if F.get("design_borderless") or F["centering"][face] is None:
                G["centering"][face] = F["centering"][face]
            else:
                G["centering"][face] = F["centering"][face] + direction * F["centering_uncertainty"]
        return G

    @staticmethod
    def _borderless_flag(findings):
        d = (findings.get("centering") or {}).get("design_borderless") or {}
        return bool(d.get("value")), float(d.get("confidence") or 0)

    def normalize(self, findings):
        c = findings["centering"]
        F = copy.deepcopy(findings)
        value, conf = self._borderless_flag(findings)
        F["design_borderless"] = value and conf >= 0.90
        F["card_category"] = findings.get("flags", {}).get("card_category", "sports")
        cut = findings.get("cut")
        F["cut"] = cut["diamond_cut"] if cut else None
        if F["design_borderless"]:
            # Ignore any measured ratio so a filled 50/50 cannot inflate the grade.
            F["centering"] = {"front": None, "back": None}
            F["centering_uncertainty"] = 0
            return F
        def face_max(a, b):
            if a["value"] is None or b["value"] is None:
                raise ValueError("unmeasured centering axis")
            return max(a["value"], b["value"])
        F["centering"] = {"front": face_max(c["front_lr"], c["front_tb"]),
                          "back": face_max(c["back_lr"], c["back_tb"])}
        F["centering_uncertainty"] = max(c[k]["uncertainty_points"] for k in ("front_lr", "front_tb", "back_lr", "back_tb"))
        return F

    def _not_a_card_threshold(self):
        return next(x["threshold"] for x in self.r["retake_rules"] if x["id"] == "not_a_card")

    def _is_confirmed_trading_card(self, findings):
        """True iff is_trading_card.value is True and confidence >= the not_a_card threshold (inclusive 0.80)."""
        card = findings.get("is_trading_card")
        if not isinstance(card, dict) or "value" not in card or "confidence" not in card:
            return False
        if card["value"] is not True:
            return False
        try:
            conf = float(card["confidence"])
        except (TypeError, ValueError):
            return False
        return conf >= self._not_a_card_threshold()

    def retake_reasons(self, findings):
        R, out = {x["id"]: x["threshold"] for x in self.r["retake_rules"]}, []
        # 1. CV pre-checks first, before Gemini / is_trading_card / photo-quality.
        pre_reason = first_failing_reason(findings.get("precheck"), self.r)
        if pre_reason:
            return [pre_reason]
        # 2. is_trading_card gate, then photo-quality, borderless, and centering.
        if not self._is_confirmed_trading_card(findings):
            return ["not_a_card"]
        imgs = {p["face"]: p for p in findings.get("photo_quality", [])}
        if set(imgs) != {"front", "back"}:
            return ["missing_face"]
        fl = findings.get("flags", {})
        if fl.get("holder_present"): out.append("holder")
        if fl.get("multiple_cards_or_slab"): out.append("multi")
        for p in imgs.values():
            # Round half up to whole pixels first (same as JS Math.round): a true 1200 px card measures 1199.6-1199.99.
            if math.floor(p["card_long_side_px"] + 0.5) < R["resolution"]: out.append("resolution")
            if p["native_px_per_mm"] < R["native_density"]: out.append("native_density")
            if p["blur_laplacian_var"] < R["blur_global"]: out.append("blur_global")
            if p["corner_blur_laplacian_var_min"] < R["blur_corner"]: out.append("blur_corner")
            if p["glare_fraction"] > R["glare_global"]: out.append("glare_global")
            if p["glare_in_corner_or_border"]: out.append("glare_critical")
            if not p["quad_detected"] or p["quad_fit_residual_px"] > R["quad"]: out.append("quad")
            if p["max_corner_angle_dev_deg"] > R["skew"]: out.append("skew")
            if p["rectified_aspect_error_pct"] > R["aspect"]: out.append("aspect")
            if p["frame_margin_pct"] < R["framing"]: out.append("framing")
            if p["occlusion"]: out.append("occlusion")
        c = findings.get("centering", {})
        flag, flag_conf = self._borderless_flag(findings)
        if flag and flag_conf < 0.90:
            out.append("centering_confidence")
        axes = [c.get(k) for k in ("front_lr", "front_tb", "back_lr", "back_tb")]
        skip_centering = flag and flag_conf >= 0.90
        axes_missing = (not skip_centering) and any(a is None or a.get("value") is None for a in axes)
        if (axes_missing or len(findings.get("corners", [])) != 4
                or len(findings.get("edges", [])) != 4 or set(findings.get("surface_scan_confidence", {})) != {"front", "back"}
                or "alteration_suspected" not in findings.get("flags", {})):
            return sorted(set(out + ["missing_finding"]))
        if not skip_centering:
            if any(a["confidence"] < R["centering_confidence"] for a in axes): out.append("centering_confidence")
            if any(a["uncertainty_points"] > R["centering_uncertainty"] for a in axes): out.append("centering_uncertainty")
        confs = [i["confidence"] for k in ("corners", "edges", "surface") for i in findings[k]]
        confs += list(findings["surface_scan_confidence"].values())
        if findings.get("cut"): confs.append(findings["cut"]["confidence"])
        if "alteration_suspected" in fl: confs.append(fl["alteration_suspected"]["confidence"])
        if any(x < R["finding_confidence"] for x in confs): out.append("finding_confidence")
        return sorted(set(out))

    def grade(self, grader, findings, validated_n=0):
        g = self.r["graders"][grader]
        reasons = self.retake_reasons(findings)
        base_out = {"grader": grader, "disclaimer": self.r["disclaimer"], "validated": validated_n >= 30}
        if reasons:
            return {**base_out, "status": "retake", "reasons": reasons}
        if findings.get("cut") is None and any(s.get("cut") for s in g["steps"]):
            # This grader limits diamond cut (CGC); without a cut finding it cannot be scored.
            return {**base_out, "status": "retake", "reasons": ["missing_finding"]}
        alt = findings.get("flags", {}).get("alteration_suspected")
        if alt and alt["value"] and alt["confidence"] >= 0.80:
            return {**base_out, "status": "cannot_grade", "reasons": ["alteration_suspected"]}
        F = self.normalize(findings)
        point = self._grade(g, F)
        hi = self._grade(g, self._shift(F, -1), optimistic=True)
        lo = self._grade(g, self._shift(F, +1))
        low, high = min(lo["grade"], point["grade"]), max(hi["grade"], point["grade"])
        rt = next(x["threshold"] for x in self.r["retake_rules"] if x["id"] == "range_too_wide")
        if high - low > rt:
            return {**base_out, "status": "retake", "reasons": ["range_too_wide"], "range": {"low": low, "high": high}}
        c = findings["centering"]
        confs = [i["confidence"] for k in ("corners", "edges", "surface") for i in findings[k]]
        confs += list(findings["surface_scan_confidence"].values())
        if F.get("design_borderless"):
            confs.append((c.get("design_borderless") or {}).get("confidence") or 0)
        else:
            confs += [c[k]["confidence"] for k in ("front_lr", "front_tb", "back_lr", "back_tb")]
        card = findings.get("is_trading_card") or {}
        if card.get("confidence") is not None:
            confs.append(card["confidence"])
        conf = min(confs)
        if low != high: conf *= 0.85
        if "assumption" in point["binding_status"] or F.get("design_borderless"): conf *= 0.90
        conf = round(conf, 3)
        lab = "high" if conf >= 0.85 else "medium" if conf >= 0.70 else "low"
        if validated_n < 30 and lab == "high":
            lab = "medium"
        out = {**base_out, "status": "graded", "grade": point["grade"], "label": point["label"], "qualifiers": point["qualifiers"],
                "range": {"low": low, "high": high, "confidence": conf, "confidence_label": lab},
                "caps": point["caps"], "binding": point["binding"]}
        if point.get("notes"):
            out["notes"] = point["notes"]
        return out


if __name__ == "__main__":
    import sys
    rules = load()
    f = json.load(open(sys.argv[2]))
    print(json.dumps(Engine(rules).grade(sys.argv[1], f), indent=2))


HOLDER_SLEEVE_RETAKE_MESSAGE = "Remove the card from its holder or sleeve and retake."
_BITE_INHERIT_QUAD_RESIDUAL_PX = 3
_BITE_INHERIT_SIDE_RESIDUAL_PX = 1


def should_show_holder_sleeve_message(reasons, hints=None):
    """Message-only: holder signals >= 1, or occlusion bite-inheritance misfire.

    Resolution / native_density still win. Does not change the decision vector.
    """
    reasons = reasons or []
    if "resolution" in reasons or "native_density" in reasons:
        return False
    if "precheck_holder" in reasons:
        return True
    if not hints:
        return False
    if (hints.get("holder_signal_count") or 0) >= 1:
        return True
    max_side = hints.get("max_side_residual_px")
    if (
        "occlusion" in reasons
        and (hints.get("quad_fit_residual_px") or 0) > _BITE_INHERIT_QUAD_RESIDUAL_PX
        and max_side is not None
        and max_side <= _BITE_INHERIT_SIDE_RESIDUAL_PX
    ):
        return True
    return False


def retake_user_message(reasons, rules, fallback=None, hints=None):
    """The one message the user sees for a retake: same order as grade-rules.ts retakeUserMessage.

    CV pre-check copy first (missing block, then a check's shape copy, then its own copy), then the
    not_a_card copy, then the first reason by retake_copy.priority that has copy, else the fallback.
    `hints` only remap the message; they do not change reasons.
    """
    copy_ = rules.get("retake_copy", {})
    extra = copy_.get("extra_user_messages", {})
    holder_copy = extra.get("holder_sleeve") or HOLDER_SLEEVE_RETAKE_MESSAGE
    size_first = "resolution" in (reasons or []) or "native_density" in (reasons or [])
    holder_override = should_show_holder_sleeve_message(reasons, hints) and not size_first
    cv = rules["cv_prechecks"]
    for rid in reasons or []:
        if rid == cv["missing_block"]["reason_id"] and (cv["missing_block"].get("user_message") or "").strip():
            return cv["missing_block"]["user_message"].strip()
        shape = next((c for c in cv["checks"] if c.get("shape_reason_id") == rid), None)
        if shape and (shape.get("shape_user_message") or "").strip():
            return shape["shape_user_message"].strip()
        check = next((c for c in cv["checks"] if c["reason_id"] == rid or c["id"] == rid), None)
        if check and (check.get("user_message") or "").strip():
            if holder_override and rid in (check.get("reason_id"), "precheck_holder"):
                return holder_copy
            return check["user_message"].strip()
    by = {r["id"]: r for r in rules["retake_rules"]}
    if "not_a_card" in (reasons or []) and (by.get("not_a_card", {}).get("user_message") or "").strip():
        return by["not_a_card"]["user_message"].strip()
    if holder_override:
        return holder_copy
    prio = copy_.get("priority", [])
    rank = lambda i: prio.index(i) if i in prio else len(prio) + 10**6
    for rid in sorted(reasons or [], key=rank):
        msg = (by.get(rid, {}).get("user_message") or extra.get(rid) or "").strip()
        if msg:
            return msg
    return copy_.get("fallback_user_message", "") if fallback is None else fallback
