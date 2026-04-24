import { requireRole } from '@/lib/auth/guards';
import AdminShell from '@/components/admin/AdminShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole(['officer']);
  return <AdminShell>{children}</AdminShell>;
}
