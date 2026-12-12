// 数分智学伴 V2 · 判分可信度重构（彻底杜绝旧版整段抓数误判 + 批改评分表算术/语义一致性前端自检）
window.SX_GRADER = (function () {
  function normalizeExpr(s) {
    return String(s || '')
      .trim()
      .replace(/\$/g, '')
      .replace(/\\left|\\right/g, '')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\cdot|\\times|×|·/g, '*')
      .replace(/−|–|—/g, '-')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/\\/g, '')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, '');
  }

  // 解析单个纯数值/分数/简单 LaTeX 分数表达式，严禁扫描整段推理文字！
  function parseSingleNumber(raw) {
    let s = String(raw ?? '').trim();
    if (!s) return NaN;
    // 去掉首尾 $ 和常见前缀如 "c=" / "a=" / "x=" / "答案："
    s = s.replace(/^\$+|\$+$/g, '').trim();
    s = s.replace(/^(?:最终答案|答案|结果|解|得|故|所以)?\s*[:：=]?\s*/i, '');
    s = s.replace(/^[a-zA-Z]\s*=\s*/, '').trim();
    s = s.replace(/[。，,;.？?]+$/, '').trim();
    s = s.replace(/−|–|—/g, '-');
    // 将 \frac{a}{b} 或 \dfrac{a}{b} 转为 a/b
    s = s.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    if (/\d\s+\d/.test(s)) return NaN;
    s = s.replace(/\s+/g, '').replace(/^(-?)\./,(_,sign)=>sign+'0.');
    // 允许形如 -1/6, -(1)/(6), (-1)/(6), 0.5, 2.0025, 3
    let sign = 1;
    let body = s;
    if (body.startsWith('-')) {
      sign = -1;
      body = body.slice(1);
    } else if (body.startsWith('+')) {
      body = body.slice(1);
    }
    if (/^[+-]/.test(body)) return NaN;
    const cleaned = body.replace(/^\(([^()]+)\)$/, '$1');
    if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
      return sign * Number(cleaned);
    }
    if (cleaned.split('/').some(t=>t.startsWith('(')!==t.endsWith(')'))) return NaN;
    const fracMatch = cleaned.match(/^\(?(-?\d+(?:\.\d+)?)\)?\/\(?(-?\d+(?:\.\d+)?)\)?$/);
    if (fracMatch) {
      const den = Number(fracMatch[2]);
      if (den === 0) return NaN;
      return sign * (Number(fracMatch[1]) / den);
    }
    return NaN;
  }

  // 仅当用户在正文末尾写了明确单句结论（如“最终答案：c=6”或“所以 c=6”）时提取最后一个显式结论
  // 绝不对整段过程做 numericValues().some(...) 抓数！
  function extractExplicitConclusion(processText) {
    const t = String(processText || '').trim();
    if (!t) return '';
    // 如果整段本身就是极短纯答案（无中文说明、长度<=20），可视作直接作答
    if (t.length <= 20 && !/[\u4e00-\u9fa5]/.test(t)) {
      return t;
    }
    // 仅匹配显式结论标记后的最后一次结论
    const patterns = [
      /(?:最终答案|最终结果|答案是|答案为|答案|结论为|结论是|因此|所以|故)\s*[:：]?\s*(?:[a-zA-Z]\s*=\s*)?([^\n，,。；;]{1,28})\s*[。.]?$/m,
      /(?:^|[，,。；;\s])([a-zA-Z])\s*=\s*(-?\d+(?:\.\d+)?(?:\/\d+)?|\\d?frac\{[^}]+\}\{[^}]+\})\s*[。.]?$/
    ];
    for (const re of patterns) {
      const m = t.match(re);
      if (m) return (m[2] || m[1] || '').trim();
    }
    return '';
  }

  /**
   * 评估学生作答（答案栏与过程栏严格分离）
   * 返回值：{ status: 'correct' | 'wrong' | 'route_ai' | 'empty', extracted: string, reason: string }
   */
  function evaluateSeparatedAnswer(question, finalAnswerInput, processText) {
    if (!question || question.answer == null || question.kind === 'open') {
      return {
        status: 'route_ai',
        extracted: '',
        reason: '本题为开放/证明题，自动交由 AI 按步骤分（Rubric）批改，不作硬性数字判分。'
      };
    }

    const explicitAns = String(finalAnswerInput ?? '').trim();
    const candidate = explicitAns || extractExplicitConclusion(processText);

    if (!candidate) {
      return {
        status: 'route_ai',
        extracted: '',
        reason: '未在「最终答案栏」填写确定结论（且正文包含推理过程），自动交由 AI 引导或按步骤批改，避免整段抓数误判。'
      };
    }

    if (question.kind === 'numeric') {
      const val = parseSingleNumber(candidate);
      if (Number.isNaN(val)) {
        return {
          status: 'route_ai',
          extracted: candidate,
          reason: `“${candidate}”不是单一数值表达式，已转交 AI 按数学等价性与步骤批改。`
        };
      }
      const matched = question.answer.some(ans => {
        const target = parseSingleNumber(ans);
        if (Number.isNaN(target)) return false;
        const tol = 1e-10;
        return Math.abs(val - target) <= tol;
      });
      return {
        status: matched ? 'correct' : 'wrong',
        extracted: candidate,
        reason: matched
          ? `最终结论“${candidate}”与标准数值一致（仍请确保定理条件与推理过程完整）。`
          : `最终结论“${candidate}”与标准答案不匹配（仅依据你提交的最终结论判定，绝不误采过程草稿中的其他数字）。`
      };
    }

    // 表达式题（expr）
    const tidy = v => normalizeExpr(v)
      .replace(/(\d)\*([a-z])/g,'$1$2').replace(/([x2])\*(sin|cos)/g,'$1$2')
      .replace(/(sin|cos)\(x\)/g,'$1x').replace(/^(-?)\((2x|x)\)\/\((y|1\+x\^2|x\^2\+1)\)$/, (_, sign, a, b) => sign+a+'/'+(b==='y'?b:'('+b+')'));
    const normCand = tidy(candidate.replace(/^[a-zA-Z]'?\s*=\s*/, ''));
    const matched = question.answer.some(ans => tidy(ans) === normCand);
    if (matched) {
      return {
        status: 'correct',
        extracted: candidate,
        reason: `最终表达式“${candidate}”与标准答案等价。`
      };
    }
    // 未识别的等价写法不记错。
    return { status: 'route_ai', extracted: candidate, reason: '本地无法确认该写法的等价性。' };
  }

  /**
   * 批改评分表算术与语义一致性前端自检（呼应 K03 纠错）
   * 检查：
   * 1. 各步骤“学生得分”之和是否等于合计行“学生得分”
   * 2. 各步骤“应得分”之和是否等于合计行“应得分”
   * 3. 是否存在“满分但正文指出符号错了/结果错误/答案不对”的语义冲突
   */
  function auditRubricConsistency(markdownText) {
    const text = String(markdownText || '');
    const rows = [];
    text.split('\n').forEach((line, lineIdx) => {
      const m = line.match(/^\s*\|\s*([^|]+?)\s*\|\s*(\d+(?:\.\d+)?)\s*(?:分)?\s*\|\s*(\d+(?:\.\d+)?)\s*(?:分)?\s*\|\s*([^|]*)\|?/);
      if (m) {
        const step = m[1].replace(/\*/g, '').trim();
        if (/^步骤$|^-+$/.test(step)) return;
        rows.push({
          lineIdx,
          step,
          full: Number(m[2]),
          got: Number(m[3]),
          note: (m[4] || '').trim(),
          isTotal: /合计|总分|总计/.test(step)
        });
      }
    });

    if (!rows.length) return null;

    const totalRow = rows.find(r => r.isTotal);
    const stepRows = rows.filter(r => !r.isTotal);
    const stepSumGot = Number(stepRows.reduce((a, r) => a + r.got, 0).toFixed(2));
    const stepSumFull = Number(stepRows.reduce((a, r) => a + r.full, 0).toFixed(2));

    const got = totalRow ? totalRow.got : stepSumGot;
    const total = totalRow ? totalRow.full : stepSumFull;

    const warnings = [];
    if (!totalRow || !stepRows.length) warnings.push('评分表缺少步骤或合计');
    if (stepRows.some(r => r.got > r.full)) warnings.push('单步得分超过该步满分');
    if (totalRow && stepRows.length > 0) {
      if (Math.abs(stepSumGot - totalRow.got) > 1e-3) {
        warnings.push(`各步骤实得分之和为 ${stepSumGot}，与总分行 ${totalRow.got} 不一致`);
      }
      if (Math.abs(stepSumFull - totalRow.full) > 1e-3) {
        warnings.push(`各步骤应得分之和为 ${stepSumFull}，与总分满分 ${totalRow.full} 不一致`);
      }
    }
    if (got > total) {
      warnings.push(`总实得分（${got}）超过总满分（${total}）`);
    }
    // 语义冲突自检（K03 经典情形：给了满分，正文却说“符号错了/结果有误/最终答案错误”）
    if (total > 0 && Math.abs(got - total) < 1e-3) {
      const conflictRe = /(符号错了|符号有误|结果错了|答案错了|第一处错误|漏写条件|结论错误|不正确)/;
      const nonTableText = text
        .split('\n')
        .filter(l => !/^\s*\|/.test(l))
        .join('\n');
      if (conflictRe.test(nonTableText)) {
        warnings.push('评分表给出了满分，但批改正文提到了错误/符号有误，存在潜在自相矛盾');
      }
    }

    // 定位第一个扣分步骤（供前端高亮首错行）
    const firstDeductStep = stepRows.find(r => r.got < r.full) || null;

    return {
      got,
      total,
      steps: stepRows,
      firstDeductStep,
      consistent: warnings.length === 0,
      warnings
    };
  }

  return {
    normalizeExpr,
    parseSingleNumber,
    extractExplicitConclusion,
    evaluateSeparatedAnswer,
    auditRubricConsistency
  };
})();
