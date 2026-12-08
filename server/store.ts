import { randomUUID } from 'node:crypto';
import { PROJECT_FOLDER_NAME_MAX_LENGTH, type ProjectFolder, type ProjectPlacement } from '../shared/projectFolders';
import type { DeployDirectory } from '../shared/deployScope';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import os from 'os';

export interface SshServerConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authType: 'password' | 'key';
  password?: string;
  privateKeyPath?: string;
  passphrase?: string;
  pingMs?: number;
  status?: 'online' | 'offline';
}

export interface ProjectConfig {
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

export interface AiConfig {
  activeId?: string;
  providers?: AiProvider[];
  apiKey?: string;
  baseURL?: string;
  model?: string;
}

export interface DataStore {
  servers: SshServerConfig[];
  projects: ProjectConfig[];
  aiConfig: AiConfig;
}

const DATA_DIR = path.join(os.homedir(), '.deployer');
const DB_FILE = path.join(DATA_DIR, 'deployer.db');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'data.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(DB_FILE);

// 启用 WAL 模式提高并发性能
db.pragma('journal_mode = WAL');

// 初始化 SQLite 数据表
db.exec(`
  CREATE TABLE IF NOT EXISTS servers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL DEFAULT 22,
    username TEXT NOT NULL DEFAULT 'root',
    authType TEXT NOT NULL DEFAULT 'password',
    password TEXT,
    privateKeyPath TEXT,
    passphrase TEXT,
    pingMs INTEGER DEFAULT 0,
    status TEXT DEFAULT 'offline',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS project_folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    parentId TEXT REFERENCES project_folders(id)
  );

  CREATE UNIQUE INDEX IF NOT EXISTS project_folders_sibling_name
    ON project_folders (COALESCE(parentId, ''), name);

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    localPath TEXT NOT NULL,
    serverId TEXT NOT NULL,
    serverPath TEXT NOT NULL,
    ignorePatterns TEXT NOT NULL DEFAULT '[]',
    diffCount INTEGER NOT NULL DEFAULT 0,
    lastDeployedAt TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// 动态增量字段升级
try {
  db.exec("ALTER TABLE projects ADD COLUMN postHookCommands TEXT DEFAULT '[]'");
} catch {}

// 兼容已有数据库，保留现有项目及服务器配置。
const projectColumns = db.pragma('table_info(projects)') as { name: string }[];
db.transaction(() => {
  const columns = db.pragma('table_info(projects)') as { name: string }[];
  if (!columns.some(column => column.name === 'sortOrder')) {
    db.exec('ALTER TABLE projects ADD COLUMN sortOrder INTEGER');
  }
  if (columns.some(column => column.name === 'folderId')) return;

  db.exec('ALTER TABLE projects ADD COLUMN folderId TEXT REFERENCES project_folders(id)');
  if (columns.some(column => column.name === 'groupName')) {
    db.exec(`
      INSERT INTO project_folders (id, name)
      SELECT lower(hex(randomblob(16))), name
      FROM (SELECT DISTINCT groupName AS name FROM projects WHERE groupName <> '');

      UPDATE projects SET folderId = (
        SELECT id FROM project_folders WHERE parentId IS NULL AND name = projects.groupName
      )
      WHERE groupName <> '';
    `);
  }
}).immediate();

if (!projectColumns.some(column => column.name === 'diffCount')) {
  db.exec('ALTER TABLE projects ADD COLUMN diffCount INTEGER NOT NULL DEFAULT 0');
}

if (!projectColumns.some(column => column.name === 'deployDirectories')) {
  db.exec("ALTER TABLE projects ADD COLUMN deployDirectories TEXT NOT NULL DEFAULT '[]'");
}

// 检查是否需要从旧版 data.json 自动无损迁移数据
function migrateFromLegacyJson() {
  const serverCount = (db.prepare('SELECT count(*) as count FROM servers').get() as any).count;
  const projectCount = (db.prepare('SELECT count(*) as count FROM projects').get() as any).count;

  if (serverCount === 0 && projectCount === 0 && fs.existsSync(LEGACY_JSON_FILE)) {
    try {
      console.log('检测到旧版 data.json，正在无损迁移数据至 SQLite (deployer.db)...');
      const raw = fs.readFileSync(LEGACY_JSON_FILE, 'utf-8');
      const legacyData: DataStore = JSON.parse(raw);

      const insertServer = db.prepare(`
        INSERT OR REPLACE INTO servers (id, name, host, port, username, authType, password, privateKeyPath, passphrase, pingMs, status)
        VALUES (@id, @name, @host, @port, @username, @authType, @password, @privateKeyPath, @passphrase, @pingMs, @status)
      `);

      const insertProject = db.prepare(`
        INSERT OR REPLACE INTO projects (id, name, localPath, serverId, serverPath, ignorePatterns, lastDeployedAt)
        VALUES (@id, @name, @localPath, @serverId, @serverPath, @ignorePatterns, @lastDeployedAt)
      `);

      const insertSetting = db.prepare(`
        INSERT OR REPLACE INTO settings (key, value) VALUES (@key, @value)
      `);

      const migrateTx = db.transaction(() => {
        for (const s of legacyData.servers || []) {
          insertServer.run({
            id: s.id,
            name: s.name,
            host: s.host,
            port: s.port || 22,
            username: s.username || 'root',
            authType: s.authType || 'key',
            password: s.password || null,
            privateKeyPath: s.privateKeyPath || null,
            passphrase: s.passphrase || null,
            pingMs: s.pingMs || 0,
            status: s.status || 'offline',
          });
        }

        for (const p of legacyData.projects || []) {
          insertProject.run({
            id: p.id,
            name: p.name,
            localPath: p.localPath,
            serverId: p.serverId,
            serverPath: p.serverPath,
            ignorePatterns: JSON.stringify(p.ignorePatterns || []),
            lastDeployedAt: p.lastDeployedAt || null,
          });
        }

        if (legacyData.aiConfig) {
          insertSetting.run({
            key: 'ai_config',
            value: JSON.stringify(legacyData.aiConfig),
          });
        }
      });

      migrateTx();
      console.log('数据已成功迁移至 SQLite！');
    } catch (e) {
      console.error('从 data.json 迁移至 SQLite 失败:', e);
    }
  }
}

migrateFromLegacyJson();

function validateFolderName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > PROJECT_FOLDER_NAME_MAX_LENGTH || /[\r\n/]/.test(name)) {
    throw new Error('目录名须为 1 到 64 个字符，且不能包含斜杠或换行');
  }
  return name;
}

function assertFolderNameAvailable(name: string, parentId: string | null, excludedId = '') {
  const duplicate = db.prepare('SELECT 1 FROM project_folders WHERE parentId IS ? AND name = ? AND id <> ?')
    .get(parentId, name, excludedId);
  if (duplicate) throw new Error('同级目录已存在此名称');
}

export const store = {
  // 1. 服务器管理
  getServers(): SshServerConfig[] {
    const rows = db.prepare('SELECT * FROM servers ORDER BY created_at DESC').all() as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      host: r.host,
      port: r.port,
      username: r.username,
      authType: r.authType,
      password: r.password || undefined,
      privateKeyPath: r.privateKeyPath || undefined,
      passphrase: r.passphrase || undefined,
      pingMs: r.pingMs,
      status: r.status,
    }));
  },

  addServer(server: Omit<SshServerConfig, 'id'>): SshServerConfig {
    const id = `srv-${Date.now()}`;
    const newServer: SshServerConfig = {
      ...server,
      id,
      status: 'offline',
    };

    db.prepare(`
      INSERT INTO servers (id, name, host, port, username, authType, password, privateKeyPath, passphrase, pingMs, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newServer.id,
      newServer.name,
      newServer.host,
      newServer.port,
      newServer.username,
      newServer.authType,
      newServer.password || null,
      newServer.privateKeyPath || null,
      newServer.passphrase || null,
      newServer.pingMs || 0,
      newServer.status || 'offline'
    );

    return newServer;
  },

