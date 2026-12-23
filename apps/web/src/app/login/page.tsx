'use client';

import { ArrowRight, KeyRound, Lock, Mail, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LanguageToggle } from '../../components/LanguageToggle';
import { LoginAgentPreview } from '../../components/LoginAgentPreview';
import { useI18n } from '../../lib/i18n';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { loginGremlin, registerGremlin } from '../../lib/authApi';

export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        await loginGremlin(email, password);
      } else {
        await registerGremlin(name, email, password);
      }
      router.replace('/');
    } catch (err: any) {
      setError(err?.message || 'Autentikasi gagal');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background grid grid-cols-1 md:grid-cols-2">
      {/* Left Pane: Editorial Minimalist + Live CLI Beam */}
      <LoginAgentPreview />

      {/* Right Pane: Clean Login & Register Form */}
      <div className="relative flex items-center justify-center p-6 sm:p-10">
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
          <LanguageToggle />
        </div>
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="md:hidden text-center space-y-2">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl overflow-hidden border border-gremlin-500/30 bg-black shadow">
              <img src="/gremlin-logo.jpg" alt="Gremlin Logo" className="w-full h-full object-cover" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">GREMLIN</h1>
              <Badge variant="secondary" className="font-mono text-[10px] uppercase bg-gremlin-950/50 text-gremlin-400 border-gremlin-500/20">
                QA Studio
              </Badge>
            </div>
          </div>

          <Card className="border-neutral-800">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">
                {mode === 'login' ? t('login.title') : t('login.registerTitle')}
              </CardTitle>
              <CardDescription>
                {mode === 'login' ? t('login.subtitle') : t('login.registerSubtitle')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Tabs
                value={mode}
                onValueChange={(v) => {
                  setMode(v as 'login' | 'register');
                  setError(null);
                }}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="login">{t('login.tabLogin')}</TabsTrigger>
                  <TabsTrigger value="register">{t('login.tabRegister')}</TabsTrigger>
                </TabsList>

                <TabsContent value="login" className="pt-2">
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {error && (
                      <div className="p-3 rounded-md bg-gremlin-500/10 border border-gremlin-500/30 text-gremlin-300 text-xs">
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="login-email" className="text-xs">
                        Email
                      </Label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                        <Input
                          id="login-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="admin@gremlin.local"
                          className="pl-9"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="login-password" className="text-xs">
                        Password
                      </Label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                        <Input
                          id="login-password"
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="pl-9 font-mono"
                        />
                      </div>
                    </div>

                    <Button type="submit" className="w-full bg-gremlin-600 hover:bg-gremlin-500 text-white" disabled={loading}>
                      {loading ? t('login.submitting') : t('login.submitLogin')}
                      <ArrowRight className="w-4 h-4" />
                    </Button>

                    {process.env.NODE_ENV !== 'production' && (
                      <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Default local admin:</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs gap-1 hover:bg-gremlin-500/10 hover:text-gremlin-400"
                          onClick={() => {
                            setEmail('admin@gremlin.local');
                            setPassword('gremlin123');
                          }}
                        >
                          <KeyRound className="w-3 h-3" /> Isi Akun Default
                        </Button>
                      </div>
                    )}
                  </form>
                </TabsContent>

                <TabsContent value="register" className="pt-2">
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {error && (
                      <div className="p-3 rounded-md bg-gremlin-500/10 border border-gremlin-500/30 text-gremlin-300 text-xs">
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-name" className="text-xs">
                        Nama Lengkap
                      </Label>
                      <div className="relative">
                        <User className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                        <Input
                          id="reg-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="QA Engineer"
                          className="pl-9"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-email" className="text-xs">
                        Email
                      </Label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                        <Input
                          id="reg-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="qa@company.com"
                          className="pl-9"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="reg-password" className="text-xs">
                        Password (min. 6 karakter)
                      </Label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                        <Input
                          id="reg-password"
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="pl-9 font-mono"
                        />
                      </div>
                    </div>

                    <Button type="submit" className="w-full bg-gremlin-600 hover:bg-gremlin-500 text-white" disabled={loading}>
                      {loading ? 'Mendaftarkan...' : 'Buat Akun & Masuk'}
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
