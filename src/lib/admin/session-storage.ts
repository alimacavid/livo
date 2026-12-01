// Keep temporary credentials out of localStorage. No unload handler: navigation
// and refresh must retain the session, and browsers do not reliably run unload.
const preferenceKey = "livo-admin-session-only";
export function keepSignedIn(keep: boolean) {
  if (keep) localStorage.removeItem(preferenceKey);
  else localStorage.setItem(preferenceKey, "1");
}
export const adminStorage = {
  getItem(key: string) {
    return localStorage.getItem(preferenceKey) === "1"
      ? sessionStorage.getItem(key)
      : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    const temporary = localStorage.getItem(preferenceKey) === "1";
    (temporary ? localStorage : sessionStorage).removeItem(key);
    (temporary ? sessionStorage : localStorage).setItem(key, value);
  },
  removeItem(key: string) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};