  updateServer(id: string, updates: Partial<Omit<SshServerConfig, 'id'>>): SshServerConfig | null {
    const existing = this.getServers().find((s) => s.id === id);
    if (!existing) return null;

    const merged = { ...existing, ...updates };
    db.prepare(`
      UPDATE servers
      SET name = ?, host = ?, port = ?, username = ?, authType = ?, password = ?, privateKeyPath = ?, passphrase = ?
      WHERE id = ?
    `).run(
      merged.name,
      merged.host,
      merged.port,
      merged.username,
      merged.authType,
      merged.password || null,
      merged.privateKeyPath || null,
      merged.passphrase || null,
      id
    );

    return merged;
  },

  updateServerStatus(id: string, status: 'online' | 'offline', pingMs?: number): void {
    if (pingMs !== undefined) {
      db.prepare('UPDATE servers SET status = ?, pingMs = ? WHERE id = ?').run(status, pingMs, id);
    } else {
      db.prepare('UPDATE servers SET status = ? WHERE id = ?').run(status, id);
    }
  },

  deleteServer(id: string): void {
    db.prepare('DELETE FROM servers WHERE id = ?').run(id);
  },

  getProjectFolders(): ProjectFolder[] {
    return db.prepare('SELECT id, name, parentId FROM project_folders ORDER BY rowid').all() as ProjectFolder[];
  },

