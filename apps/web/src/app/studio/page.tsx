'use client';

import type { ViewportMode } from '@gremlin/shared';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ChatbotStudioWorkspace } from '../../components/ChatbotStudioWorkspace';

function StudioPageInner() {
  const searchParams = useSearchParams();
  const initialUrl = searchParams.get('url') || 'http://localhost:3002';
  const initialPrompt =
    searchParams.get('prompt') ||
    'Analisa seluruh fitur utama aplikasi, uji login (jika ada), lalu buat script Playwright E2E per fitur.';
  const rawVp = searchParams.get('viewport');
  const initialViewport: ViewportMode =
    rawVp === 'mobile' ? 'mobile' : rawVp === 'tablet' ? 'tablet' : 'desktop';
  const autoStart = searchParams.get('autoGenerate') === '1';

  return (
    <ChatbotStudioWorkspace
      initialUrl={initialUrl}
      initialPrompt={initialPrompt}
      initialViewport={initialViewport}
      autoStart={autoStart}
    />
  );
}

export default function PlaywrightStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-[#A1A1AA] font-mono">
          Memuat Chatbot QA Studio...
        </div>
      }
    >
      <StudioPageInner />
    </Suspense>
  );
}
