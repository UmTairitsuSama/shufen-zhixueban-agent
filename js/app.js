// 数分智学伴 V2 · 核心应用逻辑（状态管理、互动中值定理、流式渲染、学案伴读抽屉、错题迁移闭环）
(function () {
  const MODES = ['概念探究', '引导式解题', '解答批改', '错题复盘', '综合练习', '分层出题'];
  const UNITS = [
    { id: 'ALL', label: '全书 37 章' },
    { id: 'unit0', label: '预备基础 (ch0)' },
    { id: 'unit1', label: '单元一 · 极限与微分 (ch1–7)' },
    { id: 'unit2', label: '单元二 · 微分应用与中值 (ch8–13)' },
    { id: 'unit3', label: '单元三 · 积分基础 (ch14–24)' },
    { id: 'unit4', label: '单元四 · 积分技巧 (ch25–31)' },
    { id: 'unit5', label: '单元五 · 洛必达与级数 (ch32–36)' }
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
    activeTransferForWrongIdx: null, // 若当前在做某条错题的迁移检验题，通过后自动点亮该错题“已复核”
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
      apiKey: localStorage.getItem('sx-api-key') || '',
      apiBase: localStorage.getItem('sx-api-base') || API.DEFAULT_BYOK_BASE,
      apiModel: localStorage.getItem('sx-api-model') || API.DEFAULT_BYOK_MODEL,
      apiVision: localStorage.getItem('sx-api-vision') === 'true'
    }
  };

  const $ = id => document.getElementById(id);
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function activeMessages() {
    return state.messagesByMode[state.mode] || (state.messagesByMode[state.mode] = []);
  }
  function saveMessages() {
    const messages = activeMessages().slice(-40).map(({ attachments, ...message }) => ({
      ...message,
      attachments: attachments?.map(({ kind, name }) => ({ kind, name }))
    }));
    try { localStorage.setItem('sx-v2-chat-' + state.mode, JSON.stringify(messages)); } catch (_) {}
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
      correct: !!correct,
      errorType: errorType || ''
    });
    saveRecords();
  }

  // 局部精准 MathJax 排版（兼容异步加载完成时机，避免首屏裸露 TeX）
  function typesetEl(el) {
    try {
      const mj = window.MathJax;
      if (!mj) return;
      const run = () => {
        if (typeof mj.typesetPromise === 'function') {
          mj.typesetPromise(el ? [el] : undefined).catch(() => {});
        }
      };
      if (mj.startup && mj.startup.promise) {
        mj.startup.promise.then(run).catch(() => {});
      } else {
        run();
      }
    } catch (_) {}
  }

  // ===== 主题切换 =====
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = $('theme-btn');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀ 书卷日间' : '🌙 护眼夜间';
    localStorage.setItem('sx-theme', state.theme);
  }

  // ===== 页面路由 =====
  function showPage(page) {
    const ok = ['home', 'nav', 'chat', 'review'].includes(page) ? page : 'home';
    state.page = ok;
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
    typesetEl($(ok));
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
      const isMatch = Math.abs(c - 3) <= 0.08;
      const color = isMatch ? '#2A6F4E' : '#B84A39';

      const dx = 1.25;
      const x1 = Math.max(0.2, c - dx);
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
      lbl.setAttribute('x', Math.min(340, mapX(c) + 10));
      lbl.setAttribute('y', Math.max(30, mapY(y) - 10));
      lbl.setAttribute('fill', color);
      lbl.textContent = `c=${c.toFixed(2)}, f'(c)=${slope.toFixed(2)}`;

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
    txt.textContent = st.message;
    offlineBanner.classList.toggle('hidden', st.mode !== 'offline');
    if (visionHint) {
      visionHint.textContent = st.visionSupported
        ? '当前模型支持图片与 PDF 多模态解析'
        : '文字型 PDF 自动提取文本；纯文本模型通道不支持图片识图（绝不触发 400 报错）';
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
        ? '<span class="badge ok">深度核验章</span>'
        : (ch.tier === 'ext' ? '<span class="badge gold">学案拓展单元</span>' : '<span class="badge">全书白名单索引</span>');
      const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(exactAnchor);
      const figPreview = ch.figs && ch.figs[0]
        ? `<span class="hint">含几何插图：${esc(ch.figs[0].caption)}</span>`
        : '';
      return `<div class="ref-card">
        <div class="ref-card-top">
          <span class="ref-card-title">📖 学案依据 · ${esc(ch.title)}</span>
          ${tierBadge}
        </div>
        <div class="ref-card-task">${esc(task)}</div>
        <div class="ref-card-actions">
          <button type="button" class="btn xs secondary" data-open-drawer="${ch.id}">侧栏伴读抽屉快读</button>
          <a class="btn xs ghost" href="${url}" target="_blank" rel="noopener" data-ext-guide="${ch.id}">新标签打开全书原文 ↗</a>
          ${figPreview}
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  function buildAuditHTML(audit) {
    if (!audit) return '';
    let html = `<div class="rubric-banner">
      <span>📊 <strong>Rubric 步骤分提取</strong>：总得分 <strong>${audit.got} / ${audit.total}</strong>${audit.firstDeductStep ? ` ｜ 首错扣分步：${esc(audit.firstDeductStep.step)}` : ' ｜ 全部步骤通过'}</span>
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
      : `数分智学伴${msg.isOffline ? ' · 离线示例' : ''}`;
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
    el.innerHTML = msgs.map((m, i) => renderBubbleContent(m, i)).join('');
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
      if (w.chapterId === chId && w.status === 'new') {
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
    state.mode = m;
    renderModebar();
    if (!activeMessages().length && !silent) {
      activeMessages().push({
        role: 'assistant',
        text: `已进入「**${m}**」模式（${PROMPTS.MODE_DESCRIPTIONS[m]}）。\n\n你可以直接输入数学分析问题，或在右侧「章节题库」中挑选深度核验母题 / MIT 18.01 全书 37 章分层练习。`
      });
      saveMessages();
    }
    paintChatlog();
    showPage('chat');
  }

  // ===== 右侧三 Tab =====
  function switchSideTab(tab) {
    state.sideTab = tab;
    document.querySelectorAll('[data-side-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.sideTab === tab);
    });
    ['guide', 'bank', 'scratch'].forEach(t => {
      $('side-pane-' + t).classList.toggle('hidden', t !== tab);
    });
    if (tab === 'guide') renderGuideDrawer(state.activeChapterId);
    if (tab === 'bank') renderBank();
    if (tab === 'scratch') renderScratchPane();
  }

  // Tab 1: 站内学案伴读抽屉（含原生 SVG 插图与精确锚点）
  function initGuideChapterSelect() {
    const sel = $('guide-chapter-select');
    if (!sel) return;
    sel.innerHTML = INDEX.chapters.map(c => {
      const mark = c.verified ? ' ★核心核验' : (c.tier === 'ext' ? ' ·拓展' : '');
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
    const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(ch.anchor);
    const tierBadge = ch.verified
      ? '<span class="badge ok">★ 深度核验示范章</span>'
      : (ch.tier === 'ext' ? '<span class="badge gold">MIT 18.01 学案拓展单元</span>' : '<span class="badge">全书白名单索引</span>');

    const figsHTML = (ch.figs || []).slice(0, 3).map(fig => `
      <div class="guide-fig-card">
        <img src="${fig.file}" alt="${esc(fig.caption)}" data-zoom-src="${fig.file}" loading="lazy">
        <div class="guide-fig-cap">${esc(fig.caption)}（点击放大）</div>
      </div>`).join('');

    const defsHTML = (ch.keyDefinitions || []).length
      ? `<div class="guide-block"><h4>📌 核心概念与小节要点</h4><ul class="guide-list">${ch.keyDefinitions.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>`
      : '';

    const pitsHTML = (ch.commonPitfalls || []).length
      ? `<div class="guide-block"><h4>⚠️ 常见错误与辨析</h4><ul class="guide-list">${ch.commonPitfalls.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`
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
      <div class="guide-excerpt">${esc(ch.summary)}</div>
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px">
        <a class="btn xs primary" href="${url}" target="_blank" rel="noopener" data-drawer-ext="${ch.id}">新标签全屏精读原文 ↗</a>
        <button class="btn xs secondary" id="drawer-ask-chapter" type="button">围绕本章概念探究</button>
      </div>
      ${figsHTML}
      ${defsHTML}
      ${pitsHTML}
      <div class="guide-block">
        <h4>🔖 精确小节锚点直达（已校验零死链）</h4>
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
        switchMode('概念探究', true);
        $('input').value = `请围绕 MIT 18.01「${ch.title}」用五段式讲清楚核心定义、几何直观与最容易踩的坑，最后给我一个自测小问题。`;
        $('input').focus();
      };
    }
    typesetEl(container);
  }

  // Tab 2: 真实双源题库（核验母题 + MIT 18.01 全书 336 题）
  function renderBank() {
    $('bank-src-core').className = 'btn xs ' + (state.bankSource === 'core' ? 'primary' : 'ghost');
    $('bank-src-guide').className = 'btn xs ' + (state.bankSource === 'guide' ? 'primary' : 'ghost');

    const chipsEl = $('bank-chips');
    const topics = state.bankSource === 'core'
      ? ['全部', '中值定理', '极限与连续', '导数与微分', '泰勒公式', '学案拓展·积分与级数']
      : ['全部', '预备基础', '极限与微分', '微分应用', '积分基础', '积分技巧', '洛必达与级数'];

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
    const filtered = pool.filter(item => {
      const okTopic = state.bankTopic === '全部' || item.topic === state.bankTopic;
      const okQ = !qStr
        || item.text.toLowerCase().includes(qStr)
        || item.code.toLowerCase().includes(qStr)
        || item.topic.toLowerCase().includes(qStr)
        || (item.chapterId && item.chapterId.toLowerCase().includes(qStr));
      return okTopic && okQ;
    });

    const shown = filtered.slice(0, state.bankLimit);
    const listEl = $('bank-list');
    listEl.innerHTML = shown.map(item => `
      <div class="q-item">
        <div class="q-item-head">
          <span class="badge ${item.verified ? 'ok' : 'muted'}">${esc(item.code)} · ${esc(item.diff)}</span>
          ${item.answer ? '<span class="badge gold">支持分离判分</span>' : '<span class="hint">步骤批改/引导</span>'}
        </div>
        <div class="q-item-text">${renderMarkdownHTML(item.text, null)}</div>
        <div class="q-item-actions">
          <button type="button" class="btn xs primary" data-pick-q="${item.id}">带入工作台</button>
          <button type="button" class="btn xs ghost" data-preview-ch="${item.chapterId}">伴读 ${item.chapterId.toUpperCase()}</button>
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
      <h4 style="margin:0 0 6px;font-size:13.5px">本题草稿（跳学案原文绝不丢失）</h4>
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
  function loadQuestion(q, opts) {
    state.currentQuestion = q;
    state.hintLevel = 0;
    state.activeTransferForWrongIdx = (opts && typeof opts.transferForWrongIdx === 'number') ? opts.transferForWrongIdx : null;
    if (q.chapterId) state.activeChapterId = q.chapterId;

    const faBox = $('final-answer-box');
    const faInput = $('final-answer-input');
    const faNote = $('final-answer-note');
    faInput.value = '';
    if (q.answer != null) {
      faBox.classList.remove('hidden');
      faNote.innerHTML = `已载入 <strong>${esc(q.code)}</strong>：自动判分<strong>仅读取上方最终答案栏</strong>，下方写推理草稿绝不误抓数字；留空则由 AI 引导/批改。`;
    } else {
      faBox.classList.add('hidden');
    }

    updateHintBtn();
    showPage('chat');
    renderGuideDrawer(state.activeChapterId);
    renderScratchPane();

    // 在对话框中插入一条温和的载题消息
    activeMessages().push({
      role: 'assistant',
      text: `已载入题目 **${q.code}**（${q.topic}）：\n\n${q.text}\n\n${q.answer != null ? '请在上方「最终答案栏」填写你的最终结果，并在下方写出你的推理依据；若还不确定，可以直接发来你的第一步想法，我来一步步引导你。' : '本题为开放/证明题，请写出你的条件核对与推理过程；需要分步打分可直接切到「解答批改」模式。'}`,
      boundQuestion: q
    });
    saveMessages();
    paintChatlog();
    $('input').focus();
  }

  function unloadQuestion() {
    state.currentQuestion = null;
    state.activeTransferForWrongIdx = null;
    state.hintLevel = 0;
    $('final-answer-box').classList.add('hidden');
    $('final-answer-input').value = '';
    updateHintBtn();
    renderScratchPane();
  }

  function updateHintBtn() {
    const b = $('hint-btn');
    if (!b) return;
    if (state.hintLevel >= 3) {
      b.textContent = '💡 提示已达 H3（完整框架）';
    } else {
      b.textContent = `💡 分层提示 (H${state.hintLevel + 1}/3)`;
    }
  }

  function triggerNextHint() {
    const q = state.currentQuestion;
    if (state.hintLevel >= 3) {
      activeMessages().push({
        role: 'assistant',
        text: '已经推进到 **H3 完整框架**。请先按框架写出你的第一步；如果想检验完整过程，可以切换到「**解答批改**」模式提交，我会按步骤给分。'
      });
      saveMessages();
      paintChatlog();
      return;
    }
    state.hintLevel++;
    const hints = (q && q.hints) || [
      'H1 方向：先明确题目涉及的核心定义或定理，列出所有已知条件与区间范围。',
      'H2 关键步：检验每一条定理前提是否满足，再写出最核心的一步变形或等式。',
      'H3 框架：验证前提 → 选定方法/定理 → 规范推导 → 代特值或求导检验结论。'
    ];
    activeMessages().push({
      role: 'assistant',
      text: `**分层提示 H${state.hintLevel}/3**${q ? `（${q.code}）` : ''}\n\n${hints[state.hintLevel - 1]}`,
      boundQuestion: q || null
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
      transferId: q && q.transferId ? q.transferId : 'ch13-transfer-rolle',
      status: 'new', // 'new' -> 'read' (已回读) -> 'verified' (通过迁移检验才已复核!)
      time: new Date().toLocaleString('zh-CN')
    };
    state.wrong = [item, ...state.wrong.filter(x => x.question !== item.question)].slice(0, 40);
    saveWrong();
  }

  function renderReviewPage() {
    const container = $('review-container');
    if (!container) return;
    const total = state.records.length;
    const correct = state.records.filter(r => r.correct).length;
    const acc = total ? Math.round((correct / total) * 100) + '%' : '—';
    const verifiedCount = state.wrong.filter(w => w.status === 'verified').length;

    const topics = ['中值定理', '极限与连续', '导数与微分', '泰勒公式', '学案拓展·积分与级数'];
    const byTopic = topics.map(t => {
      const list = state.records.filter(r => r.topic === t);
      const ok = list.filter(r => r.correct).length;
      return { topic: t, total: list.length, mastery: list.length ? Math.round((ok / list.length) * 100) : null };
    }).filter(x => x.total > 0);

    const diagHTML = `<div class="diagnosis">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <strong style="font-family:var(--font-serif);font-size:17px;color:var(--ink-strong)">学习诊断图谱</strong>
        <span class="hint">统计仅基于当前浏览器本地记录</span>
      </div>
      <div class="stat-row">
        <div class="stat-box"><b>${acc}</b><span>综合正确率</span></div>
        <div class="stat-box"><b>${total}</b><span>累计作答/批改</span></div>
        <div class="stat-box"><b>${state.wrong.length}</b><span>错题归档数</span></div>
        <div class="stat-box"><b style="color:var(--ok)">${verifiedCount} / ${state.wrong.length}</b><span>迁移已复核</span></div>
      </div>
      ${byTopic.length ? byTopic.map(x => `
        <div class="topicbar">
          <span>${esc(x.topic)}</span>
          <div class="bar"><span style="width:${x.mastery}%"></span></div>
          <b>${x.mastery}%</b>
        </div>`).join('') : '<div class="hint">做完几道核验题或完成一次解答批改后，这里会自动绘出各模块掌握度进度条。</div>'}
    </div>`;

    if (!state.wrong.length) {
      container.innerHTML = diagHTML + `<div class="card"><div class="hint" style="font-size:14px">目前暂无错题记录。你可以去智能工作台试做「第 13 章 A1」（例如先故意填 <code>c=6</code> 体验防抓数误判与错题归档闭环）。</div></div>`;
      return;
    }

    const listHTML = state.wrong.map((w, idx) => {
      const statusBadge = w.status === 'verified'
        ? '<span class="badge ok">✓ 已复核（迁移检验通过）</span>'
        : (w.status === 'read'
          ? '<span class="badge gold">📖 已回读（待完成迁移检验）</span>'
          : '<span class="badge danger">● 待回读与迁移</span>');
      const guideUrl = INDEX.guideBaseUrl + '#' + encodeURIComponent(w.sourceAnchor || w.chapterId || 'ch13');
      return `<div class="wrong-card ${w.status}">
        <div class="wrong-top">
          <div><strong>${esc(w.code)}</strong> · <span class="badge muted">${esc(w.tag)}</span></div>
          ${statusBadge}
        </div>
        <div style="font-size:14px;margin:6px 0">${renderMarkdownHTML(w.question, null)}</div>
        <div class="hint" style="font-size:13px">你的原答：${esc(w.answer)}${w.standard ? ` ｜ 参考结论：${esc(w.standard)}` : ''}</div>
        <div class="hint" style="margin-top:4px">记录时间：${esc(w.time)}${w.verifiedAt ? ` ｜ 复核通过：${esc(w.verifiedAt)}` : ''}</div>
        <div class="wrong-actions">
          <button type="button" class="btn xs secondary" data-w-drawer="${idx}">站内伴读对应学案</button>
          <a class="btn xs ghost" href="${guideUrl}" target="_blank" rel="noopener" data-w-ext="${idx}">新标签回看原文 ↗</a>
          <button type="button" class="btn xs primary" data-w-transfer="${idx}">去做迁移检验题 →</button>
          ${w.status !== 'verified' ? `<button type="button" class="btn xs ghost" data-w-mark-ok="${idx}">我已独立完成迁移验证 ✓</button>` : ''}
        </div>
      </div>`;
    }).join('');

    container.innerHTML = diagHTML + listHTML;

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
        const tq = BANK.findById(w.transferId) || BANK.findById('ch13-transfer-rolle');
        if (tq) {
          switchMode('引导式解题', true);
          loadQuestion(tq, { transferForWrongIdx: idx });
        }
      };
    });
    container.querySelectorAll('[data-w-mark-ok]').forEach(b => {
      b.onclick = () => {
        const w = state.wrong[Number(b.dataset.wMarkOk)];
        if (!w) return;
        w.status = 'verified';
        w.verifiedAt = new Date().toLocaleString('zh-CN');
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

    tabsEl.innerHTML = UNITS.map(u => `<button type="button" class="unit-tab ${state.navUnit === u.id ? 'active' : ''}" data-unit="${u.id}">${u.label}</button>`).join('');
    tabsEl.querySelectorAll('[data-unit]').forEach(b => {
      b.onclick = () => {
        state.navUnit = b.dataset.unit;
        renderChapterGrid();
      };
    });

    const list = INDEX.chapters.filter(c => state.navUnit === 'ALL' || c.unitId === state.navUnit);
    gridEl.innerHTML = list.map(ch => {
      const url = INDEX.guideBaseUrl + '#' + encodeURIComponent(ch.anchor);
      const badge = ch.verified
        ? '<span class="badge ok">★ 深度核验示范章</span>'
        : (ch.tier === 'ext' ? '<span class="badge gold">学案拓展单元</span>' : '<span class="badge">核心重点区</span>');
      return `<article class="chapter-card ${ch.tier === 'ext' ? 'ext' : ''}">
        <div class="chapter-card-meta">
          ${badge}
          <span class="hint">${ch.exerciseCount} 题 · ${(ch.figs || []).length} 图</span>
        </div>
        <h3>${esc(ch.title)}</h3>
        <p>${esc(ch.summary)}</p>
        <div class="chapter-card-actions">
          <button type="button" class="btn xs primary" data-nav-drawer="${ch.id}">工作台伴读</button>
          <button type="button" class="btn xs secondary" data-nav-ask="${ch.id}">概念探究</button>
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
        switchMode('概念探究', true);
        $('input').value = `请结合 MIT 18.01「${ch.title}」，按五段式帮我梳理本章核心概念、几何直观与常见误区，并出一个自测小问题。`;
        renderGuideDrawer(ch.id);
        $('input').focus();
      };
    });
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
          showReturnBanner(`已暂存图片「${f.name}」。发送前请在「API 设置」连接支持图片的模型。`);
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
  async function send() {
    if (state.isStreaming) return;
    const inp = $('input');
    const faInp = $('final-answer-input');
    const processText = inp.value.trim();
    const finalAns = state.currentQuestion && state.currentQuestion.answer != null ? faInp.value.trim() : '';

    if (!processText && !finalAns && !state.pendingFiles.length) {
      inp.focus();
      return;
    }

    const q = state.currentQuestion;
    const combinedUserDisplay = [
      finalAns ? `【最终答案】${finalAns}` : '',
      processText
    ].filter(Boolean).join('\n');

    const atts = state.pendingFiles.slice();
    if (atts.some(a => a.kind === 'image' || a.images?.length) && !API.getStatus().visionSupported) {
      showReturnBanner('当前通道无法读取图片。请在「API 设置」连接视觉模型，或移除图片后发送文字题干。');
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

    // 2. 分离式答案判分（绝不整段抓数误判！）
    let sepEval = null;
    if (q && (finalAns || processText)) {
      sepEval = GRADER.evaluateSeparatedAnswer(q, finalAns, processText);
      if (sepEval.status === 'wrong') {
        recordWrongItem(q, finalAns || sepEval.extracted || processText, '最终结论与标准不匹配');
        logRecord(q.topic, false, '结论不匹配');
        activeMessages().push({
          role: 'assistant',
          text: `🔍 **分离判分反馈（防抓数误判）**：${sepEval.reason}\n\n已将该题归档至「错题与迁移」并绑定对应学案章节；接下来由助教针对你的推理步骤进一步引导：`,
          boundQuestion: q
        });
      } else if (sepEval.status === 'correct') {
        logRecord(q.topic, true, '');
        // 若正在做某错题的迁移检验题，自动点亮该错题“已复核”！
        if (state.activeTransferForWrongIdx !== null && state.wrong[state.activeTransferForWrongIdx]) {
          state.wrong[state.activeTransferForWrongIdx].status = 'verified';
          state.wrong[state.activeTransferForWrongIdx].verifiedAt = new Date().toLocaleString('zh-CN');
          saveWrong();
          state.activeTransferForWrongIdx = null;
        }
        activeMessages().push({
          role: 'assistant',
          text: `✅ **分离判分反馈**：${sepEval.reason}\n\n（注：数值/表达式一致不代表推理无瑕疵，下面助教会继续帮你核对定理条件与过程严谨性。）`,
          boundQuestion: q
        });
      }
      saveMessages();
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

      // 若是解答批改模式，自动提取 Rubric 得分记入学习诊断
      if (state.mode === '解答批改') {
        const audit = GRADER.auditRubricConsistency(assistantMsg.text);
        if (audit && audit.total > 0) {
          const topic = q ? q.topic : (matchedChapters[0] ? matchedChapters[0].unitShort : '综合练习');
          logRecord(topic, audit.got / audit.total >= 0.6, audit.firstDeductStep ? audit.firstDeductStep.step : '');
          if (audit.got / audit.total < 0.8 && q) {
            recordWrongItem(q, combinedUserDisplay, audit.firstDeductStep ? `首错：${audit.firstDeductStep.step}` : '步骤扣分');
          }
        }
      }
      // 若正在做开放型迁移检验题且 AI 回复肯定通过，提示可标记已复核
      if (state.activeTransferForWrongIdx !== null && q && q.kind === 'open') {
        if (/正确|成立|通过|很好地指出|准确指出/.test(assistantMsg.text) && !/不对|错误|尚不完整/.test(assistantMsg.text)) {
          state.wrong[state.activeTransferForWrongIdx].status = 'verified';
          state.wrong[state.activeTransferForWrongIdx].verifiedAt = new Date().toLocaleString('zh-CN');
          saveWrong();
          state.activeTransferForWrongIdx = null;
        }
      }

      $('status-tag').textContent = assistantMsg.isOffline ? '离线示例' : '已完成';
    } catch (e) {
      if (e.name === 'AbortError') {
        assistantMsg.text = (assistantMsg.text || '') + '\n\n*（已手动停止生成）*';
        $('status-tag').textContent = '已停止';
      } else {
        assistantMsg.text = `⚠️ **请求未成功**：${e.message}\n\n你可以检查右上角「API 设置」中的 Key/代理地址，或清空自定义 Key 切换回演示模式。`;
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
    if (!msgs.length) return;
    const lines = [
      `# 数分智学伴 V2 · ${state.mode} 对话记录`,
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
      const st = w.status === 'verified' ? '已复核' : (w.status === 'read' ? '已回读' : '待回读');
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
    $('set-proxy').value = state.settings.proxyUrl;
    $('set-key').value = state.settings.apiKey;
    $('set-base').value = state.settings.apiBase;
    $('set-model').value = state.settings.apiModel;
    $('set-vision').checked = state.settings.apiVision;
    $('settings-modal').classList.remove('hidden');
  }
  function closeSettings() {
    $('settings-modal').classList.add('hidden');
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
    localStorage.setItem('sx-api-key', key);
    localStorage.setItem('sx-api-base', base);
    localStorage.setItem('sx-api-model', model);
    localStorage.setItem('sx-api-vision', String(apiVision));
    closeSettings();
    await refreshChannelStatus();
  }
  function wipeAllLocalData() {
    if (!confirm('确定清除当前浏览器中保存的个人 API Key、对话记录、错题本和草稿吗？（适用于公共电脑离开前）')) return;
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

    $('hero-start').onclick = () => switchMode('引导式解题');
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
    $('bank-src-core').onclick = () => { state.bankSource = 'core'; state.bankTopic = '全部'; state.bankLimit = 24; renderBank(); };
    $('bank-src-guide').onclick = () => { state.bankSource = 'guide'; state.bankTopic = '全部'; state.bankLimit = 24; renderBank(); };
    $('bank-search').oninput = e => { state.bankQuery = e.target.value; state.bankLimit = 24; renderBank(); };
    $('bank-more').onclick = () => { state.bankLimit += 24; renderBank(); };
    $('load-random').onclick = () => {
      const pool = state.bankSource === 'core' ? BANK.CORE_QUESTIONS : BANK.getGuideExercises('ALL');
      if (pool.length) loadQuestion(pool[Math.floor(Math.random() * pool.length)]);
    };

    // 发送与快捷键
    $('send').onclick = send;
    $('stop-btn').onclick = () => { if (state.abortController) state.abortController.abort(); };
    $('unload-q-btn').onclick = unloadQuestion;
    $('hint-btn').onclick = triggerNextHint;
    $('quick-grade-btn').onclick = () => switchMode('解答批改');
    document.querySelectorAll('[data-q]').forEach(b => {
      b.onclick = () => {
        $('input').value = b.dataset.q;
        send();
      };
    });
    $('input').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        send();
      }
    });
    // LaTeX 快捷符号插入
    document.querySelectorAll('.sym-btn').forEach(b => {
      b.onclick = () => {
        const ta = $('input');
        const sym = b.dataset.insert;
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, start) + sym + ta.value.slice(end);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + sym.length;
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
      state.messagesByMode[state.mode] = [];
      saveMessages();
      paintChatlog();
    };
    $('export-records').onclick = exportReviewNotes;
    $('clear-wrong').onclick = () => {
      if (!confirm('确认清空当前浏览器内的错题本与诊断记录？')) return;
      state.wrong = [];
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
  renderBank();
  bindChatResize();
  bindEvents();
  refreshChannelStatus();

  if (!handleDeepLink()) {
    const hash = location.hash.slice(1);
    showPage(['home', 'nav', 'chat', 'review'].includes(hash) ? hash : 'home');
  }
})();
