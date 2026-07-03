// Quiz Agent Module for generating and managing adaptive study sessions

export class QuizAgent {
  constructor() {
    this.currentSession = null;
    this.history = this.loadHistory();
  }

  // Load focus history from localStorage
  loadHistory() {
    try {
      const stored = localStorage.getItem('study_buddy_history');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      console.error("Failed to load history from localStorage:", e);
      return [];
    }
  }

  // Save focus history to localStorage
  saveHistory(sessionData) {
    this.history.push(sessionData);
    try {
      localStorage.setItem('study_buddy_history', JSON.stringify(this.history));
    } catch (e) {
      console.error("Failed to save history to localStorage:", e);
    }
  }

  // Clear focus history
  clearHistory() {
    this.history = [];
    localStorage.removeItem('study_buddy_history');
  }

  // Fetch API keys from localStorage
  getApiKeys() {
    return {
      gemini: localStorage.getItem('study_buddy_gemini_key') || '',
      anthropic: localStorage.getItem('study_buddy_anthropic_key') || '',
      provider: localStorage.getItem('study_buddy_provider') || 'gemini'
    };
  }

  // Check if at least one API key is configured
  isApiConfigured() {
    const keys = this.getApiKeys();
    if (keys.provider === 'gemini') return !!keys.gemini;
    if (keys.provider === 'anthropic') return !!keys.anthropic;
    return !!keys.gemini || !!keys.anthropic;
  }

  // Generate quiz questions from study notes using Gemini or Anthropic
  async generateQuiz(topic, notes) {
    const keys = this.getApiKeys();
    const provider = keys.provider;
    const apiKey = provider === 'gemini' ? keys.gemini : keys.anthropic;

    if (!apiKey) {
      throw new Error(`API key for ${provider} is not configured. Please open Settings in the header.`);
    }

    const systemPrompt = `You are a professional study buddy agent. Generate a quiz based on the user's notes.
You must return a raw JSON object with two pools of multiple-choice questions:
1. "standard": 5 standard/medium-difficulty questions to test comprehension of the notes.
2. "easy": 3 very simple, easy-to-answer review questions designed to re-engage a distracted or sleepy student.

Format the output strictly as a JSON object matching this structure:
{
  "standard": [
    {
      "question": "Question text...",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct": 0, // 0-based index of correct option
      "explanation": "Why this answer is correct..."
    }
  ],
  "easy": [
    {
      "question": "Simple review question...",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct": 1,
      "explanation": "Why this simple concept is correct..."
    }
  ]
}

Ensure the output is valid JSON. Do not include markdown code block formatting (like \`\`\`json) or extra text. Just return the raw JSON string.

Notes:
Topic: ${topic}
Content:
${notes}`;

    if (provider === 'gemini') {
      return await this.callGemini(apiKey, systemPrompt);
    } else {
      return await this.callAnthropic(apiKey, systemPrompt);
    }
  }

  // Call Gemini API
  async callGemini(apiKey, prompt) {
    // Using gemini-2.5-flash with JSON MimeType
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json"
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error?.message || `Gemini API returned HTTP status ${response.status}`);
    }

    const data = await response.json();
    const textContent = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!textContent) {
      throw new Error("Empty response received from Gemini API.");
    }

    try {
      return JSON.parse(textContent.trim());
    } catch (parseErr) {
      console.error('Gemini JSON parse error:', textContent);
      throw new Error('The AI returned an invalid response format. Please try again — this occasionally happens with generative models.');
    }
  }

  // Call Anthropic API (Note: might require a CORS bypass or proxy local configurations)
  async callAnthropic(apiKey, prompt) {
    // Direct browser fetch to Anthropic. In local testing, users might need a CORS extension or local proxy.
    // We add clear error messages detailing CORS issues.
    const url = "https://api.anthropic.com/v1/messages";
    
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          // Anthropic normally blocks client-side requests. We add a custom header or rely on a CORS proxy if configured,
          // or alert the user on failure to use Gemini for zero-setup local browser testing.
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-20241022",
          max_tokens: 2000,
          messages: [{ role: "user", content: prompt }]
        })
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error?.message || `Anthropic API returned HTTP status ${response.status}`);
      }

      const data = await response.json();
      const contentText = data.content?.[0]?.text;
      if (!contentText) throw new Error("Empty response received from Anthropic.");

      try {
        return JSON.parse(contentText.trim());
      } catch (parseErr) {
        console.error('Anthropic JSON parse error:', contentText);
        throw new Error('The AI returned an invalid response format. Please try again — this occasionally happens with generative models.');
      }
    } catch (err) {
      if (err.message.includes('Failed to fetch') || err.name === 'TypeError') {
        throw new Error("Anthropic API call failed due to CORS restrictions. Modern browsers block direct client-side calls to Claude API. Please use Google Gemini in Settings for a seamless client-side experience, or run the browser with web security disabled.");
      }
      throw err;
    }
  }

  // Aggregate stats across history for the analytics view
  getHistoryAnalytics() {
    if (this.history.length === 0) return null;

    const topicStats = {};
    let totalScoreSum = 0;
    let totalQuestions = 0;
    let totalCorrect = 0;

    this.history.forEach(session => {
      const topic = session.topic || "General";
      if (!topicStats[topic]) {
        topicStats[topic] = {
          name: topic,
          sessionsCount: 0,
          focusSum: 0,
          questionsCount: 0,
          correctCount: 0
        };
      }

      topicStats[topic].sessionsCount++;
      topicStats[topic].focusSum += session.avgFocusScore;
      topicStats[topic].questionsCount += session.questionsAnswered;
      topicStats[topic].correctCount += session.correctAnswers;

      totalScoreSum += session.avgFocusScore;
      totalQuestions += session.questionsAnswered;
      totalCorrect += session.correctAnswers;
    });

    const topicsArray = Object.keys(topicStats).map(key => {
      const stats = topicStats[key];
      return {
        topic: stats.name,
        avgFocus: Math.round(stats.focusSum / stats.sessionsCount),
        accuracy: stats.questionsCount > 0 ? Math.round((stats.correctCount / stats.questionsCount) * 100) : 0,
        questionsCount: stats.questionsCount
      };
    });

    // Find highest and lowest focus topics
    let bestTopic = topicsArray[0];
    let worstTopic = topicsArray[0];

    topicsArray.forEach(t => {
      if (t.avgFocus > bestTopic.avgFocus) bestTopic = t;
      if (t.avgFocus < worstTopic.avgFocus) worstTopic = t;
    });

    return {
      sessionsCount: this.history.length,
      overallAvgFocus: Math.round(totalScoreSum / this.history.length),
      overallAccuracy: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
      topics: topicsArray,
      bestTopic,
      worstTopic
    };
  }
}
