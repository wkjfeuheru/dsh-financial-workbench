window.Pages = window.Pages || {};

/* ============================================================ Plan 状态展示（状态机：draft→planned→running⇄waiting→succeeded/failed/cancelled） */

(function () {
  const PLAN_STATE = {
    queued: { key: 'planned', label: '已排期', tone: 'idle' },
    running: { key: 'running', label: '执行中', tone: 'run' },
    waiting_approval: { key: 'waiting', label: '等待审批', tone: 'wait' },
    succeeded: { key: 'succeeded', label: '已完成', tone: 'ok' },
    failed: { key: 'failed', label: '失败', tone: 'bad' },
    cancelled: { key: 'cancelled', label: '已取消', tone: 'idle' }
  };

  function taskState(task) {
    if (task.status === 'pending') return { key: 'PENDING', label: '未开始', tone: 'idle' };
    if (task.status === 'ready') return { key: 'READY', label: '就绪', tone: 'run' };
    if (task.status === 'running') return task.attempt > 1
      ? { key: 'RETRYING', label: '重试中 · attempt ' + task.attempt, tone: 'run' }
      : { key: 'RUNNING', label: '执行中', tone: 'run' };
    if (task.status === 'waiting') return { key: 'WAITING', label: '等待审批', tone: 'wait' };
    if (task.status === 'skipped') return { key: 'CANCELLED', label: '已取消', tone: 'idle' };
    if (task.status === 'failed') return { key: 'FAILED', label: '失败', tone: 'bad' };
    return { key: 'SUCCEEDED', label: '已完成', tone: 'ok' };
  }

  function planState(status) {
    return PLAN_STATE[status] || { key: status, label: status, tone: 'idle' };
  }

  function planBadge(plan) {
    const st = planState(plan.status);
    return '<span class="badge ' + st.tone + '"><i class="d"></i>' + UI.esc(st.label) + '</span>';
  }

  function progressOf(plan) {
    const done = plan.tasks.filter(function (t) { return t.status === 'succeeded'; }).length;
    return done + '/' + plan.tasks.length;
  }

  window.PlanView = { planState: planState, planBadge: planBadge, taskState: taskState, progressOf: progressOf };
})();

/* ============================================================ 任务中心：左列表 + 右三 Tab */

