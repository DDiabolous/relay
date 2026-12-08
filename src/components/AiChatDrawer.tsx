import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Bot,
  User,
  Loader2,
  RotateCcw,
  Copy,
  Check,
  ArrowUp,
  Square,
  Plus,
  Terminal,
  FileText,
  ShieldAlert,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Layers,
} from 'lucide-react';
import { marked } from 'marked';
import { AiMessage, Project, SshServer, AiProvider, AiConfigData, DiffFile } from '../types';
import { api } from '../api/client';
import { toast } from './Toast';
import { CustomSelect, SelectOption } from './CustomSelect';

interface AttachedFileItem {
  name: string;
  size: number;
  content: string;
}

interface AiChatDrawerProps {
  currentProject?: Project;
  currentServer?: SshServer;
  diffFiles?: DiffFile[];
  selectedFile?: DiffFile;
  width?: number;
  layoutMode?: 'overlay' | 'docked';
  onToggleLayoutMode?: () => void;
  onClose: () => void;
  onOpenTerminal?: () => void;
}

// 智能代码块渲染组件（支持一键复制代码与一键发送到真实 SSH 终端执行）
const CodeBlock: React.FC<{
  code: string;
  language?: string;
  onRunInTerminal?: (cmd: string) => void;
}> = ({ code, language, onRunInTerminal }) => {
  const [copied, setCopied] = useState(false);
  const langLower = (language || '').toLowerCase();
  const isShellCommand =
    !language ||
    ['sh', 'bash', 'shell', 'zsh', 'terminal', 'cmd'].includes(langLower) ||
    code.trim().startsWith('pm2') ||
    code.trim().startsWith('docker') ||
    code.trim().startsWith('nginx') ||
    code.trim().startsWith('systemctl') ||
    code.trim().startsWith('lsof') ||
    code.trim().startsWith('netstat') ||
    code.trim().startsWith('curl') ||
    code.trim().startsWith('cat ') ||
    code.trim().startsWith('cd ') ||
    code.trim().startsWith('tail ');

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRun = () => {
    if (onRunInTerminal) {
      onRunInTerminal(code);
    }
  };

  return (
    <div className="my-2.5 rounded-lg border border-zinc-800 bg-zinc-950 overflow-hidden font-mono text-xs shadow-sm">
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-zinc-400 text-[11px]">
        <span className="font-sans font-medium text-zinc-400">
          {language || 'shell / 终端命令'}
        </span>
        <div className="flex items-center gap-1.5">
          {isShellCommand && (
            <button
              type="button"
              onClick={handleRun}
              className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 transition-colors py-0.5 px-2 rounded hover:bg-emerald-950/40 border border-emerald-800/50 cursor-pointer"
              title="直接发送到当前 SSH 终端执行"
            >
              <Terminal className="w-3 h-3" />
              <span>在终端执行</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 transition-colors py-0.5 px-1.5 rounded hover:bg-zinc-800 cursor-pointer"
            title="复制代码"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
      <div className="p-3 overflow-x-auto text-zinc-200 whitespace-pre">
        <code>{code}</code>
      </div>
    </div>
  );
};

// 思考过程卡片组件（支持折叠/展开与思考中动态动画）
const ThinkingBlock: React.FC<{
  thinking: string;
  isRunning?: boolean;
}> = ({ thinking, isRunning }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 overflow-hidden text-xs my-1.5 transition-all">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-2.5 py-1.5 flex items-center justify-between text-zinc-400 hover:text-foreground hover:bg-zinc-900/70 transition-colors text-left font-sans cursor-pointer select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shrink-0" />
          )}
          <span className="font-medium text-[11px] truncate">
            {isRunning ? '思考中...' : '已深度思考'}
          </span>
          {!isRunning && (
            <span className="text-[10px] text-zinc-400 font-mono">
              （{thinking.length} 字）
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-[10px] text-zinc-400 font-mono shrink-0">
          <span>{isExpanded ? '收起' : '展开'}</span>
          {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </div>
      </button>
      {(isExpanded || isRunning) && (
        <div className="px-3 py-2 border-t border-zinc-800/80 text-zinc-400 font-mono text-[11px] leading-relaxed max-h-56 overflow-y-auto whitespace-pre-wrap select-text bg-toolbar">
          {thinking}
        </div>
      )}
    </div>
  );
};

// Markdown 正文渲染组件
const MarkdownMessage: React.FC<{
  content: string;
  onRunInTerminal?: (cmd: string) => void;
}> = ({ content, onRunInTerminal }) => {
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[13px] leading-relaxed break-words font-sans text-foreground min-w-0 [overflow-wrap:anywhere] pr-0.5">
      {parts.map((part, index) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const lines = part.slice(3, -3).trimStart().split('\n');
          const firstLine = lines[0].trim();
          const hasLang = /^[a-zA-Z0-9_-]+$/.test(firstLine);
          const lang = hasLang ? firstLine : '';
          const code = (hasLang ? lines.slice(1) : lines).join('\n').replace(/\n$/, '');

          return <CodeBlock key={index} code={code} language={lang} onRunInTerminal={onRunInTerminal} />;
        }

        if (!part.trim()) return null;

        const html = marked.parse(part, { async: false }) as string;

        return (
          <div
            key={index}
            className="ai-markdown-content"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </div>
  );
};

// 提取思考过程与正文内容
function parseThinkingAndContent(
  rawContent: string,
  isStreaming: boolean
): { thinking?: string; content: string; isThinkingStillRunning: boolean } {
  if (!rawContent) return { content: '', isThinkingStillRunning: false };

  const thinkStart = rawContent.indexOf('<think>');
  if (thinkStart !== -1) {
    const thinkEnd = rawContent.indexOf('</think>');
    if (thinkEnd !== -1) {
      const thinking = rawContent.slice(thinkStart + 7, thinkEnd).trim();
      const content = (rawContent.slice(0, thinkStart) + rawContent.slice(thinkEnd + 8)).trim();
      return { thinking, content, isThinkingStillRunning: false };
    } else {
      const thinking = rawContent.slice(thinkStart + 7).trim();
      const content = rawContent.slice(0, thinkStart).trim();
      return { thinking, content, isThinkingStillRunning: isStreaming };
    }
  }

  return { content: rawContent, isThinkingStillRunning: false };
}

export const AiChatDrawer: React.FC<AiChatDrawerProps> = ({
  currentProject,
  currentServer,
  diffFiles = [],
  selectedFile,
  width,
  layoutMode = 'overlay',
  onToggleLayoutMode,
  onClose,
  onOpenTerminal,
}) => {
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<string>('deepseek-chat');

  // 深度思考开关 (持久化保存)
  const [enableThinking, setEnableThinking] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('relay_ai_deep_thinking');
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  // 上传文件附件列表
  const [attachedFiles, setAttachedFiles] = useState<AttachedFileItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<AiMessage[]>([
    {
      id: 'm-init',
      role: 'assistant',
      content: `你好！我是 Relay 部署与运维智能助手。我可以协助你总结项目改动与完整文档、排查配置风险、生成运维命令并一键在终端执行。`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'done',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    try {
      localStorage.removeItem('deployer_ai_chat_messages');
    } catch {}
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const providersRef = useRef<AiProvider[]>([]);
  providersRef.current = providers;

  // 1. 初始化及全局同步加载 AI 配置
  const loadAiConfig = React.useCallback(async (preferActiveId?: string) => {
    try {
      const cfg: AiConfigData = await api.getAiConfig();
      const list = cfg.providers || [];

      // 深度比对，仅在配置发生实质变动时更新 providers，保持下拉组件状态与引用稳定
      if (JSON.stringify(providersRef.current) !== JSON.stringify(list)) {
        setProviders(list);
      }

      if (list.length > 0) {
        let targetProvider: AiProvider | undefined;
        if (preferActiveId) {
          targetProvider = list.find((p) => p.id === preferActiveId);
        }
        if (!targetProvider) {
          targetProvider = list.find((p) => p.id === selectedProviderId);
        }
        if (!targetProvider) {
          targetProvider = list.find((p) => p.id === cfg.activeId) || list[0];
        }

        setSelectedProviderId(targetProvider.id);
        const pModels =
          targetProvider.models && targetProvider.models.length > 0
            ? targetProvider.models
            : [targetProvider.model];

        setSelectedModel((prev) => {
          if (pModels.includes(prev)) return prev;
          return targetProvider!.model || pModels[0] || 'deepseek-chat';
        });
      }
    } catch (err) {
      console.warn('获取 AI 配置失败:', err);
    }
  }, [selectedProviderId]);

  useEffect(() => {
    loadAiConfig();

    const handleConfigUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ activeId?: string }>;
      loadAiConfig(customEvent.detail?.activeId);
    };

    window.addEventListener('relay:ai-config-updated', handleConfigUpdated as EventListener);
    const handleFocus = () => loadAiConfig();
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('relay:ai-config-updated', handleConfigUpdated as EventListener);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadAiConfig]);

  // 消息自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const currentProvider = providers.find((p) => p.id === selectedProviderId);

  const modelOptions: SelectOption[] = React.useMemo(() => {
    return providers.flatMap((p) => {
      const pModels = p.models && p.models.length > 0 ? p.models : [p.model];
      return pModels.map((m) => ({
        value: `${p.id}:::${m}`,
        label: m,
        group: p.name,
      }));
    });
  }, [providers]);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleResetChat = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setAttachedFiles([]);
    setMessages([
      {
        id: `m-${Date.now()}`,
        role: 'assistant',
        content: `已重置会话。当前模型：${currentProvider?.name || '默认'} · ${selectedModel}。请提出运维问题或点击上方快捷工具。`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        status: 'done',
      },
    ]);
  };

  // 停止生成
  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setMessages((prev) =>
      prev.map((m, idx) => {
        if (idx === prev.length - 1 && m.role === 'assistant') {
          const { thinking, content } = parseThinkingAndContent(m.content, false);
          let finalContent = m.content;
          if (!thinking && !content) {
            finalContent = '*(已取消本次生成)*';
          } else if (!m.content.includes('(已停止生成)')) {
            finalContent = m.content + '\n\n*(已停止生成)*';
          }
          return { ...m, content: finalContent, status: 'stopped' };
        }
        return m;
      })
    );
  };

  // 在终端中执行命令
  const handleRunInTerminal = (command: string) => {
    if (!currentServer) {
      toast.error('当前未关联服务器，无法执行终端命令');
      return;
    }
    if (onOpenTerminal) {
      onOpenTerminal();
    }
    window.dispatchEvent(new CustomEvent('relay:terminal-exec', { detail: { command } }));
    const shortCmd = command.trim().split('\n')[0];
    toast.success(`已发送命令至终端: ${shortCmd.slice(0, 32)}${shortCmd.length > 32 ? '...' : ''}`);
  };

  // 上传文件处理
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      if (file.size > 1024 * 1024) {
        toast.error(`文件 [${file.name}] 超过 1MB，请上传 1MB 内的代码或文本配置`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (typeof text === 'string') {
          setAttachedFiles((prev) => [
            ...prev,
            { name: file.name, size: file.size, content: text },
          ]);
        }
      };
      reader.onerror = () => {
        toast.error(`读取文件 [${file.name}] 失败`);
      };
      reader.readAsText(file);
    });

    e.target.value = '';
  };

  const handleRemoveAttachedFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const executeSend = async (
    textToSend: string,
    options?: {
      displayText?: string;
      references?: Array<{ label: string; meta?: string }>;
    }
  ) => {
    const question = textToSend.trim();
    if ((!question && attachedFiles.length === 0) || isLoading) return;

    // 组合附件内容
    let fullQuestion = question;
    const currentAttachments = [...attachedFiles];
    if (currentAttachments.length > 0) {
      const fileSnippets = currentAttachments
        .map((f) => `【附加文件: ${f.name} (${Math.round(f.size / 1024 * 10) / 10}KB)】\n\`\`\`\n${f.content.slice(0, 15000)}\n\`\`\``)
        .join('\n\n');
      fullQuestion = question
        ? `${fileSnippets}\n\n${question}`
        : `${fileSnippets}\n\n请分析以上附加文件的内容并给出诊断或总结建议。`;
    }

    const history = messages
      .filter((m) => m.id !== 'm-init' && m.content && !m.content.startsWith('AI 请求错误:'))
      .map((m) => {
        if (m.role === 'assistant') {
          // 剥离历史消息中的 <think>...</think>，避免关闭深度思考后被历史思考过程引导模仿
          const parsed = parseThinkingAndContent(m.content, false);
          return { role: m.role, content: parsed.content || m.content };
        }
        return { role: m.role, content: m.content };
      })
      .filter((m) => m.content.trim().length > 0);

    const userMsg: AiMessage = {
      id: String(Date.now()),
      role: 'user',
      content: options?.displayText || question || `已上传附件: ${currentAttachments.map((f) => f.name).join(', ')}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachedFiles: currentAttachments.map((f) => ({ name: f.name, size: f.size })),
      references: options?.references,
      status: 'done',
    };

    const assistantMsgId = `m-${Date.now() + 1}`;
    const assistantMsg: AiMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'loading',
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInputText('');
    setAttachedFiles([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setIsLoading(true);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      await api.chatAiStream(
        fullQuestion,
        {
          projectName: currentProject?.name,
          serverName: currentServer?.name,
          providerId: selectedProviderId || undefined,
          model: selectedModel || undefined,
          history,
          enableThinking,
        },
        {
          onChunk: (chunk) => {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMsgId
                  ? { ...msg, content: msg.content + chunk, status: 'streaming' }
                  : msg
              )
            );
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMsgId
                  ? {
                      ...msg,
                      content: msg.content
                        ? `${msg.content}\n\n[回答异常中断: ${err.message}]`
                        : `AI 请求错误: ${err.message}`,
                      status: 'error',
                    }
                  : msg
              )
            );
          },
          onDone: () => {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMsgId ? { ...msg, status: 'done' } : msg
              )
            );
          },
        },
        abortController.signal
      );
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId
              ? {
                  ...msg,
                  content: msg.content
                    ? `${msg.content}\n\n[回答异常中断: ${err.message}]`
                    : `AI 请求错误: ${err.message}`,
                  status: 'error',
                }
              : msg
          )
        );
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const executeSendRef = useRef(executeSend);
  executeSendRef.current = executeSend;

  // 1. 快捷动作：本次变动总结 (发布说明)
  const handleSummarizeDiffs = () => {
    if (!currentProject) {
      toast.error('请先选择一个项目');
      return;
    }
    if (!diffFiles || diffFiles.length === 0) {
      executeSend(
        `请针对当前项目 [${currentProject.name}] 生成常规发布规范与部署检查清单（当前本地与服务器完全一致，暂无未部署差异）。`
      );
      return;
    }

    const fileListStr = diffFiles
      .slice(0, 60)
      .map((f) => `- [${f.status}] ${f.path} (${f.size || '未知大小'})`)
      .join('\n');

    const totalMore = diffFiles.length > 60 ? `\n... 等共 ${diffFiles.length} 个文件` : '';

    const prompt = `请对项目 [${currentProject.name}] 本次待部署的 ${diffFiles.length} 个变动文件进行深度总结：
1. 【核心改动概览】：概括本次更新的核心功能或模块改动；
2. 【主要变动清单】：梳理主要新增/修改/删除的文件模块；
3. 【发布说明建议】：生成规范的标准 Git Commit Message 与 Release Notes 上线简报。

待部署文件清单：
${fileListStr}${totalMore}`;

    executeSend(prompt, {
      displayText: `请对 [${currentProject.name}] 本次待部署的变动文件进行深度总结`,
      references: [{ label: currentProject.name, meta: `${diffFiles.length} 个变动文件` }],
    });
  };

  // 2. 快捷动作：部署风险预检
  const handlePreDeployRiskCheck = () => {
    if (!currentProject) {
      toast.error('请先选择一个项目');
      return;
    }
    const fileListStr =
      diffFiles && diffFiles.length > 0
        ? diffFiles.slice(0, 60).map((f) => `- [${f.status}] ${f.path}`).join('\n')
        : '当前无变动文件';

    const prompt = `请对项目 [${currentProject.name}] 进行部署前风险预检：
目标服务器：${currentServer?.name || '默认服务器'} (${currentServer?.host || ''})
远程目录：${currentProject.serverPath}
待部署变动：${diffFiles?.length || 0} 个文件

请重点排查：
1. 【敏感配置筛查】：是否含有 .env、API Key、数据库连接串或未脱敏配置；
2. 【关键变更风险】：是否有关键依赖、入口文件变更或误删核心模块的风险；
3. 【部署前预防措施】：是否需要提前备份、停止服务或执行数据库迁移。

待部署文件清单：
${fileListStr}`;

    executeSend(prompt, {
      displayText: `请对 [${currentProject.name}] 进行部署前风险预检`,
      references: [{ label: currentProject.name, meta: `${diffFiles?.length || 0} 个文件预检` }],
    });
  };

  // 3. 快捷动作：SSH 常用运维命令
  const handleSshHelper = () => {
    const sName = currentServer?.name || '远程 Linux 服务器';
    const sPath = currentProject?.serverPath || '/var/www';
    const prompt = `针对当前连接的 ${sName} (项目目录: ${sPath})，请生成一套常用的运维排查命令，每条命令请使用可直接执行的 \`\`\`bash 独立代码块包裹：
1. 【端口与网络】：排查端口占用与释放、查看监听中的 TCP 端口；
2. 【系统负载】：查看实时 CPU、内存占用与磁盘剩余空间；
3. 【服务与进程】：查看项目进程状态、Nginx / PM2 / Docker 状态与重载命令；
4. 【日志排查】：查看应用或系统最近 100 行错误日志。`;

    executeSend(prompt, {
      displayText: `生成 [${sName}] 常用 SSH 运维排查命令`,
    });
  };

  // 4. 快捷动作：排查报错
  const handleDiagnoseError = () => {
    const prompt = `请协助排查项目 [${currentProject?.name || '部署项目'}] 在服务器 [${currentServer?.name || '远程主机'}] 上的常见部署故障：
针对以下常见错误给出根本原因及可一键执行的 Shell 修复命令（置于独立代码块中）：
1. 端口占用（address already in use）；
2. 权限拒绝（Permission denied / 755 属主修复）；
3. 后置命令缺失（command not found 如 pm2, node, uvicorn）；
4. Nginx 502 Bad Gateway 反向代理异常定位。`;

    executeSend(prompt, {
      displayText: `排查 [${currentProject?.name || '当前项目'}] 常见部署报错`,
    });
  };

  // 监听 DiffViewer 的「单文件增量改动解读」
  useEffect(() => {
    const handleExplainDiff = (e: Event) => {
      const customEvent = e as CustomEvent<{ file: DiffFile }>;
      const file = customEvent.detail?.file;
      if (!file) return;

      const diffLines = (file.lines || [])
        .filter((l) => l.type !== 'fold')
        .slice(0, 180)
        .map((l) => {
          const prefix = l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' ';
          return `${prefix} ${l.content}`;
        })
        .join('\n');

      const statusLabel = file.status === 'M' ? '修改 Diff' : file.status === 'A' ? '新增文件' : '已删除';
      const prompt = `请解读文件 [${file.path}] 的本次修改内容：
变动类型: ${file.status === 'M' ? '修改' : file.status === 'A' ? '新增' : '删除'}

差异代码片段 (Diff):
\`\`\`diff
${diffLines || '无文本行级差异 (空文件或元数据变更)'}
\`\`\`

请从以下几方面分析：
1. 本次改动的核心意图与业务功能；
2. 改动前后的代码逻辑调整要点；
3. 潜在的边界异常或需注意的副作用。`;

      executeSendRef.current(prompt, {
        displayText: `请解读文件 [${file.path}] 的本次改动内容`,
        references: [{ label: file.path, meta: statusLabel }],
      });
    };

    window.addEventListener('relay:ai-explain-diff', handleExplainDiff as EventListener);
    return () => {
      window.removeEventListener('relay:ai-explain-diff', handleExplainDiff as EventListener);
    };
  }, [currentProject?.name, currentServer?.name, enableThinking]);

  // 监听 DiffViewer 的「总结整个文档」
  useEffect(() => {
    const handleSummarizeDoc = (e: Event) => {
      const customEvent = e as CustomEvent<{ file: DiffFile }>;
      const file = customEvent.detail?.file;
      if (!file) return;

      const lines = file.lines || [];
      const fullText = lines
        .flatMap((l) => (l.type === 'fold' && l.collapsedLines ? l.collapsedLines : [l]))
        .filter((l) => l.type !== 'fold' && l.type !== 'removed')
        .map((l) => l.content)
        .join('\n');

      const truncatedText =
        fullText.length > 25000
          ? fullText.slice(0, 25000) + '\n\n... (文档过长已截断前 25KB)'
          : fullText;

      const prompt = `请对文件 [${file.path}] 进行【整篇文档/代码全文】结构化全景总结：
文件路径: ${file.path}
文件大小: ${file.size || '未知'}

文档完整内容如下：
\`\`\`
${truncatedText || '（空文档）'}
\`\`\`

请按以下结构提供全篇总结：
1. 【核心定位与目的】：这份文档/代码的核心作用与面向的业务场景；
2. 【核心架构与关键要素】：梳理文档中涉及的关键模块、配置项或接口定义；
3. 【关键注意事项与要点】：使用或维护该文件时的重点关注事项。`;

      executeSendRef.current(prompt, {
        displayText: `请对 [${file.path}] 进行整篇文档结构化总结`,
        references: [{ label: file.path, meta: file.size || '全文引用' }],
      });
    };

    window.addEventListener('relay:ai-summarize-doc', handleSummarizeDoc as EventListener);
    return () => {
      window.removeEventListener('relay:ai-summarize-doc', handleSummarizeDoc as EventListener);
    };
  }, [currentProject?.name, currentServer?.name, enableThinking]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSend(inputText);
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  };

  return (
    <aside
      style={{ width: width ? `${width}px` : undefined }}
      className={`flex flex-col shrink-0 bg-assistant select-text min-w-0 min-h-0 h-full ai-chat-drawer ${
        layoutMode === 'overlay'
          ? 'shadow-2xl'
          : 'border-l border-zinc-800'
      }`}
    >
      {/* 隐藏的文件上传 input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        multiple
        className="hidden"
      />

      {/* 头部标题区 */}
      <div className="h-10 px-3 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0 overflow-hidden bg-toolbar">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bot className="w-4 h-4 text-zinc-500 shrink-0" />
          <span className="text-foreground font-semibold text-xs truncate">Relay AI 智能助手</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleLayoutMode && (
            <button
              type="button"
              onClick={onToggleLayoutMode}
              className={`p-1 rounded transition-colors shrink-0 ${
                layoutMode === 'overlay'
                  ? 'text-foreground bg-zinc-800'
                  : 'text-zinc-400 hover:text-foreground hover:bg-zinc-900'
              }`}
              title={
                layoutMode === 'overlay'
                  ? '当前为悬浮抽屉模式 （不挤压代码对比区） · 点击切换为固定分栏'
                  : '当前为固定分栏模式 · 点击切换为悬浮抽屉'
              }
              aria-label="切换布局模式"
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleResetChat}
            className="p-1 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-900 transition-colors shrink-0"
            title="清空会话历史"
            aria-label="清空会话历史"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-foreground hover:bg-zinc-900 transition-colors shrink-0"
            title="收起 AI 助手 （会话保持）"
            aria-label="收起 AI 助手"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 顶栏环境与上下文看板 */}
      <div className="px-3 py-1.5 border-b border-zinc-800 bg-zinc-950/50 flex items-center justify-between gap-2 text-[11px] font-mono shrink-0">
        <div className="flex items-center gap-1.5 truncate text-zinc-500 flex-1 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-zinc-400 shrink-0">上下文:</span>
          <span className="font-medium text-foreground truncate" title={currentProject?.name}>
            {currentProject?.name || '未选项目'}
          </span>
          {currentServer && (
            <>
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-400 truncate" title={`${currentServer.name} (${currentServer.host})`}>
                {currentServer.name}
              </span>
            </>
          )}
          {selectedFile?.path && (
            <>
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-300 font-mono truncate max-w-[100px]" title={`当前文件: ${selectedFile.path}`}>
                {selectedFile.path.split('/').pop()}
              </span>
            </>
          )}
        </div>
        {diffFiles && diffFiles.length > 0 && (
          <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono">
            {diffFiles.length} 变动
          </span>
        )}
      </div>

      {/* 部署与 SSH 场景快捷工具条 */}
      <div className="px-2.5 py-2 border-b border-zinc-800 bg-toolbar flex flex-wrap items-center gap-1.5 shrink-0 text-xs">
        <button
          type="button"
          onClick={handleSummarizeDiffs}
          disabled={isLoading}
          className="px-2 py-1 rounded border border-zinc-800 bg-toolbar hover:bg-zinc-900 text-zinc-400 hover:text-foreground flex items-center gap-1.5 text-[11px] font-medium shrink-0 transition-colors disabled:opacity-40"
          title="自动分析当前变动文件，生成结构化修改总结与 Commit 建议"
        >
          <FileText className="w-3 h-3 text-zinc-500" />
          <span>变动总结</span>
        </button>

        <button
          type="button"
          onClick={handlePreDeployRiskCheck}
          disabled={isLoading}
          className="px-2 py-1 rounded border border-zinc-800 bg-toolbar hover:bg-zinc-900 text-zinc-400 hover:text-foreground flex items-center gap-1.5 text-[11px] font-medium shrink-0 transition-colors disabled:opacity-40"
          title="检测变动是否含有未脱敏秘钥或破坏性文件修改风险"
        >
          <ShieldAlert className="w-3 h-3 text-zinc-500" />
          <span>风险预检</span>
        </button>

        <button
          type="button"
          onClick={handleSshHelper}
          disabled={isLoading}
          className="px-2 py-1 rounded border border-zinc-800 bg-toolbar hover:bg-zinc-900 text-zinc-400 hover:text-foreground flex items-center gap-1.5 text-[11px] font-medium shrink-0 transition-colors disabled:opacity-40"
          title="生成常用 Linux 端口、负载、进程及日志排查命令"
        >
          <Terminal className="w-3 h-3 text-zinc-500" />
          <span>SSH 常用</span>
        </button>

        <button
          type="button"
          onClick={handleDiagnoseError}
          disabled={isLoading}
          className="px-2 py-1 rounded border border-zinc-800 bg-toolbar hover:bg-zinc-900 text-zinc-400 hover:text-foreground flex items-center gap-1.5 text-[11px] font-medium shrink-0 transition-colors disabled:opacity-40"
          title="分析常见端口冲突、权限拒绝、命令缺失等部署异常"
        >
          <AlertTriangle className="w-3 h-3 text-zinc-500" />
          <span>排查报错</span>
        </button>
      </div>

      {/* 消息对话列表（对话气泡布局） */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5 min-h-0">
        {messages.map((m, idx) => {
          const isUser = m.role === 'user';
          const isLastMessage = idx === messages.length - 1;
          const isGenerating = isLoading && isLastMessage && m.role === 'assistant';

          if (isUser) {
            return (
              <div key={m.id} className="flex justify-end w-full">
                <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tr-xs bg-zinc-900 border border-zinc-800/90 text-foreground px-3.5 py-2.5 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[10px] text-zinc-500 mb-0.5 font-mono">
                    <span className="flex items-center gap-1 text-zinc-300 font-medium">
                      <User className="w-3 h-3 text-zinc-500" />
                      <span>你</span>
                    </span>
                    <span>{m.timestamp}</span>
                  </div>

                  {/* 引用来源标签（如文件全文/Diff/变动清单） */}
                  {m.references && m.references.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 my-1">
                      {m.references.map((ref, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-toolbar border border-zinc-800 text-[10px] text-zinc-300 font-mono max-w-full"
                          title={ref.meta ? `引用: ${ref.label} (${ref.meta})` : `引用: ${ref.label}`}
                        >
                          <FileText className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                          <span className="truncate">{ref.label}</span>
                          {ref.meta && (
                            <span className="text-zinc-500 shrink-0">· {ref.meta}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 附加文件标签 */}
                  {m.attachedFiles && m.attachedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1 my-1">
                      {m.attachedFiles.map((af, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-toolbar border border-zinc-800 text-[10px] text-zinc-300 font-mono"
                        >
                          <FileText className="w-2.5 h-2.5 text-zinc-500" />
                          <span>{af.name}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-[13px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {m.content}
                  </div>
                </div>
              </div>
            );
          }

          // 助手消息渲染
          const { thinking, content, isThinkingStillRunning } = parseThinkingAndContent(
            m.content,
            isGenerating
          );

          return (
            <div key={m.id} className="flex justify-start w-full">
              <div className="min-w-0 w-full max-w-full rounded-2xl rounded-tl-xs bg-toolbar border border-zinc-800/90 text-foreground p-3.5 shadow-2xs space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 pb-1.5 border-b border-zinc-800">
                  <span className="flex items-center gap-1.5 min-w-0 font-medium text-foreground">
                    <Bot className="w-3.5 h-3.5 text-zinc-500" />
                    <span className="max-w-[35%] truncate">{currentProvider?.name || 'Relay 助手'}</span>
                    <span className="truncate min-w-0 text-[10px] font-mono text-zinc-400">· {selectedModel}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-zinc-400 font-mono">{m.timestamp}</span>
                </div>

                {/* 思考过程展开卡片 */}
                {thinking && (
                  <ThinkingBlock thinking={thinking} isRunning={isThinkingStillRunning} />
                )}

                {/* 消息正文渲染（包含 Markdown 与 Shell 终端执行操作） */}
                {content ? (
                  <MarkdownMessage content={content} onRunInTerminal={handleRunInTerminal} />
                ) : isGenerating ? (
                  <div className="flex items-center gap-2 text-zinc-500 text-xs py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
                    <span>{isThinkingStillRunning ? '思考中...' : '正在组织回答...'}</span>
                  </div>
                ) : m.status === 'stopped' ? (
                  <div className="text-zinc-400 text-xs italic py-1">
                    *(已停止生成)*
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* 底部输入框与附件区 */}
      <form onSubmit={handleFormSubmit} className="p-3 bg-assistant shrink-0 border-t border-zinc-800/60">
        <div className="rounded-xl border border-[var(--input-border)] bg-[var(--input-surface)] shadow-sm focus-within:border-[var(--control-focus)] focus-within:shadow transition-all px-3 py-2 flex flex-col gap-1.5">
          {/* 已选附件预览胶囊 */}
          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-1 border-b border-zinc-800/50">
              {attachedFiles.map((file, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-300"
                >
                  <FileText className="w-3 h-3 text-sky-400" />
                  <span className="truncate max-w-[120px]" title={file.name}>
                    {file.name}
                  </span>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    （{Math.round((file.size / 1024) * 10) / 10}KB）
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachedFile(i)}
                    className="text-zinc-500 hover:text-rose-400 p-0.5 rounded transition-colors"
                    title="移除附件"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={inputText}
            onChange={handleTextareaChange}
            placeholder={
              attachedFiles.length > 0
                ? `已附加 ${attachedFiles.length} 个文件，向 AI 提问...`
                : `向 ${currentProvider?.name || 'AI'} 询问部署、总结或 Shell 命令...`
            }
            className="w-full bg-transparent border-0 outline-none ring-0 focus:ring-0 focus:outline-none text-[13px] text-foreground placeholder-[var(--placeholder)] resize-none font-sans leading-relaxed min-h-[36px] max-h-[160px] p-0"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                executeSend(inputText);
              }
            }}
          />

          {/* 底部功能条：左侧上传文件与深度思考开关，右侧模型切换与发送按钮 */}
          <div className="ai-composer-actions flex flex-wrap items-center gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 shrink-0">
              {/* 加号按钮：上传文件附件 */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)] transition-colors shrink-0"
                title="上传文本文件/日志/配置作为上下文分析"
              >
                <Plus className="w-4 h-4" />
              </button>

              {/* 深度思考开关 */}
              <button
                type="button"
                onClick={() => {
                  const next = !enableThinking;
                  setEnableThinking(next);
                  try {
                    localStorage.setItem('relay_ai_deep_thinking', String(next));
                  } catch {}
                }}
                aria-pressed={enableThinking}
                className={`ai-thinking-toggle flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all select-none cursor-pointer ${
                  enableThinking
                    ? 'bg-[var(--primary)] text-[var(--primary-text)] border-transparent'
                    : 'bg-transparent text-zinc-500 border-zinc-800/90 hover:bg-zinc-900 hover:text-zinc-300'
                }`}
                title={
                  enableThinking
                    ? '深度思考已开启 (展示思维链推演与深度风险论证)'
                    : '深度思考已关闭 (极速直接回答)'
                }
              >
                <span>深度思考</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full transition-colors ${
                    enableThinking ? 'bg-[var(--primary-text)]' : 'bg-zinc-300'
                  }`}
                />
              </button>
            </div>

            <div className="ai-composer-model flex items-center gap-1.5 min-w-0 flex-1 justify-end">
              {modelOptions.length > 0 && (
                <div className="min-w-0 flex-1 max-w-[180px]">
                  <CustomSelect
                    options={modelOptions}
                    value={`${selectedProviderId}:::${selectedModel}`}
                    onChange={(val) => {
                      const [pId, mName] = val.split(':::');
                      setSelectedProviderId(pId);
                      setSelectedModel(mName);
                    }}
                    label="切换模型"
                    placement="top"
                    minMenuWidth={200}
                    className="w-full"
                    renderTrigger={() => (
                      <span
                        className="truncate flex-1 text-left font-mono text-[11px] text-foreground"
                        title={`${currentProvider?.name || '提供商'}: ${selectedModel}`}
                      >
                        {selectedModel}
                      </span>
                    )}
                  />
                </div>
              )}

              <button
                type={isLoading ? 'button' : 'submit'}
                onClick={isLoading ? handleStop : undefined}
                disabled={!isLoading && !inputText.trim() && attachedFiles.length === 0}
                aria-label={isLoading ? '停止生成' : '发送消息'}
                title={isLoading ? '停止生成' : '发送 (Enter)'}
                className={`ai-send-button w-7 h-7 rounded-full flex items-center justify-center transition-all shrink-0 ${
                  isLoading
                    ? 'bg-[var(--primary)] text-[var(--primary-text)] hover:bg-[var(--primary-hover)]    active:scale-95 shadow-sm cursor-pointer'
                    : inputText.trim() || attachedFiles.length > 0
                    ? 'bg-[var(--primary)] text-[var(--primary-text)] hover:bg-[var(--primary-hover)]    active:scale-95 shadow-sm'
                    : 'bg-[var(--control-hover)] text-zinc-400 opacity-40 cursor-not-allowed'
                }`}
              >
                {isLoading ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </aside>
  );
};
