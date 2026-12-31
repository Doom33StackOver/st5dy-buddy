// Browser-only MediaPipe Face Landmarker & ObjectDetector wrapper (docs/architecture.md §11.1).
// Video and images stay strictly in memory inside the browser and are never saved or sent.
import { extractBlinkScore, extractPoseFromMatrix } from "./features.js";
import { PHONE_DETECTOR_SCORE_THRESHOLD } from "./phone.js";

const SAMPLE_INTERVAL_MS = 200; // ~5 frames per second.
const PHONE_INTERVAL_MS = 1000; // ~1 frame per second.
const WASM_PATH = "/wasm";
const FACE_MODEL_PATH = "/models/face_landmarker.task";
const PHONE_MODEL_PATH = "/models/efficientdet_lite0.tflite";

let sharedVisionPromise = null;

async function getSharedVision() {
  if (!sharedVisionPromise) {
    const { FilesetResolver } = await import("@mediapipe/tasks-vision");
    sharedVisionPromise = FilesetResolver.forVisionTasks(WASM_PATH).catch((err) => {
      sharedVisionPromise = null;
      throw err;
    });
  }
  return sharedVisionPromise;
}

export async function createFaceLandmarker() {
  const { FaceLandmarker } = await import("@mediapipe/tasks-vision");
  const vision = await getSharedVision();
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: FACE_MODEL_PATH },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}

// Phase 4b: int8 EfficientDet-Lite0, "cell phone" only, detector threshold 0.2
// (phone.js applies the 0.5 active threshold so debug panel shows weak detections).
export async function createObjectDetector() {
  const { ObjectDetector } = await import("@mediapipe/tasks-vision");
  const vision = await getSharedVision();
  return ObjectDetector.createFromOptions(vision, {
    baseOptions: { modelAssetPath: PHONE_MODEL_PATH },
    runningMode: "VIDEO",
    categoryAllowlist: ["cell phone"],
    scoreThreshold: PHONE_DETECTOR_SCORE_THRESHOLD,
  });
}

export async function startCameraStream(videoEl) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access is not supported in this browser.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

export function stopCameraStream(stream, videoEl) {
  if (stream) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
  if (videoEl) {
    videoEl.srcObject = null;
  }
}

export function detectFaceReading(landmarker, videoEl, timestampMs) {
  if (!landmarker || !videoEl || videoEl.readyState < 2) {
    return { t: timestampMs, face: false, yaw: 0, pitch: 0, blink: 0 };
  }
  const result = landmarker.detectForVideo(videoEl, timestampMs);
  const matrices = result?.facialTransformationMatrixes;
  if (!matrices || matrices.length === 0) {
    return { t: timestampMs, face: false, yaw: 0, pitch: 0, blink: 0 };
  }
  const matrixData = matrices[0]?.data || matrices[0];
  const pose = extractPoseFromMatrix(matrixData);
  if (!pose) {
    return { t: timestampMs, face: false, yaw: 0, pitch: 0, blink: 0 };
  }
  const blink = extractBlinkScore(result?.faceBlendshapes);
  return {
    t: timestampMs,
    face: true,
    yaw: pose.yaw,
    pitch: pose.pitch,
    blink,
  };
}

// Uses setInterval (NOT requestAnimationFrame, which browsers pause in hidden tabs).
// Logs and reports per-reading errors without stopping the loop.
export function startSamplingLoop({
  videoEl,
  landmarker,
  onReading,
  onError,
  intervalMs = SAMPLE_INTERVAL_MS,
}) {
  let lastTs = 0;
  const id = window.setInterval(() => {
    if (!videoEl || videoEl.readyState < 2) {
      return;
    }
    const t = Math.max(Date.now(), lastTs + 1);
    lastTs = t;
    try {
      const reading = detectFaceReading(landmarker, videoEl, t);
      onReading(reading);
    } catch (err) {
      console.error("Face tracking reading failed:", err);
      onError?.(err);
    }
  }, intervalMs);
  return () => window.clearInterval(id);
}

export function detectPhoneObjects(detector, videoEl, timestampMs) {
  if (!detector || !videoEl || videoEl.readyState < 2) {
    return [];
  }
  const result = detector.detectForVideo(videoEl, timestampMs);
  const detections = result?.detections || [];
  const out = [];
  for (const det of detections) {
    const cat = det.categories?.[0];
    if (!cat) continue;
    const name = (cat.categoryName || "").toLowerCase();
    if (name !== "cell phone") continue;
    const box = det.boundingBox;
    if (!box) continue;
    out.push({
      score: Number(cat.score || 0),
      box: {
        originX: Number(box.originX || 0),
        originY: Number(box.originY || 0),
        width: Number(box.width || 0),
        height: Number(box.height || 0),
      },
    });
  }
  return out;
}

export function startPhoneLoop({
  videoEl,
  detector,
  onDetections,
  onError,
  onUnavailable,
  maxConsecutiveErrors = 5,
  intervalMs = PHONE_INTERVAL_MS,
}) {
  let lastTs = 0;
  let consecutiveErrors = 0;
  let stopped = false;

  const stop = () => {
    if (!stopped) {
      stopped = true;
      window.clearInterval(id);
    }
  };

  const id = window.setInterval(() => {
    if (stopped || !videoEl || videoEl.readyState < 2 || !detector) {
      return;
    }
    const t = Math.max(Date.now(), lastTs + 1);
    lastTs = t;
    try {
      const detections = detectPhoneObjects(detector, videoEl, t);
      consecutiveErrors = 0;
      onDetections(detections, t);
    } catch (err) {
      consecutiveErrors += 1;
      console.error(
        `Phone detection reading failed (${consecutiveErrors}/${maxConsecutiveErrors}):`,
        err
      );
      onError?.(err, consecutiveErrors);
      if (consecutiveErrors >= maxConsecutiveErrors) {
        stop();
        onUnavailable?.(err);
      }
    }
  }, intervalMs);

  return stop;
}
