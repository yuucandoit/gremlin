/**
 * Deterministic QA checks.
 *
 * A CheckSpec is a machine-executable assertion. The LLM may *propose* these
 * checks, but only the deterministic runner decides whether they are met,
 * violated, or still unknown. This is the contract that keeps Gremlin's
 * verdicts auditable instead of being an LLM opinion.
 */

export type CheckKind =
  | 'no_5xx'
  | 'no_console_error'
  | 'no_network_error'
  | 'no_dead_click'
  | 'no_stuck_loop'
  | 'no_horizontal_overflow'
  | 'no_clipped_text'
  | 'a11y_contrast'
  | 'a11y_basic'
  | 'visible'
  | 'not_visible'
  | 'text_contains'
  | 'text_not_contains'
  | 'text_equals'
  | 'text_matches'
  | 'text_not_matches'
  | 'url_matches'
  | 'network_count'
  | 'element_not_clipped'
  | 'element_enabled'
  | 'element_disabled'
  | 'element_clickable'
  | 'element_not_obstructed'
  | 'manual_review';

export type CheckSource = 'heuristic' | 'llm' | 'user';

export interface CheckSpec {
  id?: string;
  kind: CheckKind;
  /** Human-readable criterion this check proves. */
  description: string;
  source?: CheckSource;
  selector?: string;
  value?: string;
  pattern?: string;
  method?: string;
  urlMatches?: string;
  min?: number;
  max?: number;
  maxViolations?: number;
  minRatio?: number;
  timeoutMs?: number;
  ignore?: string[];
}

export type CheckStatus = 'met' | 'violated' | 'unknown';

export interface CheckResult {
  criterion: string;
  result: CheckStatus;
  evidence?: string;
  checkId?: string;
  kind?: CheckKind;
  expected?: string;
  actual?: string;
}
