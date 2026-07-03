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
let distractedTicks = 0; // Counts consecutive low-focus seconds
const DISTRACTION_THRESHOLD = 40; // Score below this counts as distracted
const DISTRACTION_LIMIT_SEC = 20; // Trigger intervention after 20 seconds

// Quiz pool state
let currentQuestionsList = [];
let currentQuestionIndex = 0;
let correctAnswersCount = 0;
let isEasyQuestionOverride = false; // Flag to inject an easy question next

// Metrics per question (to find lowest focus)
let currentQuestionFocusScores = [];
const quizSessionsStats = []; // Array of { question: str, focusScores: [] }

// DOM Elements
const navHome = document.getElementById('nav-home');
const navAnalytics = document.getElementById('nav-analytics');

// Panels
const setupPanel = document.getElementById('setup-panel');
const sessionDashboard = document.getElementById('session-dashboard');
const summaryPanel = document.getElementById('summary-panel');
const historyPanel = document.getElementById('history-panel');

// Setup form
const setupForm = document.getElementById('setup-form');
const studyTopicInput = document.getElementById('study-topic');
const studyNotesInput = document.getElementById('study-notes');
const startSessionBtn = document.getElementById('start-session-submit-btn');

// active session UI
const activeTopicName = document.getElementById('active-topic-name');
const activeSessionTimer = document.getElementById('active-session-timer');
const distractionTimerLabel = document.getElementById('distraction-timer-label');
const finishSessionBtn = document.getElementById('finish-session-btn');
const focusStatusBadge = document.getElementById('focus-status');

// Webcam DOM elements
const webcamVideo = document.getElementById('webcam-video');
const webcamPlaceholder = document.getElementById('webcam-placeholder');
const webcamScanning = document.getElementById('webcam-scanning');
const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const simulateDistractionBtn = document.getElementById('simulate-distraction-btn');

// Debug overlay elements
const debugOverlay = document.getElementById('debug-overlay');
const debugFocusScore = document.getElementById('debug-focus-score');
const debugFacePresent = document.getElementById('debug-face-present');
const debugEar = document.getElementById('debug-ear');
const debugYaw = document.getElementById('debug-yaw');
const debugPitch = document.getElementById('debug-pitch');

// Quiz elements
const quizQuestion = document.getElementById('quiz-question');
const quizOptionsContainer = document.getElementById('quiz-options');
const quizFeedback = document.getElementById('quiz-feedback');

// Modals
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

// Summary elements
const summaryAvgFocus = document.getElementById('summary-avg-focus');
const summaryFocusFeedback = document.getElementById('summary-focus-feedback');
const summaryAccuracy = document.getElementById('summary-accuracy');
const summaryScoreFeedback = document.getElementById('summary-score-feedback');
const summaryLowestFocusQ = document.getElementById('summary-lowest-focus-q');
const summaryReviewSuggestion = document.getElementById('summary-review-suggestion');
const summaryBackHome = document.getElementById('summary-back-home');
const summaryCheckHistory = document.getElementById('summary-check-history');

// History elements
const clearHistoryBtn = document.getElementById('clear-history-btn');
const historyEmpty = document.getElementById('history-empty');
const historyStats = document.getElementById('history-stats');
const historyOverallSessions = document.getElementById('history-overall-sessions');
const historyOverallFocus = document.getElementById('history-overall-focus');
const historyOverallAccuracy = document.getElementById('history-overall-accuracy');
const historyComparisonText = document.getElementById('history-comparison-text');
const historyTableBody = document.getElementById('history-table-body');
const historyBackHome = document.getElementById('history-back-home');

// Simulated state variables
let isSimulatedDistraction = false;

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
  if (provider === 'gemini') {
    geminiKeyContainer.style.display = 'block';
    anthropicKeyContainer.style.display = 'none';
  } else {
    geminiKeyContainer.style.display = 'none';
    anthropicKeyContainer.style.display = 'block';
  }
}

