import { store, AiProvider } from './store';

function buildSystemPrompt(context?: { projectName?: string; serverName?: string; enableThinking?: boolean }): string {
  const project = context?.projectName ? `项目: ${context.projectName}` : '';
  const server = context?.serverName ? `目标服务器: ${context.serverName}` : '';
  const env = [project, server].filter(Boolean).join(' | ');

  const thinkingGuide = context?.enableThinking
    ? `\n6. 深度思考模式已开启：请在回答前进行深入透彻的推演与风险论证，将思考过程置于 <think>...</think> 标签内（若模型原生支持 reasoning 则自然输出），思考完毕后在正文给出精炼、条理清晰的结论。`
    : `\n6. 极速直接模式：严禁冗长铺垫和思考链，直接输出核心结论与可执行命令/步骤。`;

  return `你是一个嵌入在代码增量部署与 SSH 运维工具 Relay 中的专家级 AI 助手。${env ? `当前上下文: [${env}]。` : ''}
你的核心职责是协助开发者进行代码变更总结、部署风险预检、Linux/SSH 命令生成与故障排查。

回答规范：
1. 聚焦部署与运维：严禁废话寒暄与过度铺垫，直接给出结构化、高价值的专业建议。
2. Shell 命令输出：凡是可以在远程 Linux 终端执行的命令，必须置于独立的 \`\`\`bash 或 \`\`\`sh 代码块中，便于用户一键发送到终端执行。
3. 变更总结场景：按【核心改动概览】、【主要变动清单】、【建议 Commit Message】清晰分节整理。
4. 风险排查场景：指出是否存在敏感信息（秘钥/未脱敏配置）、高风险改动，并标注风险等级（高/中/低）及预防措施。
5. 篇幅控制：严格遵循精简原则，结论先行。分点说明控制在 3~5 点以内，单次回答核心字数保持在 300~500 字，拒绝冗长套话。${thinkingGuide}`;
}

