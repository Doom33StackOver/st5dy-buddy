// Study Buddy Focus Tracker - Core Application Coordinator
import { FocusTracker } from './focusTracker.js';
import { QuizAgent } from './quizAgent.js';

// Instances
const tracker = new FocusTracker();
const agent = new QuizAgent();

// Application State Variables
let isSessionActive = false;
let isCameraEnabled = false;
let sessionSeconds = 0;
let timerIntervalId = null;

// Study Session Tracking Variables
let currentTopic = '';
let totalTicks = 0;
let focusScoreSum = 0;
let distractedTicks = 0;
const DISTRACTION_THRESHOLD = 40;
const DISTRACTION_LIMIT_SEC = 20;

// Quiz pool state
let currentQuestionsList = [];
let currentQuestionIndex = 0;
let correctAnswersCount = 0;
let isEasyQuestionOverride = false;
let isCurrentQuestionReview = false; // BUG FIX #2

// Metrics per question
let currentQuestionFocusScores = [];
const quizSessionsStats = [];

// Simulation state
let isSimulatedDistraction = false;
let simulationIntervalId = null; // BUG FIX #1

// DOM Elements
const navHome = document.getElementById('nav-home');
const navAnalytics = document.getElementById('nav-analytics');

const setupPanel = document.getElementById('setup-panel');
const sessionDashboard = document.getElementById('session-dashboard');
const summaryPanel = document.getElementById('summary-panel');
const historyPanel = document.getElementById('history-panel');

const setupForm = document.getElementById('setup-form');
const studyTopicInput = document.getElementById('study-topic');
const studyNotesInput = document.getElementById('study-notes');
const startSessionBtn = document.getElementById('start-session-submit-btn');

const activeTopicName = document.getElementById('active-topic-name');
const activeSessionTimer = document.getElementById('active-session-timer');
const distractionTimerLabel = document.getElementById('distraction-timer-label');
const finishSessionBtn = document.getElementById('finish-session-btn');
const focusStatusBadge = document.getElementById('focus-status');

const webcamVideo = document.getElementById('webcam-video');
const webcamPlaceholder = document.getElementById('webcam-placeholder');
const webcamScanning = document.getElementById('webcam-scanning');
const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const simulateDistractionBtn = document.getElementById('simulate-distraction-btn');

const debugOverlay = document.getElementById('debug-overlay');
const debugFocusScore = document.getElementById('debug-focus-score');
const debugFacePresent = document.getElementById('debug-face-present');
const debugEar = document.getElementById('debug-ear');
const debugYaw = document.getElementById('debug-yaw');
const debugPitch = document.getElementById('debug-pitch');

const quizQuestion = document.getElementById('quiz-question');
const quizOptionsContainer = document.getElementById('quiz-options');
const quizFeedback = document.getElementById('quiz-feedback');

