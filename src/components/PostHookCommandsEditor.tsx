import React, { useState, useRef } from 'react';
import {
  Terminal,
  Plus,
  X,
  Code2,
  List,
  Check,
  Trash2,
  CornerDownLeft,
} from 'lucide-react';
import {
  QUICK_POST_HOOK_COMMANDS,
} from '../utils/ignorePresets';

interface PostHookCommandsEditorProps {
  value: string;
  onChange: (val: string) => void;
  id?: string;
  className?: string;
}

export const PostHookCommandsEditor: React.FC<PostHookCommandsEditorProps> = ({
  value,
  onChange,
  id = 'project-commands',
  className = '',
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'raw'>('list');
  const [inputCmd, setInputCmd] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = value
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const handleAddCommand = (cmdToAdd?: string) => {
    const target = (cmdToAdd !== undefined ? cmdToAdd : inputCmd).trim();
    if (!target) return;
    if (commands.includes(target)) return;
    const next = [...commands, target];
    onChange(next.join('\n'));
    if (cmdToAdd === undefined) {
      setInputCmd('');
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddCommand();
    }
  };

  const handleRemoveCommand = (index: number) => {
    const next = commands.filter((_, i) => i !== index);
    onChange(next.join('\n'));
  };

  const handleClearAll = () => {
    onChange('');
  };

  return (
    <div className={`flex flex-col h-full space-y-3.5 ${className}`}>
      {/* 顶部工具栏 */}
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-foreground">执行命令队列</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-zinc-800/80 border border-zinc-700/60 text-zinc-300">
            {commands.length} 条
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 模式切换 (列表 / 纯文本) */}
          <div className="flex items-center rounded border border-zinc-700/60 bg-zinc-800/50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1 rounded text-xs transition-colors ${
                viewMode === 'list'
                  ? 'bg-zinc-700 text-foreground shadow-sm'
                  : 'text-zinc-400 hover:text-foreground'
              }`}
              title="命令列表视图"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={`p-1 rounded text-xs transition-colors ${
                viewMode === 'raw'
                  ? 'bg-zinc-700 text-foreground shadow-sm'
                  : 'text-zinc-400 hover:text-foreground'
              }`}
              title="纯文本视图"
            >
              <Code2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 清空按钮（带边框，红色） */}
          {commands.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center justify-center h-7 w-7 rounded border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 hover:border-rose-500/60 text-rose-500 dark:text-rose-400 transition-colors ml-0.5"
              title="清空全部命令"
              aria-label="清空全部命令"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 主展示区 */}
      {viewMode === 'list' ? (
        <div className="flex flex-col flex-1 min-h-0 space-y-3">
          {/* 快速添加栏 */}
          <div className="flex gap-2 shrink-0">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-xs select-none">
                $
              </span>
              <input
                ref={inputRef}
                type="text"
                value={inputCmd}
                onChange={(e) => setInputCmd(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="输入部署完成后在远程服务器执行的 Shell 命令（回车添加）"
                className="project-input project-path text-xs !py-1.5 !pl-7 pr-8 w-full"
              />
              {inputCmd && (
                <button
                  type="button"
                  onClick={() => setInputCmd('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleAddCommand()}
              disabled={!inputCmd.trim()}
              className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-foreground border border-zinc-700/60 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 transition-colors shrink-0"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>添加</span>
            </button>
          </div>

          {/* 命令列表 */}
          <div className="flex-1 min-h-[140px] max-h-[220px] overflow-y-auto p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/40 space-y-1.5">
            {commands.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4">
                <Terminal className="w-8 h-8 text-zinc-600 mb-2 opacity-50" />
                <p className="text-xs text-zinc-400 font-medium">暂无后置执行命令</p>
                <p className="text-[11px] text-zinc-600 mt-1 max-w-sm">
                  若部署完成后不需要重启服务或自动构建，可留空。需要时可从下方常用运维指令中快速选取。
                </p>
              </div>
            ) : (
              commands.map((cmd, index) => (
                <div
                  key={`${cmd}-${index}`}
                  className="group flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono text-zinc-500 bg-zinc-800/80 shrink-0 select-none">
                      #{index + 1}
                    </span>
                    <span className="text-emerald-500 font-mono text-xs select-none">$</span>
                    <span className="font-mono text-xs text-zinc-200 truncate select-all">{cmd}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveCommand(index)}
                    className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors opacity-80 group-hover:opacity-100 shrink-0"
                    title="删除该命令"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* 纯文本视图 */
        <div className="flex-1 flex flex-col min-h-0">
          <textarea
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={'例如：\npm2 reload all\nsystemctl reload nginx'}
            className="project-input project-path project-textarea font-mono text-xs w-full flex-1 min-h-[180px] resize-none"
          />
        </div>
      )}

      {/* 底部推荐运维命令池 */}
      <div className="pt-2 border-t border-zinc-800/80 shrink-0 space-y-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-zinc-500 shrink-0 select-none flex items-center gap-1">
            <Terminal className="w-3 h-3 text-zinc-400" />
            <span>常用运维命令：</span>
          </span>
          {QUICK_POST_HOOK_COMMANDS.map((item) => {
            const isAdded = commands.includes(item.command);
            return (
              <button
                key={item.command}
                type="button"
                onClick={() => handleAddCommand(item.command)}
                disabled={isAdded}
                title={isAdded ? `已添加: ${item.command}` : `点击追加: ${item.command}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono transition-colors border ${
                  isAdded
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300 opacity-60 cursor-default'
                    : 'bg-zinc-800/40 border-zinc-700/50 text-zinc-500 hover:border-zinc-500 hover:text-foreground'
                }`}
              >
                {isAdded ? (
                  <Check className="w-2.5 h-2.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Plus className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-zinc-500">
          每行一条命令，部署文件同步成功后，将在主控制台自动或手动触发执行。
        </p>
      </div>
    </div>
  );
};
