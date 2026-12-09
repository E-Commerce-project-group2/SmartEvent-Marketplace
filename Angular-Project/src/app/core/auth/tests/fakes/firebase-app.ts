// Stand-in for 'firebase/app' in the unit tests. There is no network and no Firebase project behind it.
export const getApps = (): unknown[] => [{}];
export const getApp = (): unknown => ({});
export const initializeApp = (): unknown => ({});
