Pod::Spec.new do |s|
  s.name           = 'LiveAudio'
  s.version        = '1.0.0'
  s.summary        = 'Plays live call audio and the ringing tone'
  s.description    = 'Plays live call audio (8 kHz mu-law frames) and the ringing tone for Dialess'
  s.license        = 'UNLICENSED'
  s.author         = 'Dialess'
  s.homepage       = 'https://www.dialess.live'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
