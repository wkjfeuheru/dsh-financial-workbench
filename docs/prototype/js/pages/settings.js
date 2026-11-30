window.Pages = window.Pages || {};

Pages.settings = (function () {
  const TABS = [
    { key: 'models', label: '模型与成本' },
    { key: 'gateway', label: '数据网关' },
    { key: 'members', label: '成员与权限' },
    { key: 'security', label: '安全与审计' }
  ];

  const state = {
    tab: 'models',
    lastTest: {},
    audit: [
      { at: '2026-11-20 10:55', actor: '系统', action: '创建审批 apr-001 · 贵州茅台 2025 年三季报点评' },
      { at: '2026-11-20 08:01', actor: '系统', action: '数据源探测：news 端点返回 405，已标记不可用' },
      { at: '2026-11-19 17:20', actor: '张思杰', action: '接入 MCP eastmoney · 东财基金' },
      { at: '2026-11-18 16:20', actor: '王一鸣', action: '审批通过 · 招商银行 · approval_resume 已完成渲染' },
      { at: '2026-11-18 09:12', actor: '张思杰', action: '上传工作区附件 贵州茅台2025三季报.pdf' }
    ]
  };

  const SECURITY_ROWS = [
    { t: '审批决定', d: '通过 / 驳回二分；驳回退回对话修订，终止走取消运行。', badge: 'p0' },
    { t: '审计日志保留', d: '审批、导出、设置与数据访问全部登记；保留 ≥ 2 年（730 天）。', badge: 'p0' },
    { t: '导出水印', d: 'DOCX / Markdown 署名与 run_id，便于追溯外传。', badge: 'p1' },
    { t: '独立复核', d: '发起人与审批人分离；本地单用户模式无法满足，P1 生产权限模型提供。', badge: 'p1' },
    { t: '审批超时 Webhook', d: '超 SLA 推送团队 IM；P1。', badge: 'p1' }
  ];

  function panelHtml() {
    if (state.tab === 'gateway') return gatewayHtml();
    if (state.tab === 'members') return membersHtml();
    if (state.tab === 'security') return securityHtml();
    return modelsHtml();
  }

  function modelsHtml() {
    return '<div class="model-grid">' + DB.models.map(function (m) {
      const isDefault = m.tier === 'standard';
      return '<article class="model-card">' +
        '<div class="mc-head"><span class="mc-ico ' + m.tone + '">' + UI.icon('spark') + '</span>' +
        '<div class="grow"><div class="mc-tier">' + UI.esc(m.tier) + ' · ' + UI.esc(m.provider) + '</div>' +
        '<div class="mc-name">' + UI.esc(m.name) + '</div></div>' +
        '<span class="mc-status">' + UI.badge(m.status) + '</span></div>' +
        '<dl><div><dt>用途</dt><dd style="font-family:var(--sans)">' + UI.esc(m.use) + '</dd></div>' +
        '<div><dt>并发</dt><dd>' + UI.esc(m.concurrency) + '</dd></div>' +
        '<div><dt>价格</dt><dd>' + UI.esc(m.price) + '</dd></div>' +
        '<div><dt>P50 延迟</dt><dd>' + UI.esc(m.latency) + '</dd></div></dl>' +
        '<div class="mc-foot">' + (isDefault ? '<span class="badge ok">主对话档位</span>' : '<span class="tiny muted">部署配置</span>') +
        '<div class="row" style="gap:5px"><button type="button" class="btn xs" data-model-info="' + UI.esc(m.name) + '">详情</button></div>' +
        '</div></article>';
    }).join('') + '</div>' +

      '<section class="card spend-card"><div>' +
      '<div class="between"><div class="card-title">' + UI.icon('activity') + '本月模型成本</div><span class="chip green">' + UI.esc(DB.cost.delta) + ' vs 上月</span></div>' +
      '<div style="margin-top:6px;font-size:26px;font-weight:700;letter-spacing:-0.02em">' + UI.esc(DB.cost.total) + '</div>' +
      '<div class="tiny muted" style="margin-top:2px">2026-11-01 ~ 2026-11-21 · 按 token 计费（只读）</div>' +
      '<div class="spend-bars" style="margin-top:14px">' + DB.cost.rows.map(function (r) {
        return '<div class="spend-bar"><span>' + UI.esc(r.label) + '</span><span class="track"><i style="width:' + r.pct + '%"></i></span><span class="amt">' + UI.esc(r.amount) + '</span></div>';
      }).join('') + '</div></div>' +
      '<div><div class="card-title">' + UI.icon('target') + '路由与计费口径</div>' +
      '<div class="kv-inline" style="margin-top:12px"><span>工具路由 <b>fast</b></span><span>主对话 <b>standard</b></span><span>分析与估值 <b>strong</b></span></div>' +
      '<div class="notice" style="margin-top:12px">' + UI.icon('info') + '<div>三档模型映射由部署配置提供，本页只读；P0 不设月度预算或硬配额。</div></div>' +
      '<div class="tiny muted" style="margin-top:9px">失败自动降级一次（strong → standard → fast）；成本口径来自 GET /cost。</div>' +
      '</div></section>';
  }

  function gatewayHtml() {
    return Pages.mcp.panelHtml();
  }

  function membersHtml() {
    return '<section class="card"><div class="card-head"><div class="card-title">' + UI.icon('user') + '团队成员与审批人</div>' +
      '<span class="badge p1">P1 生产权限模型 · 只读</span></div>' +
      '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>成员</th><th>角色</th><th>职责</th><th>审批权限</th><th>状态</th></tr></thead><tbody>' +
      DB.members.map(function (m) {
        const canApprove = m.roleKey === 'admin' || m.roleKey === 'approver';
        return '<tr><td><div class="member-cell"><span class="member-avatar ' + UI.esc(m.tone || '') + '">' + UI.esc(m.initials) + '</span>' +
          '<div><div class="nm">' + UI.esc(m.name) + (m.name === DB.user.name ? ' <span class="tiny muted">（我）</span>' : '') + '</div>' +
          '<div class="em">' + UI.esc(m.email) + '</div></div></div></td>' +
          '<td><span class="chip">' + UI.esc(m.role) + '</span></td>' +
          '<td class="tiny muted">' + UI.esc(m.title) + '</td>' +
          '<td>' + (canApprove ? '<span class="badge ok">可审批</span>' : '<span class="badge idle">仅研究</span>') + '</td>' +
          '<td><span class="status-text ok"><span class="d"></span>活跃</span></td></tr>';
      }).join('') + '</tbody></table></div></section>' +
      '<div class="notice" style="margin-top:12px">' + UI.icon('shield') +
      '<div><strong>P0 为本地单用户开发模式（Q-15）：</strong>不提供邀请、角色修改或移除成员；审批记录只会写入单一本地用户。角色与多用户权限在生产版本启用。</div></div>';
  }

  function securityHtml() {
    return '<section class="card card-pad"><div class="section-heading"><div class="card-title">' + UI.icon('key') + 'MCP 访问密钥</div>' +
      '<span class="badge ok">托管于各服务</span></div>' +
      '<div class="notice" style="margin-top:12px">' + UI.icon('lock') +
      '<div>密钥按连接器写入密管，本页不展示明文。到「数据网关」各服务详情查看脱敏鉴权方式。</div></div>' +
      '</section>' +

      '<section class="card card-pad" style="margin-top:12px"><div class="card-title">' + UI.icon('shield') + '安全与审计策略</div>' +
      '<div style="margin-top:10px">' + SECURITY_ROWS.map(function (row) {
        return '<div class="between" style="padding:10px 0;border-top:1px solid var(--line-soft);gap:14px"><div style="max-width:72%"><div style="font-size:12px;font-weight:650">' + row.t + '</div>' +
          '<div class="tiny muted" style="margin-top:2px">' + row.d + '</div></div>' +
          (row.badge === 'p0' ? UI.badge('ok', 'P0') : UI.badge('p1')) + '</div>';
      }).join('') + '</div></section>' +

      '<section class="card" style="margin-top:12px"><div class="card-head"><div class="card-title">' + UI.icon('clock') + '审计日志（最近）</div>' +
      '<span class="chip mono">GET /audit-logs</span></div>' +
      '<div style="padding:4px 16px 14px">' + state.audit.map(function (a) {
        return '<div class="between" style="padding:9px 0;border-bottom:1px solid var(--line-soft);gap:12px"><div style="min-width:0">' +
          '<div style="font-size:11.5px;color:var(--ink-2)">' + UI.esc(a.action) + '</div>' +
          '<div class="tiny muted" style="margin-top:2px">' + UI.esc(a.actor) + ' · ' + UI.esc(a.at) + '</div></div>' +
          '<span class="badge idle">audit</span></div>';
      }).join('') + '</div></section>';
  }

  function render(ctx) {
    if (ctx && ctx.query) {
      const tab = ctx.query.get('tab');
      if (tab && TABS.some(function (t) { return t.key === tab; })) state.tab = tab;
      const id = ctx.query.get('id');
      if (id) {
        state.tab = 'gateway';
        Pages.mcp.open(id);
      }
    }
    return '<div class="page">' +
      '<div class="page-head"><div><div class="eyebrow">' + UI.icon('settings') + '设置 · 系统</div>' +
      '<h1>设置</h1><div class="head-sub">模型路由、数据网关 MCP、本地账户与审计。P0 为本地单用户开发模式。</div></div>' +
      '<div class="page-actions"><a class="btn primary" href="#/workspaces">' + UI.icon('grid') + '返回工作区</a></div></div>' +

      '<div class="tabs settings-tabs" role="tablist">' + TABS.map(function (t) {
        return '<button type="button" role="tab" data-settings-tab="' + t.key + '" aria-selected="' + (state.tab === t.key) + '">' + t.label + '</button>';
      }).join('') + '</div>' +

      '<div id="settings-body">' + panelHtml() + '</div></div>';
  }

  function modelDrawer(name) {
    const m = DB.models.find(function (x) { return x.name === name; });
    if (!m) return;
    UI.drawer({
      title: '模型 · ' + m.name,
      subtitle: m.provider + ' · ' + m.tier + ' 路由',
      body: '<div class="stack-16"><div class="kv-grid">' +
        '<div><div class="k">用途</div><div class="v text">' + UI.esc(m.use) + '</div></div>' +
        '<div><div class="k">状态</div><div class="v text">' + UI.badge(m.status) + '</div></div>' +
        '<div><div class="k">并发上限</div><div class="v">' + UI.esc(m.concurrency) + '</div></div>' +
        '<div><div class="k">价格</div><div class="v">' + UI.esc(m.price) + '</div></div>' +
        '<div><div class="k">上下文</div><div class="v">128k tokens</div></div>' +
        '<div><div class="k">工具调用</div><div class="v">支持 · parallel</div></div>' +
        '</div>' +
        '<div class="msec"><div class="msec-title">' + UI.icon('cpu') + '路由与降级</div>' +
        '<div class="ac-expand-body" style="margin-top:9px"><div><span class="k">档位用途：</span>' + UI.esc(m.use) + '</div>' +
        '<div><span class="k">失败降级：</span>standard → fast；strong → standard（仅一次）</div>' +
        '<div><span class="k">超时：</span>30s（工具调用 60s）</div></div></div>' +
        '<div class="notice">' + UI.icon('lock') + '<div>模型档位映射与并发由部署配置提供，本页只读，不提供切换或测试入口。</div></div></div>',
      footer: '<button type="button" class="btn" data-close-drawer>' + UI.icon('x') + '关闭</button>',
      onMount: function (el, close) {
        el.querySelectorAll('[data-close-drawer]').forEach(function (b) {
          b.addEventListener('click', function () { close(); });
        });
      }
    });
  }

  function syncTabHash() {
    const next = '#/settings?tab=' + encodeURIComponent(state.tab);
    try { history.replaceState(null, '', next); } catch (e) { location.hash = next; }
    const crumbs = document.getElementById('breadcrumbs');
    if (!crumbs) return;
    crumbs.innerHTML = state.tab === 'gateway'
      ? '<a href="#/settings">设置</a><span class="sep">/</span><strong>数据网关</strong>'
      : '<strong>设置</strong>';
  }

  function rerenderBody() {
    const host = document.querySelector('#settings-body');
    if (host) host.innerHTML = panelHtml();
  }

  function mount(view) {
    const root = view.querySelector('.page');
    if (!root) return;

    root.addEventListener('click', function (e) {
      const tab = e.target.closest('[data-settings-tab]');
      if (tab) {
        state.tab = tab.getAttribute('data-settings-tab');
        root.querySelectorAll('[data-settings-tab]').forEach(function (b) {
          b.setAttribute('aria-selected', String(b === tab));
        });
        syncTabHash();
        rerenderBody();
        return;
      }
      const info = e.target.closest('[data-model-info]');
      if (info) { modelDrawer(info.getAttribute('data-model-info')); return; }

      if (Pages.mcp.handleClick(e)) return;
    });
    root.addEventListener('change', function (e) {
      Pages.mcp.handleChange(e);
    });
  }

  return { render: render, mount: mount };
})();
