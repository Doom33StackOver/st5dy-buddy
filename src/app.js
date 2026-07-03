// Study Buddy Tracker Application Logic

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
let quizState = 'focused'; // 'focused' or 'distracted' (easier questions to re-engage)
let stream = null;

// DOM Elements
const startSessionBtn = document.getElementById('start-session-btn');
const dashboard = document.getElementById('dashboard');
const webcamVideo = document.getElementById('webcam-video');
const webcamPlaceholder = document.getElementById('webcam-placeholder');
const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const simulateDistractionBtn = document.getElementById('simulate-distraction-btn');
const focusStatusBadge = document.getElementById('focus-status');
const quizQuestion = document.getElementById('quiz-question');
const quizOptionsContainer = document.getElementById('quiz-options');
const quizFeedback = document.getElementById('quiz-feedback');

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

// Toggle webcam stream
async function toggleCamera() {
  if (!isCameraEnabled) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      webcamVideo.srcObject = stream;
      webcamVideo.style.display = 'block';
      webcamPlaceholder.style.display = 'none';
      toggleCameraBtn.textContent = 'Disable Camera';
      isCameraEnabled = true;
    } catch (err) {
      console.error('Error accessing webcam:', err);
      alert('Could not access webcam. Using simulated focus tracking instead.');
    }
  } else {
    stopCamera();
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }
  webcamVideo.srcObject = null;
  webcamVideo.style.display = 'none';
  webcamPlaceholder.style.display = 'flex';
  toggleCameraBtn.textContent = 'Enable Camera';
  isCameraEnabled = false;
}

// Simulate focus/distraction state change
function toggleDistractionSimulation() {
  isFocused = !isFocused;
  if (isFocused) {
    focusStatusBadge.textContent = 'Active';
    focusStatusBadge.className = 'status-badge status-active';
    simulateDistractionBtn.textContent = 'Simulate Distraction';
    quizState = 'focused';
  } else {
    focusStatusBadge.textContent = 'Distracted';
    focusStatusBadge.className = 'status-badge status-distracted';
    simulateDistractionBtn.textContent = 'Simulate Focus';
    quizState = 'distracted';
    currentQuestionIndex = 0; // Reset index for distracted subset
    loadQuestion();
    
    // Play alert sound or visual prompt
    alert('Distraction detected! We have switched you to lighter review questions to help you re-engage.');
  }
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
