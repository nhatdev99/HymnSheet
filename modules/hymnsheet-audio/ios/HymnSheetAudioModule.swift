import AVFoundation
import AudioToolbox
import ExpoModulesCore
import Foundation

/// Thread-safe, zero-external-dependency audio engine using Apple's AVAudioUnitSampler
/// backed by the bundled MIT FluidR3 GM subset (Yamaha Grand Piano, Church Organ, Nylon Guitar).
private final class HymnSheetAudioEngine: @unchecked Sendable {
  private let queue = DispatchQueue(label: "com.hymnsheet.audio.engine", qos: .userInteractive)
  private let engine = AVAudioEngine()
  private let melodySampler = AVAudioUnitSampler()
  private let chordSampler = AVAudioUnitSampler()
  private let instrumentMixer = AVAudioMixerNode()
  private let reverb = AVAudioUnitReverb()
  private let clickPlayer = AVAudioPlayerNode()

  private var isConfigured = false
  private var soundBankURL: URL?
  private var loadedMelodyProgram: UInt8 = 255
  private var loadedChordProgram: UInt8 = 255
  private var generation: UInt64 = 0
  private var noteTokenCounter: UInt64 = 0
  private var melodyNoteTokens: [UInt8: UInt64] = [:]
  private var chordNoteTokens: [UInt8: UInt64] = [:]

  private var accentClickBuffer: AVAudioPCMBuffer?
  private var beatClickBuffer: AVAudioPCMBuffer?

  private func programForInstrument(_ instrument: String) -> UInt8 {
    switch instrument {
    case "organ":
      return 19 // Church Organ
    case "guitar":
      return 24 // Nylon String Guitar
    default:
      return 0  // Yamaha Grand Piano
    }
  }

  private func reverbMixForInstrument(_ instrument: String) -> Float {
    switch instrument {
    case "organ":
      return 28.0
    case "guitar":
      return 14.0
    default:
      return 16.0
    }
  }

  private func locateSoundBankURL() -> URL? {
    if let existing = soundBankURL {
      return existing
    }

    let candidateBundles: [Bundle] = [
      Bundle(for: HymnSheetAudioEngine.self),
      Bundle.main,
    ] + Bundle.allBundles

    for bundle in candidateBundles {
      if let resBundleURL = bundle.url(forResource: "HymnSheetAudioResources", withExtension: "bundle"),
         let resBundle = Bundle(url: resBundleURL),
         let sf2 = resBundle.url(forResource: "hymnsheet-instruments", withExtension: "sf2") {
        soundBankURL = sf2
        return sf2
      }
      if let sf2 = bundle.url(forResource: "hymnsheet-instruments", withExtension: "sf2") {
        soundBankURL = sf2
        return sf2
      }
    }
    return nil
  }

