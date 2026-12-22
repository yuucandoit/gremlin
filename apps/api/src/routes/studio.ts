import { Elysia, t } from 'elysia';
import { readFileSync } from 'node:fs';
import { studioSessionsRepo } from '../db/repo/studioSessions';
import { streamManager } from '../lib/stream';
import { studioManager, type StudioEvent } from '../studio/runner';

export const studioRoutes = new Elysia({ prefix: '/studio' })
  // 0. List & Get saved Studio sessions (for unique URL /studio/[id] & history)
  .get('/sessions', () => {
    return studioSessionsRepo.list(30);
  })
  .get('/sessions/:id', ({ params: { id }, set }) => {
    const session = studioSessionsRepo.getById(id);
    if (!session) {
      set.status = 404;
      return { error: 'Studio session tidak ditemukan.' };
    }
    return session;
  })
  .post(
    '/sessions/:id/sync',
    ({ params: { id }, body, set }) => {
      const updated = studioSessionsRepo.update(id, {
        scripts: body.scripts,
        messages: body.messages,
        viewport: body.viewport,
      });
      if (!updated) {
        set.status = 404;
        return { error: 'Studio session tidak ditemukan.' };
      }
      return updated;
    },
    {
      body: t.Object({
        scripts: t.Optional(t.Array(t.Any())),
        messages: t.Optional(t.Array(t.Any())),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('tablet'), t.Literal('mobile')])),
      }),
    }
  )

  // 1. Full AI Discovery -> Multiple Real Editable Playwright Scripts (.spec.ts)
  .post(
    '/generate',
    async ({ body, set }) => {
      if (!body.url?.trim() || !body.prompt?.trim()) {
        set.status = 400;
        return { error: 'URL dan prompt wajib diisi.' };
      }
      return await studioManager.generateScriptFromPrompt({
        url: body.url,
        prompt: body.prompt,
        viewport: body.viewport,
      });
    },
    {
      body: t.Object({
        url: t.String(),
        prompt: t.String(),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('tablet'), t.Literal('mobile')])),
      }),
    }
  )

  // 1b. Start Live Streaming Discovery & Multi-Script Generation (SSE)
  .post(
    '/generate-live',
    ({ body, set }) => {
      if (!body.url?.trim() || !body.prompt?.trim()) {
        set.status = 400;
        return { error: 'URL dan prompt wajib diisi.' };
      }
      const genId = studioManager.startLiveGenerate({
        url: body.url,
        prompt: body.prompt,
        viewport: body.viewport,
      });
      set.status = 201;
      return { genId };
    },
    {
      body: t.Object({
        url: t.String(),
        prompt: t.String(),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('tablet'), t.Literal('mobile')])),
      }),
    }
  )

  // 1c. AI Inline Suggestion (⌘K) for open script
  .post(
    '/suggest',
    async ({ body, set }) => {
      if (!body.code?.trim()) {
        set.status = 400;
        return { error: 'Kode tidak boleh kosong.' };
      }
      return await studioManager.suggestNextStep({
        code: body.code,
        filename: body.filename || 'test.spec.ts',
        prompt: body.prompt,
      });
    },
    {
      body: t.Object({
        code: t.String(),
        filename: t.Optional(t.String()),
        prompt: t.Optional(t.String()),
      }),
    }
  )

  // 1d. Targeted Chatbot Revision with @File Tagging (low token)
  .post(
    '/chat-refine',
    async ({ body, set }) => {
      if (!body.message?.trim()) {
        set.status = 400;
        return { error: 'Pesan instruksi tidak boleh kosong.' };
      }
      return await studioManager.chatRefine({
        message: body.message,
        taggedFiles: body.taggedFiles || [],
        allFilenames: body.allFilenames,
        url: body.url,
      });
    },
    {
      body: t.Object({
        message: t.String(),
        url: t.Optional(t.String()),
        allFilenames: t.Optional(t.Array(t.String())),
        taggedFiles: t.Array(
          t.Object({
            id: t.Optional(t.String()),
            filename: t.String(),
            featureName: t.Optional(t.String()),
            code: t.String(),
          })
        ),
      }),
    }
  )

  // 2. Run 1 or Multiple Editable Playwright Scripts Live (Zero AI) + Generate Excel/PDF/Video Reports
  .post(
    '/run',
    ({ body, set }) => {
      const hasScripts = Array.isArray(body.scripts) && body.scripts.length > 0;
      if (!hasScripts && !body.code?.trim()) {
        set.status = 400;
        return { error: 'Kode Playwright tidak boleh kosong.' };
      }
      const sessionId = studioManager.startLiveReplay({
        code: body.code,
        scripts: body.scripts,
        url: body.url,
        viewport: body.viewport,
        studioId: body.studioId,
      });
      set.status = 201;
      return { sessionId };
    },
    {
      body: t.Object({
        code: t.Optional(t.String()),
        url: t.Optional(t.String()),
        studioId: t.Optional(t.String()),
        scripts: t.Optional(
          t.Array(
            t.Object({
              id: t.Optional(t.String()),
              filename: t.Optional(t.String()),
              featureName: t.Optional(t.String()),
              code: t.String(),
            })
          )
        ),
        viewport: t.Optional(t.Union([t.Literal('desktop'), t.Literal('tablet'), t.Literal('mobile')])),
      }),
    }
  )

  // 3. Cancel active Studio run
  .post('/:id/cancel', async ({ params: { id } }) => {
    const cancelled = await studioManager.cancel(id);
    return { success: cancelled };
  })

  // 4. Live SSE execution events
  .get('/:id/events', ({ params: { id } }) => {
    let closed = false;
    let unsubscribe: (() => void) | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        const send = (evt: StudioEvent | { type: 'heartbeat'; sessionId: string; timestamp: string; data: any }) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`));
          } catch {
            cleanup();
          }
        };

        const existing = studioManager.getSession(id);
        if (existing) {
          for (const evt of existing.events) {
            if (closed) break;
            send(evt);
          }
        }

        unsubscribe = studioManager.subscribe(id, (evt) => send(evt));

        heartbeat = setInterval(() => {
          send({ type: 'heartbeat', sessionId: id, timestamp: new Date().toISOString(), data: {} });
        }, 15000);
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      },
    });
  })

  // 5. Latest live Chromium JPEG frame
  .get('/:id/stream/frame', ({ params: { id }, set }) => {
    const frame = streamManager.getLatestFrame(id);
    if (!frame) {
      set.status = 404;
      return { error: 'Frame belum tersedia' };
    }
    return new Response(frame, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Access-Control-Allow-Origin': '*',
      },
    });
  })

  // 6. Download Studio Excel Report (.xls)
  .get('/:id/report.xls', ({ params: { id }, set }) => {
    const excelPath = studioManager.getExcelPath(id);
    if (!excelPath) {
      set.status = 404;
      return { error: 'Laporan Excel belum tersedia.' };
    }
    const buf = readFileSync(excelPath);
    return new Response(buf, {
      headers: {
        'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
        'Content-Disposition': `attachment; filename="gremlin-studio-report-${id.slice(0, 12)}.xls"`,
        'Cache-Control': 'no-cache',
      },
    });
  })

  // 7. Download Studio PDF Report (.pdf)
  .get('/:id/report.pdf', ({ params: { id }, set }) => {
    const pdfPath = studioManager.getPdfPath(id);
    if (!pdfPath) {
      set.status = 404;
      return { error: 'Laporan PDF belum tersedia.' };
    }
    const buf = readFileSync(pdfPath);
    return new Response(buf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="gremlin-studio-report-${id.slice(0, 12)}.pdf"`,
        'Cache-Control': 'no-cache',
      },
    });
  })

  // 8. Download recorded Studio replay video (.webm)
  .get('/:id/video', ({ params: { id }, set }) => {
    const videoPath = studioManager.getVideoPath(id);
    if (!videoPath) {
      set.status = 404;
      return { error: 'Video belum tersedia.' };
    }
    const buf = readFileSync(videoPath);
    return new Response(buf, {
      headers: {
        'Content-Type': 'video/webm',
        'Content-Disposition': `attachment; filename="gremlin-studio-${id.slice(0, 12)}.webm"`,
        'Cache-Control': 'no-cache',
      },
    });
  });
