import { validateDeployDirectories, type DeployDirectory } from '../shared/deployScope';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import url from 'url';
import fs from 'fs';
import path from 'path';
import { store } from './store';
import {
  testSshConnection,
  closePooledConnection,
  executeRemoteCommand,
  createSshShell,
  listRemoteDirectories,
  createRemoteDirectory,
  openNativeFolderPicker,
  revealInFinder,
} from './ssh';
import { compareProjectFiles, getSingleFileDiff } from './diff';
import { executeDeployment } from './deploy';
import { askAiAssistant, askAiAssistantStream } from './ai';

const app = express();
const desktopPort = 37321;
const desktopHost = `127.0.0.1:${desktopPort}`;
let desktopToken: string | undefined;

function allowsDesktopRequest(request: http.IncomingMessage) {
  if (!desktopToken) return true;
  const { host, origin, cookie } = request.headers;
  return host === desktopHost
    && (!origin || origin === `http://${desktopHost}`)
    && cookie?.split(';').some((entry) => entry.trim() === `deployer_session=${desktopToken}`);
}

const developmentCors = cors();
app.use((req, res, next) => {
  if (!desktopToken) return developmentCors(req, res, next);
  if (!allowsDesktopRequest(req)) {
    res.sendStatus(403);
    return;
  }
  next();
});
app.use(express.json());

const PORT = 3001;
const server = http.createServer(app);