const settingsDialog = document.getElementById('settings-dialog');
const openSettingsBtn = document.getElementById('open-settings-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const settingsForm = document.getElementById('settings-form');
const providerSelect = document.getElementById('provider-select');
const geminiKeyInput = document.getElementById('gemini-key');
const anthropicKeyInput = document.getElementById('anthropic-key');
const geminiKeyContainer = document.getElementById('gemini-key-container');
const anthropicKeyContainer = document.getElementById('anthropic-key-container');

const distractionDialog = document.getElementById('distraction-dialog');
const resumeQuizNormalBtn = document.getElementById('resume-quiz-normal-btn');
const resumeQuizEasyBtn = document.getElementById('resume-quiz-easy-btn');

const summaryAvgFocus = document.getElementById('summary-avg-focus');
const summaryFocusFeedback = document.getElementById('summary-focus-feedback');
const summaryAccuracy = document.getElementById('summary-accuracy');
const summaryScoreFeedback = document.getElementById('summary-score-feedback');
const summaryLowestFocusQ = document.getElementById('summary-lowest-focus-q');
const summaryReviewSuggestion = document.getElementById('summary-review-suggestion');
const summaryBackHome = document.getElementById('summary-back-home');
const summaryCheckHistory = document.getElementById('summary-check-history');

const clearHistoryBtn = document.getElementById('clear-history-btn');
const historyEmpty = document.getElementById('history-empty');
const historyStats = document.getElementById('history-stats');
const historyOverallSessions = document.getElementById('history-overall-sessions');
const historyOverallFocus = document.getElementById('history-overall-focus');
const historyOverallAccuracy = document.getElementById('history-overall-accuracy');
const historyComparisonText = document.getElementById('history-comparison-text');
const historyTableBody = document.getElementById('history-table-body');
const historyBackHome = document.getElementById('history-back-home');

// Live score display element
const liveScoreDisplay = document.getElementById('live-score-display');
const liveScoreValue = document.getElementById('live-score-value');
const liveScoreRing = document.getElementById('live-score-ring');

// Quiz progress bar
const quizProgressBar = document.getElementById('quiz-progress-bar');
const quizProgressFill = document.getElementById('quiz-progress-fill');

// PDF Upload Elements
const pdfFileInput = document.getElementById('pdf-file-input');
const pdfDropzone = document.getElementById('pdf-dropzone');
const pdfStatusText = document.getElementById('pdf-status-text');

// --- INITIALIZATION ---
window.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

// --- SETTINGS MANAGEMENT ---
function loadSettings() {
  const provider = localStorage.getItem('study_buddy_provider') || 'gemini';
  providerSelect.value = provider;
  geminiKeyInput.value = localStorage.getItem('study_buddy_gemini_key') || '';
  anthropicKeyInput.value = localStorage.getItem('study_buddy_anthropic_key') || '';
  toggleProviderContainers(provider);
}

function toggleProviderContainers(provider) {
  geminiKeyContainer.style.display = provider === 'gemini' ? 'block' : 'none';
  anthropicKeyContainer.style.display = provider === 'anthropic' ? 'block' : 'none';
}

function setupEventListeners() {
  navHome.addEventListener('click', (e) => {
    e.preventDefault();
    if (isSessionActive) {
      if (!confirm('Exit active session? Progress will not be saved.')) return;
      exitActiveSession();
    }
    showPanel(setupPanel);
  });

  navAnalytics.addEventListener('click', (e) => {
    e.preventDefault();
    if (isSessionActive) {
      if (!confirm('Exit active session? Progress will not be saved.')) return;
      exitActiveSession();
    }
    renderAnalytics();
    showPanel(historyPanel);
  });

  openSettingsBtn.addEventListener('click', () => { loadSettings(); settingsDialog.showModal(); });
  closeSettingsBtn.addEventListener('click', () => settingsDialog.close());
  providerSelect.addEventListener('change', (e) => toggleProviderContainers(e.target.value));

  settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    localStorage.setItem('study_buddy_provider', providerSelect.value);
    localStorage.setItem('study_buddy_gemini_key', geminiKeyInput.value.trim());
    localStorage.setItem('study_buddy_anthropic_key', anthropicKeyInput.value.trim());
    settingsDialog.close();
    alert('Settings saved successfully!');
  });

  setupForm.addEventListener('submit', handleStartSession);
  toggleCameraBtn.addEventListener('click', handleToggleCamera);
  simulateDistractionBtn.addEventListener('click', handleToggleSimulation);
  finishSessionBtn.addEventListener('click', () => endStudySession(true));

  resumeQuizNormalBtn.addEventListener('click', () => {
    distractionDialog.close();
    resumeSessionTimer();
  });
  resumeQuizEasyBtn.addEventListener('click', () => {
    distractionDialog.close();
    isEasyQuestionOverride = true;
    resumeSessionTimer();
    loadNextQuestion();
  });

  summaryBackHome.addEventListener('click', () => showPanel(setupPanel));
  summaryCheckHistory.addEventListener('click', () => { renderAnalytics(); showPanel(historyPanel); });
  historyBackHome.addEventListener('click', () => showPanel(setupPanel));
  clearHistoryBtn.addEventListener('click', () => {
    if (confirm('Delete all historical study session data? This cannot be undone.')) {
      agent.clearHistory();
      renderAnalytics();
    }
  });

  // PDF Upload Event Listeners (Safe guard)
  if (pdfFileInput && pdfDropzone && pdfStatusText) {
    pdfFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) handlePdfUpload(file);
    });

    // Drag and drop styles & drop handling
    pdfDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      pdfDropzone.classList.add('dragover');
    });

    pdfDropzone.addEventListener('dragleave', () => {
      pdfDropzone.classList.remove('dragover');
    });

    pdfDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      pdfDropzone.classList.remove('dragover');
      const file = e.dataTransfer.files[0];
      if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
        handlePdfUpload(file);
      } else {
        alert('Please upload a valid PDF study document.');
      }
    });
  } else {
    console.error("PDF upload elements were not found in the DOM.");
  }
}

