import { Client, ConnectConfig } from 'ssh2';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { exec } from 'child_process';
import util from 'util';
import { SshServerConfig } from './store';

const execPromise = util.promisify(exec);

export function buildConnectConfig(config: SshServerConfig): ConnectConfig {
  const sshConfig: ConnectConfig = {
    host: config.host,
    port: config.port || 22,
    username: config.username || 'root',
    readyTimeout: 15000,
    keepaliveInterval: 10000,
    keepaliveCountMax: 3,
  };

  if (config.authType === 'password') {
    sshConfig.password = config.password || '';
  } else {
    const sshDir = path.join(os.homedir(), '.ssh');
    const configuredPath = config.privateKeyPath?.trim();
    const keyPath = configuredPath
      ? (configuredPath.startsWith('~/') ? path.join(os.homedir(), configuredPath.slice(2)) : configuredPath)
      : ['id_ed25519', 'id_rsa'].map(name => path.join(sshDir, name)).find(file => fs.existsSync(file));

    if (!keyPath) {
      throw new Error('未找到默认 SSH 私钥，请填写本机私钥文件路径');
    }

    try {
      sshConfig.privateKey = fs.readFileSync(keyPath);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        throw new Error(`找不到私钥文件：${keyPath}。请检查本机路径，macOS 用户目录通常以 /Users/ 开头。`);
      }
      throw new Error(`无法读取私钥文件：${keyPath}。请检查文件权限，并确认路径指向私钥文件。`);
    }
    sshConfig.passphrase = config.passphrase || undefined;
  }

  return sshConfig;
}

export function testSshConnection(config: SshServerConfig): Promise<{ success: boolean; pingMs: number; message: string }> {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const conn = new Client();

    conn.on('ready', () => {
      conn.exec('echo __deployer_ready__', (err, stream) => {
        if (err) {
          conn.end();
          return resolve({ success: false, pingMs: 0, message: err.message });
        }
        stream.on('close', () => {
          conn.end();
          const pingMs = Date.now() - startTime;
          resolve({ success: true, pingMs, message: `连接成功 (延迟 ${pingMs}ms)` });
        });
        stream.on('data', () => {});
      });
    });

    conn.on('error', (err) => {
      resolve({ success: false, pingMs: 0, message: err.message });
    });

    try {
      conn.connect(buildConnectConfig(config));
    } catch (e: any) {
      resolve({ success: false, pingMs: 0, message: e.message || '配置无效' });
    }
  });
}

interface PooledSession {
  conn: Client;
  sftpPromise?: Promise<any>;
  sftpInstance?: any;
  idleTimer?: NodeJS.Timeout;
}

const connectionPool = new Map<string, PooledSession>();

function getPoolKey(config: SshServerConfig): string {
  return `${config.id || ''}:${config.host}:${config.port || 22}:${config.username || 'root'}`;
}

function resetIdleTimer(key: string, session: PooledSession) {
  if (session.idleTimer) clearTimeout(session.idleTimer);
  // 空闲 90 秒自动释放底层连接
  session.idleTimer = setTimeout(() => {
    try {
      session.conn.end();
    } catch {}
    connectionPool.delete(key);
  }, 90000);
}

export function closePooledConnection(config: SshServerConfig) {
  const key = getPoolKey(config);
  const session = connectionPool.get(key);
  if (session) {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    try {
      session.conn.end();
    } catch {}
    connectionPool.delete(key);
  }
}

async function getOrCreatePooledConnection(config: SshServerConfig): Promise<PooledSession> {
  const key = getPoolKey(config);
  const existing = connectionPool.get(key);
  if (existing) {
    const isDestroyed = (existing.conn as any)._sock?.destroyed;
    if (!isDestroyed) {
      resetIdleTimer(key, existing);
      return existing;
    }
    connectionPool.delete(key);
  }

  const conn = new Client();
  const session: PooledSession = { conn };

  await new Promise<void>((resolve, reject) => {
    conn.on('ready', () => {
      resolve();
    });
    conn.on('error', (err) => {
      connectionPool.delete(key);
      reject(err);
    });
    conn.on('close', () => {
      connectionPool.delete(key);
    });
    conn.on('end', () => {
      connectionPool.delete(key);
    });

    conn.connect(buildConnectConfig(config));
  });

  connectionPool.set(key, session);
  resetIdleTimer(key, session);
  return session;
}

