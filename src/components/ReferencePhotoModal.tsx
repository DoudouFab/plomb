import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { AuditSummary } from '../data/defaultSchema';
import { REFERENCE_PHOTO_URL } from '../types/plumbing';

interface ReferencePhotoModalProps {
  open: boolean;
  onClose: () => void;
  audit: AuditSummary;
}

export const ReferencePhotoModal: React.FC<ReferencePhotoModalProps> = ({
  open,
  onClose,
  audit,
}) => {
  const [zoomed, setZoomed] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Croquis d’origine
            </h2>
            <p className="text-xs text-slate-500">
              Photo de référence comparée aux collecteurs actuels du projet
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              {zoomed ? 'Ajuster' : 'Agrandir'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_280px]">
          <div className="overflow-auto bg-slate-100 p-4 flex items-start justify-center">
            <img
              src={REFERENCE_PHOTO_URL}
              alt="Croquis manuscrit du réseau d'eau"
              className={`rounded border border-slate-200 bg-white transition-transform duration-200 ${
                zoomed ? 'w-[140%] max-w-none' : 'max-h-[72vh] w-auto object-contain'
              }`}
            />
          </div>

          <div className="border-t md:border-t-0 md:border-l border-slate-200 p-4 overflow-y-auto space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Relevé papier (haut gauche)
              </h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1.5 text-left font-medium">Calibre</th>
                    <th className="py-1.5 text-right font-medium">Papier</th>
                    <th className="py-1.5 text-right font-medium">Actuel</th>
                    <th className="py-1.5 text-right font-medium">Écart</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums divide-y divide-slate-100">
                  {audit.collectorComparison.map((row) => (
                    <tr key={row.ways}>
                      <td className="py-1.5 text-slate-800">{row.ways} voies</td>
                      <td className="py-1.5 text-right text-slate-500">{row.handDrawn}</td>
                      <td className="py-1.5 text-right font-medium text-slate-900">
                        {row.current}
                      </td>
                      <td
                        className={`py-1.5 text-right font-medium ${
                          row.diff === 0
                            ? 'text-emerald-700'
                            : row.diff > 0
                            ? 'text-[#174A86]'
                            : 'text-amber-700'
                        }`}
                      >
                        {row.diff === 0 ? 'OK' : row.diff > 0 ? `+${row.diff}` : row.diff}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-xs text-slate-600 space-y-2 border-t border-slate-200 pt-3 leading-relaxed">
              <p>
                <strong>Points vérifiés :</strong>
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-500">
                <li>Bas : collecteur 5 voies (Pompes Ø26) + collecteur 5 voies (Compteur Ø26).</li>
                <li>Caves/ext. : arrivée Ø26 vers Shell Ø16, Ch. E Ø26, Ext. AR Ø16, Ext. AV Ø16.</li>
                <li>Rez cuisine : Éviers + L-V + Attente EF ajoutée en v2 (3 voies).</li>
                <li>Étage : nourrice 4 voies (froid & chaud) vers 2°, SDB bain, SDB douche.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
