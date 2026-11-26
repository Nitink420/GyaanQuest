import { Download, RefreshCw, WifiOff } from 'lucide-react';
import React, { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t, type Lang } from '../lib/i18n';

export const PWAInstallButton: React.FC<{ lang: Lang }> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-xl border border-[#5146E5]/25 bg-[#5146E5]/8 px-3.5 py-2 text-xs font-semibold text-[#5146E5] hover:bg-[#5146E5]/15 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-4 h-4" />
        <span>{t(lang, 'installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#20243A] hover:bg-[#FAFAF7] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Download className="w-4 h-4" />
          <span>{t(lang, 'installApp')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-[#20243A]/10">
              <h3 className="text-lg font-bold text-[#20243A]">Install GyaanQuest on iOS</h3>
              <p className="mt-2 text-sm text-[#777B8C] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#5146E5] py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

interface OfflineIndicatorProps {
  lang: Lang;
  pendingCount: number;
  onSyncNow?: () => void;
  syncing?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  lang,
  pendingCount,
  onSyncNow,
  syncing,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 flex items-center gap-3 rounded-2xl border border-[#20243A]/15 bg-white px-4 py-2.5 shadow-lg">
      {!isOnline ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#B45309]">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t(lang, 'offlineBanner')}</span>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-[#20243A] tabular-nums">
            {pendingCount} {t(lang, 'syncPending')}
          </span>
          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5146E5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'syncNow')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
