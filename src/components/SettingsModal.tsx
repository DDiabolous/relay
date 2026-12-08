import type { ProjectFolder } from '../../shared/projectFolders';
import React, { useState, useEffect, useRef } from 'react';
import { AppearanceSettings } from './AppearanceSettings';
import { AddProjectModal } from './AddProjectModal';
import { AddServerModal } from './AddServerModal';
import { EditServerModal } from './EditServerModal';
import { EditProjectModal } from './EditProjectModal';
import { AddAiModal } from './AddAiModal';
import { EditAiModal } from './EditAiModal';
import { ConfirmModal } from './ConfirmModal';
import {
  X,
  Plus,
  Server,
  Trash2,
  Bot,
  Loader2,
  Folder,
  Edit2,
  Database,
  Palette,
  Key,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { SshServer, Project, AiProvider, AiConfigData } from '../types';
import { api } from '../api/client';
import { toast } from './Toast';

type SettingsTab = 'projects' | 'ssh' | 'ai' | 'appearance' | 'general';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  servers: SshServer[];
  projects: Project[];
  folders: ProjectFolder[];
  onClose: () => void;
  onRefreshServers: () => void;
  onRefreshProjects: () => void;
}

const getAvatarText = (name: string): string => {
  if (!name) return '';
  const trimmed = name.trim();
  const match = trimmed.match(/[\p{L}\p{N}].*$/u);
  const target = match ? match[0] : trimmed;
  if (!target) return '';
  if (/\p{Script=Han}/u.test(target[0])) {
    return target[0];
  }
  return target.slice(0, 2).toUpperCase();
};

