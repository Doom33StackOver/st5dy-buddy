// Pure head-pose, blink, and two-step calibration math (docs/architecture.md section 11.2-11.3).

const RAD_TO_DEG = 180 / Math.PI;
const MIN_CALIBRATION_PITCH_DIFF_DEG = 10;
const MIN_CALIBRATION_SAMPLES = 3;

export function median(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

// Column-major 4x4 facial transformation matrix d:
// yaw = atan2(-d[2], sqrt(d[6]^2 + d[10]^2))
// pitch = atan2(d[6], d[10])
export function extractPoseFromMatrix(d) {
  if (!d || d.length < 11) {
    return null;
  }
  const yaw = Math.atan2(-d[2], Math.sqrt(d[6] * d[6] + d[10] * d[10])) * RAD_TO_DEG;
  const pitch = Math.atan2(d[6], d[10]) * RAD_TO_DEG;
  return { yaw, pitch };
}

// Lower of eyeBlinkLeft and eyeBlinkRight so both eyes must be closed.
export function extractBlinkScore(blendshapes) {
  const categories = blendshapes?.[0]?.categories || blendshapes?.categories || [];
  let left = null;
  let right = null;
  for (const cat of categories) {
    if (cat.categoryName === "eyeBlinkLeft") left = cat.score;
    if (cat.categoryName === "eyeBlinkRight") right = cat.score;
  }
  if (left === null && right === null) return 0;
  if (left === null) return right;
  if (right === null) return left;
  return Math.min(left, right);
}

// Two-step calibration:
// 1. screenSamples: 3 s looking at screen -> median baseline yaw/pitch.
// 2. downSamples: 3 s looking down as if writing -> pitch sign & head-down blink threshold.
export function computeCalibration(screenSamples, downSamples) {
  const validScreen = (screenSamples || []).filter((s) => s && s.face);
  const validDown = (downSamples || []).filter((s) => s && s.face);

  if (validScreen.length < MIN_CALIBRATION_SAMPLES) {
    return {
      ok: false,
      error: "Face was missing during the look-at-screen step. Please retry calibration.",
    };
  }
  if (validDown.length < MIN_CALIBRATION_SAMPLES) {
    return {
      ok: false,
      error: "Face was missing during the look-down step. Please retry calibration.",
    };
  }

  const screenYaw = median(validScreen.map((s) => s.yaw));
  const screenPitch = median(validScreen.map((s) => s.pitch));
  const downPitch = median(validDown.map((s) => s.pitch));
  const pitchDiff = Math.abs(downPitch - screenPitch);

  if (pitchDiff < MIN_CALIBRATION_PITCH_DIFF_DEG) {
    return {
      ok: false,
      error: `Look-down tilt differed by only ${pitchDiff.toFixed(1)}° (need at least ${MIN_CALIBRATION_PITCH_DIFF_DEG}°). Please retry and tilt your head down as if writing.`,
    };
  }

  const downSign = downPitch > screenPitch ? 1 : -1;
  const downBlinks = validDown.map((s) => s.blink);
  const downBlinkMedian = median(downBlinks);
  const downBlinkMax = Math.max(...downBlinks);

  // If eyelids droop too high when looking down to separate from closed eyes,
  // disable the eye rule while head-down (null).
  const candidateThreshold = Math.max(0.5, downBlinkMedian + 0.2, downBlinkMax + 0.1);
  const downBlinkThreshold = candidateThreshold >= 0.85 ? null : Number(candidateThreshold.toFixed(2));

  return {
    ok: true,
    calibration: {
      baselineYaw: screenYaw,
      baselinePitch: screenPitch,
      downSign,
      pitchDiffDeg: pitchDiff,
      downBlinkMedian,
      downBlinkThreshold,
      eyeRuleEnabledWhileDown: downBlinkThreshold !== null,
    },
  };
}

export function toRelativeFeatures(raw, calibration) {
  if (!raw || !raw.face || !calibration) {
    return { face: false, dyaw: 0, dpitch: 0, down: 0, blink: 0 };
  }
  const dyaw = raw.yaw - calibration.baselineYaw;
  const dpitch = raw.pitch - calibration.baselinePitch;
  const down = dpitch * calibration.downSign;
  return {
    face: true,
    dyaw,
    dpitch,
    down,
    blink: raw.blink,
  };
}
