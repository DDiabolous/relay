import type { ProjectFolder } from '../../shared/projectFolders';
import { ProjectFolderField } from './ProjectFolderField';
import { DeployDirectoriesEditor } from './DeployDirectoriesEditor';
import { validateDeployDirectories, type DeployDirectory } from '../../shared/deployScope';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  FolderOpen,
  FolderSearch,
  Loader2,
  FolderGit2,
  ShieldAlert,
  Terminal,
  ArrowRight,
} from 'lucide-react';
import { SshServer, Project } from '../types';
import { api } from '../api/client';
import { CustomSelect } from './CustomSelect';
import { RemoteDirBrowserModal } from './RemoteDirBrowserModal';
import { IgnoreRulesEditor } from './IgnoreRulesEditor';
import { PostHookCommandsEditor } from './PostHookCommandsEditor';

interface EditProjectModalProps {
  project: Project;
  servers: SshServer[];
  folders: ProjectFolder[];
  onClose: () => void;
  onSave: (updatedData: Partial<Omit<Project, 'id' | 'diffCount'>>) => void | Promise<void>;
}

type TabType = 'basic' | 'ignore' | 'commands';

export const EditProjectModal: React.FC<EditProjectModalProps> = ({
  project,
  servers,
  folders,
  onClose,
  onSave,
}) => {
  const [deployDirectories, setDeployDirectories] = useState<DeployDirectory[] | null>(project.deployDirectories?.length ? project.deployDirectories : null);
  const [activeTab, setActiveTab] = useState<TabType>('basic');
  const [name, setName] = useState(project.name);
  const [folderId, setFolderId] = useState(project.folderId ?? null);
  const [localPath, setLocalPath] = useState(project.localPath);
  const [serverId, setServerId] = useState(project.serverId);
  const [serverPath, setServerPath] = useState(project.serverPath);
  const [ignorePatternsText, setIgnorePatternsText] = useState(
    (project.ignorePatterns || []).join('\n')
  );
  const [postHookCommandsText, setPostHookCommandsText] = useState(
    (project.postHookCommands || []).join('\n')
  );

  const [isSaving, setIsSaving] = useState(false);
  const [isPickingLocal, setIsPickingLocal] = useState(false);
  const [isRemoteBrowserOpen, setIsRemoteBrowserOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const selectedServer = servers.find((s) => s.id === serverId);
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
    nameRef.current?.focus();
  }, []);

  const handlePickLocalDir = async () => {
    setIsPickingLocal(true);
    setErrorMsg('');
    try {
      const selected = await api.selectLocalDirectory();
      if (selected) {
        setLocalPath(selected);
      }
    } catch (err: any) {
      setErrorMsg(`拉取访达失败: ${err.message}`);
    } finally {
      setIsPickingLocal(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!name.trim()) {
      setActiveTab('basic');
      setErrorMsg('项目名称不能为空');
      return;
    }
    if (!localPath.trim()) {
      setActiveTab('basic');
      setErrorMsg('本地项目路径不能为空');
      return;
    }
    if (!serverId) {
      setActiveTab('basic');
      setErrorMsg('请选择关联的 SSH 服务器');
      return;
    }
    if (!serverPath.trim()) {
      setActiveTab('basic');
      setErrorMsg('远程服务器路径不能为空');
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
    setErrorMsg('');
    try {
      const ignorePatterns = ignorePatternsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const postHookCommands = postHookCommandsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await onSave({
        name: name.trim(),
        folderId,
        localPath: localPath.trim(),
        serverId,
        serverPath: serverPath.trim(),
        deployDirectories: directories,
        ignorePatterns,
        postHookCommands,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '保存项目失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isRemoteBrowserOpen && !isSaving) {
      onClose();
    }
  };

  const ignoreCount = ignorePatternsText.split('\n').filter((s) => s.trim()).length;
  const commandCount = postHookCommandsText.split('\n').filter((s) => s.trim()).length;

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-project-title"
        className="edit-project-dialog w-full max-w-[760px] h-[640px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl rounded-lg flex flex-col overflow-hidden"
      >
        {/* 顶部标题栏 */}
        <header className="px-6 pt-5 pb-3.5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="edit-project-title" className="text-base font-semibold text-foreground">
              编辑项目配置
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              修改本地工作目录与远程服务器目录的对应关联、文件排除规则及后置命令。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭编辑项目"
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
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-6 overflow-y-auto min-h-0 flex-1">
            {errorMsg && (
              <div
                role="alert"
                className="p-3 mb-4 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded-md text-xs"
              >
                {errorMsg}
              </div>
            )}

            {/* TAB 1: 基础连接 */}
            {activeTab === 'basic' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* 项目名称 */}
                  <div>
                    <label htmlFor="edit-project-name" className="project-field-label">
                      项目名称
                    </label>
                    <input
                      ref={nameRef}
                      id="edit-project-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="例如：my-awesome-app"
                      className="project-input w-full"
                      required
                    />
                  </div>

                  <ProjectFolderField folders={folders} value={folderId} onChange={setFolderId} />

                  {/* 目标服务器 */}
                  <div>
                    <label className="project-field-label">关联目标服务器</label>
                    <CustomSelect
                      options={serverOptions}
                      value={serverId}
                      label="目标服务器"
                      emptyText="暂无服务器，请先在设置中添加"
                      placeholder="选择目标服务器"
                      disabled={isSaving}
                      onChange={(val) => setServerId(val)}
                      className="project-server-select w-full"
                    />
                  </div>

                  {/* 本地目录 */}
                  <div>
                    <label htmlFor="edit-project-local-path" className="project-field-label">
                      本地工作目录
                    </label>
                    <div className="relative">
                      <input
                        id="edit-project-local-path"
                        type="text"
                        value={localPath}
                        onChange={(e) => setLocalPath(e.target.value)}
                        className="project-input project-path pr-10 w-full"
                        placeholder="/Users/username/workspace/project"
                        required
                      />
                      <button
                        type="button"
                        onClick={handlePickLocalDir}
                        disabled={isPickingLocal || isSaving}
                        className="absolute right-1 top-1 h-7 w-7 flex items-center justify-center rounded text-zinc-400 hover:text-foreground disabled:opacity-40"
                        title="拉起访达选择本地目录"
                      >
                        {isPickingLocal ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <FolderOpen className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 远程目录 */}
                  <div>
                    <label htmlFor="edit-project-remote-path" className="project-field-label">
                      远程部署目录
                    </label>
                    <div className="relative">
                      <input
                        id="edit-project-remote-path"
                        type="text"
                        value={serverPath}
                        onChange={(e) => setServerPath(e.target.value)}
                        className="project-input project-path pr-10 w-full"
                        placeholder="/var/www/html/project"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setIsRemoteBrowserOpen(true)}
                        disabled={!serverId || isSaving}
                        className="absolute right-1 top-1 h-7 w-7 flex items-center justify-center rounded text-zinc-400 hover:text-foreground disabled:opacity-40"
                        title="通过 SFTP 浏览选择远程目录"
                      >
                        <FolderSearch className="w-4 h-4" />
                      </button>
                    </div>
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
                  id="edit-project-ignore"
                  value={ignorePatternsText}
                  onChange={setIgnorePatternsText}
                  localPath={localPath}
                />
              </div>
            )}

            {/* TAB 3: 后置命令 */}
            {activeTab === 'commands' && (
              <PostHookCommandsEditor
                id="edit-project-post-hook"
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
                disabled={isSaving}
                className="project-action project-primary flex items-center gap-1.5"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSaving ? '正在保存...' : '保存修改'}</span>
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
          }}
          onClose={() => setIsRemoteBrowserOpen(false)}
        />
      )}
    </div>
  );
};
