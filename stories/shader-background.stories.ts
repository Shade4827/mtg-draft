import type { Meta, StoryObj } from "@storybook/vue3-vite";
import HomeScreen from "../app/components/HomeScreen.vue";
import ShaderBackground from "../app/components/ShaderBackground.client.vue";
import { homeReady } from "./fixtures";

const meta = {
  title: "背景",
  component: ShaderBackground,
} satisfies Meta<typeof ShaderBackground>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Full: Story = {
  name: "全面",
};

export const BehindHome: Story = {
  name: "トップの背面",
  render: () => ({
    components: { ShaderBackground, HomeScreen },
    setup() {
      return { home: homeReady };
    },
    template: `<div><ShaderBackground /><HomeScreen v-bind="home" /></div>`,
  }),
};