function executeUnpooledRemoteCommand(
  config: SshServerConfig,
  cmd: string
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      conn.exec(cmd, (err, stream) => {
        if (err) {
          conn.end();
          return reject(err);
        }
        let stdout = '';
        let stderr = '';

        stream.on('close', (code: number) => {
          conn.end();
          resolve({ stdout, stderr, code: code || 0 });
        });

        stream.on('data', (data: Buffer) => {
          stdout += data.toString('utf-8');
        });

        stream.stderr.on('data', (data: Buffer) => {
          stderr += data.toString('utf-8');
        });
      });
    });

    conn.on('error', (err) => {
      reject(err);
    });

    conn.connect(buildConnectConfig(config));
  });
}

export async function executeRemoteCommand(
  config: SshServerConfig,
  cmd: string
): Promise<{ stdout: string; stderr: string; code: number }> {
  let session: PooledSession;
  try {
    session = await getOrCreatePooledConnection(config);
  } catch {
    return executeUnpooledRemoteCommand(config, cmd);
  }

  return new Promise((resolve, reject) => {
    session.conn.exec(cmd, (err, stream) => {
      if (err) {
        closePooledConnection(config);
        return executeUnpooledRemoteCommand(config, cmd).then(resolve).catch(reject);
      }

      let stdout = '';
      let stderr = '';

      stream.on('close', (code: number) => {
        resetIdleTimer(getPoolKey(config), session);
        resolve({ stdout, stderr, code: code || 0 });
      });

      stream.on('data', (data: Buffer) => {
        stdout += data.toString('utf-8');
      });

      stream.stderr.on('data', (data: Buffer) => {
        stderr += data.toString('utf-8');
      });
    });
  });
}

export async function getSftpSession(config: SshServerConfig): Promise<{ conn: Client; sftp: any }> {
  let session: PooledSession;
  try {
    session = await getOrCreatePooledConnection(config);
  } catch {
    // 降级为单次独立连接
    return new Promise((resolve, reject) => {
      const conn = new Client();
      conn.on('ready', () => {
        conn.sftp((err, sftp) => {
          if (err) {
            conn.end();
            return reject(err);
          }
          resolve({ conn, sftp });
        });
      });
      conn.on('error', (err) => reject(err));
      conn.connect(buildConnectConfig(config));
    });
  }

  const key = getPoolKey(config);

  if (!session.sftpInstance) {
    if (!session.sftpPromise) {
      session.sftpPromise = new Promise((resolve, reject) => {
        session.conn.sftp((err, sftp) => {
          if (err) {
            session.sftpPromise = undefined;
            return reject(err);
          }
          session.sftpInstance = sftp;
          sftp.on('close', () => {
            session.sftpInstance = undefined;
            session.sftpPromise = undefined;
          });
          resolve(sftp);
        });
      });
    }
    await session.sftpPromise;
  }

  const proxyConn = new Proxy(session.conn, {
    get(target, prop, receiver) {
      if (prop === 'end') {
        return () => {
          resetIdleTimer(key, session);
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });

  return { conn: proxyConn as Client, sftp: session.sftpInstance };
}

// 建立真正的持久 Shell 伪终端 (PTY) 流
export function createSshShell(
  config: SshServerConfig,
  options: { rows?: number; cols?: number; term?: string } = {}
): Promise<{ conn: Client; stream: any }> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      conn.shell(
        {
          term: options.term || 'xterm-256color',
          rows: options.rows || 24,
          cols: options.cols || 80,
        },
        (err, stream) => {
          if (err) {
            conn.end();
            return reject(err);
          }
          resolve({ conn, stream });
        }
      );
    });

    conn.on('error', (err) => {
      reject(err);
    });

    conn.connect(buildConnectConfig(config));
  });
}

