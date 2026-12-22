import type { DecisionResult } from '@gremlin/shared';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadRootEnv } from '../lib/env';

export interface ObservationData {
  url: string;
  title: string;
  personaId: string;
  stepNumber: number;
  maxSteps: number;
  screenshotPath?: string;
  useVision?: boolean;
  authenticatedUsername?: string;
  pageFeatureHint?: string;
  testMode?: 'negative_then_positive' | 'positive_only';
  userGuidance?: string;
  scenarioGoal?: string;
  scenarioExpect?: string[];
  interactiveElements: Array<{
    selector: string;
    tag: string;
    text: string;
    role?: string;
    type?: string;
    placeholder?: string;
    name?: string;
    disabled?: boolean;
  }>;
  recentActions: any[];
  recentSignals: any[];
}

function cleanJson(raw: string): string {
  // Strip <think>...</think> reasoning blocks emitted by reasoning/flash models (MiniMax, DeepSeek, etc.)
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    const endIdx = cleaned.lastIndexOf('}');
    if (endIdx > firstBrace) {
      cleaned = cleaned.slice(firstBrace, endIdx + 1);
    }
  } else if (firstBracket !== -1) {
    const endIdx = cleaned.lastIndexOf(']');
    if (endIdx > firstBracket) {
      cleaned = cleaned.slice(firstBracket, endIdx + 1);
    }
  }
  return cleaned;
}

export class LLMClient {
  private apiKey: string | undefined;
  private baseUrl: string;
  private model: string;
  private authFailed = false;
  private visionUnsupported = false;
  private decidePromptTemplate: string;
  private reportPromptTemplate: string;

