"use client";

import {
  DEFAULT_THEME,
  getStoredThemePreference,
  getThemeLabel,
  storeThemePreference,
  THEME_OPTIONS,
  type ThemePreference,
} from "@/lib/theme";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [preference, setPreference] = useState<ThemePreference>(DEFAULT_THEME);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      setMounted(true);
      setPreference(getStoredThemePreference());
    });

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (next: ThemePreference) => {
    setPreference(next);
    storeThemePreference(next);
  };

  if (!mounted) {
    return (
      <div
        aria-hidden
        className="inline-flex h-10 min-w-[8.5rem] rounded-xl border border-slate-200 bg-white"
      />
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-600 dark:bg-slate-800"
    >
      {THEME_OPTIONS.map((option) => {
        const selected = preference === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={selected}
            onClick={() => handleChange(option)}
            className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition ${
              selected
                ? "bg-slate-900 text-white shadow-sm dark:bg-cyan-600 dark:text-white"
                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            {getThemeLabel(option)}
          </button>
        );
      })}
    </div>
  );
}
