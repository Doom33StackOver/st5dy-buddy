// Focus Tracker Module using MediaPipe Face Landmarker

export class FocusTracker {
  constructor() {
    this.faceLandmarker = null;
    this.videoElement = null;
    this.stream = null;
    this.intervalId = null;
    this.onFocusUpdateCallback = null;
    this.isInitialized = false;
    this.pitchBaseline = -10; // Default baseline pitch in degrees
    this.scoreHistory = [];
    this.historyLimit = 3; // For moving average smoothing
  }

  // Set callback for focus updates
  onFocusUpdate(callback) {
    this.onFocusUpdateCallback = callback;
  }

  // Initialize MediaPipe Face Landmarker
  async initialize() {
    if (this.isInitialized) return;

    try {
      // Dynamic ESM import from CDN
      const { FaceLandmarker, FilesetResolver } = await import(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/+esm"
      );

      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm"
      );

      this.faceLandmarker = await FaceLandmarker.createFromOptions(
        vision,
        {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numFaces: 1
        }
      );

      this.isInitialized = true;
      console.log("MediaPipe Face Landmarker initialized successfully with runningMode: VIDEO.");
    } catch (err) {
      console.error("Failed to initialize MediaPipe Face Landmarker:", err);
      throw err;
    }
  }

  // Start the webcam stream and tracking interval
  async start(videoElement) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Webcam access is blocked. Ensure you are accessing the page via http://localhost:8080 or https:// (Secure Context).");
    }

    await this.initialize();

    this.videoElement = videoElement || document.createElement('video');
    this.videoElement.setAttribute('autoplay', '');
    this.videoElement.setAttribute('playsinline', '');
    this.videoElement.setAttribute('muted', '');
    
    // Style video to fill its container while remaining active for processing
    this.videoElement.style.width = '100%';
    this.videoElement.style.height = '100%';
    this.videoElement.style.objectFit = 'cover';
    this.videoElement.style.borderRadius = '12px';
    this.videoElement.style.pointerEvents = 'none';
    this.videoElement.style.display = 'block';

    // Request camera permission and start streaming
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false
      });
      this.videoElement.srcObject = this.stream;
      
      // Wait for video to be ready and eliminate metadata load race condition
      if (this.videoElement.readyState >= 1) { // HAVE_METADATA
        await this.videoElement.play();
      } else {
        await new Promise((resolve) => {
          this.videoElement.onloadedmetadata = async () => {
            await this.videoElement.play();
            resolve();
          };
        });
      }

      // Start the 1-second interval loop
      this.intervalId = setInterval(() => this.processFrame(), 1000);
      console.log("Focus tracking started.");
    } catch (err) {
      console.error("Error starting camera or tracking:", err);
      throw err;
    }
  }

  // Stop the webcam stream and tracking interval
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
    }
    this.scoreHistory = [];
    console.log("Focus tracking stopped.");
  }

  // Process a single video frame
  processFrame() {
    if (!this.faceLandmarker || !this.videoElement) return;

    if (this.videoElement.paused || this.videoElement.ended) {
      this.videoElement.play().catch(err => console.warn("Video playback was paused, trying to resume:", err));
      return;
    }

    if (this.videoElement.readyState < 2) return; // HAVE_CURRENT_DATA

    try {
      const timestamp = performance.now();
      const result = this.faceLandmarker.detectForVideo(this.videoElement, timestamp);

      if (result && result.faceLandmarks && result.faceLandmarks.length > 0) {
        const landmarks = result.faceLandmarks[0];

        // 1. Calculate Eye Aspect Ratio (EAR)
        const leftEyeIndices = [362, 385, 387, 263, 373, 380];
        const rightEyeIndices = [33, 160, 158, 133, 153, 144];

        const leftEAR = this.calculateEAR(landmarks, leftEyeIndices);
        const rightEAR = this.calculateEAR(landmarks, rightEyeIndices);
        const avgEAR = (leftEAR + rightEAR) / 2;

        // Normalizing EAR (typical open is 0.23-0.38, closed is < 0.16)
        const earMin = 0.16;
        const earMax = 0.24;
        const eyeFactor = Math.max(0, Math.min(1, (avgEAR - earMin) / (earMax - earMin)));

        // 2. Calculate Head Yaw & Pitch
        const rightEyeCorner = landmarks[33];
        const leftEyeCorner = landmarks[263];
        const noseTip = landmarks[1];
        const forehead = landmarks[10];
        const chin = landmarks[152];

        // Yaw estimation (left/right)
        const eyeDistance = this.calculateDistance3D(rightEyeCorner, leftEyeCorner);
        const yawRatio = (leftEyeCorner.z - rightEyeCorner.z) / eyeDistance;
        const yawDeg = Math.asin(Math.max(-1, Math.min(1, yawRatio))) * (180 / Math.PI);

        // Pitch estimation (up/down)
        const faceLength = this.calculateDistance3D(forehead, chin);
        const pitchRatio = (forehead.z - chin.z) / faceLength;
        const pitchDeg = Math.asin(Math.max(-1, Math.min(1, pitchRatio))) * (180 / Math.PI);

        // Determine factors based on deviations
        const yawDev = Math.abs(yawDeg);
        const pitchDev = Math.abs(pitchDeg - this.pitchBaseline);

        // Allow up to 18 degrees yaw deviation, scale down to 0 at 32 degrees
        const yawFactor = Math.max(0, Math.min(1, (32 - yawDev) / 14));
        
        // Allow up to 15 degrees pitch deviation, scale down to 0 at 28 degrees
        const pitchFactor = Math.max(0, Math.min(1, (28 - pitchDev) / 13));

        const poseFactor = yawFactor * pitchFactor;

        // 3. Combine signals to calculate raw focus score
        const rawScore = (0.35 * eyeFactor + 0.65 * poseFactor) * 100;

        // 4. Smooth using moving average
        this.scoreHistory.push(rawScore);
        if (this.scoreHistory.length > this.historyLimit) {
          this.scoreHistory.shift();
        }
        const smoothScore = Math.round(
          this.scoreHistory.reduce((sum, val) => sum + val, 0) / this.scoreHistory.length
        );

        if (this.onFocusUpdateCallback) {
          this.onFocusUpdateCallback(smoothScore, {
            ear: avgEAR.toFixed(3),
            yaw: yawDeg.toFixed(1),
            pitch: pitchDeg.toFixed(1),
            facePresent: true
          });
        }
      } else {
        // No face present
        this.scoreHistory.push(0);
        if (this.scoreHistory.length > this.historyLimit) {
          this.scoreHistory.shift();
        }
        const smoothScore = Math.round(
          this.scoreHistory.reduce((sum, val) => sum + val, 0) / this.scoreHistory.length
        );

        if (this.onFocusUpdateCallback) {
          this.onFocusUpdateCallback(smoothScore, {
            ear: "0.000",
            yaw: "0.0",
            pitch: "0.0",
            facePresent: false
          });
        }
      }
    } catch (err) {
      console.error("Error processing frame for focus tracking:", err);
    }
  }

  // Helper: 3D Euclidean distance
  calculateDistance3D(p1, p2) {
    return Math.sqrt(
      Math.pow(p1.x - p2.x, 2) +
      Math.pow(p1.y - p2.y, 2) +
      Math.pow(p1.z - p2.z, 2)
    );
  }

  // Helper: Eye Aspect Ratio
  calculateEAR(landmarks, indices) {
    const p1 = landmarks[indices[0]];
    const p2 = landmarks[indices[1]];
    const p3 = landmarks[indices[2]];
    const p4 = landmarks[indices[3]];
    const p5 = landmarks[indices[4]];
    const p6 = landmarks[indices[5]];

    const vertical1 = this.calculateDistance3D(p2, p6);
    const vertical2 = this.calculateDistance3D(p3, p5);
    const horizontal = this.calculateDistance3D(p1, p4);

    if (horizontal === 0) return 0;
    return (vertical1 + vertical2) / (2.0 * horizontal);
  }
}