const ItemAvatar: React.FC<{ name: string; className?: string }> = ({ name, className = '' }) => {
  const text = getAvatarText(name);
  return (
    <span
      aria-hidden="true"
      className={`w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-semibold shrink-0 select-none bg-zinc-800 text-zinc-200 border border-zinc-700/60 ${className}`}
    >
      {text}
    </span>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'projects',
  servers,
  projects,
  folders,
  onClose,
  onRefreshServers,
  onRefreshProjects,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // 弹窗状态
  const [isAddProjectOpen, setIsAddProjectOpen] = useState(false);
  const [isAddServerOpen, setIsAddServerOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<SshServer | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [isAddAiOpen, setIsAddAiOpen] = useState(false);
  const [editingAiProvider, setEditingAiProvider] = useState<AiProvider | null>(null);

  // 自定义确认弹窗状态（替代原生 confirm）
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    danger?: boolean;
    isLoading?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // 服务器连通性测试状态 (serverId -> result)
  const [serverTestStates, setServerTestStates] = useState<
    Record<string, { loading?: boolean; result?: { success: boolean; pingMs?: number; message: string } }>
  >({});

  // AI 配置数据
  const [aiConfigData, setAiConfigData] = useState<AiConfigData>({ providers: [] });
  const [aiTestStates, setAiTestStates] = useState<
    Record<string, { loading?: boolean; result?: { success: boolean; message: string } }>
  >({});

  // 偏好设置状态（存至 localStorage）
  const [preferences, setPreferences] = useState(() => {
    try {
      const stored = localStorage.getItem('deployer_preferences');
      if (stored) return JSON.parse(stored);
    } catch {}
    return {
      autoCheckDiff: true,
      mergeIgnoreRules: true,
      printHookOutput: true,
    };
  });

  const dialogRef = useRef<HTMLDivElement>(null);

  const loadAiConfig = async () => {
    try {
      const data = await api.getAiConfig();
      setAiConfigData(data);
    } catch (err) {
      console.error('加载 AI 配置失败:', err);
    }
  };

  useEffect(() => {
    loadAiConfig();
  }, []);

  const updatePreference = (key: 'autoCheckDiff' | 'mergeIgnoreRules' | 'printHookOutput', value: boolean) => {
    setPreferences((prev: typeof preferences) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem('deployer_preferences', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleDeleteProject = (id: string, name: string) => {
    setConfirmDialog({
      isOpen: true,
      title: '删除关联项目',
      message: (
        <>
          确定删除关联项目 <span className="font-semibold text-foreground">[{name}]</span> 吗？
          <span className="block mt-1 text-zinc-500">本地与服务器文件不会受到影响。</span>
        </>
      ),
      confirmText: '确定删除',
      danger: true,
      onConfirm: async () => {
        try {
          await api.deleteProject(id);
          toast.success(`项目 [${name}] 已成功删除`);
          onRefreshProjects();
        } catch (err: any) {
          toast.error(`删除失败: ${err.message}`);
          throw err;
        }
      },
    });
  };

  const handleTestServer = async (server: SshServer) => {
    toast.loading(`正在测试 [${server.name}] 连接...`, { id: `test-server-${server.id}` });
    setServerTestStates((prev) => ({
      ...prev,
      [server.id]: { loading: true },
    }));

    try {
      const res = await api.testServer({
        serverId: server.id,
        host: server.host,
        port: server.port,
        username: server.username,
        authType: server.authType,
        password: server.password,
        privateKeyPath: server.privateKeyPath,
      });
      setServerTestStates((prev) => ({
        ...prev,
        [server.id]: { loading: false },
      }));
      if (res.success) {
        toast.success(`${server.name} · 连接成功 (${res.pingMs}ms)`, { id: `test-server-${server.id}` });
      } else {
        toast.error(`${server.name} · ${res.message || '连接失败'}`, { id: `test-server-${server.id}` });
      }
    } catch (err: any) {
      setServerTestStates((prev) => ({
        ...prev,
        [server.id]: { loading: false },
      }));
      toast.error(`${server.name} · 连接异常`, { id: `test-server-${server.id}` });
    }
  };

  const handleSaveServerEdit = async (serverData: {
    name: string;
    host: string;
    port: number;
    username: string;
    authType: 'password' | 'key';
    password?: string;
    privateKeyPath?: string;
    passphrase?: string;
  }) => {
    if (!editingServer) return;
    await api.updateServer(editingServer.id, serverData);
    onRefreshServers();
    setEditingServer(null);
  };

  const handleDeleteServer = (id: string, name?: string) => {
    setConfirmDialog({
      isOpen: true,
      title: '删除 SSH 服务器',
      message: (
        <>
          确定删除该 SSH 服务器{name ? <span className="font-semibold text-foreground"> [{name}]</span> : ''} 吗？
          <span className="block mt-1 text-rose-500/90 dark:text-rose-400/90 font-medium">注意：已绑定此服务器的项目可能将无法正常部署。</span>
        </>
      ),
      confirmText: '确定删除',
      danger: true,
      onConfirm: async () => {
        try {
          await api.deleteServer(id);
          toast.success(name ? `服务器 [${name}] 已成功删除` : '服务器已成功删除');
          onRefreshServers();
        } catch (err: any) {
          toast.error(`删除失败: ${err.message}`);
          throw err;
        }
      },
    });
  };

  // AI 提供商操作
  const handleAddAiProvider = async (providerData: Omit<AiProvider, 'id' | 'createdAt'>) => {
    const newProvider: AiProvider = {
      id: `ai-${Date.now()}`,
      name: providerData.name,
      baseURL: providerData.baseURL,
      apiKey: providerData.apiKey,
      model: providerData.model,
      models: providerData.models && providerData.models.length > 0 ? providerData.models : [providerData.model],
      createdAt: new Date().toISOString(),
    };
    const nextProviders = [...(aiConfigData.providers || []), newProvider];
    const nextActiveId = newProvider.id;
    await api.saveAiConfig({
      activeId: nextActiveId,
      providers: nextProviders,
    });
    await loadAiConfig();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('relay:ai-config-updated', { detail: { activeId: newProvider.id } }));
    }
    toast.success(`AI 提供商 [${newProvider.name}] 已成功添加并设为当前模型`);
  };

  const handleUpdateAiProvider = async (providerData: Partial<AiProvider> & { id: string }) => {
    const nextProviders = (aiConfigData.providers || []).map((p) =>
      p.id === providerData.id
        ? {
            ...p,
            name: providerData.name !== undefined ? providerData.name : p.name,
            baseURL: providerData.baseURL !== undefined ? providerData.baseURL : p.baseURL,
            apiKey: providerData.apiKey !== undefined ? providerData.apiKey : p.apiKey,
            model: providerData.model !== undefined ? providerData.model : p.model,
            models: providerData.models !== undefined ? providerData.models : p.models,
          }
        : p
    );
    await api.saveAiConfig({
      activeId: aiConfigData.activeId,
      providers: nextProviders,
    });
    await loadAiConfig();
    setEditingAiProvider(null);
  };

  const handleDeleteAiProvider = (id: string, name: string) => {
    setConfirmDialog({
      isOpen: true,
      title: '删除 AI 模型提供商',
      message: (
        <>
          确定删除 AI 模型提供商 <span className="font-semibold text-foreground">[{name}]</span> 吗？
        </>
      ),
      confirmText: '确定删除',
      danger: true,
      onConfirm: async () => {
        try {
          const nextProviders = (aiConfigData.providers || []).filter((p) => p.id !== id);
          const nextActiveId = aiConfigData.activeId === id ? nextProviders[0]?.id : aiConfigData.activeId;
          await api.saveAiConfig({
            activeId: nextActiveId,
            providers: nextProviders,
          });
          await loadAiConfig();
          toast.success(`AI 提供商 [${name}] 已删除`);
        } catch (err: any) {
          toast.error(`删除失败: ${err.message}`);
          throw err;
        }
      },
    });
  };

  const handleSetActiveAiProvider = async (id: string) => {
    await api.saveAiConfig({
      activeId: id,
      providers: aiConfigData.providers,
    });
    await loadAiConfig();
  };

  const handleTestAiProvider = async (provider: AiProvider) => {
    const toastId = `test-ai-${provider.id}`;
    toast.loading(`正在测试 [${provider.name}] 连接...`, { id: toastId });
    setAiTestStates((prev) => ({
      ...prev,
      [provider.id]: { loading: true },
    }));

    try {
      const res = await api.testAiConfig({
        apiKey: provider.apiKey,
        baseURL: provider.baseURL,
        model: provider.model,
      });
      setAiTestStates((prev) => ({
        ...prev,
        [provider.id]: { loading: false },
      }));
      if (res.success) {
        toast.success(`${provider.name} · 连接成功 (${res.pingMs}ms)`, { id: toastId });
      } else {
        toast.error(`${provider.name} · 连接失败`, { id: toastId });
      }
    } catch (err: any) {
      setAiTestStates((prev) => ({
        ...prev,
        [provider.id]: { loading: false },
      }));
      toast.error(`${provider.name} · 连接异常`, { id: toastId });
    }
  };

  const tabs = [
    { id: 'projects', label: '项目', icon: Folder },
    { id: 'ssh', label: '服务器', icon: Server },
    { id: 'ai', label: 'AI', icon: Bot },
    { id: 'appearance', label: '外观', icon: Palette },
    { id: 'general', label: '存储与偏好', icon: Database },
  ] as const;

  const hasSubModalOpen =
    isAddProjectOpen ||
    isAddServerOpen ||
    !!editingServer ||
    !!editingProject ||
    isAddAiOpen ||
    !!editingAiProvider;

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !hasSubModalOpen) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="settings-dialog w-full max-w-[840px] h-[580px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 shrink-0">
          <h2 id="settings-title" className="text-lg font-semibold text-foreground">
            系统设置
          </h2>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="关闭设置"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col sm:flex-row flex-1 min-h-0">
          {/* Left Navigation */}
          <nav
            aria-label="设置分类"
            className="flex gap-1 overflow-x-auto sm:flex-col sm:w-44 shrink-0 p-3 border-b sm:border-b-0 sm:border-r border-zinc-800 bg-sidebar"
          >
            {tabs.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(id)}
                  className={`settings-nav-item flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] transition-colors ${
                    isActive
                      ? 'bg-zinc-800 text-foreground font-medium'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/40'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Content */}
          <div key={activeTab} className="flex-1 min-w-0 min-h-0 overflow-y-auto px-6 py-5">
            {/* 1. 项目 Tab */}
            {activeTab === 'projects' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between pb-3 border-b border-zinc-800">
                  <div>
                    <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                      <Folder className="w-4 h-4 text-amber-600 dark:text-amber-500" />
                      <span>项目</span>
                      <span className="settings-count">{projects.length}</span>
                    </h3>
                    <p className="settings-description">管理本地工作目录与远程服务器路径的映射关联。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddProjectOpen(true)}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors shrink-0"
                    aria-label="添加项目"
                    title="添加项目"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {projects.length === 0 ? (
                  <div className="p-8 text-center text-zinc-500 border border-zinc-800/80 rounded-lg bg-zinc-900/20">
                    暂无关联项目，可通过主界面或侧边栏创建项目。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {projects.map((project) => {
                      const server = servers.find((item) => item.id === project.serverId);
                      return (
                        <div
                          key={project.id}
                          className="border border-zinc-800 bg-zinc-900/30 rounded-lg p-3.5 hover:border-zinc-700/80 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <ItemAvatar name={project.name} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-foreground text-sm truncate">{project.name}</span>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-400 border border-zinc-700/50">
                                    {server?.name || '未关联服务器'}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingProject(project)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`编辑项目 ${project.name}`}
                                title="编辑项目"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProject(project.id, project.name)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`删除项目 ${project.name}`}
                                title="删除项目"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs pt-2.5 border-t border-zinc-800/60 font-mono">
                            <span className="text-zinc-500 font-sans">本地</span>
                            <span className="text-zinc-300 truncate select-all">{project.localPath}</span>
                            <span className="text-zinc-500 font-sans">远程</span>
                            <span className="text-zinc-300 truncate select-all">{project.serverPath}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 2. 服务器 Tab */}
            {activeTab === 'ssh' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between pb-3 border-b border-zinc-800">
                  <div>
                    <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                      <Server className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>服务器</span>
                      <span className="settings-count">{servers.length}</span>
                    </h3>
                    <p className="settings-description">管理部署所用的 SSH 连接及远程终端实例。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddServerOpen(true)}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors shrink-0"
                    aria-label="添加服务器"
                    title="添加服务器"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {servers.length === 0 ? (
                  <div className="p-8 text-center text-zinc-500 border border-zinc-800/80 rounded-lg bg-zinc-900/20">
                    暂无配置的 SSH 服务器，点击上方「添加服务器」即可接入。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {servers.map((server) => {
                      const testState = serverTestStates[server.id];
                      return (
                        <div
                          key={server.id}
                          className="border border-zinc-800 bg-zinc-900/30 rounded-lg p-3.5 hover:border-zinc-700/80 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <ItemAvatar name={server.name} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-foreground text-sm truncate">{server.name}</span>
                                  <span className="px-1.5 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-400 border border-zinc-700/50 flex items-center gap-1">
                                    {server.authType === 'key' ? (
                                      <>
                                        <Key className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                        <span>私钥认证</span>
                                      </>
                                    ) : (
                                      <>
                                        <ShieldCheck className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                                        <span>密码认证</span>
                                      </>
                                    )}
                                  </span>
                                </div>
                                <div className="mt-1 font-mono text-xs text-zinc-400 select-all">
                                  {server.username}@{server.host}:{server.port}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleTestServer(server)}
                                disabled={testState?.loading}
                                className="p-1.5 rounded text-zinc-400 hover:text-emerald-400 hover:bg-zinc-800 transition-colors disabled:opacity-50"
                                aria-label={`测试服务器 ${server.name} 连接`}
                                title="测试连接"
                              >
                                {testState?.loading ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                                ) : (
                                  <Zap className="w-4 h-4 text-zinc-400 hover:text-emerald-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingServer(server)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`编辑服务器 ${server.name}`}
                                title="编辑服务器"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteServer(server.id, server.name)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`删除服务器 ${server.name}`}
                                title="删除服务器"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 3. AI 助手 Tab (一级页面显示已添加的提供商 + 添加提供商按钮) */}
            {activeTab === 'ai' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between pb-3 border-b border-zinc-800">
                  <div>
                    <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                      <Bot className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                      <span>模型提供商</span>
                      <span className="settings-count">{(aiConfigData.providers || []).length}</span>
                    </h3>
                    <p className="settings-description">
                      管理已接入的大语言模型服务商，用于智能运维排查与命令行辅助。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddAiOpen(true)}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors shrink-0"
                    aria-label="添加提供商"
                    title="添加提供商"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {(!aiConfigData.providers || aiConfigData.providers.length === 0) ? (
                  <div className="p-8 text-center text-zinc-500 border border-zinc-800/80 rounded-lg bg-zinc-900/20">
                    暂无添加的 AI 提供商，点击右上角「添加提供商」接入大语言模型。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {aiConfigData.providers.map((provider) => {
                      const isActive = provider.id === aiConfigData.activeId;
                      const testState = aiTestStates[provider.id];
                      const providerModels = provider.models && provider.models.length > 0
                        ? provider.models
                        : [provider.model];
                      return (
                        <div
                          key={provider.id}
                          className={`border rounded-lg p-3.5 transition-colors ${
                            isActive
                              ? 'border-zinc-700 bg-zinc-900/50'
                              : 'border-zinc-800 bg-zinc-900/30 hover:border-zinc-700/80'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <ItemAvatar name={provider.name} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-foreground text-sm truncate">{provider.name}</span>
                                  {isActive ? (
                                    <span className="px-2 py-0.5 rounded text-[11px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-medium">
                                      <span>默认提供商</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleSetActiveAiProvider(provider.id)}
                                      className="px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-400 hover:text-foreground hover:bg-zinc-700 border border-zinc-700/50 transition-colors"
                                    >
                                      设为默认
                                    </button>
                                  )}
                                </div>
                                <div className="mt-1 font-mono text-xs text-zinc-400 truncate select-all" title={provider.baseURL}>
                                  {provider.baseURL}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleTestAiProvider(provider)}
                                disabled={testState?.loading}
                                className="p-1.5 rounded text-zinc-400 hover:text-emerald-400 hover:bg-zinc-800 transition-colors disabled:opacity-50"
                                aria-label={`测试 AI 提供商 ${provider.name}`}
                                title="测试默认模型连接"
                              >
                                {testState?.loading ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                                ) : (
                                  <Zap className="w-4 h-4 text-zinc-400 hover:text-emerald-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAiProvider(provider)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`编辑提供商 ${provider.name}`}
                                title="编辑提供商"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAiProvider(provider.id, provider.name)}
                                className="p-1.5 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-800 transition-colors"
                                aria-label={`删除提供商 ${provider.name}`}
                                title="删除提供商"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* 模型标签栏 */}
                          <div className="mt-2.5 pt-2 border-t border-zinc-800/60 flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] text-zinc-500 font-sans mr-0.5">支持模型:</span>
                            {providerModels.map((m) => {
                              const isDefault = m === provider.model;
                              return (
                                <span
                                  key={m}
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                                    isDefault
                                      ? 'bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-700/60 font-medium'
                                      : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-400'
                                  }`}
                                >
                                  <span>{m}</span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. 外观 Tab */}
            {activeTab === 'appearance' && <AppearanceSettings />}

            {/* 5. 存储与偏好 Tab */}
            {activeTab === 'general' && (
              <div className="space-y-5">
                <div className="pb-3 border-b border-zinc-800">
                  <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>存储与部署偏好</span>
                  </h3>
                  <p className="settings-description">本地 SQLite 数据库运行状态及全局部署行为偏好。</p>
                </div>

                {/* 存储信息卡片组 */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-900/30">
                    <div className="text-zinc-500 text-xs">数据存储引擎</div>
                    <div className="text-emerald-600 dark:text-emerald-400 font-semibold text-sm mt-1">SQLite 3 (WAL)</div>
                    <div className="text-[11px] text-zinc-500 mt-1">完整 ACID 事务隔离</div>
                  </div>
                  <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-900/30">
                    <div className="text-zinc-500 text-xs">本地数据库文件</div>
                    <div className="text-zinc-200 font-mono text-xs mt-1 truncate" title="~/.deployer/deployer.db">
                      ~/.deployer/deployer.db
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-1">本地安全持久化</div>
                  </div>
                  <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-900/30">
                    <div className="text-zinc-500 text-xs">数据资产统计</div>
                    <div className="text-zinc-200 font-semibold text-sm mt-1">
                      {projects.length} 项目 / {servers.length} 服务器
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-1">自动即时持久化</div>
                  </div>
                </div>

                {/* 部署偏好配置项 */}
                <div>
                  <div className="project-field-label">部署与同步偏好</div>
                  <div className="space-y-2 border border-zinc-800 rounded-lg p-3.5 bg-zinc-900/20 text-xs">
                    <label className="flex items-center gap-2.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.autoCheckDiff}
                        onChange={(e) => updatePreference('autoCheckDiff', e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-800 text-primary focus:ring-0 w-4 h-4"
                      />
                      <span>部署前自动运行文件校验和比对，确保本地与服务器差异精准</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.mergeIgnoreRules}
                        onChange={(e) => updatePreference('mergeIgnoreRules', e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-800 text-primary focus:ring-0 w-4 h-4"
                      />
                      <span>自动将 .deployignore 与 .gitignore 规则合并生效</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.printHookOutput}
                        onChange={(e) => updatePreference('printHookOutput', e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-800 text-primary focus:ring-0 w-4 h-4"
                      />
                      <span>部署完成后自动在终端打印远程 hook 命令执行回执</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 点击「添加项目」弹出的专属模态窗口 */}
      {isAddProjectOpen && (
        <AddProjectModal
          folders={folders}
          servers={servers}
          onClose={() => setIsAddProjectOpen(false)}
          onAddProject={async (newProject) => {
            await api.createProject(newProject);
            onRefreshProjects();
            setIsAddProjectOpen(false);
          }}
        />
      )}

      {/* 点击「添加服务器」弹出的专属模态窗口 */}
      {isAddServerOpen && (
        <AddServerModal
          onClose={() => setIsAddServerOpen(false)}
          onAddServer={async (serverData) => {
            await api.createServer(serverData);
            onRefreshServers();
            setIsAddServerOpen(false);
          }}
        />
      )}

      {/* 点击「编辑服务器」弹出的专属模态窗口 */}
      {editingServer && (
        <EditServerModal
          server={editingServer}
          onClose={() => setEditingServer(null)}
          onSave={handleSaveServerEdit}
        />
      )}

      {/* 点击「编辑项目」弹出的专属独立模态窗口 */}
      {editingProject && (
        <EditProjectModal
          folders={folders}
          project={editingProject}
          servers={servers}
          onClose={() => setEditingProject(null)}
          onSave={async (updatedData) => {
            await api.updateProject(editingProject.id, updatedData);
            onRefreshProjects();
            setEditingProject(null);
          }}
        />
      )}

      {/* 点击「添加提供商」弹出的专属添加 AI 模态窗口 */}
      {isAddAiOpen && (
        <AddAiModal
          onClose={() => setIsAddAiOpen(false)}
          onSave={handleAddAiProvider}
        />
      )}

      {/* 点击「编辑提供商」弹出的专属独立编辑 AI 模态窗口（不复用添加页面，无预设，仅展示当前配置） */}
      {editingAiProvider && (
        <EditAiModal
          provider={editingAiProvider}
          onClose={() => setEditingAiProvider(null)}
          onSave={handleUpdateAiProvider}
        />
      )}

      {/* 自定义操作确认弹窗（替代原生 confirm） */}
      {confirmDialog && (
        <ConfirmModal
          isOpen={confirmDialog.isOpen}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmText={confirmDialog.confirmText}
          danger={confirmDialog.danger}
          isLoading={confirmDialog.isLoading}
          onConfirm={async () => {
            setConfirmDialog((prev) => (prev ? { ...prev, isLoading: true } : null));
            try {
              await confirmDialog.onConfirm();
              setConfirmDialog(null);
            } catch {
              setConfirmDialog((prev) => (prev ? { ...prev, isLoading: false } : null));
            }
          }}
          onClose={() => setConfirmDialog(null)}
        />
      )}
    </div>
  );
};
