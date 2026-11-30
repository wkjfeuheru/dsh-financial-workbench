window.Pages = window.Pages || {};

/* ============================================================ Draft Center 列表（草稿与产物中心） */

Pages.drafts = (function () {
  function approvalCell(plan) {
    const apr = DB.approvalForPlan(plan.id);
    if (!apr) return '<span class="badge idle"><i class="d"></i>未送审</span>';
    const labels = { pending: '待审批', expired: '审批过期', approved: '已通过', rejected: '已驳回', cancelled: '已取消' };
    const tones = { pending: 'wait', expired: 'bad', approved: 'ok', rejected: 'bad', cancelled: 'idle' };
    return '<span class="badge ' + (tones[apr.status] || 'idle') + '"><i class="d"></i>' + UI.esc(labels[apr.status] || apr.status) + '</span>';
  }

  function artifactChips(plan) {
    const keys = plan.artifacts.filter(function (a) { return a.kind === 'md' || a.kind === 'docx'; });
    if (!keys.length) return '<span class="tiny muted">尚未产出</span>';
    return keys.map(function (a) {
      const final = a.key.indexOf('final') === 0;
      return '<button type="button" class="artifact-chip" data-artifact="' + a.key + '" title="预览产物">' + UI.icon(final ? 'download' : 'doc') +
        UI.esc(a.name) + (final ? '' : ' · 草稿') + '</button>';
    }).join('');
  }

  function cardHtml(plan) {
    const isMain = plan.id === DB.report.planId;
    const version = isMain ? DB.report.versions[0].v : 'v1';
    const revised = plan.status === 'running' && plan.tasks.some(function (t) { return t.id === 'draft' && t.attempt > 1; });
    return '<article class="draft-card' + (isMain ? ' main' : '') + '" data-draft="' + plan.id + '">' +
      '<div class="dc-head">' +
      '<span class="dc-ico">' + UI.icon(isMain && plan.status === 'succeeded' ? 'checkCircle' : 'doc') + '</span>' +
      '<div class="grow" style="min-width:0"><div class="dc-title">' + UI.esc(plan.name) + ' · ' + UI.esc(plan.title) + '</div>' +
      '<div class="dc-meta"><span class="mono">' + UI.esc(plan.id) + '</span><span>' + UI.esc(plan.skill) + '@' + UI.esc(plan.skillVersion) + '</span></div></div>' +
      '<span class="chip mono">' + UI.esc(version) + '</span>' +
      '</div>' +
      '<div class="dc-body">' +
      '<span class="chip mono">' + UI.esc(plan.ticker) + '</span>' +
      approvalCell(plan) + UI.posture(plan.posture) +
      (revised ? '<span class="badge wait"><i class="d"></i>修订中</span>' : '') +
      '</div>' +
      '<div class="dc-foot">' +
      '<div class="dc-chips">' + artifactChips(plan) + '</div>' +
      '<button type="button" class="btn xs" data-open-draft="' + plan.id + '">' + UI.icon('eye') + '打开审阅</button>' +
      '</div></article>';
  }

  function render() {
    const plans = DB.plans.filter(function (p) { return p.status !== 'queued'; });
    const approved = DB.approvals.filter(function (a) { return a.status === 'approved'; }).length;
    const pending = DB.approvals.filter(function (a) { return a.status === 'pending'; }).length;
    const finals = plans.filter(function (p) {
      return p.artifacts.some(function (a) { return a.key === 'final_md'; });
    }).length;

    return '<div class="page">' +
      '<div class="page-head">' +
      '<div><div class="eyebrow">' + UI.icon('doc') + '草稿中心 · Draft Center</div>' +
      '<h1>草稿与产物中心</h1>' +
      '<div class="head-sub">草稿列表、版本与审批状态 · 渲染产物在审批通过后解锁导出 · 正文审阅只读，修订由对话触发重新起草</div></div>' +
      '<div class="page-actions">' +
      '<button type="button" class="btn" data-refresh-drafts>' + UI.icon('refresh') + '刷新</button>' +
      '<a class="btn primary" href="#/plans">' + UI.icon('play') + '前往任务中心</a>' +
      '</div></div>' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">草稿总数<span>' + UI.icon('doc') + '</span></div><div class="v">' + plans.length + '<small>份</small></div></div>' +
      '<div class="stat"><div class="k">待审批<span>' + UI.icon('clock') + '</span></div><div class="v">' + pending + (pending ? '<span class="warn">需处理</span>' : '') + '</div></div>' +
      '<div class="stat"><div class="k">已通过终稿<span>' + UI.icon('checkCircle') + '</span></div><div class="v">' + approved + '<small>份</small></div></div>' +
      '<div class="stat"><div class="k">可下载产物<span>' + UI.icon('archive') + '</span></div><div class="v">' + finals + '<small>套</small></div></div>' +
      '</div>' +
      '<div class="notice" style="margin-bottom:14px">' + UI.icon('lock') +
      '<div><strong>审批通过前导出锁定。</strong>草稿仅审核人可见，导出接口返回 409；通过后由 approval_resume turn 调用 render_report 生成终稿产物。</div></div>' +
      '<div class="draft-grid">' + plans.map(cardHtml).join('') + '</div>' +
      '<p class="tiny muted" style="margin-top:10px">' + UI.icon('info') + ' 版本只读且不提供「恢复此版本」；每次修订都会生成新的 draft artifact 与版本记录，历史版本保留可追溯。</p>' +
      '</div>';
  }

  function mount(view) {
    view.addEventListener('click', function (e) {
      const artBtn = e.target.closest('[data-artifact]');
      if (artBtn) {
        e.stopPropagation();
        const card = artBtn.closest('[data-draft]');
        const plan = card && DB.getPlan(card.getAttribute('data-draft'));
        const art = plan && plan.artifacts.find(function (a) { return a.key === artBtn.getAttribute('data-artifact'); });
        if (art) UI.openArtifact(art);
        return;
      }
      const openBtn = e.target.closest('[data-open-draft]');
      if (openBtn) { location.hash = '#/drafts/main'; return; }
      if (e.target.closest('[data-refresh-drafts]')) { UI.toast('草稿列表已刷新（原型模拟）'); window.rerender(); }
    });
  }

  return { render: render, mount: mount };
})();

