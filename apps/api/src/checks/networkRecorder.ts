import type { Page, Request } from 'playwright';

export interface NetworkEntry {
  method: string;
  url: string;
  status: number;
  statusText?: string;
  resourceType?: string;
  failed?: boolean;
  pending?: boolean;
  errorText?: string;
  timestamp: string;
}

/**
 * Lightweight request ledger used by deterministic checks such as
 * `network_count` (double-submit / idempotency assertions).
 *
 * Entries are created on `request` (not `response`) so a duplicate submit is
 * counted even if one response is slow, aborted, or never arrives.
 */
export class NetworkRecorder {
  private entries: NetworkEntry[] = [];
  private byRequest = new Map<Request, NetworkEntry>();

  attach(page: Page): void {
    page.on('request', (request) => {
      const entry: NetworkEntry = {
        method: request.method(),
        url: request.url(),
        status: 0,
        resourceType: request.resourceType(),
        pending: true,
        timestamp: new Date().toISOString(),
      };
      this.byRequest.set(request, entry);
      this.entries.push(entry);
    });

    page.on('response', (response) => {
      const request = response.request();
      const entry = this.byRequest.get(request);
      if (entry) {
        entry.status = response.status();
        entry.statusText = response.statusText();
        entry.pending = false;
      }
    });

    page.on('requestfailed', (request) => {
      const entry = this.byRequest.get(request);
      if (entry) {
        entry.status = 0;
        entry.failed = true;
        entry.pending = false;
        entry.errorText = request.failure()?.errorText;
      }
    });
  }

  reset(): void {
    this.entries = [];
    this.byRequest.clear();
  }

  snapshot(): NetworkEntry[] {
    return this.entries.map((entry) => ({ ...entry }));
  }

  count(method?: string, urlMatches?: string): number {
    return this.entries.filter((entry) => {
      if (method && entry.method.toUpperCase() !== method.toUpperCase()) return false;
      if (urlMatches && !matchesUrl(entry.url, urlMatches)) return false;
      return true;
    }).length;
  }
}

export function matchesUrl(url: string, pattern?: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(pattern, 'i').test(url);
  } catch {
    return url.toLowerCase().includes(pattern.toLowerCase());
  }
}
