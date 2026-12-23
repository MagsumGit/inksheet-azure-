// Groq API configuration for INKSHEET Print Assistant Chatbot
window.INKSHEET_GROQ_CONFIG = {
  // Production Azure Static Web Apps proxy endpoint (uses GROQ_API_KEY env var on server)
  apiEndpoint: "/api/chat",

  // Direct Groq OpenAI-compatible endpoint (used for local dev / BYOK fallback)
  groqDirectUrl: "https://api.groq.com/openai/v1/chat/completions",

  // Default Groq model
  model: "openai/gpt-oss-120b",

  // Available models shown in the chatbot settings selector
  availableModels: [
    { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" },
    { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (Fast)" },
    { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B" }
  ],

  // Kept empty for production; Azure Functions (/api/chat) reads GROQ_API_KEY from Azure Environment Variables
  apiKey: "",

  temperature: 0.5,
  maxTokens: 1024
};
