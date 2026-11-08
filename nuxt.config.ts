import { writeFile } from "node:fs/promises";
import { join } from "node:path";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-11-08",
  devtools: { enabled: true },
  typescript: {
    nodeTsConfig: {
      compilerOptions: {
        types: ["node"],
      },
    },
  },
  nitro: {
    preset: "cloudflare_module",
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
    },
  },
  // nitropack 2.12+ already emulates Cloudflare bindings in dev.
  // Do not add nitro-cloudflare-dev; it starts a second proxy.
  hooks: {
    "nitro:init"(nitro) {
      nitro.hooks.hook("compiled", async () => {
        // Cloudflare applies every matching _headers rule, so overlapping
        // Cache-Control lines from Nitro would stack. Rewrite them so the
        // most specific rule wins. See the Workers Nuxt migration guide.
        const base = nitro.options.baseURL.replace(/\/$/, "");
        const rules = Object.entries(nitro.options.routeRules)
          .filter(([, rule]) => rule.headers)
          .sort(([a], [b]) => a.split("/").length - b.split("/").length)
          .map(([path, rule]) =>
            [
              base + path.replace("/**", "/*"),
              ...Object.entries(rule.headers!).flatMap(([name, value]) => [
                `  ! ${name}`,
                `  ${name}: ${value}`,
              ]),
            ].join("\n"),
          );

        if (rules.length === 0) return;

        await writeFile(join(nitro.options.output.publicDir, "_headers"), `${rules.join("\n")}\n`);
      });
    },
  },
});
