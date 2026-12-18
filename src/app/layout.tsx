import type { Metadata, Viewport } from 'next';
import { Figtree, Fraunces } from 'next/font/google';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { ClientIntl } from '@/client/components/ClientIntl';
import { ServiceWorker } from '@/client/components/ServiceWorker';
import './globals.css';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' });
const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('app');
  return {
    title: t('name'),
    description: t('description'),
    icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
    appleWebApp: { capable: true, title: t('shortName'), statusBarStyle: 'default' },
  };
}

export const viewport: Viewport = {
  themeColor: '#faf5ec', // = --color-paper
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  return (
    <html lang={locale} className={`${figtree.variable} ${fraunces.variable}`}>
      <body>
        <ClientIntl locale={locale} messages={messages} timeZone="Europe/Berlin">
          {children}
        </ClientIntl>
        <ServiceWorker />
      </body>
    </html>
  );
}
