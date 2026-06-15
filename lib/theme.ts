export type ThemePreference = "light" | "dark";

export const THEME_STORAGE_KEY = "resumex-theme";

export const THEME_OPTIONS: ThemePreference[] = ["light", "dark"];

export const DEFAULT_THEME: ThemePreference = "light";

export function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === "dark") return "dark";
  return "light";
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    return normalizeThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyThemePreference(preference: ThemePreference): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", preference === "dark");
  document.documentElement.dataset.theme = preference;
}

export function storeThemePreference(preference: ThemePreference): void {
  localStorage.setItem(THEME_STORAGE_KEY, preference);
  applyThemePreference(preference);
}

export function getThemeLabel(preference: ThemePreference): string {
  return preference === "dark" ? "Dark" : "Light";
}
