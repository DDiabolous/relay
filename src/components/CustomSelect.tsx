import React, { useEffect, useLayoutEffect, useId, useRef, useState, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption { value: string; label: string; description?: string; group?: string; }
interface CustomSelectProps {
  options: SelectOption[];
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  emptyText?: string;
  placement?: 'top' | 'bottom';
  className?: string;
  invalid?: boolean;
  describedBy?: string;
  minMenuWidth?: number;
  renderTrigger?: (selectedOption?: SelectOption) => React.ReactNode;
}

export function CustomSelect({ options, value, disabled = false, onChange, label,
  placeholder = '请选择', emptyText = '暂无选项', placement = 'bottom', className = '', invalid, describedBy,
  minMenuWidth, renderTrigger,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, width: 0, top: 0, maxHeight: 240 });
  const id = useId();
  const expanded = open && !disabled && options.length > 0;
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));

  useEffect(() => {
    setActiveIndex(Math.max(0, options.findIndex(option => option.value === value)));
  }, [options, value]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  useEffect(() => {
    if (expanded) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [expanded, activeIndex]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const update = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const useTop = placement === 'top' ? above >= 120 || above > below : below < 160 && above > below;
      const height = Math.max(40, Math.min(240, (useTop ? above : below) - 8));
      const menuHeight = Math.min(menuRef.current?.scrollHeight || 248, height + 8);
      const menuWidth = Math.max(rect.width, minMenuWidth || rect.width);
      const maxLeft = window.innerWidth - menuWidth - 12;
      const left = Math.max(12, Math.min(rect.left, maxLeft));
      setPosition({ left, width: menuWidth,
        top: useTop ? rect.top - menuHeight - 6 : rect.bottom + 6, maxHeight: height });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [expanded, placement, options]);

  const choose = (index: number) => {
    if (!options[index]) return;
    onChange(options[index].value);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex(expanded ? (activeIndex + direction + options.length) % options.length : selectedIndex);
        setOpen(true);
        break;
      }
      case 'Home':
      case 'End':
        event.preventDefault();
        setActiveIndex(event.key === 'Home' ? 0 : options.length - 1);
        setOpen(true);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (expanded) choose(activeIndex);
        else { setActiveIndex(selectedIndex); setOpen(true); }
        break;
      case 'Escape':
        if (expanded) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className={`command-select min-w-0 flex-1 relative ${className}`}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && !menuRef.current?.contains(event.relatedTarget)) setOpen(false); }}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-expanded={expanded}
        aria-haspopup="listbox"
        aria-controls={expanded ? `${id}-list` : undefined}
        aria-activedescendant={expanded ? `${id}-option-${activeIndex}` : undefined}
        disabled={disabled || options.length === 0}
        title={options.length === 0 ? emptyText : options.find(option => option.value === value)?.label}
        className="command-select-trigger w-full flex items-center gap-2 px-2 py-1 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed"
        onClick={() => { setActiveIndex(selectedIndex); setOpen(!expanded); }}
        onKeyDown={handleKeyDown}
      >
        {renderTrigger ? (
          renderTrigger(options.find(option => option.value === value))
        ) : (
          <span className="truncate flex-1 text-left">{options.find(option => option.value === value)?.label || (options.length ? placeholder : emptyText)}</span>
        )}
        <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {expanded && createPortal(
        <div ref={menuRef} className="command-select-menu fixed z-[70] p-1" style={{ left: position.left, top: position.top, width: position.width }}>
          <div ref={listRef} id={`${id}-list`} role="listbox" aria-label={`${label}选项`}
            className="overflow-y-auto" style={{ maxHeight: position.maxHeight }}>
            {options.map((option, index) => {
              const isNewGroup = option.group && (index === 0 || options[index - 1]?.group !== option.group);
              return (
                <React.Fragment key={`${index}-${option.value}`}>
                  {isNewGroup && (
                    <div className={`px-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 select-none tracking-wide ${
                      index > 0 ? 'mt-1.5 pt-2 border-t border-[var(--input-border)]' : 'pt-1'
                    }`}>
                      {option.group}
                    </div>
                  )}
                  <div id={`${id}-option-${index}`} role="option"
                    aria-selected={option.value === value}
                    data-active={index === activeIndex}
                    className="command-select-option flex items-center gap-2 px-2 py-1.5 text-[11px] cursor-pointer"
                    title={option.description || option.label}
                    onPointerMove={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(index)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description && <span className="block truncate text-zinc-500 text-[11px] mt-0.5">{option.description}</span>}
                    </span>
                    <Check className={`w-3 h-3 shrink-0 ${option.value === value ? '' : 'invisible'}`} aria-hidden="true" />
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>, document.body
      )}
    </div>
  );
}
