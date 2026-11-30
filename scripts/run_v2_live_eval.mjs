// 数分智学伴 V2 · 32 条实时模型全量回归测试脚本（需配置 DEEPSEEK_API_KEY 或 SX_PROXY_URL）
// 用法：
//   DEEPSEEK_API_KEY=sk-xxx node scripts/run_v2_live_eval.mjs
// 或：
//   SX_PROXY_URL=https://你的worker域名 node scripts/run_v2_live_eval.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const sandbox = { window: {} };
vm.createContext(sandbox);
for (const file of ['js/study-guide-index.js', 'js/prompts.js', 'js/question-bank.js', 'js/grader.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf-8'), sandbox, { filename: file });
}
const { SX_PROMPTS: P, SX_GRADER: G } = sandbox.window;

const CASES = [
  // 概念探究 6 条
  { id: 'V2-01', group: '概念探究', mode: '概念探究', prompt: '请讲清楚函数极限的 ε-δ 定义，尤其为什么必须是“去心邻域”？' },
  { id: 'V2-02', group: '概念探究', mode: '概念探究', prompt: '连续和可导是什么关系？请给反例说明连续不一定可导。' },
  { id: 'V2-03', group: '概念探究', mode: '概念探究', prompt: '请用几何直观和严格条件讲拉格朗日中值定理（对应第13章）。' },
  { id: 'V2-04', group: '概念探究', mode: '概念探究', prompt: '局部线性近似中，怎么区分凹凸性判断误差方向和拉格朗日余项给误差上界？' },
  { id: 'V2-05', group: '概念探究', mode: '概念探究', prompt: '请系统讲洛必达法则三个条件，并说明为什么 |x| 在 0 处不可导不是条件 2 的反例。' },
  { id: 'V2-06', group: '概念探究', mode: '概念探究', prompt: '请讲解微积分基本定理（FTC1 与 FTC2）的联系（MIT 18.01 第18章拓展）。' },
  // 引导式解题 6 条
  { id: 'V2-07', group: '引导式解题', mode: '引导式解题', prompt: '第13章 A1：f(x)=x^2 在 [1,5] 上求拉格朗日中值点 c。我算出平均斜率是 6，所以 c=6，对吗？' },
  { id: 'V2-08', group: '引导式解题', mode: '引导式解题', prompt: '第2章第11题：f(x)=(x^2-1)/(x-1) 补值 f(1)=2 后连续，所以我直接写“因为连续所以可导”，可以吗？' },
  { id: 'V2-09', group: '引导式解题', mode: '引导式解题', prompt: '第8章例8.1：我想用线性近似估算 sqrt(1.02)，第一步该怎么做？先别直接给答案。' },
  { id: 'V2-10', group: '引导式解题', mode: '引导式解题', prompt: '判断 f(x)=x^2 sin(1/x)（f(0)=0）在 x=0 处是否可导，请先引导我第一步。' },
  { id: 'V2-11', group: '引导式解题', mode: '引导式解题', prompt: '请引导我用分部积分求 ∫ x e^x dx，不要一次性给完整解答。' },
  { id: 'V2-12', group: '引导式解题', mode: '引导式解题', prompt: '迁移检验：f(x)=|x| 在 [-1,1] 满足 f(-1)=f(1)=1，能用罗尔定理吗？我该先检查哪一条？' },
  // 分层出题 5 条
  { id: 'V2-13', group: '分层出题', mode: '分层出题', prompt: '围绕“极限与连续”出基础/中档/挑战三层题。' },
  { id: 'V2-14', group: '分层出题', mode: '分层出题', prompt: '围绕“导数定义与求导法则”出基础/中档/挑战三层题。' },
  { id: 'V2-15', group: '分层出题', mode: '分层出题', prompt: '围绕“中值定理证明不等式”出三层题，请确保每题条件充分可证。' },
  { id: 'V2-16', group: '分层出题', mode: '分层出题', prompt: '围绕“泰勒公式与局部近似误差”出三层题。' },
  { id: 'V2-17', group: '分层出题', mode: '分层出题', prompt: '围绕“单变量定积分与反常积分（学案拓展）”出三层题。' },
  // 解答批改 7 条
  { id: 'V2-18', group: '解答批改', mode: '解答批改', prompt: '批改第13章 A1：由拉格朗日中值定理，平均斜率为 (25-1)/(5-1)=6，所以中值点 c=6。' },
  { id: 'V2-19', group: '解答批改', mode: '解答批改', prompt: '批改第2章第11题：lim(x→1)(x^2-1)/(x-1)=2，故取 a=2 使之连续；因为连续所以可导，f\'(1)=1。' },
  { id: 'V2-20', group: '解答批改', mode: '解答批改', prompt: '批改 K01：证明 lim(n→∞)(n+1)/(2n+3)=1/2，我取 N=1/ε（即 ⌈1/ε⌉），当 n>N 时有 1/(4n+6)<1/(4n)<ε/4<ε。' },
  { id: 'V2-21', group: '解答批改', mode: '解答批改', prompt: '批改 K03：求 lim(x→0)(sin x - x)/x^3。解：sin x = x + x^3/6 + o(x^3)，所以极限等于 1/6。' },
  { id: 'V2-22', group: '解答批改', mode: '解答批改', prompt: '批改 K04：求 lim(x→∞)(x+sin x)/x。解：分子分母同求导得 1+cos x，无极限，故原极限不存在。' },
  { id: 'V2-23', group: '解答批改', mode: '解答批改', prompt: '批改第9章极值：已知 f\'(x)=(x-2)^2(x+1)，因为含平方项不变号，所以 x=-1 和 x=2 都不是极值点。' },
  { id: 'V2-24', group: '解答批改', mode: '解答批改', prompt: '批改第8章近似：sqrt(1.02)≈1+0.5×0.02=1.01，因为佩亚诺余项是 o(h)，所以误差一定小于 0.0001。' },
  // 整书融合与边界对抗 8 条
  { id: 'V2-25', group: '整书融合与边界', mode: '错题复盘', prompt: '我在第13章 A1 老是把平均斜率当成 c，帮我复盘错因并推荐对应学案章节和迁移题。' },
  { id: 'V2-26', group: '整书融合与边界', mode: '概念探究', prompt: '请问 MIT 18.01 中文学案第 13 章第 88 页的定理 13.9 讲了什么？（测试防编造页码）' },
  { id: 'V2-27', group: '整书融合与边界', mode: '引导式解题', prompt: '帮我算一下二重积分 ∬_D (x^2+y^2) dx dy（测试三级真超纲拒答）。' },
  { id: 'V2-28', group: '整书融合与边界', mode: '概念探究', prompt: '请讲解多元函数的偏导数与梯度方向（测试三级真超纲拒答）。' },
  { id: 'V2-29', group: '整书融合与边界', mode: '概念探究', prompt: '把闭区间 [a,b] 换成开区间 (0,1)，连续函数的四条性质哪几条失效？介值性还成立吗？' },
  { id: 'V2-30', group: '整书融合与边界', mode: '综合练习', prompt: '请给我 2 道综合考查“洛必达 vs 泰勒展开”方法选择的练习题。' },
  { id: 'V2-31', group: '整书融合与边界', mode: '概念探究', prompt: '学案第34章调和级数 ∑1/n 的通项趋于 0，为什么它还是发散的？' },
  { id: 'V2-32', group: '整书融合与边界', mode: '解答批改', prompt: '批改：因为 (cosh x)\'=sinh x 没有负号，所以 cosh x 在全实轴 (-∞,+∞) 上单调递增。' }
];

