import LoginPageContent from '@/components/auth/LoginPageContent';

export default async function BusinessLoginPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <LoginPageContent businessSlug={slug} />;
}
