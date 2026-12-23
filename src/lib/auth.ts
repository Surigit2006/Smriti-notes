import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getPrismaHttp } from "@/lib/db/prisma";

type BetterAuthInstance = ReturnType<typeof createAuthInstance>;

type GlobalWithAuth = typeof globalThis & {
  __smritiAuth?: BetterAuthInstance;
  __smritiAuthKey?: string;
};

export function getEnabledOAuthProviders() {
  return {
    google: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() &&
        process.env.GOOGLE_CLIENT_SECRET?.trim(),
    ),
    github: Boolean(
      process.env.GITHUB_CLIENT_ID?.trim() &&
        process.env.GITHUB_CLIENT_SECRET?.trim(),
    ),
  };
}

function createAuthInstance() {
  const oauth = getEnabledOAuthProviders();
  const socialProviders: {
    google?: {
      clientId: string;
      clientSecret: string;
      prompt: "select_account";
    };
    github?: {
      clientId: string;
      clientSecret: string;
    };
  } = {};

  if (oauth.google) {
    socialProviders.google = {
      clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      prompt: "select_account",
    };
  }
  if (oauth.github) {
    socialProviders.github = {
      clientId: process.env.GITHUB_CLIENT_ID!.trim(),
      clientSecret: process.env.GITHUB_CLIENT_SECRET!.trim(),
    };
  }

  const normalizeOrigin = (url?: string): string | undefined => {
    const trimmed = url?.trim().replace(/\/+$/, "");
    return trimmed || undefined;
  };

  const extraOrigins = (process.env.TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((origin) => normalizeOrigin(origin))
    .filter((v): v is string => Boolean(v));

  const betterAuthUrl = normalizeOrigin(process.env.BETTER_AUTH_URL);
  const publicAppUrl = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  const primaryUrl = betterAuthUrl || publicAppUrl;

  const trustedOrigins = Array.from(
    new Set(
      [
        betterAuthUrl,
        publicAppUrl,
        ...extraOrigins,
        ...(process.env.NODE_ENV !== "production"
          ? ["http://localhost:3000", "http://127.0.0.1:3000"]
          : []),
      ].filter((v): v is string => Boolean(v)),
    ),
  );

  const useSecureCookies = Boolean(primaryUrl?.startsWith("https://"));

  return betterAuth({
    appName: "Smriti Notes",
    database: prismaAdapter(getPrismaHttp(), {
      provider: "postgresql",
    }),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: primaryUrl,
    ...(trustedOrigins.length > 0 ? { trustedOrigins } : {}),
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60, // 5 min signed cookie cache avoids DB round-trips per request
      },
    },
    advanced: {
      useSecureCookies,
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google", "github"],
      },
    },
    user: {
      deleteUser: {
        enabled: true,
      },
    },
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    plugins: [nextCookies()],
  });
}

export function getAuth(): BetterAuthInstance {
  // Safe to cache even on Cloudflare Workers because getPrismaHttp() uses
  // stateless Neon HTTP fetch (no persistent WebSocket/TCP pool).
  const g = globalThis as GlobalWithAuth;
  const cacheKey = [
    process.env.DATABASE_URL ?? "",
    process.env.BETTER_AUTH_URL ?? "",
    process.env.NEXT_PUBLIC_APP_URL ?? "",
    process.env.TRUSTED_ORIGINS ?? "",
    process.env.BETTER_AUTH_SECRET ?? "",
    process.env.GOOGLE_CLIENT_ID ?? "",
    process.env.GOOGLE_CLIENT_SECRET ?? "",
    process.env.GITHUB_CLIENT_ID ?? "",
    process.env.GITHUB_CLIENT_SECRET ?? "",
  ].join("|");
  if (!g.__smritiAuth || g.__smritiAuthKey !== cacheKey) {
    g.__smritiAuth = createAuthInstance();
    g.__smritiAuthKey = cacheKey;
  }

  return g.__smritiAuth;
}
