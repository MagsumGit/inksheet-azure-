// Shopify Storefront API configuration for INKSHEET Azure Static Web App
window.INKSHEET_SHOPIFY_CONFIG = {
  storeDomain: "qwi1cx-sx.myshopify.com",
  apiVersion: "2025-01",
  // Paste your Shopify Headless Public Access Token below (safe for client-side use)
  storefrontPublicToken: "2ba3e6ce07e87743f8e95d78ab80bf28",
  customerAccount: {
    shopId: "101725503784",
    clientId: "784077ff-e789-4348-9b00-98dd844269d6",
    authorizeUrl: "https://shopify.com/authentication/101725503784/oauth/authorize",
    tokenUrl: "https://shopify.com/authentication/101725503784/oauth/token",
    logoutUrl: "https://shopify.com/authentication/101725503784/logout",
    apiUrl: "https://shopify.com/101725503784/account/customer/api/2025-01/graphql"
  }
};

/**
 * Query the Shopify Storefront GraphQL API from the Azure frontend.
 * @param {string} query - GraphQL query or mutation string
 * @param {object} [variables] - Optional GraphQL variables
 * @returns {Promise<object>}
 */
async function fetchShopifyStorefront(query, variables = {}) {
  const { storeDomain, apiVersion, storefrontPublicToken } = window.INKSHEET_SHOPIFY_CONFIG;
  if (!storefrontPublicToken) {
    throw new Error("Missing storefrontPublicToken in shopify-config.js");
  }

  const response = await fetch(`https://${storeDomain}/api/${apiVersion}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Storefront-Access-Token": storefrontPublicToken
    },
    body: JSON.stringify({ query, variables })
  });

  if (!response.ok) {
    throw new Error(`Shopify Storefront API error: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

function base64UrlEncode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function randomUrlSafeString(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function generatePkceChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(digest);
}

/**
 * Redirect the buyer to Shopify's Customer Account API OAuth 2.0 + PKCE login page.
 * Shopify sends the real 6-digit email verification code or Shop login there.
 */
async function startShopifyCustomerLogin(loginHintEmail = "") {
  const cfg = window.INKSHEET_SHOPIFY_CONFIG?.customerAccount;
  if (!cfg?.clientId || !cfg?.authorizeUrl) {
    throw new Error("Missing customerAccount configuration in shopify-config.js");
  }

  const verifier = randomUrlSafeString(48);
  const challenge = await generatePkceChallenge(verifier);
  const state = randomUrlSafeString(24);
  const nonce = randomUrlSafeString(24);
  const redirectUri = window.location.origin;

  sessionStorage.setItem("inksheet_pkce_verifier", verifier);
  sessionStorage.setItem("inksheet_oauth_state", state);

  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set("scope", "openid email customer-account-api:full");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (loginHintEmail) {
    url.searchParams.set("login_hint", loginHintEmail);
  }

  window.location.href = url.toString();
}

/**
 * Query the authenticated customer's profile from Shopify's Customer Account GraphQL API.
 */
async function fetchShopifyCustomerProfile(accessToken) {
  const cfg = window.INKSHEET_SHOPIFY_CONFIG?.customerAccount;
  if (!cfg?.apiUrl || !accessToken) return null;

  const res = await fetch(cfg.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": accessToken
    },
    body: JSON.stringify({
      query: `{
        customer {
          firstName
          lastName
          emailAddress { emailAddress }
          phoneNumber { phoneNumber }
          addresses(first: 10) {
            nodes {
              id
              name
              formatted
              phoneNumber
            }
          }
          orders(first: 20, sortKey: PROCESSED_AT, reverse: true) {
            nodes {
              id
              name
              processedAt
              financialStatus
              fulfillments(first: 1) {
                nodes { status }
              }
              totalPrice {
                amount
                currencyCode
              }
              lineItems(first: 10) {
                nodes {
                  title
                  quantity
                }
              }
            }
          }
        }
      }`
    })
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.data?.customer || null;
}

/**
 * Handle OAuth callback (?code=...) or restore saved customer session on page load.
 */
async function handleShopifyCustomerCallback() {
  const cfg = window.INKSHEET_SHOPIFY_CONFIG?.customerAccount;
  if (!cfg?.clientId || !cfg?.tokenUrl) return null;

  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");

  if (code) {
    const expectedState = sessionStorage.getItem("inksheet_oauth_state");
    const verifier = sessionStorage.getItem("inksheet_pkce_verifier");
    sessionStorage.removeItem("inksheet_oauth_state");
    sessionStorage.removeItem("inksheet_pkce_verifier");

    if (!verifier || (expectedState && state !== expectedState)) {
      console.warn("Shopify OAuth state mismatch");
      return null;
    }

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: cfg.clientId,
      redirect_uri: window.location.origin,
      code,
      code_verifier: verifier
    });

    const tokenRes = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });

    if (tokenRes.ok) {
      const tokenData = await tokenRes.json();
      if (tokenData.access_token) {
        localStorage.setItem("inksheet_customer_access_token", tokenData.access_token);
      }
      if (tokenData.id_token) {
        localStorage.setItem("inksheet_customer_id_token", tokenData.id_token);
      }
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    }
  }

  const savedToken = localStorage.getItem("inksheet_customer_access_token");
  if (!savedToken) return null;

  const customer = await fetchShopifyCustomerProfile(savedToken);
  if (!customer) {
    localStorage.removeItem("inksheet_customer_access_token");
    localStorage.removeItem("inksheet_customer_id_token");
    return null;
  }
  return customer;
}

function shopifyCustomerLogout() {
  const cfg = window.INKSHEET_SHOPIFY_CONFIG?.customerAccount;
  const idToken = localStorage.getItem("inksheet_customer_id_token");
  localStorage.removeItem("inksheet_customer_access_token");
  localStorage.removeItem("inksheet_customer_id_token");

  if (cfg?.logoutUrl && idToken) {
    const url = new URL(cfg.logoutUrl);
    url.searchParams.set("id_token_hint", idToken);
    url.searchParams.set("post_logout_redirect_uri", window.location.origin);
    window.location.href = url.toString();
  }
}
