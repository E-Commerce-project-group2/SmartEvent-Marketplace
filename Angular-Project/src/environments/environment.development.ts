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
  ai: { ollamaBase: '/ollama', comfyBase: '/comfy' },
  firebase: {
    apiKey: 'AIzaSyCvFHESj_AUB8JmGayOZeSsN86Cd1PrDBA',
    authDomain: 'smartevent-marketplace.firebaseapp.com',
    projectId: 'smartevent-marketplace',
    appId: '1:481684133163:web:a3e3eeaa4ba732ba6a216e',
  },
};
