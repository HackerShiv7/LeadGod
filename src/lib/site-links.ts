/**
 * Targets for calls to action that need the running app.
 * In the static marketing build (NEXT_PUBLIC_STATIC_SITE=1, see scripts/build-static.mjs)
 * they all point to /run-locally, because the app itself cannot run on a static host.
 */
export const STATIC_SITE = process.env.NEXT_PUBLIC_STATIC_SITE === "1";
export const LINK_START = STATIC_SITE ? "/run-locally" : "/start";
export const LINK_SIGN_IN = STATIC_SITE ? "/run-locally" : "/sign-in";
export const LINK_SIGN_UP = STATIC_SITE ? "/run-locally" : "/sign-up";
export const startHref = (site: string) => (STATIC_SITE || !site ? LINK_START : `/start?site=${encodeURIComponent(site)}`);
