import type { Finding, Run, Scenario, Step } from '@gremlin/shared';
import { llmClient } from '../llm/client';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusBadgeIcon(status: string): string {
  switch (status) {
    case 'passed':
      return '✅ PASSED';
    case 'failed':
      return '❌ FAILED';
    case 'inconclusive':
      return '⚠️ INCONCLUSIVE';
    case 'blocked':
      return '🔒 BLOCKED';
    case 'skipped':
      return '⏭️ SKIPPED';
    default:
      return `⏳ ${status.toUpperCase()}`;
  }
}

export function buildEvidenceMarkdown(
  run: Run,
  scenarios: Scenario[],
  findings: Finding[],
  steps: Step[]
): string {
  const aiModeLabel = llmClient.hasLLMConfigured()
    ? `LLM (${llmClient.getModelName()})`
    : 'Deterministic Heuristic Fallback (no LLM_API_KEY)';

  const lines: string[] = [
    `# 👾 Gremlin QA Test Evidence & Coverage Report`,
    ``,
    `- **Run ID**: \`${run.id}\``,
    `- **Target URL**: ${run.url}`,
    `- **Status**: \`${run.status.toUpperCase()}\``,
    `- **AI Decision Engine**: \`${aiModeLabel}\` • **Verdict Evaluator**: \`Deterministic CheckSpec\``,
    `- **Persona**: \`${run.personaId}\` • **Viewport**: \`${run.viewport || 'desktop'}\``,
    `- **Waktu Mulai**: ${run.createdAt}`,
    `- **Waktu Selesai**: ${run.completedAt || '-'}`,
    `- **Ringkasan**: ${scenarios.length} skenario diuji • ${steps.length} langkah dieksekusi • ${findings.length} bug ditemukan`,
    ``,
    `---`,
    ``,
    `## 📋 Daftar Yang Diuji (Tested Scenarios & Tasks)`,
    ``,
  ];

  if (scenarios.length === 0) {
    lines.push(`_Tidak ada skenario terstruktur; pengujian dijalankan dalam mode eksplorasi bebas._`, ``);
  } else {
    scenarios.forEach((sc, idx) => {
      lines.push(`### ${idx + 1}. ${sc.title} — ${statusBadgeIcon(sc.status)}`);
      lines.push(`- **Tujuan (Goal)**: ${sc.goal}`);
      lines.push(`- **Risk**: \`${sc.risk.toUpperCase()}\` • **Viewport**: \`${sc.viewport || run.viewport || 'desktop'}\``);
      if (sc.verdict) {
        lines.push(`- **Verdict**: ${sc.verdict}`);
      }
      if (sc.checks && sc.checks.length > 0) {
        lines.push(`- **Kriteria Verifikasi**:`);
        sc.checks.forEach((chk) => {
          const mark = chk.result === 'met' ? '[x]' : chk.result === 'violated' ? '[!]' : '[ ]';
          lines.push(`  - ${mark} ${chk.criterion}${chk.evidence ? ` _(${chk.evidence})_` : ''}`);
        });
      } else if (sc.expect && sc.expect.length > 0) {
        lines.push(`- **Ekspektasi**:`);
        sc.expect.forEach((exp) => lines.push(`  - ${exp}`));
      }
      lines.push(``);
    });
  }

  lines.push(`---`, ``, `## 🚨 Temuan Bug / Defect (${findings.length})`, ``);
  if (findings.length === 0) {
    lines.push(`✅ Tidak ditemukan defect kritis selama sesi pengujian ini.`, ``);
  } else {
    findings.forEach((f, idx) => {
      lines.push(`### ${idx + 1}. [${f.severity}] ${f.title}`);
      lines.push(`- **Kategori**: \`${f.category}\` • **Pertama Terdeteksi**: Step #${f.firstDetectedStep}`);
      lines.push(`- **Deskripsi**: ${f.description}`);
      if (f.reproductionSteps?.length) {
        lines.push(`- **Langkah Reproduksi**:`);
        f.reproductionSteps.forEach((s, i) => lines.push(`  ${i + 1}. ${s}`));
      }
      if (f.suggestedFix) {
        lines.push(`- **Saran Perbaikan**: ${f.suggestedFix}`);
      }
      lines.push(``);
    });
  }

  lines.push(`---`, ``, `## 🧭 Audit Langkah Eksekusi (${steps.length} Steps)`, ``);
  lines.push(`| Step | Aksi | Target / Nilai | Pemikiran AI | Durasi |`);
  lines.push(`|---:|---|---|---|---:|`);
  steps.forEach((st) => {
    const act = st.action as any;
    const target = act.selector || act.url || act.key || act.direction || '-';
    const val = act.text ? ` ("${act.text}")` : '';
    const cleanThought = String(st.thought || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push(
      `| #${st.stepNumber} | \`${act.type}\` | \`${String(target).replace(/\|/g, '\\|')}${val}\` | ${cleanThought} | ${st.durationMs}ms |`
    );
  });

  lines.push(``);
  return lines.join('\n');
}

export function buildEvidenceHtml(
  run: Run,
  scenarios: Scenario[],
  findings: Finding[],
  steps: Step[]
): string {
  const passedCount = scenarios.filter((s) => s.status === 'passed').length;
  const failedCount = scenarios.filter((s) => s.status === 'failed').length;

  const scenarioRows = scenarios.length
    ? scenarios
        .map(
          (sc, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>
          <strong>${escapeHtml(sc.title)}</strong>
          <div class="muted">${escapeHtml(sc.goal)}</div>
          ${sc.verdict ? `<div class="verdict">${escapeHtml(sc.verdict)}</div>` : ''}
        </td>
        <td><span class="badge badge-${sc.status}">${escapeHtml(sc.status.toUpperCase())}</span></td>
        <td>
          ${
            sc.checks && sc.checks.length > 0
              ? `<ul>${sc.checks
                  .map(
                    (c) =>
                      `<li><strong>[${c.result.toUpperCase()}]</strong> ${escapeHtml(c.criterion)}</li>`
                  )
                  .join('')}</ul>`
              : sc.expect?.length
              ? `<ul>${sc.expect.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`
              : '-'
          }
        </td>
      </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="muted">Pengujian dijalankan dalam mode eksplorasi bebas tanpa daftar skenario terstruktur.</td></tr>`;

  const findingCards = findings.length
    ? findings
        .map(
          (f, idx) => `
      <div class="card">
        <div class="card-head">
          <span class="badge badge-${f.severity.toLowerCase()}">${escapeHtml(f.severity)}</span>
          <strong>${idx + 1}. ${escapeHtml(f.title)}</strong>
          <span class="muted">Step #${f.firstDetectedStep} • ${escapeHtml(f.category)}</span>
        </div>
        <p>${escapeHtml(f.description)}</p>
        ${
          f.reproductionSteps?.length
            ? `<ol>${f.reproductionSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
            : ''
        }
        ${f.suggestedFix ? `<p class="fix"><strong>Fix:</strong> ${escapeHtml(f.suggestedFix)}</p>` : ''}
      </div>`
        )
        .join('')
    : `<div class="card ok">✅ Tidak ada bug atau crash kritis yang terdeteksi dalam sesi ini.</div>`;

  const stepRows = steps
    .map((st) => {
      const act = st.action as any;
      const target = act.selector || act.url || act.key || act.direction || '-';
      return `
      <tr>
        <td>#${st.stepNumber}</td>
        <td><code>${escapeHtml(act.type)}</code></td>
        <td><code>${escapeHtml(String(target))}</code>${act.text ? ` <span class="muted">"${escapeHtml(act.text)}"</span>` : ''}</td>
        <td>${escapeHtml(st.thought || '')}</td>
        <td>${st.durationMs}ms</td>
      </tr>`;
    })
    .join('');

  const aiModeLabel = llmClient.hasLLMConfigured()
    ? `LLM (${llmClient.getModelName()})`
    : 'Deterministic Heuristic Fallback';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Gremlin QA Evidence Report — ${escapeHtml(run.id.slice(0, 8))}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; background: #09090b; color: #f4f4f5; margin: 0; padding: 32px; line-height: 1.5; }
    .container { max-width: 1024px; margin: 0 auto; }
    h1 { font-size: 24px; margin: 0 0 6px; }
    h2 { font-size: 18px; margin: 28px 0 12px; border-bottom: 1px solid #27272a; padding-bottom: 6px; }
    .meta { color: #a1a1aa; font-size: 13px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .stat { background: #18181b; border: 1px solid #27272a; border-radius: 10px; padding: 14px; }
    .stat-label { font-size: 11px; text-transform: uppercase; color: #a1a1aa; }
    .stat-val { font-size: 22px; font-weight: 700; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; background: #18181b; border: 1px solid #27272a; border-radius: 10px; overflow: hidden; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #27272a; text-align: left; vertical-align: top; }
    th { background: #0f0f12; color: #a1a1aa; font-size: 11px; text-transform: uppercase; }
    code { background: #27272a; padding: 2px 5px; border-radius: 4px; font-size: 12px; }
    .muted { color: #a1a1aa; font-size: 12px; margin-top: 2px; }
    .verdict { color: #e4e4e7; font-size: 12px; margin-top: 4px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; font-family: monospace; }
    .badge-passed { background: #064e3b; color: #34d399; }
    .badge-failed, .badge-critical { background: #4c0519; color: #fb7185; }
    .badge-high { background: #431407; color: #fb923c; }
    .badge-inconclusive, .badge-medium, .badge-blocked { background: #451a03; color: #fbbf24; }
    .badge-low, .badge-pending, .badge-skipped { background: #27272a; color: #d4d4d8; }
    .card { background: #18181b; border: 1px solid #27272a; border-radius: 10px; padding: 14px; margin-bottom: 12px; font-size: 13px; }
    .card.ok { border-color: #065f46; color: #34d399; }
    .card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
    .fix { color: #34d399; font-size: 12px; }
    ul, ol { margin: 6px 0; padding-left: 20px; }
    @media print { body { background: #fff; color: #111; } .stat, table, .card { background: #fff; border-color: #ddd; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>👾 Gremlin QA Evidence &amp; Test Coverage Report</h1>
    <div class="meta">
      Target: <code>${escapeHtml(run.url)}</code> • Run ID: <code>${escapeHtml(run.id)}</code> •
      Viewport: <code>${escapeHtml(run.viewport || 'desktop')}</code> •
      Engine: <code>${escapeHtml(aiModeLabel)}</code> •
      Verdict: <code>Deterministic CheckSpec</code> •
      Tanggal: ${escapeHtml(run.createdAt)}
    </div>

    <div class="grid">
      <div class="stat"><div class="stat-label">Skenario Diuji</div><div class="stat-val">${scenarios.length}</div></div>
      <div class="stat"><div class="stat-label">Lulus / Gagal</div><div class="stat-val">${passedCount} / ${failedCount}</div></div>
      <div class="stat"><div class="stat-label">Bug Ditemukan</div><div class="stat-val">${findings.length}</div></div>
      <div class="stat"><div class="stat-label">Total Langkah</div><div class="stat-val">${steps.length}</div></div>
    </div>

    <h2>📋 Daftar Yang Diuji (Scenarios &amp; Criteria)</h2>
    <table>
      <thead><tr><th>#</th><th>Skenario &amp; Tujuan</th><th>Status</th><th>Kriteria Verifikasi</th></tr></thead>
      <tbody>${scenarioRows}</tbody>
    </table>

    <h2>🚨 Temuan Bug / Defect (${findings.length})</h2>
    ${findingCards}

    <h2>🧭 Audit Langkah Eksekusi (${steps.length} Steps)</h2>
    <table>
      <thead><tr><th>Step</th><th>Aksi</th><th>Target</th><th>Reasoning AI</th><th>Durasi</th></tr></thead>
      <tbody>${stepRows}</tbody>
    </table>
  </div>
</body>
</html>`;
}
