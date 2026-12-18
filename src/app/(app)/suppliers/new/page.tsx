import { getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { SupplierForm } from '../SupplierForm';

export async function generateMetadata() {
  const t = await getTranslations('suppliers');
  return { title: t('newTitle') };
}

export default async function NewSupplierPage() {
  const t = await getTranslations('suppliers');
  const tc = await getTranslations('common');
  return (
    <>
      <Header title={t('newTitle')} backHref="/suppliers" backLabel={tc('back')} />
      <SupplierForm />
    </>
  );
}
