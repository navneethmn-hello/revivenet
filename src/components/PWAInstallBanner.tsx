import React, { useState } from 'react';
import { Smartphone, Download, Wifi, WifiOff, X, Check } from 'lucide-react';

export const PWAInstallBanner: React.FC = () => {
  const [isDismissed, setIsDismissed] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isOfflineMode, setIsOfflineMode] = useState(false);

  if (isDismissed) return null;

  return (
    <div className="bg-[#171e19] text-white text-xs py-2.5 px-4 border-b-2 border-black">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-5 h-5 bg-[#ffe17c] text-black border border-black rounded-md flex items-center justify-center shrink-0">
            <Smartphone className="w-3.5 h-3.5" />
          </span>
          <span>
            <strong className="text-[#ffe17c] font-bold">Mobile-First PWA:</strong> Add Revive Network to home screen for offline DIY guides &amp; instant camera triage.
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Offline Cache Simulator Toggle */}
          <button
            onClick={() => setIsOfflineMode(!isOfflineMode)}
            className={`px-2.5 py-1 rounded-lg border-2 border-black flex items-center gap-1 transition-all text-[11px] font-bold ${
              isOfflineMode
                ? 'bg-[#ffe17c] text-black'
                : 'bg-[#272727] hover:bg-neutral-700 text-[#b7c6c2]'
            }`}
            title="Simulate offline mode caching for DIY repair guides"
          >
            {isOfflineMode ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
            <span>{isOfflineMode ? 'Simulating Offline Mode' : 'Test Offline Cache'}</span>
          </button>

          {!isInstalled ? (
            <button
              onClick={() => setIsInstalled(true)}
              className="px-3 py-1 bg-white text-black hover:bg-[#ffe17c] border-2 border-black rounded-lg font-bold flex items-center gap-1 transition-colors text-[11px]"
            >
              <Download className="w-3 h-3" />
              <span>Install PWA</span>
            </button>
          ) : (
            <span className="text-[#b7c6c2] flex items-center gap-1 text-[11px] font-bold">
              <Check className="w-3 h-3" />
              <span>Installed</span>
            </span>
          )}

          <button
            onClick={() => setIsDismissed(true)}
            className="text-[#b7c6c2] hover:text-[#ffe17c] p-0.5"
            aria-label="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