function showPanel(panel) {
  [setupPanel, sessionDashboard, summaryPanel, historyPanel].forEach(p => {
    p.style.display = 'none';
    p.classList.remove('fade-in');
  });
  panel.style.display = panel === sessionDashboard ? 'grid' : 'block';
  // Trigger reflow for fade-in animation
  void panel.offsetWidth;
  panel.classList.add('fade-in');
}

// --- UNIFIED FOCUS SCORE PROCESSING ---
function processFocusScore(currentScore, debugData) {
  // Update Debug Overlay UI
  debugFocusScore.textContent = currentScore;
  debugFacePresent.textContent = debugData.facePresent ? 'YES' : 'NO';
  debugEar.textContent = debugData.ear;
  debugYaw.textContent = debugData.yaw;
  debugPitch.textContent = debugData.pitch;

  // Update live score ring
  if (liveScoreValue) liveScoreValue.textContent = currentScore;
  if (liveScoreRing) {
    if (currentScore >= 70) {
      liveScoreRing.style.borderColor = 'var(--success)';
      liveScoreRing.style.boxShadow = '0 0 20px rgba(16, 185, 129, 0.3)';
    } else if (currentScore >= 40) {
      liveScoreRing.style.borderColor = 'var(--warning)';
      liveScoreRing.style.boxShadow = '0 0 20px rgba(245, 158, 11, 0.3)';
    } else {
      liveScoreRing.style.borderColor = 'var(--danger)';
      liveScoreRing.style.boxShadow = '0 0 20px rgba(239, 68, 68, 0.3)';
    }
  }

  if (currentScore < 50) {
    debugFocusScore.style.color = 'var(--danger)';
    focusStatusBadge.textContent = 'Distracted';
    focusStatusBadge.className = 'status-badge status-distracted';
  } else {
    debugFocusScore.style.color = 'var(--success)';
    focusStatusBadge.textContent = 'Active';
    focusStatusBadge.className = 'status-badge status-active';
  }

  if (!isSessionActive) return;

  totalTicks++;
  focusScoreSum += currentScore;
  currentQuestionFocusScores.push(currentScore);

  // Focus-aware reaction loop
  if (currentScore < DISTRACTION_THRESHOLD) {
    distractedTicks++;
    distractionTimerLabel.textContent = `${distractedTicks} / ${DISTRACTION_LIMIT_SEC}s`;
    distractionTimerLabel.style.color = 'var(--danger)';
    if (distractedTicks >= DISTRACTION_LIMIT_SEC) {
      triggerDistractionIntervention();
    }
  } else {
    distractedTicks = 0;
    distractionTimerLabel.textContent = `0 / ${DISTRACTION_LIMIT_SEC}s`;
    distractionTimerLabel.style.color = 'var(--text-secondary)';
  }
}

// Camera-based focus updates
tracker.onFocusUpdate((score, debugData) => {
  if (isSimulatedDistraction && !isCameraEnabled) return; // Simulation handles its own loop
  processFocusScore(score, debugData);
});

// --- REACTION LOOP INTERVENTION ---
function triggerDistractionIntervention() {
  distractedTicks = 0;
  distractionTimerLabel.textContent = `0 / ${DISTRACTION_LIMIT_SEC}s`;
  pauseSessionTimer();
  distractionDialog.showModal();
}

