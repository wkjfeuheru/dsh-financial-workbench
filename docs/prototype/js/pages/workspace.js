window.Pages = window.Pages || {};

Pages.workspace = (function () {
  const NAME_MAP = {
    '600519.SH': '贵州茅台', '000858.SZ': '五粮液',
    '300750.SZ': '宁德时代', '002074.SZ': '国轩高科',
    '600036.SH': '招商银行', '601398.SH': '工商银行',
    '688981.SH': '中芯国际', '002594.SZ': '比亚迪',
    '601318.SH': '中国平安', '300308.SZ': '中际旭创'
  };

  const PLAN_BY_WS = {
    'ws-moutai': 'plan-moutai-20261120',
    'ws-battery': 'plan-battery-20261119',
    'ws-banks': 'plan-cmb-20261118'
  };

  const RICH_THINKS = [
    '读取工作区记忆与已启用 MCP 工具面',
    '检索 financekb：贵州茅台 三季报 / 合同负债',
    '拉取 fuyao 财务三表、行情与估值快照',
    '交叉核对 18 个 fact 与来源'
  ];

  const RICH_TOOLS = [
    { cls: 'data', name: 'data.get_financials', args: '600519.SH · income · 2025Q3', meta: '0.9s', src: 'prov-001' },
    { cls: 'doc', name: 'kb.search', args: '"贵州茅台 合同负债" · top_k=5', meta: '0.6s', src: 'prov-005' },
    { cls: 'data', name: 'data.get_quote', args: '600519.SH', meta: 'cache', src: 'prov-002' },
    { cls: 'data', name: 'data.get_valuation', args: '600519.SH · window=10Y', meta: '1.2s', src: 'prov-003' }
  ];

  const STREAM_THINKS = [
    '读取工作区记忆与 MCP 工具面',
    '检索 financekb 与已登记来源',
    '调用 fuyao 网关核对数字'
  ];

  let live = null;

  /* ------------------------------------------------------------------ helpers */

  function wsOf(id) {
    return DB.workspaces.find(function (w) { return w.id === id; });
  }

  function threadsOf(wsId) {
    return DB.threads.filter(function (t) { return t.wsId === wsId; });
  }

  function activeRunOf(ws) {
    if (!ws) return null;
    if (PLAN_BY_WS[ws.id]) {
      const pinned = DB.getPlan(PLAN_BY_WS[ws.id]);
      if (pinned) return pinned;
    }
    const codes = ws.tickers.map(function (t) { return t.code; });
    return DB.plans.find(function (r) { return codes.indexOf(r.ticker) >= 0; }) || null;
  }

  function cite(n, srcId) {
    return UI.citeChip(srcId, '[' + n + ']');
  }

  function fileIcon(kind) {
    if (kind === 'json') return 'list';
    if (kind === 'data') return 'database';
    if (kind === 'svg') return 'chart';
    return 'doc';
  }

  function stepClass(status) {
    if (status === 'succeeded') return 'done';
    if (status === 'running' || status === 'waiting_approval' || status === 'waiting') return 'active';
    return 'pending';
  }

  function stepStateText(step) {
    if (step.status === 'succeeded') return step.duration || '完成';
    if (step.status === 'running') return '进行中';
    if (step.status === 'failed') return '失败';
    if (step.status === 'waiting') return '等待审批';
    if (step.status === 'ready') return '就绪';
    if (step.status === 'skipped') return '已取消';
    return '未开始';
  }

  /* -------------------------------------------------------------- conversation */

  function threadStripHtml(ws, activeId) {
    const list = threadsOf(ws.id);
    return list.map(function (t) {
      return '<button type="button" class="thread-chip" role="tab" data-thread="' + t.id + '" aria-selected="' + (t.id === activeId) + '" title="' + UI.esc(t.title) + '">' +
        UI.icon('list') + UI.esc(t.title) + '</button>';
    }).join('') +
      '<button type="button" class="thread-chip thread-new" data-new-thread>' + UI.icon('plus') + '新会话</button>' +
      '<span class="spacer"></span>';
  }

  function emptyChatHtml(ws) {
    const suggestions = [
      '看一下最近一期财报的经营质量，结论带来源',
      '当前估值在什么分位？是否适用于回测？',
      '整理一份个股点评草稿，并送入审批流程'
    ];
    return '<div class="empty" style="padding:60px 24px">' +
      '<div class="big">开始一段研究对话</div>' +
      '<p class="muted small" style="max-width:52ch;margin:6px auto 0">问题会被拆成检索与取数步骤；回答中的每个数字和结论都会绑定来源，便于复核。</p>' +
      '<div class="row wrap" style="justify-content:center;margin-top:18px">' +
      suggestions.map(function (s) { return '<button type="button" class="btn sm subtle" data-suggest="' + UI.esc(s) + '">' + UI.icon('spark') + UI.esc(s) + '</button>'; }).join('') +
      '</div>' +
      '<div class="notice amber" style="text-align:left;max-width:56ch;margin:26px auto 0">' + UI.icon('alert') +
      '<div><strong>news 端点当前不可用（405）。</strong>对话与任务均不会编造新闻事实；缺口会记录在 envelope.warnings 与报告中。</div></div>' +
      '</div>';
  }

  function renderUserTurn(t) {
    return '<div class="msg-user"><div class="meta">' + UI.esc(DB.user.name) + ' · ' + UI.esc(t.time || '刚刚') + '</div>' +
      '<div class="bubble-user"><p>' + UI.esc(t.text) + '</p></div></div>';
  }

  function renderSimpleTurn(t) {
    const paras = (t.paragraphs || []).map(function (p, i) {
      return '<p>' + UI.esc(p) + (i === 0 ? (t.cites || []).map(function (id) {
        const c = DB.report.citations.find(function (x) { return x.sourceId === id; });
        return c ? cite(c.n, id) : '';
      }).join('') : '') + '</p>';
    }).join('');
    const cites = (t.cites || []).map(function (id) {
      const s = DB.getSource(id);
      if (!s) return '';
      return '<button type="button" class="chip" data-source="' + id + '" style="max-width:230px;overflow:hidden;text-overflow:ellipsis;display:inline-flex">' + UI.icon('link') + UI.esc(s.title) + '</button>';
    }).join('');
    return '<div class="msg-assistant">' +
      '<div class="msg-author"><span class="author-mark">' + UI.icon('spark') + '</span><strong>AlphaStation</strong>' +
      '<span class="time">' + UI.esc(t.time || '') + ' · standard</span>' +
      '<div class="tools"><button type="button" class="mini-icon-btn" data-copy-answer aria-label="复制回答">' + UI.icon('copy') + '</button></div></div>' +
      '<div class="turn-card"><div class="answer-body">' + paras + '</div>' +
      '<div class="turn-foot"><span>' + (t.cites ? t.cites.length : 0) + ' 个来源</span><span>·</span><span>数字已绑定 facts</span>' +
      (cites ? '<div class="row wrap" style="gap:5px">' + cites + '</div>' : '') +
      '</div></div></div>';
  }

  function renderRichTurn() {
    const thinks = RICH_THINKS.map(function (t) {
      return '<li>' + UI.icon('check') + '<span>' + UI.esc(t) + '</span></li>';
    }).join('');
    const tools = RICH_TOOLS.map(function (tc) {
      return '<div class="tool-call">' +
        '<span class="tool-ico ' + tc.cls + '">' + UI.icon(tc.cls === 'doc' ? 'doc' : 'database') + '</span>' +
        '<div class="grow" style="min-width:0"><div class="tool-name">' + UI.esc(tc.name) + '</div><div class="tool-args">' + UI.esc(tc.args) + '</div></div>' +
        '<div class="tool-side"><span class="ok">' + UI.icon('check') + '已返回</span>' + UI.esc(tc.meta) +
        '<button type="button" class="text-btn prov-link" data-source="' + tc.src + '">来源</button></div></div>';
    }).join('');

    const body =
      '<h4>结论：经营质量稳健，增速温和放缓</h4>' +
      '<p>2025 年前三季度营业总收入 <strong>1,231.23 亿元</strong>（同比 <strong>+16.9%</strong>），归母净利润 <strong>608.28 亿元</strong>（同比 <strong>+15.0%</strong>）；毛利率 <strong>91.48%</strong>，同比 -0.32pct。' + cite(1, 'prov-001') + '</p>' +
      '<ul>' +
      '<li>收入与利润维持双位数增长，Q3 单季增速较上半年放缓，但未出现趋势性恶化。' + cite(1, 'prov-001') + '</li>' +
      '<li>毛利率仍处历史高位，费用率小幅上行，净利率同比基本持平。' + cite(1, 'prov-001') + '</li>' +
      '<li>合同负债 121.63 亿元，较年初下降 8.4%；结合附注判断更偏确认节奏，Q4 回款是主要跟踪点。' + cite(3, 'prov-005') + cite(9, 'prov-007') + '</li>' +
      '<li>PE(TTM) 21.4×，处于近十年 38.2% 分位；该分位为快照回溯，不可用于回测通道。' + cite(5, 'prov-003') + '</li>' +
      '</ul>' +
      '<p>news 端点当前不可用（405），以上结论未包含任何新闻事实；缺口已记录在 envelope.warnings 与报告元数据中。</p>';

    return '<div class="msg-assistant">' +
      '<div class="msg-author"><span class="author-mark">' + UI.icon('spark') + '</span><strong>AlphaStation</strong>' +
      '<span class="time">09:40 · strong</span>' +
      '<div class="tools"><button type="button" class="mini-icon-btn" data-copy-answer aria-label="复制回答">' + UI.icon('copy') + '</button></div></div>' +
      '<div class="turn-card">' +
      '<div class="think-head">' + UI.icon('spark') + '推理与检索 <span class="badge ok" style="margin-left:6px">4 步</span></div>' +
      '<ul class="think-list">' + thinks + '</ul>' +
      '<div class="tool-calls">' + tools + '</div>' +
      '<div class="answer-body">' + body + '</div>' +
      '<div class="subagent-card" style="margin-top:13px">' +
      '<span class="subagent-avatar">' + UI.icon('spark') + '</span>' +
      '<div class="grow"><div class="sa-name">equity-analyst</div><div class="sa-desc">读取 4 个来源 · 生成 14 条 claims · strong</div></div>' +
      '<span class="badge ok lg">已完成</span></div>' +
      '<div class="turn-foot"><span class="mono">2m 18s</span><span>·</span><span class="mono">48.2k tokens</span><span>·</span><span>4 次工具调用</span>' +
      '<button type="button" class="text-btn sources-btn" data-turn-sources="prov-001,prov-005,prov-002,prov-003">' + UI.icon('link') + '来源（4）</button>' +
      '<div class="msg-actions">' +
      '<button type="button" class="mini-icon-btn" data-draft-fill aria-label="整理为点评草稿" title="整理为点评草稿">' + UI.icon('edit') + '</button>' +
      '<button type="button" class="mini-icon-btn" data-copy-answer aria-label="复制回答" title="复制回答">' + UI.icon('copy') + '</button>' +
      '</div></div></div></div>';
  }

  function renderConversation(thread) {
    if (!thread) return emptyChatHtml(null);
    const turns = thread.turns || [];
    if (!turns.length) return emptyChatHtml(null);
    const parts = turns.map(function (t) {
      if (t.role === 'user') return renderUserTurn(t);
      if (t.rich) return renderRichTurn();
      return renderSimpleTurn(t);
    });
    return '<div class="chat-day"><span>今天 · 2026-11-20</span></div>' + parts.join('');
  }

  function scrollChat(root, smooth) {
    const el = root.querySelector('#chat-scroll');
    if (!el) return;
    if (smooth) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    else el.scrollTop = el.scrollHeight;
  }

  /* ----------------------------------------------------------------- side panel */

  function sideTasks(ws, plan) {
    if (!plan) {
      return '<div class="empty" style="padding:36px 12px">' +
        '<div class="big">还没有任务记录</div>' +
        '<p class="tiny" style="margin-bottom:14px">发起一次研究任务，进度会实时出现在这里。</p>' +
        '<button type="button" class="btn sm primary" data-start-run>' + UI.icon('play') + '发起研究</button></div>';
    }
    const apr = DB.approvalForPlan(plan.id);
    const dots = plan.tasks.map(function (s) {
      const cls = s.status === 'succeeded' ? 'done' : (s.status === 'waiting_approval' || s.status === 'waiting') ? 'wait' : s.status === 'running' ? 'run' : '';
      return '<i class="' + cls + '"></i>';
    }).join('');
    const steps = plan.tasks.map(function (s) {
      return '<li class="' + stepClass(s.status) + '">' + UI.esc(s.name) + '<span class="st">' + UI.esc(stepStateText(s)) + '</span></li>';
    }).join('');

    let notice = '';
    if (apr && apr.status === 'pending') {
      notice = '<div class="notice amber" style="margin-top:12px;display:block">' +
        '<div class="row" style="align-items:flex-start">' + UI.icon('user') + '<div><strong>等待人工审核</strong><div class="tiny" style="margin-top:3px">' + UI.esc(apr.question) + '</div></div></div>' +
        '<button type="button" class="btn sm primary" style="margin-top:9px" data-goto-approvals>去审批</button></div>';
    } else if (apr && apr.status === 'approved') {
      notice = '<div class="notice" style="margin-top:12px;display:block">' +
        '<div class="row" style="align-items:flex-start">' + UI.icon('checkCircle') + '<div><strong>审批已通过</strong><div class="tiny" style="margin-top:3px">' + UI.esc(apr.decidedBy) + ' · ' + UI.esc(apr.decidedAt) + ' · approval_resume 已完成</div></div></div>' +
        '<button type="button" class="btn sm" style="margin-top:9px" data-goto-plan="' + plan.id + '">查看任务与产物</button></div>';
    } else if (apr && apr.status === 'expired') {
      notice = '<div class="notice red" style="margin-top:12px;display:block">' +
        '<div class="row" style="align-items:flex-start">' + UI.icon('clock') + '<div><strong>审批已过期</strong><div class="tiny" style="margin-top:3px">任务仍暂停在 waiting，需在审批中心处理。</div></div></div>' +
        '<button type="button" class="btn sm" style="margin-top:9px" data-goto-approvals>查看审批</button></div>';
    } else if (apr && apr.status === 'rejected') {
      notice = '<div class="notice amber" style="margin-top:12px;display:block">' +
        '<div class="row" style="align-items:flex-start">' + UI.icon('alert') + '<div><strong>审批已驳回</strong><div class="tiny" style="margin-top:3px">批注已写回对话，Agent 正在修订并准备重新提交。</div></div></div>' +
        '<button type="button" class="btn sm" style="margin-top:9px" data-goto-approvals>查看审批</button></div>';
    } else if (plan.status === 'queued') {
      notice = '<div class="notice" style="margin-top:12px">' + UI.icon('clock') + '<div><strong>等待调度</strong><div class="tiny" style="margin-top:3px">' + UI.esc(plan.duration) + ' · 尚未开始消耗模型调用</div></div></div>';
    } else if (plan.status === 'running') {
      notice = '<div class="notice" style="margin-top:12px">' + UI.icon('activity') + '<div><strong>任务进行中</strong><div class="tiny" style="margin-top:3px">' + UI.esc(plan.duration) + ' · 已消耗 ' + UI.esc(plan.cost) + '</div></div></div>';
    } else if (plan.status === 'failed') {
      notice = '<div class="notice red" style="margin-top:12px">' + UI.icon('alert') + '<div><strong>任务失败</strong><div class="tiny" style="margin-top:3px">' + UI.esc(plan.error) + '</div></div></div>';
    } else if (plan.status === 'cancelled') {
      notice = '<div class="notice" style="margin-top:12px">' + UI.icon('stop') + '<div><strong>任务已取消</strong><div class="tiny" style="margin-top:3px">未开始 Task 已取消，关联审批同步终止。</div></div></div>';
    }

    return '<div class="panel-block">' +
      '<div class="panel-head">' + UI.icon('activity') + '当前任务' + UI.badge(plan.status) + '</div>' +
      '<div class="sop-mini">' +
      '<div class="sop-title"><span class="break">' + UI.esc(plan.title) + '</span>' + UI.posture(plan.posture) + '</div>' +
      '<div class="sop-meta mono">' + UI.esc(plan.id) + ' · as-of ' + UI.esc(plan.asOf) + '</div>' +
      '<div class="step-dots" title="Task 进度">' + dots + '</div>' +
      '<div class="sop-meta">' + UI.esc(plan.skill) + '@' + UI.esc(plan.skillVersion) + ' · ' + plan.tasks.length + ' 个 Task</div>' +
      '<div class="actions"><button type="button" class="text-btn" data-goto-plan="' + plan.id + '">查看任务详情' + UI.icon('arrowRight') + '</button>' +
      (apr && apr.status === 'pending' ? '<button type="button" class="text-btn" data-goto-approvals>审批中心</button>' : '') + '</div>' +
      '</div>' +
      notice +
      '<ul class="mini-steps">' + steps + '</ul>' +
      '<div class="turn-usage"><span>本次任务</span><span class="mono">' + UI.esc(plan.cost) + '</span><span>·</span><span class="mono">' + UI.esc(plan.tokens) + '</span>' +
      '<button type="button" class="text-btn" style="margin-left:auto" data-goto-settings>成本明细</button></div>' +
      '</div>';
  }

  function sideFiles(ws) {
    if (ws.id !== 'ws-moutai') {
      return '<div class="empty" style="padding:34px 12px"><div class="big">暂无文件</div>' +
        '<p class="tiny">原型仅为贵州茅台工作区内置了示例文件树；其他工作区在真实任务执行时由上传与产物生成。</p></div>';
    }
    const folders = DB.files.map(function (group, gi) {
      const rows = group.files.map(function (f) {
        return '<button type="button" class="file-row" data-file="' + UI.esc(f.name) + '" data-folder="' + UI.esc(group.name) + '" data-name="' + UI.esc(f.name.toLowerCase()) + '">' +
          UI.icon(fileIcon(f.kind)) + '<span class="break" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + UI.esc(f.name) + '</span>' +
          '<span class="sz">' + UI.esc(f.size) + '</span></button>';
      }).join('');
      return '<details ' + (gi === 1 ? 'open' : '') + ' data-folder-group>' +
        '<summary>' + UI.icon('folder') + UI.esc(group.name) + '<span class="tiny muted" style="font-weight:500">' + UI.esc(group.label) + '</span>' +
        '<span class="chev">' + UI.icon('chevronRight') + '</span></summary>' + rows + '</details>';
    }).join('');
    return '<div class="panel-block">' +
      '<div class="file-toolbar">' +
      '<div class="search-input" style="height:30px">' + UI.icon('search') + '<input type="text" id="file-filter" placeholder="过滤文件" aria-label="过滤文件"></div>' +
      '<button type="button" class="icon-action" data-upload aria-label="上传文件" title="上传文件">' + UI.icon('upload') + '</button>' +
      '</div>' +
      '<div class="file-tree" id="file-tree">' + folders + '</div>' +
      '<div class="tiny muted" style="margin-top:10px">inputs 只读 · artifacts / tasks 由任务写入 · memory 每轮注入上下文</div>' +
      '</div>';
  }

  function sourceItemHtml(s) {
    const meta = s.type === 'data'
      ? '<span class="mono">' + UI.esc(s.endpoint) + '</span><span>' + UI.esc(s.fetchedAt.slice(11)) + '</span>' + (s.cache ? '<span class="cache-tag">cache</span>' : '')
      : s.type === 'document'
        ? '<span>' + UI.esc(s.publisher) + '</span><span>' + UI.esc(s.publishedAt || '') + '</span><span>score ' + UI.esc(String(s.score)) + '</span>'
        : '<span>公开网页</span><span>' + UI.esc(s.fetchedAt.slice(0, 10)) + '</span>';
    const warn = s.warnings && s.warnings.length ? '<span class="badge wait" style="height:17px;font-size:9.5px">pit</span>' : '';
    return '<button type="button" class="source-item" data-source="' + s.id + '">' +
      '<span class="source-ico ' + s.type + '">' + UI.icon(s.type === 'document' ? 'doc' : s.type === 'web' ? 'globe' : 'database') + '</span>' +
      '<span><span class="src-title">' + UI.esc(s.title) + '</span>' +
      '<span class="src-meta">' + meta + warn + '</span>' +
      '<span class="src-snippet">' + UI.esc(s.snippet) + '</span></span></button>';
  }

  function sideSources(ws, filter) {
    if (ws.id !== 'ws-moutai') {
      return '<div class="empty" style="padding:34px 12px"><div class="big">暂无来源</div>' +
        '<p class="tiny">来源面板会汇总该工作区所有工具调用与文档检索记录。示例来源目前只属于贵州茅台任务。</p></div>';
    }
    const all = DB.sources;
    const counts = {
      all: all.length,
      data: all.filter(function (s) { return s.type === 'data'; }).length,
      document: all.filter(function (s) { return s.type === 'document'; }).length,
      web: all.filter(function (s) { return s.type === 'web'; }).length
    };
    const list = all.filter(function (s) { return filter === 'all' || s.type === filter; });
    return '<div class="panel-block">' +
      '<div class="src-filters">' +
      ['all', 'data', 'document', 'web'].map(function (k) {
        const label = k === 'all' ? '全部' : k === 'data' ? '数据' : k === 'document' ? '文档' : '网页';
        return '<button type="button" class="src-filter" data-src-filter="' + k + '" aria-pressed="' + (filter === k) + '">' + label + ' ' + counts[k] + '</button>';
      }).join('') +
      '</div>' +
      '<div id="src-list">' + list.map(sourceItemHtml).join('') + '</div>' +
      '<div class="tiny muted" style="margin-top:10px">来源只读；点击可查看参数、request_id、结果哈希与 PIT 标记。</div>' +
      '</div>';
  }

  function sideAgents(ws, run) {
    const agents = [
      { name: 'data-fetch', desc: '工具路由、fuyao / financekb 取数与来源登记', tier: 'standard', cls: 'blue' },
      { name: 'data-prep', desc: '规范化 MCP envelope、登记 warnings 与 provenance', tier: 'standard', cls: 'blue' },
      { name: 'equity-analyst', desc: '财务分析、claims 与 evidence · 已参与 ' + (run ? '1' : '0') + ' 次任务', tier: 'strong', cls: '' },
      { name: 'quant-researcher', desc: '因子、量化校验与 PIT 检查 · 按需调用', tier: 'strong', cls: '' },
      { name: 'report-builder', desc: '报告结构、事实绑定与 submit_report 提交', tier: 'strong', cls: '' }
    ];
    const rows = agents.map(function (a) {
      const tierChip = '<span class="chip tier-' + a.tier + ' tier">' + UI.esc(a.tier) + '</span>';
      return '<div class="agent-row"><span class="agent-avatar ' + a.cls + '">' + UI.icon('spark') + '</span>' +
        '<div class="grow" style="min-width:0"><div class="name">' + UI.esc(a.name) + '</div><div class="desc">' + UI.esc(a.desc) + '</div></div>' +
        '<span class="tier">' + tierChip + '</span></div>';
    }).join('');

    const memoryRows = DB.files[3].files.map(function (f) {
      return '<button type="button" class="file-row" data-file="' + UI.esc(f.name) + '" data-folder="memory">' +
        UI.icon('doc') + '<span>' + UI.esc(f.name) + '</span><span class="sz">' + UI.esc(f.size) + '</span></button>';
    }).join('');

    return '<div class="panel-block">' +
      '<div class="panel-head">' + UI.icon('cpu') + '子 Agent · P0</div>' + rows + '</div>' +
      '<div class="panel-block">' +
      '<div class="panel-head">' + UI.icon('layers') + '技能包</div>' +
      '<div class="sop-mini"><div class="sop-title"><span>report_comment</span><span class="chip mono">v0.1.0</span></div>' +
      '<div class="sop-meta">5 个步骤 · provenance_integrity + submit_report（3 项） · 指纹 a94f02c7…c821</div>' +
      '<div class="actions"><button type="button" class="text-btn" data-skill-def>查看技能包说明' + UI.icon('arrowRight') + '</button></div></div></div>' +
      '<div class="panel-block">' +
      '<div class="panel-head">' + UI.icon('file') + '工作区记忆</div>' + memoryRows +
      '<div class="tiny muted" style="margin-top:6px">每轮注入 · agent.md ≤10k · memory.md ≤24k · scratchpad ≤16k 字符。</div></div>';
  }

  function sideBody(ws, run, state) {
    if (state.sideTab === 'files') return sideFiles(ws);
    if (state.sideTab === 'sources') return sideSources(ws, state.srcFilter);
    if (state.sideTab === 'agents') return sideAgents(ws, run);
    return sideTasks(ws, run);
  }

  /* -------------------------------------------------------------------- shell */

  function render(ctx) {
    const id = ctx && ctx.id;
    const ws = wsOf(id) || DB.workspaces[0];
    const tab = ctx && ctx.query && ctx.query.get('tab');
    const state = {
      sideTab: ['tasks', 'files', 'sources', 'agents'].indexOf(tab) >= 0 ? tab : (tab === 'materials' ? 'files' : 'tasks'),
      srcFilter: 'all',
      thread: null,
      streaming: false,
      gen: 0,
      timers: []
    };
    const list = threadsOf(ws.id);
    state.thread = list[0] || null;

    const run = activeRunOf(ws);
    const apr = run ? DB.approvalForPlan(run.id) : null;
    const ticks = ws.tickers.length
      ? ws.tickers.map(function (t) { return '<span class="chip mono">' + UI.esc(t.code) + '<span style="font-family:var(--sans);color:var(--faint);font-weight:500">' + UI.esc(t.name) + '</span></span>'; }).join('')
      : '<span class="chip outline">无固定标的</span>';

    return '<div class="page">' +
      '<div class="page-head">' +
      '<div><div class="eyebrow">' + UI.icon('folder') + '研究工作区</div>' +
      '<h1>' + UI.esc(ws.name) + '</h1>' +
      '<p class="muted small" style="margin-top:6px;max-width:64ch">' + UI.esc(ws.goal) + '</p>' +
      '<div class="head-sub">' + ticks +
      '<span class="tiny">更新于 ' + UI.esc(ws.updatedAt) + ' · ' + ws.threads + ' 个会话</span>' +
      (run ? UI.badge(run.status, run.title) : '') +
      '</div></div>' +
      '<div class="page-actions">' +
      '<button type="button" class="icon-btn bordered" data-ws-more aria-label="工作区操作" title="工作区操作">' + UI.icon('more') + '</button>' +
      '<button type="button" class="btn" data-new-thread>' + UI.icon('edit') + '新会话</button>' +
      '<button type="button" class="btn primary" data-start-run>' + UI.icon('play') + '发起研究</button>' +
      '</div></div>' +
      '<div class="notice amber" style="margin-bottom:14px">' + UI.icon('alert') +
      '<div><strong>news 端点不可用（405）</strong>：本工作区的取数与报告不包含新闻事实；缺口已写入 envelope.warnings 与报告元数据。' +
      '<button type="button" class="text-btn" style="margin-left:8px" data-gap-info>查看缺口说明</button></div></div>' +
      '<div class="ws-body">' +
      '<section class="card chat-card">' +
      '<div class="thread-strip" role="tablist" aria-label="会话切换">' + threadStripHtml(ws, state.thread ? state.thread.id : null) + '</div>' +
      '<div class="chat-scroll" id="chat-scroll"><div class="conversation">' + renderConversation(state.thread) + '</div></div>' +
      '<div class="chat-composer"><div class="composer-shell">' +
      '<textarea id="composer-input" rows="1" placeholder="向工作区提问，或输入 / 调用技能…" aria-label="输入研究问题"></textarea>' +
      '<div class="composer-bar">' +
      '<button type="button" class="icon-action" data-attach aria-label="添加附件" title="添加附件">' + UI.icon('paperclip') + '</button>' +
      '<button type="button" class="skill-chip" data-skill title="当前技能包">' + UI.icon('wrench') + 'report_comment</button>' +
      '<span class="hint">' + UI.icon('info') + 'Enter 发送 · Shift+Enter 换行</span>' +
      '<button type="button" class="send-btn" id="send-btn" disabled aria-label="发送">' + UI.icon('send') + '</button>' +
      '</div></div>' +
      '<div class="chat-hint">模型输出仅供研究参考，不构成投资建议 · 数字与结论需人工复核</div>' +
      '</div></section>' +
      '<aside class="side-panel"><section class="card side-card">' +
      '<div class="side-tabs" role="tablist" aria-label="工作区面板">' +
      ['tasks', 'files', 'sources', 'agents'].map(function (k) {
        const label = k === 'tasks' ? '任务' : k === 'files' ? '文件' : k === 'sources' ? '来源' : 'Agent';
        const cnt = k === 'files' ? DB.files.reduce(function (n, g) { return n + g.files.length; }, 0)
          : k === 'sources' ? DB.sources.length
            : k === 'agents' ? 5 : (run ? 1 : 0);
        return '<button type="button" role="tab" data-side-tab="' + k + '" aria-selected="' + (state.sideTab === k) + '">' + label +
          '<span class="cnt">' + cnt + '</span></button>';
      }).join('') +
      '</div>' +
      '<div class="side-panel-body" id="side-body">' + sideBody(ws, run, state) + '</div>' +
      '</section></aside>' +
      '</div></div>';
  }

  /* -------------------------------------------------------------------- mount */

  function mount(view, ctx) {
    const root = view.querySelector('.page');
    if (!root) return;
    const ws = wsOf(ctx && ctx.id) || DB.workspaces[0];
    const tab = ctx && ctx.query && ctx.query.get('tab');
    const state = {
      ws: ws,
      sideTab: ['tasks', 'files', 'sources', 'agents'].indexOf(tab) >= 0 ? tab : (tab === 'materials' ? 'files' : 'tasks'),
      srcFilter: 'all',
      thread: threadsOf(ws.id)[0] || null,
      streaming: false,
      gen: 0,
      timers: []
    };
    live = { root: root, state: state };

    setTimeout(function () { scrollChat(root); }, 30);

    const composer = root.querySelector('#composer-input');
    const sendBtn = root.querySelector('#send-btn');

    function setSend(streaming) {
      if (streaming) {
        sendBtn.classList.add('stop');
        sendBtn.innerHTML = UI.icon('stop');
        sendBtn.disabled = false;
        sendBtn.setAttribute('aria-label', '停止生成');
      } else {
        sendBtn.classList.remove('stop');
        sendBtn.innerHTML = UI.icon('send');
        sendBtn.disabled = !composer.value.trim();
        sendBtn.setAttribute('aria-label', '发送');
      }
    }

    function stopGeneration() {
      if (!state.streaming) return;
      state.gen++;
      state.streaming = false;
      state.timers.forEach(function (id) { clearTimeout(id); });
      state.timers = [];
      const liveMsg = root.querySelector('[data-live="1"]');
      if (liveMsg) {
        liveMsg.removeAttribute('data-live');
        const note = liveMsg.querySelector('[data-live-note]');
        if (note) note.textContent = '已停止生成';
        const stopInline = liveMsg.querySelectorAll('[data-stop-inline]');
        stopInline.forEach(function (b) { b.remove(); });
      }
      setSend(false);
      UI.toast('已停止生成', 'warn');
    }

    function newThread(select) {
      const t = {
        id: 'th-' + Date.now(),
        wsId: ws.id,
        title: '新会话',
        updated: '刚刚',
        kind: 'simple',
        turns: []
      };
      DB.threads.unshift(t);
      ws.threads = (ws.threads || 0) + 1;
      if (select !== false) {
        state.thread = t;
        root.querySelector('.thread-strip').innerHTML = threadStripHtml(ws, t.id);
        root.querySelector('.chat-scroll').innerHTML = '<div class="conversation">' + renderConversation(t) + '</div>';
        scrollChat(root);
        composer.focus();
      }
      return t;
    }

    function switchThread(id) {
      if (state.streaming) stopGeneration();
      const t = DB.threads.find(function (x) { return x.id === id; });
      if (!t) return;
      state.thread = t;
      root.querySelectorAll('.thread-chip[data-thread]').forEach(function (b) {
        b.setAttribute('aria-selected', String(b.getAttribute('data-thread') === id));
      });
      root.querySelector('.chat-scroll').innerHTML = '<div class="conversation">' + renderConversation(t) + '</div>';
      root.querySelector('.chat-scroll').scrollTop = 0;
      composer.focus();
    }

    function sideBodyEl() { return root.querySelector('#side-body'); }

    function switchSideTab(k) {
      state.sideTab = k;
      root.querySelectorAll('[data-side-tab]').forEach(function (b) {
        b.setAttribute('aria-selected', String(b.getAttribute('data-side-tab') === k));
      });
      const run = activeRunOf(ws);
      const body = sideBodyEl();
      body.innerHTML = sideBody(ws, run, state);
      body.scrollTop = 0;
    }

    /* ------------------------------- streaming ------------------------------ */

    function sleep(ms) {
      return new Promise(function (resolve) {
        const id = setTimeout(resolve, ms);
        state.timers.push(id);
      });
    }

    function currentGen() { return state.gen; }

    async function typeInto(el, text, gen) {
      const speed = 9;
      for (let i = 1; i <= text.length; i++) {
        if (state.gen !== gen) return false;
        el.textContent = text.slice(0, i);
        if (i % 6 === 0) scrollChat(root);
        await sleep(speed);
      }
      return state.gen === gen;
    }

    async function streamReply(text, gen) {
      const chat = root.querySelector('#chat-scroll');
      const convo = chat.querySelector('.conversation');
      const msg = document.createElement('div');
      msg.className = 'msg-assistant';
      msg.setAttribute('data-live', '1');
      msg.innerHTML =
        '<div class="msg-author"><span class="author-mark">' + UI.icon('spark') + '</span><strong>AlphaStation</strong>' +
        '<span class="time" data-live-note>正在推理…</span>' +
        '<div class="tools"><button type="button" class="mini-icon-btn" data-stop-inline aria-label="停止">' + UI.icon('stop') + '</button></div></div>' +
        '<div class="turn-card">' +
        '<div class="think-head">' + UI.icon('spark') + '推理与检索</div>' +
        '<ul class="think-list" data-think-list></ul>' +
        '<div class="tool-calls" data-tool-calls></div>' +
        '<div class="answer-body" data-answer></div>' +
        '<div data-subagent hidden></div>' +
        '<div class="turn-foot" data-foot hidden></div>' +
        '</div>';
      convo.appendChild(msg);
      scrollChat(root, true);

      const thinkList = msg.querySelector('[data-think-list]');
      const toolHost = msg.querySelector('[data-tool-calls]');
      const answer = msg.querySelector('[data-answer]');

      for (let i = 0; i < STREAM_THINKS.length; i++) {
        if (state.gen !== gen) return;
        const li = document.createElement('li');
        li.innerHTML = UI.icon('refresh', 'spin') + '<span>' + UI.esc(STREAM_THINKS[i]) + '</span>';
        thinkList.appendChild(li);
        scrollChat(root, true);
        await sleep(520);
        if (state.gen !== gen) return;
        li.innerHTML = UI.icon('check') + '<span>' + UI.esc(STREAM_THINKS[i]) + '</span>';
      }

      const streamTools = [
        { cls: 'data', name: 'data.get_financials', args: '600519.SH · income · 2025Q3', meta: '0.9s', src: 'prov-001' },
        { cls: 'doc', name: 'kb.search', args: '"贵州茅台 合同负债" · top_k=5', meta: '0.7s', src: 'prov-005' },
        { cls: 'data', name: 'data.get_valuation', args: '600519.SH · window=10Y', meta: '1.1s', src: 'prov-003' }
      ];
      for (let i = 0; i < streamTools.length; i++) {
        if (state.gen !== gen) return;
        const tc = streamTools[i];
        const row = document.createElement('div');
        row.className = 'tool-call';
        row.innerHTML = '<span class="tool-ico ' + tc.cls + '">' + UI.icon(tc.cls === 'doc' ? 'doc' : 'database') + '</span>' +
          '<div class="grow" style="min-width:0"><div class="tool-name">' + tc.name + '</div><div class="tool-args">' + UI.esc(tc.args) + '</div></div>' +
          '<div class="tool-side"><span class="ok" style="color:var(--faint)">' + UI.icon('refresh', 'spin') + '请求中</span></div>';
        toolHost.appendChild(row);
        scrollChat(root, true);
        await sleep(560);
        if (state.gen !== gen) return;
        row.querySelector('.tool-side').innerHTML = '<span class="ok">' + UI.icon('check') + '已返回</span>' + tc.meta +
          '<button type="button" class="text-btn prov-link" data-source="' + tc.src + '">来源</button>';
      }

      const cited = [];
      for (let b = 0; b < DB.chatReply.length; b++) {
        if (state.gen !== gen) return;
        const block = DB.chatReply[b];
        if (block.type === 'h') {
          const h = document.createElement('h4');
          answer.appendChild(h);
          const ok = await typeInto(h, block.text, gen);
          if (!ok) return;
          await sleep(120);
        } else if (block.type === 'p') {
          const p = document.createElement('p');
          const span = document.createElement('span');
          p.appendChild(span);
          answer.appendChild(p);
          const ok = await typeInto(span, block.text, gen);
          if (!ok) return;
          (block.cites || []).forEach(function (id) {
            const c = DB.report.citations.find(function (x) { return x.sourceId === id; });
            if (c) { p.insertAdjacentHTML('beforeend', cite(c.n, id)); if (cited.indexOf(id) < 0) cited.push(id); }
          });
          await sleep(160);
        } else if (block.type === 'ul') {
          const ul = document.createElement('ul');
          answer.appendChild(ul);
          for (let i = 0; i < block.items.length; i++) {
            if (state.gen !== gen) return;
            const item = block.items[i];
            const li = document.createElement('li');
            const span = document.createElement('span');
            li.appendChild(span);
            ul.appendChild(li);
            const ok = await typeInto(span, item.text, gen);
            if (!ok) return;
            (item.cites || []).forEach(function (id) {
              const c = DB.report.citations.find(function (x) { return x.sourceId === id; });
              if (c) { li.insertAdjacentHTML('beforeend', cite(c.n, id)); if (cited.indexOf(id) < 0) cited.push(id); }
            });
            scrollChat(root, true);
            await sleep(240);
          }
        }
      }
      if (state.gen !== gen) return;

      const sub = msg.querySelector('[data-subagent]');
      sub.hidden = false;
      sub.innerHTML = '<div class="subagent-card" style="margin-top:13px">' +
        '<span class="subagent-avatar">' + UI.icon('spark') + '</span>' +
        '<div class="grow"><div class="sa-name">equity-analyst</div><div class="sa-desc">读取 3 个来源 · 生成 5 条结论 · strong</div></div>' +
        '<span class="badge ok lg">已完成</span></div>';

      const foot = msg.querySelector('[data-foot]');
      foot.hidden = false;
      foot.innerHTML = '<span class="mono">' + text.length + ' 字</span><span>·</span><span>3 次工具调用</span><span>·</span><span class="mono">2.3k tokens</span>' +
        '<button type="button" class="text-btn sources-btn" data-turn-sources="' + cited.join(',') + '">' + UI.icon('link') + '来源（' + cited.length + '）</button>' +
        '<div class="msg-actions"><button type="button" class="mini-icon-btn" data-copy-answer aria-label="复制回答">' + UI.icon('copy') + '</button></div>';

      const note = msg.querySelector('[data-live-note]');
      if (note) note.textContent = '刚刚 · standard';
      msg.removeAttribute('data-live');
      const stopInline = msg.querySelectorAll('[data-stop-inline]');
      stopInline.forEach(function (b) { b.remove(); });

      const thread = state.thread;
      if (thread) {
        thread.turns.push({
          role: 'assistant',
          time: '刚刚',
          paragraphs: [DB.chatReply[1].text, '如需进一步分析，可以把结论整理为点评草稿并送入审批流程。'],
          cites: cited
        });
        thread.updated = '刚刚';
      }

      state.streaming = false;
      setSend(false);
      scrollChat(root, true);
      composer.focus();
    }

    function sendMessage() {
      if (state.streaming) { stopGeneration(); return; }
      const text = composer.value.trim();
      if (!text) return;
      if (!state.thread) newThread(true);
      const thread = state.thread;

      thread.turns.push({ role: 'user', time: '刚刚', text: text });
      thread.updated = '刚刚';
      const chat = root.querySelector('#chat-scroll');
      const convo = chat.querySelector('.conversation');
      if (convo.querySelector('.empty')) convo.innerHTML = '<div class="chat-day"><span>今天 · 2026-11-20</span></div>';
      const userMsg = document.createElement('div');
      userMsg.className = 'msg-user';
      userMsg.innerHTML = '<div class="meta">' + UI.esc(DB.user.name) + ' · 刚刚</div><div class="bubble-user"><p>' + UI.esc(text) + '</p></div>';
      convo.appendChild(userMsg);
      composer.value = '';
      composer.style.height = 'auto';
      state.streaming = true;
      const gen = ++state.gen;
      setSend(true);
      scrollChat(root, true);
      streamReply(text, gen).catch(function (err) {
        console.error(err);
        if (state.gen === gen) {
          state.streaming = false;
          setSend(false);
          UI.toast('生成中断，请重试', 'error');
        }
      });
    }

    composer.addEventListener('input', function () {
      composer.style.height = 'auto';
      composer.style.height = Math.min(composer.scrollHeight, 132) + 'px';
      if (!state.streaming) setSend(false);
    });
    composer.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage();
      }
    });
    sendBtn.addEventListener('click', sendMessage);

    /* ------------------------------- delegated ------------------------------ */

    root.addEventListener('click', function (e) {
      const sourceBtn = e.target.closest('[data-source]');
      if (sourceBtn) {
        e.preventDefault();
        UI.openSource(sourceBtn.getAttribute('data-source'));
        return;
      }
      const threadBtn = e.target.closest('[data-thread]');
      if (threadBtn) { switchThread(threadBtn.getAttribute('data-thread')); return; }
      if (e.target.closest('[data-new-thread]')) { if (state.streaming) stopGeneration(); newThread(true); return; }
      const sideBtn = e.target.closest('[data-side-tab]');
      if (sideBtn) { switchSideTab(sideBtn.getAttribute('data-side-tab')); return; }
      const filterBtn = e.target.closest('[data-src-filter]');
      if (filterBtn) {
        state.srcFilter = filterBtn.getAttribute('data-src-filter');
        root.querySelectorAll('[data-src-filter]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-src-filter') === state.srcFilter));
        });
        const list = root.querySelector('#src-list');
        if (list) {
          list.innerHTML = DB.sources.filter(function (s) { return state.srcFilter === 'all' || s.type === state.srcFilter; }).map(sourceItemHtml).join('');
        }
        return;
      }
      const fileBtn = e.target.closest('[data-file]');
      if (fileBtn) {
        const folderName = fileBtn.getAttribute('data-folder');
        const fileName = fileBtn.getAttribute('data-file');
        const group = DB.files.find(function (g) { return g.name === folderName; });
        const file = group && group.files.find(function (f) { return f.name === fileName; });
        if (file) UI.openFile(file, group.name);
        return;
      }
      if (e.target.closest('[data-start-run]')) { openStartRun(ws); return; }
      if (e.target.closest('[data-ws-more]')) { openWorkspaceMenu(ws); return; }
      if (e.target.closest('[data-goto-approvals]')) { location.hash = '#/approvals'; return; }
      const gotoPlan = e.target.closest('[data-goto-plan]');
      if (gotoPlan) { location.hash = '#/plans/' + gotoPlan.getAttribute('data-goto-plan'); return; }
      if (e.target.closest('[data-goto-settings]')) { location.hash = '#/settings'; return; }
      if (e.target.closest('[data-gap-info]')) { openGapInfo(); return; }
      if (e.target.closest('[data-skill-def]')) { openSkillDef(); return; }
      if (e.target.closest('[data-upload]')) { UI.toast('上传入口为原型演示：真实工作台中文件会写入工作区 inputs/（只读）'); return; }
      if (e.target.closest('[data-attach]')) {
        switchSideTab('files');
        UI.toast('附件会出现在工作区「文件」面板；原型不处理真实上传');
        return;
      }
      if (e.target.closest('[data-skill]')) { UI.toast('当前技能包：report_comment@0.1.0 · 任务启动时冻结版本，由 load_skill 按需加载'); return; }
      if (e.target.closest('[data-copy-answer]')) {
        const turn = e.target.closest('.msg-assistant');
        const textEl = turn && turn.querySelector('.answer-body');
        if (textEl) UI.copy(textEl.innerText.trim());
        return;
      }
      if (e.target.closest('[data-stop-inline]')) { stopGeneration(); return; }
      const srcBtn = e.target.closest('[data-turn-sources]');
      if (srcBtn) { openTurnSources(srcBtn.getAttribute('data-turn-sources')); return; }
      const draftBtn = e.target.closest('[data-draft-fill]');
      if (draftBtn) {
        composer.value = '请把上述结论整理成个股点评草稿，并送入审批流程。';
        composer.dispatchEvent(new Event('input'));
        composer.focus();
        UI.toast('已填入草稿指令，可回车发送');
        return;
      }
      const suggest = e.target.closest('[data-suggest]');
      if (suggest) {
        composer.value = suggest.getAttribute('data-suggest');
        composer.dispatchEvent(new Event('input'));
        sendMessage();
        return;
      }
    });

    root.addEventListener('input', function (e) {
      if (e.target.id !== 'file-filter') return;
      const q = e.target.value.trim().toLowerCase();
      root.querySelectorAll('[data-folder-group]').forEach(function (group) {
        let visible = 0;
        group.querySelectorAll('[data-file]').forEach(function (row) {
          const hit = !q || row.getAttribute('data-name').indexOf(q) >= 0;
          row.hidden = !hit;
          if (hit) visible++;
        });
        group.hidden = q && visible === 0;
        if (q) group.open = true;
      });
    });
  }

  /* ------------------------------------------------------------------ actions */

  function openStartRun(ws) {
    const first = ws.tickers[0] ? ws.tickers[0].code : '600519.SH';
    UI.modal({
      title: '发起研究',
      subtitle: '经网关取数 → 分析 → 草稿 → submit_report → 审批后续跑渲染',
      wide: false,
      body: '<div class="stack-16">' +
        '<div style="display:grid;grid-template-columns:1.35fr 1fr;gap:12px">' +
        '<div class="field"><label>标的 <span class="req">*</span></label><input type="text" id="sr-ticker" value="' + UI.esc(first) + '" placeholder="600519.SH"><span class="input-error" id="sr-ticker-err">请输入 6 位代码或带交易所后缀</span></div>' +
        '<div class="field"><label>as-of（数据截面）</label><input type="date" id="sr-asof" value="2026-11-19"></div>' +
        '</div>' +
        '<div class="field"><label>技能包</label><select id="sr-skill"><option value="report_comment">个股点评 · report_comment@0.1.0</option><option disabled>财报速评 · 尚未配置</option></select></div>' +
        '<div class="field"><label>数据范围</label><div class="stack-8" style="font-weight:450">' +
        '<label class="row"><input type="checkbox" checked disabled> <span>财务三表与指标</span><span class="tiny muted">必需</span></label>' +
        '<label class="row"><input type="checkbox" id="sr-quote" checked> <span>行情快照与估值分位</span></label>' +
        '<label class="row"><input type="checkbox" id="sr-kb" checked> <span>知识库检索（financekb）</span></label>' +
        '<label class="row" style="color:var(--faint)"><input type="checkbox" disabled> <span>新闻与舆情</span><span class="badge bad" style="height:19px">news 405</span></label>' +
        '</div></div>' +
        '<div class="notice">' + UI.icon('shield') + '<div>同一标的与 as-of 的重复提交会命中幂等键；任务将进入调度队列，人工审核通过前无法导出。</div></div>' +
        '</div>',
      actions: [
        { label: '取消', cls: 'ghost' },
        {
          label: '创建任务', cls: 'primary', icon: 'play',
          onClick: function (dialog) {
            const input = dialog.querySelector('#sr-ticker');
            let code = input.value.trim().toUpperCase().replace(/\s+/g, '');
            if (/^\d{6}$/.test(code)) {
              code += (code.charAt(0) === '6' || code.charAt(0) === '9') ? '.SH' : '.SZ';
            }
            if (!/^\d{6}\.(SH|SZ|BJ)$/.test(code)) {
              dialog.querySelector('#sr-ticker-err').classList.add('show');
              input.focus();
              return false;
            }
            const asOf = dialog.querySelector('#sr-asof').value || '2026-11-19';
            const name = NAME_MAP[code] || code;
            const plan = DB.createPlan({
              ticker: code,
              name: name,
              title: '2025 年三季报点评',
              asOf: asOf
            });
            UI.toast('已创建任务 ' + plan.id + '（原型模拟）');
            location.hash = '#/plans/' + plan.id;
          }
        }
      ]
    });
  }

  function openGapInfo() {
    UI.modal({
      title: '新闻证据缺口说明',
      subtitle: 'news 端点不可用 · 不阻塞主链路',
      body: '<div class="stack-16">' +
        '<div class="kv-grid">' +
        '<div><div class="k">端点</div><div class="v">fuyao · news</div></div>' +
        '<div><div class="k">探测结果</div><div class="v">HTTP 405</div></div>' +
        '<div><div class="k">处置</div><div class="v">标记 unavailable，定时重探</div></div>' +
        '<div><div class="k">影响范围</div><div class="v">不得生成任何新闻事实</div></div>' +
        '</div>' +
        '<div class="msec"><div class="msec-title">' + UI.icon('database') + 'envelope.warnings</div><pre class="code-block">["news:unavailable"]</pre></div>' +
        '<div class="notice amber">' + UI.icon('alert') + '<div>报告正文与元数据会标注「新闻证据不可用」；UI 顶部显示降级横幅。该缺口不阻塞取数 / submit_report / 审批。</div></div>' +
        '</div>',
      actions: [
        { label: '关闭', cls: 'ghost' },
        { label: '打开数据网关', cls: 'primary', onClick: function () { location.hash = '#/settings?tab=gateway'; } }
      ]
    });
  }

  function openSkillDef() {
    const yaml = [
      'name: report_comment',
      'version: 0.1.0',
      'entrypoint: SKILL.md',
      'allowed_tools:',
      '  - load_skill',
      '  - submit_report',
      '  - render_report',
      'flow:',
      '  - collect   # agent · DataGateway MCP 工具',
      '  - analyze   # equity-analyst',
      '  - draft     # report-builder',
      '  - gate      # submit_report',
      '  - render    # render_report · 审批后由 approval_resume 触发',
      'gates:',
      '  provenance_integrity: [request_id, as_of, warnings]',
      '  submit_report:        [numbers_tie_out, citations_present, posture_set]'
    ].join('\n');
    UI.modal({
      title: '技能包 · report_comment@0.1.0',
      subtitle: '标准流程由技能包承载；人工审核是独立 approvals 记录，不进入 Task 列表。',
      wide: true,
      body: '<div class="stack-16">' +
        '<pre class="code-block" style="max-height:300px">' + UI.esc(yaml) + '</pre>' +
        '<div class="kv-grid">' +
        '<div><div class="k">技能指纹</div><div class="v">a94f02c7…c821</div></div>' +
        '<div><div class="k">门禁反馈</div><div class="v">findings 返回对话，由 Agent 修订后重新提交</div></div>' +
        '<div><div class="k">审批超时</div><div class="v">24h，仅提醒不自动通过</div></div>' +
        '<div><div class="k">checkpointer</div><div class="v">thread_ns = plan:{plan_id}:{agent}</div></div>' +
        '<div><div class="k">事件</div><div class="v">turn_events · 按 thread_seq 回放</div></div>' +
        '<div><div class="k">审批续跑</div><div class="v">approval_resume turn → render_report</div></div>' +
        '</div>' +
        '<div class="notice">' + UI.icon('shield') + '<div>审批通过前不会调用 render_report；通过后服务端在事务内写决定并自动发起续跑 turn。</div></div>' +
        '</div>'
    });
  }

  function openTurnSources(idsStr) {
    const ids = (idsStr || '').split(',').filter(Boolean);
    const items = ids.map(function (id) {
      const s = DB.getSource(id);
      if (!s) return '';
      const c = DB.report.citations.find(function (x) { return x.sourceId === id; });
      const meta = s.type === 'data' ? s.endpoint + ' · ' + s.tool : s.type === 'document' ? s.publisher + ' · ' + (s.publishedAt || '') : '公开网页';
      return '<button type="button" class="source-item" data-source="' + s.id + '">' +
        '<span class="source-ico ' + s.type + '">' + UI.icon(s.type === 'document' ? 'doc' : s.type === 'web' ? 'globe' : 'database') + '</span>' +
        '<span><span class="src-title">' + (c ? '[' + c.n + '] ' : '') + UI.esc(s.title) + '</span>' +
        '<span class="src-meta"><span>' + UI.esc(meta) + '</span></span>' +
        '<span class="src-snippet">' + UI.esc(s.snippet) + '</span></span></button>';
    }).join('');
    UI.modal({
      title: '本轮引用来源',
      subtitle: '共 ' + ids.length + ' 个来源 · 点击查看参数与哈希',
      wide: true,
      body: '<div>' + items + '</div>',
      actions: [{ label: '关闭', cls: 'ghost' }],
      onMount: function (dialog, close) {
        dialog.querySelectorAll('[data-source]').forEach(function (b) {
          b.addEventListener('click', function () {
            const id = b.getAttribute('data-source');
            close();
            setTimeout(function () { UI.openSource(id); }, 80);
          });
        });
      }
    });
  }

  /* ------------------------------------------------------------------ exports */

  function unmount() {
    if (!live) return;
    const state = live.state;
    state.gen++;
    state.timers.forEach(function (id) { clearTimeout(id); });
    state.timers = [];
    live = null;
  }

  return { render: render, mount: mount, unmount: unmount, startRun: openStartRun };
})();
