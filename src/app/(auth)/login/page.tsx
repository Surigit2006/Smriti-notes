import AuthForm from "@/components/auth/AuthForm";
import { getEnabledOAuthProviders } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const enabledOAuth = getEnabledOAuthProviders();
  return <AuthForm mode="login" enabledOAuth={enabledOAuth} />;
}
