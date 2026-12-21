import AuthForm from "@/components/auth/AuthForm";
import { getEnabledOAuthProviders } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; error?: string; error_description?: string }>;
}) {
  const params = await searchParams;
  const enabledOAuth = getEnabledOAuthProviders();
  return (
    <AuthForm
      mode="signup"
      enabledOAuth={enabledOAuth}
      redirectTo={params?.redirect}
      initialError={params?.error_description || params?.error}
    />
  );
}
