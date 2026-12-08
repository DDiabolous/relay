import React, { useEffect, useRef, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { toast } from './Toast';

interface AddServerModalProps {
  onClose: () => void;
  onAddServer: (serverData: {
    name: string;
    host: string;
    port: number;
    username: string;
    authType: 'password' | 'key';
    password?: string;
    privateKeyPath?: string;
    passphrase?: string;
  }) => void | Promise<void>;
}

type Field = 'name' | 'host' | 'port' | 'username';

export const AddServerModal: React.FC<AddServerModalProps> = ({ onClose, onAddServer }) => {
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState('root');
  const [authType, setAuthType] = useState<'key' | 'password'>('key');
  const [password, setPassword] = useState('');
  const [privateKeyPath, setPrivateKeyPath] = useState('');
  const [passphrase, setPassphrase] = useState('');

  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    nameRef.current?.focus();
    return () => previous?.focus();
  }, []);

  const clearError = (field: Field) => setErrors(prev => ({ ...prev, [field]: undefined }));
  const errorFor = (field: Field) =>
    errors[field] && (
      <p id={`server-${field}-error`} role="alert" className="text-rose-400 text-xs mt-1.5">
        {errors[field]}
      </p>
    );

  const handleTestConnect = async () => {
    if (!host.trim()) {
      toast.error('请先填写主机 IP 或域名');
      return;
    }
    setIsTesting(true);
    const toastId = 'test-add-server';
    toast.loading('正在测试服务器连接...', { id: toastId });
    try {
      const res = await api.testServer({
        host: host.trim(),
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: password || undefined,
        privateKeyPath: authType === 'key' ? privateKeyPath.trim() || undefined : undefined,
        passphrase: authType === 'key' ? passphrase || undefined : undefined,
      });
      if (res.success) {
        toast.success(`连接成功 (${res.pingMs}ms)`, { id: toastId });
      } else {
        toast.error(res.message || '连接失败，请检查配置', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || '连接异常，请重试', { id: toastId });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const nextErrors: Partial<Record<Field, string>> = {};
    if (!name.trim()) nextErrors.name = '请输入服务器别名';
    if (!host.trim()) nextErrors.host = '请输入主机 IP 或域名';
    if (!port || port < 1 || port > 65535) nextErrors.port = '端口须在 1-65535 之间';
    if (!username.trim()) nextErrors.username = '请输入登录用户名';

    setErrors(nextErrors);
    setErrorMsg('');

    if (Object.keys(nextErrors).length > 0) {
      const first = Object.keys(nextErrors)[0];
      dialogRef.current?.querySelector<HTMLElement>(`[data-field="${first}"] input`)?.focus();
      return;
    }

    setIsSaving(true);
    try {
      await onAddServer({
        name: name.trim(),
        host: host.trim(),
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: authType === 'password' ? password : undefined,
        privateKeyPath: authType === 'key' ? privateKeyPath.trim() || undefined : undefined,
        passphrase: authType === 'key' ? passphrase || undefined : undefined,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '添加服务器失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isSaving) {
      e.preventDefault();
      onClose();
    }
    if (e.key !== 'Tab') return;
    const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]') || [])
      .filter(element => element.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
      onClick={(e) => { if (e.target === e.currentTarget && !isSaving) onClose(); }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-server-title"
        aria-describedby="add-server-description"
        className="add-server-dialog w-full max-w-[560px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-6 pt-6 pb-5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="add-server-title" className="text-lg font-semibold text-foreground">添加服务器</h2>
            <p id="add-server-description" className="text-[13px] text-zinc-500 mt-1.5 leading-relaxed">配置用于项目部署及远程终端连接的 SSH 服务器。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭添加服务器"
            title="关闭"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="px-6 pb-6 overflow-y-auto min-h-0 space-y-5">
            {errorMsg && (
              <div role="alert" className="p-3 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded text-[13px]">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div data-field="name">
                <label htmlFor="server-name" className="project-field-label">服务器别名</label>
                <input
                  ref={nameRef}
                  id="server-name"
                  type="text"
                  value={name}
                  onChange={(e) => { setName(e.target.value); clearError('name'); }}
                  placeholder="例如：aliyun-prod"
                  className="project-input"
                  required
                  aria-invalid={!!errors.name}
                  aria-describedby={errors.name ? 'server-name-error' : undefined}
                />
                {errorFor('name')}
              </div>

              <div data-field="host">
                <label htmlFor="server-host" className="project-field-label">IP 或域名</label>
                <input
                  id="server-host"
                  type="text"
                  value={host}
                  onChange={(e) => { setHost(e.target.value); clearError('host'); }}
                  placeholder="例如：123.45.67.89"
                  className="project-input project-path"
                  required
                  aria-invalid={!!errors.host}
                  aria-describedby={errors.host ? 'server-host-error' : undefined}
                />
                {errorFor('host')}
              </div>

              <div data-field="port">
                <label htmlFor="server-port" className="project-field-label">SSH 端口</label>
                <input
                  id="server-port"
                  type="number"
                  value={port}
                  onChange={(e) => { setPort(Number(e.target.value)); clearError('port'); }}
                  className="project-input project-path [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  aria-invalid={!!errors.port}
                  aria-describedby={errors.port ? 'server-port-error' : undefined}
                />
                {errorFor('port')}
              </div>

              <div data-field="username">
                <label htmlFor="server-username" className="project-field-label">登录用户名</label>
                <input
                  id="server-username"
                  type="text"
                  value={username}
                  onChange={(e) => { setUsername(e.target.value); clearError('username'); }}
                  placeholder="root"
                  className="project-input project-path"
                  aria-invalid={!!errors.username}
                  aria-describedby={errors.username ? 'server-username-error' : undefined}
                />
                {errorFor('username')}
              </div>

              <div className="col-span-2">
                <label className="project-field-label">认证方式</label>
                <div className="flex gap-5 mt-1">
                  <label className="flex items-center gap-2 text-[13px] text-zinc-300 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="server-auth"
                      checked={authType === 'key'}
                      onChange={() => setAuthType('key')}
                    />
                    <span>私钥认证（推荐）</span>
                  </label>
                  <label className="flex items-center gap-2 text-[13px] text-zinc-300 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="server-auth"
                      checked={authType === 'password'}
                      onChange={() => setAuthType('password')}
                    />
                    <span>密码认证</span>
                  </label>
                </div>
              </div>

              {authType === 'password' ? (
                <div className="col-span-2" data-field="password">
                  <label htmlFor="server-password" className="project-field-label">SSH 密码</label>
                  <input
                    id="server-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="输入服务器 SSH 密码"
                    className="project-input"
                  />
                </div>
              ) : (
                <div className="col-span-2" data-field="privateKeyPath">
                  <label htmlFor="server-key-path" className="project-field-label">
                    私钥文件路径（留空自动查找）
                  </label>
                  <input
                    id="server-key-path"
                    type="text"
                    value={privateKeyPath}
                    onChange={(e) => setPrivateKeyPath(e.target.value)}
                    placeholder="/Users/username/.ssh/id_rsa"
                    className="project-input project-path"
                  />
                  <label htmlFor="server-key-passphrase" className="project-field-label mt-4">
                    私钥口令（仅加密私钥需要）
                  </label>
                  <input
                    id="server-key-passphrase"
                    type="password"
                    autoComplete="off"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="私钥未加密时可留空"
                    className="project-input"
                  />
                </div>
              )}
            </div>
          </div>

          <footer className="px-6 py-4 border-t border-zinc-800 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={handleTestConnect}
              disabled={isTesting || isSaving}
              className="project-action border border-zinc-800 text-zinc-400 hover:text-foreground flex items-center gap-2 disabled:opacity-50"
            >
              {isTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isTesting ? '正在测试…' : '测试连接'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="project-action border border-zinc-800 text-zinc-400"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="project-action project-primary flex items-center gap-2 disabled:opacity-40"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSaving ? '正在保存…' : '保存服务器'}</span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};
