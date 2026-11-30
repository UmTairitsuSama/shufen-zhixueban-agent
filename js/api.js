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
    channelStatus.message = '离线示例模式（可配 Key 或演示代理）';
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

  // 离线完整示例回放（醒目标明“离线示例模式·非实时 AI 生成”）
  function buildOfflineDemoReply(mode, userText, currentQuestion, matchedChapters) {
    const t = String(userText || '');
    const refTag = matchedChapters && matchedChapters[0] ? `\n\n[REF:${matchedChapters[0].id}]` : '';

    if (window.SX_PROMPTS.isOutOfScope(t)) {
      return '这个内容暂时超出本智能体设定的单变量微积分范围（MIT 18.01 第 0–36 章）。目前我可以帮助你学习极限、连续、导数、微分、中值定理、泰勒公式以及单变量积分与级数。';
    }

    // 针对答辩主线第 13 章 A1（输入 c=6 混淆斜率与横坐标）
    if ((currentQuestion && currentQuestion.id === 'ch13-a1') || (/x\^?2|中值定理/.test(t) && /6|斜率/.test(t))) {
      if (mode === '解答批改') {
        return `### 离线演示批改（第 13 章 A1 · 拉格朗日中值定理）

**先独立核验标准答案**：$f(x)=x^2$ 在 $[1,5]$ 上连续、在 $(1,5)$ 内可导，割线斜率为 $\\frac{f(5)-f(1)}{5-1}=\\frac{25-1}{4}=6$；由 $f'(c)=2c=6$ 得 **$c=3\\in(1,5)$**。

| 步骤 | 应得分 | 学生得分 | 说明 |
|---|---:|---:|---|
| 1. 验证闭区间连续与开区间可导 | 2 | 0 | 未显式写出 $[1,5]$ 连续与 $(1,5)$ 可导 |
| 2. 计算两端点平均斜率 | 3 | 3 | 算出 $\\frac{f(5)-f(1)}{5-1}=6$ 正确 |
| 3. 建立等式 $f'(c)=6$ 并解出 $c$ | 3 | 0 | **首错位置**：把平均斜率 $6$ 直接当成中值点 $c=6$，未解方程 $2c=6$ |
| 4. 检验 $c\\in(1,5)$ | 2 | 0 | $6\\notin(1,5)$，超出开区间范围 |
| 合计 | 10 | 3 | 概念混淆：将割线斜率与切点横坐标混为一谈 |

**第一处错误位置**：第 3 步（错误类型：**概念错误 / 区间核验缺失**）。  
**追问**：如果切点横坐标 $c$ 必须落在开区间 $(1,5)$ 内，而 $f'(x)=2x$，那么满足 $f'(c)=6$ 的 $c$ 应该等于多少？\n\n[REF:ch13]`;
      }
      return `先停一步检查一个非常关键的几何直觉：

你算出的 **$6$** 确实是区间 $[1,5]$ 上的**平均斜率（割线斜率）**：
$$\\frac{f(5)-f(1)}{5-1}=\\frac{25-1}{4}=6.$$

但是拉格朗日中值定理的结论写的是：存在 $c\\in(1,5)$，使得 **$f'(c)=6$**——注意 $6$ 是切线的**斜率**，而且 $6$ 根本不在开区间 $(1,5)$ 里面！

👉 **下一步请你完成**：先写出 $f(x)=x^2$ 的导函数 $f'(c)$，再令 $f'(c)=6$，看看解出的中值点 $c$ 是否落在 $(1,5)$ 内？\n\n[REF:ch13]`;
    }

    // 针对第 2 章第 11 题（连续与可导）
    if ((currentQuestion && currentQuestion.id === 'ch02-ex11') || (/连续/.test(t) && /可导/.test(t))) {
      return `你把可去间断点补值为 $a=2$ 是正确迈出的第一步，因为 $\\lim_{x\\to 1}\\frac{x^2-1}{x-1}=2$。

⚠️ 但请特别注意逻辑红线：**“在一点连续”不能直接推出“在该点可导”**（经典反例是 $f(x)=|x|$ 在 $x=0$ 处连续但不可导）。

👉 **下一步请你完成**：补上 $f(1)=2$ 后，请你用**导数定义（差商极限）** $\\lim_{h\\to 0}\\frac{f(1+h)-f(1)}{h}$ 严格验证 $f'(1)$ 是否存在。\n\n[REF:ch2]`;
    }

    // 针对 K03 (sin x - x)/x^3 批改演示
    if (/sin\s*x\s*[-−]\s*x/.test(t) && /x\^?3/.test(t)) {
      return `### 离线演示核验（K03 · 泰勒展开阶数与符号）

因为分母是 $x^3$，且分子 $\\sin x - x$ 中一次项相消，必须将 $\\sin x$ 在 $x=0$ 处展开到 **三阶**（带佩亚诺余项）：
$$\\sin x = x - \\frac{x^3}{6} + o(x^3).$$
代入得：
$$\\lim_{x\\to 0}\\frac{\\sin x - x}{x^3} = \\lim_{x\\to 0}\\frac{-\\frac{1}{6}x^3 + o(x^3)}{x^3} = -\\frac{1}{6}.$$

注意三阶项系数是 **$-\\frac{1}{6}$**（不是 $+\\frac{1}{6}$）。你能写出 $\\cos x$ 展开到二阶时的符号吗？\n\n[REF:ch35]`;
    }

    // 通用模式离线引导
    const genericByMode = {
      '概念探究': `我们可以按「直观 → 严格定义/条件 → 例题 → 常见错辨与反例 → 自测」五步拆解这个问题。\n\n先确认第一步：**在你印象中，本题最核心的定义或定理前提条件是什么？** 请结合右侧「学案伴读」写出一句你自己的理解。`,
      '引导式解题': `我们先不直接看答案，一次只推进一个关键步骤。\n\n1. 先写出题目给出的已知条件（区间、定义域或趋近方向）；\n2. 写出你准备使用的第一条定义或定理，并核对它的前提是否都满足。\n\n你先把第一步发给我，我们一起往下走！`,
      '解答批改': `当前处于**离线示例模式**（未连接实时模型）。建议在右上角「API 设置」中配置演示代理地址或个人 DeepSeek API Key，以获得针对你具体步骤的实时 Rubric 步骤分批改。\n\n你也可以先点击首页「一键体验第 13 章 A1 闭环」，查看完整的批改评分表与自检演示。`,
      '错题复盘': `我们先定位首错：在这道题的哪一步你最不确定——是**定理前提漏验**、**概念混淆**，还是**代数/符号计算**？指出那一步，我们先回读对应学案小节，再用一道迁移题检验是否真正掌握。`,
      '综合练习': `建议从右侧「章节题库」中任选 1 道「核心核验母题」或 MIT 18.01 全书 37 章分层练习，先填写「解题过程」与「最终答案栏」，体验防抓数误判的严谨核验流程。`,
      '分层出题': `当前处于离线示例模式。连接实时模型后，我会按「基础 / 中档 / 挑战」三层出题，并在内部用特例验算确保所有题目条件充分可证（遵循 K02 出题铁律）。`
    };
    return (genericByMode[mode] || genericByMode['引导式解题']) + refTag;
  }

  async function streamChat({ mode, userText, attachments, history, currentQuestion, matchedChapters, settings, onToken, signal }) {
    const status = await probeChannel(settings);
    signal?.throwIfAborted();
    const { content, skippedImages } = buildSafeUserContent(userText, attachments, status.visionSupported);
    if (skippedImages.length) {
      throw new Error('当前通道无法读取图片。请在「API 设置」连接视觉模型，或移除图片后发送文字题干。');
    }

    // 离线兜底模式（绝不伪装成真 AI）
    if (status.mode === 'offline') {
      const demoReply = buildOfflineDemoReply(mode, userText, currentQuestion, matchedChapters);
      // 模拟轻量打字机效果，保持交互顺滑
      let acc = '';
      const step = 12;
      for (let i = 0; i < demoReply.length; i += step) {
        if (signal && signal.aborted) break;
        const chunk = demoReply.slice(i, i + step);
        acc += chunk;
        onToken(chunk, acc);
        await new Promise(r => setTimeout(r, 12));
      }
      return {
        text: acc,
        isOffline: true,
        skippedImages: []
      };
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
