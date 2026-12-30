import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#174A86] bg-blue-50/80 border border-[#174A86]/25 rounded-md hover:bg-blue-100/80 transition-colors whitespace-nowrap shrink-0"
        title="Installer PlombPlan comme application"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Installer</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#174A86] bg-blue-50/80 border border-[#174A86]/25 rounded-md hover:bg-blue-100/80 transition-colors whitespace-nowrap shrink-0"
          title="Installer sur iPhone / iPad"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Installer</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-lg bg-white border border-slate-200 p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Installer sur iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 space-y-2 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#174A86]">1.</span>
                  <span>
                    Appuyez sur le bouton <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#174A86]" />{' '}
                    <strong>Partager</strong> dans la barre de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#174A86]">2.</span>
                  <span>
                    Faites défiler et choisissez <strong>Sur l’écran d’accueil</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#174A86]">3.</span>
                  <span>Validez avec <strong>Ajouter</strong> en haut à droite.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e]"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
