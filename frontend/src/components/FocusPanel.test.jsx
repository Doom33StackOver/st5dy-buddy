import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FocusPanel from "./FocusPanel.jsx";

function makeFakeAdapter({ onStartError = null, onDetectorError = null } = {}) {
  let readingCb = null;
  let phoneCb = null;
  const stopLoop = vi.fn();
  const stopPhoneLoop = vi.fn();
  const stopCameraStream = vi.fn();
  const closeFace = vi.fn();
  const closeDetector = vi.fn();

  return {
    emitReading(reading) {
      readingCb?.(reading);
    },
    emitPhone(detections) {
      phoneCb?.(detections);
    },
    stopLoop,
    stopPhoneLoop,
    stopCameraStream,
    closeFace,
    closeDetector,
    adapter: {
      startCameraStream: vi.fn(async () => {
        if (onStartError) throw onStartError;
        return { getTracks: () => [{ stop: vi.fn() }] };
      }),
      createFaceLandmarker: vi.fn(async () => ({ close: closeFace })),
      createObjectDetector: vi.fn(async () => {
        if (onDetectorError) throw onDetectorError;
        return { close: closeDetector };
      }),
      startSamplingLoop: vi.fn(({ onReading }) => {
        readingCb = onReading;
        return stopLoop;
      }),
      startPhoneLoop: vi.fn(({ onDetections }) => {
        phoneCb = onDetections;
        return stopPhoneLoop;
      }),
      stopCameraStream,
    },
  };
}

function calibrate(fake, baseNow, { deskDetections = [] } = {}) {
  act(() => {
    fake.emitReading({ t: baseNow + 200, face: true, yaw: 0, pitch: 0, blink: 0.1 });
    if (deskDetections.length) fake.emitPhone(deskDetections);
    fake.emitReading({ t: baseNow + 1000, face: true, yaw: 1, pitch: 0, blink: 0.1 });
    fake.emitReading({ t: baseNow + 3100, face: true, yaw: -1, pitch: 0, blink: 0.1 });
    fake.emitReading({ t: baseNow + 3300, face: true, yaw: 0, pitch: 22, blink: 0.2 });
    fake.emitReading({ t: baseNow + 4300, face: true, yaw: 0, pitch: 23, blink: 0.2 });
    fake.emitReading({ t: baseNow + 6200, face: true, yaw: 0, pitch: 21, blink: 0.2 });
  });
}

