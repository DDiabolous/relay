import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Trash2, Info, Loader2 } from 'lucide-react';

export interface ConfirmModalProps {
  isOpen: boolean;
  title?: string;
  message: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  iconType?: 'danger' | 'warning' | 'info';
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title = '确认操作',
  message,
  confirmText = '确定',
  cancelText = '取消',
  danger = true,
  iconType = 'danger',
  isLoading = false,
  onConfirm,
  onClose,
}) => {
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    // 聚焦在取消按钮以防止误触回车，但用户也可直接按回车或 Tab
    confirmButtonRef.current?.focus();

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isLoading, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-[2px] z-[999] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-description"
        className="w-full max-w-[420px] rounded-xl border border-[var(--input-border)] bg-[var(--modal-surface)] shadow-2xl p-5 overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150"
      >
        <div className="flex items-start gap-3.5">
          {/* 图标容器 */}
          <div
            className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center ${
              danger
                ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                : iconType === 'warning'
                ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                : 'bg-sky-500/10 text-sky-500 border border-sky-500/20'
            }`}
          >
            {danger ? (
              <Trash2 className="w-4 h-4" />
            ) : iconType === 'warning' ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Info className="w-4 h-4" />
            )}
          </div>

          {/* 标题与描述 */}
          <div className="min-w-0 flex-1 pt-0.5">
            <h3
              id="confirm-modal-title"
              className="text-sm font-semibold text-foreground leading-snug"
            >
              {title}
            </h3>
            <div
              id="confirm-modal-description"
              className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed break-words"
            >
              {message}
            </div>
          </div>
        </div>

        {/* 底部按钮栏 */}
        <div className="flex items-center justify-end gap-2.5 mt-5 pt-3 border-t border-[var(--input-border)]">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-3.5 py-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--input-surface)] hover:bg-[var(--control-hover)] text-foreground text-xs font-medium transition-colors disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-60 ${
              danger
                ? 'bg-rose-600 hover:bg-rose-700 text-white active:bg-rose-800'
                : 'bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900'
            }`}
          >
            {isLoading && <Loader2 className="w-3 h-3 animate-spin" />}
            <span>{confirmText}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