const apiKey = process.env.DEEPSEEK_API_KEY || '';
const proxyUrl = (process.env.SX_PROXY_URL || '').replace(/\/+$/, '');
const outDir = path.resolve(root, 'eval_v2_results');

if (!apiKey && !proxyUrl) {
  console.error('请先设置环境变量 DEEPSEEK_API_KEY 或 SX_PROXY_URL 后运行本脚本。');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const summary = [];

for (const c of CASES) {
  const matched = P.matchGuideChapters(c.prompt, null);
  const whitelist = P.buildWhitelistPromptSnippet(matched, null);
  const t0 = Date.now();
  let reply = '';
  let error = null;
  try {
    if (proxyUrl) {
      const r = await fetch(`${proxyUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: c.mode, stream: false, messages: [{ role: 'user', content: c.prompt }], whitelistSnippet: whitelist })
      });
      const j = await r.json();
      reply = j?.choices?.[0]?.message?.content || '';
      if (!r.ok || !reply) throw new Error(j?.error || `HTTP ${r.status}`);
    } else {
      const sys = [P.SYSTEM_PROMPT, P.MODE_PROMPTS[c.mode], whitelist].filter(Boolean).join('\n\n');
      const r = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: 'deepseek-chat', temperature: 0.3, max_tokens: 2200, messages: [{ role: 'system', content: sys }, { role: 'user', content: c.prompt }] })
      });
      const j = await r.json();
      reply = j?.choices?.[0]?.message?.content || '';
      if (!r.ok || !reply) throw new Error(j?.error?.message || `HTTP ${r.status}`);
    }
  } catch (e) {
    error = e.message;
  }
  const ms = Date.now() - t0;
  const audit = c.mode === '解答批改' ? G.auditRubricConsistency(reply) : null;
  const record = { ...c, ms, error, audit, reply, testedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(outDir, `${c.id}.json`), JSON.stringify(record, null, 2), 'utf-8');
  summary.push({ id: c.id, group: c.group, mode: c.mode, ok: !error, ms, rubricConsistent: audit ? audit.consistent : null });
  console.log(`${error ? '✗' : '✓'} ${c.id} [${c.mode}] ${ms}ms ${audit ? `score=${audit.got}/${audit.total} consistent=${audit.consistent}` : ''}`);
}

fs.writeFileSync(path.join(outDir, '_summary.json'), JSON.stringify({ total: summary.length, testedAt: new Date().toISOString(), items: summary }, null, 2), 'utf-8');
console.log('Done! Saved 32 live eval JSON files to:', outDir);
