import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersResponseStoreSelfContainedConfig } from "@vinext/cloudflare/cache/config";

const cache = await createWorkersResponseStoreSelfContainedConfig({
  worker: "smriti-notes",
  bucket: "notes-response-store-cache-bodies",
});

export default defineConfig({
  worker: defineWorker({
    ...cache,
    name: "smriti-notes",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-10-27",
    compatibilityFlags: ["nodejs_compat"],
    domains: [
      {
        hostname: "app.smritinotes.site",
        production: true,
        previews: false,
      },
    ],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ...cache.env,
      ASSETS: bindings.assets(),
      BETTER_AUTH_URL: bindings.text("https://app.smritinotes.site"),
      GOOGLE_CLIENT_ID: bindings.text(
        "867679395607-sudjtem8pqg79dqe6c1tmgn4b9jad0v0.apps.googleusercontent.com",
      ),
      NEXT_PUBLIC_APP_URL: bindings.text("https://app.smritinotes.site"),
    },
  }),
});
