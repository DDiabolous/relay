import React, { useEffect, useRef, useState } from 'react';
import { X, Loader2, Zap } from 'lucide-react';
import { SshServer } from '../types';
import { api } from '../api/client';
import { toast } from './Toast';

interface EditServerModalProps {
  server: SshServer;
  onClose: () => void;
  onSave: (serverData: {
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

export const EditServerModal: React.FC<EditServerModalProps> = ({ server, onClose, onSave }) => {
  const [name, setName] = useState(server.name);
  const [host, setHost] = useState(server.host);
  const [port, setPort] = useState(server.port || 22);
  const [username, setUsername] = useState(server.username || 'root');
  const [authType, setAuthType] = useState<'key' | 'password'>(server.authType || 'key');
  const [password, setPassword] = useState(server.password || '');
  const [privateKeyPath, setPrivateKeyPath] = useState(server.privateKeyPath || '');
  const [passphrase, setPassphrase] = useState('');

  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const clearError = (field: Field) => setErrors((prev) => ({ ...prev, [field]: undefined }));
  const errorFor = (field: Field) =>
    errors[field] && (
      <p id={`edit-server-${field}-error`} role="alert" className="text-rose-400 text-xs mt-1.5">
        {errors[field]}
      </p>
    );

  const handleTestConnect = async () => {
    const trimmedHost = host.trim();
    if (!trimmedHost) {
      setErrors((prev) => ({ ...prev, host: '请先填写主机 IP 或域名' }));
      return;
    }
    setIsTesting(true);
    const toastId = `test-edit-server-${server.id}`;
    toast.loading('正在测试服务器连接...', { id: toastId });

    try {
      const res = await api.testServer({
        serverId: server.id,
        host: trimmedHost,
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: authType === 'password' ? password : undefined,
        privateKeyPath: authType === 'key' ? (privateKeyPath.trim() || undefined) : undefined,
        passphrase: authType === 'key' ? passphrase || undefined : undefined,
      });
      if (res.success) {
        toast.success(`连接成功 (${res.pingMs}ms)`, { id: toastId });
      } else {
        toast.error(res.message || '连接失败，请检查配置', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || '连接测试异常', { id: toastId });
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
    if (!username.trim()) nextErrors.username = '请输入登录用户名';
    if (!port || port < 1 || port > 65535) nextErrors.port = '端口须在 1 到 65535 之间';

    setErrors(nextErrors);
    setErrorMsg('');
    if (Object.keys(nextErrors).length > 0) return;

    setIsSaving(true);
    try {
      await onSave({
        name: name.trim(),
        host: host.trim(),
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: authType === 'password' ? password : '',
        privateKeyPath: authType === 'key' ? privateKeyPath.trim() : '',
        passphrase: authType === 'key' ? passphrase || undefined : undefined,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '保存服务器失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !isSaving) {
      onClose();
    }
  };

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
        aria-labelledby="edit-server-title"
        className="edit-server-dialog w-full max-w-[560px] max-h-[calc(100dvh-32px)] border border-zinc-800 bg-toolbar shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-6 pt-6 pb-5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="edit-server-title" className="text-lg font-semibold text-foreground">
              编辑服务器
            </h2>
            <p className="text-[13px] text-zinc-500 mt-1.5 leading-relaxed">
              修改 SSH 服务器的主机地址、认证方式及端口参数。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭编辑服务器"
            title="关闭"
            className="p-1.5 rounded text-zinc-500 hover:text-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="px-6 pb-6 overflow-y-auto min-h-0 space-y-4">
            {errorMsg && (
              <div role="alert" className="p-3 border border-rose-900/50 bg-rose-950/40 text-rose-400 rounded-md text-[13px]">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-server-name" className="project-field-label">
                  服务器别名
                </label>
                <input
                  ref={nameRef}
                  id="edit-server-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearError('name');
                  }}
                  placeholder="例如：aliyun-prod"
                  className="project-input"
                  required
                  aria-invalid={!!errors.name}
                />
                {errorFor('name')}
              </div>

              <div>
                <label htmlFor="edit-server-host" className="project-field-label">
                  IP 或域名
                </label>
                <input
                  id="edit-server-host"
                  type="text"
                  value={host}
                  onChange={(e) => {
                    setHost(e.target.value);
                    clearError('host');
                  }}
                  placeholder="123.45.67.89 或 server.domain.com"
                  className="project-input"
                  required
                  aria-invalid={!!errors.host}
                />
                {errorFor('host')}
              </div>

              <div>
                <label htmlFor="edit-server-port" className="project-field-label">
                  SSH 端口
                </label>
                <input
                  id="edit-server-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    setPort(Number(e.target.value) || 22);
                    clearError('port');
                  }}
                  className="project-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  required
                  aria-invalid={!!errors.port}
                />
                {errorFor('port')}
              </div>

              <div>
                <label htmlFor="edit-server-username" className="project-field-label">
                  登录用户名
                </label>
                <input
                  id="edit-server-username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    clearError('username');
                  }}
                  placeholder="root"
                  className="project-input"
                  required
                  aria-invalid={!!errors.username}
                />
                {errorFor('username')}
              </div>

              <div className="col-span-2">
                <label className="project-field-label">认证方式</label>
                <div className="grid grid-cols-2 gap-3 mt-1">
                  <label
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      authType === 'key'
                        ? 'border-zinc-600 bg-zinc-800/80 text-foreground'
                        : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="edit-server-auth"
                      checked={authType === 'key'}
                      onChange={() => setAuthType('key')}
                      className="sr-only"
                    />
                    <div>
                      <div className="text-sm font-medium">私钥认证 (推荐)</div>
                      <div className="text-xs text-zinc-500 mt-0.5">使用本地 SSH 密钥免密登录</div>
                    </div>
                  </label>

                  <label
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      authType === 'password'
                        ? 'border-zinc-600 bg-zinc-800/80 text-foreground'
                        : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="edit-server-auth"
                      checked={authType === 'password'}
                      onChange={() => setAuthType('password')}
                      className="sr-only"
                    />
                    <div>
                      <div className="text-sm font-medium">密码认证</div>
                      <div className="text-xs text-zinc-500 mt-0.5">使用 SSH 账号密码连接</div>
                    </div>
                  </label>
                </div>
              </div>

              {authType === 'key' ? (
                <div className="col-span-2">
                  <label htmlFor="edit-server-key-path" className="project-field-label">
                    私钥文件路径（留空自动查找）
                  </label>
                  <input
                    id="edit-server-key-path"
                    type="text"
                    value={privateKeyPath}
                    onChange={(e) => setPrivateKeyPath(e.target.value)}
                    placeholder="例如：~/.ssh/id_ed25519 或 /Users/name/.ssh/id_rsa"
                    className="project-input project-path"
                  />
                  <label htmlFor="edit-server-key-passphrase" className="project-field-label mt-4">
                    私钥口令（仅加密私钥需要）
                  </label>
                  <input
                    id="edit-server-key-passphrase"
                    type="password"
                    autoComplete="off"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={server.hasPassphrase && privateKeyPath.trim() === (server.privateKeyPath || '') ? '留空沿用已保存的口令' : '私钥未加密时可留空'}
                    className="project-input"
                  />
                </div>
              ) : (
                <div className="col-span-2">
                  <label htmlFor="edit-server-password" className="project-field-label">
                    SSH 密码
                  </label>
                  <input
                    id="edit-server-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入服务器登录密码"
                    className="project-input font-mono"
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
              className="project-action border border-zinc-800 flex items-center gap-1.5 text-zinc-300 hover:text-foreground disabled:opacity-50 text-xs h-9"
            >
              {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{isTesting ? '正在测试...' : '测试连接'}</span>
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
                <span>保存修改</span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};