  getProjectFolder(id: string): ProjectFolder | undefined {
    return db.prepare('SELECT id, name, parentId FROM project_folders WHERE id = ?').get(id) as ProjectFolder | undefined;
  },

  addProjectFolder(parentId: string | null, value: unknown): ProjectFolder {
    const name = validateFolderName(value);
    return db.transaction(() => {
      assertFolderNameAvailable(name, parentId);
      const folder = { id: randomUUID(), name, parentId };
      db.prepare('INSERT INTO project_folders (id, name, parentId) VALUES (@id, @name, @parentId)').run(folder);
      return folder;
    }).immediate();
  },

  renameProjectFolder(id: string, value: unknown): ProjectFolder | undefined {
    const name = validateFolderName(value);
    return db.transaction(() => {
      const folder = this.getProjectFolder(id);
      if (!folder) return undefined;
      assertFolderNameAvailable(name, folder.parentId, id);
      db.prepare('UPDATE project_folders SET name = ? WHERE id = ?').run(name, id);
      return { ...folder, name };
    }).immediate();
  },

  // 2. 项目管理
  getProjects(): ProjectConfig[] {
    const rows = db.prepare('SELECT * FROM projects ORDER BY created_at DESC, rowid').all() as any[];
    return rows.map((r) => {
      let ignorePatterns: string[] = [];
      let postHookCommands: string[] = [];
      try {
        ignorePatterns = JSON.parse(r.ignorePatterns || '[]');
      } catch {}
      try {
        postHookCommands = JSON.parse(r.postHookCommands || '[]');
      } catch {}
      return {
        id: r.id,
        name: r.name,
        folderId: r.folderId,
        sortOrder: r.sortOrder,
        localPath: r.localPath,
        serverId: r.serverId,
        serverPath: r.serverPath,
        ignorePatterns,
        deployDirectories: JSON.parse(r.deployDirectories),
        postHookCommands,
        diffCount: r.diffCount ?? 0,
        lastDeployedAt: r.lastDeployedAt || undefined,
      };
    });
  },

  getProjectById(id: string): ProjectConfig | null {
    const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as any;
    if (!r) return null;
    let ignorePatterns: string[] = [];
    let postHookCommands: string[] = [];
    try {
      ignorePatterns = JSON.parse(r.ignorePatterns || '[]');
    } catch {}
    try {
      postHookCommands = JSON.parse(r.postHookCommands || '[]');
    } catch {}
    return {
      id: r.id,
      name: r.name,
      folderId: r.folderId,
      sortOrder: r.sortOrder,
      localPath: r.localPath,
      serverId: r.serverId,
      serverPath: r.serverPath,
      ignorePatterns,
      deployDirectories: JSON.parse(r.deployDirectories),
      postHookCommands,
      diffCount: r.diffCount ?? 0,
      lastDeployedAt: r.lastDeployedAt || undefined,
    };
  },

