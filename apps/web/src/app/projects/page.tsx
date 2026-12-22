'use client';

import type { Project } from '@gremlin/shared';
import { ArrowRight, FolderKanban, Globe, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { createProject, deleteProject, listProjects } from '../../lib/projectsApi';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('http://localhost:3002');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    try {
      setProjects(await listProjects());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !baseUrl.trim()) return;
    setCreating(true);
    try {
      await createProject({
        name: name.trim(),
        baseUrl: baseUrl.trim(),
        description: description.trim() || undefined,
      });
      setName('');
      setDescription('');
      await load();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <FolderKanban className="w-5 h-5" />
          QA Projects & Test Suites
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Kelola Project, Environment Profile, Object Repository (Self-Healing), Dual-Mode Test Cases, dan CSV/JSON Datasets.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Buat Project Baru</CardTitle>
          <CardDescription>Atau simpan langsung dari One-Prompt Mode di halaman utama.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama Project (mis. GlitchMart QA)"
              />
              <Input
                type="url"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://localhost:3002"
                className="font-mono"
              />
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
              />
            </div>
            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="px-0 text-xs text-muted-foreground"
                onClick={() => {
                  setName('GlitchMart E-Commerce QA');
                  setBaseUrl('http://localhost:3002');
                  setDescription('Regression & chaos test suite untuk GlitchMart demo');
                }}
              >
                ⚡ Isi Template Demo GlitchMart
              </Button>
              <Button type="submit" size="sm" disabled={creating}>
                <Plus className="w-4 h-4" />
                {creating ? 'Menyimpan...' : 'Buat Project'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <div className="text-sm text-muted-foreground">Memuat daftar project...</div>
      ) : projects.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            Belum ada QA Project. Buat project baru di atas atau generate dari One-Prompt Mode.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-rose-400"
                    onClick={async () => {
                      await deleteProject(p.id);
                      await load();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <CardDescription className="font-mono text-xs flex items-center gap-1.5 truncate">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  {p.baseUrl}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {p.description && <p className="text-xs text-muted-foreground">{p.description}</p>}
                <Link href={`/projects/${p.id}`} className="block">
                  <Button variant="secondary" size="sm" className="w-full">
                    Buka Workspace <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
