import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  FolderPlus,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SavedCloudProject } from '../services/cloudProjects';

interface ProjectsModalProps {
  open: boolean;
  user: User | null;
  authReady: boolean;
  activeProjectId: string | null;
  activeProjectName: string;
  isDirty: boolean;
  busy: boolean;
  projects: SavedCloudProject[];
  errorMsg: string | null;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefresh: () => void;
  onSaveCurrent: () => void;
  onSaveAsNew: (name: string) => void;
  onOpenProject: (project: SavedCloudProject) => void;
  onCreateNewProject: (name: string) => void;
  onDuplicateProject: (project: SavedCloudProject) => void;
  onDeleteProject: (projectId: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  user,
  authReady,
  activeProjectId,
  activeProjectName,
  isDirty,
  busy,
  projects,
  errorMsg,
  onClose,
  onSignIn,
  onSignOut,
  onRefresh,
  onSaveCurrent,
  onSaveAsNew,
  onOpenProject,
  onCreateNewProject,
  onDuplicateProject,
  onDeleteProject,
}) => {
  const [newName, setNewName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modeNew, setModeNew] = useState<'none' | 'saveAs' | 'fresh'>('none');

  if (!open) return null;

  const formatDate = (ms: number) => {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  };

  const handleConfirmForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    if (modeNew === 'saveAs') onSaveAsNew(cleaned);
    else if (modeNew === 'fresh') onCreateNewProject(cleaned);
    setNewName('');
    setModeNew('none');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-t-xl sm:rounded-lg shadow-2xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Cloud className="w-4 h-4 text-[#174A86] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              Mes projets synchronisés
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md hover:bg-slate-100"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {!authReady ? (
            <p className="text-xs text-slate-500 text-center py-6">
              Chargement du compte…
            </p>
          ) : !user ? (
            <div className="space-y-4 py-2">
              <div className="text-xs text-slate-600 leading-relaxed space-y-1.5">
                <p>
                  Connectez-vous avec votre compte Google pour enregistrer plusieurs
                  projets et <strong>reprendre automatiquement le dernier projet</strong>{' '}
                  sur PC, tablette ou smartphone.
                </p>
                <p className="text-slate-500">
                  Mode économe activé : aucune écoute en continu, lectures et
                  écritures uniquement à la demande (ou en quittant l’onglet si modifié).
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                Se connecter avec Google
              </button>
            </div>
          ) : (
            <>
              {/* Account bar */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {user.email} · Sync à la demande
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={busy}
                    className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
                    title="Actualiser la liste (1 lecture)"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Déconnexion</span>
                  </button>
                </div>
              </div>

              {/* Quick actions for current project */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500">Projet actif</span>
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {activeProjectName}
                      {isDirty && (
                        <span className="ml-2 text-amber-700 font-medium">
                          · non enregistré
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSaveCurrent}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] disabled:opacity-50 shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Sauver
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModeNew('saveAs');
                      setNewName(`${activeProjectName} (copie)`);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Enregistrer sous…
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModeNew('fresh');
                      setNewName('Nouveau chantier');
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#174A86] bg-white border border-[#174A86]/25 rounded-md hover:bg-blue-50"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Nouveau projet
                  </button>
                </div>

                {modeNew !== 'none' && (
                  <form onSubmit={handleConfirmForm} className="flex gap-2 pt-2 border-t border-slate-200">
                    <input
                      type="text"
                      autoFocus
                      maxLength={100}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Nom du projet"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                    />
                    <button
                      type="submit"
                      disabled={busy || !newName.trim()}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] disabled:opacity-40"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setModeNew('none')}
                      className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900"
                    >
                      Annuler
                    </button>
                  </form>
                )}
              </div>

              {/* Saved projects list */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
                  <span>Enregistrés dans le cloud ({projects.length})</span>
                  <span>Dernière modif.</span>
                </div>

                {projects.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6 border border-dashed border-slate-200 rounded-md">
                    Aucun projet enregistré pour l’instant. Cliquez sur « Sauver ».
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                    {projects.map((p) => {
                      const isActive = p.id === activeProjectId;
                      const confirming = confirmDeleteId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                            isActive ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenProject(p)}
                            disabled={busy}
                            className="flex-1 min-w-0 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              {isActive && (
                                <Check className="w-3.5 h-3.5 text-[#174A86] shrink-0" />
                              )}
                              <span
                                className={`text-xs truncate ${
                                  isActive
                                    ? 'font-semibold text-[#174A86]'
                                    : 'font-medium text-slate-900'
                                }`}
                              >
                                {p.name}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatDate(p.updatedAtMs)}
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {confirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteProject(p.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 rounded hover:bg-red-700"
                                >
                                  Suppr.
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 text-[11px] text-slate-600"
                                >
                                  Non
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onDuplicateProject(p)}
                                  disabled={busy}
                                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                                  title="Dupliquer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(p.id)}
                                  disabled={busy}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
