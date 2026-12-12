// 数分智学伴 V2 · 核心应用逻辑（状态管理、互动中值定理、流式渲染、学案伴读抽屉、错题迁移闭环）
(function () {
  const MODES = ['概念探究', '引导式解题', '解答批改', '错题复盘', '综合练习', '分层出题'];
  const UNITS = [
    { id: 'ALL', label: '全部' }, { id: 'unit0', label: '预备知识' },
    { id: 'unit1', label: '极限与微分' }, { id: 'unit2', label: '微分应用' },
    { id: 'unit3', label: '积分基础' }, { id: 'unit4', label: '积分技巧' },
    { id: 'unit5', label: '洛必达与级数' }
  ];

  const INDEX = window.STUDY_GUIDE_INDEX || { guideBaseUrl: 'https://umtairitsusama.github.io/mit-18-01-chinese-study-guide/', chapters: [] };
  const BANK = window.SX_QUESTION_BANK;
  const PROMPTS = window.SX_PROMPTS;
  const GRADER = window.SX_GRADER;
  const API = window.SX_API;

  const loadJSON = (k, fallback) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : fallback;
    } catch (_) {
      return fallback;
    }
  };

  // 兼容旧版 localStorage 会话键
  const state = {
    page: 'home',
    theme: localStorage.getItem('sx-theme') || 'light',
    mode: '引导式解题',
    sideTab: 'guide',
    navUnit: 'ALL',
    bankSource: 'core', // 'core' | 'guide'
    bankTopic: '全部',
    bankQuery: '',
    bankLimit: 24,
    activeChapterId: 'ch13',
    currentQuestion: null,
    activeTransferId: null,
    drafts: loadJSON('sx-drafts', {}),
    bankChapter: '', level: '', filtered: [], assisted: false, // 若当前在做某条错题的迁移检验题，通过后自动点亮该错题“已复核”
    hintLevel: 0,
    checkedConditions: {},
    messagesByMode: Object.fromEntries(MODES.map(m => [m, loadJSON('sx-v2-chat-' + m, [])])),
    wrong: loadJSON('sx-v2-wrong', []),
    records: loadJSON('sx-v2-records', []),
    pendingFiles: [],
    isStreaming: false,
    abortController: null,
    settings: {
      proxyUrl: localStorage.getItem('sx-proxy-url') || API.DEFAULT_PROXY_URL || '',
      apiKey: sessionStorage.getItem('sx-api-key') || '',
      apiBase: localStorage.getItem('sx-api-base') || API.DEFAULT_BYOK_BASE,
      apiModel: localStorage.getItem('sx-api-model') || API.DEFAULT_BYOK_MODEL,
      apiVision: localStorage.getItem('sx-api-vision') === 'true'
    }
  };

  const $ = id => document.getElementById(id);
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function activeMessages() {
    const key = state.currentQuestion ? 'q-'+state.currentQuestion.id : state.mode;
    if (!state.messagesByMode[key]) state.messagesByMode[key] = loadJSON('sx-v2-chat-'+key,[]);
    return state.messagesByMode[key];
  }
  function saveMessages() {
    const messages = activeMessages().slice(-40).map(({ attachments, boundQuestion, ...message }) => ({
      ...message, boundQuestion: boundQuestion && {chapterId:boundQuestion.chapterId,sourceAnchor:boundQuestion.sourceAnchor,readingTask:boundQuestion.readingTask},
      attachments: attachments?.map(({ kind, name }) => ({ kind, name }))
    }));
    try { localStorage.setItem('sx-v2-chat-' + (state.currentQuestion ? 'q-'+state.currentQuestion.id : state.mode), JSON.stringify(messages)); } catch (_) {}
  }
  function saveWrong() {
    try { localStorage.setItem('sx-v2-wrong', JSON.stringify(state.wrong.slice(0, 40))); } catch (_) {}
  }
  function saveRecords() {
    try { localStorage.setItem('sx-v2-records', JSON.stringify(state.records.slice(0, 200))); } catch (_) {}
  }
  function logRecord(topic, correct, errorType) {
    state.records.unshift({
      time: new Date().toLocaleString('zh-CN'),
      topic: topic || '综合练习',
      mode: state.mode,
      questionId: state.currentQuestion?.id,
      correct: !!correct,
      errorType: errorType || ''
    });
    state.records.length=Math.min(state.records.length,200);
    saveRecords();
  }

  // 局部精准 MathJax 排版（兼容异步加载完成时机，避免首屏裸露 TeX）
  let mathQueue = Promise.resolve();
  function typesetEl(el) {
    const mj = window.MathJax;
    if (!mj?.startup?.promise || !el) return;
    mathQueue = mathQueue.then(() => mj.startup.promise).then(async () => {
      if (!el.isConnected) return;
      // 由移除旧节点的渲染函数释放公式缓存。
      await mj.typesetPromise([el]);
      if (el.id === 'chatlog') scrollReply();
    }).catch(console.error);
  }

  // ===== 主题切换 =====
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = $('theme-btn');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀ 日间' : '☾ 夜间';
    localStorage.setItem('sx-theme', state.theme);
  }

  // ===== 页面路由 =====
  function showPage(page) {
    const ok = ['home', 'nav', 'chat', 'review'].includes(page) ? page : 'home';
    state.page = ok;
    refreshHome();
    document.querySelector('.workspace').classList.remove('reading');
    ['home', 'nav', 'chat', 'review'].forEach(id => {
      const sec = $(id);
      if (sec) sec.classList.toggle('hidden', id !== ok);
    });
    document.querySelectorAll('[data-scroll]').forEach(b => {
      b.classList.toggle('active', b.dataset.scroll === ok);
    });
    if (location.hash !== '#' + ok) {
      try { history.replaceState(null, '', '#' + ok); } catch (_) {}
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (ok === 'nav') renderChapterGrid();
    if (ok === 'review') renderReviewPage();
    if (ok === 'chat') {
      paintChatlog();
      renderGuideDrawer(state.activeChapterId);
      renderScratchPane();
    }
    if (ok !== 'chat') typesetEl($(ok));
  }

  // ===== Hero 拉格朗日中值定理 SVG 互动卡片 =====
  function initMvtInteractive() {
    const slider = $('mvt-slider');
    if (!slider) return;
    // 坐标映射：x in [0, 5.5] -> [50, 380]; y in [0, 27] -> [196, 24]
    const mapX = x => 50 + (x / 5.5) * 330;
    const mapY = y => 196 - (y / 27) * 172;

    // 预画抛物线 y = x^2
    const pts = [];
    for (let x = 0.2; x <= 5.15; x += 0.1) {
      pts.push(`${pts.length ? 'L' : 'M'}${mapX(x).toFixed(1)},${mapY(x * x).toFixed(1)}`);
    }
    $('mvt-curve').setAttribute('d', pts.join(' '));

    // 割线 (1,1) -> (5,25)
    $('mvt-secant').setAttribute('x1', mapX(1));
    $('mvt-secant').setAttribute('y1', mapY(1));
    $('mvt-secant').setAttribute('x2', mapX(5));
    $('mvt-secant').setAttribute('y2', mapY(25));
    $('mvt-p1').setAttribute('cx', mapX(1));
    $('mvt-p1').setAttribute('cy', mapY(1));
    $('mvt-p2').setAttribute('cx', mapX(5));
    $('mvt-p2').setAttribute('cy', mapY(25));

    function updateMvt(c) {
      const y = c * c;
      const slope = 2 * c;
      const isMatch = c === 3;
      const color = isMatch ? '#2A6F4E' : '#B84A39';

      const dx = 1.25;
      const x1 = Math.max(c / 2, c - dx);
      const x2 = Math.min(5.3, c + dx);
      const y1 = y + slope * (x1 - c);
      const y2 = y + slope * (x2 - c);

      const tanLine = $('mvt-tangent');
      tanLine.setAttribute('x1', mapX(x1));
      tanLine.setAttribute('y1', mapY(y1));
      tanLine.setAttribute('x2', mapX(x2));
      tanLine.setAttribute('y2', mapY(y2));
      tanLine.setAttribute('stroke', color);

      const drop = $('mvt-drop');
      drop.setAttribute('x1', mapX(c));
      drop.setAttribute('y1', mapY(y));
      drop.setAttribute('x2', mapX(c));
      drop.setAttribute('y2', mapY(0));

      const pc = $('mvt-pc');
      pc.setAttribute('cx', mapX(c));
      pc.setAttribute('cy', mapY(y));
      pc.setAttribute('fill', color);

      const lbl = $('mvt-clabel');
      $('tan-key').setAttribute('stroke', color);
      $('tan-label').setAttribute('fill', color);
      $('tan-label').textContent = `切线　斜率 ${slope.toFixed(2)}`;
      lbl.setAttribute('x', mapX(c) + 15);
      lbl.setAttribute('y', Math.min(187, mapY(y) + 20));
      lbl.setAttribute('fill', color);
      lbl.textContent = 'c';

      $('mvt-c-val').textContent = c.toFixed(2);
      $('mvt-slope-val').textContent = slope.toFixed(2);
      const st = $('mvt-status');
      if (isMatch) {
        st.textContent = '✓ 切线与割线平行！中值点 c = 3 ∈ (1,5)';
        st.className = 'mvt-match';
      } else {
        st.textContent = slope < 6 ? '切线偏缓（向右增大 c）' : '切线偏陡（向左减小 c）';
        st.className = 'mvt-mismatch';
      }
    }

    const svg = $('mvt-svg');
    const drag = e => {
      const pt = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      slider.value = (pt.x - 50) / 60;
      updateMvt(Number(slider.value));
    };
    svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); drag(e); };
    svg.onpointermove = e => { if (svg.hasPointerCapture(e.pointerId)) drag(e); };
    slider.addEventListener('input', () => updateMvt(Number(slider.value)));
    updateMvt(Number(slider.value));
  }

  // ===== 通道状态检测 =====
  async function refreshChannelStatus() {
    const pill = $('channel-pill');
    const txt = $('channel-text');
    const offlineBanner = $('offline-banner');
    const visionHint = $('vision-hint');

    const st = await API.probeChannel(state.settings);
    pill.className = 'status-pill ' + (st.mode === 'proxy' ? 'online' : st.mode === 'byok' ? 'byok' : 'offline');
    txt.textContent = st.mode === 'offline' ? '本地练习' : st.mode === 'proxy' ? '教学代理' : '个人服务';
    pill.title = st.message;
    $('attach-btn').disabled = st.mode === 'offline';
    $('quick-grade-btn').classList.toggle('hidden', st.mode === 'offline');
    $('modes').classList.toggle('hidden', st.mode === 'offline');
    if (st.mode==='offline' && state.settings.proxyUrl) {
      offlineBanner.querySelector('span').textContent='教学代理未连接。可继续本地练习，或检查 AI 设置。';
    } else {
      offlineBanner.querySelector('span').textContent='本地可练习、查解法。答疑和步骤批改需连接 AI。';
    }
    $('hero-start').textContent = st.mode === 'offline' ? '按章节学习' : '向助教提问';
    $('vision-hint').classList.toggle('hidden', st.mode === 'offline');
    document.body.classList.toggle('local',st.mode === 'offline');
    updateComposer();
    offlineBanner.classList.toggle('hidden', st.mode !== 'offline');
    if (visionHint) {
      visionHint.textContent = st.visionSupported
        ? '可附图片或 PDF'
        : '仅文字型 PDF';
    }
  }

  // ===== Markdown + LaTeX + Rubric 首错高亮 + 白名单学案依据卡渲染 =====
  function extractRefsFromText(rawText) {
    const refs = [];
    const seen = new Set();
    const cleaned = String(rawText || '').replace(/\[REF:([a-z0-9_-]+)\]/gi, (_, rawId) => {
      const chMatch = rawId.toLowerCase().match(/^(ch\d{1,2})/);
      if (chMatch) {
        const ch = INDEX.chapters.find(c => c.id === chMatch[1]);
        if (ch && !seen.has(ch.id)) {
          seen.add(ch.id);
          refs.push(ch);
        }
      }
      return '';
    }).trim();
    return { cleaned, refs };
  }

  function renderMarkdownHTML(raw, audit) {
    const lines = esc(raw).split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const L = lines[i];
      if (/^\s*\|.*\|\s*$/.test(L) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const head = L.split('|').slice(1, -1).map(t => t.trim());
        i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          rows.push(lines[i].split('|').slice(1, -1).map(t => t.trim()));
          i++;
        }
        const firstErrStep = audit && audit.firstDeductStep ? audit.firstDeductStep.step : '';
        let markedErr = false;
        const bodyHTML = rows.map(r => {
          const stepName = (r[0] || '').replace(/\*/g, '').trim();
          let cls = '';
          if (/合计|总分|总计/.test(stepName)) {
            cls = ' class="rubric-total"';
          } else if (!markedErr && firstErrStep && stepName.includes(firstErrStep)) {
            cls = ' class="rubric-first-err"';
            markedErr = true;
          }
          return `<tr${cls}>` + r.map(c => `<td>${c}</td>`).join('') + '</tr>';
        }).join('');
        out.push(`<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyHTML}</tbody></table>`);
        continue;
      }
      const hm = L.match(/^(#{1,6})\s+(.*)$/);
      if (hm) {
        const lvl = Math.min(4, Math.max(3, hm[1].length));
        out.push(`<h${lvl}>${hm[2]}</h${lvl}>`);
        i++;
        continue;
      }
      if (/^---+$/.test(L.trim())) {
        out.push('<hr>');
        i++;
        continue;
      }
      out.push(L);
      i++;
    }

    return out
      .join('\n')
      .replace(/\$\$([\s\S]+?)\$\$/g, '<div class="formula-block">\\[$1\\]</div>')
      .replace(/\$([^$\n]+?)\$/g, '<span class="formula-inline">\\($1\\)</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }

  function buildRefCardsHTML(refs, fallbackQuestion) {
    const items = [...refs];
    if (!items.length && fallbackQuestion && fallbackQuestion.chapterId) {
      const ch = INDEX.chapters.find(c => c.id === fallbackQuestion.chapterId);
      if (ch) items.push(ch);
    }
    if (!items.length) return '';

    return `<div class="ref-cards">${items.slice(0, 2).map(ch => {
      const exactAnchor = (fallbackQuestion && fallbackQuestion.chapterId === ch.id && fallbackQuestion.sourceAnchor)
        ? fallbackQuestion.sourceAnchor
        : ch.anchor;
      const task = (fallbackQuestion && fallbackQuestion.chapterId === ch.id && fallbackQuestion.readingTask)
        ? fallbackQuestion.readingTask
        : (ch.commonPitfalls && ch.commonPitfalls[0] ? `重点辨析：${ch.commonPitfalls[0]}` : ch.summary);
      const tierBadge = ch.verified
        ? '<span class="badge ok">重点章</span>'
        : (ch.tier === 'ext' ? '<span class="badge gold">学案拓展单元</span>' : '<span class="badge">学案</span>');
      const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(exactAnchor);
      const figPreview = ch.figs && ch.figs[0]
        ? `<span class="hint">含几何插图：${esc(ch.figs[0].caption)}</span>`
        : '';
      return `<div class="ref-card">
        <div class="ref-card-top">
          <span class="ref-card-title">📖 学案依据 · ${esc(ch.title)}</span>
          ${tierBadge}
        </div>
        <div class="ref-card-task">${renderMarkdownHTML(task)}</div>
        <div class="ref-card-actions">
          <button type="button" class="btn xs secondary" data-open-drawer="${ch.id}">查看学案</button>
          <a class="btn xs ghost" href="${url}" target="_blank" rel="noopener" data-ext-guide="${ch.id}">新标签打开全书原文 ↗</a>
          ${figPreview}
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  function buildAuditHTML(audit) {
    if (!audit) return '';
    let html = `<div class="rubric-banner">
      <span><strong>步骤评分</strong>　总得分 <strong>${audit.got} / ${audit.total}</strong>${audit.firstDeductStep ? ` ｜ 首次扣分：${esc(audit.firstDeductStep.step)}` : ' ｜ 全部步骤通过'}</span>
      <span class="badge ${audit.consistent ? 'ok' : 'danger'}">${audit.consistent ? '✓ 算术与结论自检一致' : '⚠ 自检发现潜在矛盾'}</span>
    </div>`;
    if (!audit.consistent) {
      html += `<div class="rubric-warn">
        <span>⚠️ 自动自检发现评分表分值/结论可能存在不一致（${esc(audit.warnings.join('；'))}），请人工核对或点击重新批改。</span>
        <button type="button" class="btn xs ghost" data-regrade="1">请求重新核验批改</button>
      </div>`;
    }
    return html;
  }

  function renderBubbleContent(msg, idx) {
    const isUser = msg.role === 'user';
    const { cleaned, refs } = isUser ? { cleaned: msg.text, refs: [] } : extractRefsFromText(msg.text);
    const audit = !isUser ? GRADER.auditRubricConsistency(cleaned) : null;
    const label = isUser
      ? '你'
      : `数分智学伴${msg.isOffline ? ' · 本地' : ''}`;
    const attachHTML = msg.attachments && msg.attachments.length
      ? `<div class="attach-row">${msg.attachments.map(a => a.thumb ? `<img class="attach-thumb" src="${a.thumb}" alt="">` : `<span class="badge muted">${esc(a.name)}</span>`).join('')}</div>`
      : '';
    const refHTML = !isUser && (refs.length || msg.boundQuestion)
      ? buildRefCardsHTML(refs, msg.boundQuestion)
      : '';
    const auditHTML = !isUser ? buildAuditHTML(audit) : '';

    return `<div class="msg ${msg.role}" data-msg-idx="${idx}">
      <div class="bubble">
        <div class="bubble-head">
          <span>${label}</span>
          ${!isUser ? `<button type="button" class="copy-btn" data-copy-idx="${idx}">复制公式原文</button>` : ''}
        </div>
        ${attachHTML}
        <div class="bubble-body">${renderMarkdownHTML(cleaned, audit)}</div>
        ${auditHTML}
        ${refHTML}
      </div>
    </div>`;
  }

  function paintChatlog() {
    const el = $('chatlog');
    if (!el) return;
    const msgs = activeMessages();
    window.MathJax?.typesetClear?.([el]);
    el.innerHTML = msgs.map((m, i) => renderBubbleContent(m, i)).join('') || emptyChat();
    el.querySelectorAll('[data-start]').forEach(b => b.onclick = () => loadQuestion(BANK.findById(b.dataset.start)));
    el.querySelectorAll('[data-book]').forEach(b => b.onclick = () => openBank(b.dataset.book));
    el.scrollTop = el.scrollHeight;
    bindChatBubbleEvents(el);
    typesetEl(el);
  }

  function bindChatResize() {
    const chatlog = $('chatlog');
    const handles = document.querySelectorAll('[data-chat-resize]');
    const storageKey = 'sx-v2-chat-height';
    const minHeight = 240;
    const maxHeight = 1800;
    const clampHeight = height => Math.min(maxHeight, Math.max(minHeight, Math.round(height)));
    const storedHeight = Number(localStorage.getItem(storageKey));
    if (storedHeight > 0 && Number.isFinite(storedHeight)) {
      chatlog.style.setProperty('--chatlog-height', clampHeight(storedHeight) + 'px');
    }

    function resize(height, edge) {
      const previous = chatlog.offsetHeight;
      const next = clampHeight(height);
      if (previous === next) return;
      const atLatest = chatlog.scrollHeight - chatlog.clientHeight - chatlog.scrollTop <= 12;
      chatlog.style.setProperty('--chatlog-height', next + 'px');
      if (atLatest) chatlog.scrollTop = chatlog.scrollHeight;
      if (edge === 'top') window.scrollBy({ top: next - previous, behavior: 'instant' });
    }

    const saveHeight = () => localStorage.setItem(storageKey, String(chatlog.offsetHeight));
    new ResizeObserver(() => {
      if (!chatlog.offsetHeight) return;
      handles.forEach(handle => handle.setAttribute('aria-valuenow', String(chatlog.offsetHeight)));
    }).observe(chatlog);

    handles.forEach(handle => {
      const edge = handle.dataset.chatResize;
      const direction = edge === 'top' ? -1 : 1;
      let drag = null;
      handle.setAttribute('aria-valuemin', String(minHeight));
      handle.setAttribute('aria-valuemax', String(maxHeight));

      handle.addEventListener('pointerdown', event => {
        if (drag || !event.isPrimary || event.button !== 0) return;
        drag = { id: event.pointerId, y: event.clientY, height: chatlog.offsetHeight };
        handle.setPointerCapture(event.pointerId);
        document.documentElement.classList.add('chat-resizing');
        event.preventDefault();
      });
      handle.addEventListener('pointermove', event => {
        if (drag?.id === event.pointerId) resize(drag.height + (event.clientY - drag.y) * direction, edge);
      });
      handle.addEventListener('lostpointercapture', event => {
        if (drag?.id !== event.pointerId) return;
        if (drag.height !== chatlog.offsetHeight) saveHeight();
        drag = null;
        document.documentElement.classList.remove('chat-resizing');
      });
      handle.addEventListener('keydown', event => {
        const heights = {
          ArrowUp: chatlog.offsetHeight - 40 * direction,
          ArrowDown: chatlog.offsetHeight + 40 * direction,
          Home: minHeight,
          End: maxHeight
        };
        if (!Object.hasOwn(heights, event.key)) return;
        event.preventDefault();
        resize(heights[event.key], edge);
        saveHeight();
      });
    });
  }

  function bindChatBubbleEvents(root) {
    root.querySelectorAll('[data-copy-idx]').forEach(btn => {
      btn.onclick = () => {
        const m = activeMessages()[Number(btn.dataset.copyIdx)];
        if (!m) return;
        navigator.clipboard?.writeText(m.text).then(() => {
          btn.textContent = '已复制 ✓';
          setTimeout(() => (btn.textContent = '复制公式原文'), 1400);
        }).catch(() => {});
      };
    });
    root.querySelectorAll('[data-open-drawer]').forEach(btn => {
      btn.onclick = () => {
        const chId = btn.dataset.openDrawer;
        state.activeChapterId = chId;
        switchSideTab('guide');
        renderGuideDrawer(chId);
        markChapterReadInWrongBook(chId);
      };
    });
    root.querySelectorAll('[data-ext-guide]').forEach(link => {
      link.onclick = () => {
        const chId = link.dataset.extGuide;
        markChapterReadInWrongBook(chId);
        showReturnBanner(`已在新标签打开学案原文（${chId.toUpperCase()}），当前题干、草稿与提示进度已完整保留，读完后可直接回到这一步继续作答。`);
      };
    });
    root.querySelectorAll('[data-regrade]').forEach(btn => {
      btn.onclick = () => {
        $('input').value = '自动自检发现上一条批改的评分表总分或结论存在不一致，请你重新独立验算标准答案，确保各步骤得分之和严格等于总分且与正文结论完全自洽。';
        send();
      };
    });
  }

  function showReturnBanner(msg) {
    $('return-banner-text').textContent = '📖 ' + msg;
    $('return-banner').classList.remove('hidden');
  }

  function markChapterReadInWrongBook(chId) {
    let changed = false;
    state.wrong.forEach(w => {
      if (w.chapterId === chId && w.questionId === state.currentQuestion?.id && w.status === 'new') {
        w.status = 'read';
        w.readAt = new Date().toLocaleString('zh-CN');
        changed = true;
      }
    });
    if (changed) {
      saveWrong();
      if (state.page === 'review') renderReviewPage();
    }
  }

  // ===== 模式栏 =====
  function renderModebar() {
    const el = $('modes');
    if (!el) return;
    el.innerHTML = MODES.map(m => `<button type="button" class="mode-pill ${state.mode === m ? 'active' : ''}" data-mode="${m}">${m}</button>`).join('')
      + `<span class="mode-desc">${esc(PROMPTS.MODE_DESCRIPTIONS[state.mode] || '')}</span>`;
    el.querySelectorAll('[data-mode]').forEach(b => {
      b.onclick = () => switchMode(b.dataset.mode);
    });
  }

  function switchMode(m, silent) {
    if (!MODES.includes(m)) return;
    if (state.isStreaming) return;
    state.mode = m;
    renderModebar();
    if (!state.currentQuestion && !activeMessages().length && !silent && API.getStatus().mode !== 'offline') {
      activeMessages().push({
        role: 'assistant',
        text: `**${m}** · ${PROMPTS.MODE_DESCRIPTIONS[m]}。\n\n输入问题，或从题库中选一道练习。`
      });
      saveMessages();
    }
    paintChatlog();
    showPage('chat');
  }

  // ===== 右侧三 Tab =====
  function switchSideTab(tab) {
    state.sideTab = tab;
    if (matchMedia('(max-width: 900px)').matches) {
      document.querySelector('.workspace').classList.add('reading');
      window.scrollTo({top:0,behavior:'instant'});
    }
    $('side-pane-'+tab).scrollTop = 0;
    document.querySelectorAll('[data-side-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.sideTab === tab);
    });
    ['guide', 'bank', 'scratch'].forEach(t => {
      $('side-pane-' + t).classList.toggle('hidden', t !== tab);
    });
    if (tab === 'guide') renderGuideDrawer(state.activeChapterId);
    if (tab === 'bank') renderBank();
    if (tab === 'scratch') {
      if (state.currentQuestion) {state.assisted=true;saveDraft();}
      renderScratchPane();
    }
  }

  // Tab 1: 站内学案伴读抽屉（含原生 SVG 插图与精确锚点）
  function initGuideChapterSelect() {
    const sel = $('guide-chapter-select');
    if (!sel) return;
    sel.innerHTML = INDEX.chapters.map(c => {
      const mark = c.verified ? ' ·重点' : (c.tier === 'ext' ? ' ·拓展' : '');
      return `<option value="${c.id}">${esc(c.title)}${mark}</option>`;
    }).join('');
    sel.value = state.activeChapterId;
    sel.onchange = () => {
      state.activeChapterId = sel.value;
      renderGuideDrawer(sel.value);
    };
  }

  function renderGuideDrawer(chId) {
    const ch = INDEX.chapters.find(c => c.id === chId) || INDEX.chapters[13] || INDEX.chapters[0];
    if (!ch) return;
    state.activeChapterId = ch.id;
    const sel = $('guide-chapter-select');
    if (sel && sel.value !== ch.id) sel.value = ch.id;

    const container = $('guide-drawer-content');
    window.MathJax?.typesetClear?.([container]);
    const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(ch.anchor);
    const tierBadge = ch.verified
      ? '<span class="badge ok">重点章</span>'
      : (ch.tier === 'ext' ? '<span class="badge gold">MIT 18.01 学案拓展单元</span>' : '<span class="badge">学案</span>');

    const figsHTML = (ch.figs || []).map(fig => `
      <div class="guide-fig-card">
        <img src="${fig.file}" alt="${esc(fig.caption)}" data-zoom-src="${fig.file}" loading="lazy">
        <div class="guide-fig-cap">${esc(fig.caption)}（点击放大）</div>
      </div>`).join('');

    const defsHTML = (ch.keyDefinitions || []).length
      ? `<div class="guide-block"><h4>📌 核心概念与小节要点</h4><ul class="guide-list">${ch.keyDefinitions.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>`
      : '';

    const pitsHTML = (ch.commonPitfalls || []).length
      ? `<div class="guide-block"><h4>⚠️ 常见错误与辨析</h4><ul class="guide-list">${ch.commonPitfalls.map(p => `<li>${renderMarkdownHTML(p)}</li>`).join('')}</ul></div>`
      : '';

    const secLinksHTML = (ch.sections || []).slice(0, 8).map(s => {
      const sUrl = INDEX.guideBaseUrl + '#' + encodeURIComponent(s.anchor);
      return `<a class="section-link" href="${sUrl}" target="_blank" rel="noopener" data-drawer-ext="${ch.id}">${esc(s.title)} ↗</a>`;
    }).join('');

    container.innerHTML = `
      <div class="guide-drawer-head">
        <div>
          <strong style="font-family:var(--font-serif);font-size:15.5px;color:var(--ink-strong)">${esc(ch.title)}</strong>
          <div style="margin-top:4px">${tierBadge} <span class="hint">${esc(ch.unitShort)} · ${ch.exerciseCount} 题 · ${(ch.figs || []).length} 图</span></div>
        </div>
      </div>
      <div class="guide-excerpt">${renderMarkdownHTML(ch.summary)}</div>
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px">
        <a class="btn xs primary" href="${url}" target="_blank" rel="noopener" data-drawer-ext="${ch.id}">阅读学案原文 ↗</a>
        <button class="btn xs secondary" id="drawer-ask-chapter" type="button">本章练习</button>
      </div>
      ${figsHTML}
      ${defsHTML}
      ${pitsHTML}
      <div class="guide-block">
        <h4>相关小节</h4>
        <div class="section-links">${secLinksHTML}</div>
      </div>
    `;

    container.querySelectorAll('[data-zoom-src]').forEach(img => {
      img.onclick = () => {
        $('lightbox-img').src = img.dataset.zoomSrc;
        $('img-lightbox').classList.remove('hidden');
      };
    });
    container.querySelectorAll('[data-drawer-ext]').forEach(a => {
      a.onclick = () => {
        markChapterReadInWrongBook(a.dataset.drawerExt);
        showReturnBanner(`已打开《${ch.title}》原文，当前草稿与题目已保留，读完可回到这一步继续。`);
      };
    });
    const askBtn = $('drawer-ask-chapter');
    if (askBtn) {
      askBtn.onclick = () => {
        if (ch.exerciseCount) openBank(ch.id);
        else window.open(url,'_blank','noopener');
      };
      if (!ch.exerciseCount) askBtn.remove();
    }
    typesetEl(container);
  }

  // Tab 2: 真实双源题库（核验母题 + MIT 18.01 全书 356 题）
  function canCheck(item) {
    return !!item.answer || ['ch13-transfer-rolle','ch01-cusp'].includes(item.id);
  }
  function renderBank() {
    $('bank-src-core').className = 'btn xs ' + (state.bankSource === 'core' ? 'primary' : 'ghost');
    $('bank-src-guide').className = 'btn xs ' + (state.bankSource === 'guide' ? 'primary' : 'ghost');

    $('bank-chapter').classList.toggle('hidden', state.bankSource !== 'guide');
    $('bank-chapter').value = state.bankChapter;
    $('bank-search').value = state.bankQuery;
    $('level').value = state.level;
    const chipsEl = $('bank-chips');
    const topics = state.bankSource === 'core'
      ? ['全部', '中值定理', '极限与连续', '导数与微分', '泰勒公式', '学案拓展·积分与级数']
      : ['全部', '预备基础', '极限与微分', '微分应用', '积分基础', '积分技巧', '洛必达与级数'];

    chipsEl.classList.toggle('hidden', state.bankSource === 'guide');
    if (!topics.includes(state.bankTopic)) state.bankTopic = '全部';
    chipsEl.innerHTML = topics.map(t => `<button type="button" class="${state.bankTopic === t ? 'active' : ''}" data-btopic="${t}">${t}</button>`).join('');
    chipsEl.querySelectorAll('[data-btopic]').forEach(b => {
      b.onclick = () => {
        state.bankTopic = b.dataset.btopic;
        state.bankLimit = 24;
        renderBank();
      };
    });

    const pool = state.bankSource === 'core' ? BANK.CORE_QUESTIONS : BANK.getGuideExercises('ALL');
    const qStr = (state.bankQuery || '').trim().toLowerCase();
    const chapterNumber = qStr.match(/^(?:ch|第)\s*(\d{1,2})\s*章?$/);
    const filtered = pool.filter(item => {
      const okTopic = state.bankTopic === '全部' || item.topic === state.bankTopic;
      const okQ = chapterNumber ? item.chapterId==='ch'+Number(chapterNumber[1]) : !qStr
        || item.text.toLowerCase().includes(qStr)
        || item.code.toLowerCase().includes(qStr)
        || item.topic.toLowerCase().includes(qStr)
        || (item.chapterId && item.chapterId.toLowerCase().includes(qStr));
      return okTopic && okQ && (!$('check-only').checked || canCheck(item)) && (!state.level || item.diff === state.level)
        && (!state.bankChapter || state.bankSource === 'core' || item.chapterId === state.bankChapter);
    });

    state.filtered = filtered;
    $('load-random').disabled = !filtered.length;
    $('load-random').textContent = `随机抽题 (${filtered.length})`;
    const shown = filtered.slice(0, state.bankLimit);
    const listEl = $('bank-list');
    window.MathJax?.typesetClear?.([listEl]);
    listEl.innerHTML = shown.map(item => `
      <div class="q-item">
        <div class="q-item-head">
          <span class="badge ${item.verified ? 'ok' : 'muted'}">${esc(item.code)} · ${esc(item.diff)}</span>
          ${canCheck(item) ? '<span class="badge gold">可核对结果</span>' : `<span class="hint">${item.minutes ? item.minutes + ' 分钟' : '推理题'}</span>`}
        </div>
        <div class="q-item-text">${renderMarkdownHTML(item.text.replace(/^【[^】]+】/,''), null)}</div>
        <div class="q-item-actions">
          <button type="button" class="btn xs primary" data-pick-q="${item.id}">开始练习</button>
          <button type="button" class="btn xs ghost" data-preview-ch="${item.chapterId}">读学案</button>
        </div>
      </div>`).join('') || '<div class="hint">未找到匹配题目，请换个关键词试试。</div>';

    const moreBtn = $('bank-more');
    if (shown.length < filtered.length) {
      moreBtn.classList.remove('hidden');
      moreBtn.textContent = `显示更多（已显示 ${shown.length} / ${filtered.length}）`;
    } else {
      moreBtn.classList.add('hidden');
    }

    listEl.querySelectorAll('[data-pick-q]').forEach(b => {
      b.onclick = () => {
        const q = BANK.findById(b.dataset.pickQ);
        if (q) loadQuestion(q);
      };
    });
    listEl.querySelectorAll('[data-preview-ch]').forEach(b => {
      b.onclick = () => {
        state.activeChapterId = b.dataset.previewCh;
        switchSideTab('guide');
      };
    });
    typesetEl(listEl);
  }

  // Tab 3: 本题草稿与条件自查
  function renderScratchPane() {
    const el = $('scratch-content');
    window.MathJax?.typesetClear?.([el]);
    if (!el) return;
    const q = state.currentQuestion;
    const draftKey = 'sx-v2-scratch-' + (q ? q.id : 'general');
    const savedDraft = localStorage.getItem(draftKey) || '';

    if (!q) {
      el.innerHTML = `<div class="checklist-card">
        <h4 style="margin:0 0 6px">通用数学分析自查清单</h4>
        <label class="check-item"><input type="checkbox"> 明确函数定义域、区间开闭端点与趋近方向</label>
        <label class="check-item"><input type="checkbox"> 使用定理（罗尔/拉格朗日/洛必达/泰勒）前逐条验证前提</label>
        <label class="check-item"><input type="checkbox"> 结论已代特值或用反向求导/图像直觉复核</label>
      </div>
      <h4 style="margin:0 0 6px;font-size:13.5px">个人草稿区（自动保存）</h4>
      <textarea id="scratchpad-ta" class="scratchpad" placeholder="在这里随手记录思路、辅助函数或放缩不等式…">${esc(savedDraft)}</textarea>`;
    } else {
      const checks = state.checkedConditions[q.id] || {};
      el.innerHTML = `<div class="checklist-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <strong>当前题：${esc(q.code)}</strong>
          <span class="badge">${esc(q.topic)}</span>
        </div>
        <div style="font-size:13px;margin-bottom:10px">${renderMarkdownHTML(q.text, null)}</div>
        <div style="font-size:12.5px;font-weight:700;margin-bottom:6px;color:var(--brand)">定理条件与关键步自查：</div>
        ${(q.conditions || []).map((c, idx) => `
          <label class="check-item">
            <input type="checkbox" data-cond-idx="${idx}" ${checks[idx] ? 'checked' : ''}>
            <span>${renderMarkdownHTML(c, null)}</span>
          </label>`).join('')}
        <div style="font-size:12px;font-weight:700;margin-top:10px;color:var(--muted)">分层提示进度（防剧透）：</div>
        <div class="hint-steps">
          <div class="hint-step ${state.hintLevel >= 1 ? 'done' : ''}">H1 方向</div>
          <div class="hint-step ${state.hintLevel >= 2 ? 'done' : ''}">H2 关键步</div>
          <div class="hint-step ${state.hintLevel >= 3 ? 'done' : ''}">H3 框架</div>
        </div>
      </div>
      <h4 style="margin:0 0 6px;font-size:13.5px">本题草稿（自动保存）</h4>
      <textarea id="scratchpad-ta" class="scratchpad" placeholder="在此暂存中间算式，跳去学案查定义后返回完好保留…">${esc(savedDraft)}</textarea>`;

      el.querySelectorAll('[data-cond-idx]').forEach(cb => {
        cb.onchange = () => {
          state.checkedConditions[q.id] = state.checkedConditions[q.id] || {};
          state.checkedConditions[q.id][cb.dataset.condIdx] = cb.checked;
        };
      });
    }

    const ta = $('scratchpad-ta');
    if (ta) {
      ta.oninput = () => localStorage.setItem(draftKey, ta.value);
    }
    typesetEl(el);
  }

  // ===== 载入题目到工作台 =====
  function refreshHome() {
    const due = state.wrong.filter(w => !['verified','self'].includes(w.status)).length;
    $('due-count').textContent = due ? ' '+due : '';
    const last = state.currentQuestion || BANK.findById(localStorage.getItem('sx-last'));
    $('home-progress').innerHTML = (last ? `<button id="resume">继续上次的练习 · ${esc(last.code)} →</button>` : '<span>37 章学案　·　356 道分层练习　·　75 幅图解</span>')
      + (due ? `<button id="due">待复习 ${due} 题 →</button>` : '');
    if (last) $('resume').onclick = () => state.currentQuestion ? showPage('chat') : loadQuestion(last);
    if (due) $('due').onclick = () => showPage('review');
  }
  function emptyChat(){
    if (state.currentQuestion) return '<div class="chat-empty">先写下第一步，卡住时可以点「提示」。</div>';
    return `<div class="chat-empty"><strong>从哪一步开始？</strong><p>选一道练习，或输入关键词查找学案。</p>
      <button class="btn secondary sm" data-start="ch02-1mcos">三角极限</button>
      <button class="btn secondary sm" data-start="ch13-a1">中值定理</button>
      <button class="btn secondary sm" data-book="">浏览题库</button></div>`;
  }
  function scrollReply(){
    const el = $('chatlog');
    const latest = el.lastElementChild;
    if (latest) el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + latest.getBoundingClientRect().top - el.getBoundingClientRect().top - 12);
  }
  // 尖点辨析题可分项核对，开放推理仍由学生自查或交给模型。
  function conceptCheck(q){
    const el = $('concept-check');
    if (!['ch13-transfer-rolle','ch01-cusp'].includes(q?.id)) {
      el.innerHTML = '';
      return;
    }
    const verdicts = q.id==='ch13-transfer-rolle' ? ['能用罗尔定理','不能用罗尔定理'] : ['连续且可导','连续但不可导','不连续'];
    const fields = [['左导数',['−1','0','1']],['右导数',['−1','0','1']],['结论',verdicts]];
    el.innerHTML = fields.map(([label,choices])=>`<select aria-label="${label}"><option value="">${label}</option>${choices.map(c=>`<option>${c}</option>`).join('')}</select>`).join('');
    const saved = state.drafts[draftKey()]?.choice;
    [...el.children].forEach((field,i)=>{field.value=saved?.[i] || '';field.onchange=saveDraft;});
  }
  function choices(){
    return [...$('concept-check').children].map(e=>e.value);
  }
  function updateComposer(){
    const q = state.currentQuestion;
    const local = API.getStatus().mode === 'offline';
    $('send').textContent = local ? (q ? (q.answer || choices().length ? '核对结果' : '提交自查') : '查学案') : '发送';
    $('input').placeholder = q ? (local ? '写下你的推理过程，提交后可对照解法…' : '写下推理、疑问或需要批改的步骤…') : (local ? '输入关键词，如「隐函数求导」，查找对应学案…' : '输入你的问题或解题过程…');
    document.querySelector('.quick-row').classList.toggle('hidden', !q);
    $('collect').textContent = state.wrong.some(w=>w.questionId===q?.id) ? '查看错题本' : '加入错题本';
  }
  function openBank(chapter='',query=''){
    $('check-only').checked=false;
    Object.assign(state,{bankChapter:chapter,bankQuery:query,bankSource:'guide',bankTopic:'全部',bankLimit:12,level:''});
    showPage('chat');
    switchSideTab('bank');
  }
  function draftKey(){ return state.currentQuestion?.id || 'general'; }
  function saveDraft(){
    state.drafts[draftKey()] = {transfer:state.activeTransferId,choice:choices(),input:$('input').value, final:$('final-answer-input').value, hint:state.hintLevel, assisted:state.assisted};
    try {localStorage.setItem('sx-drafts',JSON.stringify(state.drafts));} catch {}
  }
  function restoreDraft(){
    conceptCheck(state.currentQuestion);
    const d = state.drafts[draftKey()] || {};
    $('input').value = d.input || '';
    $('final-answer-input').value = d.final || '';
    state.hintLevel = d.hint || 0;
    state.assisted = !!d.assisted;
    updateHintBtn();
  }
  function loadQuestion(q, opts={}) {
    if (!q || state.isStreaming) return;
    saveDraft();
    state.currentQuestion = q;
    state.activeTransferId = opts.transferId || (!opts.fresh && state.drafts[q.id]?.transfer) || null;
    state.activeChapterId = q.chapterId;
    state.pendingFiles = [];
    renderAttachmentChips();
    localStorage.setItem('sx-last',q.id);
    if (opts.fresh) {
      delete state.drafts[q.id];
      delete state.checkedConditions[q.id];
      state.messagesByMode['q-'+q.id] = [];
      saveMessages();
    }
    restoreDraft();
    $('question').classList.remove('hidden');
    window.MathJax?.typesetClear?.([$('question')]);
    $('question').innerHTML = `<div class="q-line"><strong>${esc(q.code)} · ${esc(q.diff)}${q.minutes ? ' · 约 '+q.minutes+' 分钟' : ''}${state.activeTransferId ? ' · 换题检验' : ''}</strong><button class="btn xs ghost" id="unload-q-btn">退出本题</button></div><div>${renderMarkdownHTML(q.text.replace(/^【[^】]+】/,''))}</div>`;
    $('unload-q-btn').onclick = unloadQuestion;
    $('final-answer-box').classList.toggle('hidden', !q.answer);
    const fields = {
      'ch02-ex11':'填补定义的 a 值','ch02-x2sin':'填零点处的导数',
      'ch08-ex81':'填线性近似值','ch08-ex83':'填线性近似值','guide-ch8-a2':'填线性近似值','guide-ch8-a3':'填一阶近似值',
      'guide-ch13-a2':'填中值点 c','ch13-a1':'填中值点 c','ch13-a2':'填中值点 c'
    };
    $('final-answer-input').placeholder = fields[q.twin || q.id] || (q.kind === 'numeric' ? '填最终数值或分数' : '填最终表达式');
    $('return-banner').classList.add('hidden');
    updateComposer();
    showPage('chat');
    typesetEl($('question'));
    if (state.sideTab !== 'guide') {
      state.sideTab = 'guide';
      document.querySelectorAll('[data-side-tab]').forEach(b=>b.classList.toggle('active',b.dataset.sideTab==='guide'));
      ['guide','bank','scratch'].forEach(t=>$('side-pane-'+t).classList.toggle('hidden',t!=='guide'));
    }
    $('side-pane-guide').scrollTop=0;
    saveDraft();
  }
  function unloadQuestion() {
    if (state.isStreaming) return;
    saveDraft();
    state.currentQuestion = null;
    localStorage.removeItem('sx-last');
    state.activeTransferId = null;
    state.pendingFiles = [];
    renderAttachmentChips();
    $('question').classList.add('hidden');
    $('final-answer-box').classList.add('hidden');
    restoreDraft();
    updateComposer();
    refreshHome();
    renderScratchPane();
    paintChatlog();
  }

  function updateHintBtn() {
    const b = $('hint-btn');
    if (!b) return;
    if (state.hintLevel >= 3) {
      b.textContent = '重看提示';
    } else {
      b.textContent = `提示 ${state.hintLevel + 1}/3`;
    }
  }

  function triggerNextHint() {
    const q = state.currentQuestion;
    if (!q || state.isStreaming) return;
    state.hintLevel = state.hintLevel % 3 + 1;
    state.assisted = true;
    saveDraft();
    const hints = (q && q.hints) || [
      'H1 方向：先明确题目涉及的核心定义或定理，列出所有已知条件与区间范围。',
      'H2 关键步：检验每一条定理前提是否满足，再写出最核心的一步变形或等式。',
      'H3 框架：验证前提 → 选定方法/定理 → 规范推导 → 代特值或求导检验结论。'
    ];
    activeMessages().push({
      role: 'assistant',
      text: `**分层提示 H${state.hintLevel}/3**${q ? `（${q.code}）` : ''}\n\n${hints[state.hintLevel - 1]}`,
      isOffline: true
    });
    saveMessages();
    paintChatlog();
    updateHintBtn();
    renderScratchPane();
  }

  // ===== 错题本记录与迁移检验闭环 =====
  function recordWrongItem(q, userAnswer, tag) {
    const item = {
      id: 'w-' + Date.now(),
      questionId: q ? q.id : null,
      code: q ? q.code : '自由提问',
      topic: q ? q.topic : '综合练习',
      chapterId: q ? q.chapterId : state.activeChapterId,
      sourceAnchor: q ? q.sourceAnchor : state.activeChapterId,
      question: q ? q.text : String(userAnswer).slice(0, 120),
      answer: String(userAnswer || ''),
      standard: q && q.answer ? q.answer.join(' / ') : null,
      tag: tag || '最终结论与标准不匹配',
      transferId: q ? nextQuestion(q)?.id : null,
      status: 'new', // 'new' -> 'read' (已回读) -> 'verified' (通过迁移检验才已复核!)
      time: new Date().toLocaleString('zh-CN')
    };
    state.wrong = [item, ...state.wrong.filter(x => x.question !== item.question)].slice(0, 40);
    saveWrong();
    updateComposer();
    refreshHome();
  }

  function renderReviewPage() {
    const container = $('review-container');
    window.MathJax?.typesetClear?.([container]);
    if (!container) return;
    const total = state.records.length;
    const correct = state.records.filter(r => r.correct).length;
    const acc = total ? Math.round((correct / total) * 100) + '%' : '—';
    const verifiedCount = state.wrong.filter(w => w.status === 'verified').length;

    const topics = [...new Set(state.records.map(r=>r.topic))];
    const byTopic = topics.map(t => {
      const list = state.records.filter(r => r.topic === t);
      const ok = list.filter(r => r.correct).length;
      return { topic: t, total: list.length, mastery: list.length ? Math.round((ok / list.length) * 100) : null };
    }).filter(x => x.total > 0);

    const diagHTML = `<div class="diagnosis">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <strong style="font-family:var(--font-serif);font-size:17px;color:var(--ink-strong)">练习记录</strong>
        <span class="hint">仅统计可判定的提交，重复作答分别计次，最多保留 200 次</span>
      </div>
      <div class="stat-row">
        <div class="stat-box"><b>${acc}</b><span>结果正确率</span></div>
        <div class="stat-box"><b>${total}</b><span>有效提交</span></div>
        <div class="stat-box"><b>${state.wrong.length}</b><span>错题归档数</span></div>
        <div class="stat-box"><b style="color:var(--ok)">${verifiedCount} / ${state.wrong.length}</b><span>换题通过</span></div>
      </div>
      ${byTopic.length ? byTopic.map(x => `
        <div class="topicbar">
          <span>${esc(x.topic)}</span>
          <div class="bar"><span style="width:${x.mastery}%"></span></div>
          <b>${x.mastery}%</b>
        </div>`).join('') : '<div class="hint">完成可核对结果的练习后，这里会显示各知识点的作答正确率。</div>'}
    </div>`;

    if (!state.wrong.length) {
      container.innerHTML = diagHTML + `<div class="card"><div class="hint" style="font-size:14px">还没有错题。做题时可以手动收藏，数值核对出错也会自动收录。</div><button class="btn primary sm" id="try-one">练一道极限题 →</button></div>`;
      $('try-one').onclick = () => loadQuestion(BANK.findById('ch02-1mcos'));
      return;
    }

    const listHTML = state.wrong.map((w, idx) => {
      const statusBadge = w.status === 'verified'
        ? '<span class="badge ok">换题通过</span>'
        : w.status === 'self' ? '<span class="badge">已自评</span>'
        : w.status === 'read' ? '<span class="badge gold">已看学案</span>'
        : '<span class="badge danger">待复习</span>';
      const guideUrl = INDEX.guideBaseUrl + '#' + encodeURIComponent(w.sourceAnchor || w.chapterId || 'ch13');
      return `<div class="wrong-card ${w.status}">
        <div class="wrong-top">
          <div><strong>${esc(w.code)}</strong> · <span class="badge muted">${esc(w.tag)}</span></div>
          ${statusBadge}
        </div>
        <div style="margin:10px 0">${renderMarkdownHTML(w.question)}</div>
        <details><summary>查看上次作答</summary><div class="previous">${esc(w.answer || '未填写')}</div></details>
        <div class="hint">${esc(w.time)}</div>
        <div class="wrong-actions">
          <button class="btn sm primary" data-redo="${idx}">重做原题</button>
          <button type="button" class="btn sm secondary" data-w-drawer="${idx}">读学案</button>
          <a class="btn sm ghost" href="${guideUrl}" target="_blank" rel="noopener" data-w-ext="${idx}">原文 ↗</a>
          <button class="btn sm secondary" data-w-transfer="${idx}">换题检验 →</button>
          ${w.status !== 'verified' ? `<button class="btn sm ghost" data-w-mark-ok="${idx}">${w.status==='self'?'恢复待复习':'自评已掌握'}</button>` : ''}
        </div></div>`;
    });
    container.innerHTML = diagHTML + listHTML.join('');
    container.querySelectorAll('[data-redo]').forEach(b => b.onclick = () => {
      const w = state.wrong[Number(b.dataset.redo)];
      loadQuestion(BANK.findById(w.questionId), {fresh:true});
    });

    container.querySelectorAll('[data-w-drawer]').forEach(b => {
      b.onclick = () => {
        const w = state.wrong[Number(b.dataset.wDrawer)];
        if (!w) return;
        if (w.status === 'new') { w.status = 'read'; w.readAt = new Date().toLocaleString('zh-CN'); saveWrong(); }
        state.activeChapterId = w.chapterId || 'ch13';
        showPage('chat');
        switchSideTab('guide');
      };
    });
    container.querySelectorAll('[data-w-ext]').forEach(a => {
      a.onclick = () => {
        const w = state.wrong[Number(a.dataset.wExt)];
        if (w && w.status === 'new') {
          w.status = 'read';
          w.readAt = new Date().toLocaleString('zh-CN');
          saveWrong();
          renderReviewPage();
        }
      };
    });
    container.querySelectorAll('[data-w-transfer]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.wTransfer);
        const w = state.wrong[idx];
        if (!w) return;
        const tq = nextQuestion(BANK.findById(w.questionId));
        if (tq) {
          switchMode('引导式解题', true);
          loadQuestion(tq, {transferId:w.id, fresh:true});
        }
      };
    });
    container.querySelectorAll('[data-w-mark-ok]').forEach(b => {
      b.onclick = () => {
        const w = state.wrong[Number(b.dataset.wMarkOk)];
        if (!w) return;
        w.status = w.status === 'self' ? 'new' : 'self';
        refreshHome();
        saveWrong();
        renderReviewPage();
      };
    });
    typesetEl(container);
  }

  // ===== 全书 37 章知识导航渲染 =====
  function renderChapterGrid() {
    const tabsEl = $('unit-tabs');
    const gridEl = $('chapter-grid');
    if (!tabsEl || !gridEl) return;
    window.MathJax?.typesetClear?.([gridEl]);

    tabsEl.innerHTML = UNITS.map(u => `<button type="button" class="unit-tab ${state.navUnit === u.id ? 'active' : ''}" data-unit="${u.id}">${u.label}</button>`).join('');
    tabsEl.querySelectorAll('[data-unit]').forEach(b => {
      b.onclick = () => {
        state.navUnit = b.dataset.unit;
        renderChapterGrid();
      };
    });

    const term = $('chapter-search').value.trim().toLowerCase();
    const chapterNo = term.match(/^(?:ch|第)?\s*(\d{1,2})\s*章?$/);
    const list = INDEX.chapters.filter(c => (state.navUnit === 'ALL' || c.unitId === state.navUnit) &&
      (!term || (chapterNo ? c.chapter===Number(chapterNo[1]) :
        [c.title,...c.keyDefinitions,...c.sections.map(s=>s.title), ...Object.values(c.exercises).flat().map(x=>x.text)].join(' ').toLowerCase().includes(term))));
    $('result-count').textContent = `找到 ${list.length} 章`;
    gridEl.innerHTML = list.map(ch => {
      const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(ch.anchor);
      const badge = ch.verified
        ? '<span class="badge ok">重点章</span>'
        : (ch.tier === 'ext' ? '<span class="badge gold">学案拓展单元</span>' : '<span class="badge">核心重点区</span>');
      return `<article class="chapter-card ${ch.tier === 'ext' ? 'ext' : ''}">
        <div class="chapter-card-meta">
          ${badge}
          <span class="hint">${ch.exerciseCount} 题 · ${(ch.figs || []).length} 图</span>
        </div>
        <h3>${esc(ch.title)}</h3>
        <p>${renderMarkdownHTML(ch.summary)}</p>
        <div class="chapter-card-actions">
          <button type="button" class="btn xs primary" data-nav-drawer="${ch.id}">读学案</button>
          ${ch.exerciseCount ? `<button class="btn sm secondary" data-nav-ask="${ch.id}">本章练习</button>` : ''}
          <a class="btn xs ghost" href="${url}" target="_blank" rel="noopener">学案原文 ↗</a>
        </div>
      </article>`;
    }).join('');

    gridEl.querySelectorAll('[data-nav-drawer]').forEach(b => {
      b.onclick = () => {
        state.activeChapterId = b.dataset.navDrawer;
        showPage('chat');
        switchSideTab('guide');
      };
    });
    gridEl.querySelectorAll('[data-nav-ask]').forEach(b => {
      b.onclick = () => {
        const ch = INDEX.chapters.find(c => c.id === b.dataset.navAsk);
        if (!ch) return;
        state.activeChapterId = ch.id;
        const hit = Object.values(ch.exercises).flat().some(x=>x.text.toLowerCase().includes(term));
        openBank(ch.id, term && hit && !chapterNo ? term : '');
      };
    });
    if (!list.length) gridEl.innerHTML = '<p>没有匹配的章节，请换个关键词或切换到「全部」。</p>';
    typesetEl(gridEl);
  }

  // ===== 附件解析（PDF 文本提取 + 视觉能力诚实提示） =====
  async function loadPdfJs() {
    if (window.__pdfjs) return window.__pdfjs;
    const urls = [
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.min.mjs',
      'https://unpkg.com/pdfjs-dist@4.6.82/build/pdf.min.mjs'
    ];
    for (const u of urls) {
      try {
        const mod = await import(u);
        mod.GlobalWorkerOptions.workerSrc = u.replace('pdf.min.mjs', 'pdf.worker.min.mjs');
        window.__pdfjs = mod;
        return mod;
      } catch (_) {}
    }
    throw new Error('pdf.js 加载失败，请检查网络连接');
  }

  async function processFile(file, visionSupported) {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdfjs = await loadPdfJs();
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const maxPages = Math.min(doc.numPages, 8);
      let text = '';
      const images = [];
      for (let p = 1; p <= maxPages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        const pt = tc.items.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
        if (pt) text += (text ? '\n\n' : '') + `第${p}页：${pt}`;
        if (!pt && visionSupported) {
          const viewport = page.getViewport({ scale: 1 });
          const scaled = page.getViewport({ scale: 1600 / Math.max(viewport.width, viewport.height) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(scaled.width);
          canvas.height = Math.ceil(scaled.height);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport: scaled }).promise;
          images.push(canvas.toDataURL('image/jpeg', 0.85));
        }
      }
      if (text.length > 10000) text = text.slice(0, 10000) + '\n…（仅提取前 8 页文本）';
      return { kind: 'pdf', name: file.name, text, images, thumb: '' };
    }
    if (file.type && file.type.startsWith('image/')) {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d', { alpha: false });
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        return { kind: 'image', name: file.name, dataUrl, thumb: dataUrl };
      } finally {
        bitmap.close();
      }
    }
    throw new Error('仅支持 PDF 或图片文件');
  }

  async function handleFiles(files) {
    const status = API.getStatus();
    for (const f of [...files]) {
      if (state.pendingFiles.length >= 4) break;
      if (f.size > 15 * 1024 * 1024) continue;
      $('status-tag').textContent = '解析附件…';
      try {
        const parsed = await processFile(f, status.visionSupported);
        if (parsed.kind === 'image' && !status.visionSupported) {
          showReturnBanner(`已暂存图片「${f.name}」。发送前请在「AI 设置」连接支持图片的模型。`);
        }
        if (parsed.kind === 'pdf' && !parsed.text && !parsed.images.length) {
          showReturnBanner(`PDF「${f.name}」未提取到文字。连接视觉模型后请重新上传，或手动输入题干。`);
        }
        state.pendingFiles.push(parsed);
        renderAttachmentChips();
      } catch (e) {
        showReturnBanner('附件解析失败：' + (e.message || e));
      }
    }
    $('status-tag').textContent = '就绪';
  }

  function renderAttachmentChips() {
    const el = $('attach-list');
    el.classList.toggle('hidden', !state.pendingFiles.length);
    el.innerHTML = state.pendingFiles.map((f, i) => `
      <div class="attach-chip">
        ${f.thumb ? `<img src="${f.thumb}" alt="">` : '<span class="attach-pdf">PDF</span>'}
        <span>${esc(f.name)}</span>
        <button type="button" data-rm-att="${i}" aria-label="移除">×</button>
      </div>`).join('');
    el.querySelectorAll('[data-rm-att]').forEach(b => {
      b.onclick = () => {
        state.pendingFiles.splice(Number(b.dataset.rmAtt), 1);
        renderAttachmentChips();
      };
    });
  }

  // ===== 核心发送 + 分离判分 + SSE 流式输出 =====
  function nextQuestion(q) {
    if (!q) return null;
    if (q.transferId) return BANK.findById(q.transferId);
    const pool = BANK.getGuideExercises(q.chapterId);
    return pool[(pool.findIndex(x=>x.id===q.id)+1)%pool.length];
  }
  function localReply(text) {
    activeMessages().push({role:'assistant',text,isOffline:true});
    saveMessages();
    paintChatlog();
    updateComposer();
  }
  function reference(q) {
    if (q.solution) return q.solution;
    const points = q.conditions.map((line,i)=>`${i+1}. ${line}`).join('\n');
    const extra = {
      'ch13-a1': '解方程得 $c=3$，满足 $1<c<5$。代回 $f\\prime(3)=6$，与割线斜率相等。',
      'ch13-a2': '因此 $c=1$，它在 $(0,2)$ 内。',
      'ch13-transfer-rolle': '内部有一个不可导点，所以不能应用罗尔定理。其余点的导数只能取 $-1$ 或 $1$，没有水平切线。',
      'ch02-e-limit': '由自然常数的定义，极限为 $e$。',
      'ch02-1mcos': '写成 $\\frac12(\\frac{\\sin(x/2)}{x/2})^2$，括号内趋于 $1$。',
      'k01-eps-n': '若要求 $N$ 为自然数，就取 $\\lceil1/\\varepsilon\\rceil$。'
    };
    return points + (extra[q.id] ? '\n'+extra[q.id] : '');
  }
  function showSolution() {
    if (!state.currentQuestion || state.isStreaming) return;
    state.assisted=true;
    saveDraft();
    localReply('**'+(state.currentQuestion.solution ? '学案参考解法' : '解题要点')+'**\n\n'+reference(state.currentQuestion));
  }
  function verifyTransfer() {
    const item = state.wrong.find(w=>w.id===state.activeTransferId);
    if (!item || state.assisted) return false;
    item.status='verified';
    item.verifiedAt=new Date().toLocaleString('zh-CN');
    state.activeTransferId=null;
    saveDraft();
    saveWrong(); refreshHome();
    return true;
  }
  function feedback(q, evaluation) {
    if (evaluation.status === 'correct') {
      const passed = verifyTransfer();
      if(choices().length) return '**判断正确。** 左右导数不同，所以函数在零点不可导。'+(passed?'已记录换题通过。':'');
      return '**最终结果正确。** '+ (passed ? '已记录换题通过。' : '这里只核对了结果，推导请对照解法。')+
        ((q.twin || q.id)==='ch13-a1' ? '\n\n代回可知 $f\\prime(3)=6$。再检查一下，是否写明了闭区间连续、开区间可导？' : '');
    }
    if (evaluation.status === 'wrong') {
      const value = GRADER.parseSingleNumber(evaluation.extracted);
      let tip = q.hints[0];
      if ((q.twin || q.id)==='ch13-a1' && value===6) tip='你填的 $6$ 是割线斜率。题目要找横坐标 $c$，它必须在 $(1,5)$ 内。试着让 $f\\prime(c)=6$，再解出 $c$。';
      if (q.id==='k03-taylor-sinx' && Math.abs(value-1/6)<1e-10) tip='检查三次项的符号。$\\sin x$ 的三阶导数在零点取什么值？';
      return '**结果还需检查，已加入错题本。**\n\n'+tip;
    }
    if (q.answer) return '**暂未判分。** 本地只核对最终答案栏里的数值、分数或已收录的表达式。请检查填写方式，也可以点「看解法」自行比对。';
    return '**已保存你的作答。** 开放题请对照下方要点，找出自己第一处不同的推理。此次自查不计分。\n\n'+reference(q);
  }

  async function send() {
    if (state.isStreaming) return;
    if (API.getStatus().mode==='checking') {showReturnBanner('正在检查连接，请稍后再试。');return;}
    const inp = $('input');
    const faInp = $('final-answer-input');
    const selection = choices();
    const hasSelection = selection.some(Boolean);
    if (hasSelection && !selection.every(Boolean)) {
      $('concept-check').querySelector('select:has(option:checked[value=""])')?.focus();
      showReturnBanner('请补齐左导数、右导数和结论。');
      return;
    }
    $('return-banner').classList.add('hidden');
    const processText = [hasSelection ? `左导数 ${selection[0]}，右导数 ${selection[1]}，${selection[2]}` : '',inp.value.trim()].filter(Boolean).join('\n');
    const finalAns = state.currentQuestion && state.currentQuestion.answer != null ? faInp.value.trim() : '';

    if (!processText && !finalAns && !state.pendingFiles.length) {
      if (selection.length) { $('concept-check').firstElementChild.focus(); return; }
      if (state.currentQuestion?.answer) { faInp.focus(); return; }
      inp.focus();
      return;
    }

    const q = state.currentQuestion;
    const combinedUserDisplay = [
      finalAns ? `【最终答案】${finalAns}` : '',
      processText
    ].filter(Boolean).join('\n');

    const local = API.getStatus().mode === 'offline';
    if (local && !q) {
      const matches = PROMPTS.matchGuideChapters(processText,null);
      const ch = matches[0] || INDEX.chapters.find(c=>c.title.includes(processText));
      activeMessages().push({role:'user',text:processText});
      inp.value=''; saveDraft();
      if (ch) {
        state.activeChapterId=ch.id;
        activeMessages().push({role:'assistant',isOffline:true,text:`**${ch.title}**\n\n${ch.summary}\n\n这是本地学案摘要。需要针对你的问题讲解时，请连接 AI。\n[REF:${ch.id}]`});
        saveMessages();paintChatlog();renderGuideDrawer(ch.id);
      } else localReply('本地学案中没有找到对应内容。可以换个关键词，如「极限」「中值定理」，也可以连接 AI 后提问。');
      return;
    }
    const atts = state.pendingFiles.slice();
    if (atts.some(a => a.kind === 'image' || a.images?.length) && !API.getStatus().visionSupported) {
      showReturnBanner('当前通道无法读取图片。请在「AI 设置」连接视觉模型，或移除图片后发送文字题干。');
      return;
    }
    if (atts.some(a => a.kind === 'pdf' && !a.text && !a.images.length)) {
      showReturnBanner('存在无法读取的 PDF。请移除该附件，或连接视觉模型后重新上传。');
      return;
    }
    const historyBefore = activeMessages().filter(m => m.text);
    state.pendingFiles = [];
    renderAttachmentChips();
    inp.value = '';
    faInp.value = '';

    // 1. 写入用户消息
    activeMessages().push({
      role: 'user',
      text: combinedUserDisplay || '（已上传附件，请结合附件回答）',
      attachments: atts
    });
    saveMessages();

    saveDraft();
    const sepEval = q && finalAns ? GRADER.evaluateSeparatedAnswer(q,finalAns,'') : {status:'route_ai'};
    if (hasSelection) {
      const verdict = q.id==='ch13-transfer-rolle' ? '不能用罗尔定理' : '连续但不可导';
      sepEval.status = selection.join() === ['−1','1',verdict].join() ? 'correct' : 'wrong';
    }
    const graded = ['wrong','correct'].includes(sepEval.status);
    if (graded) {
      const wrong = sepEval.status==='wrong';
      const tag = (q.twin || q.id)==='ch13-a1' && GRADER.parseSingleNumber(finalAns)===6 ? '混淆斜率与横坐标' : '结果不符';
      if (wrong) recordWrongItem(q,combinedUserDisplay,tag);
      logRecord(q.topic,!wrong,wrong?tag:'');
    }
    if (local || graded) {
      if ((local && !q.answer && !graded) || sepEval.status==='wrong') {state.assisted=true; saveDraft();}
      localReply(feedback(q,sepEval));
      if (local) return;
    }

    // 3. 匹配白名单学案章节并同步右侧伴读抽屉
    const matchedChapters = PROMPTS.matchGuideChapters(combinedUserDisplay + ' ' + (q ? q.text : ''), q);
    if (matchedChapters[0]) {
      state.activeChapterId = matchedChapters[0].id;
      if (state.sideTab === 'guide') renderGuideDrawer(state.activeChapterId);
    }

    // 4. 占位助手流式气泡
    const assistantMsg = {
      role: 'assistant',
      text: '',
      isOffline: false,
      boundQuestion: q || null
    };
    activeMessages().push(assistantMsg);
    const botIdx = activeMessages().length - 1;
    paintChatlog();

    state.isStreaming = true;
    state.abortController = new AbortController();
    $('send').disabled = true;
    $('thinking').classList.remove('hidden');
    $('status-tag').textContent = '流式输出中…';

    let lastRenderAt = 0;
    const chatlogEl = $('chatlog');

    try {
      const userPromptForModel = q
        ? `【当前练习题：${q.code}】${q.text}\n【学生提交】\n${combinedUserDisplay}`
        : combinedUserDisplay;

      const res = await API.streamChat({
        mode: state.mode,
        userText: userPromptForModel,
        attachments: atts,
        history: historyBefore,
        currentQuestion: q,
        matchedChapters,
        settings: state.settings,
        signal: state.abortController.signal,
        onToken: (_, fullText) => {
          assistantMsg.text = fullText;
          const now = Date.now();
          if (now - lastRenderAt > 240) {
            lastRenderAt = now;
            const node = chatlogEl.querySelector(`[data-msg-idx="${botIdx}"] .bubble-body`);
            if (node) {
              node.innerHTML = renderMarkdownHTML(extractRefsFromText(fullText).cleaned, null);
              chatlogEl.scrollTop = chatlogEl.scrollHeight;
            }
          }
        }
      });

      assistantMsg.text = res.text;
      assistantMsg.isOffline = !!res.isOffline;
      if (res.skippedImages && res.skippedImages.length) {
        assistantMsg.text += `\n\n> ℹ️ 说明：当前通道为纯文本模型，未发送图片附件（${res.skippedImages.join('、')}）；如需识图请切换支持视觉的自定义 API。`;
      }

      // 同一次提交只统计一次。矛盾评分或无合计的表格不参与学习记录。
      if (state.mode === '解答批改' && !graded && q && processText) {
        const audit = GRADER.auditRubricConsistency(assistantMsg.text);
        if (audit?.consistent && audit.total>0) {
          const full = audit.got === audit.total;
          logRecord(q.topic,full,audit.firstDeductStep?.step || '');
          if (!full) { state.assisted = true;saveDraft();recordWrongItem(q,combinedUserDisplay,'步骤扣分'); }
          else if (verifyTransfer()) assistantMsg.text+='\n\n换题检验已通过。';
        }
      }
      $('status-tag').textContent = '已完成';
    } catch (e) {
      if (e.name === 'AbortError') {
        assistantMsg.text = (assistantMsg.text || '') + '\n\n*（已手动停止生成）*';
        $('status-tag').textContent = '已停止';
      } else {
        assistantMsg.text = `⚠️ **请求未成功**：${String(e.message).replace(/sk-[a-z0-9_-]+/ig,"[已隐藏]")}\n\n你可以检查右上角「AI 设置」中的 Key/代理地址，或清空自定义 Key 切换回本地练习。`;
        $('status-tag').textContent = '连接异常';
      }
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      $('send').disabled = false;
      $('thinking').classList.add('hidden');
      saveMessages();
      paintChatlog();
    }
  }

  // ===== 导出功能 =====
  function downloadText(filename, content) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function exportChat() {
    const msgs = activeMessages();
    if (!msgs.length && !state.currentQuestion) { showReturnBanner('还没有可导出的对话。'); return; }
    const lines = [
      `# 数分智学伴 · ${state.mode} 对话记录`, state.currentQuestion?.text || "",
      '',
      `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
      `- 消息数：${msgs.length}`,
      ''
    ];
    msgs.forEach((m, i) => {
      lines.push(`## ${i + 1}. ${m.role === 'user' ? '学生' : '数分智学伴'}`, '', m.text, '');
    });
    downloadText(`数分智学伴V2_${state.mode}.md`, lines.join('\n'));
  }

  function exportReviewNotes() {
    const lines = [
      '# 数分智学伴 V2 · 错题复盘与迁移复习笔记',
      '',
      `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
      `- 累计作答：${state.records.length} ｜ 错题归档：${state.wrong.length}`,
      '',
      '## 错题与学案回读清单',
      ''
    ];
    state.wrong.forEach((w, i) => {
      const st = w.status === 'verified' ? '已复核' : w.status==='self' ? '已自评' : (w.status === 'read' ? '已回读' : '待回读');
      const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(w.sourceAnchor || w.chapterId || 'ch13');
      lines.push(`### ${i + 1}. [${st}] ${w.code}（${w.tag}）`);
      lines.push(`- 题目：${w.question}`);
      lines.push(`- 原答：${w.answer}`);
      if (w.standard) lines.push(`- 参考结论：${w.standard}`);
      lines.push(`- 对应 MIT 18.01 学案：${url}`, '');
    });
    downloadText('数分智学伴V2_错题复习笔记.md', lines.join('\n'));
  }

  // ===== 弹窗与公共机清除 =====
  function openSettings() {
    document.querySelector('main').inert=true;
    document.querySelector('header').inert=true;
    $('set-proxy').value = state.settings.proxyUrl;
    $('set-key').value = state.settings.apiKey;
    $('set-base').value = state.settings.apiBase;
    $('set-model').value = state.settings.apiModel;
    $('set-vision').checked = state.settings.apiVision;
    $('settings-modal').classList.remove('hidden');
    $('set-close').focus();
  }
  function closeSettings() {
    if ($('settings-modal').classList.contains('hidden')) return;
    $('settings-modal').classList.add('hidden');
    document.querySelector('main').inert=false;
    document.querySelector('header').inert=false;
    $('set-key').value='';
    $('settings-btn').focus({preventScroll:true});
  }
  async function saveSettings() {
    const proxy = $('set-proxy').value.trim().replace(/\/+$/, '');
    const key = $('set-key').value.trim();
    const base = $('set-base').value.trim() || API.DEFAULT_BYOK_BASE;
    const model = $('set-model').value.trim() || API.DEFAULT_BYOK_MODEL;
    const apiVision = $('set-vision').checked;
    if (key) {
      try { API.completionURL(base); } catch (e) { alert(e.message); return; }
    }
    state.settings = { proxyUrl: proxy, apiKey: key, apiBase: base, apiModel: model, apiVision };
    localStorage.setItem('sx-proxy-url', proxy);
    sessionStorage.setItem('sx-api-key', key);
    localStorage.removeItem('sx-api-key');
    localStorage.setItem('sx-api-base', base);
    localStorage.setItem('sx-api-model', model);
    localStorage.setItem('sx-api-vision', String(apiVision));
    closeSettings();
    await refreshChannelStatus();
  }
  function wipeAllLocalData() {
    if (!confirm('确定清除当前浏览器中保存的个人 API Key、对话记录、错题本和草稿吗？（适用于公共电脑离开前）')) return;
    sessionStorage.removeItem('sx-api-key');
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith('sx-')) localStorage.removeItem(k);
    });
    location.reload();
  }

  // ===== URL 双向深链承接（支持学案站 ?q=ch13-a1 或 ?ch=ch13 一键跳入） =====
  function handleDeepLink() {
    const params = new URLSearchParams(location.search);
    const qid = params.get('q');
    const ch = params.get('ch');
    if (qid) {
      const q = BANK.findById(qid);
      if (q) {
        switchMode('引导式解题', true);
        loadQuestion(q);
        return true;
      }
    }
    if (ch && INDEX.chapters.some(c => c.id === ch)) {
      state.activeChapterId = ch;
      showPage('chat');
      switchSideTab('guide');
      return true;
    }
    return false;
  }

  // ===== 事件绑定 =====
  function bindEvents() {
    document.querySelectorAll('[data-scroll]').forEach(el => {
      el.onclick = e => {
        e.preventDefault();
        showPage(el.dataset.scroll);
      };
    });
    $('theme-btn').onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
    };
    $('settings-btn').onclick = openSettings;
    $('offline-open-settings').onclick = openSettings;
    $('set-close').onclick = closeSettings;
    $('set-save').onclick = saveSettings;
    $('set-reset').onclick = () => {
      $('set-proxy').value = API.DEFAULT_PROXY_URL || '';
      $('set-vision').checked = false;
      $('set-key').value = '';
      $('set-base').value = API.DEFAULT_BYOK_BASE;
      $('set-model').value = API.DEFAULT_BYOK_MODEL;
    };
    $('set-wipe-all').onclick = wipeAllLocalData;
    $('settings-modal').onclick = e => { if (e.target === $('settings-modal')) closeSettings(); };

    $('hero-start').onclick = () => {
      if (API.getStatus().mode === 'offline') return search('');
      unloadQuestion(); switchMode('引导式解题',true);
      $('input').focus({preventScroll:true});
    };
    function search(term){
      $('chapter-search').value=term;
      state.navUnit='ALL';
      showPage('nav');
    }
    $('search-form').onsubmit = e => {e.preventDefault(); search($('home-search').value);};
    $('chapter-search').oninput=renderChapterGrid;
    document.querySelectorAll('[data-find]').forEach(b=>b.onclick=()=>search(b.dataset.find));
    document.querySelectorAll('[data-pane]').forEach(b=>b.onclick=()=>switchSideTab(b.dataset.pane));
    document.querySelector('.back-chat').onclick=()=>showPage('chat');
    $('bank-chapter').innerHTML='<option value="">全部章节</option>'+INDEX.chapters.filter(c=>c.exerciseCount).map(c=>`<option value="${c.id}">${esc(c.title)}</option>`).join('');
    $('check-only').onchange=()=>{state.bankLimit=12;renderBank();};
    $('bank-chapter').onchange=e=>{state.bankChapter=e.target.value;state.bankQuery='';state.bankLimit=12;renderBank();};
    $('level').onchange=e=>{state.level=e.target.value;state.bankLimit=12;renderBank();};
    ['input','final-answer-input'].forEach(id=>$(id).oninput=saveDraft);
    $('final-answer-input').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)send();};
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'){
        if (!$('settings-modal').classList.contains('hidden')) return closeSettings();
        $('img-lightbox').classList.add('hidden');
        document.querySelector('.workspace').classList.remove('reading');
      }
    });
    $('hero-demo-ch13').onclick = () => {
      const q = BANK.findById('ch13-a1');
      switchMode('引导式解题', true);
      if (q) loadQuestion(q);
    };
    $('mvt-try-a1').onclick = () => $('hero-demo-ch13').click();

    document.querySelectorAll('[data-load-qid]').forEach(b => {
      b.onclick = () => {
        const q = BANK.findById(b.dataset.loadQid);
        if (q) {
          switchMode('引导式解题', true);
          loadQuestion(q);
        }
      };
    });

    // 右侧三 Tab
    document.querySelectorAll('[data-side-tab]').forEach(b => {
      b.onclick = () => switchSideTab(b.dataset.sideTab);
    });
    $('bank-src-core').onclick = () => { state.bankSource = 'core'; state.bankTopic = '全部'; state.bankChapter='';state.bankQuery='';state.bankLimit = 12; renderBank(); };
    $('bank-src-guide').onclick = () => { state.bankSource = 'guide'; state.bankTopic = '全部'; state.bankChapter='';state.bankQuery='';state.bankLimit = 12; renderBank(); };
    $('bank-search').oninput = e => { state.bankQuery = e.target.value; state.bankLimit = 24; renderBank(); };
    $('bank-more').onclick = () => { state.bankLimit += 24; renderBank(); };
    $('load-random').onclick = () => {
      const pool = state.filtered;
      if (pool.length) loadQuestion(pool[Math.floor(Math.random()*pool.length)]);
    };
    $('solution').onclick = showSolution;
    $('similar').onclick = () => loadQuestion(nextQuestion(state.currentQuestion));
    $('collect').onclick = () => {
      const q = state.currentQuestion;
      if (state.wrong.some(w=>w.questionId===q.id)) return showPage('review');
      const last = activeMessages().slice().reverse().find(m=>m.role==='user');
      recordWrongItem(q,[$('final-answer-input').value,$('input').value].filter(Boolean).join(' ') || last?.text,'主动收藏');
    };

    // 发送与快捷键
    $('send').onclick = send;
    $('stop-btn').onclick = () => { if (state.abortController) state.abortController.abort(); };
    $('hint-btn').onclick = triggerNextHint;
    $('quick-grade-btn').onclick = () => { switchMode('解答批改'); $('input').focus(); };
    document.querySelectorAll('[data-q]').forEach(b => {
      b.onclick = () => {
        $('input').value = b.dataset.q;
        send();
      };
    });
    $('input').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        send();
      }
    });
    // LaTeX 快捷符号插入
    let lastField = $('input');
    for (const field of [$('input'),$('final-answer-input')]) field.onfocus=()=>{lastField=field;};
    document.querySelectorAll('.sym-btn').forEach(b => {
      b.onclick = () => {
        const ta = lastField === $('final-answer-input') && state.currentQuestion?.answer ? lastField : $('input');
        const sym = b.dataset.insert;
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, start) + sym + ta.value.slice(end);
        ta.focus();
        const slot = sym.indexOf('{}');
        ta.selectionStart = ta.selectionEnd = start + (slot < 0 ? sym.length : slot+1);
        saveDraft();
      };
    });

    // 附件
    $('attach-btn').onclick = () => $('file-input').click();
    $('file-input').onchange = e => { handleFiles(e.target.files); e.target.value = ''; };
    $('input').addEventListener('paste', e => {
      const images = [...(e.clipboardData?.files || [])].filter(file => file.type.startsWith('image/'));
      if (images.length) {
        e.preventDefault();
        handleFiles(images);
      }
    });
    const comp = $('composer');
    comp.addEventListener('dragover', e => { e.preventDefault(); comp.classList.add('drag'); });
    comp.addEventListener('dragleave', () => comp.classList.remove('drag'));
    comp.addEventListener('drop', e => {
      e.preventDefault(); comp.classList.remove('drag');
      if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
    });

    $('return-banner-close').onclick = () => $('return-banner').classList.add('hidden');
    $('export-chat').onclick = exportChat;
    $('clear-chat').onclick = () => {
      if(state.isStreaming || !confirm('清空本次对话？草稿和错题会保留。')) return;
      activeMessages().length=0;
      saveMessages();
      paintChatlog();
    };
    $('export-records').onclick = exportReviewNotes;
    $('clear-wrong').onclick = () => {
      if (!confirm('确认清空当前浏览器内的错题本与诊断记录？')) return;
      state.wrong = []; state.activeTransferId=null; updateComposer(); refreshHome();
      state.records = [];
      saveWrong();
      saveRecords();
      renderReviewPage();
    };
    $('img-lightbox').onclick = () => $('img-lightbox').classList.add('hidden');
  }

  // ===== 初始化 =====
  applyTheme();
  initMvtInteractive();
  initGuideChapterSelect();
  renderModebar();
  restoreDraft();
  bindChatResize();
  bindEvents();
  refreshChannelStatus();

  if (!handleDeepLink()) {
    const hash = location.hash.slice(1);
    const last = BANK.findById(localStorage.getItem('sx-last'));
    if (hash==='chat' && last) loadQuestion(last);
    else showPage(['home', 'nav', 'chat', 'review'].includes(hash) ? hash : 'home');
  }
})();
