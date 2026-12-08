import type { DeployDirectory } from '../../shared/deployScope';

export interface SshServer {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authType: 'password' | 'key';
  password?: string;
  privateKeyPath?: string;
  hasPassphrase?: boolean;
  status: 'online' | 'offline';
  pingMs?: number;
}

export interface Project {
  id: string;
  name: string;
  folderId?: string | null;
  sortOrder?: number | null;
  localPath: string;
  serverId: string;
  serverPath: string;
  ignorePatterns: string[];
  deployDirectories?: DeployDirectory[];
  postHookCommands?: string[];
  diffCount: number;
  lastDeployedAt?: string;
}

export interface DiffLine {
  type: 'same' | 'added' | 'removed' | 'fold';
  localLineNo?: number;
  serverLineNo?: number;
  content: string;
  foldId?: string;
  collapsedCount?: number;
  collapsedLines?: DiffLine[];
}

export interface DiffFile {
  id: string;
  path: string;
  status: 'M' | 'A' | 'D'; // Modified, Added, Deleted
  addedCount: number;
  removedCount: number;
  size: string;
  isIgnored?: boolean;
  isFormatted?: boolean;
  rawLineCount?: number;
  lines: DiffLine[];
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  thinking?: string;
  isThinking?: boolean;
  thinkingDurationMs?: number;
  status?: 'loading' | 'streaming' | 'done' | 'stopped' | 'error';
  attachedFiles?: Array<{ name: string; size: number }>;
  references?: Array<{ label: string; meta?: string }>;
}

export interface AiProvider {
  id: string;
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
  models?: string[];
  isActive?: boolean;
  createdAt?: string;
}

export interface AiConfigData {
  activeId?: string;
  providers: AiProvider[];
  apiKey?: string;
  baseURL?: string;
  model?: string;
}
