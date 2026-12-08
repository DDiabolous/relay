import type { ProjectFolder } from '../../shared/projectFolders';
import { ProjectFolderField } from './ProjectFolderField';
import { DeployDirectoriesEditor } from './DeployDirectoriesEditor';
import { validateDeployDirectories, type DeployDirectory } from '../../shared/deployScope';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  FolderOpen,
  Loader2,
  FolderSearch,
  FolderGit2,
  ShieldAlert,
  Terminal,
  ArrowRight,
} from 'lucide-react';
import { SshServer, Project } from '../types';
import { api } from '../api/client';
import { RemoteDirBrowserModal } from './RemoteDirBrowserModal';
import { CustomSelect } from './CustomSelect';
import { IgnoreRulesEditor } from './IgnoreRulesEditor';
import { PostHookCommandsEditor } from './PostHookCommandsEditor';
import { mergeRules } from '../utils/ignorePresets';

interface AddProjectModalProps {
  servers: SshServer[];
  folders: ProjectFolder[];
  initialFolderId?: string | null;
  onClose: () => void;
  onAddProject: (newProject: Omit<Project, 'id' | 'diffCount'>) => void | Promise<void>;
}

type TabType = 'basic' | 'ignore' | 'commands';
type Field = 'name' | 'localPath' | 'serverId' | 'serverPath';
const splitLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export const AddProjectModal: React.FC<AddProjectModalProps> = ({
  servers,
  folders,
  initialFolderId = null,
  onClose,
  onAddProject,
}) => {
  const [deployDirectories, setDeployDirectories] = useState<DeployDirectory[] | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('basic');
  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState(initialFolderId);
  const [localPath, setLocalPath] = useState('');
  const [serverId, setServerId] = useState(servers[0]?.id || '');
  const [serverPath, setServerPath] = useState('');
  const [ignorePatternsText, setIgnorePatternsText] = useState(
    'node_modules/\n.git/\n.env.local\n*.log'
  );
  const [postHookCommandsText, setPostHookCommandsText] = useState(
    'pm2 reload all\nnpm run build'
  );
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isPickingLocal, setIsPickingLocal] = useState(false);
  const [isRemoteBrowserOpen, setIsRemoteBrowserOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const selectedServer = servers.find((server) => server.id === serverId);
  const serverOptions = useMemo(
    () =>
      servers.map((server) => ({
        value: server.id,
        label: server.name,
        description: `${server.username}@${server.host}:${server.port}`,
      })),
    [servers]
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    nameRef.current?.focus();
    return () => previous?.focus();
  }, []);

  const clearError = (field: Field) =>
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  const errorFor = (field: Field) =>
    errors[field] && (
      <p id={`project-${field}-error`} role="alert" className="text-rose-400 text-xs mt-1.5">
        {errors[field]}
      </p>
    );

  const handlePickLocalDir = async () => {
    setIsPickingLocal(true);
    setErrorMsg('');
    try {
      const selected = await api.selectLocalDirectory();
      if (selected) {
        setLocalPath(selected);
        clearError('localPath');
        if (!name.trim()) {
          const folderName = selected.split(/[\/\\]/).filter(Boolean).pop() || '';
          if (folderName) {
            setName(folderName);
            clearError('name');
          }
        }
        // 尝试自动读取并合并该目录的 .gitignore 规则
        try {
          const gitignore = await api.readGitignore(selected);
          if (gitignore.exists && gitignore.patterns.length > 0) {
            setIgnorePatternsText((prev) => mergeRules(prev, gitignore.patterns, 'append'));
          }
        } catch {
          // ignore error
        }
      }
    } catch (error) {
      setErrors((previous) => ({
        ...previous,
        localPath: error instanceof Error ? error.message : '无法打开目录选择器，请手动输入目录',
      }));
    } finally {
      setIsPickingLocal(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;

    const nextErrors: Partial<Record<Field, string>> = {};
    if (!name.trim()) nextErrors.name = '请输入项目名称';
    if (!localPath.trim()) nextErrors.localPath = '请输入或选择本地目录';
    if (!selectedServer) nextErrors.serverId = '请选择目标服务器';
    if (!serverPath.trim()) nextErrors.serverPath = '请输入或选择远程目录';
    setErrors(nextErrors);
    setErrorMsg('');

    if (Object.keys(nextErrors).length) {
      setActiveTab('basic');
      const first = Object.keys(nextErrors)[0];
      setTimeout(() => {
        dialogRef.current
          ?.querySelector<HTMLElement>(
            `[data-field="${first}"] input, [data-field="${first}"] button`
          )
          ?.focus();
      }, 50);
      return;
    }

    let directories;
    try {
      if (deployDirectories?.length === 0) throw new Error('请至少添加一个部署目录');
      directories = validateDeployDirectories(deployDirectories ?? []);
    } catch (error) {
      setActiveTab('ignore');
      setErrorMsg((error as Error).message);
      return;
    }

    setIsSaving(true);
    try {
      await onAddProject({
        name: name.trim(),
        folderId,
        localPath: localPath.trim(),
        serverId,
        serverPath: serverPath.trim(),
        deployDirectories: directories,
        ignorePatterns: splitLines(ignorePatternsText),
        postHookCommands: splitLines(postHookCommandsText),
      });
      onClose();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : '添加项目失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (isRemoteBrowserOpen) return;
    if (event.key === 'Escape' && !isSaving) {
      event.preventDefault();
      onClose();
    }
  };

  const ignoreCount = splitLines(ignorePatternsText).length;
  const commandCount = splitLines(postHookCommandsText).length;

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-project-title"
        aria-describedby="add-project-description"
        className="add-project-dialog w-full max-w-[760px] h-[640px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl rounded-lg flex flex-col overflow-hidden"
      >
        {/* 顶部标题栏 */}
        <header className="px-6 pt-5 pb-3.5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="add-project-title" className="text-base font-semibold text-foreground">
              添加部署项目
            </h2>
            <p id="add-project-description" className="text-xs text-zinc-500 mt-1">
              配置本地代码目录与远程服务器目录的对应映射、文件排除规则及部署后置命令。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭添加项目"
            title="关闭 (Esc)"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Tab 导航标签栏 */}
        <div className="flex items-center gap-1 px-6 border-b border-zinc-800 bg-zinc-950/20 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('basic')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'basic'
                ? 'border-blue-500 text-foreground font-semibold'
                : 'border-transparent text-zinc-400 hover:text-foreground'
            }`}
          >
            <FolderGit2 className="w-3.5 h-3.5 text-blue-400" />
            <span>基础连接</span>
            {Object.keys(errors).length > 0 && (
              <span className="w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ignore')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'ignore'
                ? 'border-blue-500 text-foreground font-semibold'
                : 'border-transparent text-zinc-400 hover:text-foreground'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>部署范围</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'ignore'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {ignoreCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('commands')}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'commands'
                ? 'border-blue-500 text-foreground font-semibold'
                : 'border-transparent text-zinc-400 hover:text-foreground'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            <span>后置命令</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'commands'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {commandCount}
            </span>
          </button>
        </div>

        {/* 表单内容主体 */}
        <form noValidate onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-6 overflow-y-auto min-h-0 flex-1">
            {errorMsg && (
              <div
                role="alert"
                className="p-3 mb-4 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded text-xs"
              >
                {errorMsg}
              </div>
            )}

            {/* TAB 1: 基础连接 */}
            {activeTab === 'basic' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* 项目名称 */}
                  <div data-field="name">
                    <label htmlFor="project-name" className="project-field-label">
                      项目名称
                    </label>
                    <input
                      ref={nameRef}
                      id="project-name"
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value);
                        clearError('name');
                      }}
                      placeholder="例如：web-frontend"
                      required
                      aria-invalid={!!errors.name}
                      aria-describedby={errors.name ? 'project-name-error' : undefined}
                      className="project-input w-full"
                    />
                    {errorFor('name')}
                  </div>

                  <ProjectFolderField folders={folders} value={folderId} onChange={setFolderId} />

                  {/* 目标服务器 */}
                  <div data-field="serverId">
                    <label className="project-field-label" id="project-server-label">
                      目标服务器
                    </label>
                    <CustomSelect
                      options={serverOptions}
                      value={serverId}
                      label="目标服务器"
                      emptyText="暂无服务器，请先在设置中添加"
                      placeholder="选择服务器"
                      disabled={isSaving}
                      invalid={!!errors.serverId}
                      describedBy={errors.serverId ? 'project-serverId-error' : undefined}
                      onChange={(value) => {
                        setServerId(value);
                        clearError('serverId');
                      }}
                      className="project-server-select w-full"
                    />
                    {errorFor('serverId')}
                  </div>

                  {/* 本地目录 */}
                  <div data-field="localPath">
                    <label htmlFor="project-local-path" className="project-field-label">
                      本地工作目录
                    </label>
                    <div className="relative">
                      <input
                        id="project-local-path"
                        value={localPath}
                        onChange={(event) => {
                          setLocalPath(event.target.value);
                          clearError('localPath');
                        }}
                        placeholder="/Users/username/Projects/my-app"
                        required
                        aria-invalid={!!errors.localPath}
                        aria-describedby={errors.localPath ? 'project-localPath-error' : undefined}
                        className="project-input project-path pr-10 w-full"
                      />
                      <button
                        type="button"
                        onClick={handlePickLocalDir}
                        disabled={isPickingLocal || isSaving}
                        aria-label="选择本地目录"
                        title="拉起访达选择本地目录"
                        className="absolute right-1 top-1 h-7 w-7 flex items-center justify-center rounded text-zinc-400 hover:text-foreground disabled:opacity-40"
                      >
                        {isPickingLocal ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <FolderOpen className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {errorFor('localPath')}
                  </div>

                  {/* 远程目录 */}
                  <div data-field="serverPath">
                    <label htmlFor="project-remote-path" className="project-field-label">
                      远程部署目录
                    </label>
                    <div className="relative">
                      <input
                        id="project-remote-path"
                        value={serverPath}
                        onChange={(event) => {
                          setServerPath(event.target.value);
                          clearError('serverPath');
                        }}
                        placeholder="/var/www/my-app"
                        required
                        aria-invalid={!!errors.serverPath}
                        aria-describedby={
                          errors.serverPath ? 'project-serverPath-error' : undefined
                        }
                        className="project-input project-path pr-10 w-full"
                      />
                      <button
                        type="button"
                        onClick={() => setIsRemoteBrowserOpen(true)}
                        disabled={!selectedServer || isSaving}
                        aria-label="浏览远程目录"
                        title="通过 SFTP 浏览远程目录"
                        className="absolute right-1 top-1 h-7 w-7 flex items-center justify-center rounded text-zinc-400 hover:text-foreground disabled:opacity-40"
                      >
                        <FolderSearch className="w-4 h-4" />
                      </button>
                    </div>
                    {errorFor('serverPath')}
                  </div>
                </div>

                {/* 映射拓扑卡片 */}
                <div className="mt-4 p-3.5 rounded-lg border border-zinc-800/80 bg-zinc-950/40">
                  <div className="text-[11px] font-medium text-zinc-400 mb-2">
                    部署映射路径概览
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono">
                    <div className="flex-1 min-w-0 p-2 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 truncate">
                      <span className="text-zinc-500 mr-1.5 select-none">[本地]</span>
                      <span className={localPath ? 'text-zinc-200' : 'text-zinc-600'}>
                        {localPath || '未填写本地目录'}
                      </span>
                    </div>

                    <ArrowRight className="w-4 h-4 text-blue-400 shrink-0" />

                    <div className="flex-1 min-w-0 p-2 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 truncate">
                      <span className="text-zinc-500 mr-1.5 select-none">[远程]</span>
                      <span className={serverPath ? 'text-zinc-200' : 'text-zinc-600'}>
                        {serverPath || '未填写远程目录'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: 排除规则 */}
            {activeTab === 'ignore' && (
              <div className="space-y-4">
                <DeployDirectoriesEditor directories={deployDirectories} onChange={setDeployDirectories} />
                <h3 className="settings-section-title">全局排除规则</h3>
                <IgnoreRulesEditor
                  id="project-ignore"
                  value={ignorePatternsText}
                  onChange={setIgnorePatternsText}
                  localPath={localPath}
                />
              </div>
            )}

            {/* TAB 3: 后置命令 */}
            {activeTab === 'commands' && (
              <PostHookCommandsEditor
                id="project-commands"
                value={postHookCommandsText}
                onChange={setPostHookCommandsText}
              />
            )}
          </div>

          {/* 底部操作栏 */}
          <footer className="px-6 py-3.5 border-t border-zinc-800 flex items-center justify-between gap-3 bg-zinc-950/30 shrink-0">
            <div className="text-xs text-zinc-500 flex items-center gap-3">
              <span>{ignoreCount} 条排除规则</span>
              <span>•</span>
              <span>{commandCount} 条后置命令</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="project-action border border-zinc-800 text-zinc-400 hover:text-foreground"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSaving || isPickingLocal}
                className="project-action project-primary flex items-center gap-2 disabled:opacity-40"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isSaving ? '正在添加…' : '添加项目'}
              </button>
            </div>
          </footer>
        </form>
      </div>

      {isRemoteBrowserOpen && selectedServer && (
        <RemoteDirBrowserModal
          serverId={selectedServer.id}
          serverName={selectedServer.name}
          initialPath={serverPath || '/'}
          onSelect={(path) => {
            setServerPath(path);
            clearError('serverPath');
          }}
          onClose={() => setIsRemoteBrowserOpen(false)}
        />
      )}
    </div>
  );
};
