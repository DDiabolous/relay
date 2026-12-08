import { useMemo } from 'react';
import {
  Monitor,
  Moon,
  Sun,
  SunMoon,
  Palette,
  Terminal as TerminalIcon,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider';
import {
  useTerminalSettings,
  TERMINAL_FONT_OPTIONS,
  DEFAULT_TERMINAL_FONT_SIZE,
  DEFAULT_TERMINAL_FONT_FAMILY,
} from '../theme/terminalSettings';
import { CustomSelect } from './CustomSelect';

export function AppearanceSettings() {
  const { theme, preference, setPreference } = useTheme();
  const {
    fontSize,
    fontFamily,
    highlight,
    setFontSize,
    setFontFamily,
    setHighlight,
  } = useTerminalSettings();

  // 格式化字体下拉列表选项
  const fontOptions = useMemo(
    () =>
      TERMINAL_FONT_OPTIONS.map((f) => ({
        value: f.value,
        label: f.label,
      })),
    []
  );

  // 恢复默认设置
  const handleResetTerminal = () => {
    setFontSize(DEFAULT_TERMINAL_FONT_SIZE);
    setFontFamily(DEFAULT_TERMINAL_FONT_FAMILY);
    setHighlight(true);
  };

  const isDefaultTerminal =
    fontSize === DEFAULT_TERMINAL_FONT_SIZE &&
    fontFamily === DEFAULT_TERMINAL_FONT_FAMILY &&
    highlight === true;

  return (
    <div className="space-y-6">
      {/* 头部说明 */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
        <div>
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Palette className="w-4 h-4 text-pink-500" />
            <span>外观设置</span>
          </h3>
          <p className="settings-description mt-0.5">
            定制工作台的主题色彩、SSH 终端字体排版与代码高亮视效。
          </p>
        </div>

        {!isDefaultTerminal && (
          <button
            type="button"
            onClick={handleResetTerminal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-zinc-700/60 bg-zinc-800/40 hover:bg-zinc-800 text-zinc-400 hover:text-foreground transition-colors"
            title="恢复默认排版设置"
          >
            <RotateCcw className="w-3 h-3" />
            <span>恢复默认</span>
          </button>
        )}
      </div>

      {/* 1. 界面主题 */}
      <div>
        <div className="mb-3">
          <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <SunMoon className="w-4 h-4 text-amber-500" />
            <span>界面主题</span>
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* 浅色主题卡片 */}
          <button
            type="button"
            onClick={() => setPreference('light')}
            className={`group relative flex flex-col p-3 rounded-lg border text-left transition-all ${
              preference === 'light'
                ? 'border-blue-500 bg-blue-500/5 ring-1 ring-blue-500/30'
                : 'border-zinc-800 bg-[var(--input-surface)] hover:border-zinc-700 hover:bg-[var(--control-hover)]'
            }`}
          >
            {/* 迷你窗口缩略图 */}
            <div className="w-full h-[68px] rounded border border-zinc-300 dark:border-zinc-700/80 bg-[#f6f8fa] p-1.5 mb-2.5 shadow-sm overflow-hidden flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              </div>
              <div className="flex gap-1.5 flex-1 mt-0.5 min-h-0">
                <div className="w-1/4 rounded bg-zinc-200" />
                <div className="flex-1 rounded bg-white border border-zinc-200/80 p-1 flex flex-col gap-1">
                  <div className="w-2/3 h-1.5 rounded bg-zinc-300" />
                  <div className="w-1/2 h-1.5 rounded bg-blue-400/80" />
                  <div className="w-3/4 h-1.5 rounded bg-emerald-500/40" />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between min-h-[22px] w-full">
              <div className="flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-xs font-semibold text-foreground">明亮浅色</span>
              </div>
              {preference === 'light' && (
                <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0" />
              )}
            </div>
          </button>

          {/* 暗色主题卡片 */}
          <button
            type="button"
            onClick={() => setPreference('dark')}
            className={`group relative flex flex-col p-3 rounded-lg border text-left transition-all ${
              preference === 'dark'
                ? 'border-blue-500 bg-blue-500/5 ring-1 ring-blue-500/30'
                : 'border-zinc-800 bg-[var(--input-surface)] hover:border-zinc-700 hover:bg-[var(--control-hover)]'
            }`}
          >
            {/* 迷你窗口缩略图 */}
            <div className="w-full h-[68px] rounded border border-zinc-700/80 bg-[#0d1117] p-1.5 mb-2.5 shadow-sm overflow-hidden flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500/80" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500/80" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/80" />
              </div>
              <div className="flex gap-1.5 flex-1 mt-0.5 min-h-0">
                <div className="w-1/4 rounded bg-zinc-800" />
                <div className="flex-1 rounded bg-[#161b22] border border-zinc-700/50 p-1 flex flex-col gap-1">
                  <div className="w-2/3 h-1.5 rounded bg-zinc-600" />
                  <div className="w-1/2 h-1.5 rounded bg-sky-400/80" />
                  <div className="w-3/4 h-1.5 rounded bg-emerald-400/60" />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between min-h-[22px] w-full">
              <div className="flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-xs font-semibold text-foreground">深色暗夜</span>
              </div>
              {preference === 'dark' && (
                <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0" />
              )}
            </div>
          </button>

          {/* 跟随系统卡片 (尺寸及内部元素与前两个完全对齐) */}
          <button
            type="button"
            onClick={() => setPreference('system')}
            className={`group relative flex flex-col p-3 rounded-lg border text-left transition-all ${
              preference === 'system'
                ? 'border-blue-500 bg-blue-500/5 ring-1 ring-blue-500/30'
                : 'border-zinc-800 bg-[var(--input-surface)] hover:border-zinc-700 hover:bg-[var(--control-hover)]'
            }`}
          >
            {/* 迷你窗口缩略图 */}
            <div className="w-full h-[68px] rounded border border-zinc-300 dark:border-zinc-700/80 overflow-hidden mb-2.5 shadow-sm flex flex-col bg-[#f6f8fa] dark:bg-[#0d1117]">
              {/* 顶部标题栏（与前两张卡片保持相同对齐与点位） */}
              <div className="p-1.5 flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              </div>
              {/* 双色切分内容区 */}
              <div className="flex flex-1 min-h-0">
                {/* 左半浅色 */}
                <div className="w-1/2 h-full bg-[#f6f8fa] p-1 flex gap-1 border-r border-zinc-200 dark:border-zinc-800">
                  <div className="w-1/3 rounded bg-zinc-200" />
                  <div className="flex-1 rounded bg-white border border-zinc-200/60 p-0.5 flex flex-col gap-0.5">
                    <div className="w-full h-1 rounded bg-zinc-300" />
                    <div className="w-3/4 h-1 rounded bg-blue-400/80" />
                  </div>
                </div>
                {/* 右半深色 */}
                <div className="w-1/2 h-full bg-[#0d1117] p-1 flex gap-1">
                  <div className="w-1/3 rounded bg-zinc-800" />
                  <div className="flex-1 rounded bg-[#161b22] border border-zinc-700/40 p-0.5 flex flex-col gap-0.5">
                    <div className="w-full h-1 rounded bg-zinc-600" />
                    <div className="w-3/4 h-1 rounded bg-sky-400/80" />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between min-h-[22px] w-full">
              <div className="flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-xs font-semibold text-foreground">跟随系统</span>
              </div>
              {preference === 'system' && (
                <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* 2. 终端显示与代码排版 (左控右览) */}
      <div className="pt-5 border-t border-zinc-800">
        <div className="mb-3">
          <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <TerminalIcon className="w-4 h-4 text-sky-400" />
            <span>终端显示</span>
          </h4>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 左侧控制项 (占 6 列，按右侧终端高度的 90% 居中分布，上下相对右侧突出部分严格对称) */}
          <div className="lg:col-span-6 h-full flex flex-col justify-center">
            <div className="h-[80%] flex flex-col justify-between gap-5 lg:gap-0">
              {/* 行 1: 终端字号 (统一高度 h-8，左对齐，去内旋钮，单位在后，横排加减) */}
              <div className="flex items-center min-h-[34px]">
                <label
                  htmlFor="terminal-font-size-input"
                  className="w-20 shrink-0 text-xs font-medium text-foreground select-none"
                >
                  终端字号
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="terminal-font-size-input"
                    type="number"
                    min={8}
                    max={36}
                    step={0.5}
                    value={fontSize}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val)) setFontSize(val);
                    }}
                    placeholder="12"
                    className="!h-8 w-14 text-center font-mono text-xs project-input !py-0 px-2 rounded-md [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span className="text-xs text-zinc-500 font-mono select-none px-0.5">
                    px
                  </span>
                  <div className="flex items-center gap-1 ml-0.5">
                    <button
                      type="button"
                      onClick={() => setFontSize(Math.max(8, Number((fontSize - 1).toFixed(1))))}
                      className="h-8 w-8 rounded-md border border-[var(--input-border)] bg-[var(--input-surface)] hover:bg-[var(--control-hover)] text-foreground flex items-center justify-center text-sm font-mono transition-colors"
                      title="减小 1px"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontSize(Math.min(36, Number((fontSize + 1).toFixed(1))))}
                      className="h-8 w-8 rounded-md border border-[var(--input-border)] bg-[var(--input-surface)] hover:bg-[var(--control-hover)] text-foreground flex items-center justify-center text-sm font-mono transition-colors"
                      title="增大 1px"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* 行 2: 字体 (统一高度 h-8，与上方字号左对齐) */}
              <div className="flex items-center min-h-[34px]">
                <label className="w-20 shrink-0 text-xs font-medium text-foreground select-none">
                  字体
                </label>
                <div className="w-[220px]">
                  <CustomSelect
                    label="字体"
                    value={fontFamily}
                    options={fontOptions}
                    onChange={(val) => setFontFamily(val)}
                    placeholder="选择字体"
                    className="w-full text-xs [&_.command-select-trigger]:!h-8 [&_.command-select-trigger]:!rounded-md [&_.command-select-trigger]:!text-xs [&_.command-select-trigger]:px-2.5"
                  />
                </div>
              </div>

              {/* 行 3: 语法色彩与高亮增强 (去掉边框) */}
              <div className="flex items-center justify-between min-h-[34px]">
                <div className="pr-3 min-w-0">
                  <div className="text-xs font-medium text-foreground">
                    语法色彩与高亮增强
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed truncate">
                    开启彩色 Prompt、命令区分及文件色彩
                  </div>
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="终端语法与色彩高亮"
                  className="post-hook-toggle cursor-pointer shrink-0"
                  checked={highlight}
                  onChange={(e) => setHighlight(e.target.checked)}
                />
              </div>
            </div>
          </div>

          {/* 右侧实时看板 (占 6 列，与左侧高度及基线完全对齐) */}
          <div className="lg:col-span-6 flex flex-col h-full sticky top-0">

            {/* 模拟终端视窗容器 */}
            <div
              className={`rounded-lg border border-[var(--input-border)] shadow-lg overflow-hidden flex flex-col transition-colors ${
                theme === 'light'
                  ? 'bg-[#f6f8fa] shadow-zinc-200/50'
                  : 'bg-[#0d1117] shadow-black/40'
              }`}
            >
              {/* 视窗标题栏（去掉了红绿灯） */}
              <div
                className="px-3 py-1.5 border-b flex items-center justify-between select-none bg-[var(--control-hover)] border-[var(--input-border)]"
              >
                <span className="text-[11px] font-mono text-zinc-500">
                  root@aliyun-web:~
                </span>
                <span className="text-[10px] font-mono text-zinc-400">bash</span>
              </div>

              {/* 模拟终端视窗内容 (完全遵循用户调节的字体、字号与色彩) */}
              <div
                className="p-3.5 space-y-2 select-text overflow-hidden transition-all"
                style={{
                  fontFamily,
                  fontSize: `${fontSize}px`,
                  lineHeight: 1.35,
                }}
              >
                {/* 命令行 1 */}
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {highlight ? (
                      <>
                        <span className="text-rose-500 font-semibold">root</span>
                        <span className="text-zinc-500">@</span>
                        <span className="text-sky-500">server</span>
                        <span className="text-zinc-400">:</span>
                        <span className="text-blue-500">~</span>
                        <span className="text-zinc-400">#</span>
                      </>
                    ) : (
                      <span className="text-zinc-400 font-normal">root@server:~#</span>
                    )}
                    <span className="text-foreground font-medium">
                      git status
                    </span>
                  </div>
                  <div className={`text-[0.9em] mt-0.5 ${highlight ? 'text-emerald-500' : 'text-zinc-500'}`}>
                    On branch production (up to date)
                  </div>
                </div>

                {/* 代码差异示例行 */}
                <div className={`p-1.5 rounded text-[0.88em] border border-[var(--input-border)] space-y-0.5 ${
                  theme === 'light'
                    ? 'bg-white/80 text-zinc-800'
                    : 'bg-zinc-900/60 text-zinc-300'
                }`}>
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
                    <span className="select-none font-bold">+</span>
                    <span>const DEPLOY_PORT = 3001;</span>
                  </div>
                  <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 line-through opacity-75">
                    <span className="select-none font-bold">-</span>
                    <span>const DEPLOY_PORT = 3000;</span>
                  </div>
                </div>

                {/* 命令行 2 */}
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {highlight ? (
                      <>
                        <span className="text-rose-500 font-semibold">root</span>
                        <span className="text-zinc-500">@</span>
                        <span className="text-sky-500">server</span>
                        <span className="text-zinc-400">:</span>
                        <span className="text-blue-500">~</span>
                        <span className="text-zinc-400">#</span>
                      </>
                    ) : (
                      <span className="text-zinc-400 font-normal">root@server:~#</span>
                    )}
                    <span className="text-foreground font-medium">
                      pm2 reload app
                    </span>
                  </div>
                  <div className={`text-[0.9em] mt-0.5 ${highlight ? 'text-sky-500' : 'text-zinc-500'}`}>
                    [PM2] Process restarted successfully (pid: 4821)
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
