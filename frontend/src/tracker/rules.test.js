import { describe, expect, it } from "vitest";
import {
  acknowledgeStudying,
  createInitialState,
  step,
  stopTracking,
} from "./rules.js";

function feed(state, readings, config) {
  const allEvents = [];
  let current = state;
  for (const r of readings) {
    const res = step(current, r, config);
    current = res.state;
    allEvents.push(...res.events);
  }
  return { state: current, events: allEvents };
}

function series(startT, endT, stepMs, template) {
  const out = [];
  for (let t = startT; t <= endT; t += stepMs) {
    out.push({ t, ...template });
  }
  return out;
}

describe("focus tracker rule engine", () => {
  it("classifies looking at screen within yaw/pitch limits as focused_screen", () => {
    const s0 = createInitialState();
    const { state, events } = feed(s0, [
      { t: 0, face: true, dyaw: 0, down: 0, blink: 0.1 },
      { t: 1000, face: true, dyaw: 29, down: -19, blink: 0.4 },
    ]);
    expect(state.status).toBe("focused_screen");
    expect(events).toEqual([]);
  });

  it("classifies head down >= 15 deg with eyes open as focused_writing", () => {
    const s0 = createInitialState();
    const { state, events } = feed(
      s0,
      series(0, 2000, 500, { face: true, dyaw: 5, down: 20, blink: 0.2 }),
      { downBlinkThreshold: null }
    );
    expect(state.status).toBe("focused_writing");
    expect(events).toEqual([]);
  });

  it("ignores eye blink while head down when downBlinkThreshold is null (disabled)", () => {
    const s0 = createInitialState();
    const { state, events } = feed(
      s0,
      series(0, 5000, 500, { face: true, dyaw: 0, down: 22, blink: 0.95 }),
      { downBlinkThreshold: null }
    );
    expect(state.status).toBe("focused_writing");
    expect(events).toEqual([]);
  });

  it("uses calibrated downBlinkThreshold when enabled while head down", () => {
    const s0 = createInitialState();
    const { state, events } = feed(
      s0,
      series(0, 4000, 500, { face: true, dyaw: 0, down: 22, blink: 0.8 }),
      { downBlinkThreshold: 0.7 }
    );
    expect(state.status).toBe("distracted_eyes");
    expect(events.some((e) => e.type === "notify" && e.reason === "eyes")).toBe(true);
  });

  it("marks distracted_away after 5 s sideways (> 30) or up (> 20) and back-dates start", () => {
    const s0 = createInitialState();
    const rSide = feed(s0, [
      { t: 0, face: true, dyaw: 0, down: 0, blink: 0.1 },
      { t: 1000, face: true, dyaw: 35, down: 0, blink: 0.1 },
      { t: 2000, face: true, dyaw: 35, down: 0, blink: 0.1 },
      { t: 5900, face: true, dyaw: 35, down: 0, blink: 0.1 },
    ]);
    expect(rSide.state.status).toBe("focused_screen");

    const rSideDone = step(rSide.state, { t: 6000, face: true, dyaw: 35, down: 0, blink: 0.1 });
    expect(rSideDone.state.status).toBe("distracted_away");
    expect(rSideDone.state.distractionStartAt).toBe(1000);
    expect(rSideDone.events).toEqual([
      { type: "notify", reason: "away", startedAt: 1000, at: 6000 },
    ]);

    // Looking up (> 20 deg, i.e., down < -20).
    const rUp = feed(
      createInitialState(),
      series(0, 5000, 500, { face: true, dyaw: 0, down: -25, blink: 0.1 })
    );
    expect(rUp.state.status).toBe("distracted_away");
  });

  it("marks distracted_eyes after 3 s closed on screen (blink > 0.5)", () => {
    const { state, events } = feed(
      createInitialState(),
      series(0, 3000, 500, { face: true, dyaw: 0, down: 0, blink: 0.7 })
    );
    expect(state.status).toBe("distracted_eyes");
    expect(state.distractionStartAt).toBe(0);
    expect(events).toEqual([
      { type: "notify", reason: "eyes", startedAt: 0, at: 3000 },
    ]);
  });

  it("marks absent after 10 s normally, or 30 s if last seen head down", () => {
    const normal = feed(createInitialState(), [
      { t: 0, face: true, dyaw: 0, down: 0, blink: 0.1 },
      ...series(1000, 10000, 1000, { face: false, dyaw: 0, down: 0, blink: 0 }),
    ]);
    expect(normal.state.status).toBe("focused_screen"); // only 9 s elapsed
    const normalDone = step(normal.state, { t: 11000, face: false, dyaw: 0, down: 0, blink: 0 });
    expect(normalDone.state.status).toBe("absent");
    expect(normalDone.events[0].reason).toBe("absent");

    const writing = feed(createInitialState(), [
      { t: 0, face: true, dyaw: 0, down: 20, blink: 0.1 },
      ...series(1000, 29000, 2000, { face: false, dyaw: 0, down: 0, blink: 0 }),
    ]);
    expect(writing.state.status).toBe("focused_writing"); // still within 30 s grace
    const writingDone = step(writing.state, { t: 31000, face: false, dyaw: 0, down: 0, blink: 0 });
    expect(writingDone.state.status).toBe("absent");
  });

  it("ignores interruptions shorter than 1 s", () => {
    const { state } = feed(createInitialState(), [
      { t: 0, face: true, dyaw: 0, down: 20, blink: 0.1 },
      { t: 1000, face: true, dyaw: 45, down: 0, blink: 0.1 },
      { t: 1500, face: true, dyaw: 45, down: 0, blink: 0.1 }, // only 0.5 s away
      { t: 1800, face: true, dyaw: 0, down: 20, blink: 0.1 }, // back to writing
    ]);
    expect(state.status).toBe("focused_writing");
    expect(state.writingSince).toBe(0);
  });

  it("asks 'Still writing?' after 3 min head down and becomes distracted after 30 s with no reply", () => {
    let s = createInitialState();
    const res1 = feed(s, series(0, 179000, 4000, { face: true, dyaw: 0, down: 20, blink: 0.1 }));
    expect(res1.state.stillWritingPrompt).toBe(false);

    const resPrompt = step(res1.state, { t: 180000, face: true, dyaw: 0, down: 20, blink: 0.1 });
    expect(resPrompt.state.stillWritingPrompt).toBe(true);
    expect(resPrompt.events).toEqual([
      { type: "still_writing_prompt", at: 180000, deadlineAt: 210000 },
    ]);

    const resTimeout = feed(
      resPrompt.state,
      series(182000, 210000, 2000, { face: true, dyaw: 0, down: 20, blink: 0.1 })
    );
    expect(resTimeout.state.writingTimedOut).toBe(true);
    expect(resTimeout.state.status).toBe("distracted_away");
    expect(resTimeout.events.some((e) => e.reason === "still_writing_timeout")).toBe(true);

    // "I'm studying" resets the state and timers.
    const ack = acknowledgeStudying(resTimeout.state, 215000);
    expect(ack.writingTimedOut).toBe(false);
    expect(ack.stillWritingPrompt).toBe(false);
    expect(ack.status).toBe("focused_writing");
  });

  it("enforces 60 s notification cooldown", () => {
    let s = createInitialState();
    const first = feed(s, series(0, 5000, 1000, { face: true, dyaw: 40, down: 0, blink: 0.1 }));
    expect(first.events).toHaveLength(1);

    // Recover for 2 s, then look away again at t=10s -> notify at t=15s (within 60s cooldown).
    const recover = feed(
      first.state,
      series(6000, 9000, 1000, { face: true, dyaw: 0, down: 0, blink: 0.1 })
    );
    const second = feed(
      recover.state,
      series(10000, 16000, 1000, { face: true, dyaw: 40, down: 0, blink: 0.1 })
    );
    expect(second.state.status).toBe("distracted_away");
    expect(second.events).toEqual([]); // suppressed by cooldown!

    // Recover and look away past 60 s from first notify -> notifies again.
    const recover2 = feed(
      second.state,
      series(17000, 61000, 2000, { face: true, dyaw: 0, down: 0, blink: 0.1 })
    );
    const third = feed(
      recover2.state,
      series(62000, 69000, 1000, { face: true, dyaw: 40, down: 0, blink: 0.1 })
    );
    expect(third.events).toHaveLength(1);
  });

  it("marks status unknown on reading gap > 5 s or stopTracking", () => {
    const started = step(createInitialState(), {
      t: 0,
      face: true,
      dyaw: 0,
      down: 0,
      blink: 0.1,
    }).state;
    const gapped = step(started, {
      t: 6000,
      face: true,
      dyaw: 0,
      down: 0,
      blink: 0.1,
    });
    expect(gapped.state.status).toBe("unknown");
    expect(gapped.events).toEqual([{ type: "gap_unknown", from: 0, to: 6000 }]);

    const stopped = stopTracking(started);
    expect(stopped.status).toBe("unknown");
  });

  it("phoneActive overrides every state except Unknown (screen, writing, away, eyes, absent)", () => {
    // From focused_screen
    const rScreen = step(createInitialState(), {
      t: 0, face: true, dyaw: 0, down: 0, blink: 0.1, phoneActive: true,
    });
    expect(rScreen.state.status).toBe("distracted_phone");
    expect(rScreen.events).toEqual([
      { type: "notify", reason: "phone", startedAt: 0, at: 0 },
    ]);

    // From focused_writing
    const rWriting = feed(createInitialState(), [
      { t: 0, face: true, dyaw: 0, down: 22, blink: 0.1 },
      { t: 1000, face: true, dyaw: 0, down: 22, blink: 0.1, phoneActive: true },
    ]);
    expect(rWriting.state.status).toBe("distracted_phone");

    // From distracted_away
    const away = feed(
      createInitialState(),
      series(0, 5000, 1000, { face: true, dyaw: 45, down: 0, blink: 0.1 })
    ).state;
    expect(away.status).toBe("distracted_away");
    expect(
      step(away, { t: 6000, face: true, dyaw: 45, down: 0, blink: 0.1, phoneActive: true }).state.status
    ).toBe("distracted_phone");

    // From distracted_eyes
    const eyes = feed(
      createInitialState(),
      series(0, 3000, 500, { face: true, dyaw: 0, down: 0, blink: 0.8 })
    ).state;
    expect(eyes.status).toBe("distracted_eyes");
    expect(
      step(eyes, { t: 3500, face: true, dyaw: 0, down: 0, blink: 0.8, phoneActive: true }).state.status
    ).toBe("distracted_phone");

    // From absent
    const absent = feed(createInitialState(), [
      { t: 0, face: true, dyaw: 0, down: 0, blink: 0.1 },
      ...series(1000, 11000, 1000, { face: false, dyaw: 0, down: 0, blink: 0 }),
    ]).state;
    expect(absent.status).toBe("absent");
    expect(
      step(absent, { t: 12000, face: false, dyaw: 0, down: 0, blink: 0, phoneActive: true }).state.status
    ).toBe("distracted_phone");

    // Gap > 5 s STILL becomes Unknown even if phoneActive is true.
    expect(
      step(rScreen.state, { t: 7000, face: true, dyaw: 0, down: 0, blink: 0.1, phoneActive: true }).state.status
    ).toBe("unknown");
  });
});
