import './globals.css';
import Header from '@/components/site/Header';
import Footer from '@/components/site/Footer';

export const metadata = { title: 'Persistent — Horde EU — Classic+', description: 'Persistent guild — Horde, EU, Classic+' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        <main className="container" style={{ minHeight: 'calc(100vh - 160px)', padding: '1.5rem 1.25rem' }}>
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
