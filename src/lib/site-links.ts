/**
 * Targets for calls to action that need the running app.
 * In the static marketing build (NEXT_PUBLIC_STATIC_SITE=1, see scripts/build-static.mjs)
 * they point to the hosted app, because the app itself cannot run on a static host.
 */
export const STATIC_SITE = process.env.NEXT_PUBLIC_STATIC_SITE === "1";
const APP = "https://leadsgod.online";
export const LINK_START = STATIC_SITE ? `${APP}/start` : "/start";
export const LINK_SIGN_IN = STATIC_SITE ? `${APP}/sign-in` : "/sign-in";
export const LINK_SIGN_UP = STATIC_SITE ? `${APP}/sign-up` : "/sign-up";
export const startHref = (site: string) => (!site ? LINK_START : `${STATIC_SITE ? APP : ""}/start?site=${encodeURIComponent(site)}`);
