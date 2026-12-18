import { getTranslations } from 'next-intl/server';
import { getBusinessDetail } from '@/server/admin/businesses';
import { BusinessContext } from '../../AdminShell';
import { BusinessForm } from '../BusinessForm';
import { PinPanel } from '../PinPanel';
import { StatusPanel } from '../StatusPanel';

export const dynamic = 'force-dynamic';

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('admin.businesses');
  const detail = await getBusinessDetail(id);
  const zones = Intl.supportedValuesOf('timeZone');
  return (
    <>
      <BusinessContext name={detail.business_name} />
      <h1>{detail.business_name || t('unnamed')}</h1>
      <BusinessForm
        mode="edit"
        id={id}
        initial={detail}
        timeZones={zones.includes(detail.time_zone) ? zones : [detail.time_zone, ...zones]}
      />
      <PinPanel id={id} changedAt={detail.pin_changed_at} />
      <StatusPanel id={id} name={detail.business_name} active={detail.active} />
    </>
  );
}
