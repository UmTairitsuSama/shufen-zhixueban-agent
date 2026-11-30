/**
 * 数分智学伴 V2 · 答辩期临时限流代理（Cloudflare Worker）
 *
 * 安全设计：
 * 1. DEEPSEEK_API_KEY 仅存于 Cloudflare Worker Secret，前端/仓库/压缩包零明文密钥。
 * 2. 严格 CORS 白名单（默认仅放行 https://umtairitsusama.github.io）。
 * 3. 模型由 Worker 配置固定，服务端拼装教学提示词。
 * 4. 单 IP 速率限制（15 次/分钟、120 次/天），限制请求体、消息数量和输出长度。
 * 5. DEMO_ENABLED 环境变量一键总开关：答辩评审结束后置为 "false" 即可礼貌关闭公共试用。
 */

const ALLOWED_MODELS = new Set(['deepseek-chat']);
const DEFAULT_UPSTREAM = 'https://api.deepseek.com/chat/completions';
const MAX_BODY_BYTES = 64 * 1024;
const MAX_VISION_BODY_BYTES = 12 * 1024 * 1024;
const IMAGE_DATA_URL = /^data:image\/(?:jpeg|png|webp|gif);base64,[a-z\d+/]+={0,2}$/i;
const MAX_HISTORY_MESSAGES = 12;
const MAX_TOKENS_CAP = 2200;
const RATE_LIMIT_PER_MIN = 15;
const RATE_LIMIT_PER_DAY = 120;

// 轻量单实例内存限流桶（配合 Cloudflare Rate Limiting Rule 可获得全局分布式限流）
const minuteBuckets = new Map();
const dayBuckets = new Map();

const CORE_SYSTEM_PREFIX = `你是“数分智学伴（V2 融合版）”，《工科数学分析》课程教学评一体化助教，配套《MIT 18.01 单变量微积分中文自学学案》（第 0–36 章）。
你必须遵守：
1. 仅讨论单变量微积分（极限、连续、导数、微分、中值定理、局部近似/泰勒、单变量积分与级数）；多元微积分或无关闲聊礼貌拒答。
2. 先条件后结论、先直观后严格、默认不直接剧透完整答案；批改时先独立算出正确答案，保证步骤分之和严格等于总分。
3. 严禁编造学案页码或 URL，仅可输出上下文白名单中提供的 [REF:chX] 标签。
4. 图片题先复述关键条件与求解目标，遇到影响答案的模糊内容先请求确认。学生只提交最终答案时只核验结论和相应分值，明确说明推导未提供、无法定位首错，禁止臆测步骤或为未提交的步骤给分。`;

