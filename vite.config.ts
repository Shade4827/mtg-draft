import { defineConfig } from "vite-plus";

// アプリのバンドラは Nuxt（`nuxt dev` / `nuxt build`）が持つ。
// このファイルは Vite+ のフォーマット、リント、型チェック、ユニットテストだけを設定する。
export default defineConfig({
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
