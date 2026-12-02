"""Shared helpers and source URLs for grade-rules.json."""
SEV = ["none", "slight", "minor", "moderate", "heavy", "severe"]

PSA_STD = "https://www.psacard.com/gradingstandards"
PSA_GS = "https://www.gamestop.com/card-grading-service"   # official PSA partner page republishing PSA 9..1 text
PSA_HALF = "https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards"
CGC = "https://www.cgccards.com/card-grading/grading-scale/"
SGC = "https://gosgc.com/card-grading/scale"
D1 = "2026-12-01"
D_SGC = "2026-12-02"   # live browser capture by Chief, all 20 grades verbatim (earlier 2026-11-28 capture superseded)
TENCHECK = "tencheck:design-assumption"


def prov(status, url, date, quote=None, note=None):
    assert status in ("published", "assumption")
    p = {"status": status, "interpretation": status == "assumption", "source_url": url, "checked_date": date}
    if quote:
        p["basis_quote"] = quote
    if note:
        p["notes"] = note
    return p


def L(max_sev, **counts):
    """Limit: nothing worse than max_sev; counts are 'at-or-worse-than <severity>' maxima."""
    assert max_sev in SEV
    for k in counts:
        assert k in SEV and SEV.index(k) <= SEV.index(max_sev), (k, max_sev)
    return {"max_severity": max_sev, "max_counts": counts}


def cent(front, back, status, url, date, quote=None, note=None, approx=False, tcg=None):
    c = {"front_max": front, "back_max": back, "approximately": approx}
    c.update(prov(status, url, date, quote, note))
    if tcg:
        c["tcg"] = tcg
    return c


def block(limit, url, date, quote, note=None):
    b = dict(limit)
    b.update(prov("assumption", url, date, quote, note))
    return b


def surf(url, date, quote, default, rules=None, groups=None, note=None):
    b = {"default": default, "rules": rules or {}, "groups": groups or []}
    b.update(prov("assumption", url, date, quote, note))
    return b


def step(grade, label, centering, corners, edges, surface, cut=None, quote=None, url=None, date=None, extra=None):
    s = {"grade": grade, "label": label, "centering": centering, "corners": corners, "edges": edges, "surface": surface}
    if cut:
        s["cut"] = cut
    if quote:
        s["definition_quote"] = quote
        s["definition_source_url"] = url
        s["definition_checked_date"] = date
    if extra:
        s.update(extra)
    return s


ANY = L("severe")
DESTRUCT_NONE = {"missing_surface": L("none"), "surface_break": L("none"), "staple_hole": L("none"), "tear": L("none")}
