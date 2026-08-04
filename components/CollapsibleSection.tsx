"use client";

import {
  readSectionOpen,
  writeSectionOpen,
  type CollapsibleSectionKey,
} from "@/lib/collapsible-sections";
import {
  useEffect,
  useState,
  type ReactNode,
} from "react";

interface CollapsibleSectionProps {
  sectionKey: CollapsibleSectionKey;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  sectionVersion?: number;
  className?: string;
  children: ReactNode;
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="currentColor"
      className={`h-6 w-6 shrink-0 text-slate-700 transition-transform duration-200 dark:text-slate-200 ${
        open ? "rotate-180" : ""
      }`}
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.25a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function CollapsibleSection({
  sectionKey,
  title,
  subtitle,
  badge,
  defaultOpen = false,
  sectionVersion = 0,
  className = "",
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      setMounted(true);
      setOpen(readSectionOpen(sectionKey, defaultOpen));
    });

    return () => {
      active = false;
    };
  }, [defaultOpen, sectionKey, sectionVersion]);

  const isOpen = mounted ? open : defaultOpen;

  const toggle = () => {
    setOpen((current) => {
      const next = !current;
      writeSectionOpen(sectionKey, next);
      return next;
    });
  };

  return (
    <section className={`app-card mb-6 ${className}`.trim()}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex w-full cursor-pointer items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4 text-left transition hover:bg-slate-100 sm:px-6 sm:py-5 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h2>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {subtitle}
            </p>
          )}
        </div>
        <ChevronIcon open={isOpen} />
      </button>

      {isOpen && (
        <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">{children}</div>
      )}
    </section>
  );
}
