import { APP_VERSION } from "@tencheck/shared";

type AppConstants = {
  nativeBuildVersion?: string | null;
  expoConfig?: {
    version?: string;
    ios?: { buildNumber?: string };
    android?: { versionCode?: number };
  } | null;
};

export function appVersionFromConstants(constants: AppConstants): string {
  const native = constants.nativeBuildVersion?.trim();
  if (native) return native;
  const ios = constants.expoConfig?.ios?.buildNumber?.trim();
  if (ios) return ios;
  const android = constants.expoConfig?.android?.versionCode;
  if (typeof android === "number" && Number.isFinite(android)) return String(android);
  const version = constants.expoConfig?.version?.trim();
  if (version) return version;
  return APP_VERSION;
}

/** Marketing version from app.json (`0.1.0`). Not the native build number. */
export function appMarketingVersionFromConstants(constants: AppConstants): string {
  const version = constants.expoConfig?.version?.trim();
  return version || APP_VERSION;
}

/** Native build number / versionCode (e.g. iOS `20`). */
export function appBuildFromConstants(constants: AppConstants): string {
  return appVersionFromConstants(constants);
}
