import { describe, expect, it } from "vitest";
import {
  resolveParticipantColor,
  resolveParticipantColorById,
  resolvePlayerColorBySeatIndex,
} from "@/domain/session/playerColors";
import { PARENT_GOLD_DECORATION, PLAYER_COLOR_PALETTE } from "@/domain/session/playerColors.data";

describe("playerColors", () => {
  it("先頭5色を赤・青・緑・黄・シアンの順で定義し、6〜8色目も重複しない", () => {
    expect(PLAYER_COLOR_PALETTE).toHaveLength(8);
    expect(PLAYER_COLOR_PALETTE.slice(0, 5).map((token) => token.id)).toEqual([
      "red",
      "blue",
      "green",
      "yellow",
      "cyan",
    ]);
    expect(PLAYER_COLOR_PALETTE.slice(5).map((token) => token.id)).toEqual([
      "purple",
      "orange",
      "pink",
    ]);
    expect(new Set(PLAYER_COLOR_PALETTE.map((token) => token.id)).size).toBe(8);
    expect(new Set(PLAYER_COLOR_PALETTE.map((token) => token.solid)).size).toBe(8);
    expect(PARENT_GOLD_DECORATION.roleLabel).toBe("♛ 親");
  });

  it("resolvePlayerColorBySeatIndex は9人目以降の折り返し・負数・小数・非有限値を安全に解決する", () => {
    expect(resolvePlayerColorBySeatIndex(0).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(4).id).toBe("cyan");
    expect(resolvePlayerColorBySeatIndex(7).id).toBe("pink");
    expect(resolvePlayerColorBySeatIndex(8).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(9).id).toBe("blue");
    expect(resolvePlayerColorBySeatIndex(16).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(1.9).id).toBe("blue");
    expect(resolvePlayerColorBySeatIndex(-0.5).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(-1.9).id).toBe("pink");
    expect(resolvePlayerColorBySeatIndex(-1).id).toBe("pink");
    expect(resolvePlayerColorBySeatIndex(-8).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(-9).id).toBe("pink");
    expect(resolvePlayerColorBySeatIndex(Number.NaN).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(Number.POSITIVE_INFINITY).id).toBe("red");
    expect(resolvePlayerColorBySeatIndex(Number.NEGATIVE_INFINITY).id).toBe("red");
  });

  it("resolveParticipantColor は有効な seatOrder を優先し、欠損・負数・非整数では fallbackIndex を使う", () => {
    expect(resolveParticipantColor({ seatOrder: 2 }, 0).id).toBe("green");
    expect(resolveParticipantColor({ seatOrder: 0 }, 3).id).toBe("red");
    expect(resolveParticipantColor({ seatOrder: 10 }, 1).id).toBe("green");
    expect(resolveParticipantColor({}, 3).id).toBe("yellow");
    expect(resolveParticipantColor({}, undefined).id).toBe("red");
    expect(resolveParticipantColor({ seatOrder: -1 }, 4).id).toBe("cyan");
    expect(resolveParticipantColor({ seatOrder: 1.5 }, 5).id).toBe("purple");
    expect(resolveParticipantColor({ seatOrder: Number.NaN }, 6).id).toBe("orange");
    expect(resolveParticipantColor({ seatOrder: Number.POSITIVE_INFINITY }, 7).id).toBe("pink");
    expect(resolveParticipantColor({ seatOrder: -1 }, -1).id).toBe("pink");
    expect(resolveParticipantColor({ seatOrder: -1 }, Number.NaN).id).toBe("red");
    expect(resolveParticipantColor({ seatOrder: -1 }, Number.POSITIVE_INFINITY).id).toBe("red");
    expect(resolveParticipantColor({ seatOrder: -1 }, 8).id).toBe("red");
    expect(resolveParticipantColor({ seatOrder: -1 }, 9).id).toBe("blue");
  });

  it("resolveParticipantColorById は配列順が変わっても seatOrder ベースで同じ色を返し、未一致・nullish・空配列には null を返す", () => {
    const initialOrder = [
      { id: "p-a", seatOrder: 0 },
      { id: "p-b", seatOrder: 1 },
      { id: "p-c", seatOrder: 2 },
    ];
    const reordered = [
      { id: "p-c", seatOrder: 2 },
      { id: "p-a", seatOrder: 0 },
      { id: "p-b", seatOrder: 1 },
    ];

    expect(resolveParticipantColorById(initialOrder, "p-a")?.id).toBe("red");
    expect(resolveParticipantColorById(reordered, "p-a")?.id).toBe("red");
    expect(resolveParticipantColorById(initialOrder, "p-b")?.id).toBe("blue");
    expect(resolveParticipantColorById(reordered, "p-b")?.id).toBe("blue");
    expect(resolveParticipantColorById(initialOrder, "p-c")?.id).toBe("green");
    expect(resolveParticipantColorById(reordered, "p-c")?.id).toBe("green");

    const withoutSeatOrder = [{ id: "p-1" }, { id: "p-2" }, { id: "p-3" }];
    expect(resolveParticipantColorById(withoutSeatOrder, "p-2")?.id).toBe("blue");
    expect(resolveParticipantColorById(withoutSeatOrder, "p-3")?.id).toBe("green");

    expect(resolveParticipantColorById([], "p1")).toBeNull();
    expect(resolveParticipantColorById(initialOrder, "missing")).toBeNull();
    expect(resolveParticipantColorById(initialOrder, null)).toBeNull();
    expect(resolveParticipantColorById(initialOrder, undefined)).toBeNull();
  });
});
