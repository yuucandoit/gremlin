'use client';

import { ExternalLink, FolderKanban, History, KeyRound, LogOut, PlusCircle, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type AuthUser, getCurrentUser, logoutGremlin } from '../lib/authApi';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  const isLoginRoute = pathname === '/login';

  useEffect(() => {
    let active = true;

    const verify = async () => {
      const current = await getCurrentUser();
      if (!active) return;
      setUser(current);
      setChecking(false);

      if (!current && !isLoginRoute) {
        router.replace('/login');
      } else if (current && isLoginRoute) {
        router.replace('/');
      }
    };

    verify();
    return () => {
      active = false;
    };
  }, [pathname, isLoginRoute, router]);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  if (checking || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-sm">
        <div className="flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span>Memeriksa sesi Gremlin...</span>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logoutGremlin();
    setUser(null);
    router.replace('/login');
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-xl">👾</span>
            <span className="font-bold text-base tracking-tight text-foreground">GREMLIN</span>
            <Badge variant="secondary" className="font-mono text-[10px] uppercase">
              QA Studio
            </Badge>
          </Link>

          <nav className="flex items-center gap-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" /> New Test
            </Link>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <FolderKanban className="w-3.5 h-3.5" /> Projects
            </Link>
            <Link
              href="/runs"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <History className="w-3.5 h-3.5" /> Runs
            </Link>
            <Link
              href="/api-keys"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" /> Open API
            </Link>
            <a
              href="http://localhost:3002"
              target="_blank"
              rel="noreferrer"
              className="ml-1 hidden sm:inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <span>Demo App</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <div className="ml-2 pl-2 border-l border-border flex items-center gap-2">
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <User className="w-3.5 h-3.5" />
                {user.email}
              </span>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleLogout}>
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>

      <footer className="border-t border-border py-5 text-center text-xs text-muted-foreground">
        <p>Gremlin QA Studio • Bun 1.4, Elysia, Playwright &amp; shadcn/ui</p>
      </footer>
    </>
  );
}
