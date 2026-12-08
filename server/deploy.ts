import fs from 'fs';
import path from 'path';
import { createDeployScope } from './deployScope';
import { getSftpSession, executeRemoteCommand } from './ssh';
import { ProjectConfig, SshServerConfig } from './store';

// 并发 SFTP 上传工作流数量
const UPLOAD_CONCURRENCY = 8;

export interface DeployProgressEvent {
  type: 'start' | 'progress' | 'hook' | 'done' | 'error';
  current?: number;
  total?: number;
  percent?: number;
  currentFile?: string;
  uploadedBytes?: number;
  totalBytes?: number;
  speedMBs?: string;
  log?: string;
  hookOutput?: string;
  uploadedCount?: number;
  deletedCount?: number;
  logs?: string[];
  elapsedSec?: string;
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// 确保远程目录存在（纯 SFTP 协议递归创建 + 内存 Set 缓存，避免重复探测与跨通道死锁）
async function ensureRemoteDir(sftp: any, dirPath: string, knownDirs: Set<string>): Promise<void> {
  const normalized = path.posix.normalize(dirPath);
  if (!normalized || normalized === '.' || normalized === '/') return;
  if (knownDirs.has(normalized)) return;

  const parts = normalized.split('/').filter(Boolean);
  let current = normalized.startsWith('/') ? '/' : '';

  for (const part of parts) {
    current = path.posix.join(current, part);
    if (knownDirs.has(current)) {
      continue;
    }

    await new Promise<void>((resolve) => {
      sftp.stat(current, (err: any) => {
        if (err) {
          sftp.mkdir(current, () => {
            knownDirs.add(current);
            resolve();
          });
        } else {
          knownDirs.add(current);
          resolve();
        }
      });
    });
  }
}

// 单文件上传（优化 64KB 块大小，带重试机制）
function uploadSingleFileRaw(sftp: any, localFilePath: string, remoteFilePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.fastPut(
      localFilePath,
      remoteFilePath,
      {
        chunkSize: 64 * 1024, // 64KB 单片传输
        concurrency: 4,       // 单文件内部并发分片流水线
      },
      (err: any) => {
        if (err) {
          // fastPut 失败时降级使用 Stream 传输
          const readStream = fs.createReadStream(localFilePath, { highWaterMark: 64 * 1024 });
          const writeStream = sftp.createWriteStream(remoteFilePath);
          writeStream.on('close', () => resolve());
          writeStream.on('error', (e: any) => reject(e));
          readStream.on('error', (e: any) => reject(e));
          readStream.pipe(writeStream);
        } else {
          resolve();
        }
      }
    );
  });
}

