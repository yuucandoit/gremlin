'use client';

import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';

const THEME_KEY = 'gremlin_theme';

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem(THEME_KEY) as 'dark' | 'light' | null;
    const initial = stored || 'dark';
    setTheme(initial);
    applyTheme(initial);
  }, []);

  function applyTheme(t: 'dark' | 'light') {
    const html = document.documentElement;
    html.classList.remove('dark', 'light');
    html.classList.add(t);
  }

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }

  // Prevent hydration mismatch
  if (!mounted) return null;

  return (
    <button
      onClick={toggle}
      className="p-1.5 rounded-lg transition hover:bg-surface-hover text-neutral-500 hover:text-foreground"
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      aria-label="Toggle theme"
    >
      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}

/**
 * Script to inject in <head> to prevent flash of wrong theme.
 * Use in layout.tsx as a <script> tag.
 */
export const themeInitScript = `
  (function() {
    try {
      var t = localStorage.getItem('${THEME_KEY}') || 'dark';
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(t);
    } catch(e) {}
  })();
`;
