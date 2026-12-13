/**
 * Targets for calls to action that need the running app.
 * In the static marketing build (NEXT_PUBLIC_STATIC_SITE=1, see scripts/build-static.mjs)
 * they all point to the GitHub repo, because the app itself cannot run on a static host.
 */
export const STATIC_SITE = process.env.NEXT_PUBLIC_STATIC_SITE === "1";
const REPO = "https://github.com/HackerShiv7/LeadGod";
export const LINK_START = STATIC_SITE ? REPO : "/start";
export const LINK_SIGN_IN = STATIC_SITE ? REPO : "/sign-in";
export const LINK_SIGN_UP = STATIC_SITE ? REPO : "/sign-up";
export const startHref = (site: string) => (STATIC_SITE || !site ? LINK_START : `/start?site=${encodeURIComponent(site)}`);
