import { useCallback, useEffect, useRef, useState } from "react";
import {
  createFaceLandmarker,
  startCameraStream,
  startSamplingLoop,
  stopCameraStream,
} from "../tracker/camera.js";
import { computeCalibration, toRelativeFeatures } from "../tracker/features.js";
import {
  acknowledgeStudying,
  createInitialState,
  step,
  stopTracking,
} from "../tracker/rules.js";

const CALIBRATION_STEP_MS = 3000;

const STATUS_LABELS = {
  unknown: "Unknown",
  focused_screen: "Focused: screen",
  focused_writing: "Focused: writing",
  distracted_away: "Distracted: away",
  distracted_eyes: "Distracted: eyes",
  absent: "Absent",
};

const DEFAULT_ADAPTER = {
  createFaceLandmarker,
  startCameraStream,
  startSamplingLoop,
  stopCameraStream,
};

export default function FocusPanel({ cameraAdapter = null }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | loading | calibrating_screen | calibrating_down | tracking | error
  const [cameraError, setCameraError] = useState("");
  const [calibrationError, setCalibrationError] = useState("");
  const [calibration, setCalibration] = useState(null);
  const [showPreview, setShowPreview] = useState(true);
  const [showDebug, setShowDebug] = useState(false);
  const [ruleState, setRuleState] = useState(() => createInitialState());
  const [debugInfo, setDebugInfo] = useState({
    dyaw: 0,
    dpitch: 0,
    down: 0,
    blink: 0,
    face: false,
  });

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const stopLoopRef = useRef(null);
  const phaseRef = useRef("idle");
  const calibrationRef = useRef(null);
  const calibStartedAtRef = useRef(0);
  const screenSamplesRef = useRef([]);
  const downSamplesRef = useRef([]);
  const ruleStateRef = useRef(ruleState);
  const adapterRef = useRef(DEFAULT_ADAPTER);

  phaseRef.current = phase;
  calibrationRef.current = calibration;
  ruleStateRef.current = ruleState;
  adapterRef.current = cameraAdapter || DEFAULT_ADAPTER;

  const cleanupCamera = useCallback(() => {
    if (stopLoopRef.current) {
      stopLoopRef.current();
      stopLoopRef.current = null;
    }
    adapterRef.current.stopCameraStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    if (landmarkerRef.current?.close) {
      try {
        landmarkerRef.current.close();
      } catch {
        // Ignore close errors during teardown.
      }
    }
    landmarkerRef.current = null;
    setRuleState((prev) => stopTracking(prev));
    setPhase("idle");
  }, []);

  useEffect(() => {
    const handleUnload = () => cleanupCamera();
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
      cleanupCamera();
    };
  }, [cleanupCamera]);

  const handleReading = useCallback((reading) => {
    const currentPhase = phaseRef.current;

    if (currentPhase === "calibrating_screen") {
      screenSamplesRef.current.push(reading);
      if (reading.t - calibStartedAtRef.current >= CALIBRATION_STEP_MS) {
        calibStartedAtRef.current = reading.t;
        downSamplesRef.current = [];
        phaseRef.current = "calibrating_down";
        setPhase("calibrating_down");
      }
      return;
    }

    if (currentPhase === "calibrating_down") {
      downSamplesRef.current.push(reading);
      if (reading.t - calibStartedAtRef.current >= CALIBRATION_STEP_MS) {
        const result = computeCalibration(
          screenSamplesRef.current,
          downSamplesRef.current
        );
        if (!result.ok) {
          calibrationRef.current = null;
          setCalibration(null);
          setCalibrationError(result.error);
          setShowPreview(true);
          phaseRef.current = "calibration_failed";
          setPhase("calibration_failed");
          return;
        }
        calibrationRef.current = result.calibration;
        setCalibration(result.calibration);
        setCalibrationError("");
        setShowPreview(false); // Hide preview once calibrated (toggle available).
        const fresh = createInitialState();
        ruleStateRef.current = fresh;
        setRuleState(fresh);
        phaseRef.current = "tracking";
        setPhase("tracking");
      }
      return;
    }

    if (currentPhase === "tracking" && calibrationRef.current) {
      const rel = toRelativeFeatures(reading, calibrationRef.current);
      setDebugInfo({
        face: rel.face,
        dyaw: rel.dyaw,
        dpitch: rel.dpitch,
        down: rel.down,
        blink: rel.blink,
      });
      const { state: nextState } = step(
        ruleStateRef.current,
        {
          t: reading.t,
          face: rel.face,
          dyaw: rel.dyaw,
          down: rel.down,
          blink: rel.blink,
        },
        {
          downBlinkThreshold: calibrationRef.current.downBlinkThreshold,
        }
      );
      ruleStateRef.current = nextState;
      setRuleState(nextState);
    }
  }, []);

  function beginCalibration() {
    screenSamplesRef.current = [];
    downSamplesRef.current = [];
    calibStartedAtRef.current = Date.now();
    setCalibrationError("");
    setShowPreview(true);
    const fresh = createInitialState();
    ruleStateRef.current = fresh;
    setRuleState(fresh);
    phaseRef.current = "calibrating_screen";
    setPhase("calibrating_screen");
  }

  async function handleStart() {
    setOpen(true);
    setCameraError("");
    setCalibrationError("");
    setPhase("loading");

    try {
      const stream = await adapterRef.current.startCameraStream(videoRef.current);
      streamRef.current = stream;
      const landmarker = await adapterRef.current.createFaceLandmarker();
      landmarkerRef.current = landmarker;

      beginCalibration();
      stopLoopRef.current = adapterRef.current.startSamplingLoop({
        videoEl: videoRef.current,
        landmarker,
        onReading: handleReading,
      });
    } catch (err) {
      cleanupCamera();
      const message =
        err?.name === "NotAllowedError"
          ? "Camera permission was denied. You can still upload notes and ask questions normally."
          : err?.message || "Could not start the camera. Q&A still works normally.";
      setCameraError(message);
      setPhase("error");
    }
  }

  function handleClose() {
    cleanupCamera();
    setOpen(false);
    setCameraError("");
    setCalibrationError("");
  }

  function handleAcknowledge() {
    const updated = acknowledgeStudying(ruleStateRef.current, Date.now());
    ruleStateRef.current = updated;
    setRuleState(updated);
  }

  const isActive =
    phase === "calibrating_screen" ||
    phase === "calibrating_down" ||
    phase === "tracking" ||
    phase === "calibration_failed";

  return (
    <section className="panel focus-panel" aria-labelledby="focus-heading">
      <div className="panel-header">
        <h2 id="focus-heading">Focus Tracker</h2>
        <span className={`status-pill status-${ruleState.status}`}>
          {STATUS_LABELS[ruleState.status] || "Unknown"}
        </span>
      </div>

      {/* Local mirrored preview kept mounted so videoRef is always ready when Start is clicked. */}
      <div className={open && showPreview ? "preview-wrap" : "preview-hidden"}>
        <video
          ref={videoRef}
          className="focus-video"
          muted
          playsInline
          aria-label="Mirrored camera preview"
        />
      </div>

      {!open ? (
        <button type="button" className="btn-secondary" onClick={handleStart}>
          Start camera
        </button>
      ) : (
        <div className="focus-body">
          <p className="muted focus-privacy">
            Video stays in your browser and is never uploaded or saved. Face only.
          </p>

          {phase === "loading" && <p className="muted">Starting camera and face model…</p>}

          {phase === "calibrating_screen" && (
            <p className="banner banner-warning" role="status">
              Step 1/2: Look normally at the screen for 3 seconds.
            </p>
          )}
          {phase === "calibrating_down" && (
            <p className="banner banner-warning" role="status">
              Step 2/2: Look down as if writing for 3 seconds.
            </p>
          )}

          {cameraError && (
            <p className="banner banner-error" role="alert">
              {cameraError}
            </p>
          )}
          {calibrationError && (
            <p className="banner banner-error" role="alert">
              {calibrationError}
            </p>
          )}

          {ruleState.stillWritingPrompt && (
            <div className="banner banner-warning still-writing-banner" role="alert">
              <span>Still writing? Confirm within 30 s to stay focused.</span>
              <button
                type="button"
                className="btn-primary btn-compact"
                onClick={handleAcknowledge}
              >
                Yes, still writing
              </button>
            </div>
          )}

          <div className="focus-actions">
            {phase === "calibration_failed" && (
              <button type="button" className="btn-primary" onClick={beginCalibration}>
                Retry calibration
              </button>
            )}
            {phase === "tracking" && (
              <>
                <button type="button" className="btn-secondary" onClick={beginCalibration}>
                  Recalibrate
                </button>
                <button type="button" className="btn-primary" onClick={handleAcknowledge}>
                  I&apos;m studying
                </button>
              </>
            )}
            {isActive && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowPreview((prev) => !prev)}
              >
                {showPreview ? "Hide preview" : "Show preview"}
              </button>
            )}
            <button type="button" className="btn-danger" onClick={handleClose}>
              Stop &amp; close
            </button>
          </div>

          {phase === "tracking" && (
            <div className="debug-wrap">
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowDebug((prev) => !prev)}
              >
                {showDebug ? "Hide debug" : "Show debug"}
              </button>
              {showDebug && (
                <dl className="debug-grid" aria-label="Focus debug values">
                  <dt>state</dt>
                  <dd>{ruleState.status}</dd>
                  <dt>face</dt>
                  <dd>{debugInfo.face ? "yes" : "no"}</dd>
                  <dt>dyaw</dt>
                  <dd>{debugInfo.dyaw.toFixed(1)}°</dd>
                  <dt>dpitch</dt>
                  <dd>{debugInfo.dpitch.toFixed(1)}°</dd>
                  <dt>down</dt>
                  <dd>{debugInfo.down.toFixed(1)}°</dd>
                  <dt>blink</dt>
                  <dd>{debugInfo.blink.toFixed(2)}</dd>
                  <dt>eye rule (down)</dt>
                  <dd>
                    {calibration?.eyeRuleEnabledWhileDown
                      ? `on (> ${calibration.downBlinkThreshold})`
                      : "off"}
                  </dd>
                </dl>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
