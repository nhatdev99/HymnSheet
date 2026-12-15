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
  private let reverb = AVAudioUnitReverb()
  private let clickPlayer = AVAudioPlayerNode()

  private var isConfigured = false
  private var soundBankURL: URL?
  private var loadedMelodyProgram: UInt8 = 255
  private var loadedChordProgram: UInt8 = 255
  private var generation: UInt64 = 0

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
      return 30.0
    case "guitar":
      return 14.0
    default:
      return 18.0
    }
  }

  private func locateSoundBankURL() -> URL? {
    if let existing = soundBankURL {
      return existing
    }
    let moduleBundle = Bundle(for: HymnSheetAudioEngine.self)
    if let resBundleURL = moduleBundle.url(forResource: "HymnSheetAudioResources", withExtension: "bundle"),
       let resBundle = Bundle(url: resBundleURL),
       let sf2 = resBundle.url(forResource: "hymnsheet-instruments", withExtension: "sf2") {
      soundBankURL = sf2
      return sf2
    }
    if let sf2 = moduleBundle.url(forResource: "hymnsheet-instruments", withExtension: "sf2") {
      soundBankURL = sf2
      return sf2
    }
    if let sf2 = Bundle.main.url(forResource: "hymnsheet-instruments", withExtension: "sf2") {
      soundBankURL = sf2
      return sf2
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
      engine.attach(reverb)
      engine.attach(clickPlayer)

      reverb.loadFactoryPreset(.mediumHall)
      reverb.wetDryMix = 18.0

      // Melody sits slightly forward, chords sit warmly underneath
      melodySampler.masterGain = 0.0
      chordSampler.masterGain = -3.5

      engine.connect(melodySampler, to: reverb, format: nil)
      engine.connect(chordSampler, to: reverb, format: nil)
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
        bankMSB: 0x79,
        bankLSB: 0x00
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

  func noteOn(midi: Int, velocity: Double, instrument: String, durationMs: Double, isChord: Bool) {
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      self.ensureInstrumentLoaded(instrument, forChord: isChord)

      let clampedNote = UInt8(max(21, min(108, midi)))
      let clampedVel = UInt8(max(12, min(127, Int((velocity * 118.0).rounded()))))
      let sampler = isChord ? self.chordSampler : self.melodySampler
      let currentGen = self.generation

      sampler.startNote(clampedNote, withVelocity: clampedVel, onChannel: 0)

      let holdSec = max(0.06, min(10.0, durationMs / 1000.0))
      self.queue.asyncAfter(deadline: .now() + holdSec) { [weak self] in
        guard let self, self.generation == currentGen else { return }
        sampler.stopNote(clampedNote, onChannel: 0)
      }
    }
  }

  func playChord(midis: [Int], velocity: Double, instrument: String, durationMs: Double, strumMs: Double) {
    guard !midis.isEmpty else { return }
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      self.ensureInstrumentLoaded(instrument, forChord: true)

      let currentGen = self.generation
      let clampedVel = UInt8(max(10, min(110, Int((velocity * 108.0).rounded()))))
      let holdSec = max(0.08, min(10.0, durationMs / 1000.0))
      let stepSec = max(0.0, min(0.06, strumMs / 1000.0))

      for (idx, rawMidi) in midis.enumerated() {
        let note = UInt8(max(21, min(108, rawMidi)))
        let delaySec = stepSec * Double(idx)
        if delaySec <= 0.001 {
          self.chordSampler.startNote(note, withVelocity: clampedVel, onChannel: 0)
        } else {
          self.queue.asyncAfter(deadline: .now() + delaySec) { [weak self] in
            guard let self, self.generation == currentGen else { return }
            self.chordSampler.startNote(note, withVelocity: clampedVel, onChannel: 0)
          }
        }
        self.queue.asyncAfter(deadline: .now() + delaySec + holdSec) { [weak self] in
          guard let self, self.generation == currentGen else { return }
          self.chordSampler.stopNote(note, onChannel: 0)
        }
      }
    }
  }

  func playClick(accented: Bool) {
    queue.async { [weak self] in
      guard let self else { return }
      self.configureSessionAndGraphIfNeeded()
      guard let buf = accented ? self.accentClickBuffer : self.beatClickBuffer else { return }
      if !self.clickPlayer.isPlaying {
        self.clickPlayer.play()
      }
      self.clickPlayer.scheduleBuffer(buf, at: nil, options: .interrupts, completionHandler: nil)
    }
  }

  func stopAll() {
    queue.async { [weak self] in
      guard let self else { return }
      self.generation &+= 1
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

public class HymnSheetAudioModule: Module {
  private let audioEngine = HymnSheetAudioEngine()

  public func definition() -> ModuleDefinition {
    let engine = self.audioEngine

    Name("HymnSheetAudio")

    Function("warmUp") { (instrument: String) in
      engine.warmUp(instrument: instrument)
    }

    Function("noteOn") { (midi: Int, velocity: Double, instrument: String, durationMs: Double, isChord: Bool) in
      engine.noteOn(
        midi: midi,
        velocity: velocity,
        instrument: instrument,
        durationMs: durationMs,
        isChord: isChord
      )
    }

    Function("playChord") { (midis: [Int], velocity: Double, instrument: String, durationMs: Double, strumMs: Double) in
      engine.playChord(
        midis: midis,
        velocity: velocity,
        instrument: instrument,
        durationMs: durationMs,
        strumMs: strumMs
      )
    }

    Function("playClick") { (accented: Bool) in
      engine.playClick(accented: accented)
    }

    Function("stopAll") {
      engine.stopAll()
    }
  }
}
