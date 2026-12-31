import { useCallback, useEffect, useRef, useState } from "react";
import {
  createFaceLandmarker,
  createObjectDetector,
  startCameraStream,
  startPhoneLoop,
  startSamplingLoop,
  stopCameraStream,
} from "../tracker/camera.js";
import { computeCalibration, toRelativeFeatures } from "../tracker/features.js";
import {
  clusterDeskBoxes,
  createPhoneState,
  PHONE_WINDOW_SIZE,
  updatePhoneState,
} from "../tracker/phone.js";
import {
  acknowledgeStudying,
  createInitialState,
  DEFAULT_RULE_CONFIG,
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
  distracted_phone: "Distracted: phone",
  absent: "Absent",
};

const DEFAULT_ADAPTER = {
  createFaceLandmarker,
  createObjectDetector,
  startCameraStream,
  startSamplingLoop,
  startPhoneLoop,
  stopCameraStream,
};

export default function FocusPanel({ cameraAdapter = null }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | loading | calibrating_screen | calibrating_down | tracking | calibration_failed | error
  const [cameraError, setCameraError] = useState("");
  const [calibrationError, setCalibrationError] = useState("");
  const [calibration, setCalibration] = useState(null);
  const [phoneEnabled, setPhoneEnabled] = useState(true);
  const [phoneStatus, setPhoneStatus] = useState("idle"); // idle | disabled | loading | active | unavailable
  const [showPreview, setShowPreview] = useState(true);
  const [showDebug, setShowDebug] = useState(false);
  const [ruleState, setRuleState] = useState(() => createInitialState());
  const [debugInfo, setDebugInfo] = useState({
    dyaw: 0,
    dpitch: 0,
    down: 0,
    blink: 0,
    face: false,
    faceReadingCount: 0,
    secondsSinceLastReading: null,
    lastError: "",
    phoneRawScore: 0,
    phoneActive: false,
    phoneHits: 0,
    deskBoxesCount: 0,
    deskIgnoredCount: 0,
  });

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const detectorRef = useRef(null);
  const stopLoopRef = useRef(null);
  const stopPhoneLoopRef = useRef(null);
  const watchdogRef = useRef(null);
  const lastFaceReadingAtRef = useRef(null);
  const faceReadingCountRef = useRef(0);
  const phaseRef = useRef("idle");
  const calibrationRef = useRef(null);
  const calibStartedAtRef = useRef(0);
  const screenSamplesRef = useRef([]);
  const downSamplesRef = useRef([]);
  const calibPhoneDetectionsRef = useRef([]);
  const phoneStateRef = useRef(createPhoneState());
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
    if (stopPhoneLoopRef.current) {
      stopPhoneLoopRef.current();
      stopPhoneLoopRef.current = null;
    }
    if (watchdogRef.current !== null) {
      window.clearInterval(watchdogRef.current);
      watchdogRef.current = null;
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
    if (detectorRef.current?.close) {
      try {
        detectorRef.current.close();
      } catch {
        // Ignore close errors during teardown.
      }
    }
    detectorRef.current = null;
    phoneStateRef.current = createPhoneState();
    lastFaceReadingAtRef.current = null;
    faceReadingCountRef.current = 0;
    setPhoneStatus("idle");
    setRuleState((prev) => stopTracking(prev));
    phaseRef.current = "idle";
    setPhase("idle");
  }, []);

  const recordError = useCallback((label, err) => {
    const msg = err instanceof Error ? err.message : String(err || "Unknown error");
    setDebugInfo((prev) => ({
      ...prev,
      lastError: `${label}: ${msg}`,
    }));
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

  const handlePhoneDetections = useCallback((detections) => {
    const currentPhase = phaseRef.current;
    if (currentPhase === "calibrating_screen" || currentPhase === "calibrating_down") {
      calibPhoneDetectionsRef.current.push(...(detections || []));
      return;
    }
    if (currentPhase === "tracking") {
      const nextPhone = updatePhoneState(phoneStateRef.current, detections);
      phoneStateRef.current = nextPhone;
      setDebugInfo((prev) => ({
        ...prev,
        phoneRawScore: nextPhone.lastRawScore,
        phoneActive: nextPhone.active,
        phoneHits: nextPhone.window.filter(Boolean).length,
        deskBoxesCount: nextPhone.deskBoxes.length,
        deskIgnoredCount: nextPhone.deskIgnoredCount,
      }));
    }
  }, []);

  const handleReading = useCallback((reading) => {
    const currentPhase = phaseRef.current;
    faceReadingCountRef.current += 1;
    lastFaceReadingAtRef.current = reading.t;

    if (currentPhase === "calibrating_screen") {
      screenSamplesRef.current.push(reading);
      setDebugInfo((prev) => ({
        ...prev,
        faceReadingCount: faceReadingCountRef.current,
        secondsSinceLastReading: 0,
      }));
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
      setDebugInfo((prev) => ({
        ...prev,
        faceReadingCount: faceReadingCountRef.current,
        secondsSinceLastReading: 0,
      }));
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
        const deskBoxes = clusterDeskBoxes(calibPhoneDetectionsRef.current);
        const freshPhone = createPhoneState(deskBoxes);
        phoneStateRef.current = freshPhone;
        calibrationRef.current = result.calibration;
        setCalibration(result.calibration);
        setCalibrationError("");
        setShowPreview(false); // Hide preview once calibrated (toggle available).
        setDebugInfo((prev) => ({
          ...prev,
          phoneRawScore: 0,
          phoneActive: false,
          phoneHits: 0,
          deskBoxesCount: deskBoxes.length,
          deskIgnoredCount: 0,
        }));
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
      const phoneActive = phoneStateRef.current.active;
      setDebugInfo((prev) => ({
        ...prev,
        face: rel.face,
        dyaw: rel.dyaw,
        dpitch: rel.dpitch,
        down: rel.down,
        blink: rel.blink,
        faceReadingCount: faceReadingCountRef.current,
        secondsSinceLastReading: 0,
        phoneActive,
      }));
      const { state: nextState } = step(
        ruleStateRef.current,
        {
          t: reading.t,
          face: rel.face,
          dyaw: rel.dyaw,
          down: rel.down,
          blink: rel.blink,
          phoneActive,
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
    calibPhoneDetectionsRef.current = [];
    phoneStateRef.current = createPhoneState();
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
    setDebugInfo((prev) => ({
      ...prev,
      faceReadingCount: 0,
      secondsSinceLastReading: null,
      lastError: "",
    }));
    faceReadingCountRef.current = 0;
    lastFaceReadingAtRef.current = null;
    setPhoneStatus(phoneEnabled ? "loading" : "disabled");
    setPhase("loading");

    try {
      const stream = await adapterRef.current.startCameraStream(videoRef.current);
      streamRef.current = stream;

      // Create FaceLandmarker and ObjectDetector sequentially (before starting
      // detection loops) to avoid MediaPipe global Emscripten Module collisions.
      const landmarker = await adapterRef.current.createFaceLandmarker();
      landmarkerRef.current = landmarker;

      let detector = null;
      if (phoneEnabled && adapterRef.current.createObjectDetector) {
        try {
          detector = await adapterRef.current.createObjectDetector();
          if (streamRef.current !== stream) {
            detector?.close?.();
            return;
          }
          detectorRef.current = detector;
          setPhoneStatus("active");
        } catch (err) {
          console.error("Phone detector failed to load:", err);
          recordError("phone load", err);
          setPhoneStatus("unavailable");
        }
      } else {
        setPhoneStatus(phoneEnabled ? "unavailable" : "disabled");
      }

      if (streamRef.current !== stream) {
        return;
      }

      beginCalibration();
      stopLoopRef.current = adapterRef.current.startSamplingLoop({
        videoEl: videoRef.current,
        landmarker,
        onReading: handleReading,
        onError: (err) => recordError("face", err),
      });

      if (detector) {
        stopPhoneLoopRef.current = adapterRef.current.startPhoneLoop({
          videoEl: videoRef.current,
          detector,
          onDetections: handlePhoneDetections,
          onError: (err) => {
            recordError("phone", err);
          },
          onUnavailable: () => {
            stopPhoneLoopRef.current = null;
            setPhoneStatus("unavailable");
          },
        });
      }

      // Watchdog: switch badge to Unknown if no face reading arrives for > 5 s.
      if (watchdogRef.current !== null) {
        window.clearInterval(watchdogRef.current);
      }
      watchdogRef.current = window.setInterval(() => {
        if (lastFaceReadingAtRef.current === null) return;
        const ageMs = Date.now() - lastFaceReadingAtRef.current;
        setDebugInfo((prev) => ({
          ...prev,
          secondsSinceLastReading: ageMs / 1000,
        }));
        if (
          phaseRef.current === "tracking" &&
          ageMs > DEFAULT_RULE_CONFIG.unknownGapMs &&
          ruleStateRef.current.status !== "unknown"
        ) {
          const unknownState = stopTracking(ruleStateRef.current);
          ruleStateRef.current = unknownState;
          setRuleState(unknownState);
        }
      }, 1000);
    } catch (err) {
      cleanupCamera();
      const message =
        err?.name === "NotAllowedError"
          ? "Camera permission was denied. You can still upload notes and ask questions normally."
          : err?.message || "Could not start the camera. Q&A still works normally.";
      setCameraError(message);
      recordError("camera", err);
      phaseRef.current = "error";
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
        <div className="focus-body">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={phoneEnabled}
              onChange={(e) => setPhoneEnabled(e.target.checked)}
            />
            <span>Enable phone detector</span>
          </label>
          <button type="button" className="btn-secondary" onClick={handleStart}>
            Start camera
          </button>
        </div>
      ) : (
        <div className="focus-body">
          <p className="muted focus-privacy">
            Video stays in your browser and is never uploaded or saved. Face and cell phone only.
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

          {phoneStatus === "unavailable" && isActive && (
            <p className="muted">
              phone detector: unavailable — face tracking is still active.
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
                  <dt>face readings</dt>
                  <dd>{debugInfo.faceReadingCount}</dd>
                  <dt>since last reading</dt>
                  <dd>
                    {debugInfo.secondsSinceLastReading === null
                      ? "—"
                      : `${debugInfo.secondsSinceLastReading.toFixed(1)}s`}
                  </dd>
                  <dt>last error</dt>
                  <dd>{debugInfo.lastError || "none"}</dd>
                  <dt>phone model</dt>
                  <dd>{phoneStatus}</dd>
                  <dt>phone score</dt>
                  <dd>{debugInfo.phoneRawScore.toFixed(2)}</dd>
                  <dt>phone hits</dt>
                  <dd>
                    {debugInfo.phoneHits}/{PHONE_WINDOW_SIZE} ({debugInfo.phoneActive ? "active" : "off"})
                  </dd>
                  <dt>desk phones</dt>
                  <dd>
                    {debugInfo.deskBoxesCount} ({debugInfo.deskIgnoredCount} ignored)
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
