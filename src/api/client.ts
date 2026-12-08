import type { ProjectFolder, ProjectPlacement } from '../../shared/projectFolders';
import { Project, SshServer, DiffFile, DiffLine, AiConfigData } from '../types';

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

export interface DeployResult {
  success: boolean;
  uploadedCount: number;
  deletedCount?: number;
  logs: string[];
  hookOutput?: string;
}

export const api = {
  async getProjectFolders(): Promise<ProjectFolder[]> {
    const res = await fetch('/api/project-folders');
    if (!res.ok) throw new Error('获取项目目录失败');
    return res.json();
  },

  async createProjectFolder(parentId: string | null, name: string): Promise<ProjectFolder> {
    const res = await fetch('/api/project-folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentId, name }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '新建项目目录失败');
    return data;
  },

  async renameProjectFolder(id: string, name: string): Promise<ProjectFolder> {
    const res = await fetch(`/api/project-folders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '重命名项目目录失败');
    return data;
  },

  // 项目相关
  async getProjects(): Promise<Project[]> {
    const res = await fetch('/api/projects');
    if (!res.ok) throw new Error('获取项目列表失败');
    return res.json();
  },

  async createProject(data: Omit<Project, 'id' | 'diffCount'>): Promise<Project> {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '创建项目失败');
    }
    return res.json();
  },

  async updateProject(id: string, data: Partial<Omit<Project, 'id' | 'diffCount'>>): Promise<Project> {
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '更新项目配置失败');
    }
    return res.json();
  },

  async placeProject(id: string, placement: ProjectPlacement): Promise<string[]> {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}/position`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(placement),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '移动项目失败');
    return data;
  },

  async deleteProject(id: string): Promise<void> {
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('删除项目失败');
  },

  // 服务器资产相关
  async getServers(): Promise<SshServer[]> {
    const res = await fetch('/api/servers');
    if (!res.ok) throw new Error('获取服务器列表失败');
    return res.json();
  },

  async createServer(data: Omit<SshServer, 'id' | 'status'> & { passphrase?: string }): Promise<SshServer> {
    const res = await fetch('/api/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '添加服务器失败');
    }
    return res.json();
  },

  async testServer(data: Pick<SshServer, 'host' | 'port' | 'username' | 'authType' | 'password' | 'privateKeyPath'> & { serverId?: string; passphrase?: string }): Promise<{ success: boolean; pingMs: number; message: string }> {
    const res = await fetch('/api/servers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },

  async updateServer(
    id: string,
    data: Partial<Omit<SshServer, 'id' | 'status'>> & { passphrase?: string }
  ): Promise<SshServer> {
    const res = await fetch(`/api/servers/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '更新服务器失败');
    }
    return res.json();
  },

  async deleteServer(id: string): Promise<void> {
    const res = await fetch(`/api/servers/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('删除服务器失败');
  },

  // 差异比对相关
  async scanDiff(projectId: string): Promise<{ diffFiles: DiffFile[]; allFiles: any[] }> {
    const res = await fetch(`/api/projects/${projectId}/diff`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '扫描差异失败');
    }
    return res.json();
  },

  async getFileDiff(
    projectId: string,
    relPath: string,
    formatted: boolean = true
  ): Promise<{ lines: DiffLine[]; isFormatted?: boolean; rawLineCount?: number }> {
    const res = await fetch(
      `/api/projects/${projectId}/file-diff?path=${encodeURIComponent(relPath)}&formatted=${formatted}`
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '获取文件差异失败');
    }
    return res.json();
  },

  // 部署相关
  async deploy(
    projectId: string,
    filePaths: string[],
    postHookCommand?: string,
    onProgress?: (event: DeployProgressEvent) => void
  ): Promise<DeployResult> {
    const res = await fetch(`/api/projects/${projectId}/deploy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePaths, postHookCommand }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '部署请求失败' }));
      throw new Error(err.error || '部署执行失败');
    }

    if (!res.body) {
      throw new Error('未接收到部署响应流');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let finalResult: DeployResult = {
      success: true,
      uploadedCount: 0,
      logs: [],
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const event: DeployProgressEvent = JSON.parse(trimmed);
          if (event.type === 'error') {
            throw new Error(event.error || event.log || '部署失败');
          }
          if (event.type === 'done') {
            finalResult = {
              success: true,
              uploadedCount: event.uploadedCount ?? event.current ?? 0,
              deletedCount: event.deletedCount ?? 0,
              logs: event.logs ?? [],
              hookOutput: event.hookOutput,
            };
          }
          if (onProgress) {
            onProgress(event);
          }
        } catch (e: any) {
          if (e.message && e.message.includes('部署失败')) throw e;
        }
      }
    }

    if (buffer.trim()) {
      try {
        const event: DeployProgressEvent = JSON.parse(buffer.trim());
        if (event.type === 'error') throw new Error(event.error || '部署失败');
        if (event.type === 'done') {
          finalResult = {
            success: true,
            uploadedCount: event.uploadedCount ?? event.current ?? 0,
            deletedCount: event.deletedCount ?? 0,
            logs: event.logs ?? [],
            hookOutput: event.hookOutput,
          };
        }
        if (onProgress) onProgress(event);
      } catch (e: any) {
        if (e.message && e.message.includes('部署失败')) throw e;
      }
    }

    return finalResult;
  },

  // 真实远程终端命令执行
  async execTerminal(serverId: string, command: string): Promise<{ stdout: string; stderr: string; code: number }> {
    const res = await fetch('/api/terminal/exec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, command }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '执行命令失败');
    }
    return res.json();
  },

  // 真实 AI 助手
  async chatAi(
    question: string,
    context?: {
      projectName?: string;
      serverName?: string;
      providerId?: string;
      model?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      enableThinking?: boolean;
    }
  ): Promise<string> {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...context }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'AI 请求失败');
    }
    const data = await res.json();
    return data.reply;
  },

  // 真实 AI 助手 (流式 SSE)
  async chatAiStream(
    question: string,
    context?: {
      projectName?: string;
      serverName?: string;
      providerId?: string;
      model?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      enableThinking?: boolean;
    },
    callbacks?: {
      onChunk?: (chunk: string) => void;
      onError?: (err: Error) => void;
      onDone?: () => void;
    },
    signal?: AbortSignal
  ): Promise<void> {
    const res = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...context }),
      signal,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'AI 请求失败' }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    if (!res.body) {
      throw new Error('ReadableStream not supported');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;
          if (trimmed === 'data: [DONE]') {
            callbacks?.onDone?.();
            return;
          }
          if (trimmed.startsWith('data: ')) {
            try {
              const data = JSON.parse(trimmed.slice(6));
              if (data.error) {
                callbacks?.onError?.(new Error(data.error));
              } else if (data.chunk) {
                callbacks?.onChunk?.(data.chunk);
              }
            } catch {}
          }
        }
      }
      callbacks?.onDone?.();
    } catch (err: any) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      callbacks?.onError?.(err);
      throw err;
    }
  },

  // AI 配置
  async getAiConfig(): Promise<AiConfigData> {
    const res = await fetch('/api/settings/ai');
    return res.json();
  },

  async saveAiConfig(data: Partial<AiConfigData>): Promise<void> {
    await fetch('/api/settings/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('relay:ai-config-updated', { detail: data }));
    }
  },

  async testAiConfig(data: { apiKey: string; baseURL: string; model?: string }): Promise<{ success: boolean; pingMs: number; message: string }> {
    const res = await fetch('/api/settings/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },

  // 本地目录选择 (拉起系统原生访达/文件选择器)
  async selectLocalDirectory(): Promise<string> {
    const res = await fetch('/api/utils/select-local-dir', { method: 'POST' });
    if (!res.ok) throw new Error('打开目录选择器失败');
    const data = await res.json();
    return data.path || '';
  },

  // 唤起本地操作系统访达/资源管理器打开指定路径
  async revealInFinder(path: string): Promise<boolean> {
    const res = await fetch('/api/utils/reveal-in-finder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    const data = await res.json();
    return data.success;
  },

  // 浏览远程服务器目录
  async browseRemoteDirectories(
    serverId: string,
    dirPath: string = '/'
  ): Promise<{ currentPath: string; parentPath: string; items: { name: string; path: string; isDir: boolean }[] }> {
    const res = await fetch(`/api/ssh/browse-dirs?serverId=${encodeURIComponent(serverId)}&path=${encodeURIComponent(dirPath)}`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '获取远程目录失败');
    }
    return res.json();
  },

  // 在远程服务器新建目录
  async createRemoteDirectory(serverId: string, dirPath: string): Promise<{ success: boolean; path: string }> {
    const res = await fetch('/api/ssh/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, path: dirPath }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '创建远程目录失败');
    }
    return res.json();
  },

  // 读取本地项目的 .gitignore
  async readGitignore(localPath: string): Promise<{ success: boolean; exists: boolean; patterns: string[]; error?: string }> {
    const res = await fetch('/api/utils/read-gitignore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localPath }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || '读取 .gitignore 失败');
    }
    return res.json();
  },
};
