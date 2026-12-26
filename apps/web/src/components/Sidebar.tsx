'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  PlusCircle,
  Shield,
  Compass,
  CheckSquare,
  Bug,
  Clock,
  FolderGit2,
  FolderKanban,
  BarChart3,
  KeyRound,
  LogOut,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Menu,
  X,
} from 'lucide-react';
import type { AuthUser } from '../lib/authApi';
import { type TranslationKey, useI18n } from '../lib/i18n';

interface SidebarProps {
  user: AuthUser;
  onLogout: () => void;
}

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  matchPrefix?: boolean;
}

interface NavSection {
  titleKey: TranslationKey;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    titleKey: 'nav.section.overview',
    items: [
      {
        href: '/dashboard',
        labelKey: 'nav.dashboard',
        icon: <LayoutDashboard className="w-4 h-4" />,
      },
      {
        href: '/',
        labelKey: 'nav.newTest',
        icon: <PlusCircle className="w-4 h-4" />,
      },
    ],
  },
  {
    titleKey: 'nav.section.governance',
    items: [
      {
        href: '/scope',
        labelKey: 'nav.scope',
        icon: <Shield className="w-4 h-4" />,
        badge: '✓',
        badgeColor: 'bg-emerald-500/15 text-emerald-400',
      },
      {
        href: '/discovery',
        labelKey: 'nav.discovery',
        icon: <Compass className="w-4 h-4" />,
      },
    ],
  },
  {
    titleKey: 'nav.section.testing',
    items: [
      {
        href: '/test-cases',
        labelKey: 'nav.testCases',
        icon: <CheckSquare className="w-4 h-4" />,
      },
      {
        href: '/bugs',
        labelKey: 'nav.bugs',
        icon: <Bug className="w-4 h-4" />,
      },
      {
        href: '/runs',
        labelKey: 'nav.runs',
        icon: <Clock className="w-4 h-4" />,
        matchPrefix: true,
      },
      {
        href: '/projects',
        labelKey: 'nav.projects',
        icon: <FolderKanban className="w-4 h-4" />,
        matchPrefix: true,
      },
      {
        href: '/repo-audit',
        labelKey: 'nav.repoAudit',
        icon: <FolderGit2 className="w-4 h-4" />,
        matchPrefix: true,
      },
    ],
  },
  {
    titleKey: 'nav.section.intelligence',
    items: [
      {
        href: '/reports',
        labelKey: 'nav.reports',
        icon: <BarChart3 className="w-4 h-4" />,
      },
      {
        href: '/api-keys',
        labelKey: 'nav.openApi',
        icon: <KeyRound className="w-4 h-4" />,
      },
    ],
  },
];

export function Sidebar({ user, onLogout }: SidebarProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Close mobile sidebar on escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Lock body scroll when mobile overlay is open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  const isActive = (item: NavItem) => {
    if (item.href === '/') return pathname === '/';
    if (item.matchPrefix) return pathname.startsWith(item.href);
    return pathname === item.href;
  };

  const sidebarContent = (isMobile: boolean) => (
    <>
      <div className="flex flex-col flex-1 min-h-0">
        {/* Brand */}
        <div className="px-4 py-4 flex items-center gap-3 border-b border-surface-border">
          <Link href="/dashboard" className="w-8 h-8 rounded-lg overflow-hidden border border-surface-border bg-black flex items-center justify-center shrink-0">
            <img src="/gremlin-logo.jpg" alt="Gremlin Logo" className="w-full h-full object-cover" />
          </Link>
          {(!collapsed || isMobile) && (
            <>
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-sm text-white tracking-tight">GREMLIN</span>
                <span className="text-[10px] text-gremlin-400 font-mono uppercase">QA Studio · SOP v1.0</span>
              </div>
              {isMobile ? (
                <button
                  onClick={() => setMobileOpen(false)}
                  className="ml-auto text-neutral-500 hover:text-white p-1 rounded transition"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              ) : (
                <button
                  onClick={() => setCollapsed(true)}
                  className="ml-auto text-neutral-500 hover:text-white p-1 rounded transition"
                  title="Collapse sidebar"
                >
                  <ChevronsLeft className="w-4 h-4" />
                </button>
              )}
            </>
          )}
          {collapsed && !isMobile && (
            <button
              onClick={() => setCollapsed(false)}
              className="absolute left-[60px] top-5 z-50 text-neutral-500 hover:text-white p-1 rounded bg-surface-card border border-surface-border transition"
              title="Expand sidebar"
            >
              <ChevronsRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Nav Items */}
        <nav className="p-3 flex-1 overflow-y-auto flex flex-col gap-0.5">
          {navSections.map((section) => (
            <div key={section.titleKey}>
              {(!collapsed || isMobile) && (
                <div className="text-[10px] font-semibold text-neutral-600 uppercase tracking-wider px-3 py-2 mt-2 first:mt-0">
                  {t(section.titleKey)}
                </div>
              )}
              {section.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`sidebar-item ${isActive(item) ? 'active' : ''}`}
                  title={collapsed && !isMobile ? t(item.labelKey) : undefined}
                >
                  {item.icon}
                  {(!collapsed || isMobile) && <span className="sidebar-label">{t(item.labelKey)}</span>}
                  {(!collapsed || isMobile) && item.badge && (
                    <span className={`sidebar-label badge ${item.badgeColor || 'bg-surface-hover text-neutral-400'}`}>
                      {item.badge}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ))}

          {/* Demo App link */}
          {(!collapsed || isMobile) && (
            <a
              href="http://localhost:3002"
              target="_blank"
              rel="noreferrer"
              className="sidebar-item mt-2 text-neutral-500"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="sidebar-label">{t('nav.demoApp')}</span>
            </a>
          )}
        </nav>
      </div>

      {/* User Footer */}
      <div className="sidebar-footer shrink-0 px-4 py-3 border-t border-surface-border flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-gremlin-900/60 border border-gremlin-800/50 flex items-center justify-center text-gremlin-400 text-xs font-bold shrink-0">
          {user.email?.charAt(0).toUpperCase() || 'U'}
        </div>
        {(!collapsed || isMobile) && (
          <>
            <div className="user-info flex flex-col min-w-0">
              <span className="text-xs font-semibold text-white truncate">{user.email}</span>
              <span className="text-[10px] text-neutral-500 truncate">QA Engineer</span>
            </div>
            <button
              onClick={onLogout}
              className="ml-auto text-neutral-500 hover:text-white p-1 rounded transition"
              title="Logout"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar — rendered first so .first() locator finds this on wide viewports */}
      <aside
        className={`${
          collapsed ? 'w-[60px]' : 'w-[240px]'
        } shrink-0 h-screen sticky top-0 overflow-hidden bg-surface-card border-r border-surface-border hidden md:flex flex-col transition-all duration-200`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile hamburger button — shown only on small screens */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed top-3 left-3 z-50 md:hidden p-2 rounded-lg bg-surface-card border border-surface-border text-neutral-400 hover:text-white transition"
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile sidebar drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[260px] bg-surface-card border-r border-surface-border flex flex-col justify-between transition-transform duration-200 md:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent(true)}
      </aside>
    </>
  );
}