// --- SESSION CONTROL ---
async function handleStartSession(e) {
  e.preventDefault();
  const topic = studyTopicInput.value.trim();
  const notes = studyNotesInput.value.trim();

  if (!topic || !notes) {
    alert('Please fill in both the Topic and Study Notes.');
    return;
  }
  if (!agent.isApiConfigured()) {
    alert('Please configure your AI Model API Key first in Settings.');
    settingsDialog.showModal();
    return;
  }

  startSessionBtn.textContent = 'Generating Quiz...';
  startSessionBtn.disabled = true;

  try {
    const quizData = await agent.generateQuiz(topic, notes);
    if (!quizData || !quizData.standard || quizData.standard.length === 0) {
      throw new Error('Failed to parse valid quiz questions from the AI model response.');
    }

    // Initialize session state
    currentTopic = topic;
    isSessionActive = true;
    totalTicks = 0;
    focusScoreSum = 0;
    distractedTicks = 0;
    correctAnswersCount = 0;
    currentQuestionIndex = 0;
    isEasyQuestionOverride = false;
    isCurrentQuestionReview = false;
    quizSessionsStats.length = 0;
    currentQuestionsList = quizData;

    activeTopicName.textContent = topic;
    distractionTimerLabel.textContent = `0 / ${DISTRACTION_LIMIT_SEC}s`;

    showPanel(sessionDashboard);
    loadNextQuestion();

    // BUG FIX #4: Start timer BEFORE camera init
    startSessionTimer();

    if (!isCameraEnabled) {
      await enableCameraStream();
    }
  } catch (err) {
    console.error('Session generation error:', err);
    alert(`Failed to start session: ${err.message}`);
  } finally {
    startSessionBtn.textContent = 'Start Session & Generate Quiz';
    startSessionBtn.disabled = false;
  }
}

async function enableCameraStream() {
  toggleCameraBtn.textContent = 'Initializing Camera...';
  toggleCameraBtn.style.pointerEvents = 'none';
  try {
    await tracker.start(webcamVideo);
    webcamVideo.style.display = 'block';
    webcamPlaceholder.style.display = 'none';
    webcamScanning.style.display = 'flex';
    debugOverlay.style.display = 'flex';
    toggleCameraBtn.textContent = 'Disable Camera';
    toggleCameraBtn.style.pointerEvents = 'auto';
    isCameraEnabled = true;
  } catch (err) {
    console.error('Error starting focus tracker camera:', err);
    alert('Webcam unavailable: ' + err.message + '\n\nUse "Simulate Distraction" to test the reaction loop.');
    toggleCameraBtn.textContent = 'Enable Camera';
    toggleCameraBtn.style.pointerEvents = 'auto';
  }
}

function handleToggleCamera() {
  if (!isCameraEnabled) {
    enableCameraStream();
  } else {
    tracker.stop();
    webcamVideo.style.display = 'none';
    webcamPlaceholder.style.display = 'flex';
    webcamScanning.style.display = 'none';
    debugOverlay.style.display = 'none';
    toggleCameraBtn.textContent = 'Enable Camera';
    isCameraEnabled = false;
    debugFocusScore.textContent = '--';
    debugFacePresent.textContent = '--';
    debugEar.textContent = '--';
    debugYaw.textContent = '--';
    debugPitch.textContent = '--';
  }
}

// BUG FIX #1: Simulation works independently of camera
function handleToggleSimulation() {
  if (isCameraEnabled) {
    alert('Please disable the camera first to simulate manually.');
    return;
  }
  isSimulatedDistraction = !isSimulatedDistraction;
  if (isSimulatedDistraction) {
    simulateDistractionBtn.textContent = 'Stop Simulation';
    simulateDistractionBtn.style.background = 'rgba(239, 68, 68, 0.15)';
    simulateDistractionBtn.style.borderColor = 'var(--danger)';
    // Show the debug overlay with simulated values
    debugOverlay.style.display = 'flex';
    // Start a standalone 1-second interval that feeds simulated low scores
    simulationIntervalId = setInterval(() => {
      processFocusScore(15, { ear: '0.120', yaw: '28.5', pitch: '-8.0', facePresent: true });
    }, 1000);
  } else {
    simulateDistractionBtn.textContent = 'Simulate Distraction';
    simulateDistractionBtn.style.background = 'var(--bg-secondary)';
    simulateDistractionBtn.style.borderColor = 'var(--border-glass)';
    if (simulationIntervalId) {
      clearInterval(simulationIntervalId);
      simulationIntervalId = null;
    }
    debugOverlay.style.display = 'none';
    // Reset focus state display
    focusStatusBadge.textContent = 'Active';
    focusStatusBadge.className = 'status-badge status-active';
    if (liveScoreValue) liveScoreValue.textContent = '--';
    if (liveScoreRing) {
      liveScoreRing.style.borderColor = 'var(--accent-primary)';
      liveScoreRing.style.boxShadow = '0 0 15px rgba(99, 102, 241, 0.2)';
    }
  }
}

