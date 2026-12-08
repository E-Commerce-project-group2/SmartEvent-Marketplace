// No secrets here. Firebase web config is public by design (restrict it by authorized domains).
// Any private key (External API, etc.) must never be placed in frontend code.
export const environment = {
  production: false,
  externalApiUrl: '',
  ai: { ollamaBase: '/ollama', comfyBase: '/comfy' },
  firebase: { apiKey: '', authDomain: '', projectId: '', appId: '' },
  adminEmails: [] as string[],
};
