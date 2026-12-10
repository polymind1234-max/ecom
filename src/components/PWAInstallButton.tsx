import React, { useEffect, useRef, useState } from 'react';
import { Download, Smartphone, Share2, Check, X, WifiOff, Monitor } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { copyTextToClipboard } from '../utils/format';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'card';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'topbar',
  label = 'Create Shortcut',
}) => {
  const { hasNativePrompt, isInstalled, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showGuideModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuideModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuideModal]);

  if (isInstalled) {
    return variant === 'card' ? (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
        <Check className="h-4 w-4 shrink-0" />
        <span>ecom App Installed</span>
      </div>
    ) : null;
  }

  const handleClick = async () => {
    const result = await install();
    if (result === 'manual_guide') {
      setShowGuideModal(true);
    }
  };

  const handleCopyUrl = async () => {
    const ok = await copyTextToClipboard(window.location.origin);
    if (!ok) return;
    setCopiedUrl(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <>
      {variant === 'topbar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0064D2] px-2 sm:px-2.5 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-[#0051ab] whitespace-nowrap max-w-full shrink-0"
          title="Install ecom App or Add Shortcut to Home Screen"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{hasNativePrompt ? 'Install App' : label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0064D2] px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0051ab]"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>{hasNativePrompt ? 'Download / Install App' : 'Create Shortcut / Install App'}</span>
        </button>
      )}

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add ecom Shortcut"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0064D2]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Add ecom Shortcut / Download App
                  </h3>
                  <p className="text-xs text-slate-500">
                    Launch ecom directly from your home screen or desktop
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900">
                  <Smartphone className="h-3.5 w-3.5 text-[#0064D2]" />
                  Android (Chrome / Edge)
                </div>
                <p>
                  Tap the browser menu <strong>⋮</strong> → <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900">
                  <Share2 className="h-3.5 w-3.5 text-[#0064D2]" />
                  iPhone / iPad (Safari)
                </div>
                <p>
                  Tap the <strong>Share</strong> icon in Safari, scroll down, and tap{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900">
                  <Monitor className="h-3.5 w-3.5 text-[#0064D2]" />
                  Desktop (Chrome / Edge)
                </div>
                <p>
                  Click the <strong>Install icon</strong> in the address bar, or open menu{' '}
                  <strong>⋮ → Cast, save, and share → Create shortcut…</strong>
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedUrl ? 'Link Copied!' : 'Copy App Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-[#0064D2] px-4 py-2 text-xs font-bold text-white hover:bg-[#0051ab]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div className="flex items-center justify-center gap-2 bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>You are offline — showing cached ecom marketplace data.</span>
    </div>
  );
};
