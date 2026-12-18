import { Archivo, JetBrains_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import './admin.css';

const archivo = Archivo({ subsets: ['latin'], variable: '--font-archivo', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains', display: 'swap' });

export const dynamic = 'force-dynamic';

export const metadata = { robots: { index: false, follow: false } };

/**
 * Everything under /admin: the Leitstand design system (admin.css), scoped to `.admin-root`.
 * The theme cookie is read on the server so a manual light/dark choice renders without a flash;
 * without one the system setting decides (admin.css).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('pantry_admin_theme')?.value;
  return (
    <div
      className={`admin-root ${archivo.variable} ${mono.variable}`}
      data-theme={theme === 'light' || theme === 'dark' ? theme : undefined}
    >
      {children}
    </div>
  );
}
