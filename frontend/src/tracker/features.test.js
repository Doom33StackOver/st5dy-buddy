import { describe, expect, it } from "vitest";
import {
  computeCalibration,
  extractBlinkScore,
  extractPoseFromMatrix,
  median,
  toRelativeFeatures,
} from "./features.js";

describe("focus tracker features", () => {
  it("computes median for odd and even arrays", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 10, 20])).toBe(6);
  });

  it("extracts yaw and pitch in degrees from a column-major 4x4 matrix", () => {
    const identity = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];
    const pose0 = extractPoseFromMatrix(identity);
    expect(pose0.yaw).toBeCloseTo(0, 5);
    expect(pose0.pitch).toBeCloseTo(0, 5);

    // Rotate yaw by 30 deg: R_y(theta) column-major has d[2] = -sin(theta), d[10] = cos(theta).
    const rad = (30 * Math.PI) / 180;
    const yaw30 = [
      Math.cos(rad), 0, -Math.sin(rad), 0,
      0, 1, 0, 0,
      Math.sin(rad), 0, Math.cos(rad), 0,
      0, 0, 0, 1,
    ];
    expect(extractPoseFromMatrix(yaw30).yaw).toBeCloseTo(30, 4);
  });

  it("takes the lower of eyeBlinkLeft and eyeBlinkRight", () => {
    const shapes = [
      {
        categories: [
          { categoryName: "eyeBlinkLeft", score: 0.85 },
          { categoryName: "eyeBlinkRight", score: 0.25 },
        ],
      },
    ];
    expect(extractBlinkScore(shapes)).toBeCloseTo(0.25, 5);
  });

  it("rejects calibration if face is missing or pitch diff < 10 deg", () => {
    const screen = [
      { face: true, yaw: 0, pitch: 0, blink: 0.1 },
      { face: true, yaw: 1, pitch: 1, blink: 0.1 },
      { face: true, yaw: -1, pitch: -1, blink: 0.1 },
    ];
    const missingDown = [{ face: false, yaw: 0, pitch: 0, blink: 0 }];
    expect(computeCalibration(screen, missingDown).ok).toBe(false);

    const tooSmallDown = [
      { face: true, yaw: 0, pitch: 5, blink: 0.2 },
      { face: true, yaw: 0, pitch: 6, blink: 0.2 },
      { face: true, yaw: 0, pitch: 7, blink: 0.2 },
    ];
    const smallRes = computeCalibration(screen, tooSmallDown);
    expect(smallRes.ok).toBe(false);
    expect(smallRes.error).toMatch(/10°/);
  });

  it("calibrates pitch sign for both positive and negative down directions and disables eye rule when inseparable", () => {
    const screen = [
      { face: true, yaw: 2, pitch: 1, blink: 0.1 },
      { face: true, yaw: 2, pitch: 0, blink: 0.1 },
      { face: true, yaw: 2, pitch: -1, blink: 0.1 },
    ];
    const downNeg = [
      { face: true, yaw: 2, pitch: -22, blink: 0.2 },
      { face: true, yaw: 2, pitch: -20, blink: 0.2 },
      { face: true, yaw: 2, pitch: -21, blink: 0.2 },
    ];
    const res1 = computeCalibration(screen, downNeg);
    expect(res1.ok).toBe(true);
    expect(res1.calibration.downSign).toBe(-1);
    expect(res1.calibration.eyeRuleEnabledWhileDown).toBe(true);
    const rel = toRelativeFeatures(
      { face: true, yaw: 7, pitch: -20, blink: 0.2 },
      res1.calibration
    );
    expect(rel.dyaw).toBeCloseTo(5, 4);
    expect(rel.down).toBeCloseTo(20, 4);

    // Eyelids droop high (0.8) while looking down -> disables eye rule while head-down.
    const downDroopy = [
      { face: true, yaw: 2, pitch: 25, blink: 0.8 },
      { face: true, yaw: 2, pitch: 26, blink: 0.82 },
      { face: true, yaw: 2, pitch: 24, blink: 0.78 },
    ];
    const res2 = computeCalibration(screen, downDroopy);
    expect(res2.ok).toBe(true);
    expect(res2.calibration.downSign).toBe(1);
    expect(res2.calibration.downBlinkThreshold).toBeNull();
    expect(res2.calibration.eyeRuleEnabledWhileDown).toBe(false);
  });
});