function setupEventListeners() {
  // Navigation
  navHome.addEventListener('click', (e) => {
    e.preventDefault();
    if (isSessionActive) {
      if (!confirm("Are you sure you want to exit the active session? Progress will not be saved.")) return;
      exitActiveSession();
    }
    showPanel(setupPanel);
  });

  navAnalytics.addEventListener('click', (e) => {
    e.preventDefault();
    if (isSessionActive) {
      if (!confirm("Are you sure you want to exit the active session? Progress will not be saved.")) return;
      exitActiveSession();
    }
    renderAnalytics();
    showPanel(historyPanel);
  });

  // Settings Modal controls
  openSettingsBtn.addEventListener('click', () => {
    loadSettings();
    settingsDialog.showModal();
  });

  closeSettingsBtn.addEventListener('click', () => {
    settingsDialog.close();
  });

  providerSelect.addEventListener('change', (e) => {
    toggleProviderContainers(e.target.value);
  });

  settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    localStorage.setItem('study_buddy_provider', providerSelect.value);
    localStorage.setItem('study_buddy_gemini_key', geminiKeyInput.value.trim());
    localStorage.setItem('study_buddy_anthropic_key', anthropicKeyInput.value.trim());
    settingsDialog.close();
    alert("Settings saved successfully!");
  });

  // Setup Form
  setupForm.addEventListener('submit', handleStartSession);

  // Active Session Controls
  toggleCameraBtn.addEventListener('click', handleToggleCamera);
  simulateDistractionBtn.addEventListener('click', handleToggleSimulation);
  finishSessionBtn.addEventListener('click', () => endStudySession(true));

  // Distraction Intervention Dialog buttons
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

  // Summary Actions
  summaryBackHome.addEventListener('click', () => showPanel(setupPanel));
  summaryCheckHistory.addEventListener('click', () => {
    renderAnalytics();
    showPanel(historyPanel);
  });

  // History Actions
  historyBackHome.addEventListener('click', () => showPanel(setupPanel));
  clearHistoryBtn.addEventListener('click', () => {
    if (confirm("Are you sure you want to delete all historical study session data? This cannot be undone.")) {
      agent.clearHistory();
      renderAnalytics();
    }
  });
}

function showPanel(panel) {
  [setupPanel, sessionDashboard, summaryPanel, historyPanel].forEach(p => {
    p.style.display = 'none';
  });
  panel.style.display = panel === sessionDashboard ? 'grid' : 'block';
}

// --- FOCUS TRACKER BIOMETRICS FEEDBACK ---
tracker.onFocusUpdate((score, debugData) => {
  // If simulated distraction is active and camera is NOT enabled, override score
  let currentScore = score;
  let isPresent = debugData.facePresent;

  if (isSimulatedDistraction && !isCameraEnabled) {
    currentScore = 15;
    isPresent = true;
    debugData = { ear: "0.120", yaw: "28.5", pitch: "-8.0", facePresent: true };
  }

  // Update Debug Overlay UI (even if session isn't running, show stats if camera is on)
  debugFocusScore.textContent = currentScore;
  debugFacePresent.textContent = isPresent ? "YES" : "NO";
  debugEar.textContent = debugData.ear;
  debugYaw.textContent = debugData.yaw;
  debugPitch.textContent = debugData.pitch;

  if (currentScore < 50) {
    debugFocusScore.style.color = 'var(--danger)';
    focusStatusBadge.textContent = 'Distracted';
    focusStatusBadge.className = 'status-badge status-distracted';
  } else {
    debugFocusScore.style.color = 'var(--success)';
    focusStatusBadge.textContent = 'Active';
    focusStatusBadge.className = 'status-badge status-active';
  }

  // Only accumulate stats and run reaction loops if study session is active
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
});

// --- REACTION LOOP INTERVENTION ---
function triggerDistractionIntervention() {
  distractedTicks = 0;
  distractionTimerLabel.textContent = `0 / ${DISTRACTION_LIMIT_SEC}s`;
  
  // Pause session timer
  pauseSessionTimer();
  
  // Show intervention modal
  distractionDialog.showModal();
}

// --- SESSION CONTROL ---
async function handleStartSession(e) {
  e.preventDefault();

  const topic = studyTopicInput.value.trim();
  const notes = studyNotesInput.value.trim();

  // Guardrail: Validate inputs
  if (!topic || !notes) {
    alert("Please fill in both the Topic and Study Notes.");
    return;
  }

  // Guardrail: Check API configuration
  if (!agent.isApiConfigured()) {
    alert("Please configure your AI Model API Key first in the Settings (cog icon in top header).");
    settingsDialog.showModal();
    return;
  }

  // Set Loading UI state
  startSessionBtn.textContent = "Analyzing Notes & Generating Quiz...";
  startSessionBtn.disabled = true;

  try {
    const quizData = await agent.generateQuiz(topic, notes);

    // Validate generated quiz content
    if (!quizData || !quizData.standard || quizData.standard.length === 0) {
      throw new Error("Failed to parse valid quiz questions from the AI model response.");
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
    quizSessionsStats.length = 0;

    // Load quiz pools
    currentQuestionsList = quizData;

    // Set UI elements
    activeTopicName.textContent = topic;
    distractionTimerLabel.textContent = `0 / ${DISTRACTION_LIMIT_SEC}s`;
    
    showPanel(sessionDashboard);
    loadNextQuestion();

    // Auto-enable camera if not already active (graceful handling if it fails)
    if (!isCameraEnabled) {
      await enableCameraStream();
    }

    startSessionTimer();
  } catch (err) {
    console.error("Session generation error:", err);
    alert(`Failed to start session: ${err.message}`);
  } finally {
    // Restore button state
    startSessionBtn.textContent = "Start Session & Generate Quiz";
    startSessionBtn.disabled = false;
  }
}

// Enable Webcam stream helper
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
    alert('Webcam blocked or not available: ' + err.message + '\n\nYou can study using simulated focus tracking (click "Simulate Distraction" on dashboard).');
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
    
    // Reset overlay fields
    debugFocusScore.textContent = '--';
    debugFacePresent.textContent = '--';
    debugEar.textContent = '--';
    debugYaw.textContent = '--';
    debugPitch.textContent = '--';
  }
}

