// Pure focus-tracker rule engine (docs/architecture.md section 11.4).
// No camera, DOM, timers, or network code belongs in this file.

export const DEFAULT_RULE_CONFIG = {
  maxYawDeg: 30,
  writingDownDeg: 15,
  lookingUpDeg: 20, // Looking up means down < -20 deg.
  screenBlinkThreshold: 0.5,
  downBlinkThreshold: null, // null disables the eye rule while head-down.
  awayLimitMs: 5000,
  eyesLimitMs: 3000,
  absentLimitMs: 10000,
  absentAfterWritingLimitMs: 30000,
  minBreakMs: 1000, // Ignore interruptions shorter than 1 s.
  writingPromptMs: 180000, // 3 min head-down -> ask "Still writing?"
  writingReplyTimeoutMs: 30000, // 30 s with no reply -> distracted.
  unknownGapMs: 5000, // No readings for > 5 s -> Unknown.
  notifyCooldownMs: 60000, // 60 s between notifications.
};

export function createInitialState() {
  return {
    status: "unknown",
    lastReadingAt: null,
    lastSeenDown: false,
    rawCandidate: null,
    candidateSince: null,
    transientCandidate: null,
    transientSince: null,
    writingSince: null,
    stillWritingPrompt: false,
    stillWritingAskedAt: null,
    writingTimedOut: false,
    distractionStartAt: null,
    lastNotifyAt: null,
  };
}

export function stopTracking(state) {
  return {
    ...state,
    status: "unknown",
    rawCandidate: null,
    candidateSince: null,
    transientCandidate: null,
    transientSince: null,
    writingSince: null,
    stillWritingPrompt: false,
    stillWritingAskedAt: null,
    writingTimedOut: false,
    distractionStartAt: null,
  };
}

export function acknowledgeStudying(state, t) {
  return {
    ...state,
    status: state.lastSeenDown ? "focused_writing" : "focused_screen",
    lastReadingAt: t,
    rawCandidate: state.lastSeenDown ? "focused_writing" : "focused_screen",
    candidateSince: t,
    transientCandidate: null,
    transientSince: null,
    writingSince: state.lastSeenDown ? t : null,
    stillWritingPrompt: false,
    stillWritingAskedAt: null,
    writingTimedOut: false,
    distractionStartAt: null,
  };
}

function classifyRaw(reading, cfg) {
  if (!reading.face) {
    return "absent";
  }

  const isDown = reading.down >= cfg.writingDownDeg;
  const isUp = reading.down < -cfg.lookingUpDeg;
  const isSideways = Math.abs(reading.dyaw) > cfg.maxYawDeg;

  if (isSideways || isUp) {
    return "distracted_away";
  }

  let eyesClosed = false;
  if (isDown) {
    if (cfg.downBlinkThreshold !== null && cfg.downBlinkThreshold !== undefined) {
      eyesClosed = reading.blink > cfg.downBlinkThreshold;
    }
  } else {
    eyesClosed = reading.blink > cfg.screenBlinkThreshold;
  }

  if (eyesClosed) {
    return "distracted_eyes";
  }
  if (isDown) {
    return "focused_writing";
  }
  return "focused_screen";
}

function maybeNotify(next, events, reason, startedAt, t, cfg) {
  if (
    next.lastNotifyAt === null ||
    t - next.lastNotifyAt >= cfg.notifyCooldownMs
  ) {
    next.lastNotifyAt = t;
    events.push({
      type: "notify",
      reason,
      startedAt,
      at: t,
    });
  }
}

