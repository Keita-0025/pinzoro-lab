import { describe, expect, it } from "vitest";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import {
  createPresentationFrequencyE2eRng,
  isPresentationFrequencyE2eFlow,
  PRESENTATION_FREQUENCY_E2E_FLOW,
} from "@/features/games/chinchiro/renderers/slot/e2eSlotRng";

function runSeededSpin(rng: (() => number) | undefined, presentationFrequency: "none" | "high") {
  const config: SlotSpinConfig = {
    allowVita: true,
    vitaTriggerRate: 0.15,
    presentationFrequency,
  };
  const start = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  let state = start.state;
  const cues = [...start.emittedCues];
  for (const reelIndex of [0, 1, 2] as const) {
    const step = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config);
    state = step.state;
    cues.push(...step.emittedCues);
  }
  return { state, cues };
}

describe("e2eSlotRng", () => {
  it("本番モード(isDev=false)では専用フロー識別子でも常に無効となる", () => {
    expect(isPresentationFrequencyE2eFlow(PRESENTATION_FREQUENCY_E2E_FLOW, false)).toBe(false);
    expect(
      createPresentationFrequencyE2eRng(PRESENTATION_FREQUENCY_E2E_FLOW, false),
    ).toBeUndefined();
  });

  it("任意シード文字列や未指定・別フロー名を受理せず通常はundefinedを返す", () => {
    for (const invalid of [
      undefined,
      "",
      "99",
      "110",
      "0",
      "smoke",
      "presentation-frequency-2",
      ["99"],
    ]) {
      expect(isPresentationFrequencyE2eFlow(invalid, true)).toBe(false);
      expect(createPresentationFrequencyE2eRng(invalid, true)).toBeUndefined();
    }
  });

  it("専用フロー識別子ごとに独立したRNGを生成し別卓間で状態を共有しない", () => {
    const tableA = createPresentationFrequencyE2eRng(PRESENTATION_FREQUENCY_E2E_FLOW, true);
    const tableB = createPresentationFrequencyE2eRng([PRESENTATION_FREQUENCY_E2E_FLOW], true);
    expect(tableA).toBeDefined();
    expect(tableB).toBeDefined();

    const firstA = tableA?.();
    const secondA = tableA?.();
    expect(tableB?.()).toBe(firstA);
    expect(tableB?.()).toBe(secondA);
  });

  it("専用フローRNGで演出なし3スピン(演出0回)後に出現大2スピンでカットイン観測と完走を再現できる", () => {
    const rng = createPresentationFrequencyE2eRng(PRESENTATION_FREQUENCY_E2E_FLOW, true);
    expect(rng).toBeDefined();

    for (let spin = 0; spin < 3; spin += 1) {
      const { state, cues } = runSeededSpin(rng, "none");
      expect(state.phase).toBe("completed");
      expect(cues.some((cue) => cue.type === "CUT_IN" || cue.type === "FREEZE")).toBe(false);
    }

    let highSpins = 0;
    let highSawCutin = false;
    let highDone = false;
    for (let spin = 0; spin < 6 && !highDone; spin += 1) {
      const { state, cues } = runSeededSpin(rng, "high");
      expect(state.phase).toBe("completed");
      highSawCutin = highSawCutin || cues.some((cue) => cue.type === "CUT_IN");
      highSpins += 1;
      highDone = (highSawCutin && highSpins >= 2) || highSpins >= 6;
    }

    expect(highSpins).toBe(2);
    expect(highSawCutin).toBe(true);
    expect(highDone).toBe(true);
  });
});
