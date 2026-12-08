import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Columns,
  AlignJustify,
  WrapText,
  CheckCircle2,
  AlertCircle,
  FoldVertical,
  UnfoldVertical,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { DiffFile, DiffLine } from '../types';
import { detectLanguage, highlightLine } from '../utils/syntax';

interface DiffViewerProps {
  file?: DiffFile;
  onAiExplain?: (file: DiffFile) => void;
  onAiSummarizeDoc?: (file: DiffFile) => void;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({
  file,
  onAiExplain,
  onAiSummarizeDoc,
}) => {
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>(() => {
    try {
      const saved = localStorage.getItem('relay_diff_mode');
      if (saved === 'split' || saved === 'unified') return saved;
    } catch {}
    return 'unified';
  });
  const [wrapLines, setWrapLines] = useState<boolean>(false);
  const [expandedFolds, setExpandedFolds] = useState<Set<string>>(new Set());

  // 文件切换时重置展开状态
  useEffect(() => {
    setExpandedFolds(new Set());
  }, [file?.path]);

  const handleSetDiffMode = (mode: 'split' | 'unified') => {
    setDiffMode(mode);
    try {
      localStorage.setItem('relay_diff_mode', mode);
    } catch {}
  };

  // 双栏模式同步联动滚动
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const isSyncingScroll = useRef<'left' | 'right' | null>(null);

  const handleScroll = (source: 'left' | 'right') => {
    if (isSyncingScroll.current && isSyncingScroll.current !== source) return;
    const from = source === 'left' ? leftPaneRef.current : rightPaneRef.current;
    const to = source === 'left' ? rightPaneRef.current : leftPaneRef.current;
    if (!from || !to) return;

    isSyncingScroll.current = source;
    to.scrollTop = from.scrollTop;
    to.scrollLeft = from.scrollLeft;

    requestAnimationFrame(() => {
      isSyncingScroll.current = null;
    });
  };

  const langInfo = useMemo(() => detectLanguage(file?.path), [file?.path]);

  // 收集所有折叠块 ID
  const allFoldIds = useMemo(() => {
    return (file?.lines || []).filter((l) => l.type === 'fold' && l.foldId).map((l) => l.foldId!);
  }, [file?.lines]);

  const allExpanded = allFoldIds.length > 0 && allFoldIds.every((id) => expandedFolds.has(id));

  const toggleFold = (foldId: string) => {
    setExpandedFolds((prev) => {
      const next = new Set(prev);
      if (next.has(foldId)) {
        next.delete(foldId);
      } else {
        next.add(foldId);
      }
      return next;
    });
  };

  const toggleAllFolds = () => {
    if (allExpanded) {
      setExpandedFolds(new Set());
    } else {
      setExpandedFolds(new Set(allFoldIds));
    }
  };

  // 动态展开折叠行
  const renderedLines = useMemo(() => {
    if (!file?.lines) return [];
    const res: DiffLine[] = [];
    for (const line of file.lines) {
      if (line.type === 'fold') {
        if (line.foldId && expandedFolds.has(line.foldId) && line.collapsedLines) {
          res.push(...line.collapsedLines);
        } else {
          res.push(line);
        }
      } else {
        res.push(line);
      }
    }
    return res;
  }, [file?.lines, expandedFolds]);

  if (!file) {
    return (
      <main className="flex-1 flex items-center justify-center text-zinc-500 font-mono text-xs">
        请在左侧选择文件以查看差异
      </main>
    );
  }

  // 拆分出本地行与服务器行（支持折叠行展示）
  const localLines = renderedLines.filter((l) => l.type === 'same' || l.type === 'added' || l.type === 'fold');
  const serverLines = renderedLines.filter((l) => l.type === 'same' || l.type === 'removed' || l.type === 'fold');
  const hasDiff = file.lines.some((l) => l.type === 'added' || l.type === 'removed');

  return (
    <main className="diff-viewer flex-1 flex flex-col overflow-hidden bg-workspace">
      {/* 头部工具栏 */}
      <div className="h-10 px-3 border-b border-zinc-800 flex items-center justify-between text-xs bg-toolbar">
        {/* 左侧：文件信息与状态 */}
        <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
          <span className="text-zinc-500 shrink-0 font-medium">当前文件:</span>
          <span className="font-mono font-semibold text-foreground truncate min-w-0" title={file.path}>
            {file.path}
          </span>

          {/* 差异状态图标 */}
          {hasDiff ? (
            <span
              className="inline-flex items-center justify-center p-0.5 text-amber-500 shrink-0"
              title="存在差异"
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
            </span>
          ) : (
            <span
              className="inline-flex items-center justify-center p-0.5 text-emerald-500 shrink-0"
              title="内容一致"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            </span>
          )}

          {/* 自动识别的编程语言 Badge（精巧小尺寸，与 Relay 配色统一） */}
          <span
            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono leading-none shrink-0 whitespace-nowrap border border-zinc-700/60 bg-zinc-800/60 text-zinc-400"
            title={`自动识别语言: ${langInfo.name}`}
          >
            {langInfo.name}
          </span>

          {/* 本地已删除状态 Badge */}
          {file.status === 'D' && (
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium leading-none shrink-0 whitespace-nowrap border border-rose-900/50 bg-rose-950/30 text-rose-400"
              title="该文件本地已删除，部署时将从远程服务器清理"
            >
              本地已删除
            </span>
          )}

          {/* AI 解读改动快捷操作按钮 */}
          {hasDiff && (
            <button
              type="button"
              onClick={() => {
                if (onAiExplain) {
                  onAiExplain(file);
                } else {
                  window.dispatchEvent(new CustomEvent('relay:ai-explain-diff', { detail: { file } }));
                }
              }}
              title="让 AI 助手总结分析当前文件差异与改动意图"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium text-zinc-300 hover:text-foreground bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700/60 transition-colors shrink-0 whitespace-nowrap cursor-pointer active:scale-95"
            >
              <Sparkles className="w-3 h-3 text-zinc-400" />
              <span>解读改动</span>
            </button>
          )}

          {/* AI 总结整个文档快捷操作按钮 */}
          <button
            type="button"
            onClick={() => {
              if (onAiSummarizeDoc) {
                onAiSummarizeDoc(file);
              } else {
                window.dispatchEvent(new CustomEvent('relay:ai-summarize-doc', { detail: { file } }));
              }
            }}
            title="让 AI 助手对当前文件的完整内容进行全篇结构化总结"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium text-zinc-300 hover:text-foreground bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700/60 transition-colors shrink-0 whitespace-nowrap cursor-pointer active:scale-95"
          >
            <BookOpen className="w-3 h-3 text-zinc-400" />
            <span>总结全文</span>
          </button>
        </div>

        {/* 右侧控制组 */}
        <div className="flex items-center gap-2 shrink-0">
          {/* 全部展开/折叠未修改代码行按钮 */}
          {allFoldIds.length > 0 && (
            <button
              type="button"
              onClick={toggleAllFolds}
              title={allExpanded ? '折叠所有未修改代码行' : '展开所有未修改代码行'}
              aria-label="展开或折叠未修改代码"
              className="p-1.5 rounded-md flex items-center justify-center transition-colors border-0 outline-none bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]"
            >
              {allExpanded ? (
                <FoldVertical className="w-3.5 h-3.5 text-zinc-200" />
              ) : (
                <UnfoldVertical className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {/* 折行切换按钮（无边框仅图标） */}
          <button
            type="button"
            onClick={() => setWrapLines((prev) => !prev)}
            title={wrapLines ? '关闭代码自动折行' : '开启代码自动折行'}
            aria-label="代码自动折行"
            aria-pressed={wrapLines}
            className={`p-1.5 rounded-md flex items-center justify-center transition-colors border-0 outline-none ${
              wrapLines
                ? 'bg-[var(--row-selected)] text-foreground font-medium'
                : 'bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
            }`}
          >
            <WrapText className="w-3.5 h-3.5" />
          </button>

          {/* 单双栏模式切换（仅图标） */}
          <div className="segmented-control flex items-center rounded-md p-0.5 bg-[var(--segment-track)] border-0">
            <button
              type="button"
              onClick={() => handleSetDiffMode('unified')}
              title="合并单栏行级比对"
              aria-label="单栏模式"
              aria-pressed={diffMode === 'unified'}
              className={`p-1 rounded flex items-center justify-center transition-colors border-0 outline-none ${
                diffMode === 'unified'
                  ? 'bg-[var(--segment-active)] text-foreground shadow-sm font-medium'
                  : 'bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
              }`}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetDiffMode('split')}
              title="双栏左右并排比对"
              aria-label="双栏模式"
              aria-pressed={diffMode === 'split'}
              className={`p-1 rounded flex items-center justify-center transition-colors border-0 outline-none ${
                diffMode === 'split'
                  ? 'bg-[var(--segment-active)] text-foreground shadow-sm font-medium'
                  : 'bg-transparent text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
              }`}
            >
              <Columns className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 差异内容视窗 */}
      <div className="flex-1 overflow-hidden p-3 font-mono text-xs leading-relaxed">
        {diffMode === 'split' ? (
          /* ================= 双栏模式 (Side-by-Side) 严格保持 50%/50% 对称 ================= */
          <div className="flex border border-zinc-800 rounded-lg h-full overflow-hidden bg-editor shadow-sm">
            {/* 槽位 1：本地文件 (严格 50% 宽度) */}
            <div className="flex-1 w-1/2 min-w-0 flex flex-col border-r border-zinc-800 overflow-hidden">
              <div className="h-8 px-3 border-b border-zinc-800 bg-[var(--input-surface)] flex items-center justify-between text-xs">
                <span className="text-foreground font-semibold">本地</span>
                <span className="text-zinc-500 font-mono text-[11px]">{localLines.length} 行</span>
              </div>
              <div
                ref={leftPaneRef}
                onScroll={() => handleScroll('left')}
                className="flex-1 overflow-auto p-2 space-y-0.5"
              >
                {file.status === 'D' && localLines.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-500 font-mono text-xs select-none">
                    <span className="text-rose-400 font-medium">本地文件已删除</span>
                    <span className="text-[11px] text-zinc-600 mt-1">部署时将同步从服务器删除此文件</span>
                  </div>
                ) : (
                  localLines.map((line, idx) => {
                  if (line.type === 'fold') {
                    return (
                      <div
                        key={line.foldId || idx}
                        role="button"
                        tabIndex={0}
                        onClick={() => line.foldId && toggleFold(line.foldId)}
                        onKeyDown={(e) => e.key === 'Enter' && line.foldId && toggleFold(line.foldId)}
                        className="group flex items-center justify-between py-1 px-2.5 my-1 rounded bg-zinc-800/40 hover:bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer border border-zinc-700/60 transition-all select-none font-mono text-[11px]"
                        title="点击展开被折叠的相同代码行"
                      >
                        <span className="flex items-center gap-1.5 font-semibold">
                          <UnfoldVertical className="w-3.5 h-3.5 text-zinc-400 group-hover:scale-110 transition-transform" />
                          <span>省略 {line.collapsedCount} 行未修改代码</span>
                        </span>
                        <span className="text-zinc-500 group-hover:text-zinc-300 text-[10px] font-sans">展开 ▾</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={idx}
                      className={`flex items-start rounded-sm ${
                        line.type === 'added'
                          ? 'diff-added border-l-2 border-emerald-500 bg-emerald-500/10 text-foreground font-medium'
                          : line.type === 'removed'
                          ? 'diff-removed border-l-2 border-rose-500 bg-rose-500/10 text-zinc-400'
                          : 'text-foreground'
                      }`}
                    >
                      <span className="w-9 shrink-0 text-zinc-500 select-none text-right pr-2 text-[11px]">
                        {line.localLineNo || ''}
                      </span>
                      <span
                        className={`w-4 shrink-0 select-none text-center font-bold text-xs ${
                          line.type === 'added'
                            ? 'text-emerald-500'
                            : line.type === 'removed'
                            ? 'text-rose-500'
                            : 'text-zinc-600'
                        }`}
                      >
                        {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                      </span>
                      <span
                        className={`flex-1 min-w-0 ${
                          wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                        }`}
                        dangerouslySetInnerHTML={{
                          __html: highlightLine(line.content, langInfo.prismLang),
                        }}
                      />
                    </div>
                  );
                })
              )}
              </div>
            </div>

            {/* 槽位 2：服务器文件 (严格 50% 宽度) */}
            <div className="flex-1 w-1/2 min-w-0 flex flex-col overflow-hidden">
              <div className="h-8 px-3 border-b border-zinc-800 bg-[var(--input-surface)] flex items-center justify-between text-xs">
                <span className="text-zinc-400 font-semibold">服务器</span>
                <span className="text-zinc-500 font-mono text-[11px]">{serverLines.length} 行</span>
              </div>
              <div
                ref={rightPaneRef}
                onScroll={() => handleScroll('right')}
                className="flex-1 overflow-auto p-2 space-y-0.5"
              >
                {file.status === 'A' && serverLines.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-500 font-mono text-xs select-none">
                    <span className="text-emerald-400 font-medium">服务器尚无此文件</span>
                    <span className="text-[11px] text-zinc-600 mt-1">部署时将推送到服务器</span>
                  </div>
                ) : (
                  serverLines.map((line, idx) => {
                  if (line.type === 'fold') {
                    return (
                      <div
                        key={line.foldId || idx}
                        role="button"
                        tabIndex={0}
                        onClick={() => line.foldId && toggleFold(line.foldId)}
                        onKeyDown={(e) => e.key === 'Enter' && line.foldId && toggleFold(line.foldId)}
                        className="group flex items-center justify-between py-1 px-2.5 my-1 rounded bg-zinc-800/40 hover:bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer border border-zinc-700/60 transition-all select-none font-mono text-[11px]"
                        title="点击展开被折叠的相同代码行"
                      >
                        <span className="flex items-center gap-1.5 font-semibold">
                          <UnfoldVertical className="w-3.5 h-3.5 text-zinc-400 group-hover:scale-110 transition-transform" />
                          <span>省略 {line.collapsedCount} 行未修改代码</span>
                        </span>
                        <span className="text-zinc-500 group-hover:text-zinc-300 text-[10px] font-sans">展开 ▾</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={idx}
                      className={`flex items-start rounded-sm ${
                        line.type === 'added'
                          ? 'diff-added border-l-2 border-emerald-500 bg-emerald-500/10 text-foreground font-medium'
                          : line.type === 'removed'
                          ? 'diff-removed border-l-2 border-rose-500 bg-rose-500/10 text-zinc-400'
                          : 'text-foreground'
                      }`}
                    >
                      <span className="w-9 shrink-0 text-zinc-500 select-none text-right pr-2 text-[11px]">
                        {line.serverLineNo || ''}
                      </span>
                      <span
                        className={`w-4 shrink-0 select-none text-center font-bold text-xs ${
                          line.type === 'added'
                            ? 'text-emerald-500'
                            : line.type === 'removed'
                            ? 'text-rose-500'
                            : 'text-zinc-600'
                        }`}
                      >
                        {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                      </span>
                      <span
                        className={`flex-1 min-w-0 ${
                          wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                        }`}
                        dangerouslySetInnerHTML={{
                          __html: highlightLine(line.content, langInfo.prismLang),
                        }}
                      />
                    </div>
                  );
                })
              )}
              </div>
            </div>
          </div>
        ) : (
          /* ================= 单栏模式 (Unified) ================= */
          <div className="border border-zinc-800 rounded-lg h-full flex flex-col overflow-hidden bg-editor shadow-sm">
            <div className="h-8 px-3 border-b border-zinc-800 bg-[var(--input-surface)] flex items-center justify-between text-xs text-zinc-400">
              <span className="font-semibold text-foreground">合并单栏行级比对</span>
              <span>+ 本地 / - 服务器</span>
            </div>
            <div className="flex-1 overflow-auto p-2 space-y-0.5">
              {renderedLines.map((line, idx) => {
                if (line.type === 'fold') {
                  return (
                    <div
                      key={line.foldId || idx}
                      role="button"
                      tabIndex={0}
                      onClick={() => line.foldId && toggleFold(line.foldId)}
                      onKeyDown={(e) => e.key === 'Enter' && line.foldId && toggleFold(line.foldId)}
                      className="group flex items-center justify-between py-1.5 px-3 my-1.5 rounded-md bg-zinc-800/40 hover:bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 cursor-pointer border border-zinc-700/60 transition-all select-none font-mono text-xs"
                      title="点击展开被折叠的相同代码行"
                    >
                      <div className="flex items-center gap-2 font-semibold">
                        <UnfoldVertical className="w-3.5 h-3.5 text-zinc-400 group-hover:scale-110 transition-transform" />
                        <span>@@ 省略 {line.collapsedCount || ''} 行未修改代码 @@</span>
                      </div>
                      <span className="text-zinc-500 group-hover:text-zinc-300 transition-colors text-[11px] font-sans">
                        展开代码 ▾
                      </span>
                    </div>
                  );
                }

                return (
                  <div
                    key={idx}
                    className={`flex items-start rounded-sm ${
                      line.type === 'added'
                        ? 'diff-added border-l-2 border-emerald-500 bg-emerald-500/10 text-foreground font-medium'
                        : line.type === 'removed'
                        ? 'diff-removed border-l-2 border-rose-500 bg-rose-500/10 text-zinc-400'
                        : 'text-foreground'
                    }`}
                  >
                    <span className="w-10 shrink-0 text-zinc-500 select-none text-right pr-2 text-[11px]">
                      {line.serverLineNo || ''}
                    </span>
                    <span className="w-10 shrink-0 text-zinc-500 select-none text-right pr-2 border-r border-zinc-800 text-[11px]">
                      {line.localLineNo || ''}
                    </span>
                    <span
                      className={`w-5 shrink-0 select-none text-center font-bold text-xs ${
                        line.type === 'added'
                          ? 'text-emerald-500'
                          : line.type === 'removed'
                          ? 'text-rose-500'
                          : 'text-zinc-600'
                      }`}
                    >
                      {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                    </span>
                    <span
                      className={`flex-1 min-w-0 pl-1 ${
                        wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                      }`}
                      dangerouslySetInnerHTML={{
                        __html: highlightLine(line.content, langInfo.prismLang),
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