// --- TIMER CONTROLS ---
function startSessionTimer() {
  sessionSeconds = 0;
  activeSessionTimer.textContent = '00:00';
  timerIntervalId = setInterval(() => {
    sessionSeconds++;
    const mins = String(Math.floor(sessionSeconds / 60)).padStart(2, '0');
    const secs = String(sessionSeconds % 60).padStart(2, '0');
    activeSessionTimer.textContent = `${mins}:${secs}`;
  }, 1000);
}

function pauseSessionTimer() {
  if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
}

function resumeSessionTimer() {
  if (timerIntervalId) return;
  timerIntervalId = setInterval(() => {
    sessionSeconds++;
    const mins = String(Math.floor(sessionSeconds / 60)).padStart(2, '0');
    const secs = String(sessionSeconds % 60).padStart(2, '0');
    activeSessionTimer.textContent = `${mins}:${secs}`;
  }, 1000);
}

function stopSessionTimer() {
  if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
}

function exitActiveSession() {
  isSessionActive = false;
  stopSessionTimer();
  if (simulationIntervalId) { clearInterval(simulationIntervalId); simulationIntervalId = null; }
  isSimulatedDistraction = false;
}

// --- ADAPTIVE QUIZ FLOW ---
function updateQuizProgress() {
  if (!quizProgressFill || !currentQuestionsList.standard) return;
  const total = currentQuestionsList.standard.length;
  const pct = total > 0 ? Math.round((currentQuestionIndex / total) * 100) : 0;
  quizProgressFill.style.width = `${pct}%`;
}

function loadNextQuestion() {
  quizFeedback.style.display = 'none';
  quizOptionsContainer.innerHTML = '';
  currentQuestionFocusScores = []; // Fresh array for this question

  let questionObj = null;

  if (isEasyQuestionOverride) {
    const easyPool = currentQuestionsList.easy;
    const randomIdx = Math.floor(Math.random() * easyPool.length);
    questionObj = easyPool[randomIdx];
    isEasyQuestionOverride = false;
    isCurrentQuestionReview = true; // BUG FIX #2
    quizQuestion.innerHTML = `<span style="color: var(--warning); font-size: 0.85rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 0.5rem;">☕ Review Question</span>${questionObj.question}`;
  } else {
    const standardPool = currentQuestionsList.standard;
    if (currentQuestionIndex >= standardPool.length) {
      endStudySession(true);
      return;
    }
    questionObj = standardPool[currentQuestionIndex];
    isCurrentQuestionReview = false; // BUG FIX #2
    quizQuestion.innerHTML = `<span style="color: var(--accent-primary); font-size: 0.85rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 0.5rem;">Question ${currentQuestionIndex + 1} of ${standardPool.length}</span>${questionObj.question}`;
  }

  updateQuizProgress();

  // BUG FIX #3: sessionLogItem.focusScores points to the SAME array as currentQuestionFocusScores
  const sessionLogItem = { question: questionObj.question, focusScores: currentQuestionFocusScores };
  quizSessionsStats.push(sessionLogItem);

  questionObj.options.forEach((option, index) => {
    const btn = document.createElement('div');
    btn.className = 'quiz-option';
    btn.textContent = option;
    btn.addEventListener('click', () => handleQuizAnswer(index, questionObj, sessionLogItem));
    quizOptionsContainer.appendChild(btn);
  });
}

function handleQuizAnswer(selectedIndex, questionObj, logItem) {
  const options = quizOptionsContainer.querySelectorAll('.quiz-option');
  options.forEach(opt => opt.style.pointerEvents = 'none');

  options.forEach((opt, idx) => {
    if (idx === questionObj.correct) {
      opt.style.borderColor = 'var(--success)';
      opt.style.background = 'rgba(16, 185, 129, 0.1)';
    } else if (idx === selectedIndex) {
      opt.style.borderColor = 'var(--danger)';
      opt.style.background = 'rgba(239, 68, 68, 0.1)';
    }
  });

  const sum = logItem.focusScores.reduce((a, b) => a + b, 0);
  const count = logItem.focusScores.length;
  logItem.avgFocus = count > 0 ? Math.round(sum / count) : 100;

  const isCorrect = selectedIndex === questionObj.correct;
  if (isCorrect) {
    correctAnswersCount++;
    quizFeedback.textContent = `✓ Correct! ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
    quizFeedback.style.color = 'var(--success)';
    quizFeedback.style.border = '1px solid rgba(16, 185, 129, 0.3)';
  } else {
    quizFeedback.textContent = `✗ Incorrect. ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
    quizFeedback.style.color = 'var(--danger)';
    quizFeedback.style.border = '1px solid rgba(239, 68, 68, 0.3)';
  }
  quizFeedback.style.display = 'block';

  // BUG FIX #2: Use boolean instead of textContent check
  if (!isCurrentQuestionReview) {
    currentQuestionIndex++;
  }

  setTimeout(() => loadNextQuestion(), 4000);
}

