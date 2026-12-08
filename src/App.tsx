import type { ProjectFolder } from '../shared/projectFolders';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Project, SshServer, DiffFile } from './types';
import { api } from './api/client';
import { Header } from './components/Header';
import { ProjectSidebar } from './components/ProjectSidebar';
import { FileExplorer, DeployProgressState } from './components/FileExplorer';
import { DiffViewer } from './components/DiffViewer';
import { TerminalDrawer } from './components/TerminalDrawer';
import { ServerTerminalWorkspace } from './components/ServerTerminalWorkspace';
import { AiChatDrawer } from './components/AiChatDrawer';
import { AddProjectModal } from './components/AddProjectModal';
import { EditProjectModal } from './components/EditProjectModal';
import { AddServerModal } from './components/AddServerModal';
import { EditServerModal } from './components/EditServerModal';
import { SettingsModal } from './components/SettingsModal';
import { IgnoreRulesModal } from './components/IgnoreRulesModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ToastContainer, toast } from './components/Toast';

// 左右拖拽分割条组件
const ColSplitter: React.FC<{ onMouseDown: (e: React.MouseEvent) => void }> = ({ onMouseDown }) => (
  <div
    onMouseDown={onMouseDown}
    className="w-[3px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-700 transition-colors cursor-col-resize shrink-0 z-10 select-none relative group"
    title="按住鼠标拖拽调整左右分栏宽度"
  >
    <div className="absolute inset-y-0 -left-1.5 -right-1.5 cursor-col-resize" />
  </div>
);

// 上下拖拽分割条组件 (用于终端高度调整)
const RowSplitter: React.FC<{ onMouseDown: (e: React.MouseEvent) => void }> = ({ onMouseDown }) => (
  <div
    onMouseDown={onMouseDown}
    className="h-[3px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-700 transition-colors cursor-row-resize shrink-0 z-30 select-none relative group"
    title="按住鼠标拖拽调整终端高度"
  >
    <div className="absolute -top-1.5 -bottom-1.5 inset-x-0 cursor-row-resize" />
  </div>
);

