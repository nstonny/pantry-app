import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { SendButton } from '@/client/components/SendButton';
import { intlTags } from '@/i18n/config';
import { formatDate } from '@/i18n/format';
import { getBusiness } from '@/server/business';
import { renderBriefSpeech } from '@/server/messages/brief';
import { renderedBriefToday } from '@/server/services/brief-view';
import { listProducts } from '@/server/services/products';
import { listSuppliers } from '@/server/services/suppliers';
import { AtMinimumList } from './AtMinimumList';
import { ListenButton } from './ListenButton';

/** Decorative sprig in the corner of the hero card. */
function Leaves() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className="pointer-events-none absolute -right-3 -top-3 size-28 text-white/15"
      fill="currentColor"
    >
      <path d="M60 112C58 80 60 50 74 14c10 24 14 52-14 98z" />
      <path d="M58 90C40 84 26 70 22 50c20 2 34 14 36 40z" />
      <path d="M62 70c14-4 26-16 30-32-18 2-30 14-30 32z" />
    </svg>
  );
}

/** Number of items in a section, shown as a soft pill beside its heading. */
function Count({ n }: { n: number }) {
  return (
    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-sm font-semibold text-accent-ink tabular">
      {n}
    </span>
  );
}

export async function generateMetadata() {
  const t = await getTranslations('brief');
  return { title: t('title') };
}

