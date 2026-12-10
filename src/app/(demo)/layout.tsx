import { DemoProvider } from '@/components/provider';
import { Shell } from '@/components/shell';

export default function DemoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <DemoProvider><Shell>{children}</Shell></DemoProvider>;
}
