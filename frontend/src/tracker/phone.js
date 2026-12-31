// Pure cell-phone detection window & desk-phone filtering (docs/architecture.md section 11.1).
// No camera, DOM, or MediaPipe code belongs in this file.

export const PHONE_DETECTOR_SCORE_THRESHOLD = 0.2;
export const PHONE_ACTIVE_SCORE_THRESHOLD = 0.5;
export const PHONE_WINDOW_SIZE = 5;
export const PHONE_ENTER_HITS = 3;
export const PHONE_CLEAR_MISSES = 3;
export const DESK_BOX_IOU_THRESHOLD = 0.4;

export function createPhoneState(deskBoxes = []) {
  return {
    window: [], // Last 5 booleans (true = non-desk cell phone with score >= 0.5)
    active: false,
    consecutiveMisses: 0,
    lastRawScore: 0, // Includes weak detections (0.20..0.49) for debug panel.
    lastActiveScore: 0,
    deskBoxes,
    deskIgnoredCount: 0,
  };
}

export function computeIoU(boxA, boxB) {
  if (!boxA || !boxB) return 0;
  const x1 = Math.max(boxA.originX, boxB.originX);
  const y1 = Math.max(boxA.originY, boxB.originY);
  const x2 = Math.min(boxA.originX + boxA.width, boxB.originX + boxB.width);
  const y2 = Math.min(boxA.originY + boxA.height, boxB.originY + boxB.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  if (inter === 0) return 0;
  const areaA = Math.max(0, boxA.width) * Math.max(0, boxA.height);
  const areaB = Math.max(0, boxB.width) * Math.max(0, boxB.height);
  const union = areaA + areaB - inter;
  return union <= 0 ? 0 : inter / union;
}

export function isAtDeskPosition(box, deskBoxes, iouThreshold = DESK_BOX_IOU_THRESHOLD) {
  if (!box || !deskBoxes || deskBoxes.length === 0) return false;
  return deskBoxes.some((deskBox) => computeIoU(box, deskBox) >= iouThreshold);
}

// Merge overlapping phone boxes recorded during calibration into stationary desk zones.
export function clusterDeskBoxes(
  calibrationDetections,
  {
    scoreThreshold = PHONE_ACTIVE_SCORE_THRESHOLD,
    iouThreshold = DESK_BOX_IOU_THRESHOLD,
  } = {}
) {
  const zones = [];
  for (const det of calibrationDetections || []) {
    if (!det || !det.box || det.score < scoreThreshold) continue;
    const match = zones.find((z) => computeIoU(z.box, det.box) >= iouThreshold);
    if (!match) {
      zones.push({
        box: { ...det.box },
        count: 1,
        sumX: det.box.originX,
        sumY: det.box.originY,
        sumW: det.box.width,
        sumH: det.box.height,
      });
    } else {
      match.count += 1;
      match.sumX += det.box.originX;
      match.sumY += det.box.originY;
      match.sumW += det.box.width;
      match.sumH += det.box.height;
      match.box = {
        originX: match.sumX / match.count,
        originY: match.sumY / match.count,
        width: match.sumW / match.count,
        height: match.sumH / match.count,
      };
    }
  }
  return zones.map((z) => z.box);
}

export function updatePhoneState(
  state,
  detections = [],
  {
    scoreThreshold = PHONE_ACTIVE_SCORE_THRESHOLD,
    windowSize = PHONE_WINDOW_SIZE,
    enterHits = PHONE_ENTER_HITS,
    clearMisses = PHONE_CLEAR_MISSES,
    iouThreshold = DESK_BOX_IOU_THRESHOLD,
  } = {}
) {
  const list = Array.isArray(detections) ? detections : [];
  const lastRawScore = list.reduce(
    (max, det) => Math.max(max, Number(det?.score || 0)),
    0
  );

  let deskIgnoredCount = 0;
  let lastActiveScore = 0;

  for (const det of list) {
    const score = Number(det?.score || 0);
    if (score < scoreThreshold) continue;
    if (isAtDeskPosition(det.box, state.deskBoxes, iouThreshold)) {
      deskIgnoredCount += 1;
      continue;
    }
    lastActiveScore = Math.max(lastActiveScore, score);
  }

  const detected = lastActiveScore >= scoreThreshold;
  const window = [...state.window, detected].slice(-windowSize);
  const hits = window.filter(Boolean).length;
  const consecutiveMisses = detected ? 0 : state.consecutiveMisses + 1;

  let active = state.active;
  if (!active && hits >= enterHits) {
    active = true;
  } else if (active && consecutiveMisses >= clearMisses) {
    active = false;
  }

  return {
    ...state,
    window,
    active,
    consecutiveMisses,
    lastRawScore,
    lastActiveScore,
    deskIgnoredCount,
  };
}
