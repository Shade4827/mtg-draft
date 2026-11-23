import type { StoryObj } from "@storybook/vue3-vite";
import DraftBoardView from "../app/components/DraftBoardView.vue";
import RoomScreen from "../app/components/RoomScreen.vue";
import type { DraftBoardViewProps } from "../app/display/draft-board-display";
import type { RoomScreenProps } from "../app/display/room-screen";
import { roomProps, type Scene } from "./fixtures";
import type { RoomConnectionState } from "../shared/room-connection";

export function roomStory(
  state: RoomConnectionState,
  scene: Pick<Scene, "participantId" | "board">,
  copied = false,
  confirmLeave = false,
): StoryObj {
  const room: RoomScreenProps = {
    ...roomProps(state, scene.participantId, copied),
    confirmLeave,
  };
  const board: DraftBoardViewProps | null = state.room ? scene.board : null;
  return {
    render: () => ({
      components: { RoomScreen, DraftBoardView },
      setup: () => ({ room, board }),
      template: board
        ? `<RoomScreen v-bind="room"><template #board><DraftBoardView v-bind="board" /></template></RoomScreen>`
        : `<RoomScreen v-bind="room" />`,
    }),
  };
}
