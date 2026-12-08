export interface IgnorePresetGroup {
  id: string;
  name: string;
  description: string;
  patterns: string[];
}

export const COMMON_IGNORE_PRESETS: IgnorePresetGroup[] = [
  {
    id: 'frontend',
    name: '前端工程 (Vue / React / Vite)',
    description: 'node_modules, dist, .env*.local, *.log, .DS_Store 等',
    patterns: [
      'node_modules/',
      'dist/',
      '.env*.local',
      '*.log',
      '.DS_Store',
      '.idea/',
      '.vscode/',
      '.cache/',
    ],
  },
  {
    id: 'nextjs',
    name: 'Next.js / Nuxt 全栈前端',
    description: '.next, .nuxt, node_modules, .env.local 等',
    patterns: [
      'node_modules/',
      '.next/',
      '.nuxt/',
      '.output/',
      'dist/',
      '.env*.local',
      '*.log',
      '.DS_Store',
    ],
  },
  {
    id: 'nodejs',
    name: 'Node.js 服务端',
    description: 'node_modules, logs, coverage, .env, .git',
    patterns: [
      'node_modules/',
      'logs/',
      '*.log',
      '.env',
      'coverage/',
      '.git/',
      '.DS_Store',
    ],
  },
  {
    id: 'python',
    name: 'Python 后端',
    description: '__pycache__, .venv, .pyc, .env, *.log',
    patterns: [
      '__pycache__/',
      '*.py[cod]',
      '*$py.class',
      '.venv/',
      'venv/',
      'env/',
      '.pytest_cache/',
      '.env',
      '*.log',
      '.DS_Store',
    ],
  },
  {
    id: 'java-go',
    name: 'Java / Go 编译工程',
    description: 'target, bin, *.class, *.exe, 日志',
    patterns: [
      'target/',
      'bin/',
      '*.class',
      '*.exe',
      '*.log',
      '.idea/',
      '.vscode/',
      '.DS_Store',
    ],
  },
  {
    id: 'dist-only',
    name: '纯产物部署 (忽略全部源码)',
    description: '仅部署构建后静态文件，忽略源码与配置',
    patterns: [
      'src/',
      'node_modules/',
      '.git/',
      '.vscode/',
      '.idea/',
      '*.md',
      'package.json',
      'tsconfig*.json',
      'vite.config.*',
      'pnpm-lock.yaml',
      'yarn.lock',
      'package-lock.json',
    ],
  },
  {
    id: 'basic',
    name: '基础通用规则',
    description: 'Git、系统缓存、日志与临时文件',
    patterns: [
      '.git/',
      '.svn/',
      '.DS_Store',
      'Thumbs.db',
      '*.log',
      '.idea/',
      '.vscode/',
      '*.tmp',
      '*.bak',
    ],
  },
];

export const QUICK_IGNORE_TAGS: string[] = [
  'node_modules/',
  '.git/',
  'dist/',
  '.env.local',
  '*.log',
  '.DS_Store',
  '.vscode/',
  '.idea/',
  '__pycache__/',
  '.venv/',
  'logs/',
];

export const QUICK_POST_HOOK_COMMANDS: { label: string; command: string }[] = [
  { label: 'npm prod', command: 'npm install --production' },
  { label: 'pnpm build', command: 'pnpm install && pnpm build' },
  { label: 'pm2 reload', command: 'pm2 reload all' },
  { label: 'pm2 restart', command: 'pm2 restart app' },
  { label: 'nginx reload', command: 'systemctl reload nginx' },
  { label: 'nginx restart', command: 'systemctl restart nginx' },
  { label: 'docker restart', command: 'docker compose restart' },
];

/**
 * 切换某个规则：若已在文本中，则移除；若不在，则末尾追加
 */
export function toggleRuleInText(currentText: string, rule: string): string {
  const lines = currentText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const targetRule = rule.trim();
  const existsIndex = lines.findIndex(l => l === targetRule);
  if (existsIndex >= 0) {
    lines.splice(existsIndex, 1);
  } else {
    lines.push(targetRule);
  }
  return lines.join('\n');
}

/**
 * 检查某个规则是否已在规则文本中
 */
export function hasRuleInText(currentText: string, rule: string): boolean {
  const lines = currentText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return lines.includes(rule.trim());
}

/**
 * 合并规则列表（覆盖 或 追加合并）
 */
export function mergeRules(currentText: string, newRules: string[], mode: 'replace' | 'append' = 'append'): string {
  const cleanNew = newRules.map(s => s.trim()).filter(Boolean);
  if (mode === 'replace') {
    return Array.from(new Set(cleanNew)).join('\n');
  }
  const existing = currentText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const merged = Array.from(new Set([...existing, ...cleanNew]));
  return merged.join('\n');
}

/**
 * 追加后置命令（避免重复）
 */
export function appendPostHookCommand(currentText: string, command: string): string {
  const lines = currentText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const cmd = command.trim();
  if (!lines.includes(cmd)) {
    lines.push(cmd);
  }
  return lines.join('\n');
}
