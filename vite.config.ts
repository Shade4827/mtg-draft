import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

const shared = fileURLToPath(new URL("./shared", import.meta.url));

// アプリのバンドラは Nuxt（`nuxt dev` / `nuxt build`）が持つ。
// このファイルは Vite+ のフォーマット、リント、型チェック、ユニットテストだけを設定する。
export default defineConfig({
  resolve: {
    alias: [{ find: "#shared", replacement: shared }],
  },
  fmt: {},
  lint: {
    ignorePatterns: [
      ".nuxt/**",
      ".output/**",
      ".wrangler/**",
      "dist/**",
      "node_modules/**",
      "storybook-static/**",
    ],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
