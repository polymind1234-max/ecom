const RAW_CLIENT_BUILD_ID =
  typeof __ECOM_BUILD_ID__ !== 'undefined' ? String(__ECOM_BUILD_ID__ || '') : '';

let baselineBuildId: string =
  RAW_CLIENT_BUILD_ID && RAW_CLIENT_BUILD_ID !== 'dev' ? RAW_CLIENT_BUILD_ID : '';

let upgradeInFlight = false;
let checkInFlight = false;

export function getClientBuildId(): string {
  return baselineBuildId || RAW_CLIENT_BUILD_ID || 'dev';
}

export async function triggerSelfUpdateReload(newBuildId: string): Promise<void> {
  if (typeof window === 'undefined' || upgradeInFlight) return;
  if (!newBuildId || newBuildId === 'dev') return;

  try {
    const lastId = window.sessionStorage.getItem('ecom_version_reload_id') || '';
    const lastTs = Number(window.sessionStorage.getItem('ecom_version_reload_ts') || '0');
    const now = Date.now();
    if (lastId === newBuildId && now - lastTs < 8000) {
      return;
    }
    upgradeInFlight = true;
    window.sessionStorage.setItem('ecom_version_reload_id', newBuildId);
    window.sessionStorage.setItem('ecom_version_reload_ts', String(now));
    window.sessionStorage.setItem('ecom_sw_reload_ts', String(now));
  } catch {
    upgradeInFlight = true;
  }

  try {
    if ('caches' in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map((name) => window.caches.delete(name)));
    }
  } catch {
    // Ignore Cache Storage deletion failures
  }

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            await reg.update();
          } catch {
            // Ignore SW registration update errors
          }
        })
      );
    }
  } catch {
    // Ignore Service Worker access failures
  }

  window.location.reload();
}

export function handleServerBuildId(serverBuildId?: string | null): void {
  const clean = (serverBuildId || '').trim();
  if (!clean || clean === 'dev') return;

  if (!baselineBuildId) {
    baselineBuildId = clean;
    return;
  }

  if (clean !== baselineBuildId) {
    void triggerSelfUpdateReload(clean);
  }
}

export async function checkForNewAppBuild(): Promise<void> {
  if (typeof window === 'undefined' || checkInFlight || upgradeInFlight) return;
  if (navigator.onLine === false) return;
  checkInFlight = true;
  try {
    const res = await fetch(`/api/version?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return;
    const data = (await res.json()) as { buildId?: string };
    if (data?.buildId) {
      handleServerBuildId(data.buildId);
    }
  } catch {
    // Ignore transient offline / network checks
  } finally {
    checkInFlight = false;
  }
}
