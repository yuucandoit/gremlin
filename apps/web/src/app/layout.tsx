import './globals.css';
import { AuthGate } from '../components/AuthGate';

export const metadata = {
  title: 'Gremlin — Autonomous AI QA & Chaos Testing Platform',
  description:
    'One-prompt autonomous QA agent generating E2E, chaos, API, visual, and accessibility tests with Playwright.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen flex flex-col bg-background text-foreground">
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
