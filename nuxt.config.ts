import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ogImageUrl, site, siteUrl, titleSeparator } from "./shared/site";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-11-08",
  css: ["~/assets/design.css"],
  app: {
    head: {
      htmlAttrs: { lang: "ja" },
      titleTemplate: `%s %separator %siteName`,
      templateParams: {
        siteName: site.name,
        separator: titleSeparator,
      },
      meta: [
        { name: "description", content: site.description },
        { name: "theme-color", content: site.themeColor },
        { property: "og:title", content: site.name },
        { property: "og:description", content: site.description },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: site.name },
        { property: "og:image", content: ogImageUrl },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: site.imageAlt },
        { property: "og:url", content: siteUrl("/") },
        { property: "og:locale", content: site.locale },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: site.name },
        { name: "twitter:description", content: site.description },
        { name: "twitter:image", content: ogImageUrl },
        { name: "twitter:image:alt", content: site.imageAlt },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", href: "/favicon.ico", sizes: "any" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
        { rel: "icon", type: "image/png", href: "/icon-192.png", sizes: "192x192" },
        { rel: "icon", type: "image/png", href: "/icon-512.png", sizes: "512x512" },
      ],
    },
  },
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
  // nitropack 2.12 以降は、開発時の Cloudflare バインディングのエミュレーションを内蔵している。
  // nitro-cloudflare-dev は足さない。プロキシが二重になる。
  hooks: {
    "nitro:config"(nitroConfig) {
      // 開発サーバは Worker の入口を使わない。本番ビルドだけ、
      // DraftRoom を export し、ルームの WebSocket を Durable Object へ渡す入口にする。
      if (nitroConfig.dev) return;
      nitroConfig.entry = fileURLToPath(new URL("./worker/entry.ts", import.meta.url));
    },
    "nitro:init"(nitro) {
      nitro.hooks.hook("compiled", async () => {
        // Cloudflare は一致した _headers をすべて適用する。Nitro が出す
        // Cache-Control が重なると値が積み上がるので、より具体的なルールが勝つように書き直す。
        // Workers 向け Nuxt 移行ガイドを参照。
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
