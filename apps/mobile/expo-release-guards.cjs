/**
 * Release/production builds must ship with a real API URL. Local `expo start`
 * can omit it; TestFlight / store archives cannot.
 * CommonJS so app.config.ts can require() it (Expo does not transpile imported TS).
 *
 * Expo CLI overwrites NODE_ENV while evaluating app.config, so TestFlight
 * scripts must set APP_ENV=production (see scripts/ios-testflight-local.sh).
 */
function isReleaseOrProductionBuild(env = process.env) {
  const nodeEnv = (env.NODE_ENV ?? "").toLowerCase();
  const eas = (env.EAS_BUILD_PROFILE ?? "").toLowerCase();
  const appEnv = (env.APP_ENV ?? "").toLowerCase();
  const configuration = (env.CONFIGURATION ?? "").toLowerCase();
  return (
    nodeEnv === "production" ||
    appEnv === "production" ||
    eas === "production" ||
    configuration === "release"
  );
}

function assertExpoPublicApiUrlForRelease(env = process.env) {
  if (!isReleaseOrProductionBuild(env)) return;
  const raw = env.EXPO_PUBLIC_API_URL;
  if (raw == null || !String(raw).trim()) {
    throw new Error(
      "EXPO_PUBLIC_API_URL is missing or empty. Release/production builds cannot ship without it.",
    );
  }
}

module.exports = {
  isReleaseOrProductionBuild,
  assertExpoPublicApiUrlForRelease,
};
