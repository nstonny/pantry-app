import { getTranslations } from 'next-intl/server';
import { safeReturnTo } from '@/server/admin/auth';
import { SignInForm } from './SignInForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('admin.signIn');
  return { title: t('title') };
}

export default async function AdminSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  const { return_to } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <SignInForm returnTo={safeReturnTo(return_to)} />
    </main>
  );
}
