/**
 * Service-worker registration for the offline app shell.
 *
 * Registration only happens in production builds: the development server
 * serves fresh modules on every request, and a caching worker there would
 * only cause confusion. Failure to register is non-fatal — the app is a
 * fully functional website without it.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is an enhancement; never break the app for it.
    });
  });
}
