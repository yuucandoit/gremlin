import type { RunEvent } from '@gremlin/shared';
import { Elysia } from 'elysia';
import { eventBus } from '../lib/events';

export const eventsRoutes = new Elysia({ prefix: '/runs' }).get(
  '/:id/events',
  ({ params: { id }, set }) => {
    set.headers['Content-Type'] = 'text/event-stream';
    set.headers['Cache-Control'] = 'no-cache';
    set.headers['Connection'] = 'keep-alive';
    set.headers['Access-Control-Allow-Origin'] = '*';

    let closed = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let unsubscribe: (() => void) | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();

        function sendEvent(evt: RunEvent) {
          if (closed) return;
          try {
            const payload = `event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`;
            controller.enqueue(encoder.encode(payload));
          } catch {
            // Stream controller already closed by client disconnect
            cleanup();
          }
        }

        // 1. Replay historical events for this run
        const history = eventBus.getHistory(id);
        for (const evt of history) {
          if (closed) break;
          sendEvent(evt);
        }

        // 2. Subscribe to live events
        unsubscribe = eventBus.subscribe(id, (evt) => {
          sendEvent(evt);
        });

        // 3. Heartbeat timer
        timer = setInterval(() => {
          sendEvent({
            type: 'heartbeat',
            runId: id,
            timestamp: new Date().toISOString(),
            data: { count: Date.now() },
          });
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
      },
    });
  }
);
