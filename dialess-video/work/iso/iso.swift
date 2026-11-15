import AVFoundation
import AudioToolbox
let args = CommandLine.arguments
let inURL = URL(fileURLWithPath: args[1]), outURL = URL(fileURLWithPath: args[2])
let wet: Float = args.count > 3 ? Float(args[3])! : 100
let inFile = try! AVAudioFile(forReading: inURL)
let fmt = inFile.processingFormat
let engine = AVAudioEngine()
let player = AVAudioPlayerNode()
let desc = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: 0x766f6973 /* 'vois' */, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
let fx = AVAudioUnitEffect(audioComponentDescription: desc)
engine.attach(player); engine.attach(fx)
engine.connect(player, to: fx, format: fmt)
engine.connect(fx, to: engine.mainMixerNode, format: fmt)
AudioUnitSetParameter(fx.audioUnit, 0, kAudioUnitScope_Global, 0, wet, 0)
try! engine.enableManualRenderingMode(.offline, format: fmt, maximumFrameCount: 4096)
try! engine.start()
player.scheduleFile(inFile, at: nil)
player.play()
let outFile = try! AVAudioFile(forWriting: outURL, settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: fmt.sampleRate, AVNumberOfChannelsKey: fmt.channelCount, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true])
let buf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
let total = inFile.length + 24000
while engine.manualRenderingSampleTime < total {
  let n = min(4096, AVAudioFrameCount(total - engine.manualRenderingSampleTime))
  let st = try! engine.renderOffline(n, to: buf)
  if st == .success { try! outFile.write(from: buf) } else if st == .error { print("err"); break }
}
print("ok", inFile.length, fmt.sampleRate, fmt.channelCount)