async function uploadSingleFileWithRetry(
  sftp: any,
  localFilePath: string,
  remoteFilePath: string,
  maxRetries = 2
): Promise<void> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await uploadSingleFileRaw(sftp, localFilePath, remoteFilePath);
      return;
    } catch (err: any) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export async function executeDeployment(
  project: ProjectConfig,
  server: SshServerConfig,
  filesToDeploy: string[],
  postHookCommand?: string,
  onProgress?: (event: DeployProgressEvent) => void
): Promise<{ success: boolean; uploadedCount: number; deletedCount: number; logs: string[]; hookOutput?: string }> {
  const startTime = Date.now();
  const logs: string[] = [];
  logs.push(`[${new Date().toLocaleTimeString()}] 开始增量部署到 ${server.name} (${server.host})`);

  const scope = createDeployScope(project);
  scope.assertSourcesExist();
  const { conn, sftp } = await getSftpSession(server);
  let uploadedCount = 0;
  let deletedCount = 0;

  try {
    // 1. 拆分待上传文件与待删除文件，严格受 ignorePatterns 保护
    let totalUploadBytes = 0;
    const fileStats = new Map<string, fs.Stats>();
    const filesToUpload: string[] = [];
    const filesToDelete: string[] = [];

    for (const relPath of filesToDeploy) {
      // 安全红线：任何匹配 ignorePatterns 的文件绝不上传、绝不删除！
      if (!scope.allows(relPath)) {
        logs.push(`[${new Date().toLocaleTimeString()}] ⚠️ 忽略规则拦截，跳过: ${relPath}`);
        continue;
      }

      const localFullPath = path.join(project.localPath, relPath);
      if (scope.roots.length) {
        let source = project.localPath;
        for (const segment of relPath.split('/')) {
          source = path.join(source, segment);
          if (fs.lstatSync(source, { throwIfNoEntry: false })?.isSymbolicLink()) {
            throw new Error(`部署范围内不支持符号链接：${relPath}`);
          }
        }
      }
      try {
        const st = fs.statSync(localFullPath);
        if (st.isFile()) {
          filesToUpload.push(relPath);
          fileStats.set(relPath, st);
          totalUploadBytes += st.size;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        // 本地不存在该文件 -> 判定为待清理的远端文件
        filesToDelete.push(relPath);
      }
    }

    const totalOps = filesToUpload.length + filesToDelete.length;

    if (totalOps === 0) {
      logs.push(`[${new Date().toLocaleTimeString()}] 没有需要部署或删除的文件`);
      conn.end();
      const emptyResult = { success: true, uploadedCount: 0, deletedCount: 0, logs };
      if (onProgress) {
        onProgress({
          type: 'done',
          current: 0,
          total: 0,
          percent: 100,
          uploadedCount: 0,
          deletedCount: 0,
          logs,
        });
      }
      return emptyResult;
    }

    if (onProgress) {
      onProgress({
        type: 'start',
        current: 0,
        total: totalOps,
        percent: 0,
        totalBytes: totalUploadBytes,
        currentFile: '正在预检服务器目标目录...',
        log: `开始同步 ${totalOps} 个文件 (上传 ${filesToUpload.length} 个, 同步删除 ${filesToDelete.length} 个)...`,
      });
    }

    // 2. 如果有待上传文件：纯 SFTP 批量预创建所有父目录
    if (filesToUpload.length > 0) {
      const knownDirs = new Set<string>();
      await ensureRemoteDir(sftp, project.serverPath, knownDirs);

      const uniqueParentDirs = Array.from(
        new Set(filesToUpload.map((f) => path.posix.dirname(path.posix.join(project.serverPath, f))))
      ).sort((a, b) => a.length - b.length);

      for (const pDir of uniqueParentDirs) {
        await ensureRemoteDir(sftp, pDir, knownDirs);
      }

      // 高并发并发池上传文件
      let cursor = 0;
      let uploadedBytes = 0;
      const workerCount = Math.min(UPLOAD_CONCURRENCY, filesToUpload.length);

      const worker = async () => {
        while (cursor < filesToUpload.length) {
          const index = cursor++;
          const relPath = filesToUpload[index];
          const localFullPath = path.join(project.localPath, relPath);
          const remoteFullPath = path.posix.join(project.serverPath, relPath);
          const st = fileStats.get(relPath);

          await uploadSingleFileWithRetry(sftp, localFullPath, remoteFullPath);

          // 同步本地修改时间到远端
          if (st) {
            try {
              const atimeSec = Math.floor(st.atimeMs / 1000);
              const mtimeSec = Math.floor(st.mtimeMs / 1000);
              await new Promise<void>((r) => {
                sftp.utimes(remoteFullPath, atimeSec, mtimeSec, () => r());
              });
            } catch {}
          }

          uploadedCount++;
          if (st) uploadedBytes += st.size;
          const currentOps = uploadedCount + deletedCount;
          const percent = Math.round((currentOps / totalOps) * 100);
          const now = Date.now();
          const elapsedSec = (now - startTime) / 1000 || 0.001;
          const speedMBs = (uploadedBytes / (1024 * 1024) / elapsedSec).toFixed(2);
          const logLine = `✔ [${uploadedCount}/${filesToUpload.length}] (${percent}%) 上传成功: ${relPath}`;
          logs.push(logLine);

          if (onProgress) {
            onProgress({
              type: 'progress',
              current: currentOps,
              total: totalOps,
              percent,
              currentFile: relPath,
              uploadedBytes,
              totalBytes: totalUploadBytes,
              speedMBs,
              uploadedCount,
              deletedCount,
              log: logLine,
            });
          }
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    // 3. 如果有待删除文件：通过 SFTP unlink 安全清理远端文件并尝试移除空父目录
    if (filesToDelete.length > 0) {
      for (const relPath of filesToDelete) {
        const remoteFullPath = path.posix.join(project.serverPath, relPath);
        await new Promise<void>((resolve) => {
          sftp.unlink(remoteFullPath, (err: any) => {
            if (err && err.code !== 2) {
              logs.push(`⚠️ 远端文件清理异常 [${relPath}]: ${err.message}`);
            } else {
              logs.push(`🗑️ [${deletedCount + 1}/${filesToDelete.length}] 已清理远端文件: ${relPath}`);
            }
            resolve();
          });
        });

        deletedCount++;

        // 尝试安全清理空目录（若目录下仍有文件则 rmdir 会安全静默忽略）
        const remoteParentDir = path.posix.dirname(remoteFullPath);
        if (remoteParentDir && remoteParentDir !== project.serverPath && remoteParentDir !== '.' &&
          !scope.roots.some(root => path.posix.join(project.serverPath, root) === remoteParentDir)) {
          sftp.rmdir(remoteParentDir, () => {});
        }

        const currentOps = uploadedCount + deletedCount;
        const percent = Math.round((currentOps / totalOps) * 100);
        const logLine = `🗑️ [${deletedCount}/${filesToDelete.length}] 已同步删除: ${relPath}`;

        if (onProgress) {
          onProgress({
            type: 'progress',
            current: currentOps,
            total: totalOps,
            percent,
            currentFile: `[清理] ${relPath}`,
            uploadedCount,
            deletedCount,
            log: logLine,
          });
        }
      }
    }

    const elapsedMs = Date.now() - startTime;
    const elapsedSec = (elapsedMs / 1000).toFixed(1);
    const speedMBs = elapsedMs > 0 && totalUploadBytes > 0
      ? (totalUploadBytes / (1024 * 1024) / (elapsedMs / 1000)).toFixed(2)
      : '0';

    const summaryLog = `[${new Date().toLocaleTimeString()}] 部署同步完成: 上传 ${uploadedCount} 个文件 (${formatBytes(totalUploadBytes)})，删除 ${deletedCount} 个远端文件，耗时 ${elapsedSec}s${Number(speedMBs) > 0 ? `，均速 ${speedMBs} MB/s` : ''}`;
    logs.push(summaryLog);

    // 4. 执行后置 Hook 命令（带 45 秒超时保护，防止命令挂死）
    let hookOutput = '';
    if (postHookCommand && postHookCommand.trim()) {
      const hookMsg = `⚡ 正在执行后置命令: cd ${project.serverPath} && ${postHookCommand.trim()}`;
      logs.push(hookMsg);
      if (onProgress) {
        onProgress({
          type: 'hook',
          current: totalOps,
          total: totalOps,
          percent: 100,
          currentFile: '正在执行后置命令...',
          log: hookMsg,
        });
      }

      const cmdToRun = `cd ${project.serverPath} && ${postHookCommand.trim()}`;
      const hookPromise = executeRemoteCommand(server, cmdToRun);
      const timeoutPromise = new Promise<{ stdout: string; stderr: string; code: number }>((_, reject) =>
        setTimeout(() => reject(new Error('后置命令执行超时 (45s)')), 45000)
      );

      try {
        const res = await Promise.race([hookPromise, timeoutPromise]);
        hookOutput = (res.stdout + '\n' + res.stderr).trim();
        logs.push(`后置命令执行完毕 (退出码 ${res.code}):\n${hookOutput || '无输出'}`);
      } catch (hErr: any) {
        hookOutput = `后置命令异常: ${hErr.message}`;
        logs.push(`❌ ${hookOutput}`);
      }
    }

    return { success: true, uploadedCount, deletedCount, logs, hookOutput };
  } catch (err: any) {
    logs.push(`❌ 部署中断: ${err.message}`);
    throw err;
  } finally {
    conn.end();
  }
}
