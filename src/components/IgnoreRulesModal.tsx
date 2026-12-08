import React, { useState, useEffect, useRef } from 'react';
import { X, Filter, Loader2 } from 'lucide-react';
import { Project } from '../types';
import { IgnoreRulesEditor } from './IgnoreRulesEditor';

interface IgnoreRulesModalProps {
  project: Project;
  onClose: () => void;
  onSave: (patterns: string[]) => Promise<void> | void;
}

export const IgnoreRulesModal: React.FC<IgnoreRulesModalProps> = ({
  project,
  onClose,
  onSave,
}) => {
  const [rulesText, setRulesText] = useState(() => (project.ignorePatterns || []).join('\n'));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRulesText((project.ignorePatterns || []).join('\n'));
  }, [project.ignorePatterns]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isSaving) {
      e.stopPropagation();
      onClose();
    }
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && !isSaving) {
      onClose();
    }
  };

  const activeRules = rulesText
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg('');
    try {
      await onSave(activeRules);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '保存排除规则失败');
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ignore-rules-title"
        className="w-full max-w-2xl h-[560px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl rounded-lg flex flex-col overflow-hidden"
      >
        {/* 头部 */}
        <header className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded flex items-center justify-center bg-zinc-800/80 border border-zinc-700/60 text-zinc-300 shrink-0">
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="ignore-rules-title" className="text-sm font-semibold text-foreground">
                文件排除规则管理
              </h2>
              <p className="text-[11px] text-zinc-500 font-mono truncate max-w-xs">
                {project.name} ({project.localPath})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭"
            title="关闭 (Esc)"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* 表单主体 */}
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-5 overflow-y-auto min-h-0 flex-1 space-y-3">
            {errorMsg && (
              <div role="alert" className="p-2.5 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded text-xs">
                {errorMsg}
              </div>
            )}

            <IgnoreRulesEditor
              value={rulesText}
              onChange={setRulesText}
              localPath={project.localPath}
            />
          </div>

          {/* 底部按钮栏 */}
          <footer className="px-5 py-3 border-t border-zinc-800 flex items-center justify-end gap-2 bg-zinc-950/40 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3 py-1.5 rounded border border-zinc-800 text-zinc-300 hover:text-foreground text-xs font-medium"
            >
              关闭
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded bg-zinc-200 hover:bg-foreground text-inverse text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSaving ? '正在保存...' : '保存更改'}</span>
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
