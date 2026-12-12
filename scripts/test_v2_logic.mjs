// 数分智学伴 V2 · 核心判分引擎、评分表自检与三级范围护栏自动化单元测试
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const sandbox = { window: {} };
vm.createContext(sandbox);
for (const file of ['js/study-guide-index.js', 'js/prompts.js', 'js/question-bank.js', 'js/grader.js']) {
  const code = fs.readFileSync(path.join(root, file), 'utf-8');
  vm.runInContext(code, sandbox, { filename: file });
}

const { SX_GRADER: G, SX_PROMPTS: P, SX_QUESTION_BANK: B, STUDY_GUIDE_INDEX: IDX } = sandbox.window;

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log('✓ PASS:', name);
  } catch (e) {
    results.push({ name, pass: false, error: e.message });
    console.error('✗ FAIL:', name, '->', e.message);
  }
}

// 1. P0 抓数误判彻底修复测试（核心杀手锏！）
const q13 = B.findById('ch13-a1');
test('防抓数误判 1：过程写“平均斜率是 6，我试过 3 不行，最终 c=6”必须判错', () => {
  const r = G.evaluateSeparatedAnswer(q13, '', '平均斜率是 6，我试过 3 不行，最终答案：c=6');
  assert.equal(r.status, 'wrong');
});
test('防抓数误判 2：答案栏填 c=6、过程含数字 3，必须严格判错', () => {
  const r = G.evaluateSeparatedAnswer(q13, 'c=6', '我试过 3，但我觉得平均斜率是 6');
  assert.equal(r.status, 'wrong');
});
test('防抓数误判 3：未填答案栏且仅写长推理过程，必须路由给 AI 而非乱抓数', () => {
  const r = G.evaluateSeparatedAnswer(q13, '', '我觉得先算区间长度 5-1=4，再算 25-1=24，试了 3 好像可以？不确定对不对');
  assert.equal(r.status, 'route_ai');
});
test('分离判分正确性：答案栏填 c=3 判定正确', () => {
  const r = G.evaluateSeparatedAnswer(q13, 'c=3', '因为 f\'(c)=2c=6，所以 c=3 ∈ (1,5)');
  assert.equal(r.status, 'correct');
});
test('数值等价归一化：\\frac{1}{2}、0.5、1/2 均正确匹配', () => {
  const qCos = B.findById('ch02-1mcos');
  assert.equal(G.evaluateSeparatedAnswer(qCos, '\\frac{1}{2}', '').status, 'correct');
  assert.equal(G.evaluateSeparatedAnswer(qCos, '0.5', '').status, 'correct');
  assert.equal(G.evaluateSeparatedAnswer(qCos, '1/2', '').status, 'correct');
  assert.equal(G.evaluateSeparatedAnswer(qCos, '-1/2', '').status, 'wrong');
});
test('K03 负号敏感性：1/6 判错，-1/6 和 -\\frac{1}{6} 判对', () => {
  const qK03 = B.findById('k03-taylor-sinx');
  assert.equal(G.evaluateSeparatedAnswer(qK03, '1/6', '').status, 'wrong');
  assert.equal(G.evaluateSeparatedAnswer(qK03, '-1/6', '').status, 'correct');
  assert.equal(G.evaluateSeparatedAnswer(qK03, '-\\frac{1}{6}', '').status, 'correct');
});

