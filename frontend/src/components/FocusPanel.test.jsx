import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FocusPanel from "./FocusPanel.jsx";

function makeFakeAdapter({ onStartError = null } = {}) {
  let readingCb = null;
  const stopLoop = vi.fn();
  const stopCameraStream = vi.fn();
  const close = vi.fn();

  return {
    emitReading(reading) {
      readingCb?.(reading);
    },
    stopLoop,
    stopCameraStream,
    close,
    adapter: {
      startCameraStream: vi.fn(async () => {
        if (onStartError) throw onStartError;
        return { getTracks: () => [{ stop: vi.fn() }] };
      }),
      createFaceLandmarker: vi.fn(async () => ({ close })),
      startSamplingLoop: vi.fn(({ onReading }) => {
        readingCb = onReading;
        return stopLoop;
      }),
      stopCameraStream,
    },
  };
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
    // Step 1: 3 s looking at screen.
    act(() => {
      fake.emitReading({ t: baseNow + 200, face: true, yaw: 0, pitch: 0, blink: 0.1 });
      fake.emitReading({ t: baseNow + 1000, face: true, yaw: 1, pitch: 0, blink: 0.1 });
      fake.emitReading({ t: baseNow + 3100, face: true, yaw: -1, pitch: 0, blink: 0.1 });
    });
    expect(screen.getByText(/Step 2\/2: Look down/i)).toBeInTheDocument();

    // Step 2: 3 s looking down (pitch 22 deg).
    act(() => {
      fake.emitReading({ t: baseNow + 3300, face: true, yaw: 0, pitch: 22, blink: 0.2 });
      fake.emitReading({ t: baseNow + 4300, face: true, yaw: 0, pitch: 23, blink: 0.2 });
      fake.emitReading({ t: baseNow + 6200, face: true, yaw: 0, pitch: 21, blink: 0.2 });
    });

    // Calibrated -> preview auto-hidden with toggle to show it.
    expect(screen.getByRole("button", { name: "Show preview" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recalibrate" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm studying" })).toBeInTheDocument();

    // Open debug panel and emit writing readings across 3 minutes -> "Still writing?" appears on screen.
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

    // Closing stops loop, camera stream, and landmarker.
    fireEvent.click(screen.getByRole("button", { name: /Stop & close/i }));
    expect(fake.stopLoop).toHaveBeenCalledTimes(1);
    expect(fake.stopCameraStream).toHaveBeenCalled();
    expect(fake.close).toHaveBeenCalledTimes(1);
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
});