  private func buildClickBuffer(frequency: Double, gain: Float) -> AVAudioPCMBuffer? {
    let sampleRate: Double = 44100.0
    let frameCount = AVAudioFrameCount(sampleRate * 0.032) // 32 ms crisp woodblock tick
    guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1),
          let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frameCount) else {
      return nil
    }
    buffer.frameLength = frameCount
    guard let channel = buffer.floatChannelData?[0] else {
      return nil
    }
    for i in 0..<Int(frameCount) {
      let t = Double(i) / sampleRate
      let env = exp(-t * 140.0)
      let attack = min(1.0, t / 0.0012)
      let tone = sin(2.0 * Double.pi * frequency * t) + 0.35 * sin(2.0 * Double.pi * frequency * 2.4 * t)
      channel[i] = Float(tone * env * attack) * gain
    }
    return buffer
  }

  private func configureSessionAndGraphIfNeeded() {
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      try session.setActive(true)
    } catch {
      // Continue gracefully; simulator or restricted audio route may still permit playback
    }

    if !isConfigured {
      engine.attach(melodySampler)
      engine.attach(chordSampler)
      engine.attach(instrumentMixer)
      engine.attach(reverb)
      engine.attach(clickPlayer)

      reverb.loadFactoryPreset(.mediumHall)
      reverb.wetDryMix = 16.0

      // FluidR3 Yamaha Grand Piano has -14 dB preset attenuation; balance melody forward with clear warm chords
      melodySampler.masterGain = 2.0
      chordSampler.masterGain = -1.0

      // Mix both samplers through a dedicated AVAudioMixerNode BEFORE the single-input AVAudioUnitReverb
      engine.connect(melodySampler, to: instrumentMixer, fromBus: 0, toBus: 0, format: nil)
      engine.connect(chordSampler, to: instrumentMixer, fromBus: 0, toBus: 1, format: nil)
      engine.connect(instrumentMixer, to: reverb, format: nil)
      engine.connect(reverb, to: engine.mainMixerNode, format: nil)

      if let clickFmt = AVAudioFormat(standardFormatWithSampleRate: 44100.0, channels: 1) {
        engine.connect(clickPlayer, to: engine.mainMixerNode, format: clickFmt)
      }
      accentClickBuffer = buildClickBuffer(frequency: 1320.0, gain: 0.42)
      beatClickBuffer = buildClickBuffer(frequency: 880.0, gain: 0.26)

      isConfigured = true
    }

    if !engine.isRunning {
      do {
        try engine.start()
      } catch {
        // Ignore transient start failure; next call retries cleanly
      }
    }
  }

  private func ensureInstrumentLoaded(_ instrument: String, forChord: Bool) {
    let targetProgram = programForInstrument(instrument)
    reverb.wetDryMix = reverbMixForInstrument(instrument)

    if forChord {
      if loadedChordProgram == targetProgram { return }
    } else {
      if loadedMelodyProgram == targetProgram { return }
    }

    guard let sf2URL = locateSoundBankURL() else { return }
    let sampler = forChord ? chordSampler : melodySampler
    do {
      try sampler.loadSoundBankInstrument(
        at: sf2URL,
        program: targetProgram,
        bankMSB: UInt8(kAUSampler_DefaultMelodicBankMSB),
        bankLSB: UInt8(kAUSampler_DefaultBankLSB)
      )
      if forChord {
        loadedChordProgram = targetProgram
      } else {
        loadedMelodyProgram = targetProgram
      }
    } catch {
      // Keep previous instrument active if reload fails
    }
  }

  func warmUp(instrument: String) {
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      self.ensureInstrumentLoaded(instrument, forChord: false)
      self.ensureInstrumentLoaded(instrument, forChord: true)
    }
  }

  func noteOn(
    midi: Int,
    velocity: Double,
    instrument: String,
    durationMs: Double,
    isChord: Bool,
    delayMs: Double = 0
  ) {
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      self.ensureInstrumentLoaded(instrument, forChord: isChord)

      let clampedNote = UInt8(max(21, min(108, midi)))
      // Keep FluidR3 velocity above 65 so notes never fall into the heavily lowpassed 0..64 whisper layer
      let clampedVel: UInt8 = isChord
        ? UInt8(max(66, min(114, Int((velocity * 116.0).rounded()))))
        : UInt8(max(72, min(127, Int((velocity * 124.0).rounded()))))
      let sampler = isChord ? self.chordSampler : self.melodySampler
      let currentGen = self.generation

      self.noteTokenCounter &+= 1
      let token = self.noteTokenCounter
      if isChord {
        self.chordNoteTokens[clampedNote] = token
      } else {
        self.melodyNoteTokens[clampedNote] = token
      }

      let startDelaySec = max(0.0, min(2.0, delayMs / 1000.0))
      let holdSec = max(0.06, min(10.0, durationMs / 1000.0))

      if startDelaySec <= 0.001 {
        sampler.startNote(clampedNote, withVelocity: clampedVel, onChannel: 0)
      } else {
        self.queue.asyncAfter(deadline: .now() + startDelaySec) { [weak self] in
          guard let self, self.generation == currentGen else { return }
          let activeToken = isChord ? self.chordNoteTokens[clampedNote] : self.melodyNoteTokens[clampedNote]
          guard activeToken == token else { return }
          sampler.startNote(clampedNote, withVelocity: clampedVel, onChannel: 0)
        }
      }

      self.queue.asyncAfter(deadline: .now() + startDelaySec + holdSec) { [weak self] in
        guard let self, self.generation == currentGen else { return }
        let activeToken = isChord ? self.chordNoteTokens[clampedNote] : self.melodyNoteTokens[clampedNote]
        guard activeToken == token else { return }
        sampler.stopNote(clampedNote, onChannel: 0)
      }
    }
  }

  func playChord(
    midis: [Int],
    velocity: Double,
    instrument: String,
    durationMs: Double,
    strumMs: Double,
    delayMs: Double = 0
  ) {
    guard !midis.isEmpty else { return }
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      self.ensureInstrumentLoaded(instrument, forChord: true)

      let currentGen = self.generation
      // Map chords into FluidR3's open, warm mid-velocity zones (66..114) so phone speakers reproduce harmony clearly
      let clampedVel = UInt8(max(66, min(114, Int((velocity * 116.0).rounded()))))
      let holdSec = max(0.08, min(10.0, durationMs / 1000.0))
      let stepSec = max(0.0, min(0.06, strumMs / 1000.0))
      let baseDelaySec = max(0.0, min(2.0, delayMs / 1000.0))

      for (idx, rawMidi) in midis.enumerated() {
        let note = UInt8(max(21, min(108, rawMidi)))
        let delaySec = baseDelaySec + stepSec * Double(idx)
        self.noteTokenCounter &+= 1
        let token = self.noteTokenCounter
        self.chordNoteTokens[note] = token

        if delaySec <= 0.001 {
          self.chordSampler.startNote(note, withVelocity: clampedVel, onChannel: 0)
        } else {
          self.queue.asyncAfter(deadline: .now() + delaySec) { [weak self] in
            guard let self, self.generation == currentGen, self.chordNoteTokens[note] == token else { return }
            self.chordSampler.startNote(note, withVelocity: clampedVel, onChannel: 0)
          }
        }
        self.queue.asyncAfter(deadline: .now() + delaySec + holdSec) { [weak self] in
          guard let self, self.generation == currentGen, self.chordNoteTokens[note] == token else { return }
          self.chordSampler.stopNote(note, onChannel: 0)
        }
      }
    }
  }

  func playClick(accented: Bool, delayMs: Double = 0) {
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      let currentGen = self.generation
      let startDelaySec = max(0.0, min(2.0, delayMs / 1000.0))
      let trigger = { [weak self] in
        guard let self, self.generation == currentGen else { return }
        guard let buf = accented ? self.accentClickBuffer : self.beatClickBuffer else { return }
        if !self.clickPlayer.isPlaying {
          self.clickPlayer.play()
        }
        self.clickPlayer.scheduleBuffer(buf, at: nil, options: .interrupts, completionHandler: nil)
      }
      if startDelaySec <= 0.001 {
        trigger()
      } else {
        self.queue.asyncAfter(deadline: .now() + startDelaySec, execute: trigger)
      }
    }
  }

  func stopAll() {
    queue.async { [weak self] in
      guard let self else { return }
      self.generation &+= 1
      self.melodyNoteTokens.removeAll()
      self.chordNoteTokens.removeAll()
      guard self.isConfigured else { return }
      // MIDI CC 123 (All Notes Off) + CC 120 (All Sound Off) on both samplers
      self.melodySampler.sendController(123, withValue: 0, onChannel: 0)
      self.melodySampler.sendController(120, withValue: 0, onChannel: 0)
      self.chordSampler.sendController(123, withValue: 0, onChannel: 0)
      self.chordSampler.sendController(120, withValue: 0, onChannel: 0)
      if self.clickPlayer.isPlaying {
        self.clickPlayer.stop()
      }
    }
  }
}

