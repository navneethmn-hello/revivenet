import React, { useEffect, useState } from 'react';
import { Smartphone, Download, WifiOff, X, Check, Share } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'revive_pwa_banner_dismissed';

export const PWAInstallBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos && !isInstalled) {
      setShowIosGuide((prev) => !prev);
    }
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  if (isOffline) {
    return (
      <div
        role="status"
        className="bg-[#ffe17c] text-black text-xs py-2 px-4 border-b-2 border-black"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 font-bold">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You&apos;re offline — cached DIY guides and local triage remain available.</span>
        </div>
      </div>
    );
  }

  const canShowInstall = !isDismissed && !isInstalled && (Boolean(deferredPrompt) || isIos);
  if (!canShowInstall) return null;

  return (
    <div className="bg-[#171e19] text-white text-xs py-2.5 px-4 border-b-2 border-black">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-5 h-5 bg-[#ffe17c] text-black border border-black rounded-md flex items-center justify-center shrink-0">
            <Smartphone className="w-3.5 h-3.5" />
          </span>
          <span>
            <strong className="text-[#ffe17c] font-bold">Install Revive Network:</strong>{' '}
            {showIosGuide ? (
              <span className="inline-flex items-center gap-1">
                Tap <Share className="w-3.5 h-3.5 inline text-[#ffe17c]" /> Share then &ldquo;Add to Home Screen&rdquo;.
              </span>
            ) : (
              'Add to your home screen for fast offline DIY guides & instant triage.'
            )}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {!isInstalled ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-3 py-1 bg-white text-black hover:bg-[#ffe17c] border-2 border-black rounded-lg font-bold flex items-center gap-1 transition-colors text-[11px] min-h-[32px]"
            >
              <Download className="w-3 h-3" />
              <span>{isIos && !deferredPrompt ? 'How to Install' : 'Install App'}</span>
            </button>
          ) : (
            <span className="text-[#b7c6c2] flex items-center gap-1 text-[11px] font-bold">
              <Check className="w-3 h-3" />
              <span>Installed</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            className="text-[#b7c6c2] hover:text-[#ffe17c] p-1"
            aria-label="Dismiss install banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
