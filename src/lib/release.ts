/**
 * The version NOVA was built as, and whether it is still a beta.
 *
 * `__APP_VERSION__` is read from `.release-please-manifest.json` at build time
 * (see `vite.config.ts`), so it changes when a release PR is merged and never
 * by hand. NOVA 1.0 ships as a beta (`1.0.0-beta.N`) because one-click sign-in
 * to Google, Microsoft and GitHub is not switched on yet; anything before 1.0
 * counts as a beta too. The badge goes away by itself with the first 1.0.0.
 */
export const APP_VERSION: string = __APP_VERSION__;

export function isBeta(version: string = APP_VERSION): boolean {
  const [core, pre = ''] = version.split('-', 2);
  if (/^beta\b/i.test(pre)) return true;
  return !pre && core.split('.')[0] === '0';
}

/** The version for a tight spot: a beta's `-beta.N` is left to the badge. */
export function shortVersion(version: string = APP_VERSION): string {
  return isBeta(version) ? version.split('-', 1)[0] : version;
}
