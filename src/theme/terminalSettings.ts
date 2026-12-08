import { useState, useEffect } from 'react';
import type { ITheme } from '@xterm/xterm';

export const TERMINAL_FONT_SIZES = [12, 13, 13.5, 14, 15, 16];

export const TERMINAL_FONT_OPTIONS = [
  {
    id: 'jetbrains',
    label: 'JetBrains Mono (推荐)',
    value: "'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  },
  {
    id: 'fira',
    label: 'Fira Code',
    value: "'Fira Code', 'JetBrains Mono', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  },
  {
    id: 'menlo',
    label: 'Menlo (macOS 经典)',
    value: "Menlo, Monaco, 'Courier New', monospace",
  },
  {
    id: 'monaco',
    label: 'Monaco',
    value: "Monaco, Menlo, 'Courier New', monospace",
  },
  {
    id: 'consolas',
    label: 'Consolas (Windows 经典)',
    value: "Consolas, Menlo, Monaco, 'Courier New', monospace",
  },
  {
    id: 'system',
    label: '系统默认等宽 (System Monospace)',
    value: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
];

export const DEFAULT_TERMINAL_FONT_SIZE = 12;
export const DEFAULT_TERMINAL_FONT_FAMILY = TERMINAL_FONT_OPTIONS[0].value;
export const TERMINAL_LINE_HEIGHT = 1.25; // 行高固定 1.25，不加入设置

// 方案三：高对比度护眼浅色调色盘（基于 GitHub Light / VS Code Light+ 精调，针对白底高亮强化）
export const LIGHT_TERMINAL_THEME: ITheme = {
  background: '#f6f8fa',
  foreground: '#24292f',
  cursor: '#0969da',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(9, 105, 218, 0.22)',
  selectionInactiveBackground: 'rgba(9, 105, 218, 0.12)',
  black: '#24292f',
  brightBlack: '#57606a',
  red: '#cf222e',
  brightRed: '#a40e26',
  green: '#116329',
  brightGreen: '#1a7f37',
  yellow: '#9a6700',
  brightYellow: '#7d4e00',
  blue: '#0969da',
  brightBlue: '#218bff',
  magenta: '#8250df',
  brightMagenta: '#a475f9',
  cyan: '#1b7c83',
  brightCyan: '#3192aa',
  white: '#d0d7de',
  brightWhite: '#f6f8fa',
};

// 沉浸暗色调色盘
export const DARK_TERMINAL_THEME: ITheme = {
  background: '#0d1117',
  foreground: '#e6edf3',
  cursor: '#58a6ff',
  cursorAccent: '#0d1117',
  selectionBackground: 'rgba(56, 139, 253, 0.3)',
  selectionInactiveBackground: 'rgba(56, 139, 253, 0.15)',
  black: '#484f58',
  brightBlack: '#6e7681',
  red: '#ff7b72',
  brightRed: '#ffa198',
  green: '#3fb950',
  brightGreen: '#56d364',
  yellow: '#d29922',
  brightYellow: '#e3b341',
  blue: '#58a6ff',
  brightBlue: '#79c0ff',
  magenta: '#bc8cff',
  brightMagenta: '#d2a8ff',
  cyan: '#39c5cf',
  brightCyan: '#56d4dd',
  white: '#b1bac4',
  brightWhite: '#f0f6fc',
};

export function getTerminalTheme(theme: 'light' | 'dark', highlight: boolean = true): ITheme {
  const base = theme === 'light' ? LIGHT_TERMINAL_THEME : DARK_TERMINAL_THEME;
  if (!highlight) {
    const fg = base.foreground || (theme === 'light' ? '#24292f' : '#e6edf3');
    const faint = theme === 'light' ? '#57606a' : '#8b949e';
    return {
      ...base,
      black: fg,
      brightBlack: faint,
      red: fg,
      brightRed: fg,
      green: fg,
      brightGreen: fg,
      yellow: fg,
      brightYellow: fg,
      blue: fg,
      brightBlue: fg,
      magenta: fg,
      brightMagenta: fg,
      cyan: fg,
      brightCyan: fg,
      white: fg,
      brightWhite: fg,
    };
  }
  return base;
}

const STORAGE_KEY_SIZE = 'deployer_terminal_font_size';
const STORAGE_KEY_FAMILY = 'deployer_terminal_font_family';
const STORAGE_KEY_HIGHLIGHT = 'deployer_terminal_highlight';
export const DEFAULT_TERMINAL_HIGHLIGHT = true;

const LISTENERS = new Set<() => void>();

function notify() {
  LISTENERS.forEach((l) => l());
}

export function getTerminalFontSize(): number {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_SIZE);
    if (saved) {
      const parsed = parseFloat(saved);
      if (!isNaN(parsed) && parsed >= 8 && parsed <= 36) return parsed;
    }
  } catch {}
  return DEFAULT_TERMINAL_FONT_SIZE;
}

export function setTerminalFontSize(size: number) {
  try {
    localStorage.setItem(STORAGE_KEY_SIZE, String(size));
  } catch {}
  notify();
}

export function getTerminalFontFamily(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_FAMILY);
    if (saved) return saved;
  } catch {}
  return DEFAULT_TERMINAL_FONT_FAMILY;
}

export function setTerminalFontFamily(family: string) {
  try {
    localStorage.setItem(STORAGE_KEY_FAMILY, family);
  } catch {}
  notify();
}

export function getTerminalHighlight(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_HIGHLIGHT);
    if (saved !== null) {
      return saved === 'true';
    }
  } catch {}
  return DEFAULT_TERMINAL_HIGHLIGHT;
}

export function setTerminalHighlight(enabled: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY_HIGHLIGHT, String(enabled));
  } catch {}
  notify();
}

export function useTerminalSettings() {
  const [fontSize, setFontSizeState] = useState(getTerminalFontSize);
  const [fontFamily, setFontFamilyState] = useState(getTerminalFontFamily);
  const [highlight, setHighlightState] = useState(getTerminalHighlight);

  useEffect(() => {
    const handler = () => {
      setFontSizeState(getTerminalFontSize());
      setFontFamilyState(getTerminalFontFamily());
      setHighlightState(getTerminalHighlight());
    };
    LISTENERS.add(handler);
    return () => {
      LISTENERS.delete(handler);
    };
  }, []);

  return {
    fontSize,
    fontFamily,
    highlight,
    lineHeight: TERMINAL_LINE_HEIGHT,
    setFontSize: setTerminalFontSize,
    setFontFamily: setTerminalFontFamily,
    setHighlight: setTerminalHighlight,
  };
}