function handleToggleSimulation() {
  if (isCameraEnabled) {
    alert("Please disable the camera first before running manual simulation.");
    return;
  }
  isSimulatedDistraction = !isSimulatedDistraction;
  if (isSimulatedDistraction) {
    simulateDistractionBtn.textContent = 'Simulate Focus';
    simulateDistractionBtn.style.background = 'rgba(239, 68, 68, 0.15)';
    simulateDistractionBtn.style.borderColor = 'var(--danger)';
  } else {
    simulateDistractionBtn.textContent = 'Simulate Distraction';
    simulateDistractionBtn.style.background = 'var(--bg-secondary)';
    simulateDistractionBtn.style.borderColor = 'var(--border-glass)';
  }
}

// --- TIMER CONTROLS ---
function startSessionTimer() {
  sessionSeconds = 0;
  activeSessionTimer.textContent = "00:00";
  timerIntervalId = setInterval(() => {
    sessionSeconds++;
    const mins = String(Math.floor(sessionSeconds / 60)).padStart(2, '0');
    const secs = String(sessionSeconds % 60).padStart(2, '0');
    activeSessionTimer.textContent = `${mins}:${secs}`;
  }, 1000);
}

function pauseSessionTimer() {
  if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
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
  if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
}

function exitActiveSession() {
  isSessionActive = false;
  stopSessionTimer();
  // Don't kill camera so they can keep preview, or turn it off if preferred
  // To keep camera running we do nothing, to turn off:
  // if (isCameraEnabled) handleToggleCamera();
}

// --- ADAPTIVE QUIZ FLOW ---
function loadNextQuestion() {
  quizFeedback.style.display = 'none';
  quizOptionsContainer.innerHTML = '';
  currentQuestionFocusScores = [];

  let questionObj = null;

  // Decide if we display from standard pool or easy pool
  if (isEasyQuestionOverride) {
    const easyPool = currentQuestionsList.easy;
    // Pick an easy question randomly or index-based
    const randomIdx = Math.floor(Math.random() * easyPool.length);
    questionObj = easyPool[randomIdx];
    isEasyQuestionOverride = false; // Reset override
    quizQuestion.innerHTML = `<span style="color: var(--warning); font-size: 0.85rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 0.5rem;">Review Question</span>` + questionObj.question;
  } else {
    const standardPool = currentQuestionsList.standard;
    if (currentQuestionIndex >= standardPool.length) {
      // Completed all standard questions! Finish session
      endStudySession(true);
      return;
    }
    questionObj = standardPool[currentQuestionIndex];
    quizQuestion.innerHTML = `<span style="color: var(--accent-primary); font-size: 0.85rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 0.5rem;">Question ${currentQuestionIndex + 1} of ${standardPool.length}</span>` + questionObj.question;
  }

  // Push question reference to session logs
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
  // Lock options
  const options = quizOptionsContainer.querySelectorAll('.quiz-option');
  options.forEach(opt => opt.style.pointerEvents = 'none');

  // Highlight selected and correct options
  options.forEach((opt, idx) => {
    if (idx === questionObj.correct) {
      opt.style.borderColor = 'var(--success)';
      opt.style.background = 'rgba(16, 185, 129, 0.1)';
    } else if (idx === selectedIndex) {
      opt.style.borderColor = 'var(--danger)';
      opt.style.background = 'rgba(239, 68, 68, 0.1)';
    }
  });

  // Calculate question average focus
  let sum = logItem.focusScores.reduce((a, b) => a + b, 0);
  let count = logItem.focusScores.length;
  logItem.avgFocus = count > 0 ? Math.round(sum / count) : 100;

  // Process accuracy
  const isCorrect = selectedIndex === questionObj.correct;
  if (isCorrect) {
    correctAnswersCount++;
    quizFeedback.textContent = `Correct! ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
    quizFeedback.style.color = 'var(--success)';
    quizFeedback.style.border = '1px solid rgba(16, 185, 129, 0.3)';
  } else {
    quizFeedback.textContent = `Incorrect. ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
    quizFeedback.style.color = 'var(--danger)';
    quizFeedback.style.border = '1px solid rgba(239, 68, 68, 0.3)';
  }
  quizFeedback.style.display = 'block';

  // Increment index if it was standard
  if (!quizQuestion.textContent.includes("Review Question")) {
    currentQuestionIndex++;
  }

  // Advance to next question after 4 seconds
  setTimeout(() => {
    loadNextQuestion();
  }, 4000);
}

