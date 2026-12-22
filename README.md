# INKSHEET — Azure Static Web Apps Frontend

This folder (`Azure/`) is a self-contained static frontend matching the INKSHEET UI (`code.html`), ready to deploy directly to **Azure Static Web Apps** without GitHub.

## Files Included
- `index.html` — INKSHEET storefront UI
- `logo/` & `existing code/assets/` — Brand logos and category/product photography
- `staticwebapp.config.json` — Azure Static Web Apps routing fallback
- `shopify-config.js` — Shopify Storefront API helper (`qwi1cx-sx.myshopify.com`)

## Deploy to Azure Static Web Apps (Direct Upload)
1. In `shopify-config.js`, paste your **Shopify Public access token** into `storefrontPublicToken`.
2. In the Azure Portal, create a **Static Web App** (**Plan: Free**, **Source: Other**).
3. Open **Overview → Manage deployment token** and copy the token.
4. Open PowerShell inside `c:\Users\WELCOME\Desktop\INK\Azure` and run:
   ```powershell
   npx @azure/static-web-apps-cli deploy . --deployment-token "<YOUR_AZURE_DEPLOYMENT_TOKEN>" --env production
   ```
