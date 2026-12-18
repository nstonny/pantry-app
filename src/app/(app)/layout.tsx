import { getTranslations } from 'next-intl/server';
import { getBusiness } from '@/server/business';
import { BottomNav } from '@/client/components/BottomNav';
import { InstallHint } from '@/client/components/InstallHint';
import { OutboxStatus } from '@/client/components/OutboxStatus';
import { ResumeToBrief } from '@/client/components/ResumeToBrief';
import { BriefSpeechProvider } from '@/client/speech/BriefSpeech';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // A business the admin has not set up yet shows a plain notice instead of the app (no wizard).
  if ((await getBusiness()).setupCompletedAt === null) {
    const t = await getTranslations('notSetUp');
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10 text-center">
        <h1 className="text-2xl">{t('title')}</h1>
        <p className="mt-2 text-ink-muted">{t('text')}</p>
      </main>
    );
  }
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-[calc(5rem+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:max-w-2xl">
      <BriefSpeechProvider>
        <InstallHint />
        <OutboxStatus />
        <ResumeToBrief />
        {children}
        <BottomNav />
      </BriefSpeechProvider>
    </div>
  );
}
