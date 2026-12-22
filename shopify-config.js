// Shopify Storefront API configuration for INKSHEET Azure Static Web App
window.INKSHEET_SHOPIFY_CONFIG = {
  storeDomain: "qwi1cx-sx.myshopify.com",
  apiVersion: "2025-01",
  // Paste your Shopify Headless Public Access Token below (safe for client-side use)
  storefrontPublicToken: "2ba3e6ce07e87743f8e95d78ab80bf28"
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
