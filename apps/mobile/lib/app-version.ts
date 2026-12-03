import { APP_VERSION } from "@tencheck/shared";

export function appVersionFromConstants(constants: {
  nativeBuildVersion?: string | null;
  expoConfig?: {
    version?: string;
    ios?: { buildNumber?: string };
    android?: { versionCode?: number };
  } | null;
}): string {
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
