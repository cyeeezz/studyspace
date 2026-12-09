import type { Metadata } from 'next';
import { DemoProvider } from '@/components/provider';
import { Shell } from '@/components/shell';
import './globals.css';
export const metadata: Metadata = { title: 'Studyspace', description: 'A calm workspace for your studies.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><body><DemoProvider><Shell>{children}</Shell></DemoProvider></body></html>;
}