private final class HymnSheetTunerEngine {
  private var inputEngine: AVAudioEngine?
  private let lock = NSLock()
  private var latestFreqHz: Double = 0
  private var latestTimestamp: TimeInterval = 0
  private var running = false

  func start() -> Bool {
    lock.lock()
    if running {
      lock.unlock()
      return true
    }
    lock.unlock()

    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(
        .playAndRecord,
        mode: .measurement,
        options: [.defaultToSpeaker, .mixWithOthers]
      )
      try session.setActive(true)
    } catch {
      return false
    }

    let engine = AVAudioEngine()
    let inputNode = engine.inputNode
    let format = inputNode.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { return false }

    inputNode.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      guard let self, let channelData = buffer.floatChannelData?[0] else { return }
      let frameCount = Int(buffer.frameLength)
      let freq = self.detectPitch(samples: channelData, count: frameCount, sampleRate: format.sampleRate)
      self.lock.lock()
      if freq > 0 {
        self.latestFreqHz = freq
        self.latestTimestamp = Date().timeIntervalSince1970
      } else if Date().timeIntervalSince1970 - self.latestTimestamp > 0.6 {
        self.latestFreqHz = 0
      }
      self.lock.unlock()
    }

    do {
      try engine.start()
      lock.lock()
      self.inputEngine = engine
      self.running = true
      self.latestFreqHz = 0
      lock.unlock()
      return true
    } catch {
      inputNode.removeTap(onBus: 0)
      return false
    }
  }

  func stop() {
    lock.lock()
    let eng = self.inputEngine
    self.inputEngine = nil
    self.running = false
    self.latestFreqHz = 0
    lock.unlock()
    if let eng {
      eng.inputNode.removeTap(onBus: 0)
      eng.stop()
    }
  }

  func getFrequency() -> Double {
    lock.lock()
    let age = Date().timeIntervalSince1970 - latestTimestamp
    let freq = age <= 0.75 ? latestFreqHz : 0
    lock.unlock()
    return freq
  }

  private func detectPitch(samples: UnsafePointer<Float>, count: Int, sampleRate: Double) -> Double {
    guard count >= 512 else { return 0 }
    var rms: Double = 0
    for i in 0..<count {
      let v = Double(samples[i])
      rms += v * v
    }
    rms = sqrt(rms / Double(count))
    if rms < 0.012 { return 0 }

    let minLag = max(16, Int(sampleRate / 900.0))
    let maxLag = min(count / 2, Int(ceil(sampleRate / 65.0)))
    if maxLag <= minLag { return 0 }

    var bestLag = -1
    var bestCorr: Double = 0
    var corrs = [Double](repeating: 0, count: maxLag + 1)

    for lag in minLag...maxLag {
      var sum: Double = 0
      var normA: Double = 0
      var normB: Double = 0
      let limit = count - lag
      var i = 0
      while i < limit {
        let a = Double(samples[i])
        let b = Double(samples[i + lag])
        sum += a * b
        normA += a * a
        normB += b * b
        i += 2 // stride 2 for low CPU overhead on real-time audio thread
      }
      let denom = sqrt(normA * normB)
      let c = denom > 1e-8 ? sum / denom : 0
      corrs[lag] = c
      if c > bestCorr {
        bestCorr = c
        bestLag = lag
      }
    }

    guard bestLag >= 0, bestCorr >= 0.72 else { return 0 }

    var refinedLag = Double(bestLag)
    if bestLag > minLag && bestLag < maxLag {
      let y0 = corrs[bestLag - 1]
      let y1 = corrs[bestLag]
      let y2 = corrs[bestLag + 1]
      let denom = 2.0 * (2.0 * y1 - y0 - y2)
      if abs(denom) > 1e-6 {
        refinedLag = Double(bestLag) + (y2 - y0) / denom
      }
    }
    return sampleRate / refinedLag
  }
}

