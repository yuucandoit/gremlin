'use client';

import { Languages } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export function LanguageToggle() {
  const { lang, setLang } = useI18n();

  return (
    <div
      className="inline-flex items-center rounded-md border border-surface-border bg-surface-raised p-0.5 text-[11px] font-mono"
      role="group"
      aria-label="Language switch"
    >
      <span className="px-1.5 text-muted-foreground hidden sm:inline-flex items-center">
        <Languages className="w-3 h-3" />
      </span>
      <button
        type="button"
        onClick={() => setLang('id')}
        className={`rounded px-2 py-0.5 font-semibold transition ${
          lang === 'id'
            ? 'bg-gremlin-600 text-white'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`rounded px-2 py-0.5 font-semibold transition ${
          lang === 'en'
            ? 'bg-gremlin-600 text-white'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        EN
      </button>
    </div>
  );
}
