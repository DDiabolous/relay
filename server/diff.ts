import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import ignore from 'ignore';
import { createDeployScope } from './deployScope';
import { isProjectRelativePath } from '../shared/deployScope';
import * as diff from 'diff';
import beautify from 'js-beautify';
import { getSftpSession, executeRemoteCommand } from './ssh';
import { ProjectConfig, SshServerConfig } from './store';

export interface LocalFileInfo {
  relPath: string;
  size: number;
  mtimeMs: number;
  hash: string;
}

export interface RemoteFileInfo {
  relPath: string;
  size: number;
  mtimeMs: number;
}

export interface DiffResultItem {
  id: string;
  path: string;
  status: 'M' | 'A' | 'D';
  addedCount: number;
  removedCount: number;
  size: string;
}

export interface DiffLineItem {
  type: 'same' | 'added' | 'removed' | 'fold';
  localLineNo?: number;
  serverLineNo?: number;
  content: string;
  foldId?: string;
  collapsedCount?: number;
  collapsedLines?: DiffLineItem[];
}

function calculateFileHash(filePath: string): string {
  try {
    const buffer = fs.readFileSync(filePath);
    return crypto.createHash('md5').update(buffer).digest('hex');
  } catch {
    return '';
  }
}

// 本地文件哈希内存缓存：key 为 `${filePath}:${size}:${mtimeMs}`
const localHashCache = new Map<string, string>();

function getOrCalculateFileHash(filePath: string, size: number, mtimeMs: number): string {
  const cacheKey = `${filePath}:${size}:${mtimeMs}`;
  const cached = localHashCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const hash = calculateFileHash(filePath);
  if (hash) {
    localHashCache.set(cacheKey, hash);
  }
  return hash;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// 递归扫描本地文件
export function scanLocalFiles(localDir: string, ignorePatterns: string[], scope?: ReturnType<typeof createDeployScope>): { files: Map<string, LocalFileInfo>; allItems: { path: string; isIgnored: boolean; size: string }[] } {
  const result = new Map<string, LocalFileInfo>();
  const allItems: { path: string; isIgnored: boolean; size: string }[] = [];

  if (!fs.existsSync(localDir)) {
    return { files: result, allItems };
  }

  const ig = ignore().add(ignorePatterns || []);

  function walk(currentDir: string, relPrefix = '') {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const fullPath = path.join(currentDir, entry.name);

      const isIgnored = scope
        ? !scope.allows(relPath, entry.isDirectory()) || (scope.roots.length > 0 && entry.isSymbolicLink())
        : ig.ignores(entry.isDirectory() ? `${relPath}/` : relPath);

      if (isIgnored) {
        allItems.push({ path: relPath + (entry.isDirectory() ? '/' : ''), isIgnored: true, size: '-' });
        continue;
      }

      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else {
        const stat = fs.statSync(fullPath);
        const hash = getOrCalculateFileHash(fullPath, stat.size, stat.mtimeMs);
        result.set(relPath, {
          relPath,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          hash,
        });
        allItems.push({ path: relPath, isIgnored: false, size: formatBytes(stat.size) });
      }
    }
  }

  walk(localDir);
  return { files: result, allItems };
}

// 递归扫描远程 SFTP 文件
function scanRemoteFiles(sftp: any, remoteDir: string, scope: ReturnType<typeof createDeployScope>): Promise<Map<string, RemoteFileInfo>> {
  return new Promise((resolve) => {
    const result = new Map<string, RemoteFileInfo>();

    function walkDir(currPath: string, relPrefix = ''): Promise<void> {
      return new Promise((resDir) => {
        sftp.readdir(currPath, async (err: any, list: any[]) => {
          if (err || !list) {
            return resDir();
          }

          for (const item of list) {
            if (item.filename === '.' || item.filename === '..') continue;

            const relPath = relPrefix ? `${relPrefix}/${item.filename}` : item.filename;
            const fullRemotePath = path.posix.join(currPath, item.filename);

            const isDir = (item.attrs.mode & 0o170000) === 0o040000;
            if (!scope.allows(relPath, isDir)) continue;
            if (isDir) {
              await walkDir(fullRemotePath, relPath);
            } else {
              result.set(relPath, {
                relPath,
                size: item.attrs.size,
                mtimeMs: item.attrs.mtime * 1000,
              });
            }
          }
          resDir();
        });
      });
    }

    walkDir(remoteDir).then(() => resolve(result));
  });
}