(function () {
  const FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'running', label: '执行中' },
    { key: 'queued', label: '已排期' },
    { key: 'waiting_approval', label: '等待审批' },
    { key: 'succeeded', label: '已完成' },
    { key: 'failed', label: '失败' },
    { key: 'cancelled', label: '已取消' }
  ];

  const NODE_ICON = { tool: 'wrench', agent: 'spark', gate: 'shield', job: 'cpu', approval: 'user' };

  const TRACE_STAGE = {
    collect: { name: '数据获取', done: '已获取标的财务与行情数据（经数据网关）', run: '正在获取财务与行情数据…' },
    analyze: { name: '分析计算', done: '已完成财务分析与 claims', run: '正在计算盈利能力与估值指标…' },
    draft: { name: '撰写草稿', done: '已生成结构化点评草稿', run: '正在按 report_comment 起草…' },
    qc: { name: '质量门禁', done: 'submit_report 门禁已通过', run: '正在校验数字一致性与引用覆盖…' },
    approval: { name: '人工审批', done: '审批已通过，渲染已解锁', run: '等待人工审批…' },
    render: { name: '渲染导出', done: '已渲染 Markdown / DOCX', run: '正在渲染终稿…' }
  };

  let live = null;

  function countOf(key) {
    if (key === 'all') return DB.plans.length;
    return DB.plans.filter(function (r) { return r.status === key; }).length;
  }

  function filtered(key, q) {
    return DB.plans.filter(function (r) {
      if (key !== 'all' && r.status !== key) return false;
      if (!q) return true;
      const s = (r.title + ' ' + r.name + ' ' + r.ticker + ' ' + r.id).toLowerCase();
      return s.indexOf(q) >= 0;
    });
  }

  function cancelPlanState(plan) {
    plan.status = 'cancelled';
    plan.posture = '—';
    plan.duration = '已取消';
    plan.tasks.forEach(function (t) {
      if (t.status === 'pending' || t.status === 'ready' || t.status === 'running' || t.status === 'waiting') t.status = 'skipped';
    });
    const apr = DB.approvalForPlan(plan.id);
    if (apr && (apr.status === 'pending' || apr.status === 'expired')) {
      apr.status = 'cancelled';
      apr.comment = '任务已由用户取消，审批自动置为 cancelled。';
      apr.decidedAt = '刚刚';
    }
    plan.events.push({ seq: plan.events.length + 1, type: 'plan.cancelled', text: 'plan 已被取消，未开始 Task 置为 CANCELLED', tone: 'idle', time: '刚刚' });
    DB.refreshApprovalBadge();
  }

  function confirmCancel(plan) {
    UI.confirm({
      title: '取消任务',
      message: '取消「' + UI.esc(plan.name) + ' · ' + UI.esc(plan.title) + '」？尚未开始的 Task 将不再执行。',
      confirmText: '确认取消', danger: true,
      onConfirm: function () {
        cancelPlanState(plan);
        UI.toast('任务已取消');
        window.rerender();
      }
    });
  }

  function durationSecs(d) {
    if (!d || d === '—') return 0;
    let s = 0;
    const m = d.match(/(\d+)\s*m/);
    const sec = d.match(/(\d+)\s*s/);
    if (m) s += parseInt(m[1], 10) * 60;
    if (sec) s += parseInt(sec[1], 10);
    return s;
  }

  function addClock(clock, secs) {
    const parts = String(clock || '09:00:00').split(':').map(function (n) { return parseInt(n, 10) || 0; });
    let t = parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0) + secs;
    t = ((t % 86400) + 86400) % 86400;
    const hh = String(Math.floor(t / 3600)).padStart(2, '0');
    const mm = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
    return hh + ':' + mm;
  }

  function findArtifact(plan, key) {
    return plan.artifacts.find(function (a) { return a.key === key; });
  }

  function fileCount() {
    return DB.files.reduce(function (n, g) { return n + g.files.length; }, 0);
  }

  /* ---------- list ---------- */

  function listItemHtml(r, selectedId) {
    const apr = DB.approvalForPlan(r.id);
    return '<button type="button" class="tc-item' + (r.id === selectedId ? ' active' : '') + '" data-select-plan="' + r.id + '">' +
      '<div class="tc-item-top"><span class="tc-item-title">' + UI.esc(r.name) + ' · ' + UI.esc(r.title) + '</span>' +
      PlanView.planBadge(r) + '</div>' +
      '<div class="tc-item-meta"><span class="mono">' + UI.esc(r.ticker) + '</span>' +
      '<span>进度 ' + PlanView.progressOf(r) + '</span>' +
      '<span>' + UI.esc(r.cost) + '</span>' +
      (apr && apr.status === 'pending' ? '<span class="badge wait" style="height:16px;font-size:9px">待审批</span>' : '') +
      '</div></button>';
  }

  /* ---------- DAG / task / trace ---------- */

  function dagHtml(plan, selectedTaskId) {
    return '<div class="tc-dag" role="list">' + plan.tasks.map(function (t) {
      const st = PlanView.taskState(t);
      return '<button type="button" class="tc-dag-node ' + t.status + (t.id === selectedTaskId ? ' selected' : '') + '" data-select-task="' + t.id + '">' +
        '<span class="step-node ' + t.type + ' ' + t.status + '">' + UI.icon(NODE_ICON[t.type] || 'wrench') + '</span>' +
        '<span class="tc-dag-label">' + UI.esc(TRACE_STAGE[t.id] ? TRACE_STAGE[t.id].name : t.name) + '</span>' +
        '<span class="badge ' + st.tone + '" style="height:16px;font-size:9px">' + UI.esc(st.key) + '</span></button>';
    }).join('<span class="tc-dag-arrow" aria-hidden="true">→</span>') + '</div>' +
      '<p class="tiny muted" style="margin-top:10px">' + plan.tasks.filter(function (t) { return t.status === 'succeeded'; }).length +
      '/' + plan.tasks.length + ' Task 完成 · 点击节点查看任务详情 · 类型 agent / tool / job / approval / gate</p>';
  }

  function gateHtml(gate) {
    if (!gate) return '';
    const fail = gate.status === 'failed';
    return '<div class="step-gate ' + (fail ? 'fail' : '') + '">' +
      '<div class="gate-head">' + UI.icon(fail ? 'x' : 'shield') + '门禁 · ' + UI.esc(gate.name) + ' · ' + (fail ? '未通过' : '通过') + '</div>' +
      '<ul class="checks">' + gate.checks.map(function (c) {
        return '<li class="' + (c.ok ? '' : 'warn') + '">' + UI.icon(c.ok ? 'check' : 'alert', c.ok ? '' : 'bad') + '<span>' + UI.esc(c.text) + '</span></li>';
      }).join('') + '</ul></div>';
  }

  function outputsHtml(task, plan) {
    if (!task.outputs || !task.outputs.length) return '';
    return '<div class="step-outputs"><span class="tiny muted" style="margin-right:2px">产物</span>' +
      task.outputs.map(function (k) {
        const art = plan.artifacts.find(function (a) { return a.key === k; });
        if (!art) return '';
        return '<button type="button" class="artifact-chip" data-artifact="' + k + '">' + UI.icon('file') + UI.esc(art.name) + '</button>';
      }).join('') + '</div>';
  }

  function taskCardHtml(task, plan) {
    const state = PlanView.taskState(task);
    const cardCls = task.status === 'running' ? 'running' : task.status === 'failed' ? 'failed' : '';
    const apr = DB.approvalForPlan(plan.id);
    const meta = [];
    meta.push('<span class="chip" style="height:19px;font-size:10px">' + UI.esc(task.actor || '—') + '</span>');
    if (task.model) meta.push('<span class="chip tier-' + task.model + ' tier" style="height:19px;font-size:10px">' + UI.esc(task.model) + '</span>');
    if (task.duration && task.duration !== '—') meta.push('<span>' + UI.esc(task.duration) + '</span>');
    if (task.attempt > 1) meta.push('<span>重试 ' + (task.attempt - 1) + ' 次 · attempt ' + task.attempt + '</span>');
    if (task.thread) meta.push('<span class="mono">' + UI.esc(task.thread) + '</span>');
    if (task.cost && task.cost !== '—') meta.push('<span class="mono">' + UI.esc(task.cost) + ' · ' + UI.esc(task.tokens) + '</span>');
    const portHtml = task.port
      ? '<div class="step-outputs"><span class="tiny muted" style="margin-right:2px">产物端口</span>' +
        '<span class="chip mono" style="height:19px;font-size:10px">' + UI.icon('archive') + UI.esc(task.port) + '</span></div>'
      : '';
    let approvalActions = '';
    if (task.id === 'approval' && task.status === 'waiting') {
      approvalActions = (apr && apr.status === 'pending')
        ? '<div class="row wrap" style="margin-top:10px"><button type="button" class="btn sm primary" data-open-approval="' + apr.id + '">' + UI.icon('user') + '前往审批</button>' +
          '<span class="tiny muted">指派 ' + UI.esc(apr.assignee) + ' · 截止 ' + UI.esc(apr.dueAt) + '</span></div>'
        : '<div class="tiny muted" style="margin-top:10px">' + UI.icon('lock') + ' 审批未通过，不会调用 render_report。</div>';
    }
    return '<div class="step-card ' + cardCls + '">' +
      '<div class="step-head"><span class="step-name">' + UI.esc(task.name) + '</span>' +
      '<span class="step-id">' + UI.esc(task.id) + '</span>' + UI.stepType(task.type) +
      '<span class="badge ' + state.tone + '"><i class="d"></i>' + UI.esc(state.key) + '</span></div>' +
      '<div class="step-sub">' + meta.join('<span class="sep">·</span>') + '</div>' +
      '<div class="tiny muted" style="margin-top:5px">' + UI.esc(task.desc) + '</div>' +
      (task.status === 'running' ? '<div class="turn-usage" style="margin-top:7px">' + UI.icon('refresh', 'spin') + '<span>正在调用网关工具…事件会实时写入 turn_events</span></div>' : '') +
      gateHtml(task.gate) +
      (task.attemptNote ? '<div class="attempt-note">' + UI.icon('refresh') + '<span>' + UI.esc(task.attemptNote) + '</span></div>' : '') +
      (task.error ? '<div class="notice red" style="margin-top:9px;padding:8px 10px">' + UI.icon('alert') + '<div>' + UI.esc(task.error) + '</div></div>' : '') +
      (task.decidedBy ? '<div class="tiny muted" style="margin-top:7px">' + UI.icon('checkCircle') + ' ' + UI.esc(task.decidedBy) + ' 于 ' + UI.esc(task.decidedAt) + ' 通过</div>' : '') +
      outputsHtml(task, plan) + portHtml + approvalActions +
      '</div>';
  }

  function eventsHtml(plan) {
    return '<div class="event-card" style="margin-top:12px"><div class="card-head"><div class="card-title">' + UI.icon('list') + '事件流</div>' +
      (plan.status === 'running'
        ? '<span class="live-flag"><span class="pulse-dot"></span>实时更新</span>'
        : '<span class="card-sub">turn_events · seq ' + (plan.events.length ? plan.events[0].seq : 0) + '–' + (plan.events.length ? plan.events[plan.events.length - 1].seq : 0) + '</span>') +
      '</div><div class="event-feed" id="event-feed">' +
      plan.events.map(function (e) {
        return '<div class="event-row tone-' + e.tone + '"><span class="seq">#' + e.seq + '</span><span>' +
          '<span class="ev-type">' + UI.esc(e.type) + '</span><div class="ev-text">' + UI.esc(e.text) + '</div>' +
          '<div class="ev-time">' + UI.esc(e.time) + '</div></span></div>';
      }).join('') +
      '</div></div>';
  }

  function traceHtml(plan) {
    let elapsed = 0;
    const rows = [];
    plan.tasks.forEach(function (t) {
      const stage = TRACE_STAGE[t.id] || { name: t.name, done: t.desc, run: '正在执行…' };
      if (t.status === 'pending') return;
      const clock = addClock(plan.startClock, elapsed);
      if (t.status === 'succeeded') elapsed += durationSecs(t.duration);
      const running = t.status === 'running' || t.status === 'ready';
      const waiting = t.status === 'waiting';
      const failed = t.status === 'failed' || t.status === 'skipped';
      let text = stage.done;
      let tone = 'ok';
      if (running) { text = stage.run; tone = 'run'; }
      else if (waiting) { text = stage.run; tone = 'wait'; }
      else if (failed) { text = t.error || '已取消或失败'; tone = 'bad'; }
      rows.push({ clock: clock, name: stage.name, text: text, tone: tone, running: running });
    });
    const recent = rows.slice(-8);
    if (!recent.length) {
      return '<div class="empty" style="padding:28px 12px"><div class="big">尚无执行轨迹</div><span>任务入队后将按阶段写入时间线。</span></div>';
    }
    return '<div class="tc-trace">' + recent.map(function (r) {
      return '<div class="tc-trace-row tone-' + r.tone + '">' +
        '<span class="tc-trace-time">' + UI.esc(r.clock) + '</span>' +
        '<span class="tc-trace-dot' + (r.running ? ' pulse' : '') + '"></span>' +
        '<span class="tc-trace-body"><strong>' + UI.esc(r.name) + '</strong><span>' + UI.esc(r.text) + '</span></span></div>';
    }).join('') + '</div>' +
      '<p class="tiny muted" style="margin-top:10px">执行轨迹按 Task 阶段折叠展示，不替代事件流中的 seq 日志。</p>';
  }

  function approvalBanner(plan) {
    const apr = DB.approvalForPlan(plan.id);
    if (plan.status === 'failed') {
      return '<div class="notice red">' + UI.icon('alert') + '<div><strong>任务在门禁处终止</strong><span>' + UI.esc(plan.error || '') +
        '</span></div><button type="button" class="btn xs" data-retry-plan="' + plan.id + '">' + UI.icon('refresh') + '修复后重跑</button></div>';
    }
    if (plan.status === 'queued') {
      return '<div class="notice">' + UI.icon('clock') + '<div><strong>等待调度</strong><span>plan 已入队，领取后从 collect Task 开始执行。</span></div>' +
        '<button type="button" class="btn xs" data-cancel-plan="' + plan.id + '">取消</button></div>';
    }
    if (plan.status === 'running') {
      const active = plan.tasks.filter(function (t) { return t.status === 'running'; })[0];
      return '<div class="notice">' + UI.icon('activity') + '<div><strong>任务正在进行</strong><span>' +
        UI.esc(active ? active.name + ' 执行中' : '等待 Task 开始') + '；可安全刷新页面。</span></div>' +
        '<button type="button" class="btn xs" data-cancel-plan="' + plan.id + '">取消</button></div>';
    }
    if (plan.status === 'cancelled') {
      return '<div class="notice">' + UI.icon('stop') + '<div><strong>任务已取消</strong><span>已生成的产物与来源记录保留。</span></div></div>';
    }
    if (apr && apr.status === 'expired') {
      return '<div class="notice amber">' + UI.icon('clock') + '<div><strong>审批已过期 · 任务仍暂停</strong><span>不会调用 render_report。</span></div>' +
        '<button type="button" class="btn xs primary" data-open-approval="' + apr.id + '">查看审批</button></div>';
    }
    if (apr && apr.status === 'pending') {
      return '<div class="notice amber">' + UI.icon('clock') + '<div><strong>等待人工审核</strong><span>' + UI.esc(apr.assignee) + ' · 截止 ' + UI.esc(apr.dueAt) +
        (apr.overdue ? ' · 已超过 SLA' : '') + '</span></div>' +
        '<button type="button" class="btn xs primary" data-open-approval="' + apr.id + '">打开审批</button></div>';
    }
    if (apr && apr.status === 'approved') {
      return '<div class="notice">' + UI.icon('checkCircle') + '<div><strong>审批已通过</strong><span>' + UI.esc(apr.comment || '渲染与导出已解锁。') +
        '</span></div></div>';
    }
    return '';
  }

  function contextStrip(plan) {
    const nFiles = fileCount();
    return '<div class="tc-meta-grid">' +
      '<div class="tc-meta"><span class="k">附件</span><span class="v">' + nFiles + ' 个工作区文件</span></div>' +
      '<div class="tc-meta"><span class="k">MCP</span><span class="v">fuyao · financekb · workspace-files</span></div>' +
      '<div class="tc-meta"><span class="k">网页检索</span><span class="v">web.* · 记入 provenance</span></div>' +
      '<div class="tc-meta"><span class="k">技能</span><span class="v mono">' + UI.esc(plan.skill) + '@' + UI.esc(plan.skillVersion) + '</span></div>' +
      '<div class="tc-meta"><span class="k">as-of</span><span class="v">' + UI.esc(plan.asOf) + '</span></div>' +
      '<div class="tc-meta"><span class="k">成本</span><span class="v">' + UI.esc(plan.cost) + ' · ' + UI.esc(plan.tokens) + '</span></div>' +
      '</div>';
  }

  function artifactsMini(plan) {
    if (!plan.artifacts || !plan.artifacts.length) return '';
    return '<div class="tc-arts">' + plan.artifacts.map(function (a) {
      return '<button type="button" class="artifact-chip" data-artifact="' + a.key + '">' + UI.icon('file') + UI.esc(a.name) + '</button>';
    }).join('') + '</div>';
  }

  function provenanceMini(plan) {
    const ids = plan.id === 'plan-moutai-20261120' ? ['prov-001', 'prov-002', 'prov-003', 'prov-005'] : [];
    if (!ids.length) return '<p class="tiny muted">来源按 plan_id 从 provenance 查询；该任务原型未展开明细。</p>';
    return ids.map(function (id) {
      const s = DB.getSource(id);
      if (!s) return '';
      return '<button type="button" class="source-item" data-source="' + id + '" style="margin-bottom:6px">' +
        '<span class="source-ico ' + s.type + '">' + UI.icon(s.type === 'document' ? 'doc' : s.type === 'web' ? 'globe' : 'database') + '</span>' +
        '<span><span class="src-title">' + UI.esc(s.title) + '</span>' +
        '<span class="src-meta"><span class="mono">' + UI.esc(s.tool || s.publisher) + '</span><span>' + UI.esc(s.asOf) + '</span></span></span></button>';
    }).join('');
  }

  function tabBody(plan, tab, selectedTaskId) {
    const task = plan.tasks.filter(function (t) { return t.id === selectedTaskId; })[0] || plan.tasks[0];
    if (tab === 'task') {
      return taskCardHtml(task, plan) + eventsHtml(plan);
    }
    if (tab === 'trace') {
      return '<div class="card-title" style="margin-bottom:10px">' + UI.icon('activity') + '执行轨迹（最近）</div>' + traceHtml(plan);
    }
    return dagHtml(plan, task ? task.id : null) +
      '<div class="tc-extra"><div><div class="card-title" style="margin-bottom:8px">' + UI.icon('archive') + '产物</div>' + artifactsMini(plan) + '</div>' +
      '<div><div class="card-title" style="margin-bottom:8px">' + UI.icon('shield') + '来源</div>' + provenanceMini(plan) + '</div></div>';
  }

  function detailHtml(plan, tab, selectedTaskId) {
    const apr = DB.approvalForPlan(plan.id);
    const headerAction = plan.status === 'waiting_approval' && apr
      ? '<button type="button" class="btn xs primary" data-open-approval="' + apr.id + '">' + UI.icon('user') + '打开审批</button>'
      : (plan.status === 'running' || plan.status === 'queued')
        ? '<button type="button" class="btn xs" data-cancel-plan="' + plan.id + '">取消</button>'
        : (plan.reportAvailable ? '<button type="button" class="btn xs" data-open-draft>' + UI.icon('doc') + '草稿</button>' : '');
    const tabs = [
      { key: 'dag', label: '计划视图' },
      { key: 'task', label: '任务详情' },
      { key: 'trace', label: '执行轨迹' }
    ];
    return '<div class="tc-detail-head">' +
      '<div><div class="eyebrow">' + UI.icon('play') + '<span class="mono">' + UI.esc(plan.id) + '</span></div>' +
      '<h2>' + UI.esc(plan.name) + ' · ' + UI.esc(plan.title) + '</h2>' +
      '<div class="head-sub">' + PlanView.planBadge(plan) + UI.posture(plan.posture) +
      '<span class="mono">' + UI.esc(plan.ticker) + '</span><span>' + UI.esc(plan.duration) + '</span></div></div>' +
      '<div class="tc-detail-actions">' + headerAction +
      '<button type="button" class="btn xs" data-copy-plan>' + UI.icon('copy') + '复制 ID</button></div></div>' +
      approvalBanner(plan) +
      contextStrip(plan) +
      '<div class="tc-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" data-tc-tab="' + t.key + '" aria-selected="' + (tab === t.key) + '">' + UI.esc(t.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="tc-tab-body" id="tc-tab-body">' + tabBody(plan, tab, selectedTaskId) + '</div>';
  }

  function pageChrome() {
    const pending = DB.approvals.filter(function (a) { return a.status === 'pending'; });
    const overdue = pending.filter(function (a) { return a.overdue; }).length;
    const expired = DB.approvals.filter(function (a) { return a.status === 'expired'; }).length;
    const active = countOf('running') + countOf('queued') + countOf('waiting_approval');
    return '<div class="page-head">' +
      '<div><div class="eyebrow">' + UI.icon('play') + '任务中心 · Task Center</div>' +
      '<h1>任务与交付</h1>' +
      '<div class="head-sub">左列表筛选 Plan；右侧查看计划视图、任务详情与执行轨迹</div></div>' +
      '<div class="page-actions">' +
      '<button type="button" class="btn" data-refresh-plans>' + UI.icon('refresh') + '刷新</button>' +
      '<button type="button" class="btn primary" data-new-plan>' + UI.icon('play') + '新建任务</button>' +
      '</div></div>' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">全部任务<span>' + UI.icon('activity') + '</span></div><div class="v">' + DB.plans.length + '<small>个</small></div></div>' +
      '<div class="stat"><div class="k">进行中<span>' + UI.icon('refresh') + '</span></div><div class="v">' + active + '<span class="up">实时</span></div></div>' +
      '<div class="stat"><div class="k">待审批<span>' + UI.icon('checkCircle') + '</span></div><div class="v">' + pending.length + (pending.length ? '<span class="warn">' + (overdue ? overdue + ' 超时' : '需处理') + '</span>' : '') + '</div></div>' +
      '<div class="stat"><div class="k">本月模型成本<span>' + UI.icon('zap') + '</span></div><div class="v">' + DB.cost.total + '<small>' + DB.cost.delta + '</small></div></div>' +
      '</div>' +
      ((pending.length || expired) ? '<div class="notice amber" style="margin-bottom:14px">' + UI.icon('alert') +
        '<div>' + (pending.length ? '<strong>' + pending.length + ' 个审批待处理' + (overdue ? '，其中 ' + overdue + ' 个已超过 SLA' : '') + '。</strong>' : '') +
        (expired ? (pending.length ? '' : '<strong>' + expired + ' 个审批已过期。</strong>') + '过期任务仍暂停在审批前。' : '') +
        '<button type="button" class="text-btn" style="margin-left:8px" data-open-approvals>前往审批中心' + UI.icon('arrowRight') + '</button></div></div>' : '');
  }

  function shellHtml(selectedId, filter, q, tab, selectedTaskId) {
    const list = filtered(filter, q);
    const plan = DB.getPlan(selectedId) || list[0] || null;
    const sid = plan ? plan.id : null;
    const taskId = selectedTaskId || (plan && plan.tasks[0] ? plan.tasks[0].id : null);
    return '<div class="page tc-page">' + pageChrome() +
      '<div class="filterbar">' +
      '<div class="seg" role="tablist" aria-label="按状态筛选">' +
      FILTERS.map(function (f) {
        return '<button type="button" role="tab" data-plan-filter="' + f.key + '" aria-selected="' + (f.key === filter) + '">' + f.label + '<span class="cnt">' + countOf(f.key) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="search-input">' + UI.icon('search') + '<input type="text" id="plan-search" value="' + UI.esc(q) + '" placeholder="搜索标的、标题或 plan_id" aria-label="搜索任务"></div>' +
      '</div>' +
      '<div class="tc-split">' +
      '<aside class="card tc-list" aria-label="任务列表">' +
      (list.length ? list.map(function (r) { return listItemHtml(r, sid); }).join('')
        : '<div class="empty" style="padding:28px 12px"><div class="big">没有匹配的任务</div></div>') +
      '</aside>' +
      '<section class="card tc-detail">' +
      (plan ? detailHtml(plan, tab, taskId)
        : '<div class="empty" style="padding:48px 16px"><div class="big">选择左侧任务</div></div>') +
      '</section></div>' +
      '<p class="tiny muted" style="margin-top:10px">' + UI.icon('info') + ' 取消 Plan 会把未开始与进行中的 Task 置为 CANCELLED，并同步终止待处理审批。证据来自附件、已配置 MCP 与网页检索。</p>' +
      '</div>';
  }

  function defaultSelected(filter, q, preferredId) {
    if (preferredId && DB.getPlan(preferredId)) return preferredId;
    const list = filtered(filter, q);
    return list.length ? list[0].id : null;
  }

  function renderShell(preferredId) {
    return shellHtml(defaultSelected('all', '', preferredId), 'all', '', 'dag', null);
  }

  function bindLiveEvents(plan, feed) {
    if (plan.status !== 'running' || !feed) return;
    const pool = [
      { type: 'tool.call', text: 'data.get_financials · 正在拉取利润表区间…', tone: 'run' },
      { type: 'tool.result', text: 'data.get_financials 返回 1,260 行 · 写入 provenance', tone: 'ok' },
      { type: 'agent.token', text: 'equity-analyst 生成第 7 条 claim', tone: 'run' },
      { type: 'tool.call', text: 'kb.search · 检索「合同负债」相关公告', tone: 'run' },
      { type: 'tool.result', text: 'kb.search 返回 5 个 chunk · score ≥ 0.79', tone: 'ok' }
    ];
    let i = 0;
    live.state.timer = setInterval(function () {
      if (!live) return;
      const next = pool[i % pool.length];
      i++;
      const ev = { seq: plan.events.length + 1, type: next.type, text: next.text, tone: next.tone, time: '刚刚' };
      plan.events.push(ev);
      const feedEl = document.getElementById('event-feed');
      if (!feedEl) return;
      const row = document.createElement('div');
      row.className = 'event-row tone-' + ev.tone + ' new';
      row.innerHTML = '<span class="seq">#' + ev.seq + '</span><span><span class="ev-type">' + UI.esc(ev.type) + '</span>' +
        '<div class="ev-text">' + UI.esc(ev.text) + '</div><div class="ev-time">' + UI.esc(ev.time) + '</div></span>';
      feedEl.appendChild(row);
      feedEl.scrollTop = feedEl.scrollHeight;
    }, 4200);
  }

  function mountShell(view, preferredId) {
    const root = view.querySelector('.page');
    if (!root) return;
    const state = {
      filter: 'all',
      q: '',
      tab: 'dag',
      selectedId: defaultSelected('all', '', preferredId),
      selectedTaskId: null,
      timer: null
    };
    live = { state: state };

    function currentPlan() {
      return DB.getPlan(state.selectedId) || filtered(state.filter, state.q)[0] || null;
    }

    function refreshDetail() {
      const plan = currentPlan();
      const host = root.querySelector('.tc-detail');
      if (!host) return;
      if (!plan) {
        host.innerHTML = '<div class="empty" style="padding:48px 16px"><div class="big">选择左侧任务</div></div>';
        return;
      }
      if (!state.selectedTaskId) state.selectedTaskId = plan.tasks[0] ? plan.tasks[0].id : null;
      host.innerHTML = detailHtml(plan, state.tab, state.selectedTaskId);
      const feed = host.querySelector('#event-feed');
      if (feed) feed.scrollTop = feed.scrollHeight;
      root.querySelectorAll('[data-select-plan]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-select-plan') === plan.id);
      });
    }

    function refreshList() {
      const host = root.querySelector('.tc-list');
      const list = filtered(state.filter, state.q);
      const plan = currentPlan();
      host.innerHTML = list.length
        ? list.map(function (r) { return listItemHtml(r, plan ? plan.id : null); }).join('')
        : '<div class="empty" style="padding:28px 12px"><div class="big">没有匹配的任务</div></div>';
    }

    bindLiveEvents(currentPlan() || { status: '', events: [], tasks: [] }, root.querySelector('#event-feed'));

    root.addEventListener('click', function (e) {
      const filterBtn = e.target.closest('[data-plan-filter]');
      if (filterBtn) {
        state.filter = filterBtn.getAttribute('data-plan-filter');
        root.querySelectorAll('[data-plan-filter]').forEach(function (b) {
          b.setAttribute('aria-selected', String(b.getAttribute('data-plan-filter') === state.filter));
        });
        refreshList();
        return;
      }
      const select = e.target.closest('[data-select-plan]');
      if (select) {
        state.selectedId = select.getAttribute('data-select-plan');
        state.selectedTaskId = null;
        state.tab = 'dag';
        if (location.hash !== '#/plans/' + state.selectedId) {
          location.hash = '#/plans/' + state.selectedId;
          return;
        }
        refreshList();
        refreshDetail();
        return;
      }
      const tabBtn = e.target.closest('[data-tc-tab]');
      if (tabBtn) {
        state.tab = tabBtn.getAttribute('data-tc-tab');
        refreshDetail();
        return;
      }
      const taskBtn = e.target.closest('[data-select-task]');
      if (taskBtn) {
        state.selectedTaskId = taskBtn.getAttribute('data-select-task');
        state.tab = 'task';
        refreshDetail();
        return;
      }
      if (e.target.closest('[data-open-approvals]')) { location.hash = '#/approvals'; return; }
      const aprBtn = e.target.closest('[data-open-approval]');
      if (aprBtn) { location.hash = '#/approvals?focus=' + aprBtn.getAttribute('data-open-approval'); return; }
      if (e.target.closest('[data-open-draft]')) { location.hash = '#/drafts/main'; return; }
      if (e.target.closest('[data-copy-plan]')) {
        const p = currentPlan();
        if (p) UI.copy(p.id);
        return;
      }
      if (e.target.closest('[data-refresh-plans]')) { UI.toast('任务列表已刷新（原型模拟）'); window.rerender(); return; }
      if (e.target.closest('[data-new-plan]')) {
        Pages.workspace.startRun({ id: 'ws-moutai', tickers: [{ code: '600519.SH', name: '贵州茅台' }] });
        return;
      }
      const retry = e.target.closest('[data-retry-plan]');
      if (retry) {
        const old = DB.getPlan(retry.getAttribute('data-retry-plan')) || currentPlan();
        if (!old) return;
        const plan = DB.createPlan({ ticker: old.ticker, name: old.name, title: old.title, asOf: old.asOf });
        UI.toast('已基于失败任务创建重跑 ' + plan.id);
        location.hash = '#/plans/' + plan.id;
        return;
      }
      const cancel = e.target.closest('[data-cancel-plan]');
      if (cancel) {
        const plan = currentPlan();
        if (plan) confirmCancel(plan);
        return;
      }
      const art = e.target.closest('[data-artifact]');
      if (art) {
        const plan = currentPlan();
        const a = plan && findArtifact(plan, art.getAttribute('data-artifact'));
        if (a) UI.openArtifact(a);
        return;
      }
      const src = e.target.closest('[data-source]');
      if (src) { UI.openSource(src.getAttribute('data-source')); }
    });

    root.addEventListener('input', function (e) {
      if (e.target.id !== 'plan-search') return;
      state.q = e.target.value.trim().toLowerCase();
      refreshList();
    });

    const feed = root.querySelector('#event-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  function unmount() {
    if (!live) return;
    if (live.state && live.state.timer) clearInterval(live.state.timer);
    live = null;
  }

  Pages.plans = {
    render: function () { return renderShell(null); },
    mount: function (view) { mountShell(view, null); },
    unmount: unmount
  };

  Pages.plan = {
    render: function (ctx) { return renderShell(ctx && ctx.id); },
    mount: function (view, ctx) { mountShell(view, ctx && ctx.id); },
    unmount: unmount
  };
})();
