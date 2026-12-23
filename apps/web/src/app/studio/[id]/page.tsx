'use client';

import type { ViewportMode } from '@gremlin/shared';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { ChatbotStudioWorkspace, type StudioSessionData } from '../../../components/ChatbotStudioWorkspace';
import { API_BASE } from '../../../lib/api';
import { useI18n } from '../../../lib/i18n';

export default function StudioSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = useI18n();
  const { id } = use(params);
  const [session, setSession] = useState<StudioSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`${API_BASE}/studio/sessions/${id}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Not found');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setSession({
          id: data.id,
          url: data.url,
          prompt: data.prompt,
          viewport: (data.viewport || 'desktop') as ViewportMode,
          status: data.status || 'ready',
          scripts: Array.isArray(data.scripts) ? data.scripts : [],
          messages: Array.isArray(data.messages) ? data.messages : [],
          lastRunId: data.lastRunId || null,
        });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setNotFound(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center bg-background text-muted-foreground text-xs gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-gremlin-500" />
        {t('studio.loadingSession')}
      </div>
    );
  }

  if (notFound || !session) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex flex-col items-center justify-center bg-background text-foreground gap-3 p-6">
        <p className="text-sm text-muted-foreground">{t('studio.notFound')}</p>
        <Link
          href="/"
          className="rounded-md bg-gremlin-600 px-4 py-2 text-xs font-semibold text-white hover:bg-gremlin-500"
        >
          {t('studio.backToNewTest')}
        </Link>
      </div>
    );
  }

  return <ChatbotStudioWorkspace studioId={id} initialSession={session} />;
}