  addProject(project: Omit<ProjectConfig, 'id' | 'diffCount'>): ProjectConfig {
    const id = `proj-${Date.now()}`;
    const newProj: ProjectConfig = {
      ...project,
      folderId: project.folderId ?? null,
      id,
      diffCount: 0,
    };

    db.prepare(`
      INSERT INTO projects (id, name, folderId, localPath, serverId, serverPath, ignorePatterns, deployDirectories, postHookCommands, lastDeployedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newProj.id,
      newProj.name,
      newProj.folderId,
      newProj.localPath,
      newProj.serverId,
      newProj.serverPath,
      JSON.stringify(newProj.ignorePatterns || []),
      JSON.stringify(newProj.deployDirectories || []),
      JSON.stringify(newProj.postHookCommands || []),
      newProj.lastDeployedAt || null
    );

    return newProj;
  },

  updateProject(id: string, updates: Partial<ProjectConfig>): ProjectConfig | null {
    const current = this.getProjectById(id);
    if (!current) return null;

    const merged = { ...current, ...Object.fromEntries(Object.entries(updates).filter(([, value]) => value !== undefined)) };
    const sortOrder = current.folderId === merged.folderId ? current.sortOrder : null;

    db.prepare(`
      UPDATE projects
      SET name = ?, folderId = ?, sortOrder = ?, localPath = ?, serverId = ?, serverPath = ?, ignorePatterns = ?, deployDirectories = ?, postHookCommands = ?, diffCount = ?, lastDeployedAt = ?
      WHERE id = ?
    `).run(
      merged.name,
      merged.folderId,
      sortOrder ?? null,
      merged.localPath,
      merged.serverId,
      merged.serverPath,
      JSON.stringify(merged.ignorePatterns || []),
      JSON.stringify(merged.deployDirectories || []),
      JSON.stringify(merged.postHookCommands || []),
      merged.diffCount,
      merged.lastDeployedAt || null,
      id
    );

    return { ...merged, sortOrder };
  },

  placeProject(id: string, { folderId, relativeTo }: ProjectPlacement): string[] | null {
    return db.transaction(() => {
      if (!db.prepare('SELECT 1 FROM projects WHERE id = ?').get(id)) return null;

      const siblings = db.prepare(`
        SELECT id FROM projects
        WHERE folderId IS ? AND id <> ?
        ORDER BY sortOrder ASC, created_at DESC, rowid
      `).pluck().all(folderId, id) as string[];
      let index = siblings.length;
      if (relativeTo) {
        index = siblings.indexOf(relativeTo.projectId);
        if (index === -1) throw new Error('目标项目已不在该目录，请重新拖动');
        if (relativeTo.side === 'after') index++;
      }
      siblings.splice(index, 0, id);

      const update = db.prepare('UPDATE projects SET folderId = ?, sortOrder = ? WHERE id = ?');
      for (const [sortOrder, projectId] of siblings.entries()) {
        update.run(folderId, sortOrder, projectId);
      }
      return siblings;
    }).immediate();
  },

  deleteProject(id: string): void {
    db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  },

  // 3. AI 及系统设置
  getAiConfig(): AiConfig & { providers: AiProvider[] } {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'ai_config'").get() as any;
    if (!row) {
      return {
        activeId: undefined,
        providers: [],
        baseURL: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
      };
    }
    try {
      const data = JSON.parse(row.value);
      if (!data.providers || !Array.isArray(data.providers)) {
        const providers: AiProvider[] = [];
        if (data.baseURL || data.apiKey) {
          let name = '自定义提供商';
          const lower = (data.baseURL || '').toLowerCase();
          if (lower.includes('deepseek')) name = 'DeepSeek';
          else if (lower.includes('openai')) name = 'OpenAI';
          else if (lower.includes('aliyuncs') || lower.includes('dashscope')) name = '通义千问';
          else if (lower.includes('moonshot')) name = 'Kimi (月之暗面)';
          else if (lower.includes('localhost') || lower.includes('11434')) name = 'Ollama 本地';

          const initialModel = data.model || 'deepseek-chat';
          providers.push({
            id: 'provider-default',
            name,
            baseURL: data.baseURL || 'https://api.deepseek.com/v1',
            apiKey: data.apiKey || '',
            model: initialModel,
            models: [initialModel],
            isActive: true,
            createdAt: new Date().toISOString(),
          });
        }
        return {
          activeId: providers[0]?.id,
          providers,
          apiKey: providers[0]?.apiKey,
          baseURL: providers[0]?.baseURL || 'https://api.deepseek.com/v1',
          model: providers[0]?.model || 'deepseek-chat',
        };
      }

      const normalizedProviders: AiProvider[] = data.providers.map((p: any) => {
        const modelsList = Array.isArray(p.models) && p.models.length > 0
          ? p.models
          : (p.model ? [p.model] : ['deepseek-chat']);
        return {
          ...p,
          models: modelsList,
          model: p.model || modelsList[0] || 'deepseek-chat',
        };
      });

      const active = normalizedProviders.find((p: any) => p.id === data.activeId) || normalizedProviders[0];
      return {
        activeId: active?.id,
        providers: normalizedProviders,
        apiKey: active?.apiKey,
        baseURL: active?.baseURL || 'https://api.deepseek.com/v1',
        model: active?.model || 'deepseek-chat',
      };
    } catch {
      return { providers: [] };
    }
  },

  saveAiConfig(aiConfig: Partial<AiConfig>): void {
    const current = this.getAiConfig();
    const merged = { ...current, ...aiConfig };
    if (merged.providers && Array.isArray(merged.providers)) {
      merged.providers = merged.providers.map((p: any) => {
        const modelsList = Array.isArray(p.models) && p.models.length > 0
          ? p.models
          : (p.model ? [p.model] : ['deepseek-chat']);
        return {
          ...p,
          models: modelsList,
          model: p.model || modelsList[0] || 'deepseek-chat',
        };
      });
      const active = merged.providers.find((p: any) => p.id === merged.activeId) || merged.providers[0];
      if (active) {
        merged.apiKey = active.apiKey;
        merged.baseURL = active.baseURL;
        merged.model = active.model;
        merged.activeId = active.id;
      }
    }
    db.prepare(`
      INSERT INTO settings (key, value) VALUES ('ai_config', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(merged));
  },
};