  constructor() {
    loadRootEnv();
    this.apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
    this.baseUrl = (
      process.env.LLM_BASE_URL ||
      'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    this.model = process.env.LLM_MODEL || 'Heuristic Fallback (No LLM_MODEL in .env)';

    try {
      this.decidePromptTemplate = readFileSync(
        resolve(import.meta.dir, 'prompts/decide.md'),
        'utf-8'
      );
      this.reportPromptTemplate = readFileSync(
        resolve(import.meta.dir, 'prompts/report.md'),
        'utf-8'
      );
    } catch {
      this.decidePromptTemplate = '';
      this.reportPromptTemplate = '';
    }
  }

  hasLLMConfigured(): boolean {
    return !!this.apiKey && !this.authFailed;
  }

  getModelName(): string {
    return this.model;
  }

  getProviderInfo() {
    return {
      configured: this.hasLLMConfigured(),
      authFailed: this.authFailed,
      model: this.model,
      baseUrl: this.baseUrl,
    };
  }

  private handleUnauthorized(status: number, errText: string): boolean {
    if (status === 401 || status === 403) {
      if (!this.authFailed) {
        this.authFailed = true;
        console.warn(
          `[Gremlin AI] 🔐 LLM API key ditolak (${status} Unauthorized) oleh ${this.baseUrl}. ` +
            `Periksa LLM_API_KEY di .env — sementara beralih ke Deterministic Heuristic Fallback tanpa spam request ulang.`
        );
        if (errText) {
          console.warn(`[Gremlin AI] Detail: ${errText.slice(0, 200)}`);
        }
      }
      return true;
    }
    return false;
  }

  async decideAction(
    obs: ObservationData,
    personaSystemPrompt: string
  ): Promise<DecisionResult> {
    if (this.apiKey && !this.authFailed) {
      try {
        console.log(`[Gremlin AI] 🧠 Querying LLM (${this.model}) for step ${obs.stepNumber}/${obs.maxSteps}...`);
        const result = await this.callLLMForDecision(obs, personaSystemPrompt);
        console.log(`[Gremlin AI] 💡 Model Thought: "${result.thought}"`);
        console.log(`[Gremlin AI] 🎯 Decided Action: ${result.action.type} ${'selector' in result.action ? `-> ${result.action.selector}` : ''}`);
        return result;
      } catch (err: any) {
        if (!this.authFailed) {
          console.warn(`[Gremlin AI] ⚠️ API call to ${this.model} failed, falling back to autonomous heuristic:`, err?.message || err);
        }
      }
    } else if (!this.apiKey) {
      console.log(`[Gremlin AI] ⚡ Autonomous heuristic engine active (no LLM_API_KEY found)`);
    }

    return this.heuristicDecision(obs);
  }

  private async callLLMForDecision(
    obs: ObservationData,
    personaSystemPrompt: string
  ): Promise<DecisionResult> {
    const prompt = this.decidePromptTemplate.replace(
      '{{PERSONA_SYSTEM_PROMPT}}',
      personaSystemPrompt
    );

    const userMessage = `Current URL: ${obs.url}
Page Title: ${obs.title}
Step: ${obs.stepNumber} of ${obs.maxSteps}${
      obs.authenticatedUsername
        ? `\n\n🔐 AUTHENTICATED USER: ${obs.authenticatedUsername} (Phase 1 Auth already passed — NEVER invent dummy/fake usernames or passwords; focus on real app features!)`
        : ''
    }${
      obs.testMode
        ? `\n\n📋 PAGE TEST MODE: ${obs.testMode}${obs.pageFeatureHint ? ` — ${obs.pageFeatureHint}` : ''}`
        : ''
    }${
      obs.scenarioGoal
        ? `\n\n🎯 [ACTIVE TEST SCENARIO GOAL]: "${obs.scenarioGoal}"\nEXPECTED PASS CRITERIA: ${obs.scenarioExpect?.join('; ') || 'No crashes'}\nPrioritize testing this scenario goal directly!`
        : ''
    }${
      obs.userGuidance
        ? `\n\n🎯 [HUMAN CO-PILOT STEERING GUIDANCE]: The QA engineer explicitly commanded: "${obs.userGuidance}". Prioritize testing this instruction immediately.`
        : ''
    }

Recent Signals (Errors / Warnings):
${JSON.stringify(obs.recentSignals.slice(-3), null, 2)}

Recent Actions:
${JSON.stringify(obs.recentActions.slice(-3), null, 2)}

Available Interactive Elements:
${JSON.stringify(obs.interactiveElements.slice(0, 30), null, 2)}

Decide the best next action:`;

    // Multimodal Vision: Check if screenshot is available (skip if model already rejected vision)
    const userContent: any[] = [{ type: 'text', text: userMessage }];
    let hasVision = false;

    if (!this.visionUnsupported && obs.useVision === true && obs.screenshotPath && existsSync(obs.screenshotPath)) {
      try {
        const imageBuffer = readFileSync(obs.screenshotPath);
        const base64 = imageBuffer.toString('base64');
        userContent.push({
          type: 'image_url',
          image_url: {
            url: `data:image/png;base64,${base64}`,
          },
        });
        hasVision = true;
      } catch (e) {
        console.warn('[LLMClient] Failed encoding screenshot for vision input:', e);
      }
    }

    // Attempt request with 15s timeout so a slow LLM never stalls the test loop
    let res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: hasVision ? userContent : userMessage },
        ],
        temperature: 0.7,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      const errText = await res.text().catch(() => '');
      this.handleUnauthorized(res.status, errText);
      throw new Error(`LLM HTTP ${res.status} Unauthorized`);
    }

    // Only retry text-only when vision payload was rejected (400 / 422), and latch visionUnsupported
    if ((res.status === 400 || res.status === 422) && hasVision) {
      this.visionUnsupported = true;
      console.log('[LLMClient] Vision not supported by model, switching to fast text-only mode for remaining steps.');
      res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: prompt },
            { role: 'user', content: userMessage },
          ],
          temperature: 0.7,
        }),
      });
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      this.handleUnauthorized(res.status, errText);
      throw new Error(`LLM HTTP Error: ${res.status} ${res.statusText} - ${errText}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(cleanJson(content));

    const actionList: AgentAction[] =
      Array.isArray(parsed.actions) && parsed.actions.length > 0
        ? parsed.actions
        : parsed.action
          ? [parsed.action]
          : [];

    return {
      thought: parsed.thought || 'Executing planned exploration step.',
      action: actionList[0] || { type: 'finish', summary: 'No action returned by LLM' },
      actions: actionList,
    };
  }

  async generateReconPlan(prompt: string): Promise<any> {
    if (!this.apiKey || this.authFailed) return null;

    try {
      console.log(`[Gremlin AI] 📋 Planning scenarios via LLM (${this.model})...`);
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.25,
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        this.handleUnauthorized(res.status, errText);
        console.warn(`[Gremlin AI] ⚠️ Recon plan HTTP ${res.status}: ${errText.slice(0, 180)}`);
        return null;
      }
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(cleanJson(content));
      console.log(
        `[Gremlin AI] ✅ Planned ${Array.isArray(parsed?.customScenarios) ? parsed.customScenarios.length : 0} feature scenario(s) via ${this.model}`
      );
      return parsed;
    } catch (err: any) {
      console.warn(`[Gremlin AI] ⚠️ Recon plan failed (${err?.message || err}), using deterministic menu planner.`);
      return null;
    }
  }

  private heuristicDecision(obs: ObservationData): DecisionResult {
    const { interactiveElements, personaId, stepNumber, maxSteps, recentActions, scenarioGoal, userGuidance } = obs;

    if (stepNumber >= maxSteps || interactiveElements.length === 0) {
      return {
        thought: 'Completed the exploration run or no further interactive elements detected.',
        action: { type: 'finish', reason: 'Exploration target reached' },
      };
    }

    const persona = personaId.toLowerCase();
    const goal = (scenarioGoal || '').toLowerCase();
    const guidance = (userGuidance || '').toLowerCase();
    const clickedSelectors = new Set(
      recentActions.filter((a) => a.type === 'click' || a.type === 'double_click').map((a) => a.selector)
    );
    const typedSelectors = new Set(
      recentActions.filter((a) => a.type === 'type').map((a) => a.selector)
    );

    // --- GOAL-DIRECTED HEURISTICS ---
    // 1. Coupon / Promo targeted test
    if (goal.includes('kupon') || goal.includes('coupon') || goal.includes('promo') || guidance.includes('kupon')) {
      const couponInput = interactiveElements.find(
        (el) =>
          (el.tag === 'input' || el.tag === 'textarea') &&
          (el.name?.toLowerCase().includes('coupon') ||
            el.name?.toLowerCase().includes('kupon') ||
            el.name?.toLowerCase().includes('code') ||
            el.name?.toLowerCase().includes('promo') ||
            el.placeholder?.toLowerCase().includes('kupon') ||
            el.placeholder?.toLowerCase().includes('coupon') ||
            el.selector.toLowerCase().includes('coupon') ||
            el.selector.toLowerCase().includes('kupon'))
      );

      if (couponInput && !typedSelectors.has(couponInput.selector)) {
        const val = persona.includes('skeptic') ? 'INVALID_PROMO' : 'WELCOME10';
        return {
          thought: `Targeting coupon scenario: filling '${val}' into ${couponInput.selector} to verify discount logic`,
          action: {
            type: 'type',
            selector: couponInput.selector,
            text: val,
            clearFirst: true,
            description: `Input kupon ${val}`,
          },
        };
      }

      const applyCouponBtn = interactiveElements.find(
        (el) =>
          (el.tag === 'button' || el.role === 'button') &&
          (el.text.toLowerCase().includes('gunakan') ||
            el.text.toLowerCase().includes('terapkan') ||
            el.text.toLowerCase().includes('apply') ||
            el.selector.toLowerCase().includes('coupon') ||
            el.selector.toLowerCase().includes('kupon'))
      );
      if (applyCouponBtn && !clickedSelectors.has(applyCouponBtn.selector)) {
        return {
          thought: `Targeting coupon scenario: submitting coupon via ${applyCouponBtn.selector}`,
          action: {
            type: 'click',
            selector: applyCouponBtn.selector,
            description: `Click ${applyCouponBtn.text}`,
          },
        };
      }
    }

    // 2. Checkout / Double Click / Race condition targeted test
    if (
      goal.includes('double') ||
      goal.includes('race') ||
      goal.includes('checkout') ||
      goal.includes('ganda') ||
      goal.includes('cepat')
    ) {
      const checkoutBtn = interactiveElements.find(
        (el) =>
          (el.tag === 'button' || el.role === 'button') &&
          (el.text.toLowerCase().includes('checkout') ||
            el.text.toLowerCase().includes('order') ||
            el.text.toLowerCase().includes('bayar') ||
            el.text.toLowerCase().includes('pesan') ||
            el.selector.toLowerCase().includes('checkout'))
      );

      if (checkoutBtn) {
        return {
          thought: `Targeting race condition: rapidly double-clicking checkout button '${checkoutBtn.text}' (${checkoutBtn.selector})`,
          action: {
            type: 'double_click',
            selector: checkoutBtn.selector,
            description: `Double click ${checkoutBtn.selector}`,
          },
        };
      }

      // If checkout button not found, maybe we need to add to cart first
      const addToCartBtn = interactiveElements.find(
        (el) =>
          (el.tag === 'button' || el.role === 'button') &&
          (el.text.toLowerCase().includes('tambah') ||
            el.text.toLowerCase().includes('cart') ||
            el.text.toLowerCase().includes('keranjang') ||
            el.selector.toLowerCase().includes('add-to-cart'))
      );
      if (addToCartBtn) {
        return {
          thought: `Preparing checkout scenario: adding product to cart via '${addToCartBtn.text}' (${addToCartBtn.selector})`,
          action: {
            type: 'click',
            selector: addToCartBtn.selector,
            description: `Click ${addToCartBtn.text}`,
          },
        };
      }
    }

    // 3. Login test scenario
    if (goal.includes('login') || goal.includes('masuk') || goal.includes('auth')) {
      const emailInput = interactiveElements.find(
        (el) =>
          (el.tag === 'input' || el.tag === 'textarea') &&
          (el.type === 'email' || el.name?.toLowerCase().includes('email') || el.name?.toLowerCase().includes('user')) &&
          !typedSelectors.has(el.selector)
      );
      if (emailInput) {
        const val = goal.includes('salah') || goal.includes('invalid') ? 'nonexistent@example.com' : 'demo@glitchmart.local';
        return {
          thought: `Targeting login scenario: entering email into ${emailInput.selector}`,
          action: {
            type: 'type',
            selector: emailInput.selector,
            text: val,
            clearFirst: true,
            description: `Enter email into ${emailInput.selector}`,
          },
        };
      }

      const passInput = interactiveElements.find(
        (el) =>
          el.tag === 'input' &&
          el.type === 'password' &&
          !typedSelectors.has(el.selector)
      );
      if (passInput) {
        return {
          thought: `Targeting login scenario: entering password into ${passInput.selector}`,
          action: {
            type: 'type',
            selector: passInput.selector,
            text: 'wrongpass123',
            clearFirst: true,
            description: `Enter password into ${passInput.selector}`,
          },
        };
      }

      const submitLogin = interactiveElements.find(
        (el) =>
          (el.tag === 'button' || el.type === 'submit') &&
          (el.text.toLowerCase().includes('login') ||
            el.text.toLowerCase().includes('masuk') ||
            el.selector.toLowerCase().includes('login') ||
            el.selector.toLowerCase().includes('submit'))
      );
      if (submitLogin) {
        return {
          thought: `Targeting login scenario: submitting login form via ${submitLogin.selector}`,
          action: {
            type: 'click',
            selector: submitLogin.selector,
            description: `Click ${submitLogin.text}`,
          },
        };
      }
    }

    // --- DEFAULT PERSONA EXPLORATION ---
    // 1. Inputs
    const emptyInputs = interactiveElements.filter(
      (el) =>
        (el.tag === 'input' || el.tag === 'textarea') &&
        el.type !== 'submit' &&
        el.type !== 'button' &&
        !typedSelectors.has(el.selector)
    );

    if (emptyInputs.length > 0 && Math.random() < 0.8) {
      const input = emptyInputs[0];
      let value = 'QA Test Item';
      let thought = `[Positive] Mengisi field ${input.selector} dengan data valid`;
      const isChaosGoal = /\b(chaos|fuzz|xss|emoji|unicode|overflow)\b/i.test(goal);

      if (isChaosGoal && persona.includes('gremlin')) {
        const chaosInputs = ['Gremlin Chaos Test', 'NaN', '999999999', '"><script>alert(1)</script>'];
        value = chaosInputs[stepNumber % chaosInputs.length];
        thought = `[Negative] Menguji ketahanan sanitasi input pada ${input.selector}`;
      } else if (isChaosGoal && persona.includes('skeptic')) {
        const skepticInputs = ['', '-1', 'DISCOUNT99', '0', 'INVALID_PROMO'];
        value = skepticInputs[stepNumber % skepticInputs.length];
        thought = `[Negative] Menguji nilai batas pada ${input.selector}`;
      } else {
        const fieldHint = `${input.name || ''} ${input.placeholder || ''} ${input.selector}`.toLowerCase();
        if (fieldHint.includes('email') || input.type === 'email') value = 'qa.tester@example.com';
        else if (fieldHint.includes('title') || fieldHint.includes('project')) value = 'QA Validation Project';
        else if (fieldHint.includes('workspace')) value = 'QA Workspace';
        else if (fieldHint.includes('task')) value = 'Verify Sprint Flow';
        else if (fieldHint.includes('name')) value = 'QA Engineer';
        else if (fieldHint.includes('desc') || fieldHint.includes('note')) value = 'Automated QA verification test entry.';
        else if (fieldHint.includes('code') || fieldHint.includes('coupon')) value = 'WELCOME10';
        else value = 'QA Test Entry';
        thought = `[Positive] Mengisi ${input.selector} dengan data realistis (${value})`;
      }

      return {
        thought,
        action: {
          type: 'type',
          selector: input.selector,
          text: value,
          clearFirst: true,
          description: `Fill input ${input.selector}`,
        },
      };
    }

    // 2. Buttons / Links
    const buttons = interactiveElements.filter((el) => el.tag === 'button' || el.role === 'button');
    const links = interactiveElements.filter((el) => el.tag === 'a');

    const unclickedButtons = buttons.filter((b) => !clickedSelectors.has(b.selector));
    const targetButton = unclickedButtons[0] || buttons[0];

    if (targetButton) {
      const isCheckoutOrSubmit =
        targetButton.text.toLowerCase().includes('checkout') ||
        targetButton.text.toLowerCase().includes('order') ||
        targetButton.text.toLowerCase().includes('pay') ||
        targetButton.text.toLowerCase().includes('submit') ||
        targetButton.selector.includes('checkout');

      if ((persona.includes('gremlin') || persona.includes('speed')) && isCheckoutOrSubmit) {
        return {
          thought: `Testing race condition / idempotency by rapidly double clicking '${targetButton.text}' (${targetButton.selector})`,
          action: {
            type: 'double_click',
            selector: targetButton.selector,
            description: `Double click ${targetButton.selector}`,
          },
        };
      }

      return {
        thought: `Clicking button '${targetButton.text}' (${targetButton.selector}) to progress flow`,
        action: {
          type: 'click',
          selector: targetButton.selector,
          description: `Click ${targetButton.text}`,
        },
      };
    }

    if (links.length > 0) {
      const link = links[0];
      return {
        thought: `Navigating link '${link.text}' (${link.selector})`,
        action: {
          type: 'click',
          selector: link.selector,
          description: `Follow link ${link.text}`,
        },
      };
    }

    return {
      thought: 'Scrolling down to reveal additional viewport content.',
      action: {
        type: 'scroll',
        direction: 'down',
        amount: 400,
        description: 'Scroll viewport down',
      },
    };
  }

  async synthesizeFindings(
    signals: any[],
    steps: any[]
  ): Promise<any[]> {
    if (this.apiKey && !this.authFailed) {
      try {
        console.log(`[Gremlin AI] 🔍 Synthesizing findings with LLM (${this.model})...`);
        const res = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            messages: [
              { role: 'system', content: this.reportPromptTemplate },
              {
                role: 'user',
                content: `Telemetry signals:\n${JSON.stringify(signals, null, 2)}\n\nSteps executed:\n${JSON.stringify(steps, null, 2)}`,
              },
            ],
            temperature: 0.2,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const content = data.choices?.[0]?.message?.content || '[]';
          const parsed = JSON.parse(cleanJson(content));
          console.log(`[Gremlin AI] ✅ Successfully synthesized ${parsed.length} findings via ${this.model}`);
          return parsed;
        }
        const errText = await res.text().catch(() => '');
        this.handleUnauthorized(res.status, errText);
      } catch (err) {
        console.warn(`[Gremlin AI] ⚠️ Report synthesis via ${this.model} failed, falling back to deterministic builder:`, err);
      }
    }

    return [];
  }

  /**
   * Lightweight raw text/JSON completion for Playwright script generation,
   * inline suggestions, and targeted @file chat revisions.
   */
  async generateRawText(
    systemPrompt: string,
    userPrompt: string,
    timeoutMs = 25000
  ): Promise<string | null> {
    if (!this.apiKey || this.authFailed) return null;
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) {
        const data = await res.json();
        return data.choices?.[0]?.message?.content || null;
      }
      const errText = await res.text().catch(() => '');
      this.handleUnauthorized(res.status, errText);
    } catch (err) {
      console.warn(`[Gremlin AI] ⚠️ generateRawText via ${this.model} failed:`, err);
    }
    return null;
  }
}

export const llmClient = new LLMClient();