// 挂载 WebSocket Server，专门处理真实 SSH 终端连接
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  if (!allowsDesktopRequest(request)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  const parsedUrl = url.parse(request.url || '', true);
  if (parsedUrl.pathname === '/ws/terminal') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

wss.on('connection', async (ws: WebSocket, request) => {
  const parsedUrl = url.parse(request.url || '', true);
  const serverId = parsedUrl.query.serverId as string;
  const cols = parseInt(parsedUrl.query.cols as string) || 80;
  const rows = parseInt(parsedUrl.query.rows as string) || 24;
  const cwd = parsedUrl.query.cwd as string;

  const targetServer = store.getServers().find((s) => s.id === serverId);
  if (!targetServer) {
    ws.send('\r\n\x1b[31m[错误] 未找到对应的 SSH 服务器资产配置，连接关闭。\x1b[0m\r\n');
    ws.close();
    return;
  }

  // 缓冲连接建立前客户端发送的数据
  let isReady = false;
  const messageQueue: any[] = [];
  let currentStream: any = null;

  const handleClientInput = (msg: any, stream: any) => {
    try {
      const text = msg.toString('utf-8');
      if (text.startsWith('{') && text.endsWith('}')) {
        try {
          const data = JSON.parse(text);
          if (data.type === 'resize' && data.cols && data.rows) {
            stream.setWindow(data.rows, data.cols, 0, 0);
            return;
          }
        } catch {}
      }
      stream.write(msg);
    } catch (err: any) {
      console.error('Error writing to SSH stream:', err);
    }
  };

  ws.on('message', (msg: any) => {
    if (!isReady || !currentStream) {
      messageQueue.push(msg);
      return;
    }
    handleClientInput(msg, currentStream);
  });

  try {
    const enableHighlight = parsedUrl.query.highlight !== 'false';
    const termType = enableHighlight ? 'xterm-256color' : 'xterm';

    const { conn, stream } = await createSshShell(targetServer, {
      term: termType,
      rows,
      cols,
    });
    if (ws.readyState !== WebSocket.OPEN) {
      conn.end();
      return;
    }
    currentStream = stream;
    isReady = true;

    // 清空缓存的消息
    while (messageQueue.length > 0) {
      const queued = messageQueue.shift();
      handleClientInput(queued, stream);
    }

    let initTimeout: NodeJS.Timeout | null = null;

    if (!enableHighlight) {
      // 未开启色彩高亮时：直通远程原始流
      stream.on('data', (chunk: Buffer) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(chunk.toString('utf-8'));
        }
      });
      if (cwd) {
        stream.write(`cd "${cwd.replace(/"/g, '\\"')}"\n`);
      }
    } else {
      let initialized = false;
      let initBuffer = '';
      const id = Date.now();
      const token = `__DEP_READY_${id}__`;

      initTimeout = setTimeout(() => {
        if (!initialized) {
          initialized = true;
          // 超时兜底：截取命令开始前的欢迎信息，绝不输出命令脚本
          const marker = 'export TERM=';
          const cmdIdx = initBuffer.indexOf(marker);
          const banner = cmdIdx > 0 ? initBuffer.slice(0, cmdIdx).replace(/[^\r\n]*$/, '') : '';
          if (banner && ws.readyState === WebSocket.OPEN) {
            ws.send(banner);
          }
          initBuffer = '';
        }
      }, 5000);

      stream.on('data', (chunk: Buffer) => {
        if (ws.readyState !== WebSocket.OPEN) return;

        const str = chunk.toString('utf-8');
        if (!initialized) {
          initBuffer += str;
          if (initBuffer.includes(token)) {
            if (initTimeout) clearTimeout(initTimeout);
            initialized = true;
            // 提取欢迎语（在命令被回显之前的内容）
            const marker = 'export TERM=';
            const cmdIdx = initBuffer.indexOf(marker);
            const banner = cmdIdx > 0 ? initBuffer.slice(0, cmdIdx).replace(/[^\r\n]*$/, '') : '';
            if (banner) {
              ws.send(banner);
            }
            // 提取 token 之后的真实彩色提示符
            const afterToken = initBuffer.slice(initBuffer.indexOf(token) + token.length).replace(/^[\r\n]+/, '');
            if (afterToken) {
              ws.send(afterToken);
            }
            initBuffer = '';
          }
          return;
        }

        ws.send(str);
      });

      const initCmds = [
        'export TERM=xterm-256color COLORTERM=truecolor CLICOLOR=1',
        "alias ls='ls --color=auto' 2>/dev/null",
        "alias ll='ls -lh --color=auto' 2>/dev/null",
        "alias la='ls -A --color=auto' 2>/dev/null",
        "alias grep='grep --color=auto' 2>/dev/null",
        "if [ -n \"$BASH_VERSION\" ]; then if [ \"$EUID\" = \"0\" ] || [ \"$(id -u 2>/dev/null)\" = \"0\" ]; then export PS1='[\\[\\033[01;31m\\]\\u\\[\\033[00m\\]@\\[\\033[01;36m\\]\\h\\[\\033[00m\\] \\[\\033[01;34m\\]\\W\\[\\033[00m\\]]# '; else export PS1='[\\[\\033[01;32m\\]\\u\\[\\033[00m\\]@\\[\\033[01;36m\\]\\h\\[\\033[00m\\] \\[\\033[01;34m\\]\\W\\[\\033[00m\\]]\\$ '; fi; fi",
        "if [ -n \"$ZSH_VERSION\" ]; then if [ \"$UID\" = \"0\" ] || [ \"$(id -u 2>/dev/null)\" = \"0\" ]; then export PS1='%{\\033[01;31m%}%n%{\\033[00m%}@%{\\033[01;36m%}%m%{\\033[00m%} %{\\033[01;34m%}%1~%{\\033[00m%}# '; else export PS1='%{\\033[01;32m%}%n%{\\033[00m%}@%{\\033[01;36m%}%m%{\\033[00m%} %{\\033[01;34m%}%1~%{\\033[00m%}$ '; fi; fi",
        cwd ? `cd "${cwd.replace(/"/g, '\\"')}"` : '',
        `printf "__DEP_READY_%s__" ${id}`,
      ]
        .filter(Boolean)
        .join('; ');

      stream.write(`${initCmds}\n`);
    }

    stream.on('close', () => {
      if (initTimeout) clearTimeout(initTimeout);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('\r\n\x1b[33mSSH 会话已关闭。\x1b[0m\r\n');
        ws.close();
      }
      conn.end();
    });

    ws.on('close', () => {
      try {
        stream.end();
        conn.end();
      } catch {}
    });

    conn.on('error', (err) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(`\r\n\x1b[31m[SSH 异常] ${err.message}\x1b[0m\r\n`);
      }
    });
  } catch (err: any) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(`\r\n\x1b[31m[SSH 连接失败] ${err.message || '未知错误'}\x1b[0m\r\n`);
      ws.close();
    }
  }
});

function validateProjectFolderId(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || !store.getProjectFolder(value)) {
    throw new Error('项目目录不存在');
  }
  return value;
}

app.get('/api/project-folders', (_req, res) => {
  res.json(store.getProjectFolders());
});