public class HymnSheetAudioModule: Module {
  private let audioEngine = HymnSheetAudioEngine()
  private let tunerEngine = HymnSheetTunerEngine()

  public func definition() -> ModuleDefinition {
    let engine = self.audioEngine
    let tuner = self.tunerEngine

    Name("HymnSheetAudio")

    Function("warmUp") { (instrument: String) in
      engine.warmUp(instrument: instrument)
    }

    Function("noteOn") { (midi: Int, velocity: Double, instrument: String, durationMs: Double, isChord: Bool, delayMs: Double?) in
      engine.noteOn(
        midi: midi,
        velocity: velocity,
        instrument: instrument,
        durationMs: durationMs,
        isChord: isChord,
        delayMs: delayMs ?? 0
      )
    }

    Function("playChord") { (midis: [Int], velocity: Double, instrument: String, durationMs: Double, strumMs: Double, delayMs: Double?) in
      engine.playChord(
        midis: midis,
        velocity: velocity,
        instrument: instrument,
        durationMs: durationMs,
        strumMs: strumMs,
        delayMs: delayMs ?? 0
      )
    }

    Function("playClick") { (accented: Bool, delayMs: Double?) in
      engine.playClick(accented: accented, delayMs: delayMs ?? 0)
    }

    Function("stopAll") {
      engine.stopAll()
    }

    Function("startTuner") { () -> Bool in
      return tuner.start()
    }

    Function("stopTuner") {
      tuner.stop()
    }

    Function("getTunerFrequency") { () -> Double in
      return tuner.getFrequency()
    }
  }
}
