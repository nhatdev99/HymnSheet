Pod::Spec.new do |s|
  s.name           = 'HymnSheetAudio'
  s.version        = '0.4.0'
  s.summary        = 'Local Expo module for real-instrument SoundFont playback (Piano, Church Organ, Guitar) and low-latency metronome'
  s.description    = 'Uses Apple AVFoundation AVAudioUnitSampler with bundled MIT FluidR3 GM subset samples and AVAudioUnitReverb.'
  s.author         = 'HymnSheet'
  s.homepage       = 'https://github.com/nhatdev99/HymnSheet'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/nhatdev99/HymnSheet.git' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'Foundation', 'AVFoundation', 'AudioToolbox'
  s.source_files = '*.swift'
  s.resource_bundles = {
    'HymnSheetAudioResources' => ['Resources/*.sf2', 'Resources/FLUIDR3_LICENSE.txt']
  }
end
