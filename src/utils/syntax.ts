import Prism from 'prismjs';

// 导入主流高亮语法定义
import 'prismjs/components/prism-markup.js'; // html, xml, svg
import 'prismjs/components/prism-css.js';
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-jsx.js';
import 'prismjs/components/prism-tsx.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-python.js';
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-yaml.js';
import 'prismjs/components/prism-markdown.js';
import 'prismjs/components/prism-sql.js';
import 'prismjs/components/prism-ini.js';
import 'prismjs/components/prism-toml.js';
import 'prismjs/components/prism-docker.js';
import 'prismjs/components/prism-go.js';
import 'prismjs/components/prism-rust.js';
import 'prismjs/components/prism-c.js';
import 'prismjs/components/prism-cpp.js';
import 'prismjs/components/prism-java.js';

export interface LanguageInfo {
  id: string;
  name: string;
  prismLang: string;
}

const EXT_MAP: Record<string, LanguageInfo> = {
  // JavaScript & TypeScript
  '.js': { id: 'javascript', name: 'JavaScript', prismLang: 'javascript' },
  '.mjs': { id: 'javascript', name: 'JavaScript', prismLang: 'javascript' },
  '.cjs': { id: 'javascript', name: 'JavaScript', prismLang: 'javascript' },
  '.jsx': { id: 'jsx', name: 'React JSX', prismLang: 'jsx' },
  '.ts': { id: 'typescript', name: 'TypeScript', prismLang: 'typescript' },
  '.mts': { id: 'typescript', name: 'TypeScript', prismLang: 'typescript' },
  '.cts': { id: 'typescript', name: 'TypeScript', prismLang: 'typescript' },
  '.tsx': { id: 'tsx', name: 'React TSX', prismLang: 'tsx' },

  // Web Standards
  '.html': { id: 'html', name: 'HTML', prismLang: 'markup' },
  '.htm': { id: 'html', name: 'HTML', prismLang: 'markup' },
  '.vue': { id: 'vue', name: 'Vue', prismLang: 'markup' },
  '.svg': { id: 'svg', name: 'SVG', prismLang: 'markup' },
  '.xml': { id: 'xml', name: 'XML', prismLang: 'markup' },
  '.css': { id: 'css', name: 'CSS', prismLang: 'css' },
  '.scss': { id: 'scss', name: 'SCSS', prismLang: 'css' },
  '.sass': { id: 'sass', name: 'Sass', prismLang: 'css' },
  '.less': { id: 'less', name: 'Less', prismLang: 'css' },

  // Data & Config
  '.json': { id: 'json', name: 'JSON', prismLang: 'json' },
  '.jsonc': { id: 'json', name: 'JSON with Comments', prismLang: 'json' },
  '.json5': { id: 'json', name: 'JSON5', prismLang: 'json' },
  '.lock': { id: 'json', name: 'Lockfile', prismLang: 'json' },
  '.yaml': { id: 'yaml', name: 'YAML', prismLang: 'yaml' },
  '.yml': { id: 'yaml', name: 'YAML', prismLang: 'yaml' },
  '.toml': { id: 'toml', name: 'TOML', prismLang: 'toml' },
  '.ini': { id: 'ini', name: 'INI', prismLang: 'ini' },
  '.conf': { id: 'ini', name: 'Config', prismLang: 'ini' },
  '.env': { id: 'bash', name: 'Env', prismLang: 'bash' },
  '.properties': { id: 'ini', name: 'Properties', prismLang: 'ini' },

  // Programming Languages
  '.py': { id: 'python', name: 'Python', prismLang: 'python' },
  '.pyw': { id: 'python', name: 'Python', prismLang: 'python' },
  '.sh': { id: 'bash', name: 'Shell', prismLang: 'bash' },
  '.bash': { id: 'bash', name: 'Bash', prismLang: 'bash' },
  '.zsh': { id: 'bash', name: 'Zsh', prismLang: 'bash' },
  '.sql': { id: 'sql', name: 'SQL', prismLang: 'sql' },
  '.md': { id: 'markdown', name: 'Markdown', prismLang: 'markdown' },
  '.markdown': { id: 'markdown', name: 'Markdown', prismLang: 'markdown' },
  '.go': { id: 'go', name: 'Go', prismLang: 'go' },
  '.rs': { id: 'rust', name: 'Rust', prismLang: 'rust' },
  '.java': { id: 'java', name: 'Java', prismLang: 'java' },
  '.php': { id: 'php', name: 'PHP', prismLang: 'php' },
  '.c': { id: 'c', name: 'C', prismLang: 'c' },
  '.h': { id: 'c', name: 'C Header', prismLang: 'c' },
  '.cpp': { id: 'cpp', name: 'C++', prismLang: 'cpp' },
  '.hpp': { id: 'cpp', name: 'C++ Header', prismLang: 'cpp' },
  '.cc': { id: 'cpp', name: 'C++', prismLang: 'cpp' },
  '.cxx': { id: 'cpp', name: 'C++', prismLang: 'cpp' },
  '.dockerfile': { id: 'docker', name: 'Dockerfile', prismLang: 'docker' },
};

const FILENAME_MAP: Record<string, LanguageInfo> = {
  dockerfile: { id: 'docker', name: 'Dockerfile', prismLang: 'docker' },
  makefile: { id: 'makefile', name: 'Makefile', prismLang: 'bash' },
  'package.json': { id: 'json', name: 'JSON (package.json)', prismLang: 'json' },
  'tsconfig.json': { id: 'json', name: 'JSON (tsconfig.json)', prismLang: 'json' },
};

/**
 * 根据文件名或相对路径识别开发语言
 */
export function detectLanguage(filePath?: string): LanguageInfo {
  if (!filePath) {
    return { id: 'plaintext', name: 'Plain Text', prismLang: 'plaintext' };
  }

  const basename = filePath.split('/').pop() || filePath;
  const lowerBase = basename.toLowerCase();

  if (FILENAME_MAP[lowerBase]) {
    return FILENAME_MAP[lowerBase];
  }

  const dotIdx = lowerBase.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = lowerBase.slice(dotIdx);
    if (EXT_MAP[ext]) {
      return EXT_MAP[ext];
    }
  }

  return { id: 'plaintext', name: 'Plain Text', prismLang: 'plaintext' };
}

/**
 * 转义 HTML 字符
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * 对单行代码执行语法高亮渲染
 */
export function highlightLine(code: string, prismLang: string): string {
  if (!code) return '';
  const grammar = Prism.languages[prismLang];
  if (!grammar) {
    return escapeHtml(code);
  }
  try {
    return Prism.highlight(code, grammar, prismLang);
  } catch {
    return escapeHtml(code);
  }
}
