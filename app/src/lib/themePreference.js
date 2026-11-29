const keyFor = (uid) => `hk-theme:${uid}`;

export function readThemePreference(uid) {
  if (!uid) return false;
  try {
    return localStorage.getItem(keyFor(uid)) === "dark";
  } catch {
    return false;
  }
}

export function applyThemePreference(uid, darkMode) {
  document.documentElement.dataset.theme = uid && darkMode ? "dark" : "light";
  document.documentElement.style.colorScheme =
    uid && darkMode ? "dark" : "light";
  if (!uid) return;
  try {
    localStorage.setItem(keyFor(uid), darkMode ? "dark" : "light");
  } catch {
    // The account setting remains available from Firestore if storage is disabled.
  }
}
