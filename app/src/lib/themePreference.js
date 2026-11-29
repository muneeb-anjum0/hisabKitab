const keyFor = (uid) => `hk-theme:${uid}`;
const LAST_THEME_KEY = 'hk-last-appearance';

export function readThemePreference(uid) {
  try {
    return localStorage.getItem(uid ? keyFor(uid) : LAST_THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

export function applyThemePreference(uid, darkMode) {
  document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
  document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
  if (!uid) return;
  try {
    localStorage.setItem(keyFor(uid), darkMode ? 'dark' : 'light');
    localStorage.setItem(LAST_THEME_KEY, darkMode ? 'dark' : 'light');
  } catch {
    // The account setting remains available from Firestore if storage is disabled.
  }
}
