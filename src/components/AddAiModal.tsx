import React, { useState, useRef, useEffect } from 'react';
import { X, Loader2, Bot, Zap, Plus } from 'lucide-react';
import { AiProvider } from '../types';
import { api } from '../api/client';
import { toast } from './Toast';

interface AddAiModalProps {
  onClose: () => void;
  onSave: (data: Omit<AiProvider, 'id' | 'createdAt'>) => void | Promise<void>;
}

interface Preset {
  name: string;
  baseURL: string;
  models: string[];
}

const PRESETS: Preset[] = [
  {
    name: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-turbo', 'qwen-plus', 'qwen-max', 'qwen3.8-flash'],
  },
  {
    name: 'DeepSeek',
    baseURL: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    name: 'OpenAI',
    baseURL: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo'],
  },
  {
    name: 'Kimi (月之暗面)',
    baseURL: 'https://api.moonshot.cn/v1',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
  },
  {
    name: 'Ollama 本地',
    baseURL: 'http://localhost:11434/v1',
    models: ['llama3', 'qwen2.5', 'deepseek-r1'],
  },
];

export const AddAiModal: React.FC<AddAiModalProps> = ({ onClose, onSave }) => {
  const [name, setName] = useState('');
  const [baseURL, setBaseURL] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [defaultModel, setDefaultModel] = useState('');
  const [newModelName, setNewModelName] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);

  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const handleApplyPreset = (preset: Preset) => {
    setSelectedPreset(preset.name);
    setName(preset.name);
    setBaseURL(preset.baseURL);
    setModels(preset.models);
    setDefaultModel(preset.models[0] || '');
    setErrorMsg('');
  };

  const handleAddModel = (modelToAdd?: string) => {
    const target = (modelToAdd || newModelName).trim();
    if (!target) return;
    if (!models.includes(target)) {
      setModels((prev) => [...prev, target]);
      if (!defaultModel) setDefaultModel(target);
    }
    if (!modelToAdd) setNewModelName('');
  };

  const handleRemoveModel = (modelToRemove: string) => {
    const filtered = models.filter((m) => m !== modelToRemove);
    setModels(filtered);
    if (defaultModel === modelToRemove) {
      setDefaultModel(filtered[0] || '');
    }
  };

  const handleTestConnection = async () => {
    if (!baseURL.trim()) {
      toast.error('请先填写接口地址 (Base URL)');
      return;
    }
    if (!apiKey.trim() && !baseURL.includes('localhost') && !baseURL.includes('11434')) {
      toast.error('请先填写 API Key');
      return;
    }

    const testModel = defaultModel || models[0];
    if (!testModel) {
      toast.error('请先选择或添加要测试的模型');
      return;
    }

    setIsTesting(true);
    const toastId = 'test-add-ai';
    toast.loading(`正在测试模型连接 (${testModel})...`, { id: toastId });
    try {
      const res = await api.testAiConfig({
        apiKey: apiKey.trim(),
        baseURL: baseURL.trim(),
        model: testModel,
      });
      if (res.success) {
        toast.success(`连接成功 (${testModel} · ${res.pingMs}ms)`, { id: toastId });
      } else {
        toast.error(res.message || '连接失败，请检查配置', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || '测试连接失败', { id: toastId });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!name.trim()) {
      setErrorMsg('请输入提供商名称');
      return;
    }
    if (!baseURL.trim()) {
      setErrorMsg('请输入接口地址 (Base URL)');
      return;
    }
    if (models.length === 0) {
      setErrorMsg('请至少添加一个模型');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    try {
      await onSave({
        name: name.trim(),
        baseURL: baseURL.trim(),
        apiKey: apiKey.trim(),
        model: defaultModel || models[0],
        models,
        isActive: true,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '保存失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isSaving) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-ai-title"
        className="add-ai-dialog w-full max-w-[560px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-6 pt-6 pb-4 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="add-ai-title" className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Bot className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>添加 AI 提供商</span>
            </h2>
            <p className="text-[13px] text-zinc-500 mt-1 leading-relaxed">
              配置 OpenAI 兼容的大语言模型服务商，并添加该服务商支持的模型。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭窗口"
            title="关闭"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="px-6 pb-6 overflow-y-auto min-h-0 space-y-4">
            {errorMsg && (
              <div role="alert" className="p-3 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded-md text-[13px]">
                {errorMsg}
              </div>
            )}

            {/* 常用预设快捷填入（胶囊样式） */}
            <div>
              <label className="project-field-label">服务商预设（点击快速填充配置与模型）</label>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => {
                  const isCurrent =
                    selectedPreset === p.name &&
                    name === p.name &&
                    baseURL === p.baseURL;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => handleApplyPreset(p)}
                      className={`px-3.5 py-1 rounded-full text-xs border transition-all cursor-pointer select-none ${
                        isCurrent
                          ? 'border-blue-500/80 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium shadow-sm'
                          : 'border-[var(--input-border)] bg-[var(--input-surface)] text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-[var(--control-hover)]'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="ai-provider-name" className="project-field-label">
                提供商名称
              </label>
              <input
                ref={nameRef}
                id="ai-provider-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：通义千问、DeepSeek、My-Ollama"
                className="project-input"
                required
              />
            </div>

            <div>
              <label htmlFor="ai-provider-baseurl" className="project-field-label">
                接口地址 (Base URL)
              </label>
              <input
                id="ai-provider-baseurl"
                type="text"
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                placeholder="https://api.deepseek.com/v1"
                className="project-input font-mono"
                required
              />
            </div>

            <div>
              <label htmlFor="ai-provider-apikey" className="project-field-label">
                API Key
              </label>
              <input
                id="ai-provider-apikey"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-..."
                className="project-input font-mono"
              />
            </div>

            {/* 多模型管理 */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="project-field-label mb-0">
                  支持模型列表 ({models.length})
                </label>
                <span className="text-[11px] text-zinc-500">点击标签可设为默认</span>
              </div>

              {/* 模型 Chip 标签 */}
              <div className="flex flex-wrap gap-2 p-2.5 rounded-md border border-[var(--input-border)] bg-[var(--input-surface)] min-h-[46px] items-center">
                {models.length === 0 ? (
                  <span className="text-xs text-zinc-400 select-none">
                    暂未添加模型，可点击上方服务商预设快速填充，或在下方输入添加
                  </span>
                ) : (
                  models.map((m) => {
                    const isDefault = m === defaultModel;
                    return (
                      <div
                        key={m}
                        onClick={() => setDefaultModel(m)}
                        title={isDefault ? '当前为默认模型' : '点击设为默认模型'}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono border cursor-pointer select-none transition-colors ${
                          isDefault
                            ? 'bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-700/60 font-medium'
                            : 'border-[var(--input-border)] bg-[var(--control-hover)] text-zinc-600 dark:text-zinc-400 hover:text-foreground'
                        }`}
                      >
                        <span>{m}</span>
                        {models.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveModel(m);
                            }}
                            className="text-zinc-400 hover:!text-rose-500 !bg-transparent hover:!bg-transparent p-0.5 rounded transition-colors ml-0.5"
                            title="删除此模型"
                            aria-label={`删除模型 ${m}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* 添加新模型 */}
              <div className="flex gap-2 mt-2">
                <input
                  type="text"
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddModel();
                    }
                  }}
                  placeholder="输入模型名称（如 qwen3.8-flash, deepseek-reasoner），回车添加"
                  className="project-input font-mono flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleAddModel()}
                  disabled={!newModelName.trim()}
                  className="px-3 py-1.5 rounded border border-zinc-800 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-foreground text-xs font-medium disabled:opacity-40 transition-colors shrink-0 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>添加</span>
                </button>
              </div>
            </div>
          </div>

          <footer className="px-6 py-4 border-t border-zinc-800 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting || isSaving}
              className="project-action border border-zinc-800 flex items-center gap-1.5 text-zinc-300 hover:text-foreground disabled:opacity-50 text-xs h-9"
            >
              {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{isTesting ? '正在测试...' : '测试当前默认模型'}</span>
            </button>

            <div className="flex gap-2.5">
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
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>保存并添加</span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};
