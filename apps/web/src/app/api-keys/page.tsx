'use client';

import {
  Ban,
  Bot,
  Check,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { API_BASE } from '../../lib/api';
import { getStoredToken } from '../../lib/authApi';
import { useI18n } from '../../lib/i18n';

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const ALL_SCOPES = [
  { id: 'tests:generate', label: 'Generate QA Tasks (One-Prompt)' },
  { id: 'runs:write', label: 'Start / Trigger Test Runs' },
  { id: 'runs:read', label: 'Read Run Status & Scenarios' },
  { id: 'reports:read', label: 'Download Video, Report & Spec' },
  { id: 'projects:read', label: 'Read Projects & Suites' },
  { id: 'projects:write', label: 'Execute Project Test Cases' },
];

export default function ApiKeysPage() {
  const { lang, t } = useI18n();
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyName, setKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(ALL_SCOPES.map((s) => s.id));
  const [creating, setCreating] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [snippetTab, setSnippetTab] = useState('curl');
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => {
    const token = getStoredToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const loadKeys = async () => {
    try {
      const res = await fetch(`${API_BASE}/api-keys`, {
        headers: authHeaders(),
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setKeys(data.keys || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKeys();
  }, []);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api-keys`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: keyName.trim(),
          scopes: selectedScopes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat API Key');
      setNewlyCreatedKey(data.rawKey);
      setKeyName('');
      await loadKeys();
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat API Key');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyKey = (value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleRevoke = async (id: string) => {
    await fetch(`${API_BASE}/api-keys/${id}/revoke`, {
      method: 'POST',
      headers: authHeaders(),
    });
    await loadKeys();
  };

  const handleDelete = async (id: string) => {
    await fetch(`${API_BASE}/api-keys/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    await loadKeys();
  };

  const exampleKey = newlyCreatedKey || 'grm_live_YOUR_API_KEY';

  const curlSnippet = `# 1. Generate & langsung jalankan Functional E2E test dari bot / CI
curl -X POST "${API_BASE}/v1/tests/run" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${exampleKey}" \\
  -d '{
    "url": "http://localhost:3002",
    "testType": "functional_e2e",
    "prompt": "Uji alur checkout keranjang dan validasi kupon DISCOUNT99"
  }'

# 2. Cek status & daftar skenario yang diuji
curl "${API_BASE}/v1/runs/<RUN_ID>" \\
  -H "X-API-Key: ${exampleKey}"

# 3. Unduh bukti video (.webm) & checklist hasil uji (.md)
curl -o evidence.webm "${API_BASE}/v1/runs/<RUN_ID>/video" -H "X-API-Key: ${exampleKey}"
curl "${API_BASE}/v1/runs/<RUN_ID>/evidence?format=md" -H "X-API-Key: ${exampleKey}"`;

  const botSnippet = `// Contoh integrasi Telegram Bot / AI Agent (Node.js / Bun)
const GREMLIN_API = "${API_BASE}";
const API_KEY = "${exampleKey}";

async function runQaFromTelegram(targetUrl, prompt, testType = "functional_e2e") {
  const res = await fetch(\`\${GREMLIN_API}/v1/tests/run\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": API_KEY,
    },
    body: JSON.stringify({ url: targetUrl, prompt, testType }),
  });
  const data = await res.json();
  // Kirim data.runId & data.tasks ke chat Telegram, lalu polling data.links.status
  // Setelah status === "completed", kirim video (data.links.video) & checklist (data.links.evidenceMarkdown)
  return data;
}`;

  const pythonSnippet = `import requests

API_BASE = "${API_BASE}"
HEADERS = {"X-API-Key": "${exampleKey}"}

# Generate & jalankan pengujian otomatis
resp = requests.post(
    f"{API_BASE}/v1/tests/run",
    headers=HEADERS,
    json={
        "url": "http://localhost:3002",
        "testType": "full_suite",
        "prompt": "Uji seluruh alur belanja, chaos checkout, dan mobile responsive",
    },
)
print(resp.json())`;

  return (
    <div className="max-w-5xl mx-auto space-y-6 p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <KeyRound className="w-5 h-5" /> {t('apiKeys.title')}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t('apiKeys.subtitle')}
          </p>
        </div>

        <a
          href={`${API_BASE}/v1/openapi.json`}
          target="_blank"
          rel="noreferrer"
        >
          <Button variant="outline" size="sm">
            <Code2 className="w-4 h-4" />
            <span>OpenAPI 3.0 JSON</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
        </a>
      </div>

      {/* Newly Created API Key Reveal Banner */}
      {newlyCreatedKey && (
        <Card className="border-gremlin-500/40 bg-gremlin-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-gremlin-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />{' '}
              {lang === 'en' ? 'API Key Created — Copy Now!' : 'API Key Berhasil Dibuat — Salin Sekarang!'}
            </CardTitle>
            <CardDescription>
              {lang === 'en'
                ? 'For security, the raw key is only shown once (stored as a SHA-256 hash in SQLite).'
                : 'Demi keamanan, key asli hanya ditampilkan satu kali ini saja (di database disimpan dalam bentuk hash SHA-256).'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-0 px-3 py-2 rounded-md bg-background border border-border font-mono text-xs text-gremlin-300 break-all">
              {newlyCreatedKey}
            </code>
            <Button size="sm" onClick={() => handleCopyKey(newlyCreatedKey)}>
              {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey ? 'Tersalin!' : 'Salin API Key'}</span>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Generate New Key Card */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Generate API Key Baru</CardTitle>
          <CardDescription>
            Berikan nama aplikasi/bot dan pilih izin (scopes) yang dibutuhkan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="space-y-4">
            {error && (
              <div className="p-3 rounded-md bg-destructive/20 border border-destructive/50 text-rose-300 text-xs">
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Input
                required
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="Nama integrasi (mis. Telegram QA Bot, GitHub Actions CI)"
                className="flex-1"
              />
              <Button type="submit" disabled={creating || selectedScopes.length === 0}>
                <Plus className="w-4 h-4" />
                {creating ? 'Generating...' : 'Generate API Key'}
              </Button>
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Scopes / Hak Akses</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {ALL_SCOPES.map((s) => {
                  const checked = selectedScopes.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleScope(s.id)}
                      className={`p-2.5 rounded-md border text-left text-xs flex items-center gap-2 transition cursor-pointer ${
                        checked
                          ? 'border-primary bg-accent/60 text-foreground'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      <div
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          checked ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold truncate">{s.id}</div>
                        <div className="text-[10px] text-muted-foreground truncate">{s.label}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Existing Keys List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daftar API Key ({keys.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-xs text-muted-foreground">Memuat API keys...</div>
          ) : keys.length === 0 ? (
            <div className="text-xs text-muted-foreground py-6 text-center">
              Belum ada API Key. Generate key pertama Anda di atas untuk menghubungkan bot atau agent eksternal.
            </div>
          ) : (
            <div className="space-y-2.5">
              {keys.map((k) => {
                const isRevoked = Boolean(k.revokedAt);
                return (
                  <div
                    key={k.id}
                    className={`p-3.5 rounded-lg border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isRevoked ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{k.name}</span>
                        <Badge variant={isRevoked ? 'destructive' : 'success'} className="text-[10px] font-mono">
                          {isRevoked ? 'REVOKED' : 'ACTIVE'}
                        </Badge>
                        <code className="text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                          {k.keyPrefix}
                        </code>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {k.scopes.map((sc) => (
                          <Badge key={sc} variant="outline" className="text-[10px] font-mono">
                            {sc}
                          </Badge>
                        ))}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Dibuat: {new Date(k.createdAt).toLocaleString()} • Terakhir dipakai:{' '}
                        {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Belum pernah'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isRevoked && (
                        <Button variant="outline" size="sm" onClick={() => handleRevoke(k.id)}>
                          <Ban className="w-3.5 h-3.5" /> Revoke
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-rose-400"
                        onClick={() => handleDelete(k.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Open API Quickstart Docs for Bots / External Agents */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Bot className="w-4 h-4" /> Contoh Integrasi Bot Telegram &amp; External Agent
          </CardTitle>
          <CardDescription>
            Gunakan header <code className="font-mono text-foreground">X-API-Key</code> atau{' '}
            <code className="font-mono text-foreground">Authorization: Bearer grm_live_...</code> pada seluruh endpoint <code className="font-mono text-foreground">/v1/*</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={snippetTab} onValueChange={setSnippetTab}>
            <TabsList>
              <TabsTrigger value="curl">cURL</TabsTrigger>
              <TabsTrigger value="bot">Telegram Bot (JS/Bun)</TabsTrigger>
              <TabsTrigger value="python">Python Agent</TabsTrigger>
            </TabsList>

            <TabsContent value="curl">
              <pre className="p-4 rounded-lg bg-background border border-border text-xs font-mono text-gremlin-300 overflow-x-auto leading-relaxed">
                <code>{curlSnippet}</code>
              </pre>
            </TabsContent>
            <TabsContent value="bot">
              <pre className="p-4 rounded-lg bg-background border border-border text-xs font-mono text-gremlin-300 overflow-x-auto leading-relaxed">
                <code>{botSnippet}</code>
              </pre>
            </TabsContent>
            <TabsContent value="python">
              <pre className="p-4 rounded-lg bg-background border border-border text-xs font-mono text-amber-300 overflow-x-auto leading-relaxed">
                <code>{pythonSnippet}</code>
              </pre>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
