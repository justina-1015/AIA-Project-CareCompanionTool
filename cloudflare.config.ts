import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  accountId: "52341ba3ce836fb06f02c5fb39232432",
  worker: defineWorker({
    name: "care-companion-tool",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-26",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    env: {
      ASSETS: bindings.assets(),
      COMMERCE_DB: bindings.d1({
        id: "edad703f-3c3b-44ac-a8eb-056fd4efd114",
        name: "care-companion-commerce-db",
      }),
    },
  }),
});
