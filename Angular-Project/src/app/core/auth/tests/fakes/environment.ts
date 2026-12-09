// Test-only environment: a fake Firebase config so AuthService starts. The real environment files are never used here.
export const environment = {
  production: false,
  externalApiUrl: '',
  passkeyProviderId: '',
  mockApi: { baseUrl: 'http://unit-test.invalid' },
  ai: { ollamaBase: '/ollama', comfyBase: '/comfy' },
  firebase: { apiKey: 'unit-test-key', authDomain: 'unit-test.invalid', projectId: 'unit-test', appId: 'unit-test' },
};
