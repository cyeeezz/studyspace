import type { Metadata } from 'next';
import './globals.css';
import './workspace-preferences.css';
export const metadata: Metadata = { title: 'Studyspace', description: 'A calm workspace for your studies.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