export function App() {
  // 核心真实数据状态
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectFolders, setProjectFolders] = useState<ProjectFolder[]>([]);
  const [servers, setServers] = useState<SshServer[]>([]);
  const [diffFiles, setDiffFiles] = useState<DiffFile[]>([]);
  const [allFiles, setAllFiles] = useState<{ path: string; isIgnored: boolean; size: string }[]>([]);

  // 分栏尺寸状态 (支持 LocalStorage 持久化)
  const [projectSidebarWidth, setProjectSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('deployer_sidebar_width');
    return saved ? Math.max(160, Math.min(450, parseInt(saved))) : 224;
  });

  const [isProjectSidebarCollapsed, setIsProjectSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('deployer_sidebar_collapsed') === 'true'; }
    catch { return false; }
  });

  useEffect(() => {
    try { localStorage.setItem('deployer_sidebar_collapsed', String(isProjectSidebarCollapsed)); }
    catch { /* Keep the toggle usable when browser storage is unavailable. */ }
  }, [isProjectSidebarCollapsed]);

  const [fileExplorerWidth, setFileExplorerWidth] = useState(() => {
    const saved = localStorage.getItem('deployer_explorer_width');
    return saved ? Math.max(220, Math.min(600, parseInt(saved))) : 320;
  });

  const [aiDrawerWidth, setAiDrawerWidth] = useState(() => {
    const saved = localStorage.getItem('deployer_ai_width');
    return saved ? Math.max(290, Math.min(800, parseInt(saved))) : 360;
  });

  const [aiLayoutMode, setAiLayoutMode] = useState<'overlay' | 'docked'>(() => {
    try {
      const saved = localStorage.getItem('deployer_ai_layout_mode');
      if (saved === 'docked' || saved === 'overlay') return saved;
    } catch {}
    return 'overlay';
  });

  const handleToggleAiLayoutMode = () => {
    const next = aiLayoutMode === 'overlay' ? 'docked' : 'overlay';
    setAiLayoutMode(next);
    try {
      localStorage.setItem('deployer_ai_layout_mode', next);
    } catch {}
  };

  const [terminalHeight, setTerminalHeight] = useState(() => {
    const saved = localStorage.getItem('deployer_terminal_height');
    return saved ? Math.max(120, Math.min(650, parseInt(saved))) : 256;
  });

  // 选中的活跃项目与文件
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [selectedFileIdsForDeploy, setSelectedFileIdsForDeploy] = useState<Set<string>>(new Set());

  // 当前比对文件的具体行级差异与格式化状态
  const [currentFileLines, setCurrentFileLines] = useState<any[]>([]);
  const [diffFormatMeta, setDiffFormatMeta] = useState<{ isFormatted?: boolean; rawLineCount?: number }>({});

  // 抽屉与弹窗状态
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [hasOpenedTerminal, setHasOpenedTerminal] = useState(false);
  const [hasOpenedAi, setHasOpenedAi] = useState(false);
  const [newProjectTarget, setNewProjectTarget] = useState<{ folderId: string | null } | null>(null);
  const [isAddServerOpen, setIsAddServerOpen] = useState(false);
  const [isIgnoreRulesOpen, setIsIgnoreRulesOpen] = useState(false);
  const [settingsEntry, setSettingsEntry] = useState<'projects' | 'ssh' | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [editingServer, setEditingServer] = useState<SshServer | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    danger?: boolean;
    isLoading?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [standaloneServerId, setStandaloneServerId] = useState('');
  const [openServerIds, setOpenServerIds] = useState<string[]>([]);
  const activeProjectId = useRef('');
  const scanVersion = useRef(0);

  // 运行/加载状态
  const [isScanning, setIsScanning] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployProgress, setDeployProgress] = useState<DeployProgressState | null>(null);

  // 1. 初始化从真实后端拉取服务器和项目
  const loadInitialData = useCallback(async () => {
    try {
      const [fetchedServers, fetchedProjects, fetchedFolders] = await Promise.all([
        api.getServers(),
        api.getProjects(),
        api.getProjectFolders(),
      ]);
      setServers(fetchedServers);
      setProjects(fetchedProjects);
      setProjectFolders(fetchedFolders);
    } catch (err: any) {
      console.error('加载初始化数据失败:', err);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const currentProject = projects.find((p) => p.id === selectedProjectId);
  const currentServer = servers.find((s) => s.id === currentProject?.serverId);

  // 项目列表展示数据：确保当前选中项目的 diffCount 与当前加载的 diffFiles.length 毫秒级强一致
  const displayProjects = useMemo(() => {
    return projects.map((p) => {
      if (p.id === selectedProjectId && !isScanning) {
        return { ...p, diffCount: diffFiles.length };
      }
      return p;
    });
  }, [projects, selectedProjectId, isScanning, diffFiles.length]);

  const openServers = openServerIds.flatMap(id => servers.filter(server => server.id === id));
  const standaloneServer = !currentProject
    ? openServers.find(server => server.id === standaloneServerId) ?? openServers[0]
    : undefined;
  const terminalVisible = isTerminalOpen && !!currentProject && !!currentServer;

  // 记录是否曾经打开过抽屉，确保点击收起时保持会话和后台连接不被销毁
  useEffect(() => {
    if (isAiOpen) setHasOpenedAi(true);
  }, [isAiOpen]);

  useEffect(() => {
    if (terminalVisible) setHasOpenedTerminal(true);
  }, [terminalVisible]);

  const selectProject = (projectId: string) => {
    if (activeProjectId.current === projectId) return;
    activeProjectId.current = projectId;
    scanVersion.current++;
    setSelectedProjectId(projectId);
    setIsTerminalOpen(false);
    setHasOpenedTerminal(false);
    setIsScanning(false);
    toast.dismiss('scan-diff');
    setDiffFiles([]);
    setAllFiles([]);
    setSelectedFileId('');
    setSelectedFileIdsForDeploy(new Set());
    setCurrentFileLines([]);
  };

  const openServerTerminal = (serverId: string) => {
    selectProject('');
    setStandaloneServerId(serverId);
    setOpenServerIds(ids => ids.includes(serverId) ? ids : [...ids, serverId]);
  };

  const closeServerTerminal = (serverId: string) => {
    setOpenServerIds(ids => ids.filter(id => id !== serverId));
  };

  const toggleTerminal = () => {
    if (currentServer) {
      if (terminalVisible) {
        // 打开终端时点击终端图标是收起 (保持后台运行)
        setIsTerminalOpen(false);
      } else {
        // 未打开或已收起时点击终端图标是展开/打开
        setHasOpenedTerminal(true);
        setIsTerminalOpen(true);
      }
    } else {
      setSettingsEntry('ssh');
    }
  };

  const handleCloseTerminal = () => {
    // 点击关闭按钮是彻底关闭终端会话
    setIsTerminalOpen(false);
    setHasOpenedTerminal(false);
  };

  // 2. 真实扫描当前项目的差异
  const handleScanDiff = useCallback(async (projId?: string, options?: { silent?: boolean }) => {
    const targetId = projId || selectedProjectId;
    if (!targetId) return;

    const isCurrent = targetId === activeProjectId.current;
    const version = isCurrent ? ++scanVersion.current : scanVersion.current;

    if (isCurrent) {
      setIsScanning(true);
    }

    if (!options?.silent) {
      toast.loading('正在比对本地与远端差异...', { id: 'scan-diff' });
    }

    try {
      const res = await api.scanDiff(targetId);

      // 同步更新项目列表中的差异数量
      setProjects((prev) =>
        prev.map((p) =>
          p.id === targetId ? { ...p, diffCount: res.diffFiles.length } : p
        )
      );

      // 如果扫描的是当前选中的项目，刷新当前视图
      if (isCurrent && version === scanVersion.current) {
        setDiffFiles(res.diffFiles);
        setAllFiles(res.allFiles);
        setSelectedFileIdsForDeploy(new Set(res.diffFiles.map((f) => f.id)));

        if (res.diffFiles.length > 0) {
          setSelectedFileId(res.diffFiles[0].id);
        } else {
          setSelectedFileId('');
          setCurrentFileLines([]);
        }
      }

      if (!options?.silent && (!isCurrent || version === scanVersion.current)) {
        const diffCount = res.diffFiles.length;
        toast.success(
          diffCount > 0 ? `扫描完成 · 发现 ${diffCount} 项差异` : '扫描完成 · 已是最新',
          { id: 'scan-diff' }
        );
      }
    } catch (err: any) {
      if (isCurrent && version === scanVersion.current) {
        setDiffFiles([]);
        setAllFiles([]);
        setSelectedFileIdsForDeploy(new Set());
        setSelectedFileId('');
        setCurrentFileLines([]);
      }
      if (!isCurrent || version === scanVersion.current) {
        toast.error(`差异比对失败: ${err.message}`, { id: 'scan-diff' });
      }
    } finally {
      if (isCurrent && version === scanVersion.current) {
        setIsScanning(false);
      }
    }
  }, [selectedProjectId]);

  useEffect(() => {
    if (currentProject) handleScanDiff();
  }, [currentProject?.id, handleScanDiff]);

  // 3. 真实拉取单个文件的行级 Diff（支持代码格式化切换）
  useEffect(() => {
    if (!selectedProjectId || !selectedFileId) {
      setCurrentFileLines([]);
      setDiffFormatMeta({});
      return;
    }

    let active = true;
    api.getFileDiff(selectedProjectId, selectedFileId, true)
      .then((res) => {
        if (active && activeProjectId.current === selectedProjectId) {
          setCurrentFileLines(res.lines);
          setDiffFormatMeta({ isFormatted: res.isFormatted, rawLineCount: res.rawLineCount });
        }
      })
      .catch((err) => {
        console.error('获取行级 diff 失败:', err);
      });
    return () => { active = false; };
  }, [selectedProjectId, selectedFileId]);

  // 执行部署核心流程
  const startDeploy = async (filePaths: string[], postHookCommand: string) => {
    setIsDeploying(true);
    setDeployProgress({
      active: true,
      current: 0,
      total: filePaths.length,
      percent: 0,
      currentFile: '连接服务器并预检目录...',
      speedMBs: '0',
    });
    toast.loading(`正在准备同步 ${filePaths.length} 个文件...`, { id: 'deploy' });

    try {
      const res = await api.deploy(
        selectedProjectId,
        filePaths,
        postHookCommand,
        (progress) => {
          if (progress.type === 'progress') {
            setDeployProgress({
              active: true,
              current: progress.current || 0,
              total: progress.total || filePaths.length,
              percent: progress.percent || 0,
              currentFile: progress.currentFile || '',
              speedMBs: progress.speedMBs || '0',
            });
            const speedText = Number(progress.speedMBs) > 0 ? ` · ${progress.speedMBs} MB/s` : '';
            toast.loading(
              `正在同步 (${progress.current}/${progress.total}) ${progress.percent}% · ${progress.currentFile}${speedText}`,
              { id: 'deploy' }
            );
          } else if (progress.type === 'hook') {
            setDeployProgress((prev) =>
              prev
                ? {
                    ...prev,
                    percent: 100,
                    isHookRunning: true,
                    currentFile: '正在执行后置命令...',
                  }
                : null
            );
            toast.loading(`正在执行后置命令: ${postHookCommand}...`, { id: 'deploy' });
          }
        }
      );

      const summaryParts = [`已上传 ${res.uploadedCount} 个文件`];
      if (res.deletedCount && res.deletedCount > 0) {
        summaryParts.push(`清理远端 ${res.deletedCount} 个文件`);
      }
      toast.success(
        `部署成功 · ${summaryParts.join('，')}${res.hookOutput ? `（${res.hookOutput}）` : ''}`,
        { id: 'deploy', duration: 4500 }
      );

      // 重新拉取项目列表及静默刷新差异
      await loadInitialData();
      await handleScanDiff(selectedProjectId, { silent: true });
    } catch (err: any) {
      toast.error(`部署失败: ${err.message}`, { id: 'deploy' });
    } finally {
      setIsDeploying(false);
      setDeployProgress(null);
    }
  };

  // 4. 一键部署入口（带本地删除二次确认安全检查）
  const handleDeploy = async (postHookCommand: string) => {
    if (!selectedProjectId) return;
    const filePaths = Array.from(selectedFileIdsForDeploy);
    if (filePaths.length === 0) return;

    // 检查所选文件中是否存在本地已删除文件 (status === 'D')
    const deletedFiles = filePaths.filter((filePath) => {
      const diff = diffFiles.find((d) => d.id === filePath);
      return diff?.status === 'D';
    });

    if (deletedFiles.length > 0) {
      setConfirmDialog({
        isOpen: true,
        title: '同步删除服务器文件确认',
        message: (
          <div className="space-y-2 text-left">
            <p className="text-zinc-300">
              检测到所选列表中包含 <span className="font-semibold text-rose-400">{deletedFiles.length} 个</span>本地已删除的文件：
            </p>
            <div className="max-h-36 overflow-y-auto p-2 bg-zinc-950/80 rounded border border-zinc-800 text-xs font-mono text-zinc-300 space-y-1">
              {deletedFiles.map((f) => (
                <div key={f} className="truncate text-rose-400">
                  - {f}
                </div>
              ))}
            </div>
            <p className="text-zinc-500 text-xs">
              确认后将从远程服务器上永久删除对应文件，此操作不可逆。是否继续部署？
            </p>
          </div>
        ),
        confirmText: '确认部署并删除',
        danger: true,
        onConfirm: async () => {
          setConfirmDialog(null);
          await startDeploy(filePaths, postHookCommand);
        },
      });
      return;
    }

    await startDeploy(filePaths, postHookCommand);
  };

  // 添加新项目
  const handleAddProject = async (newProjData: Omit<Project, 'id' | 'diffCount'>) => {
    try {
      const created = await api.createProject(newProjData);
      setProjects((prev) => [created, ...prev]);
      selectProject(created.id);
      toast.success(`项目 [${created.name}] 创建成功`);
    } catch (err: any) {
      throw err;
    }
  };

  // 项目与服务器右键菜单快捷操作
  const handleDeleteProject = (project: Project) => {
    setConfirmDialog({
      isOpen: true,
      title: '删除关联项目',
      message: (
        <>
          确定删除关联项目 <span className="font-semibold text-foreground">[{project.name}]</span> 吗？
          <span className="block mt-1 text-zinc-500">本地与服务器文件不会受到影响。</span>
        </>
      ),
      confirmText: '确定删除',
      danger: true,
      onConfirm: async () => {
        try {
          await api.deleteProject(project.id);
          toast.success(`项目 [${project.name}] 已成功删除`);
          await loadInitialData();
          if (selectedProjectId === project.id) {
            setSelectedProjectId('');
          }
        } catch (err: any) {
          toast.error(`删除失败: ${err.message}`);
          throw err;
        }
      },
    });
  };

  const handleDeleteServer = (server: SshServer) => {
    setConfirmDialog({
      isOpen: true,
      title: '删除 SSH 服务器',
      message: (
        <>
          确定删除该 SSH 服务器 <span className="font-semibold text-foreground">[{server.name}]</span> 吗？
          <span className="block mt-1 text-rose-500/90 dark:text-rose-400/90 font-medium">
            注意：已绑定此服务器的项目可能将无法正常部署。
          </span>
        </>
      ),
      confirmText: '确定删除',
      danger: true,
      onConfirm: async () => {
        try {
          await api.deleteServer(server.id);
          toast.success(`服务器 [${server.name}] 已成功删除`);
          await loadInitialData();
          if (standaloneServerId === server.id) {
            setStandaloneServerId('');
          }
        } catch (err: any) {
          toast.error(`删除失败: ${err.message}`);
          throw err;
        }
      },
    });
  };

  const handleTestServer = async (server: SshServer) => {
    const toastId = `test-server-${server.id}`;
    toast.loading(`正在测试连接 [${server.name}]...`, { id: toastId });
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
      if (res.success) {
        toast.success(`${server.name} · 连接成功 (${res.pingMs}ms)`, { id: toastId });
      } else {
        toast.error(`${server.name} · 连接失败: ${res.message || '请检查配置'}`, { id: toastId });
      }
    } catch (err: any) {
      toast.error(`${server.name} · 连接异常: ${err.message}`, { id: toastId });
    }
  };

  const handleRevealInFinder = async (path: string) => {
    try {
      const ok = await api.revealInFinder(path);
      if (ok) {
      } else {
        await navigator.clipboard.writeText(path);
        toast.success('已复制本地工作路径至剪贴板');
      }
    } catch {
      await navigator.clipboard.writeText(path);
      toast.success('已复制本地工作路径至剪贴板');
    }
  };

  const handleOpenProjectTerminal = (project: Project) => {
    selectProject(project.id);
    setHasOpenedTerminal(true);
    setIsTerminalOpen(true);
  };

  const handleDeployProject = async (projectId: string) => {
    selectProject(projectId);
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const cmd = target.postHookCommands?.[0] || '';
    await handleDeploy(cmd);
  };

  // 构造给 DiffViewer 的完整文件对象 (支持从差异文件列表或全部文件列表中选取)
  const activeDiffFile = diffFiles.find((f) => f.id === selectedFileId);
  const activeAllFile = allFiles.find((f) => f.path === selectedFileId);

  const diffFileWithLines: DiffFile | undefined = activeDiffFile
    ? {
        ...activeDiffFile,
        lines: currentFileLines,
        isFormatted: diffFormatMeta.isFormatted,
        rawLineCount: diffFormatMeta.rawLineCount,
      }
    : activeAllFile && !activeAllFile.path.endsWith('/')
    ? {
        id: activeAllFile.path,
        path: activeAllFile.path,
        status: activeAllFile.isIgnored ? 'M' : 'M',
        addedCount: 0,
        removedCount: 0,
        size: activeAllFile.size,
        lines: currentFileLines,
        isFormatted: diffFormatMeta.isFormatted,
        rawLineCount: diffFormatMeta.rawLineCount,
      }
    : undefined;

  // 1. 项目侧边栏拖拽调宽
  const handleSidebarMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = projectSidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const newW = Math.max(160, Math.min(450, startW + (moveEvent.clientX - startX)));
      setProjectSidebarWidth(newW);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      const finalW = Math.max(160, Math.min(450, startW + (upEvent.clientX - startX)));
      localStorage.setItem('deployer_sidebar_width', String(finalW));
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // 2. 文件列表栏拖拽调宽
  const handleExplorerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = fileExplorerWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const newW = Math.max(220, Math.min(600, startW + (moveEvent.clientX - startX)));
      setFileExplorerWidth(newW);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      const finalW = Math.max(220, Math.min(600, startW + (upEvent.clientX - startX)));
      localStorage.setItem('deployer_explorer_width', String(finalW));
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // 3. AI 抽屉栏拖拽调宽 (从左边缘拉伸)
  const handleAiDrawerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = aiDrawerWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const newW = Math.max(290, Math.min(800, startW + (startX - moveEvent.clientX)));
      setAiDrawerWidth(newW);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      const finalW = Math.max(290, Math.min(800, startW + (startX - upEvent.clientX)));
      localStorage.setItem('deployer_ai_width', String(finalW));
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // 4. 底部终端抽屉拖拽调高 (从上边缘拉伸)
  const handleTerminalMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = terminalHeight;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const newH = Math.max(120, Math.min(650, startH + (startY - moveEvent.clientY)));
      setTerminalHeight(newH);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      const finalH = Math.max(120, Math.min(650, startH + (startY - upEvent.clientY)));
      localStorage.setItem('deployer_terminal_height', String(finalH));
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-workspace text-foreground">
      <Header
        currentProject={currentProject}
        currentServer={currentServer}
        isTerminalOpen={terminalVisible}
        isAiOpen={isAiOpen}
        onToggleTerminal={toggleTerminal}
        onToggleAi={() => setIsAiOpen(!isAiOpen)}
        onOpenSettings={() => setSettingsEntry('projects')}
      />

      {/* 2. 主体工作台 (可拖拽自由调整各栏宽度) */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* 左栏：项目列表 */}
        <ProjectSidebar
          folders={projectFolders}
          onCreateFolder={async (parentId, name) => {
            const folder = await api.createProjectFolder(parentId, name);
            setProjectFolders(current => current.some(item => item.id === folder.id) ? current : [...current, folder]);
          }}
          onPlaceProject={async (id, placement) => {
            const projectIds = await api.placeProject(id, placement);
            const positions = new Map(projectIds.map((projectId, index) => [projectId, index]));
            setProjects(current => current.map(project => {
              const sortOrder = positions.get(project.id);
              return sortOrder === undefined ? project : { ...project, folderId: placement.folderId, sortOrder };
            }));
          }}
          onRenameFolder={async (id, name) => {
            const folder = await api.renameProjectFolder(id, name);
            setProjectFolders(current => current.map(item => item.id === id ? folder : item));
          }}
          onRenameProject={async (id, name) => {
            const updated = await api.updateProject(id, { name });
            setProjects(current => current.map(project => project.id === id ? { ...project, name: updated.name } : project));
          }}
          width={projectSidebarWidth}
          collapsed={isProjectSidebarCollapsed}
          onToggleCollapsed={() => setIsProjectSidebarCollapsed(collapsed => !collapsed)}
          projects={displayProjects}
          servers={servers}
          selectedProjectId={currentProject?.id ?? ''}
          selectedServerId={standaloneServer?.id ?? ''}
          onSelectProject={selectProject}
          onSelectServer={openServerTerminal}
          onManageServers={() => setSettingsEntry('ssh')}
          onOpenAddModal={(folderId = null) => setNewProjectTarget({ folderId })}
          onOpenAddServerModal={() => setIsAddServerOpen(true)}
          onEditProject={(proj) => setEditingProject(proj)}
          onDeleteProject={handleDeleteProject}
          onDeployProject={handleDeployProject}
          onScanProject={(id) => handleScanDiff(id)}
          onOpenProjectTerminal={handleOpenProjectTerminal}
          onRevealInFinder={handleRevealInFinder}
          onEditServer={(srv) => setEditingServer(srv)}
          onDeleteServer={handleDeleteServer}
          onTestServer={handleTestServer}
          onRefreshAll={loadInitialData}
        />

        {/* 侧边栏与中间栏拖拽分割线 */}
        {!isProjectSidebarCollapsed && <ColSplitter onMouseDown={handleSidebarMouseDown} />}

        {currentProject ? (
          <>
            {/* 中栏：文件列表 (差异文件 vs 全部文件) */}
            <FileExplorer
              width={fileExplorerWidth}
              currentProject={currentProject}
              diffFiles={diffFiles}
              allFiles={allFiles}
              selectedFileId={selectedFileId}
              selectedFileIdsForDeploy={selectedFileIdsForDeploy}
              onSelectDiffFile={setSelectedFileId}
              onToggleDeployCheck={(id) => {
                const next = new Set(selectedFileIdsForDeploy);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setSelectedFileIdsForDeploy(next);
              }}
              onToggleAllDeployCheck={(all) => {
                setSelectedFileIdsForDeploy(all ? new Set(diffFiles.map((f) => f.id)) : new Set());
              }}
              onViewIgnore={() => setIsIgnoreRulesOpen(true)}
              onDeploy={handleDeploy}
              onScanDiff={() => handleScanDiff()}
              isScanning={isScanning}
              isDeploying={isDeploying}
              deployProgress={deployProgress}
            />

            {/* 文件栏与代码对比栏拖拽分割线 */}
            <ColSplitter onMouseDown={handleExplorerMouseDown} />

            {/* 右栏：真实行级文件差异对比视窗 (内部双栏始终严格 1:1 保持一致) */}
            <DiffViewer
              file={diffFileWithLines}
              onAiExplain={() => {
                setHasOpenedAi(true);
                setIsAiOpen(true);
                window.dispatchEvent(
                  new CustomEvent('relay:ai-explain-diff', {
                    detail: { file: diffFileWithLines },
                  })
                );
              }}
              onAiSummarizeDoc={() => {
                setHasOpenedAi(true);
                setIsAiOpen(true);
                window.dispatchEvent(
                  new CustomEvent('relay:ai-summarize-doc', {
                    detail: { file: diffFileWithLines },
                  })
                );
              }}
            />
          </>
        ) : !standaloneServer && (
          <div className="flex flex-1 min-w-0 flex-col items-center justify-center gap-3 px-5 text-center">
            <h2 className="settings-section-title">工作区</h2>
            <p className="text-zinc-500">从左侧选择项目，或打开服务器终端。</p>
            {!projects.length && <button type="button" onClick={() => setNewProjectTarget({ folderId: null })}
              className="rounded border border-zinc-800 px-3 py-1.5">添加项目</button>}
          </div>
        )}

        {openServers.length > 0 && (
          <ServerTerminalWorkspace
            servers={openServers}
            activeServerId={standaloneServer?.id}
            onSelect={setStandaloneServerId}
            onClose={closeServerTerminal}
          />
        )}

        {/* 右侧抽屉：真实 AI 助手 (收起时保持会话不销毁) */}
        {hasOpenedAi && (
          <>
            {isAiOpen && aiLayoutMode === 'docked' && (
              <ColSplitter onMouseDown={handleAiDrawerMouseDown} />
            )}
            <div
              className={`h-full flex shrink-0 ${
                aiLayoutMode === 'overlay' ? 'absolute right-0 top-0 bottom-0 z-30' : ''
              }`}
              style={{ display: isAiOpen ? 'flex' : 'none' }}
            >
              {isAiOpen && aiLayoutMode === 'overlay' && (
                <div onMouseDown={handleAiDrawerMouseDown}
                  className="absolute -left-1 top-0 bottom-0 z-10 w-2 cursor-col-resize"
                  title="拖动调整 AI 助手宽度" />
              )}
              <AiChatDrawer
                width={aiDrawerWidth}
                layoutMode={aiLayoutMode}
                onToggleLayoutMode={handleToggleAiLayoutMode}
                currentProject={currentProject}
                currentServer={currentServer ?? standaloneServer}
                diffFiles={diffFiles}
                selectedFile={diffFileWithLines}
                onClose={() => setIsAiOpen(false)}
                onOpenTerminal={() => {
                  setHasOpenedTerminal(true);
                  setIsTerminalOpen(true);
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* 3. 底部抽屉：真实远程终端 (收起时保持后台连接与输出，再次展开接续会话) */}
      {hasOpenedTerminal && currentServer && (
        <>
          {terminalVisible && <RowSplitter onMouseDown={handleTerminalMouseDown} />}
          <div
            className="w-full shrink-0 flex flex-col"
            style={{ display: terminalVisible ? 'flex' : 'none' }}
          >
            <TerminalDrawer
              height={terminalHeight}
              server={currentServer}
              project={currentProject}
              visible={terminalVisible}
              onClose={handleCloseTerminal}
            />
          </div>
        </>
      )}

      {/* 4. 模态弹窗：新建项目关联向导 */}
      {newProjectTarget && (
        <AddProjectModal
          folders={projectFolders}
          initialFolderId={newProjectTarget.folderId}
          servers={servers}
          onClose={() => setNewProjectTarget(null)}
          onAddProject={handleAddProject}
        />
      )}

      {/* 5. 模态弹窗：系统设置 */}
      {settingsEntry && (
        <SettingsModal
          folders={projectFolders}
          initialTab={settingsEntry}
          servers={servers}
          projects={projects}
          onClose={() => setSettingsEntry(null)}
          onRefreshServers={loadInitialData}
          onRefreshProjects={async () => {
            await loadInitialData();
            if (activeProjectId.current) handleScanDiff(activeProjectId.current, { silent: true });
          }}
        />
      )}

      {/* 6. 模态弹窗：查看/编辑排除规则 */}
      {isIgnoreRulesOpen && currentProject && (
        <IgnoreRulesModal
          project={currentProject}
          onClose={() => setIsIgnoreRulesOpen(false)}
          onSave={async (patterns) => {
            await api.updateProject(currentProject.id, { ignorePatterns: patterns });
            await loadInitialData();
            handleScanDiff(currentProject.id);
          }}
        />
      )}

      {/* 7. 模态弹窗：新建服务器向导 */}
      {isAddServerOpen && (
        <AddServerModal
          onClose={() => setIsAddServerOpen(false)}
          onAddServer={async (serverData) => {
            await api.createServer(serverData);
            await loadInitialData();
            toast.success('已成功添加服务器');
          }}
        />
      )}

      {/* 8. 模态弹窗：编辑项目 */}
      {editingProject && (
        <EditProjectModal
          folders={projectFolders}
          project={editingProject}
          servers={servers}
          onClose={() => setEditingProject(null)}
          onSave={async (updatedData) => {
            await api.updateProject(editingProject.id, updatedData);
            await loadInitialData();
            setEditingProject(null);
            toast.success(`项目 [${editingProject.name}] 配置已更新`);
            if (currentProject?.id === editingProject.id) {
              handleScanDiff(editingProject.id);
            }
          }}
        />
      )}

      {/* 9. 模态弹窗：编辑服务器 */}
      {editingServer && (
        <EditServerModal
          server={editingServer}
          onClose={() => setEditingServer(null)}
          onSave={async (serverData) => {
            await api.updateServer(editingServer.id, serverData);
            await loadInitialData();
            setEditingServer(null);
            toast.success(`服务器 [${editingServer.name}] 配置已更新`);
          }}
        />
      )}

      {/* 10. 全局操作确认弹窗 */}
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

      {/* 全局统一 Toast 通知（扫描、上传、测试、操作反馈） */}
      <ToastContainer />
    </div>
  );
}

export default App;
