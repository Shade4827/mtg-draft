import { defineComponent, h } from "vue";
import { setup, type Preview } from "@storybook/vue3-vite";
import { INITIAL_VIEWPORTS } from "storybook/viewport";
import "../app/assets/design.css";

// Nuxt の外では、戻りリンクを同じ見た目の a 要素にする。
setup((app) => {
  app.component(
    "NuxtLink",
    defineComponent({
      name: "NuxtLink",
      props: {
        to: { type: [String, Object], default: "/" },
      },
      setup(props, { slots }) {
        const href = typeof props.to === "string" ? props.to : "/";
        return () => h("a", { href }, slots.default?.());
      },
    }),
  );
});

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
    viewport: {
      options: INITIAL_VIEWPORTS,
    },
  },
};

export default preview;
