import React, { useEffect, useRef, useState } from 'react';
import { X, RefreshCw, Trash2 } from 'lucide-react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { useTheme } from '../theme/ThemeProvider';
import { useTerminalSettings, getTerminalTheme } from '../theme/terminalSettings';
import { SshServer, Project } from '../types';

interface TerminalDrawerProps {
  server?: SshServer;
  project?: Project;
  height?: number;
  workspace?: boolean;
  visible?: boolean;
  onClose: () => void;
}

export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({
  server,
  project,
  height,
  workspace = false,
  visible = true,
  onClose,
}) => {
  const { theme } = useTheme();
  const { fontSize, fontFamily, lineHeight, highlight } = useTerminalSettings();
  const terminalRef = useRef<HTMLDivElement>(null);
  const termInstanceRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const pendingCmdRef = useRef<string | null>(null);

  useEffect(() => {
    const handleTerminalExec = (e: Event) => {
      const customEvent = e as CustomEvent<{ command: string }>;
      const cmd = customEvent.detail?.command;
      if (!cmd) return;

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(cmd.trim() + '\r');
        termInstanceRef.current?.focus();
      } else {
        pendingCmdRef.current = cmd;
      }
    };

    window.addEventListener('relay:terminal-exec', handleTerminalExec as EventListener);
    return () => {
      window.removeEventListener('relay:terminal-exec', handleTerminalExec as EventListener);
    };
  }, []);

  const connectTerminal = () => {
    if (!server || !terminalRef.current) return;

    // 清理旧连接
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    if (termInstanceRef.current) {
      termInstanceRef.current.dispose();
      termInstanceRef.current = null;
    }

    setConnStatus('connecting');

    // 创建 xterm 实例
    const term = new Terminal({
      cursorBlink: true,
      fontSize,
      fontFamily,
      lineHeight,
      fontWeight: '400',
      fontWeightBold: '600',
      theme: getTerminalTheme(theme, highlight),
      convertEol: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    term.open(terminalRef.current);
    fitAddon.fit();

    termInstanceRef.current = term;
    fitAddonRef.current = fitAddon;

    // 建立真实 WebSocket 连接，携带终端实际行列数和项目路径
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const query = new URLSearchParams({
      serverId: server.id,
      cols: String(term.cols || 80),
      rows: String(term.rows || 24),
      highlight: String(highlight),
    });
    if (project?.serverPath) {
      query.set('cwd', project.serverPath);
    }
    const wsUrl = `${protocol}//${window.location.host}/ws/terminal?${query.toString()}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      setConnStatus('connected');
      // 发送终端大小
      if (term.cols && term.rows) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
      if (terminalRef.current?.offsetWidth) term.focus();

      // 执行排队中的命令
      if (pendingCmdRef.current) {
        const cmd = pendingCmdRef.current;
        pendingCmdRef.current = null;
        setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(cmd.trim() + '\r');
            term.focus();
          }
        }, 150);
      }
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        term.write(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(event.data));
      } else if (event.data instanceof Blob) {
        const reader = new FileReader();
        reader.onload = () => {
          if (reader.result instanceof ArrayBuffer) {
            term.write(new Uint8Array(reader.result));
          }
        };
        reader.readAsArrayBuffer(event.data);
      }
    };

    ws.onclose = () => {
      setConnStatus('disconnected');
    };

    ws.onerror = () => {
      setConnStatus('disconnected');
    };

    // 用户在终端键入内容直接发给远程 SSH PTY
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    // 监听终端尺寸变化并通知后端更新 PTY
    term.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });
  };

  useEffect(() => {
    connectTerminal();

    const host = terminalRef.current;
    const resize = new ResizeObserver(() => {
      if (host?.clientWidth && host.clientHeight) fitAddonRef.current?.fit();
    });
    if (host) resize.observe(host);

    return () => {
      resize.disconnect();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      if (termInstanceRef.current) {
        termInstanceRef.current.dispose();
        termInstanceRef.current = null;
      }
    };
  }, [server?.id, project?.serverPath, highlight]);

  // Recolor the live terminal without reconnecting the remote session.
  useEffect(() => {
    if (termInstanceRef.current) {
      termInstanceRef.current.options.theme = getTerminalTheme(theme, highlight);
    }
  }, [theme, highlight]);

  // 动态更新字号与字体，无需重连终端
  useEffect(() => {
    if (termInstanceRef.current) {
      termInstanceRef.current.options.fontSize = fontSize;
      termInstanceRef.current.options.fontFamily = fontFamily;
      fitAddonRef.current?.fit();
    }
  }, [fontSize, fontFamily]);

  // 当终端从收起状态重新展开时，自动重新校准视口尺寸并聚焦光标
  useEffect(() => {
    if (visible && termInstanceRef.current && fitAddonRef.current && terminalRef.current) {
      const timer = setTimeout(() => {
        try {
          fitAddonRef.current?.fit();
          termInstanceRef.current?.focus();
        } catch {}
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [visible]);

  const handleClear = () => {
    if (termInstanceRef.current) {
      termInstanceRef.current.clear();
      termInstanceRef.current.focus();
    }
  };

  return (
    <section
      style={{ height: height ? `${height}px` : undefined }}
      className={`bg-workspace flex min-h-0 flex-col font-mono ${workspace ? "flex-1" : "shrink-0 border-t border-zinc-800 z-20"}`}
    >
      {/* 头部控制条 */}
      <div className="h-7 shrink-0 px-3 border-b border-zinc-800 flex items-center justify-between text-[11px] bg-zinc-950">
        <div className="flex items-center gap-2">
          <span className="font-bold text-foreground flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                connStatus === 'connected'
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : connStatus === 'connecting'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-rose-500'
              }`}
            />
            <span>&gt;_ SSH 终端: {server?.name || '未选服务器'}</span>
          </span>
          {server && (
            <span className="text-zinc-400">
              （{server.username}@{server.host}:{server.port}）
            </span>
          )}
          {project && (
            <>
              <span className="text-zinc-600">|</span>
              <span className="text-zinc-400">项目目录: {project.serverPath}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleClear}
            className="text-zinc-400 hover:text-foreground flex items-center gap-1"
            title="清屏（Ctrl+L）"
          >
            <Trash2 className="w-3 h-3" />
          </button>

          <button
            onClick={connectTerminal}
            className="text-zinc-400 hover:text-foreground flex items-center gap-1"
            title="重新建立 SSH Shell"
          >
            <RefreshCw className="w-3 h-3" />
          </button>

          <button
            onClick={onClose}
            className="text-zinc-500 hover:text-foreground flex items-center gap-1"
            title="关闭终端会话"
            aria-label="关闭终端"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 真实 xterm.js 容器 */}
      <div
        ref={terminalRef}
        onClick={() => termInstanceRef.current?.focus()}
        style={{ backgroundColor: getTerminalTheme(theme).background }}
        className="flex-1 min-h-0 w-full overflow-hidden px-3 py-2 cursor-text antialiased"
      />
    </section>
  );
};
