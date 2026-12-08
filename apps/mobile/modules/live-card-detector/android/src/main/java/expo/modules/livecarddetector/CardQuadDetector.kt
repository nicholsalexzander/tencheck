package expo.modules.livecarddetector

import android.util.Log
import androidx.camera.core.ImageProxy
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * On-device document-scanner-style card finder: downscale → blur → Canny →
 * connected edge components → convex hull → 4-point approx, filtered to
 * 63.5×88.9 mm aspect (portrait or landscape).
 *
 * Emits corners only. Never crops, warps, or otherwise mutates the still
 * that the app uploads for grading.
 */
internal class CardQuadDetector {
  fun detect(image: ImageProxy): List<CardQuadDetection> {
    val rotation = image.imageInfo.rotationDegrees
    val gray = copyYPlane(image) ?: return emptyList()
    return detectGray(gray.data, gray.width, gray.height, rotation)
  }

  internal fun detectGray(src: ByteArray, width: Int, height: Int, rotationDegrees: Int): List<CardQuadDetection> {
    if (width < 16 || height < 16) return emptyList()
    val (work, scale) = downscale(src, width, height, WORK_LONG_PX)
    val ww = work.width
    val wh = work.height
    val blurred = gaussian5(work.data, ww, wh)
    val edges = canny(blurred, ww, wh)
    dilate3(edges, ww, wh)
    val components = connectedEdgeComponents(edges, ww, wh)
    val frameArea = (ww * wh).toDouble()
    val scored = ArrayList<ScoredQuad>()
    for (raw in components) {
      if (raw.size < MIN_COMPONENT_POINTS) continue
      val pts = subsample(raw, MAX_HULL_POINTS)
      val hull = convexHull(pts)
      if (hull.size < 4) continue
      val candidates = listOfNotNull(approxQuad(hull), minAreaRect(hull))
      for (cand in candidates) {
        val hit = scoreCandidate(cand, frameArea) ?: continue
        scored.add(hit)
      }
    }
    scored.sortByDescending { it.score }
    return scored.take(MAX_OBSERVATIONS).mapNotNull { pick ->
      val upright = toUprightNormalized(pick.quad, ww, wh, scale, width, height, rotationDegrees)
      if (upright.size != 4 || !isConvex(upright)) return@mapNotNull null
      val ordered = orderQuadCorners(upright)
      CardQuadDetection(
        corners = namedCorners(ordered),
        confidence = (0.45 + 0.55 * pick.score).coerceIn(0.0, 1.0),
      )
    }
  }

  private fun scoreCandidate(cand: List<Pt>, frameArea: Double): ScoredQuad? {
    if (cand.size != 4) return null
    val pixelOrdered = orderPixelQuad(cand) ?: return null
    if (!isConvex(pixelOrdered)) return null
    if (!isVisionAspectWindow(pixelOrdered)) return null
    val area = quadArea(pixelOrdered)
    val frac = area / max(frameArea, 1.0)
    if (frac < AREA_MIN_FRAC || frac > AREA_MAX_FRAC) return null
    val aspectScore = (1.0 - aspectErrorPct(pixelOrdered) / LIVE_ASPECT_ERROR_MAX_PCT).coerceIn(0.0, 1.0)
    val areaScore = when {
      frac in 0.08..0.72 -> 1.0
      frac < 0.08 -> (frac / 0.08).coerceIn(0.0, 1.0)
      else -> ((AREA_MAX_FRAC - frac) / (AREA_MAX_FRAC - 0.72)).coerceIn(0.0, 1.0)
    }
    val score = aspectScore * 0.65 + areaScore * 0.35
    return ScoredQuad(pixelOrdered, score)
  }

  private fun orderPixelQuad(pts: List<Pt>): Quad? {
    if (pts.size != 4) return null
    val cx = pts.sumOf { it.x } / 4.0
    val cy = pts.sumOf { it.y } / 4.0
    val ordered = pts.sortedBy { atan2(it.y - cy, it.x - cx) }
    var start = 0
    for (i in 1 until ordered.size) {
      if (ordered[i].x + ordered[i].y < ordered[start].x + ordered[start].y) start = i
    }
    val q = (0 until 4).map { i -> ordered[(start + i) % 4] }
    if (quadArea(q) < 1.0) return null
    return q
  }

  private data class ScoredQuad(val quad: Quad, val score: Double)

  private class Gray(val data: ByteArray, val width: Int, val height: Int)

