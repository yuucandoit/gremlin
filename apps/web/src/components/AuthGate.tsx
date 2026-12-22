'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type AuthUser, getCurrentUser, logoutGremlin } from '../lib/authApi';
import { Sidebar } from './Sidebar';
import { ThemeToggle } from './ThemeToggle';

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
        router.replace('/dashboard');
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
          <div className="w-4 h-4 border-2 border-gremlin-500 border-t-transparent rounded-full animate-spin" />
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

  // Page title mapping
  const getPageTitle = () => {
    if (pathname === '/') return 'New Test';
    if (pathname.startsWith('/studio')) return 'Chatbot QA Studio';
    if (pathname.startsWith('/manual')) return 'Manual Builder';
    if (pathname === '/dashboard') return 'Dashboard';
    if (pathname === '/scope') return 'Scope & Authorization';
    if (pathname === '/discovery') return 'Discovery & Map';
    if (pathname === '/test-cases') return 'Test Cases';
    if (pathname === '/bugs') return 'Bug Tracker';
    if (pathname.startsWith('/runs')) return 'Runs';
    if (pathname.startsWith('/projects')) return 'Projects';
    if (pathname === '/reports') return 'Reports & KPI';
    if (pathname === '/api-keys') return 'Open API';
    return 'Gremlin';
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar user={user} onLogout={handleLogout} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 shrink-0 bg-surface-card border-b border-surface-border px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 pl-10 md:pl-0">
            <span className="font-semibold text-sm text-white">{getPageTitle()}</span>
            <span className="text-neutral-700">|</span>
            <span className="text-xs text-neutral-500 font-mono">Gremlin QA Studio</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="chip chip-pass text-[10px]">● Online</span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
