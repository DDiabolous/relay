import React, { useState, useEffect } from 'react';
import { CheckSquare, Square, Filter, Terminal } from 'lucide-react';
import { DiffFile, Project } from '../types';
import { CommandSelect } from './CommandSelect';
import { RefreshIcon } from './RefreshIcon';

export interface DeployProgressState {
  active: boolean;
  current: number;
  total: number;
  percent: number;
  currentFile: string;
  speedMBs: string;
  isHookRunning?: boolean;
}

interface FileExplorerProps {
  currentProject: Project;
  diffFiles: DiffFile[];
  allFiles: { path: string; isIgnored: boolean; size: string }[];
  selectedFileId: string;
  selectedFileIdsForDeploy: Set<string>;
  width?: number;
  onSelectDiffFile: (id: string) => void;
  onToggleDeployCheck: (id: string) => void;
  onToggleAllDeployCheck: (all: boolean) => void;
  onViewIgnore?: () => void;
  onEditIgnore?: () => void;
  onDeploy: (postHookCommand: string) => void;
  onScanDiff: () => void;
  isScanning: boolean;
  isDeploying: boolean;
  deployProgress?: DeployProgressState | null;
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  currentProject,
  diffFiles,
  allFiles,
  selectedFileId,
  selectedFileIdsForDeploy,
  width,
  onSelectDiffFile,
  onToggleDeployCheck,
  onToggleAllDeployCheck,
  onViewIgnore,
  onEditIgnore,
  onDeploy,
  onScanDiff,
  isScanning,
  isDeploying,
  deployProgress,
}) => {
  const [activeTab, setActiveTab] = useState<'diff' | 'all'>('diff');
  const presetCommands = currentProject.postHookCommands || [];
  const hasPresetCommands = presetCommands.length > 0;

  // 每个项目独立的后置命令开关与选中命令（按项目 ID 隔离并持久化）
  const [enablePostHook, setEnablePostHook] = useState<boolean>(() => {
    if (!hasPresetCommands) return false;
    const saved = localStorage.getItem(`deployer_hook_enabled_${currentProject.id}`);
    return saved === 'true';
  });

  const [postHookCommand, setPostHookCommand] = useState<string>(() => {
    if (!hasPresetCommands) return '';
    const saved = localStorage.getItem(`deployer_hook_cmd_${currentProject.id}`);
    return saved && presetCommands.includes(saved) ? saved : presetCommands[0] || '';
  });

  // 当切换项目或项目后置命令列表变更时，独立同步该项目的状态
  useEffect(() => {
    if (!hasPresetCommands) {
      setEnablePostHook(false);
      setPostHookCommand('');
      return;
    }

    const savedEnabled = localStorage.getItem(`deployer_hook_enabled_${currentProject.id}`);
    setEnablePostHook(savedEnabled === 'true');

    const savedCmd = localStorage.getItem(`deployer_hook_cmd_${currentProject.id}`);
    if (savedCmd && presetCommands.includes(savedCmd)) {
      setPostHookCommand(savedCmd);
    } else {
      setPostHookCommand(presetCommands[0] || '');
    }
  }, [currentProject.id, currentProject.postHookCommands, hasPresetCommands]);

  const handleTogglePostHook = (enabled: boolean) => {
    if (!hasPresetCommands) return;
    setEnablePostHook(enabled);
    localStorage.setItem(`deployer_hook_enabled_${currentProject.id}`, String(enabled));
  };

  const handleSelectPostHookCommand = (cmd: string) => {
    setPostHookCommand(cmd);
    localStorage.setItem(`deployer_hook_cmd_${currentProject.id}`, cmd);
  };

  const allChecked = diffFiles.length > 0 && diffFiles.every((f) => selectedFileIdsForDeploy.has(f.id));

  return (
    <section
      style={{ width: width ? `${width}px` : undefined }}
      className="file-explorer border-r border-zinc-800 flex flex-col shrink-0 bg-files"
    >
      {/* 视图 Tab 切换: 差异文件 vs 全部文件 + 重新同步图标按钮 */}
      <div className="h-9 border-b border-zinc-800 flex items-center justify-between px-2 bg-zinc-950/40">
        <div className="segmented-control flex items-center border border-zinc-800 rounded p-0.5 font-mono text-[11px]">
          <button
            onClick={() => setActiveTab('diff')}
            className={`px-2 py-0.5 rounded transition-colors ${
              activeTab === 'diff' ? 'bg-zinc-800 text-foreground font-medium' : 'text-zinc-400 hover:text-foreground'
            }`}
          >
            差异文件（{diffFiles.length}）
          </button>
          <button
            onClick={() => setActiveTab('all')}
            className={`px-2 py-0.5 rounded transition-colors ${
              activeTab === 'all' ? 'bg-zinc-800 text-foreground font-medium' : 'text-zinc-400 hover:text-foreground'
            }`}
          >
            全部文件（{allFiles.length}）
          </button>
        </div>

        {/* 重新同步(刷新)按钮：无边框图标按钮，对齐全局工具栏风格 */}
        <button
          type="button"
          onClick={onScanDiff}
          disabled={isScanning}
          aria-label="重新扫描并同步文件差异"
          className={`w-7 h-7 rounded-md border-0 outline-none transition-all cursor-pointer disabled:cursor-wait shrink-0 flex items-center justify-center active:scale-95 ${
            isScanning
              ? 'bg-[var(--row-selected)] text-foreground'
              : 'bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
          }`}
          title="重新扫描并同步文件差异"
        >
          <RefreshIcon spinning={isScanning} className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 排除规则条 */}
      <div className="p-2 border-b border-zinc-800 text-[11px] bg-zinc-900/10 flex items-center justify-between font-mono">
        <div className="flex items-center gap-1.5 truncate text-zinc-400 text-[10px]">
          <Filter className="w-3 h-3 text-zinc-500 shrink-0" />
          <span className="text-zinc-500">排除:</span>
          <span className="truncate">
            {currentProject.ignorePatterns.length > 0
              ? currentProject.ignorePatterns.join(', ')
              : '无排除规则'}
          </span>
        </div>
        <button
          type="button"
          onClick={onViewIgnore || onEditIgnore}
          className="text-[10px] text-zinc-400 hover:text-foreground shrink-0 ml-1 font-sans hover:!bg-transparent"
        >
          查看
        </button>
      </div>

      {/* 文件项容器 */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-1 font-mono text-xs">
        {activeTab === 'diff' ? (
          diffFiles.length === 0 ? (
            <div className="p-4 text-center text-zinc-600 font-mono text-xs">
              本地与服务器文件完全一致，暂无差异。
            </div>
          ) : (
            diffFiles.map((file) => {
              const isSelected = file.id === selectedFileId;
              const isChecked = selectedFileIdsForDeploy.has(file.id);

              return (
                <div
                  key={file.id}
                  onClick={() => onSelectDiffFile(file.id)}
                  className={`p-2 rounded border cursor-pointer flex items-center justify-between transition-all ${
                    isSelected
                      ? 'is-selected bg-zinc-900/60 shadow-sm'
                      : 'border-zinc-800/80 bg-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleDeployCheck(file.id);
                      }}
                      className="text-zinc-400 hover:text-foreground"
                    >
                      {isChecked ? <CheckSquare className="w-3.5 h-3.5 text-zinc-200" /> : <Square className="w-3.5 h-3.5 text-zinc-600" />}
                    </button>
                    <span
                      className={`font-bold ${
                        file.status === 'M' ? 'text-amber-400' : file.status === 'A' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      [{file.status}]
                    </span>
                    <span className={`truncate ${isSelected ? 'text-foreground font-medium' : 'text-zinc-300'}`}>
                      {file.path}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-500 shrink-0">
                    {file.size}
                  </span>
                </div>
              );
            })
          )
        ) : (
          allFiles.length === 0 ? (
            <div className="p-4 text-center text-zinc-600 font-mono text-xs">
              本地目录为空或路径无效
            </div>
          ) : (
            allFiles.map((item, idx) => {
              const isDir = item.path.endsWith('/');
              const canPreview = !isDir && !(item.isIgnored && currentProject.deployDirectories?.length);
              const isSelected = item.path === selectedFileId;
              const hasDiff = diffFiles.some((d) => d.id === item.path);

              return (
                <div
                  key={idx}
                  onClick={() => {
                    if (canPreview) onSelectDiffFile(item.path);
                  }}
                  className={`p-2 rounded border flex items-center justify-between transition-all ${
                    !canPreview
                      ? 'border-transparent text-zinc-600 cursor-default bg-transparent'
                      : isSelected
                      ? 'is-selected bg-zinc-900/70 text-foreground shadow-sm cursor-pointer'
                      : 'border-zinc-800/80 text-zinc-300 cursor-pointer bg-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {!isDir && !item.isIgnored && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          hasDiff ? 'bg-amber-400' : 'bg-emerald-500/80'
                        }`}
                        title={hasDiff ? '该文件本地与服务器有差异' : '两端内容一致'}
                      />
                    )}
                    <span className={`truncate ${item.isIgnored ? 'text-zinc-600 line-through' : isSelected ? 'font-medium text-foreground' : 'text-zinc-300'}`}>
                      {item.path}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono shrink-0 ml-2">
                    {item.isIgnored ? '已排除' : item.size}
                  </span>
                </div>
              );
            })
          )
        )}
      </div>

      {/* 底部部署面板 */}
      <div className="p-3 border-t border-zinc-800 space-y-2 bg-zinc-950/60">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <button
            type="button"
            onClick={() => onToggleAllDeployCheck(!allChecked)}
            className="flex items-center gap-1.5 cursor-pointer text-zinc-300 hover:text-foreground"
          >
            {allChecked ? <CheckSquare className="w-3.5 h-3.5 text-zinc-200" /> : <Square className="w-3.5 h-3.5 text-zinc-600" />}
            <span>全选（{selectedFileIdsForDeploy.size}/{diffFiles.length}）</span>
          </button>
          <span className="text-zinc-500">SFTP</span>
        </div>

        {/* 部署后命令：从项目预设中选择，按项目隔离状态；无预设时禁用开关 */}
        <div className="flex items-center gap-2 pt-1.5 border-t border-zinc-800">
          <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
          <CommandSelect
            options={presetCommands}
            value={postHookCommand}
            onChange={handleSelectPostHookCommand}
            disabled={!enablePostHook || isDeploying || !hasPresetCommands}
          />
          <input
            type="checkbox"
            role="switch"
            aria-label="执行后置命令"
            title={
              !hasPresetCommands
                ? '暂无后置命令预设（可在编辑项目中添加）'
                : enablePostHook
                ? '关闭后置命令'
                : '启用后置命令'
            }
            checked={hasPresetCommands && enablePostHook}
            onChange={(e) => handleTogglePostHook(e.target.checked)}
            disabled={isDeploying || !hasPresetCommands}
            className="post-hook-toggle accent-zinc-400 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          />
        </div>

        {/* 部署实时进度指示器 */}
        {deployProgress?.active && (
          <div className="flex flex-col gap-1.5 p-2 bg-zinc-900/90 rounded border border-zinc-700/60 text-xs shadow-inner">
            <div className="flex items-center justify-between text-zinc-300 font-mono text-[11px]">
              <span className="truncate pr-1">
                {deployProgress.isHookRunning ? '⚡ 执行后置命令中...' : `同步 (${deployProgress.current}/${deployProgress.total})`}
              </span>
              <span className="font-semibold text-emerald-400 shrink-0">
                {deployProgress.isHookRunning ? '100%' : `${deployProgress.percent}%`}
                {!deployProgress.isHookRunning && Number(deployProgress.speedMBs) > 0 && ` · ${deployProgress.speedMBs} MB/s`}
              </span>
            </div>
            {/* 动态进度条 */}
            <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-500 h-1.5 rounded-full transition-all duration-150 ease-out"
                style={{ width: `${Math.min(100, Math.max(0, deployProgress.percent))}%` }}
              />
            </div>
            {/* 当前正在上传的文件 */}
            <div className="text-[10px] text-zinc-400 truncate" title={deployProgress.currentFile}>
              {deployProgress.currentFile}
            </div>
          </div>
        )}

        {/* 核心一键部署按钮 */}
        <button
          onClick={() => onDeploy(enablePostHook ? postHookCommand.trim() : '')}
          disabled={isDeploying || selectedFileIdsForDeploy.size === 0}
          className="deploy-button w-full py-1.5 border-2 border-zinc-200 hover:bg-zinc-200 hover:text-inverse font-semibold rounded text-xs transition-all flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>
            {isDeploying
              ? deployProgress?.isHookRunning
                ? '⚡ 正在执行命令...'
                : `正在部署 ${deployProgress?.percent ?? 0}%...`
              : '一键部署'}
          </span>
        </button>
      </div>
    </section>
  );
};