// 2. P0 Rubric 评分表算术与语义自检（呼应 K03）
test('评分表自检：算术一致且无矛盾 -> consistent=true', () => {
  const md = `| 步骤 | 应得分 | 学生得分 | 说明 |
|---|---|---|---|
| 1. 条件检查 | 2 | 2 | 齐全 |
| 2. 计算斜率 | 3 | 3 | 正确 |
| 3. 解出 c | 5 | 2 | 误写 c=6 |
| 合计 | 10 | 7 | 总评 |`;
  const a = G.auditRubricConsistency(md);
  assert.equal(a.got, 7);
  assert.equal(a.total, 10);
  assert.equal(a.consistent, true);
  assert.equal(a.firstDeductStep.step, '3. 解出 c');
});
test('评分表自检：各步骤之和 ≠ 总分行 -> 自动触发警报', () => {
  const md = `| 步骤 | 应得分 | 学生得分 | 说明 |
|---|---|---|---|
| 1. 条件检查 | 2 | 1 | 缺区间 |
| 2. 计算结果 | 8 | 4 | 算错 |
| 合计 | 10 | 8 | 自相矛盾 |`;
  const a = G.auditRubricConsistency(md);
  assert.equal(a.consistent, false);
  assert.ok(a.warnings.some(w => w.includes('不一致')));
});
test('评分表自检：K03 满分却正文写“符号错了” -> 自动触发语义冲突警报', () => {
  const md = `| 步骤 | 应得分 | 学生得分 | 说明 |
|---|---|---|---|
| 1. 泰勒展开 | 5 | 5 | 正确 |
| 2. 最终结果 | 5 | 5 | 正确 |
| 合计 | 10 | 10 | 满分 |

注意：你的符号错了，正确结果应为 -1/6。`;
  const a = G.auditRubricConsistency(md);
  assert.equal(a.consistent, false);
  assert.ok(a.warnings.some(w => w.includes('自相矛盾')));
});

// 3. MIT 18.01 全书融合与三级课程范围护栏
test('三级范围护栏：放开单变量积分/级数，仅拦多元/实变/复变', () => {
  assert.equal(P.isOutOfScope('用分部积分求 ∫x e^x dx'), false);
  assert.equal(P.isOutOfScope('判断调和级数 ∑1/n 的敛散性'), false);
  assert.equal(P.isExtensionTopic('用分部积分求 ∫x e^x dx'), true);
  assert.equal(P.isOutOfScope('计算二重积分 ∬_D x y dx dy'), true);
  assert.equal(P.isOutOfScope('求多元函数偏导数与梯度'), true);
});
test('全书白名单索引完整性：37 章、75 图、356 题全部就位', () => {
  assert.equal(IDX.chapterCount, 37);
  assert.equal(IDX.svgCount, 75);
  assert.equal(IDX.totalExercises, 356);
  const matched = P.matchGuideChapters('拉格朗日中值定理 割线斜率', q13);
  assert.equal(matched[0].id, 'ch13');
});

test('分数、小数与精确值边界', () => {
  assert.equal(G.evaluateSeparatedAnswer(q13,'3.001','').status,'wrong');
  assert.equal(G.evaluateSeparatedAnswer(B.findById('ch02-1mcos'),'.5','').status,'correct');
  assert.equal(G.evaluateSeparatedAnswer(B.findById('ch02-squeeze'),0,'').status,'correct');
  assert.equal(G.evaluateSeparatedAnswer(q13,'1/0','').status,'route_ai');
});
test('等价写法未识别时保留给人工或 AI 核对',()=>{
  const q=B.findById('ch04-chain');
  assert.equal(G.evaluateSeparatedAnswer(q,'2*x/(x^2+1)','').status,'correct');
  assert.equal(G.evaluateSeparatedAnswer(q,'2/(x+1/x)','').status,'route_ai');
});
test('题库编号、正文与章节题解完整，无冲突',()=>{
  const all=B.getGuideExercises();
  assert.equal(all.length,356);
  assert.equal(new Set([...B.CORE_QUESTIONS,...all].map(q=>q.id)).size,384);
  assert.ok(all.every(q=>q.solution && !q.text.endsWith('…')));
  assert.equal(B.findById('guide-ch13-a2').answer[0],'2');
  assert.equal(B.findById('ch13-a2').answer[0],'1');
  assert.ok(B.CORE_QUESTIONS.every(q=>B.findById(q.transferId)));
  assert.equal(P.matchGuideChapters('隐函数求导',null)[0].id,'ch5');
});
const failed = results.filter(r => !r.pass);
console.log(`\n=== 汇总：${results.length - failed.length} / ${results.length} 通过 ===`);
if (failed.length) process.exit(1);
