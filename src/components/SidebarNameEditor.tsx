import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';

interface SidebarNameEditorProps {
  initialName: string;
  label: string;
  nameType: string;
  maxLength?: number;
  onSave: (name: string) => Promise<void>;
  onCancel: () => void;
}

const actionClass = 'shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-foreground disabled:opacity-50';

export function SidebarNameEditor({ initialName, label, nameType, maxLength, onSave, onCancel }: SidebarNameEditorProps) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const pending = useRef(false);
  const nextName = name.trim();

  const save = useCallback(async () => {
    if (pending.current || !nextName) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(nextName);
    } catch (error) {
      pending.current = false;
      setError(error instanceof Error ? error.message : `保存${nameType}失败`);
      setSaving(false);
    }
  }, [nameType, nextName, onSave]);

  useEffect(() => {
    const handleOutsidePointer = (event: PointerEvent) => {
      if (event.button !== 0 || pending.current || !(event.target instanceof Node) || formRef.current?.contains(event.target)) {
        return;
      }
      if (!nextName || nextName === initialName) onCancel();
      else void save();
    };

    document.addEventListener('pointerdown', handleOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', handleOutsidePointer, true);
  }, [initialName, nextName, onCancel, save]);

  return (
    <form
      ref={formRef}
      onSubmit={event => {
        event.preventDefault();
        void save();
      }}
      onContextMenu={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Escape' && !saving) onCancel();
      }}
      className="relative z-10 space-y-1 px-1 py-1"
    >
      <div className="flex items-center gap-1">
        <input
          autoFocus
          onFocus={event => event.currentTarget.select()}
          value={name}
          onChange={event => {
            setName(event.target.value);
            setError('');
          }}
          aria-label={label}
          placeholder={`${nameType}名称`}
          aria-invalid={!!error}
          disabled={saving}
          maxLength={maxLength}
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-xs text-foreground outline-none focus:border-[var(--control-focus)]"
        />
        <button type="submit" title={`保存${nameType}名称`} aria-label={`保存${nameType}名称`} disabled={saving || !nextName} className={actionClass}>
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        <button type="button" title={`取消编辑${nameType}`} aria-label={`取消编辑${nameType}`} disabled={saving} onClick={onCancel} className={actionClass}>
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
    </form>
  );
}
