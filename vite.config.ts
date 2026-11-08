import { defineConfig } from "vite-plus";

// Nuxt owns the app bundler (`nuxt dev` / `nuxt build`).
// This file configures Vite+ only: format, lint, typecheck, and unit tests.
export default defineConfig({
  fmt: {},
  lint: {
    ignorePatterns: [".nuxt/**", ".output/**", ".wrangler/**", "dist/**", "node_modules/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
