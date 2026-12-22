import { Elysia } from 'elysia';
import { scopesRepo } from '../db/repo/scopes';
import { scopeTestCasesRepo } from '../db/repo/scopeTestCases';
import { scopeBugsRepo } from '../db/repo/scopeBugs';
import { discoveryPagesRepo, discoveryChangesRepo } from '../db/repo/discovery';
import { requireAuth } from '../middleware/requireAuth';

export const scopeRoutes = new Elysia({ prefix: '/scope' })

  /* ═══════ Scopes (SOP §5) ═══════ */
  .get('/', () => scopesRepo.list())

  .post('/', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const data = body as any;
    if (!data.projectName) {
      set.status = 400;
      return { error: 'Project Name is required' };
    }
    return scopesRepo.create(data);
  })

  .get('/:id', ({ params, set }) => {
    const scope = scopesRepo.getById(params.id);
    if (!scope) { set.status = 404; return { error: 'Scope not found' }; }
    return scope;
  })

  .put('/:id', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = scopesRepo.update(params.id, body as any);
    if (!updated) { set.status = 404; return { error: 'Scope not found' }; }
    return updated;
  })

  .delete('/:id', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: scopesRepo.delete(params.id) };
  })

  /* ═══════ Test Cases 21-field (SOP §8.1) ═══════ */
  .get('/test-cases', ({ query }) => {
    return scopeTestCasesRepo.list({
      scopeId: query.scopeId as string | undefined,
      status: query.status as string | undefined,
      approval: query.approval as string | undefined,
      search: query.search as string | undefined,
    });
  })

  .get('/test-cases/stats', ({ query }) => {
    return scopeTestCasesRepo.countByStatus(query.scopeId as string | undefined);
  })

  .post('/test-cases', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const data = body as any;
    if (!data.scenario) {
      set.status = 400;
      return { error: 'Scenario is required' };
    }
    return scopeTestCasesRepo.create(data);
  })

  .get('/test-cases/:tcId', ({ params, set }) => {
    const tc = scopeTestCasesRepo.getById(params.tcId);
    if (!tc) { set.status = 404; return { error: 'Test case not found' }; }
    return tc;
  })

  .put('/test-cases/:tcId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = scopeTestCasesRepo.update(params.tcId, body as any);
    if (!updated) { set.status = 404; return { error: 'Test case not found' }; }
    return updated;
  })

  .delete('/test-cases/:tcId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: scopeTestCasesRepo.delete(params.tcId) };
  })

  /* ═══════ Test Case Workflow Transitions ═══════ */
  .post('/test-cases/:tcId/transition', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const tc = scopeTestCasesRepo.getById(params.tcId);
    if (!tc) { set.status = 404; return { error: 'Test case not found' }; }
    const { action } = body as { action: string };

    // Approval transitions: Draft → Review → Approved, Approved → Draft (reject)
    const approvalTransitions: Record<string, Record<string, string>> = {
      'submit_review': { from: 'Draft', to: 'Review' },
      'approve':       { from: 'Review', to: 'Approved' },
      'reject':        { from: 'Review', to: 'Draft' },
      'revoke':        { from: 'Approved', to: 'Draft' },
    };

    // Status transitions: Not Run → Pass/Fail/Blocked, Pass/Fail/Blocked → Not Run (reset)
    const statusTransitions: Record<string, { from: string[]; to: string }> = {
      'mark_pass':    { from: ['Not Run', 'Fail', 'Blocked'], to: 'Pass' },
      'mark_fail':    { from: ['Not Run', 'Pass', 'Blocked'], to: 'Fail' },
      'mark_blocked': { from: ['Not Run', 'Pass', 'Fail'],    to: 'Blocked' },
      'reset':        { from: ['Pass', 'Fail', 'Blocked'],    to: 'Not Run' },
    };

    // Try approval transition
    if (approvalTransitions[action]) {
      const rule = approvalTransitions[action];
      if (tc.approval !== rule.from) {
        set.status = 422;
        return { error: `Cannot ${action}: current approval is "${tc.approval}", expected "${rule.from}"` };
      }
      return scopeTestCasesRepo.update(params.tcId, { approval: rule.to });
    }

    // Try status transition
    if (statusTransitions[action]) {
      const rule = statusTransitions[action];
      if (!rule.from.includes(tc.status)) {
        set.status = 422;
        return { error: `Cannot ${action}: current status is "${tc.status}"` };
      }
      const extra: any = { status: rule.to };
      if (rule.to !== 'Not Run') {
        extra.executionDate = new Date().toISOString().split('T')[0];
      }
      return scopeTestCasesRepo.update(params.tcId, extra);
    }

    set.status = 400;
    return { error: `Unknown action: ${action}` };
  })

  /* ═══════ Bugs 25-field (SOP §8.2) ═══════ */
  .get('/bugs', ({ query }) => {
    return scopeBugsRepo.list({
      scopeId: query.scopeId as string | undefined,
      status: query.status as string | undefined,
      severity: query.severity as string | undefined,
      search: query.search as string | undefined,
    });
  })

  .get('/bugs/stats', ({ query }) => {
    return {
      byStatus: scopeBugsRepo.countByStatus(query.scopeId as string | undefined),
      bySeverity: scopeBugsRepo.countBySeverity(query.scopeId as string | undefined),
    };
  })

  .post('/bugs', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const data = body as any;
    if (!data.title) {
      set.status = 400;
      return { error: 'Title is required' };
    }
    return scopeBugsRepo.create(data);
  })

  .get('/bugs/:bugId', ({ params, set }) => {
    const bug = scopeBugsRepo.getById(params.bugId);
    if (!bug) { set.status = 404; return { error: 'Bug not found' }; }
    return bug;
  })

  .put('/bugs/:bugId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = scopeBugsRepo.update(params.bugId, body as any);
    if (!updated) { set.status = 404; return { error: 'Bug not found' }; }
    return updated;
  })

  .delete('/bugs/:bugId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: scopeBugsRepo.delete(params.bugId) };
  })

  /* ═══════ Bug Lifecycle Transitions ═══════ */
  .post('/bugs/:bugId/transition', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const bug = scopeBugsRepo.getById(params.bugId);
    if (!bug) { set.status = 404; return { error: 'Bug not found' }; }
    const { action, ...extra } = body as { action: string; [k: string]: any };

    // Open → In Progress → Fixed → Verified → Closed
    // Also: Verified → Reopen (back to Open), Closed → Reopen
    const transitions: Record<string, { from: string[]; to: string; autoFields?: (b: any) => Record<string, any> }> = {
      'start': {
        from: ['Open'],
        to: 'In Progress',
        autoFields: () => ({ assignedTo: extra.assignedTo || bug.assignedTo || 'QA Engineer' }),
      },
      'fix': {
        from: ['In Progress', 'Open'],
        to: 'Fixed',
        autoFields: () => ({
          fixDescription: extra.fixDescription || bug.fixDescription,
          fixedDate: new Date().toISOString().split('T')[0],
          rootCause: extra.rootCause || bug.rootCause,
        }),
      },
      'verify': {
        from: ['Fixed'],
        to: 'Verified',
        autoFields: () => ({
          retestResult: 'Pass',
          retestDate: new Date().toISOString().split('T')[0],
          retestBy: extra.retestBy || 'QA',
        }),
      },
      'close': {
        from: ['Verified', 'Fixed'],
        to: 'Closed',
        autoFields: () => ({ agingDays: 0 }),
      },
      'reopen': {
        from: ['Verified', 'Closed', 'Fixed'],
        to: 'Open',
        autoFields: () => ({
          retestResult: extra.retestResult || 'Fail',
          retestDate: new Date().toISOString().split('T')[0],
          fixDescription: '',
          fixedDate: '',
        }),
      },
      'reject_fix': {
        from: ['Fixed'],
        to: 'In Progress',
        autoFields: () => ({
          retestResult: 'Fail',
          retestDate: new Date().toISOString().split('T')[0],
          retestBy: extra.retestBy || 'QA',
        }),
      },
    };

    const rule = transitions[action];
    if (!rule) {
      set.status = 400;
      return { error: `Unknown action: ${action}` };
    }

    if (!rule.from.includes(bug.status)) {
      set.status = 422;
      return { error: `Cannot ${action}: current status is "${bug.status}", expected one of [${rule.from.join(', ')}]` };
    }

    const autoFields = rule.autoFields ? rule.autoFields(bug) : {};
    return scopeBugsRepo.update(params.bugId, { status: rule.to, ...autoFields });
  })

  /* ═══════ Discovery (SOP §6–§7) ═══════ */
  .get('/discovery/pages', ({ query }) => {
    return discoveryPagesRepo.list(query.scopeId as string | undefined);
  })

  .get('/discovery/summary', ({ query }) => {
    return discoveryPagesRepo.summary(query.scopeId as string | undefined);
  })

  .post('/discovery/pages', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const data = body as any;
    if (!data.path) {
      set.status = 400;
      return { error: 'Path is required' };
    }
    // SOP AC-01.5: discovery cannot start before scope is approved
    if (data.scopeId) {
      const scope = scopesRepo.getById(data.scopeId);
      if (scope && scope.status === 'draft') {
        set.status = 403;
        return { error: 'Scope must be approved before starting discovery (SOP AC-01.5)' };
      }
    }
    return discoveryPagesRepo.create(data);
  })

  .put('/discovery/pages/:pageId', ({ headers, params, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const updated = discoveryPagesRepo.update(params.pageId, body as any);
    if (!updated) { set.status = 404; return { error: 'Page not found' }; }
    return updated;
  })

  .delete('/discovery/pages/:pageId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: discoveryPagesRepo.delete(params.pageId) };
  })

  .get('/discovery/changes', ({ query }) => {
    return discoveryChangesRepo.list(query.scopeId as string | undefined);
  })

  .post('/discovery/changes', ({ headers, body, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    const data = body as any;
    if (!data.path) {
      set.status = 400;
      return { error: 'Path is required' };
    }
    return discoveryChangesRepo.create(data);
  })

  .delete('/discovery/changes/:changeId', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: discoveryChangesRepo.delete(params.changeId) };
  })

  /* ═══════ Reports/KPI Aggregation (SOP §15) ═══════ */
  .get('/reports/kpi', ({ query }) => {
    const scopeId = query.scopeId as string | undefined;
    const tcStats = scopeTestCasesRepo.countByStatus(scopeId);
    const bugStats = scopeBugsRepo.countByStatus(scopeId);
    const bugSeverity = scopeBugsRepo.countBySeverity(scopeId);
    const allTCs = scopeTestCasesRepo.list({ scopeId });
    const allBugs = scopeBugsRepo.list({ scopeId });
    const discovery = discoveryPagesRepo.summary(scopeId);

    const totalTC = allTCs.length;
    const passCount = tcStats['Pass'] || 0;
    const failCount = tcStats['Fail'] || 0;
    const executedCount = totalTC - (tcStats['Not Run'] || 0);
    const automated = allTCs.filter(tc => tc.automationStatus === 'Automated').length;
    // SOP §15: only eligible (approved) TCs count toward automation coverage
    const eligibleTCs = allTCs.filter(tc => tc.approval === 'Approved');
    const eligibleAutomated = eligibleTCs.filter(tc => tc.automationStatus === 'Automated').length;

    // AI Test Approval Rate — TCs from AI source that were approved vs reviewed
    const aiGenerated = allTCs.filter(tc => tc.notes?.includes('ai-generated') || tc.notes?.includes('discovery-based'));
    const aiReviewed = aiGenerated.filter(tc => tc.approval !== 'Draft');
    const aiApproved = aiGenerated.filter(tc => tc.approval === 'Approved');

    // Mapping Validation Rate — discovery pages validated (mapped) vs reviewed (mapped + pending)
    const discoveryPages = discoveryPagesRepo.list(scopeId);
    const mappedPages = discoveryPages.filter(p => p.status === 'mapped');
    const reviewedPages = discoveryPages.filter(p => p.status === 'mapped' || p.status === 'pending');

    // Flaky Test Rate — TCs marked flaky in notes
    const flakyTCs = allTCs.filter(tc => tc.notes?.toLowerCase().includes('flaky'));

    // Defect Detection — confirmed bugs from automation
    const confirmedBugs = allBugs.filter(b => b.status !== 'Rejected');
    const automationBugs = confirmedBugs.filter(b => {
      if (!b.relatedTestCase) return false;
      const tc = allTCs.find(t => t.id === b.relatedTestCase);
      return tc?.automationStatus === 'Automated';
    });

    // Triage breakdown
    const triageCounts: Record<string, number> = {};
    for (const bug of allBugs) {
      const cat = bug.triageCategory || 'Not triaged';
      triageCounts[cat] = (triageCounts[cat] || 0) + 1;
    }

    return {
      testCases: {
        total: totalTC,
        byStatus: tcStats,
        executed: executedCount,
        passRate: executedCount > 0 ? Math.round((passCount / executedCount) * 100) : 0,
        failRate: executedCount > 0 ? Math.round((failCount / executedCount) * 100) : 0,
        automationCoverage: eligibleTCs.length > 0
          ? Math.round((eligibleAutomated / eligibleTCs.length) * 100)
          : (totalTC > 0 ? Math.round((automated / totalTC) * 100) : 0),
        aiTestApprovalRate: aiReviewed.length > 0
          ? Math.round((aiApproved.length / aiReviewed.length) * 100) : 0,
        flakyTestRate: executedCount > 0
          ? Math.round((flakyTCs.length / executedCount) * 100) : 0,
        flakyCount: flakyTCs.length,
        approvedCount: allTCs.filter(tc => tc.approval === 'Approved').length,
      },
      bugs: {
        total: allBugs.length,
        byStatus: bugStats,
        bySeverity: bugSeverity,
        byTriage: triageCounts,
        openCount: (bugStats['Open'] || 0) + (bugStats['In Progress'] || 0),
        avgAging: allBugs.length > 0
          ? Math.round(allBugs.filter(b => b.status === 'Open' || b.status === 'In Progress').reduce((a, b) => a + b.agingDays, 0) / Math.max(1, allBugs.filter(b => b.status === 'Open' || b.status === 'In Progress').length))
          : 0,
        defectDetection: automationBugs.length,
        confirmedDefects: confirmedBugs.length,
      },
      discovery: {
        ...discovery,
        mappingValidationRate: reviewedPages.length > 0
          ? Math.round((mappedPages.length / reviewedPages.length) * 100) : 0,
        discoveryCoverage: discoveryPages.length > 0
          ? Math.round(((mappedPages.length) / discoveryPages.length) * 100) : 0,
      },
    };
  })

  /* ═══════ Traceability Matrix ═══════ */
  .get('/reports/traceability', ({ query }) => {
    const scopeId = query.scopeId as string | undefined;
    const allTCs = scopeTestCasesRepo.list({ scopeId });
    const allBugs = scopeBugsRepo.list({ scopeId });

    // Group by refRequirement
    const reqMap = new Map<string, { testCases: number; executed: number; passed: number; failed: number; bugs: number }>();
    for (const tc of allTCs) {
      const req = tc.refRequirement || 'Unlinked';
      if (!reqMap.has(req)) reqMap.set(req, { testCases: 0, executed: 0, passed: 0, failed: 0, bugs: 0 });
      const entry = reqMap.get(req)!;
      entry.testCases++;
      if (tc.status !== 'Not Run') entry.executed++;
      if (tc.status === 'Pass') entry.passed++;
      if (tc.status === 'Fail') entry.failed++;
    }
    for (const bug of allBugs) {
      if (bug.relatedTestCase) {
        const tc = allTCs.find(t => t.id === bug.relatedTestCase);
        if (tc) {
          const req = tc.refRequirement || 'Unlinked';
          const entry = reqMap.get(req);
          if (entry) entry.bugs++;
        }
      }
    }

    return Array.from(reqMap.entries()).map(([requirement, data]) => ({
      requirement,
      ...data,
      coverage: data.testCases > 0 ? Math.round((data.executed / data.testCases) * 100) : 0,
    }));
  });