/* ============================================================ 草稿审阅详情（只读） */

Pages.draft = (function () {
  const FACTS = {
    revenue_2025q3: { label: '营业总收入（2025Q1–Q3）', value: '1,231.23', unit: '亿元', kind: 'reported', source: 'prov-001', formula: null },
    profit_2025q3: { label: '归母净利润（2025Q1–Q3）', value: '608.28', unit: '亿元', kind: 'reported', source: 'prov-001', formula: null },
    gross_margin: { label: '销售毛利率', value: '91.48', unit: '%', kind: 'reported', source: 'prov-001', formula: null },
    contract_liab: { label: '合同负债余额', value: '121.63', unit: '亿元', kind: 'reported', source: 'prov-005', formula: null },
    operating_cash: { label: '经营活动现金流净额', value: '512.36', unit: '亿元', kind: 'reported', source: 'prov-001', formula: null },
    pe_ttm: { label: 'PE（TTM）', value: '21.4', unit: '×', kind: 'reported', source: 'prov-002', formula: '收盘价 / TTM EPS' },
    pe_pct_10y: { label: 'PE 十年分位', value: '38.2', unit: '%', kind: 'derived', source: 'prov-003', formula: '当前 PE 在近十年样本中的分位' }
  };

  const OUTLINE = [
    { id: 'doc-summary', label: '核心结论' },
    { id: 'doc-data', label: '关键数据' },
    { id: 'doc-analysis', label: '财务与经营分析' },
    { id: 'doc-valuation', label: '估值' },
    { id: 'doc-risk', label: '风险提示' },
    { id: 'doc-sources', label: '来源与免责声明' }
  ];

  function citeBtn(n, src) {
    return '<button type="button" class="cite" data-source="' + src + '" data-cite-n="' + n + '" title="查看来源">' + n + '</button>';
  }

  function fact(key, value) {
    const f = FACTS[key];
    return '<span class="fact" data-fact="' + key + '" tabindex="0" role="button" title="fact：' + UI.esc(f.label) + '">' + value + '</span>';
  }

  function approval() {
    return DB.approvalForPlan(DB.report.planId) || null;
  }

  function isApproved() {
    const apr = approval();
    return !!(apr && apr.status === 'approved');
  }

  function reviewStripHtml() {
    const apr = approval();
    const revising = DB.report.status === 'revising' || (apr && apr.status === 'rejected');
    if (isApproved()) {
      return '<div class="review-strip done" id="review-strip">' + UI.icon('checkCircle') +
        '<span><strong>审批已通过</strong> · ' + UI.esc(apr.decidedBy) + ' · ' + UI.esc(apr.decidedAt) + '，终稿可导出。</span>' +
        '<div class="actions"><button type="button" class="btn xs" data-export="md">Markdown</button>' +
        '<button type="button" class="btn xs primary" data-export="docx">DOCX</button></div></div>';
    }
    if (revising) {
      return '<div class="review-strip" id="review-strip" style="border-color:var(--amber-line);background:var(--amber-soft);color:var(--amber-ink)">' + UI.icon('refresh') +
        '<span><strong>修订中</strong> · ' + UI.esc((apr && apr.comment) || '等待 agent 重新起草') + ' · 本页只读，导出保持锁定。</span>' +
        '<div class="actions"><button type="button" class="btn xs primary" data-back-to-chat>' + UI.icon('spark') + '回到对话修订</button></div></div>';
    }
    if (apr && apr.status === 'pending') {
      const overdue = apr.overdue ? ' · <strong style="color:var(--red)">已超时</strong>' : '';
      return '<div class="review-strip" id="review-strip">' + UI.icon('clock') +
        '<span>审批待处理 · 截止 ' + UI.esc(apr.dueAt) + ' · 通过后自动续跑渲染' + overdue + '</span>' +
        '<div class="actions"><button type="button" class="btn xs primary" data-open-approval>' + UI.icon('user') + '打开审批</button></div></div>';
    }
    if (apr && apr.status === 'expired') {
      return '<div class="review-strip" id="review-strip" style="border-color:var(--amber-line);background:var(--amber-soft);color:var(--amber-ink)">' + UI.icon('clock') +
        '<span><strong>审批已过期</strong> · 任务仍暂停在审批前，导出保持锁定；请取消任务后重跑，或处理审批记录。</span>' +
        '<div class="actions"><button type="button" class="btn xs" data-open-approval>查看审批</button></div></div>';
    }
    if (apr && (apr.status === 'cancelled')) {
      return '<div class="review-strip" id="review-strip" style="border-color:var(--line-strong);background:var(--panel-soft)">' + UI.icon('stop') +
        '<span><strong>任务已取消</strong> · 本次草稿与来源记录保留，不会生成终稿。</span></div>';
    }
    return '<div class="review-strip" id="review-strip">' + UI.icon('info') +
      '<span>草稿尚未提交审批；通过 submit_report 后由对话发起审批。</span></div>';
  }

  function qaScoreHtml() {
    const warns = DB.qaChecks.filter(function (c) { return c.status === 'warn'; }).length;
    const fails = DB.qaChecks.filter(function (c) { return c.status === 'fail'; }).length;
    const pass = DB.qaChecks.length - warns - fails;
    return '<div class="qa-score" id="qa-score"><span class="big">' + pass + '/' + DB.qaChecks.length + '</span>' +
      '<span class="lbl">submit_report 门禁<br>' + (warns ? '1 项告警 · news 缺口' : '无告警') + '</span><span class="spacer"></span>' +
      '<span class="badge ' + (fails ? 'bad' : warns ? 'wait' : 'ok') + '">' + (fails ? '未通过' : warns ? '带告警' : '通过') + '</span></div>' +
      '<div class="qa-list" id="qa-list">' + DB.qaChecks.map(function (c) {
        const cls = c.status === 'pass' ? 'pass' : c.status === 'warn' ? 'warn' : 'fail';
        const ico = c.status === 'pass' ? 'check' : 'alert';
        return '<div class="qa-item ' + cls + '"><span class="qi-ico">' + UI.icon(ico) + '</span><div>' +
          '<div class="qi-title">' + UI.esc(c.name) + '<span class="chip mono" style="height:18px;font-size:9px">' + UI.esc(c.id) + '</span>' +
          (c.status === 'warn' ? '<span class="badge wait" style="height:18px;font-size:9.5px">warn</span>' : '') + '</div>' +
          '<div class="qi-desc">' + UI.esc(c.desc) + '</div></div></div>';
      }).join('') + '</div>' +
      '<div class="tiny muted" style="margin-top:9px">最近一次 submit_report：2026-11-20 10:54 · ' + UI.esc(DB.report.planId) + '</div>';
  }

  function sourcesHtml() {
    const summary = DB.report.citations.length
      ? '<button type="button" class="cite-mat-summary" data-open-first-source>' +
        UI.icon('shield') + '<span>本报告引用 ' + DB.report.citations.length + ' 条来源（附件 / MCP / 网页）</span></button>'
      : '';
    return summary + DB.report.citations.map(function (c) {
      const s = DB.getSource(c.sourceId);
      if (!s) return '';
      const meta = s.type === 'data'
        ? '<span class="mono">' + UI.esc(s.tool) + '</span><span>as-of ' + UI.esc(s.asOf) + '</span>'
        : s.type === 'document'
          ? '<span>' + UI.esc(s.publisher) + '</span><span>' + UI.esc(s.publishedAt) + '</span>'
          : '<span>IR 网页</span><span>' + UI.esc(s.fetchedAt.slice(0, 10)) + '</span>';
      return '<div class="cite-item" data-source="' + s.id + '" role="button" tabindex="0">' +
        '<div class="ci-head"><span class="ci-n">' + c.n + '</span>' +
        '<span class="ci-title">' + UI.esc(s.title) + '</span><span class="ci-side">' + UI.icon('external') + '</span></div>' +
        '<div class="ci-meta">' + meta + '<span>' + UI.esc(c.locator) + '</span></div>' +
        '<div class="ci-quote">' + UI.esc(s.snippet) + '</div></div>';
    }).join('');
  }

  function chartsHtml() {
    return '<div class="chart-card"><div class="ch-head"><span class="ch-title">单季营业总收入（亿元）</span><span class="ch-meta">近 5 个季度</span></div>' +
      UI.lineChart([369.2, 388.4, 415.6, 442.1, 451.9], { stroke: '#1f7259', h: 88 }) +
      '<div class="chart-axis"><span>Q3\'24</span><span>Q4\'24</span><span>Q1\'25</span><span>Q2\'25</span><span>Q3\'25</span></div>' +
      '<div class="tiny muted" style="margin-top:5px">来源 ' + citeBtn(1, 'prov-001') + ' · EOD</div></div>' +
      '<div class="chart-card"><div class="ch-head"><span class="ch-title">销售毛利率（%）</span><span class="ch-meta">近 5 个季度</span></div>' +
      UI.lineChart([91.62, 91.88, 91.71, 91.55, 91.48], { stroke: '#9c6c1d', h: 88 }) +
      '<div class="chart-axis"><span>Q3\'24</span><span>Q4\'24</span><span>Q1\'25</span><span>Q2\'25</span><span>Q3\'25</span></div>' +
      '<div class="tiny muted" style="margin-top:5px">来源 ' + citeBtn(1, 'prov-001') + ' · 同比 -0.32pct</div></div>' +
      '<div class="tiny muted">图表由确定性渲染生成，数字与 facts 白名单 tie-out；本页只读，修订会生成新的版本与图表产物。</div>';
  }

  function historyHtml() {
    const versions = DB.report.versions.map(function (v) {
      return '<div class="record-item"><div class="rt">' + UI.esc(v.v) + (v.current ? '<span class="badge ok" style="height:18px;font-size:9.5px">当前</span>' : '') +
        '<span class="spacer" style="flex:1"></span><span class="tiny" style="color:var(--faint)">' + UI.esc(v.at.slice(11)) + '</span></div>' +
        '<div class="rd">' + UI.esc(v.author) + '</div><div class="comment">' + UI.esc(v.note) + '</div></div>';
    }).join('');
    const trail = DB.report.trail.map(function (t) {
      return '<div class="record-item"><div class="rt">' + UI.esc(t.action) + '<span class="spacer" style="flex:1"></span>' +
        '<span class="tiny" style="color:var(--faint)">' + UI.esc(t.at.slice(11)) + '</span></div>' +
        '<div class="rd">' + UI.esc(t.actor) + '</div><div class="comment">' + UI.esc(t.comment) + '</div></div>';
    }).join('');
    return '<div class="msec-title" style="margin-bottom:6px">' + UI.icon('layers') + '版本</div>' +
      '<div class="record-list">' + versions + '</div>' +
      '<div class="msec-title" style="margin:14px 0 6px">' + UI.icon('clock') + '审核记录</div>' +
      '<div class="record-list">' + trail + '</div>' +
      '<button type="button" class="btn sm subtle" style="width:100%;margin-top:10px" data-open-versions>' + UI.icon('eye') + '查看版本历史</button>';
  }

  function docHtml() {
    const srcList = DB.report.citations.map(function (c) {
      const s = DB.getSource(c.sourceId);
      if (!s) return '';
      return '<li><span class="n">[' + c.n + ']</span><span>' + UI.esc(s.title) + ' · ' + UI.esc(c.locator) + '</span></li>';
    }).join('');

    return '<div class="doc-kicker">个股点评 · 公司研究</div>' +
      '<h1>' + UI.esc(DB.report.title) + '</h1>' +
      '<div class="doc-meta-line"><span class="chip mono">' + UI.esc(DB.report.ticker) + '</span>' +
      '<span class="strong">' + UI.esc(DB.report.name) + '</span><span>as-of ' + UI.esc(DB.report.asOf) + '</span>' +
      '<span>reported · EOD</span><span class="spacer"></span>' +
      '<span>' + UI.esc(DB.report.type) + '</span><span>' + UI.esc(DB.report.versions[0].v) + ' · 只读</span>' +
      UI.posture(DB.report.posture) + '</div>' +

      '<section class="doc-section" id="doc-summary"><h2><span class="n">01</span>核心结论</h2>' +
      '<p>公司 2025 年前三季度实现营业总收入 ' + fact('revenue_2025q3', '1,231.23 亿元') + citeBtn(1, 'prov-001') +
      '，同比 <strong>+16.9%</strong>；归母净利润 ' + fact('profit_2025q3', '608.28 亿元') + citeBtn(1, 'prov-001') +
      '，同比 <strong>+15.0%</strong>。收入与利润保持双位数增长，增速较上半年温和放缓，报表质量整体稳健。</p>' +
      '<ul>' +
      '<li><span class="doc-bullet-lead">增长韧性：</span>单季收入环比延续扩张，直营渠道占比提升至历史高位；毛利率 ' +
      fact('gross_margin', '91.48%') + citeBtn(1, 'prov-001') + '，同比仅回落 0.32pct，仍处历史高位。</li>' +
      '<li><span class="doc-bullet-lead">预收款：</span>合同负债 ' + fact('contract_liab', '121.63 亿元') + citeBtn(3, 'prov-005') +
      '，较年初下降 8.4%；结合附注判断更偏确认节奏，需跟踪 Q4 回款。</li>' +
      '<li><span class="doc-bullet-lead">估值：</span>PE(TTM) ' + fact('pe_ttm', '21.4×') + citeBtn(2, 'prov-002') +
      '，位于近十年 ' + fact('pe_pct_10y', '38.2%') + citeBtn(5, 'prov-003') + ' 分位；分位为快照回溯，不适用于回测通道。</li>' +
      '</ul>' +
      '<div class="doc-assume">新闻证据缺口：news 端点返回 405，本文不含任何新闻事实；缺口已写入 envelope.warnings 与报告元数据。</div>' +
      '</section>' +

      '<section class="doc-section" id="doc-data"><h2><span class="n">02</span>关键数据</h2>' +
      '<table class="doc-table"><thead><tr><th>指标</th><th class="num">2025Q1–Q3</th><th class="num">2024Q1–Q3</th><th class="num">同比</th></tr></thead><tbody>' +
      '<tr><td>营业总收入（亿元）</td><td class="num">' + fact('revenue_2025q3', '1,231.23') + citeBtn(1, 'prov-001') + '</td><td class="num">1,053.16</td><td class="num">+16.9%</td></tr>' +
      '<tr><td>归母净利润（亿元）</td><td class="num">' + fact('profit_2025q3', '608.28') + citeBtn(1, 'prov-001') + '</td><td class="num">528.95</td><td class="num">+15.0%</td></tr>' +
      '<tr><td>销售毛利率</td><td class="num">' + fact('gross_margin', '91.48%') + citeBtn(1, 'prov-001') + '</td><td class="num">91.80%</td><td class="num">-0.32pct</td></tr>' +
      '<tr><td>合同负债（亿元）</td><td class="num">' + fact('contract_liab', '121.63') + citeBtn(3, 'prov-005') + '</td><td class="num">132.76</td><td class="num">-8.4%</td></tr>' +
      '<tr><td>PE（TTM）</td><td class="num">' + fact('pe_ttm', '21.4×') + citeBtn(2, 'prov-002') + '</td><td class="num">—</td><td class="num">—</td></tr>' +
      '</tbody></table>' +
      '<p class="tiny muted" style="font-family:var(--sans);margin-top:8px">数据口径：合并报表，人民币；同比为报告期口径。所有正文数字均来自 facts 白名单并通过 tie-out。</p>' +
      '</section>' +

      '<section class="doc-section" id="doc-analysis"><h2><span class="n">03</span>财务与经营分析</h2>' +
      '<h3>收入与利润：增速放缓但未见趋势恶化</h3>' +
      '<p>前三季度收入增速较上半年回落，主要受基数与投放节奏影响；单季环比仍在扩张，渠道结构继续向直营倾斜。' +
      '毛利率同比小幅回落，费用率保持平稳，净利率同比基本持平，盈利质量未见明显弱化。</p>' +
      '<h3>合同负债：更偏确认节奏</h3>' +
      '<p>合同负债余额较年初下降 8.4%，附注显示本期减少主要系年初预收订单陆续发货并确认收入' + citeBtn(9, 'prov-007') +
      '。结合收现节奏，当前更像是确认节奏变化，而非渠道压力的强信号；Q4 回款与来年配额政策是核心跟踪点。' + citeBtn(3, 'prov-005') + '</p>' +
      '<h3>现金流与回款</h3>' +
      '<p>经营活动现金流净额 ' + fact('operating_cash', '512.36 亿元') + citeBtn(1, 'prov-001') +
      '，收现比略低于 1。若 Q4 收现比继续走弱且合同负债同步下行，则需要上调渠道压力权重。</p>' +
      '</section>' +

      '<section class="doc-section" id="doc-valuation"><h2><span class="n">04</span>估值：分位适中，但非 PIT 序列</h2>' +
      '<p>按 ' + UI.esc(DB.report.asOf) + ' 收盘价计算，PE(TTM) ' + fact('pe_ttm', '21.4×') + citeBtn(2, 'prov-002') +
      '，对应近十年 ' + fact('pe_pct_10y', '38.2%') + citeBtn(5, 'prov-003') +
      ' 分位；PB 约 7.6×，处于 46.7% 分位。估值不算极端，但缺少 PIT 序列，只能用于研究讨论。</p>' +
      '<div class="doc-assume">估值分位由当前快照回溯计算（pit_quality = snapshot_only）。回测通道会被 pit_gate 阻断，不得引用本段结论作为策略输入。</div>' +
      '</section>' +

      '<section class="doc-section" id="doc-risk"><h2><span class="n">05</span>风险提示</h2>' +
      '<ul><li>批价与渠道库存超预期波动，可能影响 Q4 回款与来年配额节奏。</li>' +
      '<li>宏观消费需求走弱，导致高端白酒动销与价格体系承压。</li>' +
      '<li>新闻与舆情证据不可用（news 405），事件驱动的判断需人工补充。</li>' +
      '<li>估值分位为快照回溯，不能替代 PIT 验证；据此构建的策略结论不成立。</li></ul>' +
      '</section>' +

      '<section class="doc-section" id="doc-sources"><h2><span class="n">06</span>来源与免责声明</h2>' +
      '<ul class="doc-source-list">' + srcList + '</ul>' +
      '<div class="doc-disclaimer">本报告由 AlphaStation 基于同花顺 fuyao 数据网关与 financekb 知识库生成，所有数字与结论均绑定来源与 provenance 记录。' +
      '报告仅供内部研究参考，不构成任何投资建议。数据截面 as-of ' + UI.esc(DB.report.asOf) + '；news 证据不可用。' +
      '本页为只读审阅；任何修订由对话触发重新起草、submit_report 与人工审核。</div>' +
      '</section>';
  }

  function render() {
    const apr = approval();
    const approved = isApproved();
    const exportDisabled = !approved;
    const latest = DB.report.versions[0].v;
    const revising = DB.report.status === 'revising' || (apr && apr.status === 'rejected');

    const statusBadge = approved ? '<span class="badge ok">已通过</span>'
      : revising ? '<span class="badge wait">修订中</span>'
        : apr && apr.status === 'pending' ? '<span class="badge wait">待审批</span>'
          : apr && apr.status === 'expired' ? '<span class="badge bad">已过期</span>'
            : apr && apr.status === 'cancelled' ? '<span class="badge idle">已取消</span>'
              : '<span class="badge idle">草稿</span>';

    const exportBtns = '<button type="button" class="btn" data-export="md" ' + (exportDisabled ? 'disabled title="审批通过后解锁导出"' : '') + '>' + UI.icon('download') + 'Markdown</button>' +
      '<button type="button" class="btn primary" data-export="docx" ' + (exportDisabled ? 'disabled title="审批通过后解锁导出"' : '') + '>' + UI.icon('download') + 'DOCX</button>';

    return '<div class="page">' +
      '<div class="page-head">' +
      '<div><a class="text-btn" href="#/drafts" style="margin-bottom:10px">' + UI.icon('arrowLeft') + '草稿中心</a>' +
      '<div class="eyebrow">' + UI.icon('doc') + '草稿审阅（只读） · <span class="mono">' + UI.esc(DB.report.planId) + '</span></div>' +
      '<h1 style="max-width:60rem">' + UI.esc(DB.report.name) + ' · 2025 年三季报点评</h1>' +
      '<div class="head-sub">' + UI.posture(DB.report.posture) +
      '<span class="chip mono">' + UI.esc(DB.report.ticker) + '</span>' +
      '<span>as-of ' + UI.esc(DB.report.asOf) + '</span><span>·</span><span>' + UI.esc(latest) + (approved ? ' 终稿' : revising ? ' · 修订中' : ' 草稿') + '</span>' +
      '<a class="text-btn" href="#/plans/' + UI.esc(DB.report.planId) + '" style="margin-left:4px">任务 ' + UI.esc(DB.report.planId.slice(-6)) + UI.icon('arrowUpRight') + '</a>' +
      '</div></div>' +
      '<div class="page-actions">' +
      '<button type="button" class="btn" data-open-versions>' + UI.icon('clock') + '版本历史</button>' +
      exportBtns +
      (apr && (apr.status === 'pending' || apr.status === 'expired') ? '<button type="button" class="btn" data-open-approval style="border-color:var(--amber-line);color:var(--amber-ink)">' + UI.icon('user') + '审批</button>' : '') +
      '</div></div>' +

      '<div class="report-layout">' +
      '<aside class="card outline-card"><div class="outline-title">目录</div><div class="outline-nav" id="outline-nav">' +
      OUTLINE.map(function (o, i) {
        return '<button type="button" data-goto-section="' + o.id + '" class="' + (i === 0 ? 'active' : '') + '"><span class="n">0' + (i + 1) + '</span>' + o.label + '</button>';
      }).join('') + '</div>' +
      '<div class="outline-foot"><div><div class="k">审核状态</div><div class="v">' + statusBadge +
      '</div></div><div><div class="k">审批人</div><div class="v">' + UI.esc(apr ? apr.assignee : '张思杰') + '</div></div>' +
      '<div><div class="k">数据缺口</div><div class="v"><span class="badge wait">news 405</span></div></div></div></aside>' +

      '<div class="report-main">' +
      reviewStripHtml() +
      '<div class="report-paper" id="report-paper">' +
      '<div class="doc-toolbar">' +
      '<span class="doc-mode">' + UI.icon('lock') + '只读审阅 · 正文由 report-builder 生成，修订在对话中完成</span>' +
      '<div class="right">' +
      '<button type="button" class="btn xs" data-open-versions>' + UI.icon('clock') + '版本</button>' +
      '<button type="button" class="btn xs primary" data-back-to-chat>' + UI.icon('spark') + '回到对话修订</button></div>' +
      '</div>' +
      '<article class="report-doc" id="report-doc" aria-label="草稿正文">' + docHtml() + '</article>' +
      '</div></div>' +

      '<aside class="report-side">' +
      '<section class="card side-tabs-card side-card">' +
      '<div class="side-tabs" role="tablist" aria-label="草稿侧栏">' +
      '<button type="button" role="tab" data-report-tab="qa" aria-selected="true">门禁<span class="cnt">' + DB.qaChecks.length + '</span></button>' +
      '<button type="button" role="tab" data-report-tab="sources" aria-selected="false">来源<span class="cnt">' + DB.report.citations.length + '</span></button>' +
      '<button type="button" role="tab" data-report-tab="charts" aria-selected="false">图表<span class="cnt">2</span></button>' +
      '<button type="button" role="tab" data-report-tab="history" aria-selected="false">历史<span class="cnt">' + DB.report.versions.length + '</span></button>' +
      '</div>' +
      '<div class="side-panel-body" id="report-side-body">' + qaScoreHtml() + '</div>' +
      '</section>' +
      '<section class="card card-pad"><div class="section-heading" style="gap:8px"><div class="card-title">' + UI.icon('download') + '导出与交付</div>' +
      (approved ? '<span class="badge ok">已解锁</span>' : '<span class="badge wait">已锁定</span>') + '</div>' +
      '<div class="stack-8" style="margin-top:11px">' +
      '<div class="between" style="border:1px solid var(--line-soft);border-radius:8px;padding:9px 10px"><div class="row" style="gap:8px">' + UI.icon('doc') +
      '<div><div style="font-size:11.5px;font-weight:650">report_final.md</div><div class="tiny muted">Markdown · ' + (approved ? '14 KB' : '审批通过后生成') + '</div></div></div>' +
      '<button type="button" class="btn xs" data-export="md" ' + (exportDisabled ? 'disabled' : '') + '>下载</button></div>' +
      '<div class="between" style="border:1px solid var(--line-soft);border-radius:8px;padding:9px 10px"><div class="row" style="gap:8px">' + UI.icon('file') +
      '<div><div style="font-size:11.5px;font-weight:650">report_final.docx</div><div class="tiny muted">DOCX · ' + (approved ? '模板渲染 · 186 KB' : '审批通过后生成') + '</div></div></div>' +
      '<button type="button" class="btn xs" data-export="docx" ' + (exportDisabled ? 'disabled' : '') + '>下载</button></div>' +
      '</div>' +
      '<div class="notice amber" style="margin-top:11px;padding:8px 10px">' + UI.icon('lock') +
      '<div class="tiny">' + (approved ? '审批已通过，终稿可取。' : '审批通过前导出接口返回 409；草稿仅审核人可见。') + '</div></div>' +
      '</section>' +
      '</aside></div></div>';
  }

  function openFact(key) {
    const f = FACTS[key];
    if (!f) return;
    const src = DB.getSource(f.source);
    UI.modal({
      title: 'Fact · ' + f.label,
      subtitle: '正文数字只能来自 facts 白名单；本页只读，修订由对话重新起草。',
      body: '<div class="stack-16">' +
        '<div class="kv-grid">' +
        '<div><div class="k">值</div><div class="v">' + UI.esc(f.value) + ' ' + UI.esc(f.unit) + '</div></div>' +
        '<div><div class="k">类型</div><div class="v">' + UI.esc(f.kind) + '</div></div>' +
        '<div><div class="k">source_ref</div><div class="v">' + UI.esc(f.source) + '</div></div>' +
        '<div><div class="k">formula</div><div class="v">' + UI.esc(f.formula || '—') + '</div></div>' +
        '</div>' +
        '<div class="msec"><div class="msec-title">' + UI.icon('database') + '来源摘要</div>' +
        (src ? '<div class="quote-block" style="margin-top:8px">' + UI.esc(src.snippet) + '</div>' : '') + '</div>' +
        '<div class="notice">' + UI.icon('shield') + '<div>Fact 与正文分离；审阅页不提供编辑。修订会由 agent 重新起草并重新通过 submit_report。</div></div>' +
        '</div>',
      actions: [
        { label: '关闭', cls: 'ghost' },
        { label: '查看来源', cls: 'primary', onClick: function () { setTimeout(function () { UI.openSource(f.source); }, 60); } }
      ]
    });
  }

  function openVersions() {
    UI.modal({
      title: '版本历史',
      subtitle: DB.report.title,
      wide: true,
      body: '<div class="notice violet" style="margin-bottom:11px">' + UI.icon('lock') +
        '<div>版本历史只读；修订通过对话生成新的 draft artifact，不覆盖历史版本，也不提供「恢复此版本」。</div></div>' +
        '<div class="record-list">' + DB.report.versions.map(function (v) {
          return '<div class="record-item"><div class="rt">' + UI.esc(v.v) + (v.current ? '<span class="badge ok" style="height:18px;font-size:9.5px">当前</span>' : '') +
            '<span class="spacer" style="flex:1"></span><span class="tiny" style="color:var(--faint)">' + UI.esc(v.at) + '</span></div>' +
            '<div class="rd">' + UI.esc(v.author) + '</div><div class="comment">' + UI.esc(v.note) + '</div>' +
            '</div>';
        }).join('') + '</div>',
      actions: [{ label: '关闭', cls: 'ghost' }]
    });
  }

  function mount(view) {
    const root = view.querySelector('.page');
    if (!root) return;
    function tabBody(key) {
      if (key === 'sources') return sourcesHtml();
      if (key === 'charts') return chartsHtml();
      if (key === 'history') return historyHtml();
      return qaScoreHtml();
    }

    function exportReport(fmt) {
      const apr = approval();
      if (!apr || apr.status !== 'approved') {
        UI.toast('导出已锁定：终稿需审批通过', 'warn');
        return;
      }
      if (fmt === 'md') {
        const text = root.querySelector('#report-doc').innerText;
        const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = '600519_2025Q3_comment.md';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        UI.toast('Markdown 已导出（原型直接生成文本）');
      } else {
        UI.toast('DOCX 已由模板渲染任务生成（原型模拟下载）');
      }
    }

    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-open-first-source]')) {
        const first = DB.report.citations[0];
        if (first) UI.openSource(first.sourceId);
        return;
      }
      const src = e.target.closest('[data-source]');
      if (src) { UI.openSource(src.getAttribute('data-source')); return; }
      const f = e.target.closest('[data-fact]');
      if (f) { openFact(f.getAttribute('data-fact')); return; }
      const outline = e.target.closest('[data-goto-section]');
      if (outline) {
        const id = outline.getAttribute('data-goto-section');
        const sec = document.getElementById(id);
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        root.querySelectorAll('[data-goto-section]').forEach(function (b) { b.classList.toggle('active', b === outline); });
        return;
      }
      const tab = e.target.closest('[data-report-tab]');
      if (tab) {
        const key = tab.getAttribute('data-report-tab');
        root.querySelectorAll('[data-report-tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b === tab)); });
        root.querySelector('#report-side-body').innerHTML = tabBody(key);
        return;
      }
      if (e.target.closest('[data-open-approval]')) {
        const apr = approval();
        location.hash = '#/approvals?focus=' + (apr ? apr.id : 'apr-001');
        return;
      }
      if (e.target.closest('[data-open-versions]')) { openVersions(); return; }
      if (e.target.closest('[data-back-to-chat]')) {
        const ws = DB.workspaces.find(function (w) {
          return w.tickers.some(function (t) { return t.code === DB.report.ticker; });
        });
        location.hash = '#/workspace/' + (ws ? ws.id : 'ws-moutai');
        return;
      }
      const exp = e.target.closest('[data-export]');
      if (exp) { exportReport(exp.getAttribute('data-export')); return; }
      const citeItem = e.target.closest('.cite-item[data-source]');
      if (citeItem) { UI.openSource(citeItem.getAttribute('data-source')); }
    });

    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      const factEl = e.target.closest('[data-fact]');
      if (factEl) {
        e.preventDefault();
        openFact(factEl.getAttribute('data-fact'));
        return;
      }
      const item = e.target.closest('.cite-item[data-source]');
      if (item) UI.openSource(item.getAttribute('data-source'));
    });
  }

  return { render: render, mount: mount };
})();
