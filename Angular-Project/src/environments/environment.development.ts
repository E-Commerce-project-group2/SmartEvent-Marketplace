// Firebase is used ONLY for Authentication (login/register). Paste the Web App config from
// Firebase console > Project settings > Your apps. This config is public by design.
// Never put private keys or passwords in frontend code.
export const environment = {
  production: false,
  externalApiUrl: '',
  ai: { ollamaBase: '/ollama', comfyBase: '/comfy' },
  firebase: {
    apiKey: 'AIzaSyCvFHESj_AUB8JmGayOZeSsN86Cd1PrDBA',
    authDomain: 'smartevent-marketplace.firebaseapp.com',
    projectId: 'smartevent-marketplace',
    appId: '1:481684133163:web:a3e3eeaa4ba732ba6a216e',
  },
};
