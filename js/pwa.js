export function isPWAInstalled() {
  const mqStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const mqFullscreen = window.matchMedia('(display-mode: fullscreen)').matches;
  const iosStandalone = window.navigator.standalone === true;
  return mqStandalone || mqFullscreen || iosStandalone;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.register('/sw.js').then((reg) => {
    const showUpdate = (worker) => {
      const banner = document.getElementById('update-banner');
      const btn = document.getElementById('btn-apply-update');
      if (!banner || !btn) return;
      banner.classList.remove('hidden');
      btn.onclick = () => {
        worker.postMessage({ type: 'SKIP_WAITING' });
      };
    };

    if (reg.waiting) showUpdate(reg.waiting);

    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdate(newWorker);
        }
      });
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }).catch(() => {});
}

export function initPWAGate(onUnlocked) {
  registerServiceWorker();

  const lockScreen = document.getElementById('pwa-lock-screen');
  const btnInstall = document.getElementById('btn-install-pwa');
  const installDone = document.getElementById('install-done-box');

  if (isPWAInstalled()) {
    lockScreen.classList.add('hidden');
    setupLandscapeGuard();
    onUnlocked();
    return;
  }

  // Strictly keep game locked in standard browser
  lockScreen.classList.remove('hidden');

  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    btnInstall.classList.remove('hidden');
  });

  btnInstall.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      btnInstall.classList.add('hidden');
      installDone.classList.remove('hidden');
    }
    deferredPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    btnInstall.classList.add('hidden');
    installDone.classList.remove('hidden');
  });
}

export function setupLandscapeGuard() {
  const overlay = document.getElementById('rotate-overlay');
  const btnForce = document.getElementById('btn-force-landscape');

  const checkOrientation = () => {
    const isPortrait = window.innerHeight > window.innerWidth;
    if (isPortrait) {
      overlay.classList.remove('hidden');
    } else {
      overlay.classList.add('hidden');
    }
  };

  btnForce.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {}
    checkOrientation();
  });

  window.addEventListener('resize', checkOrientation);
  window.addEventListener('orientationchange', checkOrientation);
  checkOrientation();
}
