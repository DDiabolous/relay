import React, { useState, useRef, useEffect } from 'react';
import {
  FileCode,
  Plus,
  X,
  ChevronDown,
  Loader2,
  Folder,
  FileText,
  Search,
  Check,
  Code2,
  LayoutGrid,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { toast } from './Toast';
import {
  COMMON_IGNORE_PRESETS,
  QUICK_IGNORE_TAGS,
  toggleRuleInText,
  hasRuleInText,
  mergeRules,
  IgnorePresetGroup,
} from '../utils/ignorePresets';

interface IgnoreRulesEditorProps {
  value: string;
  onChange: (val: string) => void;
  localPath?: string;
  id?: string;
  className?: string;
}

export const IgnoreRulesEditor: React.FC<IgnoreRulesEditorProps> = ({
  value,
  onChange,
  localPath,
  id = 'ignore-rules-editor',
  className = '',
}) => {
  const [viewMode, setViewMode] = useState<'cards' | 'raw'>('cards');
  const [inputRule, setInputRule] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isPresetsOpen, setIsPresetsOpen] = useState(false);
  const [presetApplyMode, setPresetApplyMode] = useState<'append' | 'replace'>('append');
  const presetsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 解析当前规则列表
  const rules = value
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  // 点击外部关闭预设下拉
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (presetsRef.current && !presetsRef.current.contains(e.target as Node)) {
        setIsPresetsOpen(false);
      }
    };
    if (isPresetsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isPresetsOpen]);

  // 添加单条规则
  const handleAddRule = () => {
    const trimmed = inputRule.trim();
    if (!trimmed) return;
    if (rules.includes(trimmed)) {
      toast.info(`规则 "${trimmed}" 已存在`);
      return;
    }
    const nextRules = [...rules, trimmed];
    onChange(nextRules.join('\n'));
    setInputRule('');
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddRule();
    }
  };

  // 删除单条规则
  const handleRemoveRule = (ruleToRemove: string) => {
    const nextRules = rules.filter((r) => r !== ruleToRemove);
    onChange(nextRules.join('\n'));
  };

  // 清空所有规则
  const handleClearAll = () => {
    if (rules.length === 0) return;
    onChange('');
  };

  // 从本地 .gitignore 导入
  const handleImportGitignore = async () => {
    if (!localPath || !localPath.trim()) {
      toast.error('请先在「基础连接」中填写或选择本地项目目录');
      return;
    }

    setIsImporting(true);
    try {
      const res = await api.readGitignore(localPath.trim());
      if (!res.exists || !res.patterns || res.patterns.length === 0) {
        toast.info('该目录下未找到有效的 .gitignore 文件');
        return;
      }

      const isCurrentEmpty = rules.length === 0;
      const nextValue = isCurrentEmpty
        ? res.patterns.join('\n')
        : mergeRules(value, res.patterns, 'append');

      onChange(nextValue);
      toast.success(
        `已从 .gitignore 成功导入 ${res.patterns.length} 条规则${isCurrentEmpty ? '' : '（已自动合并）'}`
      );
    } catch (err: any) {
      toast.error(err.message || '导入 .gitignore 失败');
    } finally {
      setIsImporting(false);
    }
  };

  // 应用技术栈预设
  const handleSelectPreset = (preset: IgnorePresetGroup) => {
    const nextValue = mergeRules(value, preset.patterns, presetApplyMode);
    onChange(nextValue);
    setIsPresetsOpen(false);
  };

  // 根据规则名称获取对应的图标
  const getRuleIcon = (rule: string) => {
    if (rule.endsWith('/')) {
      return <Folder className="w-3.5 h-3.5 text-amber-500/80 shrink-0" />;
    }
    if (rule.includes('*') || rule.includes('?')) {
      return <Search className="w-3.5 h-3.5 text-sky-500/80 shrink-0" />;
    }
    return <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  };

  return (
    <div className={`flex flex-col h-full space-y-3.5 ${className}`}>
      {/* 顶部操作工具栏 */}
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-foreground">已排除项目</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-zinc-800/80 border border-zinc-700/60 text-zinc-300">
            {rules.length} 条
          </span>
        </div>

        <div className="flex items-center gap-1.5 relative" ref={presetsRef}>
          {/* 导入 .gitignore */}
          <button
            type="button"
            onClick={handleImportGitignore}
            disabled={isImporting}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-zinc-700/60 bg-zinc-800/60 hover:bg-zinc-800 text-zinc-300 hover:text-foreground transition-colors disabled:opacity-50"
            title={localPath ? `从 ${localPath}/.gitignore 导入` : '请先在「基础连接」选择本地目录'}
          >
            {isImporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
            ) : (
              <FileCode className="w-3.5 h-3.5 text-blue-400" />
            )}
            <span>导入 .gitignore</span>
          </button>

          {/* 预设模板菜单按钮 */}
          <button
            type="button"
            onClick={() => setIsPresetsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-zinc-700/60 bg-zinc-800/60 hover:bg-zinc-800 text-zinc-300 hover:text-foreground transition-colors"
          >
            <span>常用预设</span>
            <ChevronDown className="w-3 h-3 text-zinc-400" />
          </button>

          {/* 模式切换 (卡片 / 纯文本) */}
          <div className="flex items-center rounded border border-zinc-700/60 bg-zinc-800/50 p-0.5 ml-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1 rounded text-xs transition-colors ${
                viewMode === 'cards'
                  ? 'bg-zinc-700 text-foreground shadow-sm'
                  : 'text-zinc-400 hover:text-foreground'
              }`}
              title="卡片标签视图"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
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
          {rules.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center justify-center h-7 w-7 rounded border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 hover:border-rose-500/60 text-rose-500 dark:text-rose-400 transition-colors ml-0.5"
              title="清空全部规则"
              aria-label="清空全部规则"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {/* 预设下拉弹出层 */}
          {isPresetsOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-72 p-1.5 rounded-lg border border-zinc-700/80 bg-toolbar shadow-2xl z-50 text-xs">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-400 border-b border-zinc-700/50 mb-1 flex items-center justify-between">
                <span>技术栈预设模板</span>
                <div className="flex items-center gap-1 font-normal">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPresetApplyMode('append');
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] transition-colors ${
                      presetApplyMode === 'append'
                        ? 'bg-blue-500/20 text-blue-500 dark:text-blue-400 font-semibold'
                        : 'text-zinc-500 hover:text-foreground'
                    }`}
                  >
                    追加
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPresetApplyMode('replace');
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] transition-colors ${
                      presetApplyMode === 'replace'
                        ? 'bg-blue-500/20 text-blue-500 dark:text-blue-400 font-semibold'
                        : 'text-zinc-500 hover:text-foreground'
                    }`}
                  >
                    覆盖
                  </button>
                </div>
              </div>

              <div className="space-y-0.5 max-h-60 overflow-y-auto">
                {COMMON_IGNORE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className="w-full text-left px-2.5 py-2 rounded hover:bg-zinc-800/80 text-foreground transition-colors group flex flex-col"
                  >
                    <span className="font-medium text-foreground group-hover:text-blue-500 dark:group-hover:text-blue-400">
                      {preset.name}
                    </span>
                    <span className="text-[10px] text-zinc-500 line-clamp-1 mt-0.5">
                      {preset.description}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 主展示区：卡片视图 OR 文本视图 */}
      {viewMode === 'cards' ? (
        <div className="flex flex-col flex-1 min-h-0 space-y-3">
          {/* 快速添加栏 */}
          <div className="flex gap-2 shrink-0">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={inputRule}
                onChange={(e) => setInputRule(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="输入排除规则或通配符，如 dist/、*.log、.env*（回车添加）"
                className="project-input project-path text-xs !py-1.5 pl-3 pr-8 w-full"
              />
              {inputRule && (
                <button
                  type="button"
                  onClick={() => setInputRule('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleAddRule}
              disabled={!inputRule.trim()}
              className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-foreground border border-zinc-700/60 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加</span>
            </button>
          </div>

          {/* 规则芯片卡片区 */}
          <div className="flex-1 min-h-[140px] max-h-[220px] overflow-y-auto p-3 rounded-lg border border-zinc-800 bg-zinc-950/40">
            {rules.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4">
                <FileCode className="w-8 h-8 text-zinc-600 mb-2 opacity-50" />
                <p className="text-xs text-zinc-400 font-medium">暂无排除规则</p>
                <p className="text-[11px] text-zinc-600 mt-1 max-w-sm">
                  所有文件均会参与比对与部署。您可以使用上方输入框添加，或点击下方常用标签一键加入。
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 content-start">
                {rules.map((rule) => (
                  <div
                    key={rule}
                    className="group inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md text-xs font-mono bg-zinc-900 border border-zinc-700/70 text-zinc-200 hover:border-zinc-500 transition-all shadow-sm"
                  >
                    {getRuleIcon(rule)}
                    <span className="select-all">{rule}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRule(rule)}
                      className="w-4 h-4 rounded flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors ml-0.5"
                      title={`移除 ${rule}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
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
            placeholder={'例如：\nnode_modules/\n.git/\ndist/\n*.log\n.env.local'}
            className="project-input project-path project-textarea font-mono text-xs w-full flex-1 min-h-[180px] resize-none"
          />
        </div>
      )}

      {/* 底部推荐规则池 */}
      <div className="pt-2 border-t border-zinc-800/80 shrink-0 space-y-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-zinc-500 shrink-0 select-none">推荐规则库：</span>
          {QUICK_IGNORE_TAGS.map((tag) => {
            const active = hasRuleInText(value, tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onChange(toggleRuleInText(value, tag))}
                title={active ? `点击移除 ${tag}` : `点击添加 ${tag}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono transition-colors border ${
                  active
                    ? 'bg-blue-500/15 border-blue-500/40 text-blue-500 dark:text-blue-300 hover:bg-blue-500/25'
                    : 'bg-zinc-800/40 border-zinc-700/50 text-zinc-500 hover:border-zinc-500 hover:text-foreground'
                }`}
              >
                {active ? (
                  <Check className="w-2.5 h-2.5 text-blue-500 dark:text-blue-400 shrink-0" />
                ) : (
                  <Plus className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                )}
                <span>{tag}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-zinc-500">
          以 <code className="font-mono text-zinc-400">/</code> 结尾表示匹配目录，支持通配符（如 <code className="font-mono text-zinc-400">*.log</code>）。高亮药丸表示已包含。
        </p>
      </div>
    </div>
  );
};
