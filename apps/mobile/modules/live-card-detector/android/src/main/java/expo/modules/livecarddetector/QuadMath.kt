package expo.modules.livecarddetector

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** Same millimetres as the server locator: 63.5 × 88.9. */
internal const val TRADING_CARD_ASPECT = 63.5 / 88.9

/** Live search window; not the 1.5% grading retake threshold. */
internal const val LIVE_ASPECT_ERROR_MAX_PCT = 24.0

internal data class Pt(val x: Double, val y: Double)

internal typealias Quad = List<Pt>

internal fun dist(a: Pt, b: Pt): Double = hypot(b.x - a.x, b.y - a.y)

internal fun quadDims(q: Quad): Pair<Double, Double> {
  val a = (dist(q[0], q[1]) + dist(q[2], q[3])) / 2.0
  val b = (dist(q[1], q[2]) + dist(q[3], q[0])) / 2.0
  return min(a, b) to max(a, b)
}

internal fun aspectErrorPct(q: Quad): Double {
  val (width, height) = quadDims(q)
  val ratio = width / max(height, 1e-9)
  return (abs(ratio - TRADING_CARD_ASPECT) / TRADING_CARD_ASPECT) * 100.0
}

internal fun isTradingCardAspect(q: Quad, maxErrorPct: Double = LIVE_ASPECT_ERROR_MAX_PCT): Boolean {
  return aspectErrorPct(q) <= maxErrorPct
}

/**
 * Same shorter/longer window as iOS `VNDetectRectanglesRequest` (0.55–0.85).
 * JS `validateQuad` then applies the tighter 22% live aspect filter.
 */
internal fun isVisionAspectWindow(q: Quad): Boolean {
  val (width, height) = quadDims(q)
  val ratio = width / max(height, 1e-9)
  return ratio in 0.55..0.85
}

internal fun namedCorners(ordered: Quad): Map<String, Map<String, Double>> {
  val names = listOf("topLeft", "topRight", "bottomRight", "bottomLeft")
  return names.zip(ordered).associate { (name, p) ->
    name to mapOf("x" to p.x, "y" to p.y)
  }
}

internal fun quadArea(q: Quad): Double {
  var s = 0.0
  for (i in 0 until 4) {
    val a = q[i]
    val b = q[(i + 1) % 4]
    s += a.x * b.y - b.x * a.y
  }
  return abs(s) / 2.0
}

internal fun clamp01(n: Double): Double = when {
  n < 0.0 -> 0.0
  n > 1.0 -> 1.0
  else -> n
}

/**
 * TL, TR, BR, BL (y down). Same atan2 + smallest x+y start as the TypeScript
 * wrapper, which is the canonical implementation under test.
 */
internal fun orderQuadCorners(pts: List<Pt>): Quad {
  val cx = pts.sumOf { it.x } / pts.size
  val cy = pts.sumOf { it.y } / pts.size
  val ordered = pts.sortedBy { atan2(it.y - cy, it.x - cx) }
  var start = 0
  for (i in 1 until ordered.size) {
    if (ordered[i].x + ordered[i].y < ordered[start].x + ordered[start].y) start = i
  }
  return (0 until 4).map { i ->
    val p = ordered[(start + i) % ordered.size]
    Pt(clamp01(p.x), clamp01(p.y))
  }
}

internal fun isConvex(q: Quad): Boolean {
  var sign = 0
  for (i in 0 until 4) {
    val a = q[i]
    val b = q[(i + 1) % 4]
    val c = q[(i + 2) % 4]
    val cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (abs(cross) < 1e-12) continue
    val s = if (cross > 0) 1 else -1
    if (sign != 0 && s != sign) return false
    sign = s
  }
  return sign != 0
}

internal fun pointLineDist(p: Pt, a: Pt, b: Pt): Double {
  val dx = b.x - a.x
  val dy = b.y - a.y
  val len = hypot(dx, dy)
  if (len < 1e-9) return hypot(p.x - a.x, p.y - a.y)
  return abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / len
}

