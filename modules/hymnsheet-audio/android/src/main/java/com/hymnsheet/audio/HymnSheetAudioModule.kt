package com.hymnsheet.audio

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.tanh

private class SynthVoice(
  val freq: Double,
  val velocity: Double,
  val instrument: String,
  val totalSamples: Int,
  val delaySamples: Int = 0,
  val isClick: Boolean = false,
) {
  var samplePos: Int = -delaySamples
  var phase: Double = 0.0
  val releaseSamples: Int = when {
    isClick -> 600
    instrument == "organ" -> 3500
    instrument == "guitar" -> 5000
    else -> 4400
  }
  @Volatile var releasing: Boolean = false
  var releasePos: Int = 0
}

class HymnSheetAudioModule : Module() {
  private val sampleRate = 44100
  private val voices = CopyOnWriteArrayList<SynthVoice>()
  @Volatile private var running = false
  private var audioThread: Thread? = null

  private fun ensureEngineRunning() {
    if (running) return
    running = true
    val thread = Thread {
      val minBuf = AudioTrack.getMinBufferSize(
        sampleRate,
        AudioFormat.CHANNEL_OUT_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
      )
      val bufFrames = maxOf(1024, minBuf / 2)
      val track = AudioTrack.Builder()
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build(),
        )
        .setAudioFormat(
          AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(sampleRate)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build(),
        )
        .setBufferSizeInBytes(bufFrames * 2)
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()

      val pcm = ShortArray(bufFrames)
      var idleChunks = 0
      track.play()

      try {
        while (running) {
          if (voices.isEmpty()) {
            idleChunks++
            if (idleChunks > 40) {
              Thread.sleep(16)
              continue
            }
            pcm.fill(0)
            track.write(pcm, 0, pcm.size)
            continue
          }
          idleChunks = 0

          val toRemove = ArrayList<SynthVoice>()
          for (i in pcm.indices) {
            var mix = 0.0
            for (v in voices) {
              if (v.samplePos < 0) {
                v.samplePos++
                continue
              }
              val t = v.samplePos.toDouble() / sampleRate.toDouble()
              val env: Double = if (v.isClick) {
                min(1.0, t / 0.0012) * exp(-t * 140.0)
              } else if (v.releasing) {
                val r = 1.0 - (v.releasePos.toDouble() / v.releaseSamples.toDouble())
                v.releasePos++
                if (r <= 0.0) {
                  toRemove.add(v)
                  continue
                }
                r * r
              } else {
                val baseEnv = when (v.instrument) {
                  "organ" -> min(1.0, t / 0.025)
                  "guitar" -> min(1.0, t / 0.005) * exp(-t * 2.8)
                  else -> min(1.0, t / 0.006) * exp(-t * 1.9)
                }
                if (v.samplePos >= v.totalSamples) {
                  v.releasing = true
                }
                baseEnv
              }

              if (v.isClick && v.samplePos >= v.totalSamples) {
                toRemove.add(v)
                continue
              }

              val p = v.phase
              val sample = when {
                v.isClick -> sin(p) + 0.35 * sin(p * 2.4)
                v.instrument == "organ" ->
                  0.42 * sin(p) + 0.24 * sin(p * 2.0) + 0.14 * sin(p * 0.5) + 0.11 * sin(p * 3.0) + 0.08 * sin(p * 4.0)
                v.instrument == "guitar" ->
                  0.58 * sin(p) + 0.28 * sin(p * 2.0) * exp(-t * 3.5) + 0.14 * sin(p * 3.0) * exp(-t * 5.0)
                else ->
                  0.54 * sin(p) + 0.26 * sin(p * 2.0) * exp(-t * 2.4) + 0.14 * sin(p * 3.0) * exp(-t * 4.2) + 0.06 * sin(p * 4.0) * exp(-t * 6.0)
              }

              v.phase += 2.0 * PI * v.freq / sampleRate.toDouble()
              v.samplePos++
              mix += sample * env * v.velocity
            }
            val clipped = tanh(mix * 0.55)
            pcm[i] = (clipped * 30000.0).toInt().coerceIn(-32767, 32767).toShort()
          }
          if (toRemove.isNotEmpty()) {
            voices.removeAll(toRemove.toSet())
          }
          track.write(pcm, 0, pcm.size)
        }
      } catch (_: Throwable) {
        // Shutdown safely
      } finally {
        try {
          track.stop()
          track.release()
        } catch (_: Throwable) {
        }
      }
    }
    thread.isDaemon = true
    thread.start()
    audioThread = thread
  }

  private fun midiToHz(midi: Int): Double = 440.0 * 2.0.pow((midi - 69) / 12.0)

  override fun definition() = ModuleDefinition {
    Name("HymnSheetAudio")

    Function("warmUp") { _: String ->
      ensureEngineRunning()
    }

    Function("noteOn") { midi: Int, velocity: Double, instrument: String, durationMs: Double, isChord: Boolean ->
      ensureEngineRunning()
      while (voices.size >= 16) voices.removeAt(0)
      val scale = if (isChord) 0.52 else 0.85
      voices.add(
        SynthVoice(
          freq = midiToHz(midi.coerceIn(21, 108)),
          velocity = velocity.coerceIn(0.1, 1.0) * scale,
          instrument = instrument,
          totalSamples = ((durationMs.coerceIn(50.0, 9000.0) / 1000.0) * sampleRate).toInt(),
        ),
      )
    }

    Function("playChord") { midis: List<Int>, velocity: Double, instrument: String, durationMs: Double, strumMs: Double ->
      ensureEngineRunning()
      val total = ((durationMs.coerceIn(60.0, 9000.0) / 1000.0) * sampleRate).toInt()
      val vel = velocity.coerceIn(0.1, 1.0) * 0.42
      midis.forEachIndexed { idx, m ->
        while (voices.size >= 16) voices.removeAt(0)
        val delay = ((strumMs.coerceIn(0.0, 50.0) * idx / 1000.0) * sampleRate).toInt()
        voices.add(SynthVoice(midiToHz(m.coerceIn(21, 108)), vel, instrument, total, delay))
      }
    }

    Function("playClick") { accented: Boolean ->
      ensureEngineRunning()
      voices.add(
        SynthVoice(
          freq = if (accented) 1320.0 else 880.0,
          velocity = if (accented) 0.45 else 0.28,
          instrument = "click",
          totalSamples = (0.032 * sampleRate).toInt(),
          isClick = true,
        ),
      )
    }

    Function("stopAll") {
      for (v in voices) {
        v.releasing = true
      }
    }
  }
}
