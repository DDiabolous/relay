import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Folder,
  ChevronRight,
  Ellipsis,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  Play,
  RefreshCw,
  Terminal,
  FolderOpen,
  Copy,
  Trash2,
  Sliders,
  Zap,
  FolderPlus,
} from 'lucide-react';
import { PROJECT_FOLDER_NAME_MAX_LENGTH, type ProjectFolder, type ProjectPlacement } from '../../shared/projectFolders';
import { SidebarNameEditor } from './SidebarNameEditor';
import { Project, SshServer } from '../types';
import { ContextMenu, ContextMenuItem } from './ContextMenu';
import { toast } from './Toast';

const projectDragType = 'application/x-relay-project';
const folderDropClass = 'bg-zinc-800 ring-1 ring-inset ring-[var(--control-focus)]';

const splitStorageKey = 'deployer_sidebar_project_share';
const clampSplit = (share: number) => Math.max(15, Math.min(85, share));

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

const ItemAvatar: React.FC<{ name: string; isSelected?: boolean }> = ({ name, isSelected }) => {
  const text = getAvatarText(name);
  return (
    <span
      aria-hidden="true"
      className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-semibold shrink-0 select-none border transition-colors ${
        isSelected
          ? 'bg-zinc-700/60 text-foreground border-zinc-700/60'
          : 'bg-zinc-800/60 text-zinc-400 border-zinc-700/50'
      }`}
    >
      {text}
    </span>
  );
};

const copyToClipboard = async (text: string, successMsg: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMsg);
  } catch {
    toast.error('复制失败，请检查剪贴板权限');
  }
};

type FolderEdit = { kind: 'create'; parentId: string | null } | { kind: 'rename'; folder: ProjectFolder };

interface ProjectSidebarProps {
  folders: ProjectFolder[];
  onCreateFolder: (parentId: string | null, name: string) => Promise<void>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onRenameProject: (id: string, name: string) => Promise<void>;
  onPlaceProject: (id: string, placement: ProjectPlacement) => Promise<void>;
  projects: Project[];
  servers: SshServer[];
  selectedProjectId: string;
  selectedServerId: string;
  onSelectServer: (id: string) => void;
  onManageServers?: () => void;
  onOpenAddServerModal?: () => void;
  width?: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectProject: (id: string) => void;
  onOpenAddModal: (folderId?: string | null) => void;
  // 桌面端/右键菜单专属操作
  onEditProject?: (project: Project) => void;
  onDeleteProject?: (project: Project) => void;
  onDeployProject?: (projectId: string) => void;
  onScanProject?: (projectId: string) => void;
  onOpenProjectTerminal?: (project: Project) => void;
  onRevealInFinder?: (localPath: string) => void;
  onEditServer?: (server: SshServer) => void;
  onDeleteServer?: (server: SshServer) => void;
  onTestServer?: (server: SshServer) => void;
  onRefreshAll?: () => void;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({
  folders,
  onCreateFolder,
  onRenameFolder,
  onRenameProject,
  onPlaceProject,
  projects,
  servers,
  selectedProjectId,
  selectedServerId,
  onSelectServer,
  onManageServers,
  onOpenAddServerModal,
  width,
  collapsed,
  onToggleCollapsed,
  onSelectProject,
  onOpenAddModal,
  onEditProject,
  onDeleteProject,
  onDeployProject,
  onScanProject,
  onOpenProjectTerminal,
  onRevealInFinder,
  onEditServer,
  onDeleteServer,
  onTestServer,
  onRefreshAll,
}) => {
  const [projectShare, setProjectShare] = useState(() => {
    try {
      const saved = localStorage.getItem(splitStorageKey);
      return saved && Number.isFinite(Number(saved)) ? clampSplit(Number(saved)) : 50;
    } catch {
      return 50;
    }
  });
  const [renamingProjectId, setRenamingProjectId] = useState<string>();
  const [folderEdit, setFolderEdit] = useState<FolderEdit | null>(null);
  const [closedFolders, setClosedFolders] = useState<Set<string>>(() => new Set());

  const [draggedProjectId, setDraggedProjectId] = useState<string>();
  const [dropPlacement, setDropPlacement] = useState<ProjectPlacement>();
  const [placingProject, setPlacingProject] = useState(false);

  const drag = useRef<{ startY: number; startShare: number; height: number } | null>(null);

  // 右键上下文菜单状态
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    title?: string;
    position: { x: number; y: number } | null;
    items: ContextMenuItem[];
  }>({
    isOpen: false,
    position: null,
    items: [],
  });

  useEffect(() => {
    try { localStorage.setItem(splitStorageKey, String(projectShare)); } catch {}
  }, [projectShare]);

  // 项目项右键菜单处理
  const handleProjectContextMenu = (e: React.MouseEvent, proj: Project) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectProject(proj.id);

    const srv = servers.find((s) => s.id === proj.serverId);

    const items: ContextMenuItem[] = [
      {
        id: 'deploy',
        label: '立即部署',
        icon: Play,
        shortcut: '⌘D',
        onClick: () => onDeployProject?.(proj.id),
      },
      {
        id: 'scan',
        label: '刷新差异',
        icon: RefreshCw,
        shortcut: '⌘R',
        onClick: () => onScanProject?.(proj.id),
      },
      {
        id: 'edit',
        label: '编辑配置...',
        icon: Sliders,
        shortcut: '⌘E',
        onClick: () => onEditProject?.(proj),
      },
      {
        id: 'rename-project',
        label: '重命名',
        icon: Pencil,
        onClick: () => {
          if (collapsed) onToggleCollapsed();
          setClosedFolders(current => {
            const next = new Set(current);
            let folder = folders.find(folder => folder.id === proj.folderId);
            while (folder) {
              next.delete(folder.id);
              const parentId = folder.parentId;
              folder = folders.find(folder => folder.id === parentId);
            }
            return next;
          });
          setRenamingProjectId(proj.id);
        },
      },
      { divider: true, label: '' },
      {
        id: 'terminal',
        label: '在终端中打开远程目录',
        icon: Terminal,
        disabled: !srv,
        onClick: () => onOpenProjectTerminal?.(proj),
      },
      {
        id: 'reveal-finder',
        label: '在访达 (Finder) 中显示',
        icon: FolderOpen,
        shortcut: '⌘O',
        onClick: () => onRevealInFinder?.(proj.localPath),
      },
      {
        id: 'copy-local-path',
        label: '复制本地工作路径',
        icon: Copy,
        onClick: () => copyToClipboard(proj.localPath, '已复制本地路径至剪贴板'),
      },
      {
        id: 'copy-remote-path',
        label: '复制远程部署路径',
        icon: Copy,
        onClick: () => copyToClipboard(proj.serverPath, '已复制远程部署路径至剪贴板'),
      },
      { divider: true, label: '' },
      {
        id: 'delete',
        label: '删除关联项目...',
        icon: Trash2,
        danger: true,
        shortcut: '⌫',
        onClick: () => onDeleteProject?.(proj),
      },
    ];

    setContextMenu({
      isOpen: true,
      title: proj.name,
      position: { x: e.clientX, y: e.clientY },
      items,
    });
  };

  // 服务器项右键菜单处理
  const handleServerContextMenu = (e: React.MouseEvent, server: SshServer) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectServer(server.id);

    const items: ContextMenuItem[] = [
      {
        id: 'connect',
        label: '连接 SSH 终端',
        icon: Terminal,
        onClick: () => onSelectServer(server.id),
      },
      {
        id: 'test',
        label: '测试连接',
        icon: Zap,
        onClick: () => onTestServer?.(server),
      },
      {
        id: 'edit',
        label: '编辑服务器配置...',
        icon: Sliders,
        onClick: () => onEditServer?.(server),
      },
      {
        id: 'copy-addr',
        label: '复制连接地址',
        icon: Copy,
        onClick: () =>
          copyToClipboard(
            `${server.username}@${server.host}:${server.port}`,
            '已复制服务器连接地址至剪贴板'
          ),
      },
      { divider: true, label: '' },
      {
        id: 'delete',
        label: '删除服务器...',
        icon: Trash2,
        danger: true,
        onClick: () => onDeleteServer?.(server),
      },
    ];

    setContextMenu({
      isOpen: true,
      title: server.name,
      position: { x: e.clientX, y: e.clientY },
      items,
    });
  };

  // 空白区域右键菜单处理
  const handleBlankContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();

    const items: ContextMenuItem[] = [
      {
        id: 'add-proj',
        label: '新建项目关联...',
        icon: FolderPlus,
        onClick: () => onOpenAddModal(),
      },
      {
        id: 'add-srv',
        label: '添加 SSH 服务器...',
        icon: Server,
        onClick: onOpenAddServerModal || onManageServers,
      },
      { divider: true, label: '' },
      {
        id: 'refresh-all',
        label: '刷新全部状态',
        icon: RefreshCw,
        onClick: onRefreshAll,
      },
    ];

    setContextMenu({
      isOpen: true,
      title: '快捷操作',
      position: { x: e.clientX, y: e.clientY },
      items,
    });
  };

  const folderIds = new Set(folders.map(folder => folder.id));
  const childrenByParent = new Map<string | null, ProjectFolder[]>();
  const projectsByFolder = new Map<string | null, Project[]>();
  for (const folder of folders) {
    const siblings = childrenByParent.get(folder.parentId) ?? [];
    siblings.push(folder);
    childrenByParent.set(folder.parentId, siblings);
  }
  for (const project of projects) {
    const folderId = project.folderId && folderIds.has(project.folderId) ? project.folderId : null;
    const members = projectsByFolder.get(folderId) ?? [];
    members.push(project);
    projectsByFolder.set(folderId, members);
  }

  for (const members of projectsByFolder.values()) {
    members.sort((a, b) => (a.sortOrder ?? -1) - (b.sortOrder ?? -1));
  }

  function projectsInTreeOrder(parentId: string | null): Project[] {
    const nested = (childrenByParent.get(parentId) ?? []).flatMap(folder => projectsInTreeOrder(folder.id));
    return [...nested, ...(projectsByFolder.get(parentId) ?? [])];
  }

  const projectCounts = new Map<string, number>();
  function countProjects(folderId: string): number {
    const directCount = projectsByFolder.get(folderId)?.length ?? 0;
    const count = (childrenByParent.get(folderId) ?? []).reduce(
      (total, child) => total + countProjects(child.id),
      directCount,
    );
    projectCounts.set(folderId, count);
    return count;
  }
  for (const folder of childrenByParent.get(null) ?? []) countProjects(folder.id);

  const setFolderClosed = (id: string, closed: boolean) => {
    setClosedFolders(current => {
      const next = new Set(current);
      if (closed) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const hoveredFolder = dropPlacement && !dropPlacement.relativeTo ? dropPlacement.folderId : null;
  useEffect(() => {
    if (!hoveredFolder || !closedFolders.has(hoveredFolder)) return;
    const timer = window.setTimeout(() => {
      setClosedFolders(current => {
        const next = new Set(current);
        next.delete(hoveredFolder);
        return next;
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [hoveredFolder, closedFolders]);

  const clearProjectDrag = () => {
    setDraggedProjectId(undefined);
    setDropPlacement(undefined);
  };

  const trackDrop = (event: React.DragEvent<HTMLElement>, placement: ProjectPlacement) => {
    if (!draggedProjectId || !event.dataTransfer.types.includes(projectDragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropPlacement(current => (
      current?.folderId === placement.folderId &&
      current.relativeTo?.projectId === placement.relativeTo?.projectId &&
      current.relativeTo?.side === placement.relativeTo?.side ? current : placement
    ));
  };

  const leaveDropTarget = (event: React.DragEvent<HTMLElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setDropPlacement(undefined);
  };

  const dropProject = async (event: React.DragEvent<HTMLElement>, placement: ProjectPlacement) => {
    const projectId = event.dataTransfer.getData(projectDragType);
    if (!projectId || projectId !== draggedProjectId || placingProject) return;
    event.preventDefault();
    clearProjectDrag();
    setPlacingProject(true);
    try {
      await onPlaceProject(projectId, placement);
      if (placement.folderId !== null) setFolderClosed(placement.folderId, false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '移动项目失败');
    } finally {
      setPlacingProject(false);
    }
  };

  const getProjectPlacement = (event: React.DragEvent<HTMLButtonElement>, project: Project): ProjectPlacement => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      folderId: project.folderId ?? null,
      relativeTo: { projectId: project.id, side: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' },
    };
  };

  const openFolderMenu = (event: React.MouseEvent, folder: ProjectFolder) => {
    event.preventDefault();
    event.stopPropagation();
    const anchor = event.currentTarget.getBoundingClientRect();
    setContextMenu({
      isOpen: true,
      title: folder.name,
      position: event.type === 'contextmenu'
        ? { x: event.clientX, y: event.clientY }
        : { x: anchor.right, y: anchor.bottom },
      items: [
        {
          label: '新建子目录',
          icon: FolderPlus,
          onClick: () => {
            setFolderClosed(folder.id, false);
            setFolderEdit({ kind: 'create', parentId: folder.id });
          },
        },
        {
          label: '重命名目录',
          icon: Pencil,
          onClick: () => setFolderEdit({ kind: 'rename', folder }),
        },
        {
          label: '在此目录添加项目',
          icon: Plus,
          onClick: () => {
            setFolderClosed(folder.id, false);
            onOpenAddModal(folder.id);
          },
        },
      ],
    });
  };

  const renderProject = (proj: Project, depth = 0) => {
    const isSelected = proj.id === selectedProjectId;
    const srv = servers.find((s) => s.id === proj.serverId);
    const serverName = srv?.name || (proj.serverId ? '未知服务器' : '未绑定');

    if (collapsed) {
      return (
        <button
          key={proj.id}
          type="button"
          onClick={() => onSelectProject(proj.id)}
          onContextMenu={(e) => handleProjectContextMenu(e, proj)}
          aria-label={proj.name}
          aria-current={isSelected ? 'page' : undefined}
          title={`${proj.name}\n${serverName}: ${proj.serverPath}`}
          className={`w-full flex justify-center py-2 rounded ${isSelected ? 'bg-zinc-800 text-foreground' : 'text-zinc-400 hover:text-foreground'}`}
        >
          <span aria-hidden="true" className="text-[10px] font-semibold">
            {getAvatarText(proj.name)}
          </span>
        </button>
      );
    }

    if (renamingProjectId === proj.id) {
      const close = () => setRenamingProjectId(current => current === proj.id ? undefined : current);
      return (
        <SidebarNameEditor
          initialName={proj.name}
          label="项目名称"
          nameType="项目"
          onCancel={close}
          onSave={async name => {
            if (name !== proj.name) await onRenameProject(proj.id, name);
            close();
          }}
        />
      );
    }

    const dropSide = dropPlacement?.relativeTo?.projectId === proj.id ? dropPlacement.relativeTo.side : undefined;

    return (
      <button
        type="button"
        key={proj.id}
        onClick={() => onSelectProject(proj.id)}
        onContextMenu={(e) => handleProjectContextMenu(e, proj)}
        aria-label={proj.name}
        draggable={!placingProject}
        onDragStart={event => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(projectDragType, proj.id);
          setDraggedProjectId(proj.id);
        }}
        onDragEnd={clearProjectDrag}
        onDragOver={event => {
          if (draggedProjectId !== proj.id) trackDrop(event, getProjectPlacement(event, proj));
        }}
        onDragLeave={leaveDropTarget}
        onDrop={event => {
          if (draggedProjectId !== proj.id) void dropProject(event, getProjectPlacement(event, proj));
        }}
        aria-describedby={`project-server-${proj.id}`}
        aria-current={isSelected ? 'page' : undefined}
        title={`${proj.name}\n${serverName}: ${proj.serverPath}`}
        className={`relative flex min-h-[30px] w-full items-center gap-1 rounded pr-1.5 text-left transition-colors ${
          isSelected
            ? 'bg-zinc-800 text-foreground'
            : 'bg-transparent text-zinc-400 hover:text-foreground'
        }`}
      >
        {dropSide && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded bg-[var(--control-focus)] ${dropSide === 'before' ? 'top-0' : 'bottom-0'}`}
          />
        )}
        <span aria-hidden="true" className="w-3.5 shrink-0" />
        <span aria-hidden="true" className="flex w-5 shrink-0 justify-center">
          <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-foreground' : 'bg-zinc-400'}`} />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={`min-w-0 truncate font-medium ${isSelected ? 'text-foreground font-semibold' : 'text-zinc-300'}`}>
            {proj.name}
          </span>
          <span
            id={`project-server-${proj.id}`}
            title={serverName}
            className="max-w-[42%] shrink-0 truncate rounded-full border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] leading-3 text-zinc-400"
          >
            {serverName}
          </span>
        </span>
        {proj.diffCount > 0 ? (
          <span className="shrink-0 font-mono text-[10px] text-zinc-300 border border-zinc-800 px-1 rounded">
            {proj.diffCount} 差异
          </span>
        ) : (
          <span className={depth > 0 && (width ?? 224) < 260 ? 'sr-only' : 'shrink-0 font-mono text-[10px] text-zinc-600'}>
            已最新
          </span>
        )}
      </button>
    );
  };

  const renderFolderEditor = (edit: FolderEdit) => (
    <SidebarNameEditor
      key={edit.kind === 'create' ? `create-${edit.parentId}` : `rename-${edit.folder.id}`}
      initialName={edit.kind === 'rename' ? edit.folder.name : ''}
      label={edit.kind === 'rename' ? '重命名目录' : '新建目录名称'}
      nameType="目录"
      maxLength={PROJECT_FOLDER_NAME_MAX_LENGTH}
      onCancel={() => setFolderEdit(current => current === edit ? null : current)}
      onSave={async name => {
        if (edit.kind === 'create') await onCreateFolder(edit.parentId, name);
        else await onRenameFolder(edit.folder.id, name);
        setFolderEdit(current => current === edit ? null : current);
      }}
    />
  );

  const renderFolderContents = (parentId: string | null, depth = 0): React.ReactNode => (
    <ul className={`project-tree-level ${depth > 0 ? 'project-tree-level-nested' : ''}`}>
      {folderEdit?.kind === 'create' && folderEdit.parentId === parentId && (
        <li>{renderFolderEditor(folderEdit)}</li>
      )}
      {(childrenByParent.get(parentId) ?? []).map(folder => {
        const isOpen = !closedFolders.has(folder.id);
        const projectCount = projectCounts.get(folder.id) ?? 0;
        const FolderIcon = isOpen ? FolderOpen : Folder;
        return (
          <li key={folder.id}>
            {folderEdit?.kind === 'rename' && folderEdit.folder.id === folder.id ? renderFolderEditor(folderEdit) : (
              <div
                className={`group/folder flex items-center rounded text-xs text-zinc-400 hover:text-foreground ${hoveredFolder === folder.id ? folderDropClass : ''}`}
                onDragOver={event => trackDrop(event, { folderId: folder.id })}
                onDragLeave={leaveDropTarget}
                onDrop={event => void dropProject(event, { folderId: folder.id })}
                onContextMenu={event => openFolderMenu(event, folder)}
              >
                <button
                  type="button"
                  title={folder.name}
                  aria-label={folder.name}
                  aria-expanded={isOpen}
                  onClick={() => setFolderClosed(folder.id, isOpen)}
                  className="flex min-h-[30px] min-w-0 flex-1 items-center gap-1 rounded pr-1 text-left font-semibold hover:!bg-transparent"
                >
                  <span aria-hidden="true" className="flex w-3.5 shrink-0 justify-center">
                    <ChevronRight className={`h-3 w-3 ${isOpen ? 'rotate-90' : ''}`} />
                  </span>
                  <span aria-hidden="true" className="flex w-5 shrink-0 justify-center">
                    <FolderIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                  {!isOpen && projectCount > 0 && (
                    <span title={`包含 ${projectCount} 个项目`} className="shrink-0 text-[10px] font-normal tabular-nums text-zinc-500">
                      {projectCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`${folder.name}的目录操作`}
                  title="目录操作"
                  onClick={event => openFolderMenu(event, folder)}
                  className="mr-1 shrink-0 rounded p-1 opacity-0 hover:bg-zinc-700 focus-visible:opacity-100 group-hover/folder:opacity-100 group-focus-within/folder:opacity-100"
                >
                  <Ellipsis aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {isOpen && renderFolderContents(folder.id, depth + 1)}
          </li>
        );
      })}
      {(projectsByFolder.get(parentId) ?? []).map(project => (
        <li key={project.id} className={renamingProjectId === project.id ? undefined : 'project-tree-project'}>
          {renderProject(project, depth)}
        </li>
      ))}
    </ul>
  );

  return (
    <aside
      style={{ width: collapsed ? 48 : width }}
      aria-label="项目和服务器侧边栏"
      className="project-sidebar border-r border-zinc-800 flex flex-col shrink-0 bg-sidebar"
    >
      <section aria-label="项目" style={{ flexGrow: projectShare }} className="basis-0 min-h-9 flex flex-col">
        <div className={`h-9 shrink-0 border-b border-zinc-800 flex items-center gap-1 font-semibold ${collapsed ? 'justify-center' : 'px-2'}`}>
          {!collapsed && (
            <span
              title={draggedProjectId ? '拖到这里移至项目列表根目录' : undefined}
              className={`flex min-w-0 flex-1 items-center gap-1.5 rounded py-1 text-zinc-200 ${dropPlacement?.folderId === null && !dropPlacement.relativeTo ? folderDropClass : ''}`}
              onDragOver={event => trackDrop(event, { folderId: null })}
              onDragLeave={leaveDropTarget}
              onDrop={event => void dropProject(event, { folderId: null })}
            >
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              <span className="truncate">项目列表</span>
            </span>
          )}
          {!collapsed && (
            <button type="button" onClick={() => setFolderEdit({ kind: 'create', parentId: null })}
              aria-label="新建项目目录" title="新建项目目录"
              className="p-1 rounded text-zinc-400 hover:text-foreground shrink-0">
              <FolderPlus aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={() => onOpenAddModal()}
            aria-label="添加新项目关联" title="添加项目"
            className="p-1 rounded text-zinc-400 hover:text-foreground shrink-0">
            {collapsed ? <Folder className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div
          id="project-sidebar-projects"
          aria-label="项目列表"
          className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1"
          onContextMenu={handleBlankContextMenu}
        >
          {!collapsed && !projects.length && !folders.length && !folderEdit && (
            <p className="px-2 py-2 text-zinc-500">暂无项目</p>
          )}
          {collapsed ? projectsInTreeOrder(null).map(project => renderProject(project)) : renderFolderContents(null)}
        </div>
      </section>

      <div role="separator" aria-label="调整项目栏和服务器栏大小" aria-orientation="horizontal"
        aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(projectShare)}
        aria-controls="project-sidebar-projects project-sidebar-servers" tabIndex={0}
        title="拖动调整项目栏和服务器栏大小"
        className="relative z-10 h-[3px] shrink-0 touch-none cursor-row-resize select-none bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-700 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--control-focus)]"
        onPointerDown={event => {
          if (event.button !== 0) return;
          const handle = event.currentTarget;
          const height = (handle.previousElementSibling?.clientHeight ?? 0) + (handle.nextElementSibling?.clientHeight ?? 0);
          if (!height) return;
          drag.current = { startY: event.clientY, startShare: projectShare, height };
          handle.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const { startY, startShare, height } = drag.current;
          setProjectShare(clampSplit(startShare + (event.clientY - startY) / height * 100));
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          setProjectShare(share => clampSplit(share + (event.key === 'ArrowDown' ? 5 : -5)));
        }}>
        <span className="absolute inset-x-0 -top-1.5 -bottom-1.5" aria-hidden="true" />
      </div>

      <section id="project-sidebar-servers" aria-label="服务器列表" style={{ flexGrow: 100 - projectShare }}
        className="basis-0 min-h-9 flex flex-col">
        <div className={`h-9 shrink-0 flex items-center gap-1 border-b border-zinc-800 ${collapsed ? 'justify-center' : 'px-2'}`}>
          {!collapsed && <span className="flex items-center gap-1.5 flex-1 font-semibold text-zinc-200">
            <Server className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />服务器列表
          </span>}
          <button type="button" onClick={onOpenAddServerModal || onManageServers} aria-label="添加服务器" title="添加服务器"
            className="p-1 rounded text-zinc-400 hover:text-foreground">
            {collapsed ? <Server className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div
          className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1"
          onContextMenu={handleBlankContextMenu}
        >
          {!collapsed && servers.length === 0 && <p className="px-2 py-2 text-zinc-500">暂无服务器</p>}
          {servers.map(server => {
            const isSelected = server.id === selectedServerId;
            return (
              <button
                key={server.id}
                type="button"
                onClick={() => onSelectServer(server.id)}
                onContextMenu={(e) => handleServerContextMenu(e, server)}
                aria-label={`打开服务器 ${server.name}`}
                aria-current={isSelected ? 'page' : undefined}
                title={`${server.name} · ${server.username}@${server.host}:${server.port}`}
                className={`w-full flex items-center gap-2 rounded px-2 py-2 text-left ${collapsed ? 'justify-center' : ''} ${isSelected ? 'bg-zinc-800 text-foreground' : 'text-zinc-400 hover:text-foreground'}`}
              >
                <ItemAvatar name={server.name} isSelected={isSelected} />
                {!collapsed && <span className="truncate flex-1 font-medium">{server.name}</span>}
              </button>
            );
          })}
        </div>
      </section>
      <div className="h-9 shrink-0 border-t border-zinc-800 flex items-center">
        <button type="button" onClick={onToggleCollapsed}
          aria-label={collapsed ? '展开项目侧边栏' : '收起项目侧边栏'}
          title={collapsed ? '展开项目侧边栏' : '收起项目侧边栏'}
          aria-expanded={!collapsed} aria-controls="project-sidebar-projects project-sidebar-servers"
          className={`w-full h-full flex items-center text-zinc-400 hover:text-foreground transition-colors ${collapsed ? 'justify-center' : 'justify-end pr-3'}`}>
          {collapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* 右键上下文菜单浮层 */}
      <ContextMenu
        isOpen={contextMenu.isOpen}
        title={contextMenu.title}
        position={contextMenu.position}
        items={contextMenu.items}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false }))}
      />
    </aside>
  );
};
