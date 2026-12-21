"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Cloud,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { signIn, signUp } from "@/lib/auth-client";

interface AuthFormProps {
  mode: "login" | "signup";
  enabledOAuth: {
    google: boolean;
    github: boolean;
  };
  redirectTo?: string;
  initialError?: string;
}

function formatAuthError(codeOrMessage?: string): string | null {
  const raw = codeOrMessage?.trim();
  if (!raw) return null;
  switch (raw) {
    case "access_denied":
      return "Google sign-in was cancelled before completing.";
    case "state_not_found":
    case "state_mismatch":
      return "OAuth sign-in session expired. Please try continuing with Google again.";
    case "unable_to_link_account":
      return "Could not link your Google account automatically. Sign in with your existing method first, then connect Google in Settings -> Account & Data.";
    case "email_not_found":
      return "Google did not provide a verified email address for this account.";
    case "oauth_error":
    case "please_restart_the_process":
      return "Google authentication failed. Please check that your Authorized Redirect URI includes http://localhost:3000/api/auth/callback/google and try again.";
    default:
      return raw.replace(/_/g, " ");
  }
}

export default function AuthForm({
  mode,
  enabledOAuth,
  redirectTo,
  initialError,
}: AuthFormProps) {
  const router = useRouter();
  const rawRedirect = redirectTo?.trim() || "/";
  const safeRedirect = rawRedirect.startsWith("/") ? rawRedirect : "/";
  const isSignup = mode === "signup";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(() =>
    formatAuthError(initialError),
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (isSignup && !trimmedName) {
      setError("Please enter your name.");
      return;
    }
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        const result = await signUp.email({
          email: trimmedEmail,
          password,
          name: trimmedName,
          callbackURL: safeRedirect,
        });
        if (result.error) {
          setError(result.error.message || "Could not create account.");
          return;
        }
      } else {
        const result = await signIn.email({
          email: trimmedEmail,
          password,
          callbackURL: safeRedirect,
        });
        if (result.error) {
          setError(result.error.message || "Invalid email or password.");
          return;
        }
      }

      router.push(safeRedirect);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Authentication failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOAuth(provider: "google" | "github") {
    setError(null);
    if (provider === "google" && !enabledOAuth.google) {
      setError(
        "Google Sign-In needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET configured in .env (Redirect URI: http://localhost:3000/api/auth/callback/google).",
      );
      return;
    }
    setOauthLoading(provider);
    try {
      const result = await signIn.social({
        provider,
        callbackURL: safeRedirect,
        errorCallbackURL: isSignup ? "/signup" : "/login",
      });
      if (result.error) {
        setError(result.error.message || `Could not continue with ${provider}.`);
        setOauthLoading(null);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not continue with ${provider}.`,
      );
      setOauthLoading(null);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <Link href="/" className="group flex items-center gap-3">
            <Image
              src="/icons/smriti-icon-192.png"
              alt="Smriti Notes"
              width={40}
              height={40}
              unoptimized
              className="size-10 rounded-xl shadow-xs transition-transform group-hover:-rotate-6"
            />
            <div>
              <p className="text-base font-bold tracking-tight">Smriti Notes</p>
              <p className="text-xs text-[var(--muted)]">
                Local-first, cloud-synced
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--hover)]"
          >
            <ArrowLeft size={15} />
            Back to notes
          </Link>
        </header>

        <section className="my-auto grid items-center gap-10 py-10 md:grid-cols-[1fr_420px]">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium">
              <Cloud size={14} />
              IndexedDB + Neon Postgres Sync
            </div>

            <h1 className="ds-display text-4xl sm:text-5xl">
              {isSignup ? "Create your Smriti account." : "Welcome back."}
            </h1>

            <p className="max-w-md text-sm leading-6 text-[var(--muted)] sm:text-base">
              {isSignup
                ? "Sign up to back up your notes, sketchbooks, workbenches, folders, and media across devices."
                : "Sign in to sync your local IndexedDB workspace with the cloud and keep every device up to date."}
            </p>

            <ul className="space-y-2.5 text-xs text-[var(--muted)] sm:text-sm">
              <li className="flex items-center gap-2.5">
                <Check size={15} className="shrink-0 text-[var(--foreground)]" />
                <span>
                  Edits always save to IndexedDB first — zero latency, works
                  offline
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="shrink-0 text-[var(--foreground)]" />
                <span>
                  Local guest data stays isolated; signing in loads your synced
                  cloud workspace
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Check size={15} className="shrink-0 text-[var(--foreground)]" />
                <span>
                  Automatic background sync when your connection returns
                </span>
              </li>
            </ul>
          </div>

          <div className="ds-modal p-6 sm:p-7">
            <div className="mb-6">
              <h2 className="ds-display text-xl">
                {isSignup ? "Sign up" : "Sign in"}
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {isSignup
                  ? "Start syncing your workspace in seconds."
                  : "Enter your credentials to continue."}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignup && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-medium text-[var(--muted)]"
                  >
                    Name
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 focus-within:border-[var(--foreground)]">
                    <User size={16} className="shrink-0 text-[var(--muted)]" />
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-xs font-medium text-[var(--muted)]"
                >
                  Email
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 focus-within:border-[var(--foreground)]">
                  <Mail size={16} className="shrink-0 text-[var(--muted)]" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-medium text-[var(--muted)]"
                >
                  Password
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 focus-within:border-[var(--foreground)]">
                  <Lock size={16} className="shrink-0 text-[var(--muted)]" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isSignup ? "At least 8 characters" : "Your password"
                    }
                    className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
                    required
                    minLength={8}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || oauthLoading !== null}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--foreground)] px-4 py-3 text-sm font-semibold text-[var(--background)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                {isSignup ? "Create account" : "Sign in"}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--muted)]">
              <span className="h-px flex-1 bg-[var(--border)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--border)]" />
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                data-testid="auth-google-btn"
                disabled={submitting || oauthLoading !== null}
                onClick={() => void handleOAuth("google")}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
              >
                {oauthLoading === "google" ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              {!enabledOAuth.google && (
                <p
                  data-testid="google-oauth-setup-hint"
                  className="text-center text-[11px] leading-relaxed text-[var(--muted)]"
                >
                  Add{" "}
                  <code className="rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-[10px]">
                    GOOGLE_CLIENT_ID
                  </code>{" "}
                  &amp;{" "}
                  <code className="rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-[10px]">
                    GOOGLE_CLIENT_SECRET
                  </code>{" "}
                  in <code className="text-[10px]">.env</code> to activate live
                  Google OAuth.
                </p>
              )}

              {enabledOAuth.github && (
                <button
                  type="button"
                  disabled={submitting || oauthLoading !== null}
                  onClick={() => void handleOAuth("github")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
                >
                  {oauthLoading === "github" && (
                    <Loader2 size={15} className="animate-spin" />
                  )}
                  Continue with GitHub
                </button>
              )}
            </div>

            <p className="mt-6 text-center text-xs text-[var(--muted)]">
              {isSignup ? "Already have an account?" : "New to Smriti Notes?"}{" "}
              <Link
                href={isSignup ? "/login" : "/signup"}
                className="font-semibold text-[var(--foreground)] underline-offset-4 hover:underline"
              >
                {isSignup ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