// 批量获取远程服务器上对应目录的所有文件 MD5 哈希
async function getRemoteFileHashes(project: ProjectConfig, server: SshServerConfig, roots: string[]): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  try {
    const quote = (value: string) => "'" + value.replace(/'/g, "'\"'\"'") + "'";
    const rootsArg = roots.length ? roots.map(root => quote('./' + root)).join(' ') : '.';
    const cmd = `cd ${quote(project.serverPath)} && find ${rootsArg} -type f -exec md5sum {} + 2>/dev/null`;
    const res = await executeRemoteCommand(server, cmd);
    if (res.stdout) {
      const lines = res.stdout.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const spaceIdx = trimmed.indexOf(' ');
        if (spaceIdx > 0) {
          const hash = trimmed.substring(0, spaceIdx).trim();
          let rel = trimmed.substring(spaceIdx).trim();
          rel = rel.replace(/^\.\//, '').replace(/^\//, '');
          if (rel && hash) {
            hashes.set(rel, hash);
          }
        }
      }
    }
  } catch (err: any) {
    console.warn(`执行远程 md5sum 比对失败，将降级使用 SFTP 校验: ${err.message}`);
  }
  return hashes;
}

// 获取项目差异列表 (真正的基于内容哈希比对)
export async function compareProjectFiles(project: ProjectConfig, server: SshServerConfig): Promise<{ diffFiles: DiffResultItem[]; allFiles: any[] }> {
  const scope = createDeployScope(project);
  scope.assertSourcesExist();
  const { files: localFiles, allItems } = scanLocalFiles(project.localPath, project.ignorePatterns, scope);

  // 1. 优先通过 SSH 执行极速远程 MD5 计算
  const remoteHashes = await getRemoteFileHashes(project, server, scope.roots);

  // 2. 如果远程 md5 无法执行或空目录，通过 SFTP 获取基础文件信息作为备用
  let remoteFilesFallback = new Map<string, RemoteFileInfo>();
  if (remoteHashes.size === 0) {
    try {
      const { conn, sftp } = await getSftpSession(server);
      remoteFilesFallback = await scanRemoteFiles(sftp, project.serverPath, scope);
      conn.end();
    } catch (err: any) {
      console.warn(`SFTP remote scan failed: ${err.message}`);
    }
  }

  const diffFiles: DiffResultItem[] = [];

  // 1. 遍历本地文件：对比远端哈希或基础属性判定新增 (A) 或修改 (M)
  for (const [relPath, localInfo] of localFiles.entries()) {
    if (remoteHashes.size > 0) {
      // 具备远程哈希：完全基于真实内容 MD5 比对，不受修改时间戳干扰
      const remoteHash = remoteHashes.get(relPath);
      if (!remoteHash) {
        // 远程完全不存在此文件 -> 新增 (Added)
        diffFiles.push({
          id: relPath,
          path: relPath,
          status: 'A',
          addedCount: 1,
          removedCount: 0,
          size: formatBytes(localInfo.size),
        });
      } else if (remoteHash !== localInfo.hash) {
        // 远程存在但 MD5 校验和不同 -> 内容确实改变 (Modified)
        diffFiles.push({
          id: relPath,
          path: relPath,
          status: 'M',
          addedCount: 1,
          removedCount: 1,
          size: formatBytes(localInfo.size),
        });
      }
      // remoteHash === localInfo.hash 则说明内容 100% 一致，无任何差异！
    } else {
      // 备用：SFTP 模式
      const remoteInfo = remoteFilesFallback.get(relPath);
      if (!remoteInfo) {
        diffFiles.push({
          id: relPath,
          path: relPath,
          status: 'A',
          addedCount: 1,
          removedCount: 0,
          size: formatBytes(localInfo.size),
        });
      } else if (remoteInfo.size !== localInfo.size) {
        // 文件大小不一致，判定为已修改
        diffFiles.push({
          id: relPath,
          path: relPath,
          status: 'M',
          addedCount: 1,
          removedCount: 1,
          size: formatBytes(localInfo.size),
        });
      }
    }
  }

  // 2. 遍历远端文件：识别本地已删除的文件 (Deleted - D)
  // 必须严格受到 ignorePatterns 保护，绝不把远端的 .env、logs、node_modules、.git 等当做删除文件！
  if (remoteHashes.size > 0) {
    for (const [remoteRelPath] of remoteHashes.entries()) {
      if (!localFiles.has(remoteRelPath)) {
        if (!scope.allows(remoteRelPath)) {
          continue;
        }
        diffFiles.push({
          id: remoteRelPath,
          path: remoteRelPath,
          status: 'D',
          addedCount: 0,
          removedCount: 1,
          size: '-',
        });
      }
    }
  } else if (remoteFilesFallback.size > 0) {
    for (const [remoteRelPath, remoteInfo] of remoteFilesFallback.entries()) {
      if (!localFiles.has(remoteRelPath)) {
        if (!scope.allows(remoteRelPath)) {
          continue;
        }
        diffFiles.push({
          id: remoteRelPath,
          path: remoteRelPath,
          status: 'D',
          addedCount: 0,
          removedCount: 1,
          size: formatBytes(remoteInfo.size),
        });
      }
    }
  }

  return { diffFiles, allFiles: allItems };
}

