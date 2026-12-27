let deferredInstallPrompt = null;

export function initPwaInstallListener() {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Tahan banner bawaan agar tidak muncul sebagai pop-up di awal
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
  });
}

export function isRunningStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

export function canTriggerInstallPrompt() {
  return Boolean(deferredInstallPrompt);
}

export async function triggerInstallPrompt() {
  if (!deferredInstallPrompt) return 'unavailable';
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  return choice.outcome; // 'accepted' | 'dismissed'
}

export function shouldShowInstallCardAfterTryout() {
  if (isRunningStandalone()) return false;
  if (localStorage.getItem('skb_first_tryout_done') !== '1') return false;
  return canTriggerInstallPrompt() || isIOSDevice();
}