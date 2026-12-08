import React from 'react';
import { SquareTerminal, Bot, Settings } from 'lucide-react';
import { Project, SshServer } from '../types';

const usesMacTitleBar = new URLSearchParams(window.location.search).get('macTitleBar') === '1';

interface HeaderProps {
  currentProject?: Project;
  currentServer?: SshServer;
  isTerminalOpen: boolean;
  isAiOpen: boolean;
  onToggleTerminal: () => void;
  onToggleAi: () => void;
  onOpenSettings: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentProject,
  currentServer,
  isTerminalOpen,
  isAiOpen,
  onToggleTerminal,
  onToggleAi,
  onOpenSettings,
}) => {
  return (
    <header className={`h-10 border-b border-zinc-800 flex items-center justify-between gap-3 px-3 shrink-0 bg-toolbar ${usesMacTitleBar ? 'mac-title-bar' : ''}`}>
      <div className="shrink-0 flex items-center gap-2 font-mono font-bold tracking-wider text-xs text-foreground">
        <img src="/icon.svg" alt="Relay" className="w-4 h-4 rounded-[4px] shadow-sm select-none" />
        <span>Relay</span>
      </div>

      {currentProject ? (
        <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] px-3 py-1 border border-zinc-800 rounded bg-zinc-950/60">
          <span className="text-zinc-400 truncate max-w-xs" title={currentProject.localPath}>{currentProject.localPath}</span>
          <span className="text-zinc-600 font-sans">⇄</span>
          <span className="text-zinc-200 font-medium truncate" title={currentProject.serverPath}>
            [{currentServer?.name || '未连接'}] {currentProject.serverPath}
          </span>
          <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-emerald-400 ml-1" title="SSH/SFTP 在线" />
        </div>
      ) : (
        <span className="text-zinc-500">SSH 工作台</span>
      )}

      <div className="flex items-center gap-2 shrink-0">
        {currentProject && (
          <button
            type="button"
            onClick={onToggleTerminal}
            aria-label="终端"
            title={isTerminalOpen ? "收起终端 (保持后台运行)" : "展开终端"}
            aria-pressed={isTerminalOpen}
            className="toolbar-icon-button"
          >
            <SquareTerminal strokeWidth={1.7} className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleAi}
          aria-label="AI 助手"
          title={isAiOpen ? "收起 AI 助手 (保持会话)" : "展开 AI 助手"}
          aria-pressed={isAiOpen}
          className="toolbar-icon-button"
        >
          <Bot strokeWidth={1.7} className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="设置"
          title="设置"
          className="toolbar-icon-button"
        >
          <Settings strokeWidth={1.7} className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