// --- END STUDY SESSION & SUMMARIZE ---
function endStudySession(saveProgress = true) {
  if (!isSessionActive) return;
  isSessionActive = false;

  stopSessionTimer();
  
  // Calculate average session metrics
  const avgFocus = totalTicks > 0 ? Math.round(focusScoreSum / totalTicks) : 100;
  const questionsCount = quizSessionsStats.length;
  const accuracy = questionsCount > 0 ? Math.round((correctAnswersCount / questionsCount) * 100) : 0;

  // Find the question with the lowest average focus
  let lowestFocusQ = null;
  let lowestScore = 101;

  quizSessionsStats.forEach(q => {
    // If it has focus stats compiled
    if (q.avgFocus !== undefined && q.avgFocus < lowestScore) {
      lowestScore = q.avgFocus;
      lowestFocusQ = q.question;
    }
  });

  // Strip prefix from question label in lowest focus display
  const cleanedLowestFocusQ = lowestFocusQ ? lowestFocusQ.replace(/Question \d+ of \d+/, '') : 'None';

  // Save to persistence memory
  if (saveProgress && questionsCount > 0) {
    agent.saveHistory({
      topic: currentTopic,
      avgFocusScore: avgFocus,
      questionsAnswered: questionsCount,
      correctAnswers: correctAnswersCount,
      timestamp: new Date().toISOString(),
      lowestFocusQuestion: cleanedLowestFocusQ
    });
  }

  // Render session summaries
  summaryAvgFocus.textContent = `${avgFocus}%`;
  summaryAccuracy.textContent = `${accuracy}%`;

  // Focus feedback
  if (avgFocus > 80) {
    summaryFocusFeedback.textContent = "Superb attention! You stayed highly focused on the materials.";
    summaryFocusFeedback.style.color = 'var(--success)';
  } else if (avgFocus >= 50) {
    summaryFocusFeedback.textContent = "Decent focus, but you drifted off occasionally. Keep practicing!";
    summaryFocusFeedback.style.color = 'var(--warning)';
  } else {
    summaryFocusFeedback.textContent = "High distraction detected. Consider studying in shorter blocks or a quieter workspace.";
    summaryFocusFeedback.style.color = 'var(--danger)';
  }

  // Score accuracy feedback
  summaryScoreFeedback.textContent = `Correct answers: ${correctAnswersCount} / ${questionsCount}`;

  // Insights
  summaryLowestFocusQ.textContent = cleanedLowestFocusQ ? `"${cleanedLowestFocusQ}" (Avg focus during: ${lowestScore}%)` : "None";
  
  if (avgFocus < 60) {
    summaryReviewSuggestion.textContent = "Since focus levels dropped, we suggest taking a 5-minute break now and re-reading the notes before testing yourself again.";
  } else if (accuracy < 70) {
    summaryReviewSuggestion.textContent = "You focused well, but some concepts remain unclear. Focus your next study block on the lowest focus topic flagged above.";
  } else {
    summaryReviewSuggestion.textContent = "Outstanding! You demonstrated both high focus and solid understanding of this topic.";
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

  // Populate total cards
  historyOverallSessions.textContent = stats.sessionsCount;
  historyOverallFocus.textContent = `${stats.overallAvgFocus}%`;
  historyOverallAccuracy.textContent = `${stats.overallAccuracy}%`;

  // Comparative text analysis (Memory demonstration!)
  if (stats.topics.length >= 2) {
    const best = stats.bestTopic;
    const worst = stats.worstTopic;
    if (best.topic !== worst.topic) {
      historyComparisonText.innerHTML = `🧠 **AI Memory Analysis**: You maintain a significantly higher average focus on **${best.topic}** (${best.avgFocus}%) compared to **${worst.topic}** (${worst.avgFocus}%). We recommend breaking your study sessions for **${worst.topic}** into shorter 15-minute intervals with active review questions to prevent attention fatigue.`;
    } else {
      historyComparisonText.textContent = "You have consistent attention levels across subjects. Keep recording study sessions to build detailed comparisons!";
    }
  } else {
    historyComparisonText.textContent = "Add study sessions across at least two different topics to enable cross-subject AI comparative analysis.";
  }

  // Populate history table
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
