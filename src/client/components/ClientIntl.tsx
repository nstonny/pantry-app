'use client';

import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { createContext, useContext, useState } from 'react';
import type { Locale } from '@/i18n/config';

type Setter = (locale: Locale, messages: AbstractIntlMessages) => void;
const SetLocale = createContext<Setter>(() => {});

/**
 * Client-side translation provider. Normally follows the server (business.locale); an offline
 * language switch replaces it at once with the cached catalogue until the change syncs (FR-023).
 */
export function ClientIntl({
  locale,
  messages,
  timeZone,
  children,
}: {
  locale: Locale;
  messages: AbstractIntlMessages;
  timeZone: string;
  children: React.ReactNode;
}) {
  const [current, setCurrent] = useState({ locale, messages });
  const [seen, setSeen] = useState({ locale, messages });
  if (seen.locale !== locale || seen.messages !== messages) {
    setSeen({ locale, messages });
    setCurrent({ locale, messages });
  }
  return (
    <SetLocale.Provider value={(l, m) => setCurrent({ locale: l, messages: m })}>
      <NextIntlClientProvider
        locale={current.locale}
        messages={current.messages}
        timeZone={timeZone}
      >
        {children}
      </NextIntlClientProvider>
    </SetLocale.Provider>
  );
}

export const useSetClientLocale = () => useContext(SetLocale);