export function formatCode(content: string, filePath: string): string {
  if (!content || typeof content !== 'string') return content;
  if (content.length > 2 * 1024 * 1024) return content; // 超过 2MB 不格式化

  const ext = path.extname(filePath).toLowerCase();

  try {
    if (['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'].includes(ext)) {
      return beautify.js(content, {
        indent_size: 2,
        space_in_empty_paren: false,
        wrap_line_length: 0,
        preserve_newlines: true,
        max_preserve_newlines: 2,
        end_with_newline: true,
      });
    }

    if (ext === '.json' || ext === '.jsonc' || ext === '.json5' || ext === '.lock') {
      try {
        const parsed = JSON.parse(content);
        return JSON.stringify(parsed, null, 2);
      } catch {
        return beautify.js(content, { indent_size: 2 });
      }
    }

    if (['.css', '.scss', '.less', '.sass'].includes(ext)) {
      return beautify.css(content, {
        indent_size: 2,
        newline_between_rules: true,
      });
    }

    if (['.html', '.htm', '.xml', '.svg', '.vue'].includes(ext)) {
      return beautify.html(content, {
        indent_size: 2,
        wrap_line_length: 0,
        preserve_newlines: true,
        max_preserve_newlines: 2,
      });
    }
  } catch (err) {
    console.warn('Code formatting failed:', err);
  }

  return content;
}

