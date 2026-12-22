'use client';

import type {
  ActionType,
  TestCase,
  TestCaseExecutionReport,
  TestCaseStep,
} from '@gremlin/shared';
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  Code2,
  Database,
  FileCode2,
  Layers,
  Play,
  Plus,
  Save,
  Settings,
  Table2,
  Trash2,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Input } from '../../../components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/tabs';
import { Textarea } from '../../../components/ui/textarea';
import {
  createDataset,
  createEnvProfile,
  createTestCase,
  createTestObject,
  createTestSuite,
  deleteDataset,
  deleteEnvProfile,
  deleteTestCase,
  deleteTestObject,
  deleteTestSuite,
  executeTestCase,
  getProjectDetail,
  type ProjectDetailBundle,
  updateTestCase,
} from '../../../lib/projectsApi';

const SUPPORTED_ACTIONS: ActionType[] = [
  'click',
  'double_click',
  'type',
  'navigate',
  'select',
  'hover',
  'press_key',
  'wait',
  'upload_file',
  'expect_download',
  'handle_dialog',
  'drag_and_drop',
  'iframe_action',
  'switch_tab',
];

export default function ProjectWorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = use(params);
  const [bundle, setBundle] = useState<ProjectDetailBundle | null>(null);
  const [activeTab, setActiveTab] = useState('cases');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'table' | 'code'>('table');
  const [stepsDraft, setStepsDraft] = useState<TestCaseStep[]>([]);
  const [codeDraft, setCodeDraft] = useState('');
  const [datasetDraft, setDatasetDraft] = useState<string>('');
  const [savingCase, setSavingCase] = useState(false);
  const [runningCase, setRunningCase] = useState(false);
  const [execReport, setExecReport] = useState<TestCaseExecutionReport | null>(null);

  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newObjName, setNewObjName] = useState('');
  const [newObjSelector, setNewObjSelector] = useState('');
  const [newObjFallbacks, setNewObjFallbacks] = useState('');
  const [newDatasetName, setNewDatasetName] = useState('');
  const [newDatasetFormat, setNewDatasetFormat] = useState<'csv' | 'json'>('csv');
  const [newDatasetRaw, setNewDatasetRaw] = useState(
    'email,coupon\ntester1@demo.com,SAVE10\ntester2@demo.com,DISCOUNT99'
  );
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileUrl, setNewProfileUrl] = useState('');
  const [newSuiteName, setNewSuiteName] = useState('');

  const selectCase = (tc: TestCase) => {
    setSelectedCaseId(tc.id);
    setStepsDraft(tc.steps || []);
    setCodeDraft(tc.playwrightCode || '');
    setDatasetDraft(tc.datasetId || '');
    setExecReport(null);
  };

  const load = async () => {
    const data = await getProjectDetail(projectId);
    setBundle(data);
    if (!selectedCaseId && data.testCases.length > 0) {
      selectCase(data.testCases[0]);
    } else if (selectedCaseId) {
      const current = data.testCases.find((c) => c.id === selectedCaseId);
      if (current) selectCase(current);
    }
  };

  useEffect(() => {
    load();
  }, [projectId]);

  if (!bundle) {
    return <div className="text-sm text-muted-foreground">Memuat workspace project...</div>;
  }

  const selectedCase = bundle.testCases.find((c) => c.id === selectedCaseId) || null;

  const addEmptyStep = () => {
    setStepsDraft([
      ...stepsDraft,
      {
        id: crypto.randomUUID(),
        order: stepsDraft.length + 1,
        action: { type: 'click', selector: '#btn-add-cart-1' },
        objectId: null,
        value: '',
        assertion: '',
      },
    ]);
  };

  const updateStep = (idx: number, updater: (s: TestCaseStep) => TestCaseStep) => {
    setStepsDraft((prev) => prev.map((s, i) => (i === idx ? updater(s) : s)));
  };

  const removeStep = (idx: number) => {
    setStepsDraft((prev) =>
      prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 }))
    );
  };

  const handleSaveCase = async () => {
    if (!selectedCase) return;
    setSavingCase(true);
    try {
      const updated = await updateTestCase(projectId, selectedCase.id, {
        steps: stepsDraft,
        playwrightCode: editorMode === 'code' ? codeDraft : undefined,
        datasetId: datasetDraft || null,
        syncCodeFromSteps: editorMode === 'table',
      });
      setCodeDraft(updated.playwrightCode || '');
      await load();
    } finally {
      setSavingCase(false);
    }
  };

  const handleRunCase = async () => {
    if (!selectedCase) return;
    setRunningCase(true);
    setExecReport(null);
    try {
      await handleSaveCase();
      const report = await executeTestCase(projectId, selectedCase.id);
      setExecReport(report);
      await load();
    } catch (err: any) {
      alert(err?.message || 'Gagal menjalankan test case');
    } finally {
      setRunningCase(false);
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/projects"
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Projects
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {bundle.project.name}
          </h1>
          <p className="text-xs font-mono text-muted-foreground">{bundle.project.baseUrl}</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="cases">
            <FileCode2 className="w-3.5 h-3.5" /> Test Cases ({bundle.testCases.length})
          </TabsTrigger>
          <TabsTrigger value="objects">
            <Box className="w-3.5 h-3.5" /> Objects ({bundle.testObjects.length})
          </TabsTrigger>
          <TabsTrigger value="datasets">
            <Database className="w-3.5 h-3.5" /> Datasets ({bundle.datasets.length})
          </TabsTrigger>
          <TabsTrigger value="profiles">
            <Settings className="w-3.5 h-3.5" /> Env Profiles ({bundle.envProfiles.length})
          </TabsTrigger>
          <TabsTrigger value="suites">
            <Layers className="w-3.5 h-3.5" /> Suites ({bundle.testSuites.length})
          </TabsTrigger>
        </TabsList>

        {/* TEST CASES */}
        <TabsContent value="cases">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <Card className="lg:col-span-3">
              <CardHeader className="p-4 pb-3">
                <CardTitle className="text-xs uppercase text-muted-foreground">Test Cases</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-3">
                <div className="flex gap-1.5">
                  <Input
                    value={newCaseTitle}
                    onChange={(e) => setNewCaseTitle(e.target.value)}
                    placeholder="Judul baru..."
                    className="h-8 text-xs"
                  />
                  <Button
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={async () => {
                      if (!newCaseTitle.trim()) return;
                      const tc = await createTestCase(projectId, { title: newCaseTitle.trim() });
                      setNewCaseTitle('');
                      await load();
                      selectCase(tc);
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </Button>
                </div>

                <div className="space-y-1.5">
                  {bundle.testCases.map((tc) => (
                    <div
                      key={tc.id}
                      onClick={() => selectCase(tc)}
                      className={`px-2.5 py-2 rounded-md border text-xs flex items-center justify-between cursor-pointer transition ${
                        selectedCaseId === tc.id
                          ? 'bg-accent border-primary text-foreground font-medium'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span className="truncate">{tc.title}</span>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteTestCase(projectId, tc.id);
                          if (selectedCaseId === tc.id) setSelectedCaseId(null);
                          await load();
                        }}
                        className="text-muted-foreground hover:text-rose-400 ml-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-9">
              <CardContent className="p-6 space-y-5">
                {!selectedCase ? (
                  <div className="text-center py-12 text-sm text-muted-foreground">
                    Pilih atau buat Test Case di kiri untuk membuka Dual-Mode Editor.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-foreground">{selectedCase.title}</h2>
                          {selectedCase.mode === 'code' && (
                            <Badge variant="warning" className="text-[10px] font-mono">
                              Custom Code Protected
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Database className="w-3.5 h-3.5" />
                          <select
                            value={datasetDraft}
                            onChange={(e) => setDatasetDraft(e.target.value)}
                            className="bg-background border border-input rounded-md px-2 py-1 text-xs text-foreground"
                          >
                            <option value="">Tanpa Dataset (1x Run)</option>
                            {bundle.datasets.map((ds) => (
                              <option key={ds.id} value={ds.id}>
                                {ds.name} ({ds.rows.length} rows)
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-md bg-muted p-0.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={editorMode === 'table' ? 'secondary' : 'ghost'}
                            className="h-7 px-2.5 text-xs"
                            onClick={() => setEditorMode('table')}
                          >
                            <Table2 className="w-3.5 h-3.5" /> Table
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={editorMode === 'code' ? 'secondary' : 'ghost'}
                            className="h-7 px-2.5 text-xs"
                            onClick={() => setEditorMode('code')}
                          >
                            <Code2 className="w-3.5 h-3.5" /> Code
                          </Button>
                        </div>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleSaveCase}
                          disabled={savingCase}
                        >
                          <Save className="w-3.5 h-3.5" /> {savingCase ? 'Saving...' : 'Simpan'}
                        </Button>

                        <Button size="sm" onClick={handleRunCase} disabled={runningCase}>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          {runningCase ? 'Running...' : 'Run Data-Driven'}
                        </Button>
                      </div>
                    </div>

                    {editorMode === 'table' ? (
                      <div className="space-y-3">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-border text-muted-foreground">
                                <th className="py-2 pr-2">#</th>
                                <th className="py-2 pr-2">Action</th>
                                <th className="py-2 pr-2">Object / Selector</th>
                                <th className="py-2 pr-2">Value ({'{{row.col}}'})</th>
                                <th className="py-2 pr-2">Assertion</th>
                                <th className="py-2"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {stepsDraft.map((step, idx) => (
                                <tr key={step.id}>
                                  <td className="py-2 pr-2 font-mono text-muted-foreground">{step.order}</td>
                                  <td className="py-2 pr-2">
                                    <select
                                      value={step.action.type}
                                      onChange={(e) => {
                                        const nextType = e.target.value as ActionType;
                                        updateStep(idx, (s) => ({
                                          ...s,
                                          action: {
                                            type: nextType,
                                            selector: (s.action as any).selector || '',
                                          } as any,
                                        }));
                                      }}
                                      className="bg-background border border-input rounded-md px-2 py-1 text-foreground font-mono"
                                    >
                                      {SUPPORTED_ACTIONS.map((a) => (
                                        <option key={a} value={a}>{a}</option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 pr-2 space-y-1">
                                    <select
                                      value={step.objectId || ''}
                                      onChange={(e) => {
                                        const objId = e.target.value || null;
                                        const obj = bundle.testObjects.find((o) => o.id === objId);
                                        updateStep(idx, (s) => ({
                                          ...s,
                                          objectId: objId,
                                          action: obj
                                            ? ({ ...s.action, selector: obj.primarySelector } as any)
                                            : s.action,
                                        }));
                                      }}
                                      className="w-full bg-background border border-input rounded-md px-2 py-1 text-foreground"
                                    >
                                      <option value="">Raw Selector</option>
                                      {bundle.testObjects.map((o) => (
                                        <option key={o.id} value={o.id}>📦 {o.name}</option>
                                      ))}
                                    </select>
                                    {!step.objectId && (
                                      <Input
                                        value={(step.action as any).selector || ''}
                                        onChange={(e) =>
                                          updateStep(idx, (s) => ({
                                            ...s,
                                            action: { ...s.action, selector: e.target.value } as any,
                                          }))
                                        }
                                        placeholder="#selector"
                                        className="h-7 font-mono text-xs"
                                      />
                                    )}
                                  </td>
                                  <td className="py-2 pr-2">
                                    <Input
                                      value={step.value ?? (step.action as any).text ?? (step.action as any).url ?? ''}
                                      onChange={(e) => updateStep(idx, (s) => ({ ...s, value: e.target.value }))}
                                      placeholder="{{row.email}}"
                                      className="h-7 font-mono text-xs"
                                    />
                                  </td>
                                  <td className="py-2 pr-2">
                                    <Input
                                      value={step.assertion || ''}
                                      onChange={(e) => updateStep(idx, (s) => ({ ...s, assertion: e.target.value }))}
                                      placeholder="Contains text..."
                                      className="h-7 text-xs"
                                    />
                                  </td>
                                  <td className="py-2">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-muted-foreground hover:text-rose-400"
                                      onClick={() => removeStep(idx)}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <Button variant="outline" size="sm" onClick={addEmptyStep}>
                          <Plus className="w-3.5 h-3.5" /> Tambah Step
                        </Button>
                      </div>
                    ) : (
                      <Textarea
                        value={codeDraft}
                        onChange={(e) => setCodeDraft(e.target.value)}
                        rows={16}
                        className="font-mono text-xs text-gremlin-300"
                      />
                    )}

                    {execReport && (
                      <Card className="bg-background/60">
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>
                              Hasil: {execReport.passedIterations}/{execReport.totalIterations} iterasi lulus
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              Env: {execReport.envProfileName || 'default'}
                            </Badge>
                          </div>
                          {execReport.iterations.map((iter) => (
                            <div
                              key={iter.rowIndex}
                              className="p-3 rounded-md border border-border text-xs space-y-1"
                            >
                              <div className="flex items-center gap-2 font-medium">
                                {iter.status === 'passed' ? (
                                  <CheckCircle2 className="w-4 h-4 text-gremlin-400" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-rose-400" />
                                )}
                                <span>
                                  Row #{iter.rowIndex + 1} • {iter.stepsExecuted} steps ({iter.durationMs}ms)
                                </span>
                                {iter.healedCount > 0 && (
                                  <Badge variant="warning" className="text-[10px] font-mono">
                                    Self-Healed {iter.healedCount}x
                                  </Badge>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {JSON.stringify(iter.rowData)}
                              </div>
                              {iter.healEvents && iter.healEvents.length > 0 && (
                                <div className="space-y-0.5 pt-1 text-[11px] font-mono text-amber-300">
                                  {iter.healEvents.map((he, i) => (
                                    <div key={i}>
                                      ✨ Step #{he.stepOrder}: {he.originalSelector} → {he.newSelector} ({he.strategy})
                                    </div>
                                  ))}
                                </div>
                              )}
                              {iter.error && <div className="font-mono text-rose-400">{iter.error}</div>}
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* OBJECT REPOSITORY */}
        <TabsContent value="objects">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Object Repository & Self-Healing Locators</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <Input
                  value={newObjName}
                  onChange={(e) => setNewObjName(e.target.value)}
                  placeholder="Nama Object (mis. btn_checkout)"
                />
                <Input
                  value={newObjSelector}
                  onChange={(e) => setNewObjSelector(e.target.value)}
                  placeholder="Primary Selector (#btn-checkout)"
                  className="font-mono"
                />
                <Input
                  value={newObjFallbacks}
                  onChange={(e) => setNewObjFallbacks(e.target.value)}
                  placeholder="Fallbacks (pisah koma)"
                  className="font-mono"
                />
                <Button
                  onClick={async () => {
                    if (!newObjName.trim() || !newObjSelector.trim()) return;
                    await createTestObject(projectId, {
                      name: newObjName.trim(),
                      primarySelector: newObjSelector.trim(),
                      fallbackSelectors: newObjFallbacks
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                    setNewObjName('');
                    setNewObjSelector('');
                    setNewObjFallbacks('');
                    await load();
                  }}
                >
                  <Plus className="w-4 h-4" /> Tambah Object
                </Button>
              </div>
              <div className="space-y-2">
                {bundle.testObjects.map((obj) => (
                  <div
                    key={obj.id}
                    className="p-3 rounded-lg border border-border flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold flex items-center gap-2">
                        📦 {obj.name}
                        {obj.lastHealedAt && <Badge variant="warning">Healed</Badge>}
                      </div>
                      <div className="font-mono text-gremlin-400">Primary: {obj.primarySelector}</div>
                      {obj.fallbackSelectors.length > 0 && (
                        <div className="font-mono text-muted-foreground">
                          Fallbacks: {obj.fallbackSelectors.join(' | ')}
                        </div>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        await deleteTestObject(projectId, obj.id);
                        await load();
                      }}
                    >
                      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-rose-400" />
                    </Button>
                  </div>
                ))}
              </div>

              {bundle.healLogs && bundle.healLogs.length > 0 && (
                <div className="pt-4 border-t border-border space-y-2">
                  <div className="text-xs font-semibold text-amber-300">
                    Audit Log Self-Healing Locator ({bundle.healLogs.length})
                  </div>
                  <div className="space-y-1.5">
                    {bundle.healLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-2.5 rounded-md bg-background border border-border text-[11px] font-mono flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-semibold text-foreground">{log.objectName || log.objectId}</span>:{' '}
                          <span className="text-rose-400 line-through">{log.originalSelector}</span> →{' '}
                          <span className="text-gremlin-400">{log.newSelector}</span>{' '}
                          <Badge variant="outline" className="text-[9px] ml-1">{log.strategy}</Badge>
                        </div>
                        <span className="text-muted-foreground">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* DATASETS */}
        <TabsContent value="datasets">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Data-Driven Datasets (CSV / JSON)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2.5">
                <Input
                  value={newDatasetName}
                  onChange={(e) => setNewDatasetName(e.target.value)}
                  placeholder="Nama Dataset (mis. Checkout Coupons)"
                />
                <select
                  value={newDatasetFormat}
                  onChange={(e) => setNewDatasetFormat(e.target.value as 'csv' | 'json')}
                  className="bg-background border border-input rounded-md px-3 text-xs"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </select>
                <Button
                  onClick={async () => {
                    if (!newDatasetName.trim() || !newDatasetRaw.trim()) return;
                    await createDataset(projectId, {
                      name: newDatasetName.trim(),
                      format: newDatasetFormat,
                      rawContent: newDatasetRaw,
                    });
                    setNewDatasetName('');
                    await load();
                  }}
                >
                  Simpan Dataset
                </Button>
              </div>
              <Textarea
                value={newDatasetRaw}
                onChange={(e) => setNewDatasetRaw(e.target.value)}
                rows={4}
                className="font-mono text-xs"
              />
              <div className="space-y-2">
                {bundle.datasets.map((ds) => (
                  <div
                    key={ds.id}
                    className="p-3 rounded-lg border border-border flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold flex items-center gap-2">
                        {ds.name}
                        <Badge variant="secondary" className="font-mono uppercase text-[10px]">
                          {ds.format} • {ds.rows.length} rows
                        </Badge>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-1">
                        {JSON.stringify(ds.rows[0] || {})}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        await deleteDataset(projectId, ds.id);
                        await load();
                      }}
                    >
                      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-rose-400" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ENV PROFILES */}
        <TabsContent value="profiles">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Environment Profiles</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2.5">
                <Input
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="staging"
                  className="max-w-[180px]"
                />
                <Input
                  value={newProfileUrl}
                  onChange={(e) => setNewProfileUrl(e.target.value)}
                  placeholder="https://staging.example.com"
                  className="font-mono"
                />
                <Button
                  onClick={async () => {
                    if (!newProfileName.trim() || !newProfileUrl.trim()) return;
                    await createEnvProfile(projectId, {
                      name: newProfileName.trim(),
                      baseUrl: newProfileUrl.trim(),
                    });
                    setNewProfileName('');
                    setNewProfileUrl('');
                    await load();
                  }}
                >
                  Tambah Env
                </Button>
              </div>
              <div className="space-y-2">
                {bundle.envProfiles.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-lg border border-border flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold flex items-center gap-2">
                        {p.name}
                        {p.isDefault && <Badge variant="success">Default</Badge>}
                      </div>
                      <div className="font-mono text-muted-foreground">{p.baseUrl}</div>
                    </div>
                    {!p.isDefault && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={async () => {
                          await deleteEnvProfile(projectId, p.id);
                          await load();
                        }}
                      >
                        <Trash2 className="w-4 h-4 text-muted-foreground hover:text-rose-400" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* SUITES */}
        <TabsContent value="suites">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Test Suites</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2.5">
                <Input
                  value={newSuiteName}
                  onChange={(e) => setNewSuiteName(e.target.value)}
                  placeholder="Nama Suite (mis. Checkout Smoke)"
                />
                <Button
                  onClick={async () => {
                    if (!newSuiteName.trim()) return;
                    await createTestSuite(projectId, {
                      name: newSuiteName.trim(),
                      testCaseIds: bundle.testCases.map((c) => c.id),
                    });
                    setNewSuiteName('');
                    await load();
                  }}
                >
                  Buat Suite
                </Button>
              </div>
              <div className="space-y-2">
                {bundle.testSuites.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-lg border border-border flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-muted-foreground">
                        {s.testCaseIds.length} Test Cases • Browsers: {s.browserMatrix.join(', ')}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        await deleteTestSuite(projectId, s.id);
                        await load();
                      }}
                    >
                      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-rose-400" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
