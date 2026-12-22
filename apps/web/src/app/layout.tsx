import './globals.css';
import { AuthGate } from '../components/AuthGate';
import { themeInitScript } from '../components/ThemeToggle';

export const metadata = {
  title: 'Gremlin — Autonomous AI QA & Chaos Testing Platform',
  description:
    'One-prompt autonomous QA agent generating E2E, chaos, API, visual, and accessibility tests with Playwright.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="dark" suppressHydrationWarning>
      <head>
        {/* Prevent flash of wrong theme */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-background text-foreground">
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
