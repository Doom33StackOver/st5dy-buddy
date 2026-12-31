// Browser-only MediaPipe Face Landmarker wrapper (docs/architecture.md section 11.1).
// Video and images stay strictly in memory inside the browser and are never saved or sent.
import { extractBlinkScore, extractPoseFromMatrix } from "./features.js";

const SAMPLE_INTERVAL_MS = 200; // ~5 frames per second.
const WASM_PATH = "/wasm";
const MODEL_PATH = "/models/face_landmarker.task";

export async function createFaceLandmarker() {
  const { FilesetResolver, FaceLandmarker } = await import(
    "@mediapipe/tasks-vision"
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_PATH },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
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
export function startSamplingLoop({ videoEl, landmarker, onReading, intervalMs = SAMPLE_INTERVAL_MS }) {
  let lastTs = 0;
  const id = window.setInterval(() => {
    if (!videoEl || videoEl.readyState < 2) {
      return;
    }
    const t = Math.max(Date.now(), lastTs + 1);
    lastTs = t;
    const reading = detectFaceReading(landmarker, videoEl, t);
    onReading(reading);
  }, intervalMs);
  return () => window.clearInterval(id);
}