export default async function BriefPage() {
  const t = await getTranslations('brief');
  const to = await getTranslations('orders');
  const tc = await getTranslations('channel');
  const locale = await getLocale();
  const [suppliers, products, business] = await Promise.all([
    listSuppliers(),
    listProducts(),
    getBusiness(),
  ]);

  if (suppliers.length === 0 || products.length === 0) {
    return (
      <>
        <Header title={t('title')} />
        <section className="card mx-4 mt-2 p-6">
          <h2 className="text-2xl">{t('emptyTitle')}</h2>
          <p className="mt-2 text-ink-muted">{t('emptyText')}</p>
          <div className="mt-6 grid gap-2">
            <Link
              href={suppliers.length === 0 ? '/suppliers/new' : '/stock/new'}
              className="flex min-h-11 items-center justify-center rounded-sm bg-accent-ink px-4 font-semibold text-white hover:bg-accent-deep"
            >
              {suppliers.length === 0 ? t('addSupplier') : t('addProduct')}
            </Link>
          </div>
        </section>
      </>
    );
  }

  const brief = await renderedBriefToday();
  const channelOf = new Map(suppliers.map((s) => [s.id, s.channel]));
  const codeOf = new Map(products.map((p) => [p.id, p.code]));
  return (
    <>
      <Header title={t('title')} eyebrow={formatDate(locale, new Date(), business.timeZone)} />
      <section className="relative mx-4 mt-1 overflow-hidden rounded-2xl bg-accent-deep p-5 text-white shadow-card">
        <Leaves />
        {brief.nothing_to_order ? (
          <p className="relative font-display text-2xl leading-snug" data-testid="brief-summary">
            {t('nothingToOrder')}
          </p>
        ) : (
          <>
            {/* One sentence for screen readers; the tiles below are the visual version. */}
            <p className="sr-only" data-testid="brief-summary">
              {brief.summary}
            </p>
            <div aria-hidden="true" className="relative grid grid-cols-3 gap-2.5 pr-8">
              {(
                [
                  ['low', brief.facts.low],
                  ['ready', brief.facts.ready],
                  ['arriving', brief.facts.arriving],
                ] as const
              ).map(([key, n]) => (
                <div
                  key={key}
                  className={`rounded-xl bg-white/10 px-3 py-2.5 ${n === 0 ? 'opacity-55' : ''}`}
                >
                  <div className="font-display text-4xl leading-none tabular">{n}</div>
                  <div className="mt-1.5 text-xs font-medium uppercase tracking-wider text-white/80">
                    {t(`stats.${key}`)}
                  </div>
                </div>
              ))}
            </div>
            {brief.facts.earliest_cutoff || brief.facts.trends.length > 0 ? (
              <ul
                aria-hidden="true"
                className="relative mt-4 divide-y divide-white/15 border-t border-white/15 text-sm"
              >
                {brief.facts.earliest_cutoff ? (
                  <li className="flex items-baseline justify-between gap-3 py-2">
                    <span className="text-white/75">{t('firstCutoff')}</span>
                    <span className="text-right font-medium">
                      {brief.facts.earliest_cutoff.supplier} · {brief.facts.earliest_cutoff.cutoff}
                    </span>
                  </li>
                ) : null}
                {brief.facts.trends.map((tr) => (
                  <li key={tr.product} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{tr.product}</span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tr.direction === 'up' ? 'bg-warn-soft text-warn' : 'bg-accent-soft text-accent-ink'}`}
                    >
                      {tr.direction === 'up' ? '↑' : '↓'}{' '}
                      {t('usage', { direction: tr.direction, percent: tr.percent })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
        <ListenButton text={renderBriefSpeech(brief, brief.locale)} lang={intlTags[brief.locale]} />
        {!brief.built ? (
          <p className="relative mt-2 text-sm text-white/80">
            {t('pending', { time: business.briefTime.slice(0, 5) })}
          </p>
        ) : null}
      </section>

      {brief.nothing_to_order ? null : (
        <>
          <section aria-labelledby="brief-low" className="card mx-4 mt-4 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4">
              <h2 id="brief-low" className="text-lg">
                {t('atMinimum')}
              </h2>
              <Count n={brief.at_minimum.length} />
            </div>
            {brief.at_minimum.length === 0 ? (
              <p className="px-4 pb-4 text-ink-muted">{t('nothingLow')}</p>
            ) : (
              <AtMinimumList
                items={brief.at_minimum.map((i) => ({
                  id: i.product_id,
                  name: i.name,
                  code: codeOf.get(i.product_id) ?? null,
                  supplier: i.supplier_name,
                  reason: i.reason_text,
                  state: i.state_text,
                  stateKind: i.state,
                }))}
              />
            )}
          </section>

          <section aria-labelledby="brief-ready" className="card mx-4 mt-4 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4">
              <h2 id="brief-ready" className="text-lg">
                {t('readyToSend')}
              </h2>
              <Count n={brief.ready.length} />
            </div>
            {brief.ready.length === 0 ? (
              <p className="px-4 pb-4 text-ink-muted">{t('nothingReady')}</p>
            ) : (
              <ul>
                {brief.ready.map((r) => (
                  <li key={r.order_id} className="border-b border-rule px-4 py-3 last:border-b-0">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <Link
                        href={`/orders/${r.order_id}`}
                        className="flex min-h-11 min-w-0 items-center truncate font-semibold text-ink underline-offset-2 hover:underline"
                      >
                        {r.supplier_name}
                      </Link>
                      <span className="shrink-0 text-sm text-ink-muted">
                        {[to('lineCount', { count: r.line_count }), r.cutoff]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <SendButton
                      orderId={r.order_id}
                      channel={channelOf.get(r.supplier_id) ?? 'email'}
                      block
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="brief-way" className="card mx-4 mb-6 mt-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4">
          <h2 id="brief-way" className="text-lg">
            {t('onTheWay')}
          </h2>
          <Count n={brief.on_the_way.length} />
        </div>
        {brief.on_the_way.length === 0 ? (
          <p className="px-4 pb-4 text-ink-muted">{t('nothingOnTheWay')}</p>
        ) : (
          <ul>
            {brief.on_the_way.map((o) => (
              <li key={o.order_id} className="border-b border-rule last:border-b-0">
                <Link
                  href={`/orders/${o.order_id}`}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="truncate">{o.supplier_name}</span>
                  <span className="shrink-0 text-sm text-ink-muted">
                    {[
                      o.usual_delivery ||
                        (o.sent_at
                          ? formatDate(locale, new Date(o.sent_at), business.timeZone)
                          : ''),
                      tc(channelOf.get(o.supplier_id) ?? 'email'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
