import { RunForm } from '../components/RunForm';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Cpu, ShieldAlert, Sparkles, Terminal } from 'lucide-react';

export default function HomePage() {
  return (
    <div className="max-w-4xl mx-auto space-y-8 p-6">
      {/* Compact Header */}
      <div className="space-y-3 text-center">
        <Badge variant="outline" className="gap-1.5 px-3 py-1 text-xs border-gremlin-500/30 bg-gremlin-500/5 text-gremlin-400">
          <Sparkles className="w-3.5 h-3.5 text-gremlin-400" />
          One-Prompt Autonomous QA & Chaos Testing
        </Badge>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
          Uji Web App dari <span className="text-gremlin-500">Satu Prompt</span>
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
          Pilih tipe pengujian (Functional E2E, Chaos, API, Visual, Accessibility), tulis 1 prompt,
          dan Gremlin otomatis menyusun seluruh task pengujian, mengeksekusinya di Chromium, lalu
          menghasilkan script Playwright siap CI/CD.
        </p>
      </div>

      {/* Main Configuration Card */}
      <Card className="border-gremlin-500/10">
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="text-lg flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-gremlin-500" />
            Mulai Sesi Pengujian
          </CardTitle>
          <CardDescription>
            Gunakan One-Prompt Generator untuk menyusun seluruh skenario & test case otomatis, atau pilih mode cepat 1-klik.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <RunForm />
        </CardContent>
      </Card>

      {/* Capabilities Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-card/50 hover:border-gremlin-500/20 transition-colors">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-md bg-gremlin-500/10 text-gremlin-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-foreground">Vision & ARIA Observe</h4>
              <p className="text-xs text-muted-foreground mt-1">
                Membaca screenshot visual dan accessibility tree di setiap langkah.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 hover:border-gremlin-500/20 transition-colors">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-md bg-gremlin-500/10 text-gremlin-400">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-foreground">Real-time Detectors</h4>
              <p className="text-xs text-muted-foreground mt-1">
                Menangkap console crash, HTTP 500, dead click, dan loop tanpa henti.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 hover:border-gremlin-500/20 transition-colors">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-md bg-gremlin-500/10 text-gremlin-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-foreground">Playwright CI/CD Spec</h4>
              <p className="text-xs text-muted-foreground mt-1">
                Otomatis mengompilasi hasil pengujian menjadi file regression.spec.ts.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
