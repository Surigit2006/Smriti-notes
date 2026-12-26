import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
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
      runWorkerFirst: [
        "/*",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/icons/*",
        "!/fonts/*",
        "!/sw.js",
        "!/sw.js.map",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
      BETTER_AUTH_URL: bindings.text("https://app.smritinotes.site"),
      GOOGLE_CLIENT_ID: bindings.text(
        "867679395607-sudjtem8pqg79dqe6c1tmgn4b9jad0v0.apps.googleusercontent.com",
      ),
      NEXT_PUBLIC_APP_URL: bindings.text("https://app.smritinotes.site"),
    },
  }),
});
