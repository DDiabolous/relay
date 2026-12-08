import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  id?: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
}

export interface ContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number } | null;
  items: ContextMenuItem[];
  onClose: () => void;
  title?: string;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  isOpen,
  position,
  items,
  onClose,
  title,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{
    x: number;
    y: number;
    origin: string;
    ready: boolean;
  }>({ x: 0, y: 0, origin: 'top left', ready: false });

  // 视口碰撞检测与自适应翻折 (Viewport Collision Detection)
  useLayoutEffect(() => {
    if (!isOpen || !position) {
      setLayout((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const el = menuRef.current;
    if (!el) {
      setLayout({ x: position.x, y: position.y, origin: 'top left', ready: true });
      return;
    }

    const rect = el.getBoundingClientRect();
    const menuWidth = rect.width || 188;
    const menuHeight = rect.height || 220;

    const padding = 10;
    const maxRight = window.innerWidth - padding;
    const maxBottom = window.innerHeight - padding;

    let nextX = position.x;
    let nextY = position.y;
    let originX = 'left';
    let originY = 'top';

    // 水平方向：靠右溢出时向左侧展开
    if (position.x + menuWidth > maxRight) {
      nextX = Math.max(padding, position.x - menuWidth);
      originX = 'right';
    }

    // 垂直方向：靠下溢出时向上方翻折
    if (position.y + menuHeight > maxBottom) {
      nextY = Math.max(padding, position.y - menuHeight);
      originY = 'bottom';
    }

    setLayout({
      x: nextX,
      y: nextY,
      origin: `${originY} ${originX}`,
      ready: true,
    });
  }, [isOpen, position, items]);

  // 全局事件监听：点击外部、滚动、窗口尺寸改变、按下 Esc 键关闭
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    const handleDismiss = () => {
      onClose();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !position) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-orientation="vertical"
      className="context-menu-surface fixed z-[9999] min-w-[184px] max-w-[260px] p-1 select-none text-xs font-sans"
      style={{
        left: `${layout.ready ? layout.x : position.x}px`,
        top: `${layout.ready ? layout.y : position.y}px`,
        transformOrigin: layout.origin,
        visibility: layout.ready ? 'visible' : 'hidden',
      }}
      onContextMenu={(e) => {
        // 防止在右键菜单自身上再次拉出浏览器默认菜单
        e.preventDefault();
      }}
    >
      {title && (
        <div className="px-2 pt-1 pb-1.5 text-[10px] font-medium text-zinc-400 truncate border-b border-[var(--input-border)] mb-1 select-none">
          {title}
        </div>
      )}

      <div className="space-y-0.5">
        {items.map((item, idx) => {
          if (item.divider) {
            return (
              <div
                key={`divider-${idx}`}
                className="my-1 mx-1.5 border-t border-[var(--input-border)]"
                role="separator"
              />
            );
          }

          const Icon = item.icon;

          return (
            <button
              key={item.id || `${item.label}-${idx}`}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              data-danger={item.danger ? 'true' : undefined}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onClick?.();
              }}
              className={`context-menu-item w-full flex items-center gap-2 px-2 py-1.5 text-left transition-colors cursor-pointer group select-none whitespace-nowrap ${
                item.disabled
                  ? 'opacity-40 cursor-not-allowed text-zinc-400'
                  : item.danger
                  ? 'text-[var(--danger)]'
                  : 'text-foreground hover:bg-[var(--control-hover)]'
              }`}
            >
              {Icon && (
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                    item.danger
                      ? 'text-[var(--danger)]'
                      : 'text-zinc-400 group-hover:text-foreground'
                  }`}
                />
              )}
              <span className="truncate flex-1">{item.label}</span>
              {item.shortcut && (
                <span className="ml-3 text-[10px] text-zinc-400 font-mono tracking-tight shrink-0">
                  {item.shortcut}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
};
