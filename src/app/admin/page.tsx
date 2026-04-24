import { prisma } from '@/lib/db/prisma';

export default async function AdminDashboard() {
  const [pending, total, members] = await Promise.all([
    prisma.application.count({ where: { status: 'pending' } }),
    prisma.application.count(),
    prisma.character.count({ where: { active: true } }),
  ]);
  return (
    <>
      <h1>Officer dashboard</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
        <div className="card"><div className="label">Pending applications</div><div style={{ fontSize: '1.6rem' }}>{pending}</div></div>
        <div className="card"><div className="label">Total applications</div><div style={{ fontSize: '1.6rem' }}>{total}</div></div>
        <div className="card"><div className="label">Active characters</div><div style={{ fontSize: '1.6rem' }}>{members}</div></div>
      </div>
    </>
  );
}
