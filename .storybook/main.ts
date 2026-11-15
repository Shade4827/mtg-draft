import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import type { StorybookConfig } from "@storybook/vue3-vite";

const config: StorybookConfig = {
  stories: ["../stories/**/*.stories.ts"],
  framework: {
    name: "@storybook/vue3-vite",
    options: {
      docgen: false,
    },
  },
  async viteFinal(viteConfig) {
    viteConfig.plugins = [...(viteConfig.plugins ?? []), vue()];
    const shared = fileURLToPath(new URL("../shared", import.meta.url));
    viteConfig.resolve ??= {};
    const alias = viteConfig.resolve.alias;
    const entry = { find: "#shared", replacement: shared };
    // 配列と、名前からパスへの対応のどちらでも #shared を足す。
    if (Array.isArray(alias)) {
      viteConfig.resolve.alias = [...alias, entry];
      return viteConfig;
    }
    const named = (alias ?? {}) as Record<string, string>;
    viteConfig.resolve.alias = { ...named, "#shared": shared };
    return viteConfig;
  },
};

export default config;
