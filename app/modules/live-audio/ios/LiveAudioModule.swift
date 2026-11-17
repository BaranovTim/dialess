import AVFoundation
import ExpoModulesCore

// Live call audio for the call screen: the ringing tone while the phone rings, then both sides
// of the call (the business and Dialess) from 8 kHz mu-law frames. Nothing is recorded.
public class LiveAudioModule: Module {
  private let engine = AVAudioEngine()
  private let voices = [AVAudioPlayerNode(), AVAudioPlayerNode()] // 0 = business, 1 = Dialess
  private let ringer = AVAudioPlayerNode()
  private let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 8000, channels: 1, interleaved: false)!
  private var wired = false
  private var running = false
  private var ringing = false
  private var muted = false
  private var queued = [0, 0]
  private let lock = NSLock()
  private var observers: [NSObjectProtocol] = []
  private lazy var ringBuffer: AVAudioPCMBuffer = makeRing()
  private let speech = AVSpeechSynthesizer()

  private static let ulaw: [Float] = (0..<256).map { i -> Float in
    let u = ~UInt8(i)
    let sign = u & 0x80, exp = Int((u >> 4) & 7), man = Int(u & 0x0f)
    let s = (((man << 3) + 0x84) << exp) - 0x84
    return Float(sign != 0 ? -s : s) / 32768
  }

  public func definition() -> ModuleDefinition {
    Name("LiveAudio")

    Function("start") { () -> Bool in
      return self.startEngine()
    }
    Function("stop") {
      self.stopEngine()
    }
    Function("setMuted") { (on: Bool) in
      self.muted = on
      self.engine.mainMixerNode.outputVolume = on ? 0 : 1
      if on { self.speech.stopSpeaking(at: .immediate) }
    }
    Function("setRinging") { (on: Bool) in
      self.setRing(on)
    }
    Function("push") { (track: Int, payload: String) in
      self.push(track: track, payload: payload)
    }
    // Reads a translated line aloud. who: "ai" or "business" (two different voices).
    Function("speak") { (text: String, lang: String, who: String) in
      self.say(text, lang: lang, who: who)
    }
    Function("stopSpeaking") {
      self.speech.stopSpeaking(at: .immediate)
    }

    OnDestroy {
      self.stopEngine()
    }
  }

  private func wire() {
    if wired { return }
    wired = true
    for node in voices + [ringer] {
      engine.attach(node)
      engine.connect(node, to: engine.mainMixerNode, format: format)
    }
  }

  @discardableResult
  private func startEngine() -> Bool {
    do {
      let session = AVAudioSession.sharedInstance()
      // .playback: heard even with the silent switch on, like a phone call.
      try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
      try session.setActive(true)
      wire()
      engine.mainMixerNode.outputVolume = muted ? 0 : 1
      if !engine.isRunning {
        engine.prepare()
        try engine.start()
      }
      for v in voices where !v.isPlaying { v.play() }
      if !running { observe() }
      running = true
      if ringing { ringing = false; setRing(true) }
      return true
    } catch {
      NSLog("[LiveAudio] could not start: \(error)")
      return false
    }
  }

  private func say(_ text: String, lang: String, who: String) {
    if muted || text.isEmpty { return }
    if !running { try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers]); try? AVAudioSession.sharedInstance().setActive(true) } // sets the .playback session, so the silent switch doesn't mute it
    let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix(lang.lowercased()) }
    let u = AVSpeechUtterance(string: text)
    let v = who == "ai" ? (voices.count > 1 ? voices[1] : voices.first) : voices.first
    u.voice = v ?? AVSpeechSynthesisVoice(language: lang)
    u.pitchMultiplier = who == "ai" ? 1.15 : 0.9
    u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.03
    speech.speak(u)
  }

  private func stopEngine() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    if !running && !engine.isRunning { return }
    running = false
    ringing = false
    ringer.stop()
    voices.forEach { $0.stop() }
    lock.lock(); queued = [0, 0]; lock.unlock()
    engine.stop()
    // The last translated line may still be playing after the call ends: let it finish.
    if !speech.isSpeaking { try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation]) }
  }

  // Dictation (speech recognition) or a phone call can reconfigure or interrupt the audio: start again after.
  private func observe() {
    let nc = NotificationCenter.default
    observers.append(nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
      self?.restart()
    })
    observers.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
      guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
            AVAudioSession.InterruptionType(rawValue: raw) == .ended else { return }
      self?.restart()
    })
  }

  private func restart() {
    guard running else { return }
    lock.lock(); queued = [0, 0]; lock.unlock()
    let ring = ringing
    ringing = false
    ringer.stop()
    voices.forEach { $0.stop() }
    startEngine()
    if ring { setRing(true) }
  }

  // European ringback (Lithuania): 425 Hz, 1 s on, 4 s off.
  private func makeRing() -> AVAudioPCMBuffer {
    let rate = 8000.0, n = AVAudioFrameCount(rate * 5), on = Int(rate), fade = rate * 0.02
    let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: n)!
    buf.frameLength = n
    let d = buf.floatChannelData![0]
    for i in 0..<Int(n) {
      if i < on {
        let env = min(1.0, Double(i) / fade, Double(on - i) / fade)
        d[i] = Float(0.22 * env * sin(2 * Double.pi * 425 * Double(i) / rate))
      } else {
        d[i] = 0
      }
    }
    return buf
  }

  private func setRing(_ on: Bool) {
    if on == ringing { return }
    ringing = on
    if on {
      guard running || startEngine() else { return }
      ringer.scheduleBuffer(ringBuffer, at: nil, options: [.loops, .interrupts], completionHandler: nil)
      ringer.play()
    } else {
      ringer.stop()
    }
  }

  private func push(track: Int, payload: String) {
    guard running, track == 0 || track == 1, let data = Data(base64Encoded: payload), !data.isEmpty else { return }
    let player = voices[track]
    lock.lock()
    let backlog = queued[track]
    lock.unlock()
    if backlog > 50 { return } // over a second behind: skip until it catches up

    if backlog == 0 {
      // Starting (or after a gap): a short cushion of silence absorbs network jitter.
      let pad = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 800)!
      pad.frameLength = 800
      memset(pad.floatChannelData![0], 0, 800 * MemoryLayout<Float>.size)
      schedule(pad, on: player, track: track)
    }
    let n = AVAudioFrameCount(data.count)
    guard let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: n) else { return }
    buf.frameLength = n
    let out = buf.floatChannelData![0]
    data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      for i in 0..<Int(n) { out[i] = LiveAudioModule.ulaw[Int(raw[i])] }
    }
    schedule(buf, on: player, track: track)
    if !player.isPlaying && engine.isRunning { player.play() }
  }

  private func schedule(_ buf: AVAudioPCMBuffer, on player: AVAudioPlayerNode, track: Int) {
    lock.lock(); queued[track] += 1; lock.unlock()
    player.scheduleBuffer(buf, completionCallbackType: .dataConsumed) { [weak self] _ in
      guard let self = self else { return }
      self.lock.lock()
      self.queued[track] = max(0, self.queued[track] - 1)
      self.lock.unlock()
    }
  }
}