// --- END STUDY SESSION & SUMMARIZE ---
function endStudySession(saveProgress = true) {
  if (!isSessionActive) return;
  isSessionActive = false;
  stopSessionTimer();
  if (simulationIntervalId) { clearInterval(simulationIntervalId); simulationIntervalId = null; }
  isSimulatedDistraction = false;

  const avgFocus = totalTicks > 0 ? Math.round(focusScoreSum / totalTicks) : 100;
  const questionsCount = quizSessionsStats.length;
  const accuracy = questionsCount > 0 ? Math.round((correctAnswersCount / questionsCount) * 100) : 0;

  let lowestFocusQ = null;
  let lowestScore = 101;
  quizSessionsStats.forEach(q => {
    if (q.avgFocus !== undefined && q.avgFocus < lowestScore) {
      lowestScore = q.avgFocus;
      lowestFocusQ = q.question;
    }
  });

  if (saveProgress && questionsCount > 0) {
    agent.saveHistory({
      topic: currentTopic,
      avgFocusScore: avgFocus,
      questionsAnswered: questionsCount,
      correctAnswers: correctAnswersCount,
      timestamp: new Date().toISOString(),
      lowestFocusQuestion: lowestFocusQ || 'None'
    });
  }

  summaryAvgFocus.textContent = `${avgFocus}%`;
  summaryAccuracy.textContent = `${accuracy}%`;

  if (avgFocus > 80) {
    summaryFocusFeedback.textContent = 'Superb attention! You stayed highly focused throughout.';
    summaryFocusFeedback.style.color = 'var(--success)';
  } else if (avgFocus >= 50) {
    summaryFocusFeedback.textContent = 'Decent focus with some drift. Try shorter study blocks!';
    summaryFocusFeedback.style.color = 'var(--warning)';
  } else {
    summaryFocusFeedback.textContent = 'High distraction detected. Consider a quieter workspace.';
    summaryFocusFeedback.style.color = 'var(--danger)';
  }

  summaryScoreFeedback.textContent = `Correct: ${correctAnswersCount} / ${questionsCount}`;
  summaryLowestFocusQ.textContent = lowestFocusQ ? `"${lowestFocusQ}" (Avg focus: ${lowestScore}%)` : 'None';

  if (avgFocus < 60) {
    summaryReviewSuggestion.textContent = 'Take a 5-min break and re-read the notes before retesting.';
  } else if (accuracy < 70) {
    summaryReviewSuggestion.textContent = 'Good focus, but some concepts need review. Revisit the flagged topic above.';
  } else {
    summaryReviewSuggestion.textContent = 'Outstanding! High focus and solid understanding demonstrated.';
  }

  showPanel(summaryPanel);
}

