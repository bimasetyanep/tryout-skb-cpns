export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', async () => {
    try {
      const base = import.meta.env.BASE_URL || './';
      const swUrl = `${base}sw.js`;
      await navigator.serviceWorker.register(swUrl, { scope: base });
    } catch (err) {
      console.warn('Registrasi Service Worker dilewati:', err.message);
    }
  });
}