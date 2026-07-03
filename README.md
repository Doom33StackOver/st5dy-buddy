# Study Buddy Focus Tracker 🧘🎓

An AI-powered study agent and adaptive quiz platform that helps students stay focused while studying. Built as a capstone project for the **Google/Kaggle 5-Day AI Agents Intensive** course.

🚀 **Working Demo URL**: [Insert your deployment link here, e.g. Vercel/GitHub Pages]

---

## 🌟 Key Features & Capstone Rubric Demonstrations

### 1. Tool & API Integrations (Webcam + LLM)
* **Webcam Face Tracking (Edge Compute)**: Uses the **MediaPipe Tasks Vision Face Landmarker** model loaded dynamically via CDN. Computes real-time attention metrics locally in-browser:
  - **Eye Aspect Ratio (EAR)**: Monitors blink rate and eyelid closure to detect drowsiness/fatigue.
  - **Head Pose Estimation (Yaw & Pitch)**: Measures 3D landmark depth differences of symmetric face points (forehead, eyes, nose, chin) to detect looking away.
* **LLM-Powered Quiz Agent**: Dynamically call LLMs to ingest text study notes and generate structured JSON questions with explanations. Supports **Google Gemini 2.5 Flash** (native, no CORS issues) and **Anthropic Claude 3.5 Sonnet**.

### 2. Focus-Aware Reaction Loop (Core Agent Logic)
* **Distraction Threshold**: Focus is computed on a scale of `0-100` combining EAR, face presence, and head pose.
* **Intervention Loop**: If the student's focus score drops below `40` for **20 consecutive seconds**:
  - The app automatically pauses the session timer.
  - Triggers a distraction breathing/stretch modal.
  - Offers a choice to resume or inject an **easy review question** to help rebuild focus momentum.

### 3. Persistent Memory & Subject Analytics
* **Cross-Session Memory**: Saves session data (topic, average focus, quiz accuracy, timestamps, lowest-focus question) to `localStorage`.
* **Subject Comparative Analysis**: If the user has studied at least two different topics, the agent cross-analyzes their metrics to provide high-level insights (e.g., *"You focus 22% better on Math than History. Consider breaking down History sessions into shorter intervals..."*).

### 4. Security, Privacy & Input Guardrails
* **100% Client-Side Privacy**: No video or face landmarks are ever uploaded to a server. Biometric tracking runs entirely local.
* **API Key Safety**: API keys are entered by the user in the Settings Modal and stored locally in the browser's `localStorage` (never hardcoded, never sent to external servers).
* **Input Validation**: Form validation blocks starting sessions with blank notes or missing fields.
* **Webcam Fallback**: Gracefully catches camera denial or hardware block, letting the user study via manual distraction simulation for testing.

---

## 💻 How to Run Locally

### 1. Start the local server
Run a static HTTP server in the root project folder.
```bash
# If using Node.js:
npx http-server . -p 8080
```

### 2. Access the Application
👉 **CRITICAL:** You must access the application using:
* **`http://localhost:8080`** or **`http://127.0.0.1:8080`**

Modern web browsers restrict webcam access (`navigator.mediaDevices.getUserMedia`) to **Secure Contexts**. If you access the application via a network IP address (e.g., `http://10.x.x.x:8080`), camera access will be blocked by the browser.

---

## 🚀 Deployment Instructions

### Deploying to Vercel (Recommended)
1. Install Vercel CLI: `npm install -g vercel`
2. Run `vercel` in the project root directory.
3. Follow the CLI prompts to deploy the static files in seconds.

### Deploying to GitHub Pages
1. Push your repository to GitHub.
2. In your repository Settings, go to **Pages**.
3. Under **Build and deployment**, select **Deploy from a branch** and choose `master` (or `main`) root.
4. Save, and GitHub will deploy your app.