describe("FocusPanel", () => {
  it("handles denied camera permission gracefully without crashing", async () => {
    const err = Object.assign(new Error("Denied"), { name: "NotAllowedError" });
    const fake = makeFakeAdapter({ onStartError: err });

    render(<FocusPanel cameraAdapter={fake.adapter} />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /camera permission was denied/i
    );
    expect(screen.getByText(/still upload notes and ask questions/i)).toBeInTheDocument();
  });

  it("calibrates in two steps, hides preview after calibration, shows debug, and handles Still writing?", async () => {
    const fake = makeFakeAdapter();
    render(<FocusPanel cameraAdapter={fake.adapter} />);

    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    expect(await screen.findByText(/Step 1\/2: Look normally/i)).toBeInTheDocument();

    const baseNow = Date.now();
    calibrate(fake, baseNow);

    expect(screen.getByRole("button", { name: "Show preview" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recalibrate" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm studying" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show debug" }));
    act(() => {
      fake.emitReading({ t: baseNow + 7000, face: true, yaw: 2, pitch: 22, blink: 0.15 });
      for (let t = baseNow + 10000; t <= baseNow + 190000; t += 4000) {
        fake.emitReading({ t, face: true, yaw: 2, pitch: 22, blink: 0.15 });
      }
    });

    expect(screen.getByLabelText("Focus debug values")).toHaveTextContent("focused_writing");
    expect(screen.getByText(/Still writing\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes, still writing" }));
    expect(screen.queryByText(/Still writing\?/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Stop & close/i }));
    expect(fake.stopLoop).toHaveBeenCalledTimes(1);
    expect(fake.stopCameraStream).toHaveBeenCalled();
    expect(fake.closeFace).toHaveBeenCalledTimes(1);
  });

  it("rejects calibration if look-down tilt differs by less than 10 degrees", async () => {
    const fake = makeFakeAdapter();
    render(<FocusPanel cameraAdapter={fake.adapter} />);

    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByText(/Step 1\/2: Look normally/i);

    const baseNow = Date.now();
    act(() => {
      fake.emitReading({ t: baseNow + 200, face: true, yaw: 0, pitch: 0, blink: 0.1 });
      fake.emitReading({ t: baseNow + 1200, face: true, yaw: 0, pitch: 0, blink: 0.1 });
      fake.emitReading({ t: baseNow + 3100, face: true, yaw: 0, pitch: 0, blink: 0.1 });
      fake.emitReading({ t: baseNow + 3300, face: true, yaw: 0, pitch: 4, blink: 0.1 });
      fake.emitReading({ t: baseNow + 4300, face: true, yaw: 0, pitch: 5, blink: 0.1 });
      fake.emitReading({ t: baseNow + 6200, face: true, yaw: 0, pitch: 6, blink: 0.1 });
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/10°/);
    expect(screen.getByRole("button", { name: "Retry calibration" })).toBeInTheDocument();
  });

  it("keeps face tracking working when ObjectDetector fails to load", async () => {
    const fake = makeFakeAdapter({ onDetectorError: new Error("Model missing") });
    render(<FocusPanel cameraAdapter={fake.adapter} />);

    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByText(/Step 1\/2: Look normally/i);
    expect(await screen.findByText(/phone detector: unavailable/i)).toBeInTheDocument();

    const baseNow = Date.now();
    calibrate(fake, baseNow);
    act(() => {
      fake.emitReading({ t: baseNow + 7000, face: true, yaw: 0, pitch: 0, blink: 0.1 });
    });

    expect(screen.getByText("Focused: screen")).toBeInTheDocument();
  });

  it("ignores desk phone from calibration, shows weak scores in debug, and triggers Distracted: phone when moved", async () => {
    const fake = makeFakeAdapter();
    const deskBox = { originX: 50, originY: 300, width: 80, height: 40 };
    const handBox = { originX: 300, originY: 100, width: 80, height: 120 };

    render(<FocusPanel cameraAdapter={fake.adapter} />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByText(/Step 1\/2: Look normally/i);
    await screen.findByText(/Video stays in your browser/i);

    // Wait for ObjectDetector startPhoneLoop promise to settle.
    await act(async () => {
      await Promise.resolve();
    });

    const baseNow = Date.now();
    calibrate(fake, baseNow, { deskDetections: [{ score: 0.72, box: deskBox }] });
    fireEvent.click(screen.getByRole("button", { name: "Show debug" }));

    // Stationary desk phone is ignored.
    act(() => {
      fake.emitPhone([{ score: 0.74, box: deskBox }]);
      fake.emitPhone([{ score: 0.74, box: deskBox }]);
      fake.emitPhone([{ score: 0.74, box: deskBox }]);
      fake.emitReading({ t: baseNow + 7000, face: true, yaw: 0, pitch: 0, blink: 0.1 });
    });
    expect(screen.getByText("Focused: screen")).toBeInTheDocument();
    expect(screen.getByLabelText("Focus debug values")).toHaveTextContent("1 (1 ignored)");

    // Weak detection (0.32) shows in debug phone score without activating.
    act(() => {
      fake.emitPhone([{ score: 0.32, box: handBox }]);
    });
    expect(screen.getByLabelText("Focus debug values")).toHaveTextContent("0.32");
    expect(screen.getByText("Focused: screen")).toBeInTheDocument();

    // Phone moves off desk into view for 3 checks -> triggers Distracted: phone!
    act(() => {
      fake.emitPhone([{ score: 0.78, box: handBox }]);
      fake.emitPhone([{ score: 0.81, box: handBox }]);
      fake.emitPhone([{ score: 0.79, box: handBox }]);
      fake.emitReading({ t: baseNow + 8000, face: true, yaw: 0, pitch: 0, blink: 0.1 });
    });
    expect(screen.getByText("Distracted: phone")).toBeInTheDocument();

    // Teardown closes phone loop & ObjectDetector.
    fireEvent.click(screen.getByRole("button", { name: /Stop & close/i }));
    expect(fake.stopPhoneLoop).toHaveBeenCalledTimes(1);
    expect(fake.closeDetector).toHaveBeenCalledTimes(1);
  });

  it("watchdog switches badge to Unknown if no face reading arrives for 5 s, and debug shows count/age/error", async () => {
    vi.useFakeTimers();
    try {
      const baseNow = 1_700_000_000_000;
      vi.setSystemTime(baseNow);
      const fake = makeFakeAdapter();
      render(<FocusPanel cameraAdapter={fake.adapter} />);

      fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
      await act(async () => {
        await Promise.resolve();
      });

      calibrate(fake, baseNow);
      act(() => {
        fake.emitReading({ t: baseNow + 7000, face: true, yaw: 0, pitch: 0, blink: 0.1 });
      });
      expect(screen.getByText("Focused: screen")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Show debug" }));
      const debug = screen.getByLabelText("Focus debug values");
      expect(debug).toHaveTextContent(/face readings/i);
      expect(debug).toHaveTextContent(/since last reading/i);
      expect(debug).toHaveTextContent(/last error/i);

      // Advance system time by 6 s with NO new face readings -> watchdog must switch to Unknown!
      act(() => {
        vi.setSystemTime(baseNow + 13500);
        vi.advanceTimersByTime(6000);
      });
      expect(screen.getByText("Unknown")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("can disable phone detector to isolate face tracking loop", async () => {
    const fake = makeFakeAdapter();
    render(<FocusPanel cameraAdapter={fake.adapter} />);

    fireEvent.click(screen.getByLabelText("Enable phone detector"));
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await screen.findByText(/Step 1\/2: Look normally/i);

    expect(fake.adapter.createObjectDetector).not.toHaveBeenCalled();
    expect(fake.adapter.startPhoneLoop).not.toHaveBeenCalled();
  });
});