// 真正获取单个文件的行级 Diff（支持自动/手动格式化单行/压缩代码）
export async function getSingleFileDiff(
  project: ProjectConfig,
  server: SshServerConfig,
  relPath: string,
  options: { formatted?: boolean } = {}
): Promise<{ lines: DiffLineItem[]; isFormatted: boolean; rawLineCount: number }> {
  if (!isProjectRelativePath(relPath)) throw new Error('文件路径无效');
  const scope = createDeployScope(project);
  if (scope.roots.length && !scope.allows(relPath)) throw new Error('文件不在部署范围内');
  const localFullPath = path.join(project.localPath, relPath);
  let localText = '';
  if (fs.existsSync(localFullPath)) {
    try {
      localText = fs.readFileSync(localFullPath, 'utf-8');
    } catch {
      localText = '[二进制文件不可直接文本比对]';
    }
  }

  let remoteText = '';
  try {
    const { conn, sftp } = await getSftpSession(server);
    const remoteFullPath = path.posix.join(project.serverPath, relPath);

    remoteText = await new Promise<string>((res) => {
      const chunks: Buffer[] = [];
      const stream = sftp.createReadStream(remoteFullPath);
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => res(Buffer.concat(chunks).toString('utf-8')));
      stream.on('error', () => res('')); // 远程不存在此文件，默认为空
    });

    conn.end();
  } catch {
    remoteText = '';
  }

  const rawLocalLines = localText.split('\n');
  const rawRemoteLines = remoteText.split('\n');
  const rawLineCount = Math.max(rawLocalLines.length, rawRemoteLines.length);

  const shouldFormat = options.formatted !== false;
  let isFormatted = false;

  if (shouldFormat) {
    const formattedLocal = formatCode(localText, relPath);
    const formattedRemote = formatCode(remoteText, relPath);
    if (formattedLocal !== localText || formattedRemote !== remoteText) {
      isFormatted = true;
      localText = formattedLocal;
      remoteText = formattedRemote;
    }
  }

  // 边界场景 1：本地文件已删除（仅远端存在内容，全部标记为已删除行 -）
  if (!localText && remoteText) {
    const remoteLines = remoteText.split('\n');
    return {
      lines: remoteLines.map((l, idx) => ({
        type: 'removed' as const,
        serverLineNo: idx + 1,
        content: l,
      })),
      isFormatted,
      rawLineCount: remoteLines.length,
    };
  }

  // 边界场景 2：远端尚无此文件（纯本地新增文件，全部标记为新增行 +）
  if (localText && !remoteText) {
    const localOnlyLines = localText.split('\n');
    return {
      lines: localOnlyLines.map((l, idx) => ({
        type: 'added' as const,
        localLineNo: idx + 1,
        content: l,
      })),
      isFormatted,
      rawLineCount: localOnlyLines.length,
    };
  }

  // 纯文本差异分析
  const patch = diff.structuredPatch(
    'server/' + relPath,
    'local/' + relPath,
    remoteText,
    localText,
    '',
    ''
  );

  const lines: DiffLineItem[] = [];
  const localLines = localText.split('\n');

  if (patch.hunks.length === 0) {
    // 无差异或文件完全相同
    localLines.forEach((l, idx) => {
      lines.push({ type: 'same', localLineNo: idx + 1, serverLineNo: idx + 1, content: l });
    });
  } else {
    // 最小折叠阈值：只有省略行数大于此阈值时才展示折叠条，避免“省略 1 行”等碎片化占位
    const MIN_FOLD_THRESHOLD = 6;
    let lastLocalEnd = 1;
    let lastServerEnd = 1;

    for (let k = 0; k < patch.hunks.length; k++) {
      const hunk = patch.hunks[k];

      // 1. 检查当前 hunk 开始前是否有折叠的相同行 (gap)
      const gapLocalStart = lastLocalEnd;
      const gapLocalEnd = hunk.newStart - 1;
      const gapServerStart = lastServerEnd;
      const gapCount = Math.max(gapLocalEnd - gapLocalStart + 1, 0);

      if (gapCount > 0) {
        const gapLines: DiffLineItem[] = [];
        for (let i = 0; i < gapCount; i++) {
          const lNum = gapLocalStart + i;
          const sNum = gapServerStart + i;
          gapLines.push({
            type: 'same',
            localLineNo: lNum,
            serverLineNo: sNum,
            content: localLines[lNum - 1] ?? '',
          });
        }

        if (gapCount <= MIN_FOLD_THRESHOLD) {
          // 少量相同行直接完整输出，不出现“省略 1~6 行”的突兀折叠条
          lines.push(...gapLines);
        } else {
          // 超过阈值才创建可交互的折叠条
          lines.push({
            type: 'fold',
            foldId: `fold-${k}`,
            content: `@@ ... 折叠 ${gapCount} 行未修改代码 ... @@`,
            collapsedCount: gapCount,
            collapsedLines: gapLines,
          });
        }
      }

      // 2. 写入当前 hunk 中的各行
      let sLine = hunk.oldStart;
      let lLine = hunk.newStart;

      for (const line of hunk.lines) {
        if (line.startsWith('+')) {
          lines.push({ type: 'added', localLineNo: lLine++, content: line.slice(1) });
        } else if (line.startsWith('-')) {
          lines.push({ type: 'removed', serverLineNo: sLine++, content: line.slice(1) });
        } else {
          lines.push({ type: 'same', localLineNo: lLine++, serverLineNo: sLine++, content: line.slice(1) });
        }
      }

      lastLocalEnd = lLine;
      lastServerEnd = sLine;
    }

    // 3. 检查最后一个 hunk 之后直到文件结尾是否有折叠的相同行
    if (lastLocalEnd <= localLines.length) {
      const gapCount = localLines.length - lastLocalEnd + 1;
      if (gapCount > 0) {
        const gapLines: DiffLineItem[] = [];
        for (let i = 0; i < gapCount; i++) {
          const lNum = lastLocalEnd + i;
          const sNum = lastServerEnd + i;
          gapLines.push({
            type: 'same',
            localLineNo: lNum,
            serverLineNo: sNum,
            content: localLines[lNum - 1] ?? '',
          });
        }

        if (gapCount <= MIN_FOLD_THRESHOLD) {
          lines.push(...gapLines);
        } else {
          lines.push({
            type: 'fold',
            foldId: 'fold-end',
            content: `@@ ... 折叠 ${gapCount} 行未修改代码 ... @@`,
            collapsedCount: gapCount,
            collapsedLines: gapLines,
          });
        }
      }
    }
  }

  return { lines, isFormatted, rawLineCount };
}
