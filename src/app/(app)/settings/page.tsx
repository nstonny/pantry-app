import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { IfSpeechSupported } from '@/client/speech/IfSpeechSupported';
import { getBusiness } from '@/server/business';
import { settingsView } from '@/server/services/setup';
import { BusinessSettings } from './BusinessSettings';
import { ChangePin } from './ChangePin';
import { LanguageSwitch } from './LanguageSwitch';
import { LockButton } from './LockButton';
import { Notifications } from './Notifications';
import { ReadAloud } from './ReadAloud';

export async function generateMetadata() {
  const t = await getTranslations('settings');
  return { title: t('title') };
}

function Section({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-rule px-4 py-5" aria-labelledby={id}>
      <h2 id={id} className="text-xl">
        {title}
      </h2>
      {hint ? <p className="mb-3 text-sm text-ink-muted">{hint}</p> : null}
      {children}
    </section>
  );
}

/** Settings (FR-035, T076). */
export default async function SettingsPage() {
  const t = await getTranslations('settings');
  const locale = await getLocale();
  const business = await getBusiness();
  const settings = settingsView(business);
  return (
    <>
      <Header title={t('title')} eyebrow={settings.business_name} />
      <Section id="settings-how" title={t('how.heading')}>
        <p className="text-sm leading-relaxed text-ink-muted">{t('how.text')}</p>
      </Section>
      <Section id="settings-business" title={t('business.heading')}>
        <BusinessSettings settings={settings} timeZones={Intl.supportedValuesOf('timeZone')} />
      </Section>
      <Section
        id="settings-language"
        title={t('language.heading')}
        hint={t('language.description')}
      >
        <LanguageSwitch current={locale} />
      </Section>
      <Section
        id="settings-notifications"
        title={t('notifications.heading')}
        hint={t('notifications.hint')}
      >
        <Notifications />
      </Section>
      <IfSpeechSupported>
        <Section id="settings-read" title={t('readAloud.heading')} hint={t('readAloud.hint')}>
          <ReadAloud />
        </Section>
      </IfSpeechSupported>
      <Section id="settings-pin" title={t('pin.heading')}>
        <ChangePin />
      </Section>
      <Section id="settings-device" title={t('device.heading')} hint={t('device.lockHint')}>
        <LockButton />
      </Section>
    </>
  );
}
