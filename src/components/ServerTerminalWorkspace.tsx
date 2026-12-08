import { SquareTerminal, X } from 'lucide-react';
import { SshServer } from '../types';
import { TerminalDrawer } from './TerminalDrawer';

interface ServerTerminalWorkspaceProps {
  servers: SshServer[];
  activeServerId?: string;
  onSelect: (serverId: string) => void;
  onClose: (serverId: string) => void;
}

export function ServerTerminalWorkspace({ servers, activeServerId, onSelect, onClose }: ServerTerminalWorkspaceProps) {
  return (
    <section aria-label="服务器终端工作区" className={activeServerId ? 'flex min-w-0 min-h-0 flex-1 flex-col' : 'hidden'}>
      <div aria-label="已打开的服务器终端" className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-800 bg-toolbar px-2 py-1">
        {servers.map(server => (
          <div key={server.id} className={`flex shrink-0 items-center rounded ${activeServerId === server.id ? 'bg-zinc-800' : 'text-zinc-400'}`}>
            <button type="button" onClick={() => onSelect(server.id)} aria-current={activeServerId === server.id ? 'page' : undefined}
              className="flex max-w-48 items-center gap-1.5 rounded px-2 py-1.5" title={server.name}>
              <SquareTerminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{server.name}</span>
            </button>
            <button type="button" onClick={() => onClose(server.id)} aria-label={`关闭终端 ${server.name}`}
              className="mr-1 rounded p-1 text-zinc-400 hover:text-foreground">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      {servers.map(server => (
        <div key={server.id} className={activeServerId === server.id ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
          <TerminalDrawer server={server} workspace onClose={() => onClose(server.id)} />
        </div>
      ))}
    </section>
  );
}