internal fun ramerDouglasPeucker(points: List<Pt>, epsilon: Double): List<Pt> {
  if (points.size < 3) return points
  var maxD = 0.0
  var idx = 0
  val start = points.first()
  val end = points.last()
  for (i in 1 until points.lastIndex) {
    val d = pointLineDist(points[i], start, end)
    if (d > maxD) {
      maxD = d
      idx = i
    }
  }
  if (maxD > epsilon) {
    val left = ramerDouglasPeucker(points.subList(0, idx + 1), epsilon)
    val right = ramerDouglasPeucker(points.subList(idx, points.size), epsilon)
    return left.dropLast(1) + right
  }
  return listOf(start, end)
}

internal fun rdpClosed(hull: List<Pt>, epsilon: Double): List<Pt> {
  if (hull.size < 4) return hull
  val closed = hull + hull.first()
  val approx = ramerDouglasPeucker(closed, epsilon)
  return if (approx.size >= 2 && approx.first() == approx.last()) approx.dropLast(1) else approx
}

internal fun convexHull(points: List<Pt>): List<Pt> {
  val pts = points.distinctBy { it.x to it.y }.sortedWith(compareBy<Pt> { it.x }.thenBy { it.y })
  if (pts.size <= 3) return pts
  fun cross(o: Pt, a: Pt, b: Pt) = (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  val lower = ArrayList<Pt>()
  for (p in pts) {
    while (lower.size >= 2 && cross(lower[lower.size - 2], lower.last(), p) <= 0) {
      lower.removeAt(lower.lastIndex)
    }
    lower.add(p)
  }
  val upper = ArrayList<Pt>()
  for (p in pts.asReversed()) {
    while (upper.size >= 2 && cross(upper[upper.size - 2], upper.last(), p) <= 0) {
      upper.removeAt(upper.lastIndex)
    }
    upper.add(p)
  }
  if (lower.isNotEmpty()) lower.removeAt(lower.lastIndex)
  if (upper.isNotEmpty()) upper.removeAt(upper.lastIndex)
  return lower + upper
}

internal fun perimeter(pts: List<Pt>): Double {
  var s = 0.0
  for (i in pts.indices) s += dist(pts[i], pts[(i + 1) % pts.size])
  return s
}

internal fun approxQuad(hull: List<Pt>): List<Pt>? {
  val perim = perimeter(hull)
  if (perim < 1e-6) return null
  var lo = perim * 0.004
  var hi = perim * 0.28
  var best: List<Pt>? = null
  repeat(14) {
    val mid = (lo + hi) / 2.0
    val approx = rdpClosed(hull, mid)
    when {
      approx.size == 4 -> {
        best = approx
        hi = mid
      }
      approx.size > 4 -> lo = mid
      else -> hi = mid
    }
  }
  return best?.takeIf { it.size == 4 }
}

/** Rotating-calipers-style min-area rectangle on a convex hull. Always 4 points. */
internal fun minAreaRect(hull: List<Pt>): List<Pt>? {
  if (hull.size < 3) return null
  var bestArea = Double.MAX_VALUE
  var best: List<Pt>? = null
  for (i in hull.indices) {
    val a = hull[i]
    val b = hull[(i + 1) % hull.size]
    val dx = b.x - a.x
    val dy = b.y - a.y
    val len = hypot(dx, dy)
    if (len < 1e-6) continue
    val ux = dx / len
    val uy = dy / len
    val vx = -uy
    val vy = ux
    var minU = Double.POSITIVE_INFINITY
    var maxU = Double.NEGATIVE_INFINITY
    var minV = Double.POSITIVE_INFINITY
    var maxV = Double.NEGATIVE_INFINITY
    for (p in hull) {
      val u = p.x * ux + p.y * uy
      val v = p.x * vx + p.y * vy
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    val area = (maxU - minU) * (maxV - minV)
    if (area < bestArea) {
      bestArea = area
      best = listOf(
        Pt(minU * ux + minV * vx, minU * uy + minV * vy),
        Pt(maxU * ux + minV * vx, maxU * uy + minV * vy),
        Pt(maxU * ux + maxV * vx, maxU * uy + maxV * vy),
        Pt(minU * ux + maxV * vx, minU * uy + maxV * vy),
      )
    }
  }
  return best
}

internal fun subsample(pts: List<Pt>, max: Int): List<Pt> {
  if (pts.size <= max) return pts
  val step = pts.size.toDouble() / max
  val out = ArrayList<Pt>(max)
  var i = 0.0
  while (i < pts.size && out.size < max) {
    out.add(pts[i.toInt()])
    i += step
  }
  return out
}