  companion object {
    private const val TAG = "LiveCardDetector"
    private const val WORK_LONG_PX = 360
    private const val AREA_MIN_FRAC = 0.02
    private const val AREA_MAX_FRAC = 0.97
    private const val MIN_COMPONENT_POINTS = 48
    private const val MAX_HULL_POINTS = 600
    private const val MAX_OBSERVATIONS = 4

    private fun copyYPlane(image: ImageProxy): Gray? {
      return try {
        val plane = image.planes[0]
        val w = image.width
        val h = image.height
        val buf = plane.buffer
        val rowStride = plane.rowStride
        val pixelStride = plane.pixelStride
        val out = ByteArray(w * h)
        if (pixelStride == 1 && rowStride == w) {
          buf.rewind()
          val n = min(out.size, buf.remaining())
          buf.get(out, 0, n)
        } else {
          val row = ByteArray(rowStride)
          for (y in 0 until h) {
            buf.position(y * rowStride)
            val toRead = min(rowStride, buf.remaining())
            buf.get(row, 0, toRead)
            var src = 0
            val dstRow = y * w
            for (x in 0 until w) {
              out[dstRow + x] = row[src]
              src += pixelStride
            }
          }
        }
        Gray(out, w, h)
      } catch (t: Throwable) {
        Log.w(TAG, "Y-plane copy failed")
        null
      }
    }

    private fun downscale(src: ByteArray, w: Int, h: Int, maxLong: Int): Pair<Gray, Double> {
      val longEdge = max(w, h)
      if (longEdge <= maxLong) return Gray(src, w, h) to 1.0
      val scale = maxLong.toDouble() / longEdge
      val nw = max(1, (w * scale).roundToInt())
      val nh = max(1, (h * scale).roundToInt())
      val out = ByteArray(nw * nh)
      val xRatio = w.toDouble() / nw
      val yRatio = h.toDouble() / nh
      for (y in 0 until nh) {
        val sy = min(h - 1, (y * yRatio).toInt())
        val srcRow = sy * w
        val dstRow = y * nw
        for (x in 0 until nw) {
          val sx = min(w - 1, (x * xRatio).toInt())
          out[dstRow + x] = src[srcRow + sx]
        }
      }
      return Gray(out, nw, nh) to scale
    }

    private fun u8(b: Byte): Int = b.toInt() and 0xFF

    private fun gaussian5(src: ByteArray, w: Int, h: Int): ByteArray {
      val tmp = IntArray(w * h)
      val out = ByteArray(w * h)
      for (y in 0 until h) {
        val row = y * w
        for (x in 0 until w) {
          val xm2 = src[row + max(0, x - 2)]
          val xm1 = src[row + max(0, x - 1)]
          val x0 = src[row + x]
          val xp1 = src[row + min(w - 1, x + 1)]
          val xp2 = src[row + min(w - 1, x + 2)]
          tmp[row + x] = (u8(xm2) + 4 * u8(xm1) + 6 * u8(x0) + 4 * u8(xp1) + u8(xp2)) / 16
        }
      }
      for (y in 0 until h) {
        for (x in 0 until w) {
          val ym2 = tmp[max(0, y - 2) * w + x]
          val ym1 = tmp[max(0, y - 1) * w + x]
          val y0 = tmp[y * w + x]
          val yp1 = tmp[min(h - 1, y + 1) * w + x]
          val yp2 = tmp[min(h - 1, y + 2) * w + x]
          out[y * w + x] = ((ym2 + 4 * ym1 + 6 * y0 + 4 * yp1 + yp2) / 16).coerceIn(0, 255).toByte()
        }
      }
      return out
    }

    private fun canny(gray: ByteArray, w: Int, h: Int): ByteArray {
      val gxA = IntArray(w * h)
      val gyA = IntArray(w * h)
      val mag = IntArray(w * h)
      for (y in 1 until h - 1) {
        for (x in 1 until w - 1) {
          val i = y * w + x
          val p00 = u8(gray[(y - 1) * w + (x - 1)])
          val p01 = u8(gray[(y - 1) * w + x])
          val p02 = u8(gray[(y - 1) * w + (x + 1)])
          val p10 = u8(gray[y * w + (x - 1)])
          val p12 = u8(gray[y * w + (x + 1)])
          val p20 = u8(gray[(y + 1) * w + (x - 1)])
          val p21 = u8(gray[(y + 1) * w + x])
          val p22 = u8(gray[(y + 1) * w + (x + 1)])
          val gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22
          val gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22
          gxA[i] = gx
          gyA[i] = gy
          mag[i] = abs(gx) + abs(gy)
        }
      }
      val nms = IntArray(w * h)
      for (y in 1 until h - 1) {
        for (x in 1 until w - 1) {
          val i = y * w + x
          val m = mag[i]
          if (m == 0) continue
          val gx = gxA[i]
          val gy = gyA[i]
          val agx = abs(gx)
          val agy = abs(gy)
          val m1: Int
          val m2: Int
          if (agx > agy * 2) {
            m1 = mag[i - 1]
            m2 = mag[i + 1]
          } else if (agy > agx * 2) {
            m1 = mag[i - w]
            m2 = mag[i + w]
          } else if (gx * gy > 0) {
            m1 = mag[i - w + 1]
            m2 = mag[i + w - 1]
          } else {
            m1 = mag[i - w - 1]
            m2 = mag[i + w + 1]
          }
          if (m >= m1 && m >= m2) nms[i] = m
        }
      }
      var maxMag = 1
      for (v in nms) if (v > maxMag) maxMag = v
      val hist = IntArray(256)
      var counted = 0
      for (v in nms) {
        if (v <= 0) continue
        hist[(v * 255 / maxMag).coerceIn(0, 255)]++
        counted++
      }
      val highTarget = (counted * 0.82).toInt().coerceAtLeast(1)
      var acc = 0
      var highBin = 80
      for (b in hist.indices) {
        acc += hist[b]
        if (acc >= highTarget) {
          highBin = b
          break
        }
      }
      val high = highBin * maxMag / 255
      val low = high / 2
      val out = ByteArray(w * h)
      val strong = ArrayDeque<Int>()
      for (i in nms.indices) {
        if (nms[i] >= high) {
          out[i] = 1
          strong.add(i)
        }
      }
      while (strong.isNotEmpty()) {
        val i = strong.removeFirst()
        val x = i % w
        val y = i / w
        for (ny in max(0, y - 1)..min(h - 1, y + 1)) {
          for (nx in max(0, x - 1)..min(w - 1, x + 1)) {
            val j = ny * w + nx
            if (out[j].toInt() != 0) continue
            if (nms[j] >= low) {
              out[j] = 1
              strong.add(j)
            }
          }
        }
      }
      return out
    }

    private fun dilate3(edges: ByteArray, w: Int, h: Int) {
      val copy = edges.copyOf()
      for (y in 1 until h - 1) {
        for (x in 1 until w - 1) {
          if (copy[y * w + x].toInt() != 0) continue
          var hit = false
          loop@ for (dy in -1..1) {
            for (dx in -1..1) {
              if (copy[(y + dy) * w + (x + dx)].toInt() != 0) {
                hit = true
                break@loop
              }
            }
          }
          if (hit) edges[y * w + x] = 1
        }
      }
    }

    private fun connectedEdgeComponents(edges: ByteArray, w: Int, h: Int): List<List<Pt>> {
      val n = w * h
      val parent = IntArray(n) { it }
      fun find(a: Int): Int {
        var x = a
        while (parent[x] != x) {
          parent[x] = parent[parent[x]]
          x = parent[x]
        }
        return x
      }
      fun union(a: Int, b: Int) {
        val ra = find(a)
        val rb = find(b)
        if (ra != rb) parent[ra] = rb
      }
      fun on(i: Int) = edges[i].toInt() != 0
      for (y in 0 until h) {
        for (x in 0 until w) {
          val i = y * w + x
          if (!on(i)) continue
          if (x + 1 < w && on(i + 1)) union(i, i + 1)
          if (y + 1 < h && on(i + w)) union(i, i + w)
          if (x + 1 < w && y + 1 < h && on(i + w + 1)) union(i, i + w + 1)
          if (x > 0 && y + 1 < h && on(i + w - 1)) union(i, i + w - 1)
        }
      }
      val groups = HashMap<Int, MutableList<Pt>>()
      for (y in 0 until h) {
        for (x in 0 until w) {
          val i = y * w + x
          if (!on(i)) continue
          groups.getOrPut(find(i)) { mutableListOf() }.add(Pt(x.toDouble(), y.toDouble()))
        }
      }
      return groups.values.toList()
    }

    /**
     * Map work-image pixel quad → upright full-image 0–1 coordinates.
     * rotationDegrees is the CameraX rotation that makes the buffer upright.
     */
    internal fun toUprightNormalized(
      workQuad: Quad,
      workW: Int,
      workH: Int,
      scale: Double,
      srcW: Int,
      srcH: Int,
      rotationDegrees: Int,
    ): Quad {
      val rot = ((rotationDegrees % 360) + 360) % 360
      val (upW, upH) = if (rot == 90 || rot == 270) srcH to srcW else srcW to srcH
      return workQuad.map { p ->
        val sx = (p.x / scale).coerceIn(0.0, (srcW - 1).toDouble())
        val sy = (p.y / scale).coerceIn(0.0, (srcH - 1).toDouble())
        val (ux, uy) = when (rot) {
          90 -> sy to (srcW - 1 - sx)
          180 -> (srcW - 1 - sx) to (srcH - 1 - sy)
          270 -> (srcH - 1 - sy) to sx
          else -> sx to sy
        }
        Pt(clamp01(ux / max(upW - 1, 1)), clamp01(uy / max(upH - 1, 1)))
      }
    }
  }
}

internal data class CardQuadDetection(
  val corners: Map<String, Map<String, Double>>,
  val confidence: Double,
) {
  fun toObservationMap(): Map<String, Any> = mapOf(
    "corners" to corners,
    "confidence" to confidence,
  )
}
