(function () {
  if (document.getElementById("inksheet-chat-root")) return;

  const STORAGE_KEY_API = "inksheet_groq_api_key";
  const STORAGE_KEY_MODEL = "inksheet_groq_model";

  const QUICK_PROMPTS = [
    "Recommend business cards",
    "Artwork & DPI guidelines",
    "Bulk lanyard pricing",
    "Shipping & turnaround"
  ];

  const state = {
    isOpen: false,
    isLoading: false,
    showSettings: false,
    messages: [
      {
        role: "assistant",
        content:
          "Welcome to **INKSHEET**. Ask us about custom printing products, bulk pricing, artwork specifications, or order turnaround."
      }
    ]
  };

  function getConfig() {
    return window.INKSHEET_GROQ_CONFIG || {
      apiEndpoint: "/api/chat",
      groqDirectUrl: "https://api.groq.com/openai/v1/chat/completions",
      model: "openai/gpt-oss-120b",
      availableModels: [{ id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" }],
      apiKey: "",
      temperature: 0.5,
      maxTokens: 1024
    };
  }

  function getCatalogProducts() {
    try {
      if (typeof ALL_PRODUCTS !== "undefined" && Array.isArray(ALL_PRODUCTS)) {
        return ALL_PRODUCTS;
      }
    } catch (_) {}
    return Array.isArray(window.ALL_PRODUCTS) ? window.ALL_PRODUCTS : [];
  }

  function getSavedApiKey() {
    return (localStorage.getItem(STORAGE_KEY_API) || getConfig().apiKey || "").trim();
  }

  function getSavedModel() {
    return localStorage.getItem(STORAGE_KEY_MODEL) || getConfig().model || "openai/gpt-oss-120b";
  }

  function buildCatalogSummary() {
    const products = getCatalogProducts();
    if (!products.length) return "Catalog items are loaded dynamically on the storefront.";

    const byCat = {};
    for (const p of products) {
      const cat = p.catName || p.cat || "General";
      if (!byCat[cat]) byCat[cat] = [];
      byCat[cat].push(p);
    }

    const lines = [];
    for (const [cat, items] of Object.entries(byCat)) {
      const sample = items
        .slice(0, 8)
        .map((p) => `[#${p.id}] ${p.title} (₹${p.price}, ${p.spec || p.badge || "Custom"}${p.inStock === false ? ", Out of Stock" : ""})`)
        .join("; ");
      lines.push(`- ${cat} (${items.length} items): ${sample}`);
    }
    return lines.join("\n");
  }

  function buildSystemPrompt() {
    return [
      "You are a professional customer support specialist for INKSHEET (Magsum Solutions Private Limited), an online custom printing marketplace in India.",
      "Storefront currency is INR (₹). Contact email: support@inksheet.com.",
      "Artwork guidelines: 300 DPI resolution, CMYK color mode, 3 mm bleed on all edges, vector PDF / AI / CDR or high-res PNG/JPG files, with fonts outlined or embedded.",
      "Collections available: Business Essentials, Office & Stationery, Marketing Prints, Signage & Display, Personalised Prints, Custom & Specialty Printing.",
      "Formatting & tone rules:",
      "- Write in a concise, formal, and professional business tone. Avoid casual filler.",
      "- NEVER use Markdown tables (no pipe `|` characters or `|---|` separators) and NEVER use emojis.",
      "- Use short paragraphs or clean bullet points (`- `). Keep replies under 120 words unless detailed specifications are requested.",
      "- When recommending a specific product from the catalog below, include its ID tag like [#22] so the storefront can display a clickable product card.",
      "- Never invent prices or specs not listed in the catalog; if unsure, direct the customer to support@inksheet.com.",
      "",
      "Catalog Overview:",
      buildCatalogSummary()
    ].join("\n");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatInlineHtml(text) {
    let html = escapeHtml(text);
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-[#E5E7EB] text-[#07182D] text-[11px] font-mono">$1</code>');
    html = html.replace(/\[#(\d+)\]/g, '<span class="inline-block px-1.5 py-0.5 rounded bg-[#FF9700]/15 text-[#07182D] border border-[#FF9700]/40 font-bold text-[10px]">#$1</span>');
    return html;
  }

  function formatMessageHtml(text) {
    const lines = String(text || "").split(/\r?\n/);
    const out = [];
    let inList = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      // Strip markdown table separator rows (e.g. |---|---|)
      if (/^\|[\s\-:|]+\|$/.test(line)) continue;

      // Convert any accidental markdown table row into a clean bullet
      if (line.startsWith("|") && line.endsWith("|")) {
        const cells = line.slice(1, -1).split("|").map((c) => c.trim()).filter(Boolean);
        if (cells.length) {
          if (!inList) {
            out.push('<ul class="list-disc pl-4 space-y-1 my-1">');
            inList = true;
          }
          out.push(`<li>${formatInlineHtml(cells.join(" — "))}</li>`);
        }
        continue;
      }

      const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
      if (bulletMatch) {
        if (!inList) {
          out.push('<ul class="list-disc pl-4 space-y-1 my-1">');
          inList = true;
        }
        out.push(`<li>${formatInlineHtml(bulletMatch[1])}</li>`);
        continue;
      }

      if (inList) {
        out.push("</ul>");
        inList = false;
      }

      if (!line) {
        out.push('<div class="h-1.5"></div>');
      } else {
        out.push(`<p class="leading-relaxed">${formatInlineHtml(line)}</p>`);
      }
    }

    if (inList) out.push("</ul>");
    return out.join("");
  }

  function extractReferencedProducts(text) {
    const products = getCatalogProducts();
    if (!products.length) return [];

    const found = new Map();
    const idMatches = text.matchAll(/\[#(\d+)\]/g);
    for (const m of idMatches) {
      const id = Number(m[1]);
      const prod = products.find((p) => p.id === id);
      if (prod) found.set(prod.id, prod);
    }

    if (found.size === 0) {
      const lower = text.toLowerCase();
      for (const p of products) {
        if (p.title && p.title.length > 8 && lower.includes(p.title.toLowerCase())) {
          found.set(p.id, p);
          if (found.size >= 3) break;
        }
      }
    }
    return Array.from(found.values()).slice(0, 3);
  }

  async function callGroqChat(conversationMessages) {
    const cfg = getConfig();
    const model = getSavedModel();
    const localKey = getSavedApiKey();

    const payload = {
      model,
      messages: [{ role: "system", content: buildSystemPrompt() }, ...conversationMessages],
      temperature: cfg.temperature ?? 0.5,
      max_tokens: cfg.maxTokens ?? 1024
    };

    // 1. Try Azure Static Web Apps serverless proxy first (unless running from file://)
    if (window.location.protocol !== "file:" && cfg.apiEndpoint) {
      try {
        const res = await fetch(cfg.apiEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.reply === "string") {
            return data.reply;
          }
        }
        // If server proxy is not configured (404/500) and we have a local key, fall through to direct Groq call
        if (!localKey) {
          let errMsg = `Server error (${res.status})`;
          try {
            const errData = await res.json();
            if (errData?.error) errMsg = errData.error;
          } catch (_) {}
          throw new Error(errMsg);
        }
      } catch (err) {
        if (!localKey) {
          throw err;
        }
      }
    }

    // 2. Direct Groq API call (local dev / BYOK fallback)
    if (!localKey) {
      throw new Error("NO_API_KEY");
    }

    const directRes = await fetch(cfg.groqDirectUrl || "https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${localKey}`
      },
      body: JSON.stringify(payload)
    });

    const directData = await directRes.json();
    if (!directRes.ok) {
      throw new Error(directData?.error?.message || `Groq API error (${directRes.status})`);
    }

    return directData?.choices?.[0]?.message?.content || "Sorry, I didn't receive a response.";
  }

  function injectStyles() {
    const style = document.createElement("style");
    style.textContent = `
      @keyframes inksheetChatBounce {
        0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
        40% { transform: scale(1); opacity: 1; }
      }
      .inksheet-chat-dot {
        width: 6px; height: 6px; border-radius: 9999px;
        background: #94A3B8; display: inline-block;
        animation: inksheetChatBounce 1.2s infinite ease-in-out both;
      }
      .inksheet-chat-dot:nth-child(2) { animation-delay: 0.16s; }
      .inksheet-chat-dot:nth-child(3) { animation-delay: 0.32s; }
    `;
    document.head.appendChild(style);
  }

  function createWidget() {
    injectStyles();

    const root = document.createElement("div");
    root.id = "inksheet-chat-root";
    root.className = "fixed bottom-5 right-5 z-[9990] flex flex-col items-end font-sans";

    root.innerHTML = `
      <!-- Chat Window -->
      <div id="inksheet-chat-panel" class="hidden mb-3 w-[calc(100vw-2rem)] sm:w-[390px] h-[540px] max-h-[80vh] bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl flex flex-col overflow-hidden">
        <!-- Header -->
        <div class="bg-[#07182D] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-[#FF9700] text-[#07182D] flex items-center justify-center shadow-sm">
              <span class="material-symbols-outlined text-[20px]">chat</span>
            </div>
            <div>
              <div class="text-sm font-extrabold leading-tight tracking-wide">INKSHEET</div>
              <div id="inksheet-chat-model-badge" class="text-[10px] text-white/75 font-medium">Custom Print Support</div>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button id="inksheet-chat-clear" title="Clear chat" class="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer">
              <span class="material-symbols-outlined text-[18px]">delete_sweep</span>
            </button>
            <button id="inksheet-chat-close" title="Close" class="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer">
              <span class="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
        </div>

        <!-- Messages -->
        <div id="inksheet-chat-messages" class="relative flex-1 overflow-y-auto p-4 flex flex-col bg-[#F7F7F4]">
          <div id="inksheet-chat-messages-inner" class="mt-auto space-y-3"></div>
        </div>

        <!-- Quick Prompts -->
        <div id="inksheet-chat-quick" class="px-3 py-2 bg-white border-t border-[#E5E7EB] flex gap-1.5 overflow-x-auto shrink-0"></div>

        <!-- Input Form -->
        <form id="inksheet-chat-form" class="p-3 bg-white border-t border-[#E5E7EB] flex items-end gap-2 shrink-0">
          <textarea
            id="inksheet-chat-input"
            rows="1"
            placeholder="Type your message..."
            class="flex-1 resize-none rounded-xl border border-[#E5E7EB] bg-[#F7F7F4] px-3 py-2 text-xs text-[#07182D] placeholder:text-slate-400 focus:bg-white focus:border-[#FF9700] focus:outline-none max-h-24"
          ></textarea>
          <button
            id="inksheet-chat-send"
            type="submit"
            class="w-9 h-9 rounded-xl bg-[#FF9700] hover:bg-[#e68800] disabled:opacity-50 text-[#07182D] flex items-center justify-center shrink-0 transition cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">send</span>
          </button>
        </form>
      </div>

      <!-- Floating Launcher Button (Icon Only) -->
      <button
        id="inksheet-chat-toggle"
        aria-label="Open INKSHEET Chat"
        class="w-14 h-14 rounded-full bg-[#07182D] hover:bg-[#0f294a] text-[#FF9700] flex items-center justify-center shadow-xl border-2 border-[#FF9700]/80 transition-all hover:scale-105 cursor-pointer"
      >
        <span class="material-symbols-outlined text-[26px]">chat</span>
      </button>
    `;

    document.body.appendChild(root);
    bindEvents();
    renderQuickPrompts();
    renderMessages();
  }

  function populateSettings() {
    const cfg = getConfig();
    const select = document.getElementById("inksheet-chat-model-select");
    const keyInput = document.getElementById("inksheet-chat-key-input");

    if (select) {
      const models = cfg.availableModels || [{ id: cfg.model, label: cfg.model }];
      const current = getSavedModel();
      select.innerHTML = models
        .map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === current ? "selected" : ""}>${escapeHtml(m.label)}</option>`)
        .join("");
    }
    if (keyInput) {
      keyInput.value = getSavedApiKey();
    }
  }

  function renderQuickPrompts() {
    const container = document.getElementById("inksheet-chat-quick");
    if (!container) return;
    container.innerHTML = QUICK_PROMPTS.map(
      (q) =>
        `<button type="button" class="inksheet-quick-btn whitespace-nowrap px-2.5 py-1 rounded-full bg-[#F7F7F4] hover:bg-[#FF9700]/15 border border-[#E5E7EB] hover:border-[#FF9700] text-[11px] font-semibold text-[#07182D] transition cursor-pointer">${escapeHtml(q)}</button>`
    ).join("");

    container.querySelectorAll(".inksheet-quick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sendUserMessage(btn.textContent);
      });
    });
  }

  function renderMessages() {
    const scrollBox = document.getElementById("inksheet-chat-messages");
    const container = document.getElementById("inksheet-chat-messages-inner");
    if (!scrollBox || !container) return;

    const html = state.messages
      .map((msg, idx) => {
        const isLast = idx === state.messages.length - 1;
        if (msg.role === "user") {
          return `
            <div ${isLast ? 'data-last-msg="true"' : ''} class="flex justify-end">
              <div class="max-w-[85%] rounded-2xl rounded-br-sm bg-[#07182D] text-white px-3.5 py-2.5 text-xs leading-relaxed shadow-sm">
                ${escapeHtml(msg.content).replace(/\n/g, "<br>")}
              </div>
            </div>`;
        }

        const matchedProducts = extractReferencedProducts(msg.content);
        const productCards = matchedProducts.length
          ? `<div class="mt-2.5 space-y-1.5">${matchedProducts
              .map(
                (p) => `
                <button type="button" data-product-id="${p.id}" class="inksheet-chat-prod-btn w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F7F7F4] hover:bg-[#FF9700]/10 border border-[#E5E7EB] hover:border-[#FF9700] transition cursor-pointer">
                  <div class="min-w-0">
                    <div class="text-[11px] font-bold text-[#07182D] truncate">${escapeHtml(p.title)}</div>
                    <div class="text-[10px] text-slate-500">₹${p.price} · ${escapeHtml(p.spec || p.catName || "")}</div>
                  </div>
                  <span class="text-[10px] font-bold text-[#FF9700] shrink-0">View →</span>
                </button>`
              )
              .join("")}</div>`
          : "";

        return `
          <div ${isLast ? 'data-last-msg="true"' : ''} class="flex justify-start">
            <div class="max-w-[88%] rounded-2xl rounded-bl-sm bg-white border border-[#E5E7EB] text-[#07182D] px-3.5 py-2.5 text-xs leading-relaxed shadow-sm space-y-1">
              <div>${formatMessageHtml(msg.content)}</div>
              ${productCards}
            </div>
          </div>`;
      })
      .join("");

    const typingHtml = state.isLoading
      ? `<div class="flex justify-start">
          <div class="rounded-2xl rounded-bl-sm bg-white border border-[#E5E7EB] px-3.5 py-2.5 shadow-sm flex items-center gap-1.5">
            <span class="inksheet-chat-dot"></span>
            <span class="inksheet-chat-dot"></span>
            <span class="inksheet-chat-dot"></span>
          </div>
        </div>`
      : "";

    container.innerHTML = html + typingHtml;
    requestAnimationFrame(() => {
      const lastMsg = state.messages[state.messages.length - 1];
      const lastEl = container.querySelector('[data-last-msg="true"]');
      if (!state.isLoading && lastMsg && lastMsg.role === "assistant" && state.messages.length > 1 && lastEl) {
        lastEl.scrollIntoView({ block: "start", behavior: "auto" });
      } else {
        scrollBox.scrollTop = scrollBox.scrollHeight;
      }
    });

    container.querySelectorAll(".inksheet-chat-prod-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-product-id"));
        if (typeof openProductDetailById === "function") {
          openProductDetailById(id);
          togglePanel(false);
        } else if (typeof openProductModal === "function") {
          openProductModal(id);
          togglePanel(false);
        }
      });
    });
  }

  async function sendUserMessage(text) {
    const trimmed = (text || "").trim();
    if (!trimmed || state.isLoading) return;

    state.messages.push({ role: "user", content: trimmed });
    state.isLoading = true;
    renderMessages();

    const input = document.getElementById("inksheet-chat-input");
    if (input) {
      input.value = "";
      input.style.height = "auto";
    }

    try {
      const history = state.messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-12);
      const reply = await callGroqChat(history);
      state.messages.push({ role: "assistant", content: reply });
    } catch (err) {
      if (err.message === "NO_API_KEY") {
        state.showSettings = true;
        document.getElementById("inksheet-chat-settings")?.classList.remove("hidden");
        state.messages.push({
          role: "assistant",
          content:
            "To chat locally, please paste your **Groq API Key** (`gsk_...`) in the settings panel above and click **Save**. (In production on Azure Static Web Apps, set `GROQ_API_KEY` in Environment Variables.)"
        });
      } else {
        state.messages.push({
          role: "assistant",
          content: `Sorry, I couldn't reach Groq right now: \`${err.message}\``
        });
      }
    } finally {
      state.isLoading = false;
      renderMessages();
    }
  }

  function togglePanel(forceOpen) {
    const panel = document.getElementById("inksheet-chat-panel");
    if (!panel) return;
    state.isOpen = typeof forceOpen === "boolean" ? forceOpen : !state.isOpen;
    panel.classList.toggle("hidden", !state.isOpen);
    if (state.isOpen) {
      setTimeout(() => document.getElementById("inksheet-chat-input")?.focus(), 50);
    }
  }

  function bindEvents() {
    document.getElementById("inksheet-chat-toggle")?.addEventListener("click", () => togglePanel());
    document.getElementById("inksheet-chat-close")?.addEventListener("click", () => togglePanel(false));

    document.getElementById("inksheet-chat-clear")?.addEventListener("click", () => {
      state.messages = [
        {
          role: "assistant",
          content: "Chat cleared. How can I help with your INKSHEET print order today?"
        }
      ];
      renderMessages();
    });

    const form = document.getElementById("inksheet-chat-form");
    const input = document.getElementById("inksheet-chat-input");

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      sendUserMessage(input?.value);
    });

    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendUserMessage(input.value);
      } else if (e.key === "Escape") {
        togglePanel(false);
      }
    });

    input?.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 96) + "px";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createWidget);
  } else {
    createWidget();
  }
})();
