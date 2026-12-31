import { describe, expect, it } from "vitest";
import {
  clusterDeskBoxes,
  computeIoU,
  createPhoneState,
  updatePhoneState,
} from "./phone.js";

const DESK_BOX = { originX: 100, originY: 300, width: 80, height: 40 };
const HAND_BOX = { originX: 300, originY: 120, width: 80, height: 120 };

describe("phone detection window and desk filter", () => {
  it("computes bounding-box IoU correctly", () => {
    expect(computeIoU(DESK_BOX, DESK_BOX)).toBeCloseTo(1, 5);
    expect(computeIoU(DESK_BOX, HAND_BOX)).toBe(0);
  });

  it("shows weak detections (0.2..0.49) in debug score without counting as hits at 0.5", () => {
    let s = createPhoneState();
    for (let i = 0; i < 5; i += 1) {
      s = updatePhoneState(s, [{ score: 0.35, box: HAND_BOX }]);
    }
    expect(s.lastRawScore).toBeCloseTo(0.35, 5);
    expect(s.lastActiveScore).toBe(0);
    expect(s.window).toEqual([false, false, false, false, false]);
    expect(s.active).toBe(false);
  });

  it("triggers active when detected in 3 of last 5 checks and clears after 3 consecutive misses", () => {
    let s = createPhoneState();
    s = updatePhoneState(s, [{ score: 0.7, box: HAND_BOX }]); // [T]
    s = updatePhoneState(s, []);                               // [T, F]
    s = updatePhoneState(s, [{ score: 0.6, box: HAND_BOX }]); // [T, F, T]
    expect(s.active).toBe(false);

    s = updatePhoneState(s, []);                               // [T, F, T, F]
    s = updatePhoneState(s, [{ score: 0.8, box: HAND_BOX }]); // [T, F, T, F, T] -> 3/5!
    expect(s.active).toBe(true);

    // 2 misses do not clear yet.
    s = updatePhoneState(s, []);
    s = updatePhoneState(s, []);
    expect(s.active).toBe(true);

    // 3rd consecutive miss clears.
    s = updatePhoneState(s, []);
    expect(s.active).toBe(false);
  });

  it("ignores a phone lying at the calibrated desk position until it moves", () => {
    const deskBoxes = clusterDeskBoxes([
      { score: 0.72, box: DESK_BOX },
      { score: 0.68, box: { originX: 102, originY: 301, width: 79, height: 39 } },
      // Weak detection during calibration is NOT treated as a desk phone zone.
      { score: 0.3, box: HAND_BOX },
    ]);
    expect(deskBoxes).toHaveLength(1);

    let s = createPhoneState(deskBoxes);
    // Phone stays at the desk spot -> ignored across 5 checks.
    for (let i = 0; i < 5; i += 1) {
      s = updatePhoneState(s, [
        { score: 0.75, box: { originX: 101, originY: 302, width: 80, height: 40 } },
      ]);
    }
    expect(s.active).toBe(false);
    expect(s.deskIgnoredCount).toBe(1);
    expect(s.lastRawScore).toBeCloseTo(0.75, 5);

    // Phone moves off the desk spot into hand -> now counts and triggers at 3/5!
    for (let i = 0; i < 3; i += 1) {
      s = updatePhoneState(s, [{ score: 0.75, box: HAND_BOX }]);
    }
    expect(s.active).toBe(true);
    expect(s.deskIgnoredCount).toBe(0);
  });
});