// 浏览远程 SFTP 目录列表
export async function listRemoteDirectories(
  config: SshServerConfig,
  targetPath: string = '/'
): Promise<{ currentPath: string; parentPath: string; items: { name: string; path: string; isDir: boolean }[] }> {
  const { conn, sftp } = await getSftpSession(config);

  return new Promise((resolve, reject) => {
    const cleanPath = targetPath.startsWith('/') ? targetPath : '/' + targetPath;

    sftp.readdir(cleanPath, (err: any, list: any[]) => {
      conn.end();
      if (err) {
        return reject(err);
      }

      const items = (list || [])
        .map((item) => {
          const isDir = (item.attrs.mode & 0o170000) === 0o040000;
          const fullPath = cleanPath === '/' ? `/${item.filename}` : `${cleanPath.replace(/\/$/, '')}/${item.filename}`;
          return {
            name: item.filename,
            path: fullPath,
            isDir,
          };
        })
        .filter((item) => item.isDir && item.name !== '.' && item.name !== '..')
        .sort((a, b) => a.name.localeCompare(b.name));

      const parentPath = cleanPath === '/' ? '/' : path.posix.dirname(cleanPath);

      resolve({
        currentPath: cleanPath,
        parentPath,
        items,
      });
    });
  });
}

// 在远程服务器上创建目录
export async function createRemoteDirectory(
  config: SshServerConfig,
  dirPath: string
): Promise<{ success: boolean; path: string }> {
  await executeRemoteCommand(config, `mkdir -p "${dirPath}"`);
  return { success: true, path: dirPath };
}

// 唤起本地操作系统原生的访达/文件资源管理器目录选择弹窗
export async function openNativeFolderPicker(): Promise<string> {
  const platform = process.platform;
  if (platform === 'darwin') {
    try {
      const { stdout } = await execPromise(
        `osascript -e 'try' -e 'POSIX path of (choose folder with prompt "请选择本地项目根目录")' -e 'on error' -e '""' -e 'end try'`
      );
      return stdout.trim().replace(/\/$/, '');
    } catch (e) {
      console.error('osascript error:', e);
      return '';
    }
  } else if (platform === 'win32') {
    try {
      const psScript = `Add-Type -AssemblyName System.Windows.Forms; $dialog = New-Object System.Windows.Forms.FolderBrowserDialog; $dialog.Description = '请选择本地项目根目录'; $dialog.ShowNewFolderButton = $true; if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dialog.SelectedPath }`;
      const { stdout } = await execPromise(`powershell -NoProfile -Command "${psScript}"`);
      return stdout.trim();
    } catch (e) {
      console.error('powershell error:', e);
      return '';
    }
  } else {
    try {
      const { stdout } = await execPromise(`zenity --file-selection --directory --title="请选择本地项目根目录"`);
      return stdout.trim();
    } catch (e) {
      console.error('zenity error:', e);
      return '';
    }
  }
}

// 唤起本地操作系统文件管理器（Mac 访达 / Windows 资源管理器）并定位打开指定目录
export async function revealInFinder(targetPath: string): Promise<boolean> {
  const platform = process.platform;
  try {
    if (platform === 'darwin') {
      await execPromise(`open "${targetPath.replace(/"/g, '\\"')}"`);
    } else if (platform === 'win32') {
      await execPromise(`explorer "${targetPath.replace(/"/g, '\\"')}"`);
    } else {
      await execPromise(`xdg-open "${targetPath.replace(/"/g, '\\"')}"`);
    }
    return true;
  } catch (err) {
    console.error('revealInFinder error:', err);
    return false;
  }
}
