/**
 * Only /app/billing is served with the policy that lets the payment gateway's script run, and moving here inside the app keeps the
 * policy of the page first loaded. A full load picks up the right one. True when a reload was started.
 */
export function reloadForCheckout(): boolean {
  const [first] = performance.getEntriesByType("navigation");
  if (!first || new URL(first.name).pathname === "/app/billing") return false;
  window.location.reload();
  return true;
}