// --- ANALYTICS HISTORY RENDERING ---
function renderAnalytics() {
  const stats = agent.getHistoryAnalytics();
  if (!stats) {
    historyEmpty.style.display = 'block';
    historyStats.style.display = 'none';
    return;
  }
  historyEmpty.style.display = 'none';
  historyStats.style.display = 'block';

  historyOverallSessions.textContent = stats.sessionsCount;
  historyOverallFocus.textContent = `${stats.overallAvgFocus}%`;
  historyOverallAccuracy.textContent = `${stats.overallAccuracy}%`;

  if (stats.topics.length >= 2) {
    const best = stats.bestTopic;
    const worst = stats.worstTopic;
    if (best.topic !== worst.topic) {
      historyComparisonText.textContent = `🧠 You focus ${best.avgFocus - worst.avgFocus}% better on ${best.topic} (${best.avgFocus}%) compared to ${worst.topic} (${worst.avgFocus}%). Try shorter study blocks for ${worst.topic}.`;
    } else {
      historyComparisonText.textContent = 'Consistent attention across subjects. Keep recording sessions for more insights!';
    }
  } else {
    historyComparisonText.textContent = 'Study at least two different topics to unlock cross-subject focus comparison.';
  }

  historyTableBody.innerHTML = '';
  stats.topics.forEach(row => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="padding: 1rem; font-weight: 500;">${row.topic}</td>
      <td style="padding: 1rem; color: var(--success); font-weight: 600;">${row.avgFocus}%</td>
      <td style="padding: 1rem; color: var(--accent-secondary); font-weight: 600;">${row.accuracy}%</td>
      <td style="padding: 1rem; color: var(--text-secondary);">${row.questionsCount}</td>
    `;
    historyTableBody.appendChild(tr);
  });
}

// --- PDF INGESTION & TEXT EXTRACTION ---
async function handlePdfUpload(file) {
  if (!file) return;

  if (pdfStatusText) pdfStatusText.textContent = `Reading "${file.name}"...`;
  if (pdfDropzone) pdfDropzone.style.pointerEvents = 'none';

  const reader = new FileReader();
  reader.onload = async (e) => {
    const arrayBuffer = e.target.result;
    try {
      const text = await extractTextFromPdf(arrayBuffer, (pageNumber, totalPages) => {
        if (pdfStatusText) pdfStatusText.textContent = `Parsing page ${pageNumber} of ${totalPages}...`;
      });
      
      if (!text || text.trim().length === 0) {
        throw new Error("No text content could be extracted from this PDF. It might be scanned/image-only or protected.");
      }

      studyNotesInput.value = text;
      
      // Auto-populate Topic based on clean filename
      const cleanTopicName = file.name
        .replace(/\.pdf$/i, '')
        .replace(/[-_]/g, ' ')
        .trim();
      
      if (!studyTopicInput.value.trim()) {
        studyTopicInput.value = cleanTopicName.charAt(0).toUpperCase() + cleanTopicName.slice(1);
      }

      if (pdfStatusText) pdfStatusText.textContent = `Loaded PDF: "${file.name}" (${text.length.toLocaleString()} characters)`;
    } catch (err) {
      console.error("PDF Parsing error:", err);
      alert(`Failed to parse PDF: ${err.message}`);
      if (pdfStatusText) pdfStatusText.textContent = 'Or upload / drag & drop a PDF study document';
    } finally {
      if (pdfDropzone) pdfDropzone.style.pointerEvents = 'auto';
      if (pdfFileInput) pdfFileInput.value = ''; // Reset file input
    }
  };

  reader.onerror = () => {
    alert("Error reading file.");
    if (pdfStatusText) pdfStatusText.textContent = 'Or upload / drag & drop a PDF study document';
    if (pdfDropzone) pdfDropzone.style.pointerEvents = 'auto';
  };

  reader.readAsArrayBuffer(file);
}

// Variable to store worker URL blob to avoid refetching it
let workerBlobUrl = null;

async function extractTextFromPdf(arrayBuffer, progressCallback) {
  const pdfjsLib = window['pdfjs-dist/build/pdf'] || window.pdfjsLib;
  if (!pdfjsLib) {
    throw new Error("PDF.js library failed to load. Please check your internet connection.");
  }
  
  // CORS bypass for loading Web Worker script from CDN origin
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    if (workerBlobUrl) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerBlobUrl;
    } else {
      try {
        const workerUrl = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
        const response = await fetch(workerUrl);
        const workerCode = await response.text();
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        workerBlobUrl = URL.createObjectURL(blob);
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerBlobUrl;
      } catch (workerErr) {
        console.warn("Failed to create worker Blob proxy, falling back to main-thread fake worker:", workerErr);
        // Leaving workerSrc empty will make PDF.js fallback to the fake worker
      }
    }
  }

  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  let extractedText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    if (progressCallback) progressCallback(i, pdf.numPages);
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map(item => item.str).join(' ');
    extractedText += `--- Page ${i} ---\n` + pageText + '\n\n';
  }

  return extractedText.trim();
}
