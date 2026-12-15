import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getPrisma } from "@/lib/db/prisma";

type BetterAuthInstance = ReturnType<typeof createAuthInstance>;

type GlobalWithAuth = typeof globalThis & {
  __smritiAuth?: BetterAuthInstance;
  __smritiAuthKey?: string;
};

function isCloudflareWorkerRuntime(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

export function getEnabledOAuthProviders() {
  return {
    google: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    ),
    github: Boolean(
      process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
    ),
  };
}

function createAuthInstance() {
  const oauth = getEnabledOAuthProviders();
  const socialProviders: Record<
    string,
    { clientId: string; clientSecret: string }
  > = {};

  if (oauth.google) {
    socialProviders.google = {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    };
  }
  if (oauth.github) {
    socialProviders.github = {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    };
  }

  return betterAuth({
    appName: "Smriti Notes",
    database: prismaAdapter(getPrisma(), {
      provider: "postgresql",
    }),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL:
      process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      undefined,
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    plugins: [nextCookies()],
  });
}

export function getAuth(): BetterAuthInstance {
  if (isCloudflareWorkerRuntime()) {
    return createAuthInstance();
  }

  const g = globalThis as GlobalWithAuth;
  const cacheKey = `${process.env.DATABASE_URL ?? ""}|${process.env.BETTER_AUTH_URL ?? ""}`;
  if (!g.__smritiAuth || g.__smritiAuthKey !== cacheKey) {
    g.__smritiAuth = createAuthInstance();
    g.__smritiAuthKey = cacheKey;
  }

  return g.__smritiAuth;
}
