// 数分智学伴 V2 · 三轨双通道 SSE 流式客户端 + 多模态诚实降级 + 离线示例回放兜底
window.SX_API = (function () {
  // 答辩期临时限流代理默认地址（负责人部署 Cloudflare Worker 后只需填入此处或在“API 设置”配置即可）
  // 留空且用户未配置代理时使用离线示例。
  const DEFAULT_PROXY_URL = window.SX_PROXY_URL || '';
  const DEFAULT_BYOK_BASE = 'https://api.deepseek.com';
  const DEFAULT_BYOK_MODEL = 'deepseek-flash';

  const channelStatus = {
    mode: 'checking', // 'byok' | 'proxy' | 'offline'
    proxyOnline: false,
    visionSupported: false,
    model: DEFAULT_BYOK_MODEL,
    message: '正在检测通道…'
  };

  function getProxyBase(customProxyUrl) {
    const u = (customProxyUrl || DEFAULT_PROXY_URL || '').trim().replace(/\/+$/, '');
    return u;
  }

  function completionURL(base) {
    const u = new URL(base.trim());
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) {
      throw new Error('Base URL 必须是有效的 HTTP(S) API 地址');
    }
    const path = u.pathname.replace(/\/+$/, '');
    u.pathname = path.endsWith('/chat/completions') ? path : path + '/chat/completions';
    return u.href;
  }

  async function probeChannel(settings) {
    if (settings.apiKey) {
      channelStatus.mode = 'byok';
      channelStatus.proxyOnline = false;
      channelStatus.model = settings.apiModel || DEFAULT_BYOK_MODEL;
      channelStatus.visionSupported = settings.apiVision || /^(deepseek-flash)$/i.test(channelStatus.model) ||
        /(gpt-4o|gpt-4\.1|gemini|(?:^|[-_/])vl(?:$|[-_/])|vision)/i.test(channelStatus.model);
      channelStatus.message = `自定义 Key 直连（${channelStatus.model}）`;
      return { ...channelStatus };
    }

    const proxyBase = getProxyBase(settings.proxyUrl);
    if (proxyBase) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(proxyBase + '/api/health', { signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) {
          const data = await r.json();
          if (data && data.ok && data.demoEnabled) {
            channelStatus.mode = 'proxy';
            channelStatus.proxyOnline = true;
            channelStatus.visionSupported = !!data.visionSupported;
            channelStatus.model = data.model || 'deepseek-chat';
            channelStatus.message = `演示代理在线（${channelStatus.model}）`;
            return { ...channelStatus };
          }
        }
      } catch (e) {
        // fallback below
      }
    }

    channelStatus.mode = 'offline';
    channelStatus.proxyOnline = false;
    channelStatus.visionSupported = false;
    channelStatus.model = 'offline-demo';
    channelStatus.message = '本地练习，可在 AI 设置中连接助教';
    return { ...channelStatus };
  }

  // 解析 OpenAI 兼容 SSE 流（同时兼容非流式 JSON 返回）
  async function readStreamResponse(response, onToken, signal) {
    const ct = (response.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/event-stream')) {
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content || data?.reply || '';
      if (!content) throw new Error('模型未返回有效内容');
      onToken(content, content);
      return content;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    while (true) {
      if (signal && signal.aborted) {
        try { reader.cancel(); } catch (_) {}
        break;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          const delta = obj?.choices?.[0]?.delta?.content ?? obj?.choices?.[0]?.message?.content ?? '';
          if (delta) {
            fullText += delta;
            onToken(delta, fullText);
          }
        } catch (_) {
          // ignore malformed keepalive chunks
        }
      }
    }

    if (!fullText) throw new Error('流式响应为空，请重试');
    return fullText;
  }

  // 构建安全的消息体：对纯文本模型绝不发 image_url（彻底杜绝 DeepSeek HTTP 400 报错！）
  function buildSafeUserContent(userText, attachments, visionSupported) {
    let text = userText || '请阅读我提交的内容，并按当前模式回答。';
    const imageUrls = [];
    const skippedImages = [];

    (attachments || []).forEach(att => {
      if (att.kind === 'pdf') {
        if (att.text) {
          text += `\n\n【PDF 提取文本：${att.name}】\n${att.text}`;
        }
        if (att.images && att.images.length) {
          if (visionSupported) {
            att.images.forEach(img => imageUrls.push(img));
          } else {
            skippedImages.push(`${att.name}（扫描页）`);
          }
        }
      } else if (att.kind === 'image') {
        if (visionSupported) {
          imageUrls.push(att.dataUrl);
        } else {
          skippedImages.push(att.name);
        }
      }
    });

    if (imageUrls.length > 0 && visionSupported) {
      return {
        content: [
          { type: 'text', text },
          ...imageUrls.map(url => ({ type: 'image_url', image_url: { url } }))
        ],
        skippedImages
      };
    }

    return { content: text, skippedImages };
  }

  // 本地作答由 app.js 处理。此处只转发在线请求。
  async function streamChat({ mode, userText, attachments, history, currentQuestion, matchedChapters, settings, onToken, signal }) {
    const status = await probeChannel(settings);
    signal?.throwIfAborted();
    const { content, skippedImages } = buildSafeUserContent(userText, attachments, status.visionSupported);
    if (skippedImages.length) {
      throw new Error('当前通道无法读取图片。请在「API 设置」连接视觉模型，或移除图片后发送文字题干。');
    }

    if (status.mode === 'offline') {
      throw new Error('未连接模型。可使用本地提示和参考解法。');
    }

    const whitelistSnippet = window.SX_PROMPTS.buildWhitelistPromptSnippet(matchedChapters, currentQuestion);
    const sysPrompt = [
      window.SX_PROMPTS.SYSTEM_PROMPT,
      window.SX_PROMPTS.MODE_PROMPTS[mode] || window.SX_PROMPTS.MODE_PROMPTS['引导式解题'],
      whitelistSnippet
    ].filter(Boolean).join('\n\n');

    const recentHistory = (history || []).slice(-10);
    const imageContext = Array.isArray(content) ? -1 : recentHistory.findLastIndex(m =>
      m.role === 'user' && m.attachments?.some(a => a.dataUrl || a.images?.length));
    const trimmedHist = recentHistory.map((m, index) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: buildSafeUserContent(String(m.text || '').slice(0, 3000), index === imageContext ? m.attachments : [], status.visionSupported).content
    }));

    const payload = {
      model: status.model,
      temperature: 0.3,
      max_tokens: 2200,
      stream: true,
      messages: [
        { role: 'system', content: sysPrompt },
        ...trimmedHist,
        { role: 'user', content }
      ]
    };

    if (status.mode === 'byok') {
      const url = completionURL(settings.apiBase || DEFAULT_BYOK_BASE);
      if (new URL(url).hostname === 'api.deepseek.com' && status.model === DEFAULT_BYOK_MODEL) {
        payload.thinking = { type: 'disabled' };
      }
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + settings.apiKey
        },
        body: JSON.stringify(payload),
        signal
      });
      if (!r.ok) {
        let msg = `HTTP ${r.status}`;
        try {
          const err = await r.json();
          msg += '：' + (err?.error?.message || err?.error || '请求失败');
        } catch (_) {}
        throw new Error(msg);
      }
      const text = await readStreamResponse(r, onToken, signal);
      return { text, isOffline: false, skippedImages };
    }

    // 演示代理模式
    const proxyBase = getProxyBase(settings.proxyUrl);
    const r = await fetch(proxyBase + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode,
        stream: true,
        messages: [...trimmedHist, { role: 'user', content }],
        whitelistSnippet
      }),
      signal
    });
    if (!r.ok) {
      let msg = `演示代理返回 HTTP ${r.status}`;
      try {
        const err = await r.json();
        msg += '：' + (err?.error || err?.message || '请稍后重试或切换自定义 Key');
      } catch (_) {}
      throw new Error(msg);
    }
    const text = await readStreamResponse(r, onToken, signal);
    return { text, isOffline: false, skippedImages };
  }

  return {
    DEFAULT_PROXY_URL,
    DEFAULT_BYOK_BASE,
    DEFAULT_BYOK_MODEL,
    completionURL,
    probeChannel,
    streamChat,
    getStatus: () => ({ ...channelStatus })
  };
})();
