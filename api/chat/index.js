const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

const ALLOWED_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant"
]);

module.exports = async function (context, req) {
  if (req.method === "OPTIONS") {
    context.res = {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      }
    };
    return;
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    context.res = {
      status: 500,
      headers: { "Content-Type": "application/json" },
      body: { error: "GROQ_API_KEY is not configured in Azure Static Web App settings." }
    };
    return;
  }

  const body = req.body || {};
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages || messages.length === 0) {
    context.res = {
      status: 400,
      headers: { "Content-Type": "application/json" },
      body: { error: "Request body must include a non-empty 'messages' array." }
    };
    return;
  }

  const sanitizedMessages = messages
    .filter((m) => m && typeof m.content === "string" && ["system", "user", "assistant"].includes(m.role))
    .slice(-20)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 8000)
    }));

  if (sanitizedMessages.length === 0) {
    context.res = {
      status: 400,
      headers: { "Content-Type": "application/json" },
      body: { error: "No valid messages provided." }
    };
    return;
  }

  const requestedModel = typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
    ? body.model
    : DEFAULT_MODEL;

  try {
    const response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: requestedModel,
        messages: sanitizedMessages,
        temperature: typeof body.temperature === "number" ? Math.min(Math.max(body.temperature, 0), 1.5) : 0.6,
        max_tokens: typeof body.max_tokens === "number" ? Math.min(body.max_tokens, 2048) : 1024
      })
    });

    const data = await response.json();
    if (!response.ok) {
      context.res = {
        status: response.status,
        headers: { "Content-Type": "application/json" },
        body: { error: data?.error?.message || "Groq API request failed." }
      };
      return;
    }

    const reply = data?.choices?.[0]?.message?.content || "";
    context.res = {
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: {
        reply,
        model: data?.model || requestedModel,
        usage: data?.usage || null
      }
    };
  } catch (err) {
    context.log.error("Groq proxy error:", err);
    context.res = {
      status: 502,
      headers: { "Content-Type": "application/json" },
      body: { error: "Failed to reach Groq API." }
    };
  }
};
