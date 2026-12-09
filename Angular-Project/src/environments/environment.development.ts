// Firebase is used ONLY for Authentication (login/register). Paste the Web App config from
// Firebase console > Project settings > Your apps. This config is public by design.
// Never put private keys or passwords in frontend code.
export const environment = {
  production: false,
  externalApiUrl: '',
  // Optional external passkey provider for password-free sign in: the Firebase id of an OpenID Connect
  // provider that supports passkeys (for example 'oidc.passkey'). Public value, no secret. See
  // docs/BIOMETRICS-DECISION.md. Empty = passkeys only unlock a session already saved on the device.
  passkeyProviderId: '',
  // MockAPI project 1 (users, companies). Public URL, no secrets.
  mockApi: { baseUrl: 'https://6b150c83aa93651fbc361e95.mockapi.io' },
  // Currency conversion for display (requirement #31). Empty = JOD only. Set it ONLY to an approved source that returns
  // { base: 'JOD', asOf, source, rates: { USD: 1.41, ... } } (1 JOD = rate units); a table that does not match is ignored.
  exchangeRates: { url: 'https://open.er-api.com/v6/latest/JOD', maxAgeHours: 48 }, // C46: approved by Tariq 2026-12-09; display only, JOD is charged
  // shared AI audit resource (docs/EXTERNAL-ACTIVATION.md); empty = local telemetry only
  aiAuditUrl: '',
  // Disputes resource (a MockAPI collection created by the team). Empty = the disputes pages say they are not set up yet.
  disputesUrl: '',
  // Decision 18 FAQ resource (a MockAPI collection created by the team, docs/EXTERNAL-ACTIVATION.md). Empty = built-in public FAQ only.
  faqUrl: '',
  ai: { ollamaBase: '/ollama', comfyBase: '/comfy' },
  firebase: {
    apiKey: 'AIzaSyCvFHESj_AUB8JmGayOZeSsN86Cd1PrDBA',
    authDomain: 'smartevent-marketplace.firebaseapp.com',
    projectId: 'smartevent-marketplace',
    appId: '1:481684133163:web:a3e3eeaa4ba732ba6a216e',
  },
};
