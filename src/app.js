// Study Buddy Tracker Application Logic
import { FocusTracker } from './focusTracker.js';

// Mock quiz data with varying difficulty levels
const QUIZ_QUESTIONS = {
  focused: [
    {
      question: "Which of the following is a key feature of asynchronous programming in JavaScript?",
      options: [
        "Single-threaded execution with Event Loop",
        "Multi-threaded parallel execution only",
        "Synchronous blocking operations",
        "Deterministic statement-by-statement execution"
      ],
      correct: 0,
      explanation: "JavaScript is single-threaded and uses an Event Loop to handle asynchronous operations without blocking the main execution thread."
    },
    {
      question: "What is the primary function of a closure in JavaScript?",
      options: [
        "To terminate execution of a function early",
        "To allow an inner function to access scope from an outer function even after it returns",
        "To seal an object from having new properties added",
        "To execute a function immediately upon definition"
      ],
      correct: 1,
      explanation: "A closure gives an inner function access to the outer function's scope, maintaining references to variables even after the outer function finishes executing."
    }
  ],
  distracted: [
    {
      question: "Quick review: What does 'JS' stand for?",
      options: [
        "JustScript",
        "JavaScript",
        "JavaSyntax",
        "JumboSource"
      ],
      correct: 1,
      explanation: "JS stands for JavaScript, the programming language of the Web."
    },
    {
      question: "Let's re-focus! What tag is used to link an external CSS file in HTML?",
      options: [
        "<script>",
        "<style>",
        "<link>",
        "<css>"
      ],
      correct: 2,
      explanation: "The <link> tag defines the relationship between the current document and an external resource, commonly stylesheets."
    }
  ]
};

// Application state variables
let isSessionActive = false;
let isCameraEnabled = false;
let isFocused = true;
let currentQuestionIndex = 0;
let quizState = 'focused'; // 'focused' or 'distracted'
let focusScore = 100;

// Focus Tracker Instance
const tracker = new FocusTracker();

// DOM Elements
const startSessionBtn = document.getElementById('start-session-btn');
const dashboard = document.getElementById('dashboard');
const webcamVideo = document.getElementById('webcam-video');
const webcamPlaceholder = document.getElementById('webcam-placeholder');
const webcamScanning = document.getElementById('webcam-scanning');
const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const simulateDistractionBtn = document.getElementById('simulate-distraction-btn');
const focusStatusBadge = document.getElementById('focus-status');
const quizQuestion = document.getElementById('quiz-question');
const quizOptionsContainer = document.getElementById('quiz-options');
const quizFeedback = document.getElementById('quiz-feedback');

// Debug Overlay Elements
const debugOverlay = document.getElementById('debug-overlay');
const debugFocusScore = document.getElementById('debug-focus-score');
const debugFacePresent = document.getElementById('debug-face-present');
const debugEar = document.getElementById('debug-ear');
const debugYaw = document.getElementById('debug-yaw');
const debugPitch = document.getElementById('debug-pitch');

// Initialize event listeners
startSessionBtn.addEventListener('click', startFocusSession);
toggleCameraBtn.addEventListener('click', toggleCamera);
simulateDistractionBtn.addEventListener('click', toggleDistractionSimulation);

// Start focus session
function startFocusSession() {
  if (isSessionActive) return;
  isSessionActive = true;
  startSessionBtn.style.display = 'none';
  dashboard.style.display = 'grid';
  loadQuestion();
}

// Update the focus status visual state and adapt the quiz
function updateFocusState(newFocusedState) {
  if (isFocused === newFocusedState) return;
  isFocused = newFocusedState;

  if (isFocused) {
    focusStatusBadge.textContent = 'Active';
    focusStatusBadge.className = 'status-badge status-active';
    quizState = 'focused';
    currentQuestionIndex = 0;
    loadQuestion();
  } else {
    focusStatusBadge.textContent = 'Distracted';
    focusStatusBadge.className = 'status-badge status-distracted';
    quizState = 'distracted';
    currentQuestionIndex = 0;
    loadQuestion();
    
    // Alert the user to help them re-focus
    alert('Distraction detected! We have switched you to lighter review questions to help you re-engage.');
  }
}

// Set up focus tracker callback
tracker.onFocusUpdate((score, debugData) => {
  focusScore = score;
  
  // Update Debug Overlay UI
  debugFocusScore.textContent = score;
  debugFacePresent.textContent = debugData.facePresent ? "YES" : "NO";
  debugEar.textContent = debugData.ear;
  debugYaw.textContent = debugData.yaw;
  debugPitch.textContent = debugData.pitch;

  // Change style based on focus state
  if (score < 50) {
    debugFocusScore.style.color = 'var(--danger)';
    updateFocusState(false);
  } else {
    debugFocusScore.style.color = 'var(--success)';
    updateFocusState(true);
  }
});

// Toggle webcam stream
async function toggleCamera() {
  if (!isCameraEnabled) {
    toggleCameraBtn.textContent = 'Initializing Camera...';
    toggleCameraBtn.style.pointerEvents = 'none';
    try {
      // Start tracking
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
      alert('Could not access webcam: ' + err.message + '\n\nUsing simulated focus tracking instead.');
      toggleCameraBtn.textContent = 'Enable Camera';
      toggleCameraBtn.style.pointerEvents = 'auto';
    }
  } else {
    stopCamera();
  }
}

function stopCamera() {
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

// Simulate focus/distraction state change (used for testing/fallback)
function toggleDistractionSimulation() {
  if (isCameraEnabled) {
    alert("Camera is active! Disable the camera first to simulate manually.");
    return;
  }
  updateFocusState(!isFocused);
}

// Load a question based on current attention/quiz state
function loadQuestion() {
  quizFeedback.style.display = 'none';
  quizOptionsContainer.innerHTML = '';
  
  const currentPool = QUIZ_QUESTIONS[quizState];
  const questionObj = currentPool[currentQuestionIndex % currentPool.length];
  
  quizQuestion.textContent = questionObj.question;
  
  questionObj.options.forEach((option, index) => {
    const btn = document.createElement('div');
    btn.className = 'quiz-option';
    btn.textContent = option;
    btn.addEventListener('click', () => handleOptionSelection(index, questionObj));
    quizOptionsContainer.appendChild(btn);
  });
}

// Handle user option selection
function handleOptionSelection(selectedIndex, questionObj) {
  // Disable all options
  const options = quizOptionsContainer.querySelectorAll('.quiz-option');
  options.forEach(option => option.style.pointerEvents = 'none');
  
  quizFeedback.style.display = 'block';
  if (selectedIndex === questionObj.correct) {
    quizFeedback.textContent = `Correct! ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
    quizFeedback.style.color = 'var(--success)';
    quizFeedback.style.border = '1px solid rgba(16, 185, 129, 0.3)';
  } else {
    quizFeedback.textContent = `Incorrect. ${questionObj.explanation}`;
    quizFeedback.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
    quizFeedback.style.color = 'var(--danger)';
    quizFeedback.style.border = '1px solid rgba(239, 68, 68, 0.3)';
  }
  
  // Advance to next question after a delay
  setTimeout(() => {
    currentQuestionIndex++;
    loadQuestion();
  }, 4000);
}

// Clean up webcam streams on unload
window.addEventListener('beforeunload', stopCamera);
