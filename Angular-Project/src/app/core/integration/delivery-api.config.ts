/**
 * The /deliveries resource (shipments, delivery contracts and fleet vehicles, discriminated by recordType) lives on
 * its own MockAPI project, separate from the app's main 14-resource one (src/environments/environment.ts). This is
 * the single place that URL is written - previously hardcoded independently in three files (integration audit finding).
 */
export const DELIVERIES_URL = 'https://6b1945d8024dcaf4a4c20a42.mockapi.io/deliveries';
