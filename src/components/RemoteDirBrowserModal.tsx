import React, { useState, useEffect } from 'react';
import { X, Folder, ArrowUp, FolderPlus, Check, Loader2, ChevronRight } from 'lucide-react';
import { api } from '../api/client';
import { toast } from './Toast';
import { RefreshIcon } from './RefreshIcon';

interface RemoteDirBrowserModalProps {
  serverId: string;
  serverName: string;
  initialPath?: string;
  onSelect: (path: string) => void;
  onClose: () => void;
}

export const RemoteDirBrowserModal: React.FC<RemoteDirBrowserModalProps> = ({
  serverId,
  serverName,
  initialPath = '/',
  onSelect,
  onClose,
}) => {
  const [currentPath, setCurrentPath] = useState(initialPath || '/');
  const [parentPath, setParentPath] = useState('/');
  const [directories, setDirectories] = useState<{ name: string; path: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedDir, setSelectedDir] = useState(initialPath || '/');

  // 新建文件夹相关
  const [isCreatingDir, setIsCreatingDir] = useState(false);
  const [newDirName, setNewDirName] = useState('');
  const [isCreatingLoading, setIsCreatingLoading] = useState(false);

  const loadDirectories = async (targetPath: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.browseRemoteDirectories(serverId, targetPath);
      setCurrentPath(res.currentPath);
      setParentPath(res.parentPath);
      setDirectories(res.items);
      setSelectedDir(res.currentPath);
    } catch (err: any) {
      setErrorMsg(err.message || '读取目录失败，请检查路径或权限');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectories(initialPath || '/');
  }, [serverId]);

  // 支持键盘 Esc 关闭弹窗
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCreateDirectory = async () => {
    if (!newDirName.trim()) return;
    setIsCreatingLoading(true);
    const target =
      currentPath === '/' ? `/${newDirName.trim()}` : `${currentPath.replace(/\/$/, '')}/${newDirName.trim()}`;
    try {
      await api.createRemoteDirectory(serverId, target);
      setNewDirName('');
      setIsCreatingDir(false);
      await loadDirectories(target);
    } catch (err: any) {
      toast.error(`创建目录失败: ${err.message}`);
    } finally {
      setIsCreatingLoading(false);
    }
  };

  const pathParts = currentPath.split('/').filter(Boolean);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 font-mono animate-in fade-in-0 duration-150">
      <div className="remote-dir-dialog w-full max-w-xl border border-zinc-800 bg-toolbar shadow-2xl rounded-xl flex flex-col max-h-[85vh] overflow-hidden">
        {/* 标题栏 */}
        <div className="h-11 px-4 border-b border-zinc-800 flex items-center justify-between font-bold text-xs text-foreground shrink-0">
          <span className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-zinc-400" />
            <span>浏览远程服务器目录: [{serverName}]</span>
          </span>
          <button
            onClick={onClose}
            className="p-1 rounded text-zinc-500 hover:text-foreground hover:bg-zinc-800/50 transition-colors"
            title="关闭 (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 路径与导航栏 */}
        <div className="px-3 py-2 border-b border-zinc-800 bg-zinc-950/40 flex items-center gap-2 text-xs shrink-0">
          {/* 返回上一级按钮：无边框统一 UI */}
          <button
            type="button"
            onClick={() => loadDirectories(parentPath)}
            disabled={currentPath === '/' || loading}
            className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800/50 disabled:opacity-25 disabled:cursor-not-allowed transition-colors shrink-0"
            title="返回上一级"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>

          {/* 刷新按钮：无边框统一图标风格 */}
          <button
            type="button"
            onClick={() => loadDirectories(currentPath)}
            disabled={loading}
            aria-label="刷新当前目录"
            className={`w-7 h-7 rounded-md border-0 outline-none flex items-center justify-center active:scale-95 disabled:cursor-wait transition-all shrink-0 ${
              loading
                ? 'bg-[var(--row-selected)] text-foreground'
                : 'bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
            }`}
            title="刷新当前目录"
          >
            <RefreshIcon spinning={loading} />
          </button>

          {/* 面包屑导航 */}
          <div className="flex-1 flex items-center gap-1 overflow-x-auto py-0.5 text-[11px] text-zinc-400">
            <button
              type="button"
              onClick={() => loadDirectories('/')}
              disabled={loading}
              title="服务器根目录（/）"
              aria-current={currentPath === '/' ? 'location' : undefined}
              className="flex items-center gap-1 px-1.5 py-1 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800/40 shrink-0 disabled:opacity-40 transition-colors"
            >
              <Folder className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>根目录</span>
            </button>
            {pathParts.map((part, idx) => {
              const subPath = '/' + pathParts.slice(0, idx + 1).join('/');
              return (
                <React.Fragment key={subPath}>
                  <ChevronRight className="w-3 h-3 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => loadDirectories(subPath)}
                    disabled={loading}
                    title={subPath}
                    aria-current={idx === pathParts.length - 1 ? 'location' : undefined}
                    className="px-1.5 py-1 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800/40 shrink-0 disabled:opacity-40 transition-colors"
                  >
                    {part}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* 新建目录按钮 */}
          <button
            type="button"
            onClick={() => setIsCreatingDir(!isCreatingDir)}
            className="px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-foreground hover:bg-zinc-800/50 flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-zinc-400" />
            <span>新建目录</span>
          </button>
        </div>

        {/* 新建目录内嵌表单 */}
        {isCreatingDir && (
          <div className="p-2 border-b border-zinc-800 bg-zinc-900/50 flex items-center gap-2 text-xs shrink-0">
            <span className="text-zinc-400 text-[11px] shrink-0">在当前目录下新建:</span>
            <input
              type="text"
              value={newDirName}
              onChange={(e) => setNewDirName(e.target.value)}
              placeholder="目录名称（如 my-app）"
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1 text-foreground text-[11px] outline-none focus:border-zinc-600 transition-colors"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateDirectory();
                if (e.key === 'Escape') {
                  setIsCreatingDir(false);
                  setNewDirName('');
                }
              }}
            />
            <button
              type="button"
              onClick={handleCreateDirectory}
              disabled={isCreatingLoading || !newDirName.trim()}
              className="px-3 py-1 project-primary font-medium rounded text-[11px] disabled:opacity-40 transition-all shrink-0"
            >
              {isCreatingLoading ? '创建中...' : '确认创建'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreatingDir(false);
                setNewDirName('');
              }}
              className="px-2.5 py-1 border border-zinc-800 rounded text-[11px] text-zinc-400 hover:text-foreground hover:bg-zinc-800/40 transition-colors shrink-0"
            >
              取消
            </button>
          </div>
        )}

        {/* 目录列表展示区 */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1 min-h-[220px]">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 gap-2 py-12">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
              <span className="text-xs">正在通过 SFTP 读取服务器目录列表...</span>
            </div>
          ) : errorMsg ? (
            <div className="p-3 border border-rose-900/50 bg-rose-950/20 text-rose-400 text-xs rounded space-y-2">
              <div>读取失败: {errorMsg}</div>
              <button
                type="button"
                onClick={() => loadDirectories('/')}
                className="px-2 py-1 border border-rose-800 text-[11px] hover:text-foreground rounded transition-colors"
              >
                返回根目录 /
              </button>
            </div>
          ) : directories.length === 0 ? (
            <div className="text-center py-10 text-zinc-600 text-xs">
              此目录下无可见子目录（可在上方点击“新建目录”或直接选用当前路径）
            </div>
          ) : (
            directories.map((dir) => {
              const isSelected = selectedDir === dir.path;
              return (
                <div
                  key={dir.path}
                  onClick={() => setSelectedDir(dir.path)}
                  onDoubleClick={() => loadDirectories(dir.path)}
                  className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-all ${
                    isSelected
                      ? 'is-selected border-zinc-700/80 bg-zinc-800/80 text-foreground font-medium shadow-sm'
                      : 'border-transparent text-zinc-300 hover:text-foreground hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Folder className={`w-4 h-4 shrink-0 transition-colors ${isSelected ? 'text-foreground' : 'text-zinc-400'}`} />
                    <span className="truncate">{dir.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      loadDirectories(dir.path);
                    }}
                    className="text-[11px] text-zinc-400 hover:text-foreground px-2 py-0.5 rounded hover:bg-zinc-700/50 transition-colors shrink-0 ml-2"
                    title="进入该子目录"
                  >
                    进入 &gt;
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* 底部确认栏：圆角随父容器 overflow-hidden 自然贴合，按钮选中状态反色 */}
        <div className="p-3.5 border-t border-zinc-800 bg-toolbar flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs truncate flex items-center gap-1.5 text-zinc-400 flex-1 min-w-0">
            <span className="text-zinc-500 shrink-0">选中目录:</span>
            <span className="text-emerald-400 font-mono truncate font-medium" title={selectedDir}>
              {selectedDir || '未选择'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="project-action border border-zinc-800 text-zinc-400 hover:text-foreground transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedDir) return;
                onSelect(selectedDir);
                onClose();
              }}
              disabled={!selectedDir}
              className="project-action project-primary flex items-center gap-1.5 font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              <Check className="w-3.5 h-3.5" />
              <span>选用此目录</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
