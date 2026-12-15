import AuthForm from "@/components/auth/AuthForm";
import { getEnabledOAuthProviders } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default function SignupPage() {
  const enabledOAuth = getEnabledOAuthProviders();
  return <AuthForm mode="signup" enabledOAuth={enabledOAuth} />;
}