app.post('/api/project-folders', (req, res) => {
  try {
    const parentId = validateProjectFolderId(req.body.parentId) ?? null;
    res.status(201).json(store.addProjectFolder(parentId, req.body.name));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.patch('/api/project-folders/:id', (req, res) => {
  try {
    const folder = store.renameProjectFolder(req.params.id, req.body.name);
    if (!folder) return res.status(404).json({ error: '项目目录不存在' });
    res.json(folder);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

// 1. 项目接口
app.get('/api/projects', (_req, res) => {
  res.json(store.getProjects());
});

app.post('/api/projects', (req, res) => {
  const { name, localPath, serverId, serverPath, ignorePatterns, postHookCommands } = req.body;
  let folderId: string | null | undefined;
  let deployDirectories: DeployDirectory[] | undefined;
  try {
    folderId = validateProjectFolderId(req.body.folderId);
    deployDirectories = validateDeployDirectories(req.body.deployDirectories);
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
  if (!name || !localPath || !serverId || !serverPath) {
    return res.status(400).json({ error: '缺少必填字段' });
  }

  const newProject = store.addProject({
    name,
    folderId,
    localPath,
    serverId,
    serverPath,
    ignorePatterns: ignorePatterns || [],
    deployDirectories,
    postHookCommands: postHookCommands || [],
  });
  res.json(newProject);
});

app.patch('/api/projects/:id/position', (req, res) => {
  try {
    const folderId = validateProjectFolderId(req.body.folderId);
    if (folderId === undefined) return res.status(400).json({ error: '请选择项目目录' });
    const { relativeTo } = req.body;
    if (relativeTo !== undefined && (
      typeof relativeTo?.projectId !== 'string' || !['before', 'after'].includes(relativeTo?.side)
    )) {
      return res.status(400).json({ error: '项目排序位置无效' });
    }
    const projectIds = store.placeProject(req.params.id, { folderId, relativeTo });
    if (!projectIds) return res.status(404).json({ error: '项目未找到' });
    res.json(projectIds);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.put('/api/projects/:id', (req, res) => {
  const { name, localPath, serverId, serverPath, ignorePatterns, postHookCommands } = req.body;
  let folderId: string | null | undefined;
  let deployDirectories: DeployDirectory[] | undefined;
  try {
    folderId = validateProjectFolderId(req.body.folderId);
    deployDirectories = validateDeployDirectories(req.body.deployDirectories);
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
  const updated = store.updateProject(req.params.id, {
    name,
    folderId,
    localPath,
    serverId,
    serverPath,
    ignorePatterns,
    ...(deployDirectories !== undefined && { deployDirectories }),
    postHookCommands,
  });
  if (!updated) {
    return res.status(404).json({ error: '项目未找到' });
  }
  res.json(updated);
});

app.delete('/api/projects/:id', (req, res) => {
  store.deleteProject(req.params.id);
  res.json({ success: true });
});

// 2. 服务器资产接口
function serializeServer({ passphrase, ...server }: ReturnType<typeof store.getServers>[number]) {
  return { ...server, hasPassphrase: Boolean(passphrase) };
}

app.get('/api/servers', (_req, res) => {
  res.json(store.getServers().map(serializeServer));
});

app.post('/api/servers', (req, res) => {
  const { name, host, port, username, authType, password, privateKeyPath, passphrase } = req.body;
  if (!name || !host) {
    return res.status(400).json({ error: '主机名称与地址不可为空' });
  }

  const newServer = store.addServer({
    name,
    host,
    port: Number(port) || 22,
    username: username || 'root',
    authType: authType || 'key',
    password,
    privateKeyPath,
    passphrase: authType !== 'password' && typeof passphrase === 'string' ? passphrase : undefined,
  });
  res.json(serializeServer(newServer));
});

app.post('/api/servers/test', async (req, res) => {
  const { serverId, host, port, username, authType, password, privateKeyPath, passphrase } = req.body;
  try {
    const savedServer = serverId ? store.getServers().find(server => server.id === serverId) : undefined;
    const savedPassphrase = savedServer?.authType === 'key' &&
      (savedServer.privateKeyPath || '') === (privateKeyPath || '') ? savedServer.passphrase : undefined;
    const result = await testSshConnection({
      id: 'test',
      name: 'test',
      host,
      port: Number(port) || 22,
      username: username || 'root',
      authType: authType || 'key',
      password,
      privateKeyPath,
      passphrase: typeof passphrase === 'string' ? passphrase : savedPassphrase,
    });
    res.json(result);
  } catch (err: any) {
    res.json({ success: false, pingMs: 0, message: err.message });
  }
});

app.put('/api/servers/:id', (req, res) => {
  const { name, host, port, username, authType, password, privateKeyPath, passphrase } = req.body;
  if (!name || !host) {
    return res.status(400).json({ error: '主机名称与地址不可为空' });
  }

  const previous = store.getServers().find(server => server.id === req.params.id);
  const updated = store.updateServer(req.params.id, {
    name,
    host,
    port: Number(port) || 22,
    username: username || 'root',
    authType: authType || 'key',
    password: password !== undefined ? password : undefined,
    privateKeyPath: privateKeyPath !== undefined ? privateKeyPath : undefined,
    passphrase: authType === 'password' ? undefined
      : typeof passphrase === 'string' ? passphrase
      : (previous?.privateKeyPath || '') === (privateKeyPath || '') ? previous?.passphrase : undefined,
  });

  if (!updated) {
    return res.status(404).json({ error: '服务器不存在' });
  }

  if (previous) closePooledConnection(previous);
  res.json(serializeServer(updated));
});

app.delete('/api/servers/:id', (req, res) => {
  store.deleteServer(req.params.id);
  res.json({ success: true });
});

// 3. 差异比对接口
app.get('/api/projects/:id/diff', async (req, res) => {
  const project = store.getProjects().find((p) => p.id === req.params.id);
  if (!project) {
    return res.status(404).json({ error: '项目未找到' });
  }

  const server = store.getServers().find((s) => s.id === project.serverId);
  if (!server) {
    return res.status(404).json({ error: '关联的服务器未找到' });
  }

  try {
    const result = await compareProjectFiles(project, server);
    store.updateProject(project.id, { diffCount: result.diffFiles.length });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. 单文件行级差异接口
app.get('/api/projects/:id/file-diff', async (req, res) => {
  const project = store.getProjects().find((p) => p.id === req.params.id);
  const filePath = req.query.path as string;

  if (!project || !filePath) {
    return res.status(400).json({ error: '缺少项目或文件路径' });
  }

  const server = store.getServers().find((s) => s.id === project.serverId);
  if (!server) {
    return res.status(404).json({ error: '关联的服务器未找到' });
  }

  try {
    const formatted = req.query.formatted !== 'false';
    const result = await getSingleFileDiff(project, server, filePath, { formatted });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. 一键部署接口（支持 NDJSON 实时进度流式传输）
app.post('/api/projects/:id/deploy', async (req, res) => {
  const project = store.getProjects().find((p) => p.id === req.params.id);
  const { filePaths, postHookCommand } = req.body;

  if (!project) {
    return res.status(404).json({ error: '项目未找到' });
  }

  const server = store.getServers().find((s) => s.id === project.serverId);
  if (!server) {
    return res.status(404).json({ error: '关联的服务器未找到' });
  }

  // 开启 NDJSON 流式响应
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const sendEvent = (event: any) => {
    try {
      res.write(JSON.stringify(event) + '\n');
      if (typeof (res as any).flush === 'function') {
        (res as any).flush();
      }
    } catch {}
  };

  try {
    const result = await executeDeployment(
      project,
      server,
      filePaths || [],
      postHookCommand,
      (event) => {
        sendEvent(event);
      }
    );

    store.updateProject(project.id, {
      diffCount: 0,
      lastDeployedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });

    sendEvent({ type: 'done', ...result });
    res.end();
  } catch (err: any) {
    sendEvent({ type: 'error', error: err.message });
    res.end();
  }
});

// 6. 真实远程命令执行接口
app.post('/api/terminal/exec', async (req, res) => {
  const { serverId, command } = req.body;
  const server = store.getServers().find((s) => s.id === serverId);

  if (!server) {
    return res.status(404).json({ error: '服务器未找到' });
  }

  try {
    const result = await executeRemoteCommand(server, command);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7. 真实 AI 助手对话接口
app.post('/api/ai/chat', async (req, res) => {
  const { question, projectName, serverName, providerId, model, history, enableThinking } = req.body;
  try {
    const reply = await askAiAssistant(question, { projectName, serverName, providerId, model, history, enableThinking });
    res.json({ reply });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/chat/stream', async (req, res) => {
  const { question, projectName, serverName, providerId, model, history, enableThinking } = req.body;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    for await (const chunk of askAiAssistantStream(
      question,
      { projectName, serverName, providerId, model, history, enableThinking },
      abortController.signal
    )) {
      if (res.writableEnded || abortController.signal.aborted) break;
      res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
    }
    if (!res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (err: any) {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: err.message || 'Stream error' })}\n\n`);
      res.end();
    }
  }
});

// 8. AI 配置接口
app.get('/api/settings/ai', (_req, res) => {
  res.json(store.getAiConfig());
});

app.post('/api/settings/ai', (req, res) => {
  store.saveAiConfig(req.body);
  res.json({ success: true });
});

app.post('/api/settings/ai/test', async (req, res) => {
  const { apiKey, baseURL, model } = req.body;
  if (!apiKey || !baseURL) {
    return res.status(400).json({ success: false, message: '请先填写接口地址与 API Key' });
  }
  const startTime = Date.now();
  try {
    const url = `${baseURL.replace(/\/+$/, '')}/chat/completions`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || 'deepseek-chat',
        messages: [{ role: 'user', content: 'Say hello in 2 words.' }],
        max_tokens: 10,
      }),
    });
    const pingMs = Date.now() - startTime;
    if (!response.ok) {
      const errText = await response.text();
      let msg = errText;
      try {
        const json = JSON.parse(errText);
        msg = json.error?.message || json.message || errText;
      } catch {}
      return res.status(response.status).json({ success: false, pingMs, message: `模型响应失败 (${response.status}): ${msg.slice(0, 150)}` });
    }
    const json: any = await response.json();
    const reply = json.choices?.[0]?.message?.content || 'ok';
    return res.json({ success: true, pingMs, message: `连接成功！响应: "${reply.trim().slice(0, 50)}"` });
  } catch (err: any) {
    const pingMs = Date.now() - startTime;
    return res.status(500).json({ success: false, pingMs, message: `连接失败: ${err.message}` });
  }
});

// 9. 本地访达/文件资源管理器目录选择接口
app.post('/api/utils/select-local-dir', async (_req, res) => {
  try {
    const selectedPath = await openNativeFolderPicker();
    res.json({ success: true, path: selectedPath });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9.1 唤起本地操作系统文件管理器定位指定目录 (在访达/资源管理器中显示)
app.post('/api/utils/reveal-in-finder', async (req, res) => {
  const { path: targetPath } = req.body;
  if (!targetPath) {
    return res.status(400).json({ success: false, message: '路径不能为空' });
  }
  try {
    const ok = await revealInFinder(targetPath);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 10. 远程服务器目录浏览接口
app.get('/api/ssh/browse-dirs', async (req, res) => {
  const serverId = req.query.serverId as string;
  const dirPath = (req.query.path as string) || '/';

  const targetServer = store.getServers().find((s) => s.id === serverId);
  if (!targetServer) {
    return res.status(404).json({ error: 'Server not found' });
  }

  try {
    const result = await listRemoteDirectories(targetServer, dirPath);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 11. 远程服务器创建目录接口
app.post('/api/ssh/mkdir', async (req, res) => {
  const { serverId, path: dirPath } = req.body;
  const targetServer = store.getServers().find((s) => s.id === serverId);
  if (!targetServer) {
    return res.status(404).json({ error: 'Server not found' });
  }

  try {
    const result = await createRemoteDirectory(targetServer, dirPath);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 12. 读取本地项目的 .gitignore 规则
app.post('/api/utils/read-gitignore', async (req, res) => {
  const { localPath } = req.body;
  if (!localPath || typeof localPath !== 'string') {
    return res.status(400).json({ success: false, error: '缺少本地路径' });
  }

  try {
    const gitignorePath = path.join(localPath, '.gitignore');
    if (!fs.existsSync(gitignorePath)) {
      return res.json({ success: true, exists: false, patterns: [] });
    }

    const content = await fs.promises.readFile(gitignorePath, 'utf-8');
    const patterns = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));

    const uniquePatterns = Array.from(new Set(patterns));
    res.json({ success: true, exists: true, patterns: uniquePatterns });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export function startDesktopServer(frontendPath: string, token: string): Promise<string> {
  desktopToken = token;
  app.use(express.static(frontendPath));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(desktopPort, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(`http://${desktopHost}`);
    });
  });
}

if (!process.versions.electron) {
  server.listen(PORT, () => {
    console.log(`Backend server with WebSocket running on http://localhost:${PORT}`);
  });
}
