import { afterEach, describe, expect, it, vi } from "vitest";
import { startPhoneLoop, startSamplingLoop } from "./camera.js";

describe("startSamplingLoop error resilience", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("logs an error from one reading and keeps delivering subsequent readings", () => {
    vi.useFakeTimers();
    let calls = 0;
    const landmarker = {
      detectForVideo: vi.fn(() => {
        calls += 1;
        if (calls === 1) {
          throw new Error("Transient WASM glitch");
        }
        return { facialTransformationMatrixes: [], faceBlendshapes: [] };
      }),
    };
    const videoEl = { readyState: 2 };
    const onReading = vi.fn();
    const onError = vi.fn();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const stop = startSamplingLoop({
      videoEl,
      landmarker,
      onReading,
      onError,
      intervalMs: 200,
    });

    vi.advanceTimersByTime(200);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toMatch(/Transient WASM glitch/);
    expect(consoleSpy).toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onReading).toHaveBeenCalledTimes(1);
    expect(onReading.mock.calls[0][0].face).toBe(false);

    stop();
  });
});

describe("startPhoneLoop consecutive error limit", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps running on fewer than 5 errors, resets on success, and stops after 5 in a row", () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});

    let shouldFail = true;
    const detector = {
      detectForVideo: vi.fn(() => {
        if (shouldFail) {
          throw new Error("Phone glitch");
        }
        return { detections: [] };
      }),
    };
    const videoEl = { readyState: 2 };
    const onDetections = vi.fn();
    const onError = vi.fn();
    const onUnavailable = vi.fn();

    const stop = startPhoneLoop({
      videoEl,
      detector,
      onDetections,
      onError,
      onUnavailable,
      intervalMs: 1000,
    });

    // 4 consecutive errors must NOT stop the loop.
    vi.advanceTimersByTime(4000);
    expect(onError).toHaveBeenCalledTimes(4);
    expect(onUnavailable).not.toHaveBeenCalled();

    // 1 success resets the streak.
    shouldFail = false;
    vi.advanceTimersByTime(1000);
    expect(onDetections).toHaveBeenCalledTimes(1);
    expect(onUnavailable).not.toHaveBeenCalled();

    // Now 5 errors in a row stop the loop and fire onUnavailable once.
    shouldFail = true;
    vi.advanceTimersByTime(5000);
    expect(onError).toHaveBeenCalledTimes(9);
    expect(onUnavailable).toHaveBeenCalledTimes(1);

    // Further ticks do not invoke detector.
    vi.advanceTimersByTime(3000);
    expect(detector.detectForVideo).toHaveBeenCalledTimes(10);

    stop();
  });
});
