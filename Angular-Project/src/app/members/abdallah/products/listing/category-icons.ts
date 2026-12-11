/**
 * PROD-03 (UX redesign): decorative icon per category, keyed by the existing `Category.icon` field (already part of
 * the data model, never rendered before this page). No icon library: a small, fixed set of simple inline SVG paths
 * for the category icon keywords this project's own categories already use, plus one fallback for any other value.
 */
export const DEFAULT_CATEGORY_ICON = 'package';

export const CATEGORY_ICON_PATHS: Record<string, string> = {
  sofa: 'M4 10V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2M3 10h18v6a1 1 0 0 1-1 1h-1v2h-2v-2H7v2H5v-2H4a1 1 0 0 1-1-1v-6z',
  speaker: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm4 3.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 2.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z',
  monitor: 'M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm6 16h6M12 17v3',
  layout: 'M3 15h18M3 15V7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v8M3 15v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3',
  palette: 'M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-5-4.5-7.7-9-7.7zM7 12a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm3-4a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm5 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm2 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z',
  camera: 'M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  package: 'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5m0 0 9-5m-9 5v8',
};