export function step(state, reading, config = {}) {
  const cfg = { ...DEFAULT_RULE_CONFIG, ...config };
  const t = reading.t;
  const events = [];

  if (typeof t !== "number" || Number.isNaN(t)) {
    return { state: stopTracking(state), events };
  }

  const next = { ...state };

  // Gap > 5 s means Unknown (e.g., background tab throttle or paused camera).
  if (next.lastReadingAt !== null && t - next.lastReadingAt > cfg.unknownGapMs) {
    const prevT = next.lastReadingAt;
    next.status = "unknown";
    next.rawCandidate = null;
    next.candidateSince = null;
    next.transientCandidate = null;
    next.transientSince = null;
    next.writingSince = null;
    next.stillWritingPrompt = false;
    next.stillWritingAskedAt = null;
    next.distractionStartAt = null;
    next.lastReadingAt = t;
    if (reading.face) {
      next.lastSeenDown = reading.down >= cfg.writingDownDeg;
    }
    events.push({ type: "gap_unknown", from: prevT, to: t });
    return { state: next, events };
  }

  next.lastReadingAt = t;
  if (reading.face) {
    next.lastSeenDown = reading.down >= cfg.writingDownDeg;
  }

  // Phone overrides EVERY state except Unknown (screen, writing, away, eyes, absent).
  if (reading.phoneActive) {
    const prevStatus = next.status;
    next.status = "distracted_phone";
    next.writingSince = null;
    next.stillWritingPrompt = false;
    next.stillWritingAskedAt = null;
    if (prevStatus !== "distracted_phone") {
      next.distractionStartAt = t;
      maybeNotify(next, events, "phone", t, t, cfg);
    }
    return { state: next, events };
  }

  const raw = classifyRaw(reading, cfg);

  // First reading after start/stop/reset/gap: lock onto raw candidate immediately.
  if (next.rawCandidate === null) {
    next.rawCandidate = raw;
    next.candidateSince = t;
    next.transientCandidate = null;
    next.transientSince = null;
  } else if (raw === next.rawCandidate) {
    next.transientCandidate = null;
    next.transientSince = null;
  } else {
    // Ignore interruptions shorter than minBreakMs (1 s).
    if (next.transientCandidate !== raw) {
      next.transientCandidate = raw;
      next.transientSince = t;
    } else if (t - next.transientSince >= cfg.minBreakMs) {
      next.rawCandidate = raw;
      next.candidateSince = next.transientSince;
      next.transientCandidate = null;
      next.transientSince = null;
    }
  }

  const candidate = next.rawCandidate;
  const elapsed = t - next.candidateSince;

  // Manage continuous head-down writing prompt (3 min -> "Still writing?", +30 s -> distracted).
  if (candidate === "focused_writing") {
    if (next.writingSince === null) {
      next.writingSince = next.candidateSince;
    }
    if (
      !next.writingTimedOut &&
      !next.stillWritingPrompt &&
      t - next.writingSince >= cfg.writingPromptMs
    ) {
      next.stillWritingPrompt = true;
      next.stillWritingAskedAt = t;
      events.push({
        type: "still_writing_prompt",
        at: t,
        deadlineAt: t + cfg.writingReplyTimeoutMs,
      });
    } else if (
      next.stillWritingPrompt &&
      !next.writingTimedOut &&
      t - next.stillWritingAskedAt >= cfg.writingReplyTimeoutMs
    ) {
      next.writingTimedOut = true;
      next.stillWritingPrompt = false;
      next.status = "distracted_away";
      next.distractionStartAt = next.stillWritingAskedAt;
      maybeNotify(
        next,
        events,
        "still_writing_timeout",
        next.stillWritingAskedAt,
        t,
        cfg
      );
      return { state: next, events };
    }
  } else {
    next.writingSince = null;
    if (candidate === "focused_screen" && !next.writingTimedOut) {
      next.stillWritingPrompt = false;
      next.stillWritingAskedAt = null;
    }
  }

  // If "Still writing?" timed out, stay distracted until the student responds.
  if (next.writingTimedOut) {
    next.status = "distracted_away";
    return { state: next, events };
  }

  const prevStatus = next.status;

  if (candidate === "focused_screen") {
    next.status = "focused_screen";
    next.distractionStartAt = null;
  } else if (candidate === "focused_writing") {
    next.status = "focused_writing";
    next.distractionStartAt = null;
  } else if (candidate === "distracted_away") {
    if (elapsed >= cfg.awayLimitMs) {
      next.status = "distracted_away";
      next.distractionStartAt = next.candidateSince;
      if (prevStatus !== "distracted_away") {
        maybeNotify(next, events, "away", next.candidateSince, t, cfg);
      }
    }
  } else if (candidate === "distracted_eyes") {
    if (elapsed >= cfg.eyesLimitMs) {
      next.status = "distracted_eyes";
      next.distractionStartAt = next.candidateSince;
      if (prevStatus !== "distracted_eyes") {
        maybeNotify(next, events, "eyes", next.candidateSince, t, cfg);
      }
    }
  } else if (candidate === "absent") {
    const limit = next.lastSeenDown
      ? cfg.absentAfterWritingLimitMs
      : cfg.absentLimitMs;
    if (elapsed >= limit) {
      next.status = "absent";
      next.distractionStartAt = next.candidateSince;
      if (prevStatus !== "absent") {
        maybeNotify(next, events, "absent", next.candidateSince, t, cfg);
      }
    }
  }

  return { state: next, events };
}
