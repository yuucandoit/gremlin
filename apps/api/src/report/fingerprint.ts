import { createHash } from 'node:crypto';

export interface FindingFingerprintInput {
  title: string;
  category: string;
  description?: string;
}

/**
 * Normalize volatile details so the same defect keeps the same identity across
 * runs (URLs, generated numbers, whitespace, quoting differences).
 */
export function normalizeFindingText(value: string): string {
  return value
    .toLowerCase()
    .replace(/https?:\/\/[^\s"'`)]+/g, '<url>')
    .replace(/\b\d{4,}\b/g, '<n>')
    .replace(/['"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeFindingFingerprint(input: FindingFingerprintInput): string {
  const key = [input.category.toLowerCase(), normalizeFindingText(input.title)].join('::');
  return createHash('sha256').update(key).digest('hex').slice(0, 24);
}
