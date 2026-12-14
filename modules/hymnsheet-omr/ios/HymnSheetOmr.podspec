Pod::Spec.new do |s|
  s.name           = 'HymnSheetOmr'
  s.version        = '0.3.0'
  s.summary        = 'Local Expo module for on-device PDF rendering, sheet analysis, and Vietnamese OCR'
  s.description    = 'Provides native PDFKit page rendering, ZIP extraction, ONNX Runtime inference, and Vision Vietnamese text recognition.'
  s.author         = 'HymnSheet'
  s.homepage       = 'https://github.com/nhatdev99/HymnSheet'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/nhatdev99/HymnSheet.git' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.dependency 'onnxruntime-objc', '~> 1.21.0'

  s.frameworks = 'PDFKit', 'Vision', 'CoreGraphics', 'UIKit', 'Compression'
  s.source_files = '**/*.{h,m,mm,swift}'
end
