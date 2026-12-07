Pod::Spec.new do |s|
  s.name           = 'LiveCardDetector'
  s.version        = '1.0.0'
  s.summary        = 'Live trading-card rectangle detector (Apple Vision)'
  s.description    = 'Finds a card-shaped quadrilateral in live camera frames. Capture stays full-resolution and uncropped.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Vision', 'UIKit'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
