package com.hymnsheet.omr

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.FloatBuffer
import java.nio.LongBuffer
import java.util.zip.ZipInputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class HymnSheetOmrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HymnSheetOmr")

    AsyncFunction("renderPdfPages") { uriString: String, maxPages: Int ->
      val file = resolveFile(uriString)
      val pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
      val renderer = PdfRenderer(pfd)
      val results = mutableListOf<Map<String, Any>>()

      try {
        val count = min(renderer.pageCount, max(1, maxPages))
        for (i in 0 until count) {
          val page = renderer.openPage(i)
          val targetWidth = 1500
          val scale = targetWidth.toFloat() / max(1, page.width).toFloat()
          val targetHeight = max(1, (page.height * scale).roundToInt())

          val bitmap = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888)
          val canvas = Canvas(bitmap)
          canvas.drawColor(Color.WHITE)
          page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          page.close()

          val out = ByteArrayOutputStream()
          bitmap.compress(Bitmap.CompressFormat.JPEG, 86, out)
          bitmap.recycle()
          val base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
          results.add(
            mapOf(
              "pageNumber" to (i + 1),
              "base64" to base64,
              "mimeType" to "image/jpeg",
              "previewUri" to "data:image/jpeg;base64,$base64"
            )
          )
        }
      } finally {
        renderer.close()
        pfd.close()
      }
      results
    }

    AsyncFunction("unzipOnnxFile") { zipUri: String, destDirUri: String ->
      val zipFile = resolveFile(zipUri)
      val destDir = resolveFile(destDirUri)
      destDir.mkdirs()
      val extracted = mutableListOf<String>()

      ZipInputStream(FileInputStream(zipFile)).use { zis ->
        var entry = zis.nextEntry
        while (entry != null) {
          if (!entry.isDirectory) {
            val fileName = File(entry.name).name
            val outFile = File(destDir, fileName)
            FileOutputStream(outFile).use { fos ->
              zis.copyTo(fos)
            }
            extracted.add(outFile.absolutePath)
          }
          zis.closeEntry()
          entry = zis.nextEntry
        }
      }
      extracted
    }

    AsyncFunction("runOfflineOmr") { imageUri: String, encoderPath: String, decoderPath: String ->
      val imgFile = resolveFile(imageUri)
      val bitmap = BitmapFactory.decodeFile(imgFile.absolutePath)
        ?: throw IllegalArgumentException("Không mở được hình ảnh bản nhạc.")
      val imgW = bitmap.width
      val imgH = bitmap.height
      val gray = IntArray(imgW * imgH)
      val pixels = IntArray(imgW * imgH)
      bitmap.getPixels(pixels, 0, imgW, 0, 0, imgW, imgH)
      bitmap.recycle()
      for (i in pixels.indices) {
        val c = pixels[i]
        gray[i] = (((c shr 16) and 0xFF) * 299 + ((c shr 8) and 0xFF) * 587 + (c and 0xFF) * 114) / 1000
      }

      val env = OrtEnvironment.getEnvironment()
      val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(2) }
      val encoder = env.createSession(resolveFile(encoderPath).absolutePath, opts)
      val decoder = env.createSession(resolveFile(decoderPath).absolutePath, opts)

      val stavesOut = mutableListOf<Map<String, Any>>()
      try {
        val targetH = 256
        val targetW = 1280
        val targetRatio = targetH.toDouble() / targetW.toDouble()
        val cropRatio = imgH.toDouble() / max(1, imgW).toDouble()
        val resizedW: Int
        val resizedH: Int
        if (cropRatio > targetRatio) {
          resizedH = targetH
          resizedW = max(1, min(targetW, (imgW.toDouble() / max(1, imgH) * targetH).toInt()))
        } else {
          resizedW = targetW
          resizedH = max(1, min(targetH, (imgH.toDouble() / max(1, imgW) * targetW).toInt()))
        }
        val yOffset = (targetH - resizedH) / 2
        val whiteNorm = (1.0f - 0.7931f) / 0.1738f
        val inputFloats = FloatArray(targetH * targetW) { whiteNorm }
        for (dy in 0 until resizedH) {
          val sy = min(imgH - 1, (dy * imgH) / max(1, resizedH))
          val dstRow = (yOffset + dy) * targetW
          for (dx in 0 until resizedW) {
            val sx = min(imgW - 1, (dx * imgW) / max(1, resizedW))
            inputFloats[dstRow + dx] = (gray[sy * imgW + sx] / 255.0f - 0.7931f) / 0.1738f
          }
        }

        val encInput = OnnxTensor.createTensor(
          env,
          FloatBuffer.wrap(inputFloats),
          longArrayOf(1, 1, targetH.toLong(), targetW.toLong())
        )
        val encRes = encoder.run(mapOf("input" to encInput))
        val ctxTensor = encRes.get("output").get() as OnnxTensor
        val ctxShape = ctxTensor.info.shape
        val hiddenDim = if (ctxShape.size >= 3) ctxShape[2].toInt() else 512

        val ctxBuf = ctxTensor.floatBuffer
        val firstSlice = FloatArray(hiddenDim)
        ctxBuf.rewind()
        ctxBuf.get(firstSlice, 0, min(hiddenDim, ctxBuf.remaining()))
        val reducedCtx = OnnxTensor.createTensor(env, FloatBuffer.wrap(firstSlice), longArrayOf(1, 1, hiddenDim.toLong()))

        val numCaches = 32
        var caches = Array(numCaches) {
          OnnxTensor.createTensor(env, FloatBuffer.wrap(FloatArray(0)), longArrayOf(1, 8, 0, 64))
        }

        var rhythmTok = 1L
        var pitchTok = 0L
        var liftTok = 0L
        var artTok = 0L
        var slurTok = 0L
        val tokens = mutableListOf<Map<String, Any>>()

        for (step in 0 until 260) {
          val inputs = mutableMapOf<String, OnnxTensor>(
            "rhythms" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(rhythmTok)), longArrayOf(1, 1)),
            "pitchs" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(pitchTok)), longArrayOf(1, 1)),
            "lifts" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(liftTok)), longArrayOf(1, 1)),
            "articulations" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(artTok)), longArrayOf(1, 1)),
            "slurs" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(slurTok)), longArrayOf(1, 1)),
            "context" to if (step == 0) ctxTensor else reducedCtx,
            "cache_len" to OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(step.toLong())), longArrayOf(1))
          )
          for (i in 0 until numCaches) {
            inputs["cache_in$i"] = caches[i]
          }
          val out = decoder.run(inputs)
          val nextRhythm = argmaxTensor(out.get("out_rhythms").get() as OnnxTensor)
          if (nextRhythm == 2L) break
          val nextPitch = argmaxTensor(out.get("out_pitchs").get() as OnnxTensor)
          val nextLift = argmaxTensor(out.get("out_lifts").get() as OnnxTensor)
          val nextPos = argmaxTensor(out.get("out_positions").get() as OnnxTensor)
          val nextArt = argmaxTensor(out.get("out_articulations").get() as OnnxTensor)
          val nextSlur = argmaxTensor(out.get("out_slurs").get() as OnnxTensor)

          for (i in 0 until numCaches) {
            caches[i] = out.get("cache_out$i").get() as OnnxTensor
          }

          tokens.add(
            mapOf(
              "rhythmId" to nextRhythm.toInt(),
              "pitchId" to nextPitch.toInt(),
              "liftId" to nextLift.toInt(),
              "positionId" to nextPos.toInt(),
              "articulationId" to nextArt.toInt(),
              "slurId" to nextSlur.toInt(),
              "xNorm" to (step.toDouble() / 64.0).coerceIn(0.0, 1.0)
            )
          )
          rhythmTok = nextRhythm
          pitchTok = nextPitch
          liftTok = nextLift
          artTok = nextArt
          slurTok = nextSlur
        }

        stavesOut.add(
          mapOf(
            "yTopNorm" to 0.0,
            "yBottomNorm" to 1.0,
            "xLeftNorm" to 0.0,
            "xRightNorm" to 1.0,
            "tokens" to tokens
          )
        )
      } finally {
        encoder.close()
        decoder.close()
      }

      mapOf(
        "staves" to stavesOut,
        "ocrBoxes" to emptyList<Map<String, Any>>(),
        "imageWidth" to imgW,
        "imageHeight" to imgH
      )
    }
  }

  private fun resolveFile(uriString: String): File {
    return if (uriString.startsWith("file://")) {
      File(Uri.parse(uriString).path!!)
    } else {
      File(uriString)
    }
  }

  private fun argmaxTensor(tensor: OnnxTensor): Long {
    val buf = tensor.floatBuffer
    buf.rewind()
    var bestIdx = 0
    var bestVal = Float.NEGATIVE_INFINITY
    var i = 0
    while (buf.hasRemaining()) {
      val v = buf.get()
      if (v > bestVal) {
        bestVal = v
        bestIdx = i
      }
      i++
    }
    return bestIdx.toLong()
  }
}