function getFallbackReply(question: string, provider?: AiProvider, model?: string): string {
  const q = question.toLowerCase();
  if (q.includes('8080') || q.includes('端口') || q.includes('port')) {
    return `检测到端口相关问题：\n1. 检查端口占用：\`lsof -i :8080\` 或 \`netstat -tuln | grep 8080\`\n2. 若为反向代理，请同步修改 Nginx 中的 \`proxy_pass http://127.0.0.1:8080;\` 并执行 \`nginx -s reload\`。`;
  }
  if (q.includes('pm2') || q.includes('进程') || q.includes('重启')) {
    return `常用 PM2 进程命令：\n• 查看状态：\`pm2 status\`\n• 重启应用：\`pm2 reload all\` 或 \`pm2 restart <app_name>\`\n• 实时日志：\`pm2 logs --lines 100\``;
  }
  if (q.includes('权限') || q.includes('permission') || q.includes('denied')) {
    return `权限修复建议：\n• 查看当前目录权限：\`ls -ld <path>\`\n• 修改目录归属：\`chown -R www-data:www-data /var/www/...\`\n• 赋予可写权限：\`chmod -R 755 /var/www/...\``;
  }

  return `收到你的提问: "${question}"。\n当前提供商: ${provider?.name || '默认'}，模型: ${model || '未指定'}。\n你可以在设置中配置 API Key，或者直接在上方终端执行排查命令。`;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiRequestContext {
  projectName?: string;
  serverName?: string;
  recentLogs?: string;
  providerId?: string;
  model?: string;
  history?: ChatTurn[];
  enableThinking?: boolean;
}

function buildMessagesPayload(
  question: string,
  context?: AiRequestContext
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    {
      role: 'system',
      content: buildSystemPrompt(context),
    },
  ];

  if (context?.history && Array.isArray(context.history)) {
    // 携带最近最多 10 轮历史对话（20 条），过滤空内容
    const validHistory = context.history
      .filter((h) => (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
      .slice(-20);

    for (const h of validHistory) {
      messages.push({
        role: h.role,
        content: h.content.trim(),
      });
    }
  }

  messages.push({
    role: 'user',
    content: question,
  });

  return messages;
}

/**
 * 根据目标模型与深度思考开关配置请求体参数：
 * - 魔搭/智谱 GLM 系列（如 GLM-5.3-Flash）开启需同时传 enable_thinking: true 与 thinking: { type: 'enabled' }，
 *   关闭时仅传 enable_thinking: false 会被忽略，必须追加 thinking: { type: 'disabled' } 与 reasoning_effort: 'low'；
 * - 通义千问 Qwen 等模型开启传 enable_thinking: true + reasoning_effort: 'medium'，
 *   关闭时只能传 enable_thinking: false（传 reasoning_effort: 'low' 会触发 400 参数冲突）。
 */
function applyThinkingParams(
  requestPayload: Record<string, any>,
  model: string,
  enableThinking?: boolean
): void {
  if (enableThinking === undefined) return;
  const isGlm = model.toLowerCase().includes('glm');

  if (enableThinking) {
    requestPayload.enable_thinking = true;
    requestPayload.reasoning_effort = 'medium';
    if (isGlm) {
      requestPayload.thinking = { type: 'enabled' };
    }
  } else {
    requestPayload.enable_thinking = false;
    if (isGlm) {
      requestPayload.thinking = { type: 'disabled' };
      requestPayload.reasoning_effort = 'low';
    }
  }
}

export async function askAiAssistant(
  question: string,
  context?: AiRequestContext
): Promise<string> {
  const aiConfig = store.getAiConfig();

  let provider: AiProvider | undefined;
  if (context?.providerId) {
    provider = (aiConfig.providers || []).find((p) => p.id === context.providerId);
  }
  if (!provider) {
    provider = (aiConfig.providers || []).find((p) => p.id === aiConfig.activeId) || aiConfig.providers?.[0];
  }

  const baseURL = provider?.baseURL || aiConfig.baseURL;
  const apiKey = provider?.apiKey || aiConfig.apiKey;
  const model = context?.model || provider?.model || aiConfig.model || 'deepseek-chat';

  // 若用户配置了真实 OpenAI / DeepSeek / 通义千问 / 魔搭 API
  if (apiKey && baseURL) {
    try {
      const requestPayload: Record<string, any> = {
        model,
        messages: buildMessagesPayload(question, context),
        max_tokens: context?.enableThinking ? 4096 : 2048,
      };

      applyThinkingParams(requestPayload, model, context?.enableThinking);

      const response = await fetch(`${baseURL.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestPayload),
      });

      if (response.ok) {
        const json: any = await response.json();
        const choice = json.choices?.[0];
        const reasoning = choice?.message?.reasoning_content || choice?.message?.reasoning;
        const content = choice?.message?.content || '';
        if (reasoning && context?.enableThinking !== false && !content.includes('<think>')) {
          return `<think>${reasoning}</think>\n\n${content}`;
        }
        return content || '未能解析到 AI 回复内容。';
      }
      const errText = await response.text();
      console.warn(`AI API returned error ${response.status}:`, errText);
      try {
        const errJson = JSON.parse(errText);
        const errMessage = errJson.error?.message || errJson.message;
        if (errMessage) {
          return `AI 接口返回错误 (${response.status}): ${errMessage}`;
        }
      } catch {}
    } catch (err: any) {
      console.warn('AI API request failed, fallback to local rule engine:', err.message);
    }
  }

  return getFallbackReply(question, provider, model);
}

export async function* askAiAssistantStream(
  question: string,
  context?: AiRequestContext,
  signal?: AbortSignal
): AsyncGenerator<string, void, unknown> {
  const aiConfig = store.getAiConfig();

  let provider: AiProvider | undefined;
  if (context?.providerId) {
    provider = (aiConfig.providers || []).find((p) => p.id === context.providerId);
  }
  if (!provider) {
    provider = (aiConfig.providers || []).find((p) => p.id === aiConfig.activeId) || aiConfig.providers?.[0];
  }

  const baseURL = provider?.baseURL || aiConfig.baseURL;
  const apiKey = provider?.apiKey || aiConfig.apiKey;
  const model = context?.model || provider?.model || aiConfig.model || 'deepseek-chat';

  if (apiKey && baseURL) {
    try {
      const requestPayload: Record<string, any> = {
        model,
        stream: true,
        max_tokens: context?.enableThinking ? 4096 : 2048,
        messages: buildMessagesPayload(question, context),
      };

      applyThinkingParams(requestPayload, model, context?.enableThinking);

      const response = await fetch(`${baseURL.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestPayload),
        signal,
      });

      if (!response.ok) {
        const errText = await response.text();
        let errMsg = errText;
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.error?.message || errJson.message || errText;
        } catch {}
        yield `AI 接口返回错误 (${response.status}): ${errMsg}`;
        return;
      }

      if (!response.body) {
        yield 'AI 接口未返回响应流。';
        return;
      }

      let buffer = '';
      const decoder = new TextDecoder('utf-8');
      let hasOpenedThink = false;
      let hasClosedThink = false;
      const allowThinking = context?.enableThinking !== false;

      const parseSseData = (dataStr: string): string[] => {
        const out: string[] = [];
        try {
          const data = JSON.parse(dataStr);
          const delta = data.choices?.[0]?.delta;
          const reasoning = delta?.reasoning_content || delta?.reasoning;
          const content = delta?.content;

          if (reasoning && allowThinking) {
            if (!hasOpenedThink) {
              out.push('<think>');
              hasOpenedThink = true;
            }
            out.push(reasoning);
          }

          if (content) {
            if (hasOpenedThink && !hasClosedThink) {
              out.push('</think>\n\n');
              hasClosedThink = true;
            }
            out.push(content);
          }
        } catch {}
        return out;
      };

      for await (const chunk of response.body as any) {
        if (signal?.aborted) return;
        buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;
          if (trimmed === 'data: [DONE]') {
            if (hasOpenedThink && !hasClosedThink) {
              yield '</think>\n\n';
              hasClosedThink = true;
            }
            return;
          }
          if (trimmed.startsWith('data: ')) {
            for (const part of parseSseData(trimmed.slice(6))) {
              yield part;
            }
          }
        }
      }

      if (buffer.trim()) {
        const trimmed = buffer.trim();
        if (trimmed.startsWith('data: ') && trimmed !== 'data: [DONE]') {
          for (const part of parseSseData(trimmed.slice(6))) {
            yield part;
          }
        }
      }

      if (hasOpenedThink && !hasClosedThink) {
        yield '</think>\n\n';
        hasClosedThink = true;
      }
      return;
    } catch (err: any) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      console.warn('AI stream failed:', err.message);
      yield `AI 请求异常: ${err.message}`;
      return;
    }
  }

  yield getFallbackReply(question, provider, model);
}
