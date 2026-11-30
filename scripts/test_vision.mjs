import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const workerSource = await readFile(new URL('../worker/proxy-worker.js', import.meta.url));
const { default: worker } = await import('data:text/javascript;base64,' + workerSource.toString('base64'));
const frontend = await readFile(new URL('../js/api.js', import.meta.url), 'utf8');
const origin = 'https://umtairitsusama.github.io';
const proxyUrl = 'https://test-proxy.example';
const upstreamUrl = 'https://test-model.example/chat/completions';
const image = 'data:image/jpeg;base64,' + 'a'.repeat(80_000);
const attachment = { kind: 'image', name: 'exercise.jpg', dataUrl: image };
const env = {
  VISION_ENABLED: 'true',
  VISION_MODEL: 'test-model',
  VISION_API_KEY: 'test-key',
  UPSTREAM_URL: upstreamUrl
};
const upstreamRequests = [];
const originalFetch = globalThis.fetch;

function mockUpstream(url, options) {
  assert.equal(String(url), upstreamUrl);
  upstreamRequests.push(JSON.parse(options.body));
  return new Response('data: {"choices":[{"delta":{"content":"图中答案为 12"}}]}\n\ndata: [DONE]\n\n', {
    headers: { 'Content-Type': 'text/event-stream' }
  });
}

const sandbox = {
  window: { SX_PROMPTS: { SYSTEM_PROMPT: '数学助教', MODE_PROMPTS: {}, buildWhitelistPromptSnippet: () => '' } },
  setTimeout, clearTimeout, AbortController, TextDecoder, URL,
  fetch(url, options) {
    if (String(url).startsWith(proxyUrl)) {
      const headers = { ...options?.headers, Origin: origin };
      return worker.fetch(new Request(url, { ...options, headers }), env);
    }
    return mockUpstream(url, options);
  }
};
vm.runInNewContext(frontend, sandbox);
const api = sandbox.window.SX_API;
assert.equal(api.completionURL('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
assert.equal(api.completionURL('https://test-model.example/v1/'), 'https://test-model.example/v1/chat/completions');
const defaults = {
  mode: '概念探究',
  userText: '请读图',
  attachments: [attachment],
  onToken() {}
};

try {
  globalThis.fetch = mockUpstream;
  const proxy = { proxyUrl };
  const byok = { apiKey: 'test-key', apiModel: 'custom-alias', apiBase: upstreamUrl, apiVision: true };
  for (const settings of [proxy, byok]) {
    const reply = await api.streamChat({ ...defaults, settings });
    assert.equal(reply.text, '图中答案为 12');
    assert.equal(reply.isOffline, false);
    assert.equal(upstreamRequests.at(-1).messages.at(-1).content[1].image_url.url, image);

    await api.streamChat({
      ...defaults, settings, userText: '再解释图中第二步', attachments: [],
      history: [{ role: 'user', text: '请读图', attachments: [attachment] }]
    });
    assert.equal(upstreamRequests.at(-1).messages.at(-2).content[1].image_url.url, image);
  }

  const before = upstreamRequests.length;
  await assert.rejects(api.streamChat({ ...defaults, settings: {} }), /无法读取图片/);
  await assert.rejects(api.streamChat({
    ...defaults, settings: { ...byok, apiVision: false, apiModel: 'deepseek-chat' }
  }), /无法读取图片/);
  assert.equal(upstreamRequests.length, before);

  const badImage = { type: 'image_url', image_url: { url: 'https://example.org/image.jpg' } };
  const response = await worker.fetch(new Request(proxyUrl + '/api/chat', {
    method: 'POST', headers: { Origin: origin },
    body: JSON.stringify({ messages: [{ role: 'user', content: [badImage] }] })
  }), env);
  assert.equal(response.status, 400);
  const textResponse = await worker.fetch(new Request(proxyUrl + '/api/chat', {
    method: 'POST', headers: { Origin: origin },
    body: JSON.stringify({ messages: [{ role: 'user', content: '求 f(x)=x² 的导数' }] })
  }), { DEEPSEEK_API_KEY: 'test-key', UPSTREAM_URL: upstreamUrl });
  assert.equal(textResponse.status, 200);
  assert.equal(upstreamRequests.at(-1).model, 'deepseek-chat');
  assert.equal(upstreamRequests.at(-1).messages.at(-1).content, '求 f(x)=x² 的导数');
  console.log('PASS: proxy and BYOK image payloads, image follow-ups, SSE rendering, unavailable vision, and text proxy');
} finally {
  globalThis.fetch = originalFetch;
}
