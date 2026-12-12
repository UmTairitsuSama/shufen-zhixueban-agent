// 数分智学伴 V2 · 真实分层双源题库（彻底废弃旧版假 100 题循环）
// 源 A：28 道人工深度核验母题（含核心示范路径第 13/2/8/1/32 章 + K01-K04 经典核验题 + 独立迁移反例题）
// 源 B：MIT 18.01 全书 37 章（356 道真实分层练习）直接从 STUDY_GUIDE_INDEX 动态读取
window.SX_QUESTION_BANK = (function () {
  const CORE_QUESTIONS = [
    // === 核心示范路径 1：第 13 章 中值定理（答辩主线） ===
    {
      id: 'ch13-a1',
      code: '第13章 A1',
      topic: '中值定理',
      chapterId: 'ch13',
      sourceAnchor: 'ch13-2-拉格朗日中值定理-割线斜率等于某条切线斜率',
      sourceTitle: '第13章 · 2. 拉格朗日中值定理：割线斜率等于某条切线斜率',
      readingTask: '对照割线斜率公式与图 13-1，辨清“平均斜率”和“中值点横坐标 c ∈ (1,5)”的区别。',
      featured: true,
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['3'],
      text: '【MIT 18.01 第13章 A1】设 $f(x)=x^2$，在闭区间 $[1,5]$ 上验证拉格朗日中值定理的条件，并求出满足结论的中值点 $c$。',
      conditions: [
        '已验证 $f(x)=x^2$ 在闭区间 $[1,5]$ 上连续',
        '已验证 $f(x)=x^2$ 在开区间 $(1,5)$ 内可导',
        '已计算割线斜率 $\\frac{f(5)-f(1)}{5-1}=6$，并与 $f\'(c)=2c$ 联立',
        '已确认求出的 $c$ 严格落在开区间 $(1,5)$ 内（而非把斜率 6 当成 c）'
      ],
      hints: [
        'H1 方向：拉格朗日中值定理的结论里，$c$ 必须落在开区间 $(1,5)$ 内。你先算出两端点连线的平均斜率 $\\frac{f(5)-f(1)}{5-1}$，它是 $c$ 还是切线斜率 $f\'(c)$？',
        'H2 关键步：平均斜率为 $\\frac{25-1}{5-1}=6$，而导函数 $f\'(c)=2c$。定理给的是等式 $f\'(c)=6$，不是 $c=6$。',
        'H3 框架：① 写明 $[1,5]$ 连续与 $(1,5)$ 可导；② 列方程 $2c=\\frac{f(5)-f(1)}{5-1}=6$；③ 解出 $c$ 并检验 $c\\in(1,5)$。'
      ],
      transferId: 'ch13-transfer-rolle'
    },
    {
      id: 'ch13-transfer-rolle',
      code: '第13章 迁移检验',
      topic: '中值定理',
      chapterId: 'ch13',
      sourceAnchor: 'ch13-1-罗尔定理-相同端点高度带来水平切线',
      sourceTitle: '第13章 · 1. 罗尔定理：相同端点高度带来水平切线',
      readingTask: '逐条核对罗尔定理三条前提，检验尖角点对“开区间内处处可导”的破坏。',
      featured: true,
      verified: true,
      isTransfer: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '【自编迁移检验题】函数 $f(x)=|x|$ 在 $[-1,1]$ 上满足 $f(-1)=f(1)=1$ 且在闭区间连续，能否对其应用罗尔定理？为什么？',
      conditions: [
        '已检查闭区间 $[-1,1]$ 连续性（满足）',
        '已检查端点值 $f(-1)=f(1)=1$（满足）',
        '已检查开区间 $(-1,1)$ 内可导性：指出 $x=0$ 处左右导数 $-1\\ne +1$ 不可导（不满足）'
      ],
      hints: [
        'H1 方向：罗尔定理有三条前提，哪一条要求区间内部“每一点”都不能出问题？',
        'H2 关键步：检查 $x=0\\in(-1,1)$ 处的左导数和右导数，看看它们是否相等。',
        'H3 框架：逐条列出连续、可导、端点相等三条件 → 指出 $x=0$ 不可导 → 结论：不能应用罗尔定理（且不存在 $f\'(c)=0$）。'
      ],
      transferId: 'ch13-a2'
    },
    {
      id: 'ch13-a2',
      code: '第13章 罗尔练习',
      topic: '中值定理',
      chapterId: 'ch13',
      sourceAnchor: 'ch13-1-罗尔定理-相同端点高度带来水平切线',
      sourceTitle: '第13章 · 1. 罗尔定理与水平切线',
      readingTask: '回读罗尔定理几何直观，找出水平切线对应的驻点位置。',
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['1'],
      text: '【罗尔定理变式】设 $f(x)=x^2-2x$ 在 $[0,2]$ 上满足罗尔定理，求使 $f\'(c)=0$ 的点 $c$。',
      conditions: [
        '验证 $[0,2]$ 连续与 $(0,2)$ 可导',
        '验证 $f(0)=f(2)=0$',
        '解 $f\'(c)=2c-2=0$ 并确认 $c\\in(0,2)$'
      ],
      hints: [
        'H1 方向：先算端点值 $f(0)$ 与 $f(2)$，确认罗尔定理三条前提是否齐全。',
        'H2 关键步：求导得 $f\'(x)=2x-2$，令 $f\'(c)=0$。',
        'H3 框架：验证三前提 → 解 $2c-2=0$ → 确认 $c=1\\in(0,2)$。'
      ],
      transferId: 'ch13-ineq-sinx'
    },
    {
      id: 'ch13-ineq-sinx',
      code: '第13章 证明',
      topic: '中值定理',
      chapterId: 'ch13',
      sourceAnchor: 'ch13-4-中值定理证明不等式的通用模板',
      sourceTitle: '第13章 · 4. 中值定理证明不等式的通用模板',
      readingTask: '回读“把不等式改写成辅助函数差值”的四步模板。',
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '用拉格朗日中值定理证明：对一切实数 $a,b$，有 $|\\sin a - \\sin b| \\le |a - b|$。',
      conditions: [
        '处理 $a=b$ 的平凡情形',
        '当 $a\\ne b$ 时说明 $\\sin x$ 在以 $a,b$ 为端点的闭区间连续、开区间可导',
        '写出 $\\sin a - \\sin b = \\cos(\\xi)(a-b)$ 并利用 $|\\cos\\xi|\\le 1$'
      ],
      hints: [
        'H1 方向：当 $a=b$ 时不等式显然成立；当 $a\\ne b$ 时，该对哪个函数在什么区间上用拉格朗日中值定理？',
        'H2 关键步：对 $f(x)=\\sin x$ 应用定理得 $\\sin a - \\sin b = f\'(\\xi)(a-b)$，注意到 $f\'(\\xi)=\\cos\\xi$ 有界。',
        'H3 框架：分 $a=b$ 与 $a\\ne b$ → 验条件 → 用 MVT → 两边取绝对值并用 $|\\cos\\xi|\\le 1$。'
      ],
      transferId: 'ch13-transfer-rolle'
    },

    // === 核心示范路径 2：第 2 章与第 1 章 连续与可导 ===
    {
      id: 'ch02-ex11',
      code: '第2章 第11题',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-7-连续与三类间断',
      sourceTitle: '第2章 · 7. 连续与三类间断 & 第1章 可导必连续',
      readingTask: '回读可去间断点补值定义，并对照第 1 章“可导必连续，但连续不一定可导”的辨析。',
      featured: true,
      verified: true,
      diff: '中档',
      kind: 'numeric',
      answer: ['2'],
      text: '【MIT 18.01 第2章第11题】设 $f(x)=\\frac{x^2-1}{x-1}\\,(x\\ne 1)$，补定义 $f(1)=a$ 使 $f$ 在 $x=1$ 处连续，求 $a$ 的值，并严格判断补值后的 $f$ 在 $x=1$ 处是否可导（切忌只凭“连续”断言可导）。',
      conditions: [
        '计算极限 $\\lim_{x\\to 1}\\frac{x^2-1}{x-1}=2$，得出补值 $a=2$',
        '区分“连续”与“可导”：不把连续当成可导的充分条件',
        '用差商定义或指出补值后对一切实数 $f(x)\\equiv x+1$，严格推出 $f\'(1)=1$'
      ],
      hints: [
        'H1 方向：第一问靠 $\\lim_{x\\to 1} f(x)=f(1)$ 定 $a$；第二问千万注意：连续能不能直接推出可导？',
        'H2 关键步：约分得 $x\\ne 1$ 时 $f(x)=x+1$，补上 $f(1)=2$ 后，整条函数在 $\\mathbb{R}$ 上就是 $x+1$，或直接算差商 $\\lim_{h\\to 0}\\frac{f(1+h)-f(1)}{h}$。',
        'H3 框架：① 求极限定 $a=2$ 证连续；② 说明连续不自动推出可导；③ 用差商极限或恒等式 $f(x)=x+1$ 严密证 $f\'(1)=1$。'
      ],
      transferId: 'ch01-cusp'
    },
    {
      id: 'ch01-cusp',
      code: '第1章 迁移检验',
      topic: '导数与微分',
      chapterId: 'ch1',
      sourceAnchor: 'ch1-可导必连续与三类不可导点',
      sourceTitle: '第1章 · 可导必连续与三类不可导点',
      readingTask: '回读尖角、垂直切线、振荡三类不可导点，对比连续与可导的逻辑关系。',
      featured: true,
      verified: true,
      isTransfer: true,
      diff: '基础',
      kind: 'open',
      answer: null,
      text: '【连续 vs 可导迁移检验】判断 $f(x)=|x|$ 在 $x=0$ 处的连续性与可导性，并用此例反驳“连续一定可导”。',
      conditions: [
        '验证 $\\lim_{x\\to 0}|x|=0=f(0)$，故连续',
        '分别计算右差商极限 $+1$ 与左差商极限 $-1$',
        '由左右导数不等得出在 $x=0$ 处不可导'
      ],
      hints: [
        'H1 方向：连续看极限是否等于函数值；可导看左右差商极限是否同时存在且相等。',
        'H2 关键步：分别取 $h\\to 0^+$ 和 $h\\to 0^-$ 计算 $\\frac{|0+h|-|0|}{h}$。',
        'H3 框架：先证连续 → 算左右导数得 $+1\\ne -1$ → 下结论并指出它推翻“连续⇒可导”。'
      ],
      transferId: 'ch02-x2sin'
    },
    {
      id: 'ch02-x2sin',
      code: '经典辨析 K05',
      topic: '导数与微分',
      chapterId: 'ch1',
      sourceAnchor: 'ch1-2-导数的定义',
      sourceTitle: '第1章 · 2. 导数的定义（差商极限）',
      readingTask: '注意：判断一点可导必须回到差商定义，不能把“导函数极限不存在”误当成“该点不可导”。',
      verified: true,
      diff: '挑战',
      kind: 'numeric',
      answer: ['0'],
      text: '设 $f(x)=x^2\\sin(1/x)\\,(x\\ne 0)$ 且 $f(0)=0$。判断 $f$ 在 $x=0$ 处是否可导，若可导求 $f\'(0)$，并说明 $f\'(x)$ 在 $x=0$ 处是否连续。',
      conditions: [
        '使用导数定义写出差商 $\\frac{f(x)-f(0)}{x-0}=x\\sin(1/x)$',
        '用夹逼定理 $|x\\sin(1/x)|\\le |x|\\to 0$ 得出 $f\'(0)=0$',
        '求出 $x\\ne 0$ 时 $f\'(x)=2x\\sin(1/x)-\\cos(1/x)$，指出其在 $0$ 处振荡无极限，故 $f\'$ 不连续'
      ],
      hints: [
        'H1 方向：千万别先对 $x^2\\sin(1/x)$ 求导再取极限！求 $f\'(0)$ 必须回到导数定义。',
        'H2 关键步：差商是 $\\frac{x^2\\sin(1/x)-0}{x}=x\\sin(1/x)$，试试夹逼定理。',
        'H3 框架：① 差商+夹逼得 $f\'(0)=0$；② 求 $x\\ne 0$ 导函数发现 $-\\cos(1/x)$ 振荡；③ 总结：可导函数的导函数不一定连续。'
      ],
      transferId: 'ch01-cusp'
    },

    // === 核心示范路径 3：第 8 章 局部近似与误差 ===
    {
      id: 'ch08-ex81',
      code: '第8章 例8.1',
      topic: '泰勒公式',
      chapterId: 'ch8',
      sourceAnchor: 'ch8-例-8-1-估算-sqrt-1-02-并判断误差方向',
      sourceTitle: '第8章 · 例 8.1 估算 √1.02 并判断误差方向',
      readingTask: '对照图 8-1（l08-linear），明确“二阶导符号定凹凸与偏大/偏小，拉格朗日余项定数值误差上界”。',
      featured: true,
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['1.01'],
      text: '【MIT 18.01 第8章 例8.1】用 $f(x)=\\sqrt{x}$ 在 $x_0=1$ 处的线性近似估算 $\\sqrt{1.02}$ 的值，并用凹凸性判断该估算偏大还是偏小，再给出拉格朗日余项误差上界。',
      conditions: [
        '选定展开点 $x_0=1$，算 $f(1)=1,\\,f\'(1)=\\frac{1}{2}$',
        '写出线性近似 $L(1.02)=1+\\frac{1}{2}(0.02)=1.01$',
        '由 $f\'\'(x)=-\\frac{1}{4}x^{-3/2}<0$（凹向下）判断切线在曲线上方，故估算偏大',
        '利用拉格朗日余项 $|R_1|\\le \\frac{M}{2!}(0.02)^2$（在 $[1,1.02]$ 上取 $M=|f\'\'(1)|=\\frac{1}{4}$）得误差上界 $5\\times 10^{-5}$'
      ],
      hints: [
        'H1 方向：线性近似公式是 $L(x)=f(x_0)+f\'(x_0)(x-x_0)$。这里 $x_0=1,\\,h=0.02$，算完后想一想：切线在 $\\sqrt{x}$ 曲线的上方还是下方？',
        'H2 关键步：由 $f\'\'(x)=-\\frac{1}{4}x^{-3/2}<0$ 可知曲线凹向下（上凸），所以切线值偏大；误差数值上界需要用拉格朗日余项 $\\frac{1}{2}|f\'\'(\\xi)|h^2$。',
        'H3 框架：① 算 $L(1.02)=1.01$；② 用 $f\'\'<0$ 定方向（偏大）；③ 在 $[1,1.02]$ 上界定 $|f\'\'(\\xi)|\\le 1/4$ 得 $|R_1|\\le 5\\times 10^{-5}$。'
      ],
      transferId: 'ch08-ex83'
    },
    {
      id: 'ch08-ex83',
      code: '第8章 迁移检验',
      topic: '泰勒公式',
      chapterId: 'ch8',
      sourceAnchor: 'ch8-近似误差与误差方向',
      sourceTitle: '第8章 · 近似误差与误差方向',
      readingTask: '用同样思路处理 $\\ln(1.01)$ 或 $\\sqrt{4.01}$，独立写出展开点、误差方向与拉格朗日上界。',
      featured: true,
      verified: true,
      isTransfer: true,
      diff: '中档',
      kind: 'numeric',
      answer: ['2.0025'],
      text: '【局部近似迁移检验】用 $f(x)=\\sqrt{x}$ 在 $x_0=4$ 处的线性近似估算 $\\sqrt{4.01}$，并指出该近似偏大还是偏小，给出误差上界。',
      conditions: [
        '选 $x_0=4$，$f(4)=2$，$f\'(4)=\\frac{1}{4}$',
        '算出 $L(4.01)=2+\\frac{1}{4}\\times 0.01=2.0025$',
        '由 $f\'\'<0$ 判断偏大，并用 $[4,4.01]$ 上 $|f\'\'(\\xi)|\\le \\frac{1}{32}$ 得 $|R_1|\\le 1.5625\\times 10^{-6}$'
      ],
      hints: [
        'H1 方向：为什么选 $x_0=4$？此时步长 $h=0.01$，导数 $f\'(4)$ 是多少？',
        'H2 关键步：$L(4.01)=2+\\frac{1}{4}(0.01)=2.0025$；再算 $f\'\'(4)=-\\frac{1}{4}\\cdot 4^{-3/2}=-\\frac{1}{32}$。',
        'H3 框架：算线性值 → 用二阶导符号判方向 → 代入拉格朗日余项 $\\frac{M}{2}h^2$ 算上界。'
      ],
      transferId: 'ch08-ex81'
    },

    // === 核心示范路径 4：K01-K04 王牌数学纠错回归题 ===
    {
      id: 'k01-eps-n',
      code: '概念辨析 K01',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-1-极限的语言与数值侦察',
      sourceTitle: '第2章 · 1. 极限的语言与数值侦察',
      readingTask: '重点体会：存在性证明中的 $N$ 允许放大，检验可行性只需代入不等式，不能因“不是最紧”就判错。',
      featured: true,
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '【K01 经典回归】用 $\\varepsilon$-$N$ 定义证明 $\\lim_{n\\to\\infty}\\frac{n+1}{2n+3}=\\frac{1}{2}$ 时，有同学取 $N=\\frac{1}{\\varepsilon}$（或 $\\lceil 1/\\varepsilon\\rceil$），这个取法可以吗？请先给结论并严格代入不等式验证。',
      conditions: [
        '化简差值 $|\\frac{n+1}{2n+3}-\\frac{1}{2}|=\\frac{1}{4n+6}$',
        '代入 $n>1/\\varepsilon$ 推出 $4n+6>4n>4/\\varepsilon \\Rightarrow \\frac{1}{4n+6}<\\frac{\\varepsilon}{4}<\\varepsilon$',
        '阈值可行。若要求 N 是自然数，取不小于该阈值的最小整数即可'
      ],
      hints: [
        'H1 方向：先把 $|\\frac{n+1}{2n+3}-\\frac{1}{2}|$ 通分化简，看看分子分母长什么样。',
        'H2 关键步：差值是 $\\frac{1}{4n+6}$。如果 $n>1/\\varepsilon$，那么 $\\frac{1}{4n+6}$ 和 $\\varepsilon$ 谁大？',
        'H3 框架：通分得 $\\frac{1}{4n+6}$ → 放缩 $<\\frac{1}{4n}<\\frac{\\varepsilon}{4}<\\varepsilon$ → 结论：完全可行。'
      ],
      transferId: 'ch02-squeeze'
    },
    {
      id: 'k03-taylor-sinx',
      code: '概念辨析 K03',
      topic: '泰勒公式',
      chapterId: 'ch35',
      sourceAnchor: 'ch35-核心定义与定理',
      sourceTitle: '第35章 · 泰勒展开与阶数匹配',
      readingTask: '核对 $\\sin x = x - \\frac{x^3}{6} + o(x^3)$ 的负号与阶数，防止主部相消后阶数不足或符号出错。',
      featured: true,
      verified: true,
      diff: '中档',
      kind: 'numeric',
      answer: ['-1/6'],
      text: '【K03 经典回归】求 $\\lim_{x\\to 0}\\frac{\\sin x - x}{x^3}$。有同学把 $\\sin x$ 展开到二阶或算得结果 $1/6$，请给出正确计算并指出阶数与符号要点。',
      conditions: [
        '识别分母为 $x^3$，分子中 $x$ 项相消，故 $\\sin x$ 至少需展开至三阶',
        '正确写出 $\\sin x = x - \\frac{x^3}{6} + o(x^3)$（注意三阶项系数为负）',
        '计算得极限为 $-\\frac{1}{6}$'
      ],
      hints: [
        'H1 方向：分母是 $x^3$，把 $\\sin x$ 只换成 $x$ 会发生 $x-x=0$ 的主部相消，所以要展开到哪一阶？',
        'H2 关键步：写出 $\\sin x$ 在 $0$ 点的三阶麦克劳林公式，特别注意 $x^3/3!$ 前面的正负号！',
        'H3 框架：展开 $\\sin x = x - x^3/6 + o(x^3)$ → 代入分子得 $-x^3/6 + o(x^3)$ → 除以 $x^3$ 取极限得 $-1/6$。'
      ],
      transferId: 'ch08-taylor-ex'
    },
    {
      id: 'ch32-lhopital',
      code: '概念辨析 K04',
      topic: '极限与连续',
      chapterId: 'ch32',
      sourceAnchor: 'ch32-洛必达法则及其条件',
      sourceTitle: '第32章 · 洛必达法则及其条件',
      readingTask: '严格核对洛必达三条前提，尤其注意条件 2 要求“去心邻域内可导且 g′≠0”，不要求在 x₀ 点处可导！',
      featured: true,
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '【K04 & 第32章】洛必达法则的三个前提条件是什么？为什么 $g(x)=|x|$ 在 $x=0$ 处不可导，却**不能**作为违反“去心邻域可导”条件的反例？',
      conditions: [
        '完整写出未定式（0/0 或 ∞/∞）、去心邻域可导且 $g\'\\ne 0$、导数之比极限存在（或 ±∞）三条条件',
        '指出 $|x|$ 在去心邻域 $\\mathbb{R}\\setminus\\{0\\}$ 内处处可导且导数为 $\\pm 1\\ne 0$',
        '区分“去心邻域”与“点处”两个不同概念'
      ],
      hints: [
        'H1 方向：仔细看洛必达条件 2 的修饰词——它要求在 $x_0$ 点处可导，还是在 $x_0$ 的“去心邻域”内可导？',
        'H2 关键步：在 $x\\ne 0$ 的去心邻域里，$|x|$ 的导数是多少？它会不会等于 $0$？',
        'H3 框架：列三条件 → 指出去心邻域不含 $x=0$ → 验证 $f=x|x|,\\,g=|x|$ 满足条件且洛必达有效。'
      ],
      transferId: 'ch32-lhopital-fail'
    },

    // === 其余高频人工核验母题（完整覆盖极限、连续、导数、中值、泰勒、积分与级数） ===
    {
      id: 'ch02-sinx-x',
      code: '第2章 基础',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-5-夹逼定理',
      sourceTitle: '第2章 · 5. 夹逼定理与重要三角极限',
      readingTask: '用单位圆几何不等式理解为何不能用洛必达循环论证此极限。',
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['1'],
      text: '求重要极限 $\\lim_{x\\to 0}\\frac{\\sin x}{x}$，并说明为何证明该极限时不能直接套用洛必达法则。',
      conditions: ['使用弧度制', '避免用 $(\\sin x)\'=\\cos x$ 循环论证', '通过 $\\cos x < \\frac{\\sin x}{x} < 1$ 夹逼得 1'],
      hints: [
        'H1 方向：想一想 $(\\sin x)\'=\\cos x$ 是怎么推出来的？里面是不是已经用到了 $\\lim_{x\\to 0}\\frac{\\sin x}{x}=1$？',
        'H2 关键步：借助第 13 章/第 2 章的单位圆不等式 $\\sin x < x < \\tan x$（$0<x<\\pi/2$）变形。',
        'H3 框架：变形得 $\\cos x < \\frac{\\sin x}{x} < 1$ → 偶函数推广到双侧 → 夹逼定理得 1。'
      ],
      transferId: 'ch02-1mcos'
    },
    {
      id: 'ch02-1mcos',
      code: '第2章 基础',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-6-另外一个三角极限',
      sourceTitle: '第2章 · 6. 另外一个三角极限',
      readingTask: '通过半角公式或乘以共轭式 $1+\\cos x$ 将其转化为 $\\frac{\\sin x}{x}$。',
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['1/2'],
      text: '求极限 $\\lim_{x\\to 0}\\frac{1-\\cos x}{x^2}$。',
      conditions: ['识别 $0/0$ 型未定式', '用 $1-\\cos x=2\\sin^2(x/2)$ 或乘共轭 $1+\\cos x$', '化简得出 $1/2$'],
      hints: [
        'H1 方向：分子 $1-\\cos x$ 可以用半角公式化成 $\\sin^2(\\cdot)$，或者上下同乘 $1+\\cos x$。',
        'H2 关键步：$1-\\cos x = 2\\sin^2(x/2)$，分母凑成 $4(x/2)^2$。',
        'H3 框架：变形得 $\\frac{1}{2}\\left(\\frac{\\sin(x/2)}{x/2}\\right)^2 \\to \\frac{1}{2}$。'
      ],
      transferId: 'ch02-sinx-x'
    },
    {
      id: 'ch02-squeeze',
      code: '第2章 夹逼',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-5-夹逼定理',
      sourceTitle: '第2章 · 5. 夹逼定理',
      readingTask: '回读无穷小乘以有界函数的夹逼结构。',
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['0'],
      text: '用夹逼定理求 $\\lim_{x\\to 0} x^2\\sin\\frac{1}{x}$。',
      conditions: ['写出 $-1\\le \\sin(1/x)\\le 1$', '两边乘非负的 $x^2$ 得 $-x^2\\le x^2\\sin(1/x)\\le x^2$', '两端极限均为 0，由夹逼定理得 0'],
      hints: [
        'H1 方向：$\\sin(1/x)$ 振荡没有极限，但它的取值范围被谁牢牢夹住了？',
        'H2 关键步：因为 $x^2\\ge 0$，把 $-1\\le \\sin(1/x)\\le 1$ 两边乘 $x^2$ 不改变不等号方向。',
        'H3 框架：写夹逼不等式 → 算两侧极限为 0 → 结论为 0。'
      ],
      transferId: 'ch02-x2sin'
    },
    {
      id: 'ch02-ivt-check',
      code: '第2章 介值辨析',
      topic: '极限与连续',
      chapterId: 'ch2',
      sourceAnchor: 'ch2-8-介值定理',
      sourceTitle: '第2章 · 8. 介值定理',
      readingTask: '辨清闭区间连续四性质中，哪三条在开区间可能失效，而介值性在任意区间都成立。',
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '把闭区间 $[a,b]$ 换成开区间 $(0,1)$ 后，连续函数的有界性、最值性、介值性与一致连续性分别还成立吗？请为失效的性质构造反例。',
      conditions: [
        '有界性失效（反例 $1/x$）',
        '最值性失效（反例 $f(x)=x$）',
        '一致连续性失效（反例 $1/x$）',
        '正确指出：介值性在任意区间（含开区间）上仍然成立！'
      ],
      hints: [
        'H1 方向：四个性质里并不是全部都失效！先想想开区间 $(0,1)$ 是连通区间，连续图像会不会“跳空”？',
        'H2 关键步：$1/x$ 在 $(0,1)$ 上无界且非一致连续，$x$ 在 $(0,1)$ 上无最值；但介值性对任意两点 $x_1,x_2\\in(0,1)$ 之间仍成立。',
        'H3 框架：逐条分类 → 给出 3 个反例 → 强调介值性仍成立（不要拿 $1/x$ 与 $0$ 当假反例）。'
      ],
      transferId: 'ch02-ex11'
    },
    {
      id: 'ch03-prod',
      code: '第3章 乘积法则',
      topic: '导数与微分',
      chapterId: 'ch3',
      sourceAnchor: 'ch3-核心定义与定理',
      sourceTitle: '第3章 · 乘积法则与三角导数',
      readingTask: '回读乘积法则 $(uv)\'=u\'v+uv\'$，避免误写成 $u\'v\'$。',
      verified: true,
      diff: '基础',
      kind: 'expr',
      answer: ['2xsinx+x^2cosx', 'x^2cosx+2xsinx'],
      text: '求 $y=x^2\\sin x$ 的导数 $y\'$。',
      conditions: ['识别乘积结构 $u=x^2,\\,v=\\sin x$', '套用 $(uv)\'=u\'v+uv\'$', '化简得 $2x\\sin x+x^2\\cos x$'],
      hints: [
        'H1 方向：这是两个函数相乘，能把导数直接相乘吗？应该用什么法则？',
        'H2 关键步：分别求 $(x^2)\'=2x$ 与 $(\\sin x)\'=\\cos x$，按前导后不导 + 前不导后导组合。',
        'H3 框架：写乘积法则 → 代入求导 → 整理得 $2x\\sin x+x^2\\cos x$。'
      ],
      transferId: 'ch04-chain'
    },
    {
      id: 'ch04-chain',
      code: '第4章 链式法则',
      topic: '导数与微分',
      chapterId: 'ch4',
      sourceAnchor: 'ch4-核心定义与定理',
      sourceTitle: '第4章 · 链式法则与复合求导',
      readingTask: '回读由外向内逐层求导的链式结构，别漏掉内层导数。',
      verified: true,
      diff: '基础',
      kind: 'expr',
      answer: ['2x/(1+x^2)', '2x/(x^2+1)'],
      text: '求 $y=\\ln(1+x^2)$ 的导数 $y\'$。',
      conditions: ['设外层 $\\ln u$、内层 $u=1+x^2$', '写 $y\'=\\frac{1}{u}\\cdot u\'$', '得 $\\frac{2x}{1+x^2}$'],
      hints: [
        'H1 方向：外层是 $\\ln u$，内层是 $u=1+x^2$，链式法则要乘上哪一项？',
        'H2 关键步：$\\frac{d}{du}(\\ln u)=\\frac{1}{u}$，再乘 $u\'=2x$。',
        'H3 框架：拆内外层 → 逐层求导相乘 → 写回 $x$。'
      ],
      transferId: 'ch05-implicit'
    },
    {
      id: 'ch05-implicit',
      code: '第5章 隐函数',
      topic: '导数与微分',
      chapterId: 'ch5',
      sourceAnchor: 'ch5-核心定义与定理',
      sourceTitle: '第5章 · 隐函数求导与反函数导数',
      readingTask: '回读两边同时对 $x$ 求导时把 $y$ 视为 $x$ 的复合函数。',
      verified: true,
      diff: '中档',
      kind: 'expr',
      answer: ['-x/y'],
      text: '求隐式方程 $x^2+y^2=1$（$y\\ne 0$）确定的隐函数导数 $\\frac{dy}{dx}$。',
      conditions: ['两边对 $x$ 求导得 $2x+2y\\frac{dy}{dx}=0$', '说明 $y\\ne 0$ 处可解出 $\\frac{dy}{dx}=-\\frac{x}{y}$'],
      hints: [
        'H1 方向：对 $y^2$ 关于 $x$ 求导时，别忘了 $y$ 本身依赖于 $x$。',
        'H2 关键步：$(y^2)\'=2y\\cdot y\'$，整式求导得 $2x+2y\\,y\'=0$。',
        'H3 框架：两边对 $x$ 求导 → 移项解 $y\'$ → 注明 $y\\ne 0$。'
      ],
      transferId: 'ch04-chain'
    },
    {
      id: 'ch06-exp-deriv',
      code: '第6章 指数对数',
      topic: '导数与微分',
      chapterId: 'ch6',
      sourceAnchor: 'ch6-核心定义与定理',
      sourceTitle: '第6章 · 指数、对数与双曲函数导数',
      readingTask: '回读对数求导法处理底数与指数均含变量的 $x^x$。',
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '用对数求导法求 $y=x^x\\,(x>0)$ 的导数，并说明为何不能直接套用幂函数法则或指数函数法则。',
      conditions: ['注明定义域 $x>0$', '两边取自然对数 $\\ln y = x\\ln x$', '两边求导得 $y\'/y=\\ln x+1$，故 $y\'=x^x(\\ln x+1)$'],
      hints: [
        'H1 方向：幂函数法则要求指数是常数，指数函数法则要求底数是常数；$x^x$ 两者都在变怎么办？',
        'H2 关键步：取 $\\ln$ 把指数拉下来：$\\ln y = x\\ln x$，再用隐函数与乘积法则求导。',
        'H3 框架：取对数 → 乘积求导 → 乘回 $y=x^x$。'
      ],
      transferId: 'ch05-implicit'
    },
    {
      id: 'ch09-extremum',
      code: '第9章 极值辨析',
      topic: '导数与微分',
      chapterId: 'ch9',
      sourceAnchor: 'ch9-核心定义与定理',
      sourceTitle: '第9章 · 一阶导符号表与极值判别',
      readingTask: '核对“驻点不一定为极值点”的判据：必须看 $f\'$ 在驻点左右是否变号。',
      verified: true,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '已知 $f\'(x)=(x-2)^2(x+1)$，求 $f(x)$ 的驻点，并分别判断 $x=-1$ 和 $x=2$ 是否为局部极值点（若是，说明极大还是极小）。',
      conditions: [
        '找出全部驻点 $x=-1,\\,x=2$',
        '检查 $x=2$ 两侧：平方因子不变号，两侧 $f\'>0$，故 $x=2$ 不是极值点',
        '检查 $x=-1$ 两侧：左负右正，故 $x=-1$ 是局部极小点'
      ],
      hints: [
        'H1 方向：驻点只是候选点，真正决定极值的是 $f\'(x)$ 在该点左右两侧是否变号。',
        'H2 关键步：$(x-2)^2\\ge 0$ 恒非负，因此 $f\'(x)$ 的正负号完全由哪个因子决定？',
        'H3 框架：列符号表 → 判 $x=-1$ 左负右正为极小 → 判 $x=2$ 两侧同正非极值。'
      ],
      transferId: 'ch13-a2'
    },
    {
      id: 'ch08-taylor-ex',
      code: '第35章 泰勒极限',
      topic: '泰勒公式',
      chapterId: 'ch35',
      sourceAnchor: 'ch35-核心定义与定理',
      sourceTitle: '第35章 · 麦克劳林展开与极限计算',
      readingTask: '回读 $e^x$ 展开式及佩亚诺余项在极限中的用法。',
      verified: true,
      diff: '基础',
      kind: 'numeric',
      answer: ['1/2'],
      text: '用泰勒公式（带佩亚诺余项）求 $\\lim_{x\\to 0}\\frac{e^x-1-x}{x^2}$。',
      conditions: ['选展开点 $x_0=0$ 与阶数 2', '写 $e^x=1+x+\\frac{x^2}{2}+o(x^2)$', '代入化简得极限 $1/2$'],
      hints: [
        'H1 方向：分子里减去了 $1+x$，分母是 $x^2$，所以 $e^x$ 应展开到几阶？',
        'H2 关键步：$e^x=1+x+\\frac{1}{2}x^2+o(x^2)$，代入分子后一次项和常数项抵消。',
        'H3 框架：展开至二阶带 $o(x^2)$ → 化简得 $\\frac{1}{2}+\\frac{o(x^2)}{x^2}\\to \\frac{1}{2}$。'
      ],
      transferId: 'k03-taylor-sinx'
    },
    {
      id: 'ch32-lhopital-fail',
      code: '第32章 失效边界',
      topic: '极限与连续',
      chapterId: 'ch32',
      sourceAnchor: 'ch32-反复使用与失效边界',
      sourceTitle: '第32章 · 洛必达法则反复使用与失效边界',
      readingTask: '记住：导数之比极限不存在时，只能说明洛必达失效，不代表原极限不存在！',
      verified: true,
      diff: '挑战',
      kind: 'numeric',
      answer: ['1'],
      text: '求 $\\lim_{x\\to\\infty}\\frac{x+\\sin x}{x}$，并说明为什么此题不能套用洛必达法则。',
      conditions: [
        '直接拆项得 $1+\\frac{\\sin x}{x}\\to 1$',
        '求导之比为 $1+\\cos x$，在 $x\\to\\infty$ 时振荡无极限，故不满足洛必达条件 3'
      ],
      hints: [
        'H1 方向：先试试不用洛必达，直接把分母拆进分子两项！',
        'H2 关键步：再算一下导数之比 $\\frac{1+\\cos x}{1}$，它在 $x\\to\\infty$ 时有极限吗？',
        'H3 框架：拆项得极限 1 → 指出导数之比无极限 → 总结：洛必达失效 ≠ 原极限不存在。'
      ],
      transferId: 'ch32-lhopital'
    },
    {
      id: 'ch02-e-limit',
      code: '第6章 重要极限',
      topic: '极限与连续',
      chapterId: 'ch6',
      sourceAnchor: 'ch6-核心定义与定理',
      sourceTitle: '第6章 · 自然常数 e 的来源',
      readingTask: '回读 $1^\\infty$ 型重要极限结构，避免误判为 1。',
      verified: true,
      diff: '基础',
      kind: 'expr',
      answer: ['e'],
      text: '计算重要极限 $\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n$。',
      conditions: ['识别为 $1^\\infty$ 型未定式', '回忆自然常数 $e$ 的定义极限'],
      hints: [
        'H1 方向：括号里趋近 $1$，指数趋近 $\\infty$，这是 $1^\\infty$ 型未定式，绝不能直接等于 $1$！',
        'H2 关键步：取对数 $n\\ln(1+1/n)=\\frac{\\ln(1+1/n)}{1/n}\\to 1$，或直接使用自然常数定义。',
        'H3 框架：识别 $1^\\infty$ → 对数化或由定义得结果 $e$。'
      ],
      transferId: 'k01-eps-n'
    },

    // === 学案拓展单元代表题（覆盖积分、微积分基本定理、反常积分与级数） ===
    {
      id: 'ch18-ftc1',
      code: '第18章 拓展',
      topic: '学案拓展·积分与级数',
      chapterId: 'ch18',
      sourceAnchor: 'ch18-核心定义与定理',
      sourceTitle: '第18章 · 微积分基本定理（FTC）',
      readingTask: '学案拓展单元：对比变上限积分求导（FTC1）与牛顿-莱布尼茨公式（FTC2）。',
      verified: false,
      diff: '中档',
      kind: 'expr',
      answer: ['2xsin(x^2)', '2x*sin(x^2)'],
      text: '【学案拓展 · 第18章】设 $F(x)=\\int_0^{x^2} \\sin t\\,dt$，利用微积分基本定理与链式法则求 $F\'(x)$。',
      conditions: ['识别变上限为复合函数 $u=x^2$', '应用 FTC 与链式法则得 $\\sin(x^2)\\cdot 2x$'],
      hints: [
        'H1 方向：先不要试图积出原函数！把上限 $x^2$ 记成 $u$，结合微积分基本定理和链式法则。',
        'H2 关键步：$\\frac{d}{du}\\int_0^u \\sin t\\,dt = \\sin u$，再乘以 $\\frac{du}{dx}=2x$。',
        'H3 框架：设 $u=x^2$ → 套 FTC + 链式法则 → $F\'(x)=2x\\sin(x^2)$。'
      ],
      transferId: 'ch28-ibp'
    },
    {
      id: 'ch28-ibp',
      code: '第28章 拓展',
      topic: '学案拓展·积分与级数',
      chapterId: 'ch28',
      sourceAnchor: 'ch28-核心定义与定理',
      sourceTitle: '第28章 · 分部积分法',
      readingTask: '学案拓展单元：合理选择 $u$ 与 $dv$ 使积分降阶。',
      verified: false,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '【学案拓展 · 第28章】用分部积分法计算不定积分 $\\int x e^x\\,dx$，并通过求导验算结果。',
      conditions: ['选 $u=x,\\,dv=e^x dx$', '套 $\\int u\\,dv = uv - \\int v\\,du$', '得 $(x-1)e^x + C$ 并求导验算'],
      hints: [
        'H1 方向：选 $u=x$ 还是 $u=e^x$ 可以让求导后次数降低？',
        'H2 关键步：令 $u=x,\\,dv=e^x dx$，则 $du=dx,\\,v=e^x$。',
        'H3 框架：套分部积分得 $xe^x - \\int e^x dx = (x-1)e^x + C$ → 求导复核。'
      ],
      transferId: 'ch33-improper'
    },
    {
      id: 'ch33-improper',
      code: '第33章 拓展',
      topic: '学案拓展·积分与级数',
      chapterId: 'ch33',
      sourceAnchor: 'ch33-核心定义与定理',
      sourceTitle: '第33章 · 反常积分的极限定义',
      readingTask: '学案拓展单元：反常积分必须先写成有限上限 $R\\to\\infty$ 的极限，再判断敛散性。',
      verified: false,
      diff: '基础',
      kind: 'numeric',
      answer: ['1'],
      text: '【学案拓展 · 第33章】判断反常积分 $\\int_1^{\\infty} \\frac{1}{x^2}\\,dx$ 是否收敛；若收敛，求出其值。',
      conditions: ['写成极限 $\\lim_{R\\to\\infty}\\int_1^R x^{-2}\\,dx$', '计算原函数 $-1/x|_1^R = 1 - 1/R$', '取极限得 1（收敛）'],
      hints: [
        'H1 方向：切忌直接把 $\\infty$ 代进原函数，第一步应把上限写成变量 $R$ 再令 $R\\to\\infty$。',
        'H2 关键步：$\\int_1^R x^{-2}dx = [-1/x]_1^R = 1 - 1/R$。',
        'H3 框架：改写为极限 → 算定积分 → 取 $R\\to\\infty$ 得收敛值 1。'
      ],
      transferId: 'ch34-series'
    },
    {
      id: 'ch34-series',
      code: '第34章 拓展',
      topic: '学案拓展·积分与级数',
      chapterId: 'ch34',
      sourceAnchor: 'ch34-核心定义与定理',
      sourceTitle: '第34章 · 无穷级数与 p-级数判别',
      readingTask: '学案拓展单元：区分“通项趋于 0（必要非充分）”与真正的收敛判别。',
      verified: false,
      diff: '中档',
      kind: 'open',
      answer: null,
      text: '【学案拓展 · 第34章】分别判断调和级数 $\\sum_{n=1}^{\\infty}\\frac{1}{n}$ 与 $\\sum_{n=1}^{\\infty}\\frac{1}{n^2}$ 的敛散性，并说明为何“通项 $a_n\\to 0$”不能推出级数收敛。',
      conditions: [
        '指出 $\\sum 1/n$（$p=1$）发散，尽管 $1/n\\to 0$',
        '指出 $\\sum 1/n^2$（$p=2>1$）收敛',
        '明确 $a_n\\to 0$ 仅是收敛的必要条件而非充分条件'
      ],
      hints: [
        'H1 方向：用 $p$-级数判别法（或积分判别法），临界指数 $p$ 是多少？',
        'H2 关键步：$p>1$ 收敛，$p\\le 1$ 发散；调和级数正是“通项趋于 0 却发散”的最著名反例。',
        'H3 框架：分别判定 $p=1$ 发散与 $p=2$ 收敛 → 总结必要非充分逻辑。'
      ],
      transferId: 'ch33-improper'
    }
  ];

  // 从 MIT 18.01 全书 37 章动态构建学案章节原题列表
  // 逐题指定可以安全地核对的结果。多问题干只对数值部分作出反馈。
  const checks = {
    'ch1-a2':['3','先写出增量之差，常数项会怎样变化？'],
    'ch1-a3':['3','一次函数在不同位置的斜率有变化吗？'],
    'ch1-b5':['-1/4','先把两个倒数通分，再约去非零增量。'],
    'ch2-a1':['11','一次函数处处连续，可以直接代入。'],
    'ch2-a2':['4','把分子按平方差分解，注意极限过程里自变量没有取到 2。'],
    'ch2-b5':['1/2','试试用根式的共轭式同时乘分子和分母。'],
    'ch2-b6':['3','让分母和正弦的自变量相同，再补偿多乘的常数。'],
    'ch2-c10':['1/2','把余弦差改写成半角正弦的平方。','ch02-1mcos'],
    'ch2-c11':['2','先求附近的极限，再看这个点需要补什么值。','ch02-ex11'],
    'ch5-a2':['-4','对乘积求导时，注意 y 也随 x 变化。'],
    'ch8-a2':['2.01','先求根号函数在 4 处的切线斜率。'],
    'ch8-a3':['0.05','取零点为展开中心，先确认使用弧度制。'],
    'ch13-a1':['3','先分清斜率与切点的横坐标。','ch13-a1'],
    'ch13-a2':['2','检验两个端点的函数值，再找水平切线。'],
    'ch32-a1':['3','先确认未定式类型，再分别求导。'],
    'ch32-a2':['2/5','分别除以自变量，试着凑出两个重要极限。'],
    'ch32-a3':['1/2','第一次求导后还要重新判断未定式。'],
    'ch32-a4':['0','把乘积改写成对数与倒数的商。'],
    'ch32-a5':['2/3','先代入极限点。是否真的出现了未定式？'],
    'ch32-b6':['0','先求分子的导数，留意复合函数的内层。'],
    'ch32-b7':['0','把指数放到分母，观察多项式的次数怎样下降。'],
    'ch32-b8':['2','用共轭式消去根式差，再同除以自变量。']
  };
  const methods = {
    ch0:'先标出定义域，再检查对称性与角度单位。',
    ch1:'画出局部的割线，区分差商与它的极限。',
    ch2:'先试代入，再区分左右极限与点处函数值。',
    ch3:'圈出最外层运算，先决定用乘积、商还是复合求导法则。',
    ch4:'用箭头把输入到输出的函数依次写出，从最外层求导。',
    ch5:'给出点时先代回原式。对含 y 的项求导时别漏掉内层导数。',
    ch6:'检查底数和真数的范围。变量同时出现在底数与指数时，考虑取对数。',
    ch8:'先定展开中心，写出从中心到目标点的增量。',
    ch9:'列出导数为零或不存在的分界点，再做符号表。',
    ch10:'把约束代入目标函数，保留可行区间与边界候选点。',
    ch11:'先用方程联系各个随时间变化的量，求导后再代入瞬时数据。',
    ch12:'画出当前点的切线，检查分母和迭代后的残差。',
    ch13:'在纸上标出区间端点，依次检查连续、可导及端点值。',
    ch14:'用求导反向检查原函数，留意常数项。',
    ch15:'分离变量时先检查除法会不会漏掉常数解。',
    ch17:'画出积分区间与横轴，区分带符号的积分和面积。',
    ch18:'标记积分的上下限，辨别哪些量依赖外部变量。',
    ch19:'求原函数后先验导数，再按上限减下限代入。',
    ch20:'画出区域，检查对数定义域和积分上下限。',
    ch21:'先画一条代表性截面，标出到旋转轴的距离。',
    ch22:'从一小段贡献开始，写出量纲，再确定积分范围。',
    ch23:'列出节点间距、端点和中间点各自的权重。',
    ch25:'检查正弦和余弦的幂次奇偶，再决定保留哪一个微分因子。',
    ch26:'先配方，再根据平方项的正负选择三角代换和角度范围。',
    ch27:'先比较分子与分母次数，再因式分解分母。',
    ch28:'选择一个求导后更简单的因子，再找另一个因子的原函数。',
    ch29:'先确定参数范围和运动方向，检查曲线是否重复走过。',
    ch30:'先在草稿上画出一个极角区间，标出径向起点和终点。',
    ch32:'先辨别未定式，检查去心邻域中的可导性和分母导数。',
    ch33:'标出所有瑕点或无限端点，每个位置分别写成极限。',
    ch34:'先看通项是否趋零，再判断能否与熟悉的正项级数比较。',
    ch35:'确定展开中心和最低需要的阶数。若求收敛区间，单独检验端点。'
  };
  function getGuideExercises(chapterFilter) {
    const idx = window.STUDY_GUIDE_INDEX;
    if (!idx || !idx.chapters) return [];
    const list = [];
    idx.chapters.forEach(ch => {
      if (chapterFilter && chapterFilter !== 'ALL' && ch.id !== chapterFilter && ch.unitId !== chapterFilter) return;
      ['A', 'B', 'C'].forEach(grp => {
        const diff = grp === 'A' ? '基础' : (grp === 'B' ? '中档' : '挑战');
        (ch.exercises && ch.exercises[grp] || []).forEach(ex => {
          const key = `${ch.id}-${grp.toLowerCase()}${ex.num}`;
          const check = checks[key];
          const twin = check && CORE_QUESTIONS.find(q=>q.id===check[2]);
          list.push({
            id: `guide-${ch.id}-${grp.toLowerCase()}${ex.num}`,
            solution: ex.solution,
            minutes: ex.minutes,
            code: `第${ch.chapter}章 ${grp}${ex.num}`,
            topic: ch.unitShort,
            chapterId: ch.id,
            sourceAnchor: `${ch.id}-分层练习`,
            sourceTitle: `${ch.title} · 分层练习 ${grp}组第${ex.num}题`,
            readingTask: `对照 ${ch.title} 的核心定义与常见错辨，独立写出解题条件与步骤。`,
            verified: ch.verified,
            diff,
            kind: check ? 'numeric' : 'open',
            answer: check ? [check[0]] : null,
            twin: twin?.id,
            text: `【MIT 18.01 ${ch.title} · ${grp}组第${ex.num}题】${ex.text}`,
            conditions: [
              '已明确题目给出的定义域、区间或前提条件',
              '已确定拟使用的定义或定理并逐条验证条件',
              '已完成推导并通过代值/求导/特例复核'
            ],
            hints: twin?.hints || [
              `H1 方向：先回顾「${ch.title}」的核心定义，写下题目已知条件与目标。`,
              'H2 关键步：'+(check?.[1] || methods[ch.id] || ch.summary),
              'H3 框架：写前提 → 选方法/定理 → 规范推导 → 代特值或逆运算验算。'
            ],
            transferId: twin?.transferId || null
          });
        });
      });
    });
    return list;
  }

  function findById(id) {
    if (!id) return null;
    const core = CORE_QUESTIONS.find(q => q.id === id);
    if (core) return core;
    return getGuideExercises('ALL').find(q => q.id === id || q.id === 'guide-' + id) || null;
  }

  return {
    CORE_QUESTIONS,
    getGuideExercises,
    findById
  };
})();