function parseAllowedOrigins(env) {
  const raw = env.ALLOWED_ORIGINS || 'https://umtairitsusama.github.io';
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

function sanitizeMessage(message, visionSupported) {
  if (typeof message.content === 'string') {
    return { role: message.role, content: message.content.slice(0, 6000) };
  }
  if (!visionSupported || message.role !== 'user' || !Array.isArray(message.content) ||
      !message.content.length || message.content.length > 33) return null;

  const content = [];
  for (const part of message.content) {
    if (part?.type === 'text' && typeof part.text === 'string') {
      content.push({ type: 'text', text: part.text.slice(0, 12000) });
    } else if (part?.type === 'image_url' && typeof part.image_url?.url === 'string' && IMAGE_DATA_URL.test(part.image_url.url)) {
      content.push({ type: 'image_url', image_url: { url: part.image_url.url } });
    } else {
      return null;
    }
  }
  return { role: message.role, content };
}

function corsHeaders(origin, allowed) {
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function checkRateLimit(ip) {
  const now = Date.now();
  const minKey = `${ip}:${Math.floor(now / 60000)}`;
  const dayKey = `${ip}:${new Date(now).toISOString().slice(0, 10)}`;

  const minCount = (minuteBuckets.get(minKey) || 0) + 1;
  const dayCount = (dayBuckets.get(dayKey) || 0) + 1;

  if (minuteBuckets.size > 2000) minuteBuckets.clear();
  if (dayBuckets.size > 5000) dayBuckets.clear();

  if (minCount > RATE_LIMIT_PER_MIN) {
    return { ok: false, reason: '请求过于频繁（每分钟上限 15 次），请稍候 1 分钟再试或切换右上角自备 API Key。' };
  }
  if (dayCount > RATE_LIMIT_PER_DAY) {
    return { ok: false, reason: '今日公共演示额度已达上限（120 次/天），请在右上角「API 设置」填写个人 Key 继续使用。' };
  }
  minuteBuckets.set(minKey, minCount);
  dayBuckets.set(dayKey, dayCount);
  return { ok: true };
}

function jsonResponse(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = parseAllowedOrigins(env);
    const headers = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const demoEnabled = String(env.DEMO_ENABLED ?? 'true').toLowerCase() === 'true';
    const visionSupported = env.VISION_ENABLED === 'true' && Boolean(env.VISION_MODEL && env.UPSTREAM_URL);
    const upstreamModel = visionSupported
      ? env.VISION_MODEL
      : (ALLOWED_MODELS.has(env.DEEPSEEK_MODEL) ? env.DEEPSEEK_MODEL : 'deepseek-chat');
    const apiKey = visionSupported ? env.VISION_API_KEY : env.DEEPSEEK_API_KEY;

    // GET /api/health
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        demoEnabled: demoEnabled && Boolean(apiKey),
        visionSupported: visionSupported && Boolean(apiKey),
        model: upstreamModel,
        service: 'shufen-zhixueban-v2-proxy'
      }, 200, headers);
    }

    // POST /api/chat
    if (request.method === 'POST' && url.pathname === '/api/chat') {
      if (origin && !allowed.includes(origin)) {
        return jsonResponse({ error: '来源域名未在允许白名单内（CORS 拒绝）' }, 403, headers);
      }
      if (!demoEnabled || !apiKey) {
        return jsonResponse({
          error: '答辩公共试用期已结束或服务端未启用密钥，请在右上角「API 设置」填写个人 API Key 继续使用。'
        }, 503, headers);
      }

      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const rl = checkRateLimit(ip);
      if (!rl.ok) {
        return jsonResponse({ error: rl.reason }, 429, headers);
      }

      const limit = visionSupported ? MAX_VISION_BODY_BYTES : MAX_BODY_BYTES;
      const oversized = () => jsonResponse({ error: '单次请求体超过上限，请减少附件或精简输入。' }, 413, headers);
      if (Number(request.headers.get('Content-Length')) > limit) return oversized();
      const reader = request.body?.getReader();
      const decoder = new TextDecoder();
      let rawText = '';
      let size = 0;
      while (reader) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return oversized();
        }
        rawText += decoder.decode(value, { stream: true });
      }
      rawText += decoder.decode();

      let body;
      try {
        body = JSON.parse(rawText);
      } catch {
        return jsonResponse({ error: '请求体不是合法 JSON' }, 400, headers);
      }

      const userMessages = Array.isArray(body?.messages) ? body.messages.slice(-MAX_HISTORY_MESSAGES) : [];
      if (!userMessages.length) {
        return jsonResponse({ error: '缺少有效对话消息' }, 400, headers);
      }

      const sanitized = userMessages
        .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
        .map(m => sanitizeMessage(m, visionSupported));
      if (!sanitized.length || sanitized.includes(null)) {
        return jsonResponse({ error: visionSupported ? '图片消息格式无效' : '此代理仅接收文字，需要视觉模型才能发送图片' }, 400, headers);
      }

      const mode = typeof body.mode === 'string' ? body.mode.slice(0, 20) : '引导式解题';
      const whitelistSnippet = typeof body.whitelistSnippet === 'string' ? body.whitelistSnippet.slice(0, 2400) : '';
      const sysContent = [
        CORE_SYSTEM_PREFIX,
        `【当前模式：${mode}】`,
        whitelistSnippet
      ].filter(Boolean).join('\n\n');

      const wantStream = body.stream !== false;

      const upstreamResp = await fetch(env.UPSTREAM_URL || DEFAULT_UPSTREAM, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: upstreamModel,
          temperature: 0.3,
          max_tokens: MAX_TOKENS_CAP,
          stream: wantStream,
          messages: [{ role: 'system', content: sysContent }, ...sanitized]
        })
      });

      if (!upstreamResp.ok) {
        const errText = await upstreamResp.text();
        return jsonResponse({ error: `上游模型服务异常（HTTP ${upstreamResp.status}）`, detail: errText.slice(0, 240) }, upstreamResp.status, headers);
      }

      if (wantStream && upstreamResp.headers.get('Content-Type')?.includes('text/event-stream')) {
        return new Response(upstreamResp.body, {
          status: 200,
          headers: {
            ...headers,
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache'
          }
        });
      }

      const data = await upstreamResp.text();
      return new Response(data, {
        status: 200,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    return jsonResponse({ error: 'Not Found' }, 404, headers);
  }
};
