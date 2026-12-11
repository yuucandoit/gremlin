import { describe, expect, it } from 'bun:test';
import { computeFindingFingerprint } from '../src/report/fingerprint';

describe('Finding fingerprints', () => {
  it('keeps the same identity across host and run-specific noise', () => {
    const a = computeFindingFingerprint({
      title: 'Backend HTTP 500 on http://localhost:3002/api/checkout at 1699999999999',
      category: 'network',
    });
    const b = computeFindingFingerprint({
      title: 'Backend HTTP 500 on https://staging.example.com/api/checkout at 1700000000000',
      category: 'network',
    });
    expect(a).toBe(b);
  });

  it('does not collapse distinct HTTP status codes or categories', () => {
    const fiveHundred = computeFindingFingerprint({
      title: 'Backend HTTP 500 on /api/checkout',
      category: 'network',
    });
    const fourOhFour = computeFindingFingerprint({
      title: 'Backend HTTP 404 on /api/checkout',
      category: 'network',
    });
    const crash = computeFindingFingerprint({
      title: 'Backend HTTP 500 on /api/checkout',
      category: 'crash',
    });

    expect(fiveHundred).not.toBe(fourOhFour);
    expect(fiveHundred).not.toBe(crash);
  });
});
