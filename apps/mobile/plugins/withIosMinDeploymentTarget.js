const { withPodfile } = require("expo/config-plugins");
const { mergeContents } = require("@expo/config-plugins/build/utils/generateCode");

/** Xcode 27 rejects pod targets below iOS 15. SDK 58's floor is 16.4. */
const XCODE27_FLOOR = "15.1";
const SDK58_TARGET = "16.4";

const SNIPPET = `
    # Raise any pod IPHONEOS_DEPLOYMENT_TARGET below ${XCODE27_FLOOR}
    # (Xcode 27 refuses < iOS 15) up to SDK 58's ${SDK58_TARGET} floor.
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        next if current.nil? || current.to_s.empty? || current.to_s.start_with?('$')
        begin
          if Gem::Version.new(current.to_s) < Gem::Version.new('${XCODE27_FLOOR}')
            config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${SDK58_TARGET}'
          end
        rescue ArgumentError
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${SDK58_TARGET}'
        end
      end
    end
    if installer.respond_to?(:pod_targets)
      installer.pod_targets.each do |pod_target|
        next unless pod_target.respond_to?(:resource_bundle_targets)
        pod_target.resource_bundle_targets.each do |resource_target|
          resource_target.build_configurations.each do |config|
            current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
            next if current.nil? || current.to_s.empty? || current.to_s.start_with?('$')
            begin
              if Gem::Version.new(current.to_s) < Gem::Version.new('${XCODE27_FLOOR}')
                config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${SDK58_TARGET}'
              end
            rescue ArgumentError
              config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${SDK58_TARGET}'
            end
          end
        end
      end
    end
`;

/**
 * Ensures every CocoaPods target (including resource bundles such as
 * RNCAsyncStorage and RNSVG-RNSVGFilters) is at least iOS 15.1.
 */
function withIosMinDeploymentTarget(config) {
  return withPodfile(config, (mod) => {
    const src = mod.modResults.contents;
    if (src.includes("with-ios-min-deployment-target")) {
      return mod;
    }
    const merged = mergeContents({
      src,
      newSrc: SNIPPET,
      tag: "with-ios-min-deployment-target",
      anchor: /post_install do \|installer\|/,
      offset: 1,
      comment: "#",
    });
    if (merged.didMerge) {
      mod.modResults.contents = merged.contents;
    } else {
      mod.modResults.contents = `${src.trimEnd()}\n\npost_install do |installer|${SNIPPET}end\n`;
    }
    return mod;
  });
}

module.exports = withIosMinDeploymentTarget;
