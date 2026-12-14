Pod::Spec.new do |s|
  s.name           = 'HymnSheetOmr'
  s.version        = '0.3.0'
  s.summary        = 'Local Expo module for on-device PDF rendering, sheet analysis, and Vietnamese OCR'
  s.description    = 'Provides native PDFKit page rendering, ZIP extraction, ONNX Runtime C API inference, and Vision Vietnamese text recognition.'
  s.author         = 'HymnSheet'
  s.homepage       = 'https://github.com/nhatdev99/HymnSheet'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/nhatdev99/HymnSheet.git' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.vendored_frameworks = 'Frameworks/onnxruntime.xcframework'
  s.libraries = 'c++'
  s.frameworks = 'Foundation', 'Accelerate', 'CoreML', 'PDFKit', 'Vision', 'CoreGraphics', 'UIKit', 'Compression'
  s.source_files = '*.{h,m,mm,swift}'
  s.exclude_files = 'Frameworks/**/*'
  s.pod_target_xcconfig = {
    'HEADER_SEARCH_PATHS' => '"$(PODS_TARGET_SRCROOT)/Frameworks/onnxruntime.xcframework/ios-arm64/onnxruntime.framework/Headers" "$(PODS_TARGET_SRCROOT)/Frameworks/onnxruntime.xcframework/ios-arm64_x86_64-simulator/onnxruntime.framework/Headers"',
    'CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES' => 'YES'
  }
end
