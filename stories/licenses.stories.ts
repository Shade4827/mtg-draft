import type { Meta, StoryObj } from "@storybook/vue3-vite";
import LicensesScreen from "../app/components/LicensesScreen.vue";

const meta = {
  title: "ライセンス",
  component: LicensesScreen,
} satisfies Meta<typeof LicensesScreen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Page: Story = {
  name: "ライセンス",
  args: {},
};
