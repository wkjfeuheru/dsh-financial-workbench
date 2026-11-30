window.Pages = window.Pages || {};

(function () {
  const TABS = [
    { key: 'skills', label: 'Skills', ico: 'spark' },
    { key: 'agents', label: '研究 Agent · P1', ico: 'calendar' }
  ];

  const state = { tab: 'skills', skillView: 'all', skillQ: '' };

  function resetState(ctx) {
    const tab = ctx && ctx.query.get('tab') ? ctx.query.get('tab') : 'skills';
    state.tab = ['skills', 'connectors', 'agents'].indexOf(tab) > -1 ? tab : 'skills';
    if (state.tab === 'connectors') { /* 旧 Tab 保留路由，页面内展示迁移说明 */ }
    state.skillView = 'all';
    state.skillQ = '';
  }

  function p0SkillCount() {
    return DB.skills.filter(function (s) { return s.phase === 'P0'; }).length;
  }

  function skillKindChip(sk) {
    return sk.kind === 'official'
      ? '<span class="chip blue">官方</span>'
      : '<span class="chip amber">社区</span>';
  }

  function skillStateBadge(sk) {
    if (sk.phase === 'P0') return sk.installed && sk.enabled ? UI.badge('ok', 'P0 内置') : UI.badge('idle', '未启用');
    return UI.badge('p1');
  }

  function connectorBadge(c) {
    if (c.status === 'ok' || c.status === 'connected' || c.status === 'degraded') return UI.badge('ok', '已连接');
    if (c.status === 'down' || c.status === 'error') return UI.badge('bad', '连接异常');
    return UI.badge('idle', '未连接');
  }

  function tabsHtml() {
    return '<div class="tabs ext-tabs">' + TABS.map(function (t) {
      const count = t.key === 'skills' ? p0SkillCount() : DB.agents.length;
      return '<button type="button" data-ext-tab="' + t.key + '" aria-selected="' + (state.tab === t.key) + '">' +
        UI.icon(t.ico) + t.label + '<span class="cnt">' + count + '</span></button>';
    }).join('') + '</div>';
  }

  function skillFiltered() {
    const term = state.skillQ.trim().toLowerCase();
    return DB.skills.filter(function (sk) {
      if (state.skillView === 'p0' && sk.phase !== 'P0') return false;
      if (state.skillView === 'p1' && sk.phase === 'P0') return false;
      if (term) {
        const hay = (sk.name + ' ' + sk.title + ' ' + sk.desc + ' ' + sk.category).toLowerCase();
        if (hay.indexOf(term) < 0) return false;
      }
      return true;
    });
  }

  function skillCard(sk) {
    return '<article class="ext-skill-card' + (sk.phase === 'P0' ? '' : ' discover') + '">' +
      '<div class="esc-head"><span class="esc-ico">' + UI.icon('spark') + '</span>' +
      '<div class="esc-title-wrap"><div class="esc-name">' + UI.esc(sk.name) + ' <span class="esc-ver">v' + UI.esc(sk.version) + '</span></div>' +
      '<div class="esc-title">' + UI.esc(sk.title) + '</div></div>' + skillKindChip(sk) + '</div>' +
      '<p class="esc-desc">' + UI.esc(sk.desc) + '</p>' +
      '<div class="esc-chips"><span class="chip">' + UI.esc(sk.category) + '</span><span class="chip mono">' + sk.tools + ' tools</span>' +
      '<span class="chip mono">' + UI.esc(sk.contextCost) + '</span></div>' +
      '<div class="esc-foot"><span class="esc-state">' + skillStateBadge(sk) +
      '<span class="esc-used">' + (sk.phase === 'P0' ? '随运行时冻结' : '仅 P1 预览') + '</span></span>' +
      '<div class="card-actions"><button type="button" class="btn xs" data-skill-detail="' + UI.esc(sk.name) + '">详情</button></div>' +
      '</div></article>';
  }

  function skillsView() {
    const list = skillFiltered();
    return '<div class="notice">' + UI.icon('shield') + '<div><strong>P0 仅内置 report_comment：</strong>技能包随运行时版本冻结，不在此页安装、启停或切换版本；其余 Skill 属于 P1 能力预览。</div></div>' +
      '<div class="ext-toolbar"><div class="ext-toolbar-left"><div class="seg">' +
      '<button type="button" data-skill-view="all" aria-selected="' + (state.skillView === 'all') + '">全部</button>' +
      '<button type="button" data-skill-view="p0" aria-selected="' + (state.skillView === 'p0') + '">P0</button>' +
      '<button type="button" data-skill-view="p1" aria-selected="' + (state.skillView === 'p1') + '">P1</button></div>' +
      '<label class="search-input"><span data-ico="search"></span><input type="search" id="ext-skill-search" placeholder="搜索 Skill 名称或能力…" autocomplete="off"></label></div>' +
      '<span class="count-note" id="ext-grid-note">' + list.length + ' 个 Skill · 只读</span></div>' +
      '<div class="ext-skill-grid" id="ext-grid-host">' + list.map(skillCard).join('') + '</div>' +
      (!list.length ? '<div class="empty" style="padding:40px 20px">' + UI.icon('search') + '<div class="big">没有匹配的 Skill</div><span>换个关键词，或切换筛选。</span></div>' : '');
  }

  function connectorsView() {
    return '<div class="notice">' + UI.icon('globe') + '<div><strong>MCP 已放到设置 · 数据网关。</strong>接入、开关与工具勾选请到那里操作；本 Tab 仅作旧链接兼容。</div></div>' +
      '<div class="empty" style="padding:48px 20px">' + UI.icon('globe') +
      '<div class="big">请到数据网关管理 MCP</div>' +
      '<span>内置 fuyao / financekb / workspace-files，以及用户接入的 HTTP/SSE MCP。</span>' +
      '<a class="btn primary" href="#/settings?tab=gateway" style="margin-top:10px">' + UI.icon('arrowRight') + '打开数据网关</a></div>';
  }

  function agentCard(a) {
    const ws = DB.workspaces.find(function (w) { return w.id === a.wsId; });
    const skills = a.skillIds.map(DB.getSkill).filter(Boolean);
    const conns = a.connectorIds.map(DB.getConnector).filter(Boolean);
    const files = a.fileIds || [];
    return '<article class="agent-ext-card">' +
      '<div class="aec-head"><span class="agent-orb">' + UI.icon('spark') + '</span>' +
      '<div class="aec-title-wrap"><div class="aec-name">' + UI.esc(a.name) + '</div>' +
      '<div class="aec-sub">' + UI.esc(ws ? ws.name : a.wsId) + ' · ' + UI.esc(a.owner) + '</div></div>' +
      UI.badge('p1') + '</div>' +
      '<p class="aec-desc">' + UI.esc(a.desc) + '</p>' +
      '<div class="aec-schedule"><span class="chip">' + UI.icon('calendar') + UI.esc(a.schedule) + '</span>' +
      '<span class="aec-next">P1 示例计划 · P0 不自动运行</span></div>' +
      '<div class="aec-stack">' +
      '<div class="aec-row"><span class="k">Skills</span><div class="aec-chips">' + skills.slice(0, 3).map(function (s) {
        return '<span class="chip mono">' + UI.esc(s.name) + '</span>';
      }).join('') + (skills.length > 3 ? '<span class="chip">+' + (skills.length - 3) + '</span>' : '') + '</div></div>' +
      '<div class="aec-row"><span class="k">连接器</span><div class="aec-chips">' + conns.map(function (c) {
        return '<span class="chip">' + UI.icon('globe') + UI.esc(c.name) + '</span>';
      }).join('') + '</div></div>' +
      '<div class="aec-row"><span class="k">输入附件</span><div class="aec-chips"><span class="chip outline">' + files.length + ' 个工作区文件</span>' +
      '<span class="chip outline">输出 ' + UI.esc(a.output) + '</span></div></div>' +
      '</div>' +
      '<div class="aec-foot"><span class="aec-last">P1 预览 · 不产生运行</span>' +
      '<div class="card-actions"><button type="button" class="btn xs" data-agent-detail="' + UI.esc(a.id) + '">查看配置</button></div>' +
      '</div></article>';
  }

  function agentsView() {
    return '<div class="notice violet">' + UI.icon('calendar') + '<div><strong>P1 能力预览 · 只读：</strong>定时研究 Agent 依赖调度器与自动化 API，P0 不提供新建、启停或立即运行；P0 的所有运行必须由用户在工作区发起。</div></div>' +
      '<div class="ext-toolbar"><div class="ext-toolbar-left"><span class="count-note" id="ext-grid-note">' + DB.agents.length + ' 个 P1 自动化示例 · 只读</span></div></div>' +
      '<div class="agent-ext-grid" id="ext-grid-host">' + DB.agents.map(agentCard).join('') + '</div>';
  }

  function contentHtml() {
    if (state.tab === 'skills') return skillsView();
    if (state.tab === 'connectors') return connectorsView();
    return agentsView();
  }

  function render(ctx) {
    resetState(ctx);
    return '<div class="page extensions-page">' +
      '<div class="page-head"><div><div class="eyebrow">' + UI.icon('cpu') + '扩展中心 · Extensions</div>' +
      '<h1>技能与 P1 自动化预览</h1>' +
      '<div class="head-sub">P0 内置 report_comment 技能包。MCP 在设置 · 数据网关；定时 Agent 仅作 P1 规划展示。</div></div>' +
      '<div class="page-actions"><a class="btn" href="#/settings?tab=gateway">' + UI.icon('globe') + '数据网关</a>' +
      '<button type="button" class="btn" data-ext-refresh>' + UI.icon('refresh') + '刷新目录</button>' +
      '<a class="btn subtle" href="#/settings">' + UI.icon('shield') + '组织治理</a></div></div>' +
      tabsHtml() + '<div class="ext-content" id="ext-content">' + contentHtml() + '</div></div>';
  }

  function hostCards() {
    if (state.tab === 'skills') return skillFiltered().map(skillCard).join('');
    if (state.tab === 'connectors') return '';
    return DB.agents.map(agentCard).join('');
  }

  function refreshToolbar() {
    document.querySelectorAll('[data-skill-view]').forEach(function (b) {
      b.setAttribute('aria-selected', String(state.skillView === b.getAttribute('data-skill-view')));
    });
    const note = document.getElementById('ext-grid-note');
    if (!note) return;
    if (state.tab === 'skills') note.textContent = skillFiltered().length + ' 个 Skill · 只读';
    else note.textContent = DB.agents.length + ' 个 P1 自动化示例 · 只读';
  }

  function refreshGrid() {
    const host = document.getElementById('ext-grid-host');
    if (!host) return;
    host.innerHTML = hostCards();
    refreshToolbar();
  }

  function openSkillDetail(name) {
    const sk = DB.getSkill(name);
    if (!sk) { UI.toast('未找到该 Skill', 'warn'); return; }
    const compIcon = function (type) {
      return type === 'tool' ? 'wrench' : type === 'template' ? 'layers' : type === 'reference' ? 'file' : 'spark';
    };
    const body = '<div class="stack-16">' +
      (sk.phase === 'P0'
        ? '<div class="notice">' + UI.icon('shield') + '<div><strong>P0 内置技能包：</strong>随运行时版本冻结，由对话中的 load_skill 按需加载；不提供安装、启停或版本切换。</div></div>'
        : '<div class="notice amber">' + UI.icon('clock') + '<div><strong>P1 能力预览：</strong>仅展示定义与依赖，P0 不可安装、启用或用于运行。</div></div>') +
      '<div class="msec"><div class="msec-title">' + UI.icon('info') + '概况</div><div class="kv-grid">' +
      '<div><div class="k">版本</div><div class="v">' + UI.esc(sk.version) + '</div></div>' +
      '<div><div class="k">阶段</div><div class="v">' + UI.esc(sk.phase || 'P1') + '</div></div>' +
      '<div><div class="k">来源</div><div class="v text">' + UI.esc(sk.source) + '</div></div>' +
      '<div><div class="k">上下文成本</div><div class="v text">' + UI.esc(sk.contextCost) + '</div></div>' +
      '<div><div class="k">工具数</div><div class="v">' + sk.tools + '</div></div>' +
      '<div><div class="k">组件数</div><div class="v">' + sk.components.length + '</div></div>' +
      '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('layers') + '包含组件</div><div class="ext-component-list">' +
      sk.components.map(function (c) {
        return '<div class="ext-component-row"><span class="ec-ico">' + UI.icon(compIcon(c.type)) + '</span>' +
          '<span class="ec-label">' + UI.esc(c.label) + '</span><span class="chip outline">' + UI.esc(c.type) + '</span></div>';
      }).join('') + '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('key') + '权限与依赖</div>' +
      '<div class="ext-perm-list">' + sk.permissions.map(function (p) {
        return '<div><span class="check-inline">' + UI.icon('check') + UI.esc(p) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px">' +
      (sk.dependencies.length ? sk.dependencies.map(function (d) { return '<span class="chip mono">' + UI.esc(d) + '</span>'; }).join('') : '<span class="tiny muted">无依赖</span>') +
      '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('clock') + '更新记录</div>' +
      '<div class="ext-changelog">' + sk.changelog.map(function (c) {
        return '<div>' + UI.icon('check') + '<span>' + UI.esc(c) + '</span></div>';
      }).join('') + '</div></div>' +
      '</div>';
    UI.drawer({
      title: '<span class="row" style="gap:9px"><span class="esc-ico">' + UI.icon('spark') + '</span><span>' + UI.esc(sk.title) + '</span></span>',
      subtitle: '<span class="chip mono">' + UI.esc(sk.name) + '</span><span class="chip">v' + UI.esc(sk.version) + '</span>' +
        skillKindChip(sk) + skillStateBadge(sk),
      wide: true,
      body: body,
      footer: '<button type="button" class="btn subtle" data-skill-copy>' + UI.icon('copy') + '复制名称</button>' +
        '<button type="button" class="btn" data-close-drawer>' + UI.icon('x') + '关闭</button>',
      onMount: function (el, close) {
        el.querySelector('[data-skill-copy]').addEventListener('click', function () { UI.copy(sk.name); });
        el.querySelectorAll('[data-close-drawer]').forEach(function (b) {
          b.addEventListener('click', function () { close(); });
        });
      }
    });
  }

  function openConnectorDetail(id) {
    location.hash = '#/settings?tab=gateway' + (id ? '&id=' + encodeURIComponent(id) : '');
  }

  function openAgentDetail(id) {
    const a = DB.getAgent(id);
    if (!a) { UI.toast('未找到该 Agent', 'warn'); return; }
    const ws = DB.workspaces.find(function (w) { return w.id === a.wsId; });
    const files = a.fileIds || [];
    const skills = a.skillIds.map(DB.getSkill).filter(Boolean);
    const conns = a.connectorIds.map(DB.getConnector).filter(Boolean);
    const body = '<div class="stack-16">' +
      '<div class="notice amber">' + UI.icon('clock') + '<div><strong>P1 能力预览：</strong>调度器与自动化 API 未实现；P0 不提供新建、启停或立即运行，所有运行必须由用户在工作区发起。</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('info') + '示例配置</div><div class="kv-grid">' +
      '<div><div class="k">工作区</div><div class="v text">' + UI.esc(ws ? ws.name : a.wsId) + '</div></div>' +
      '<div><div class="k">所有者</div><div class="v text">' + UI.esc(a.owner) + '</div></div>' +
      '<div><div class="k">示例计划</div><div class="v text">' + UI.esc(a.schedule) + '</div></div>' +
      '<div><div class="k">下次运行</div><div class="v text">P1 后生效</div></div>' +
      '<div><div class="k">输出</div><div class="v text">' + UI.esc(a.output) + '</div></div>' +
      '<div><div class="k">受众</div><div class="v text">' + UI.esc(a.audience) + '</div></div>' +
      '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('edit') + '指令</div><div class="quote-block" style="margin-top:9px">' + UI.esc(a.instructions) + '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('spark') + '绑定能力</div><div class="stack-6" style="margin-top:9px">' +
      skills.map(function (s) {
        return '<div class="agent-bind-row"><span class="chip mono">' + UI.esc(s.name) + '</span><span class="tiny muted">' + UI.esc(s.title) + '</span>' + UI.badge('p1') + '</div>';
      }).join('') +
      conns.map(function (c) {
        return '<div class="agent-bind-row"><span class="chip">' + UI.icon('globe') + UI.esc(c.name) + '</span><span class="tiny muted">' + c.tools + ' 个工具</span>' + connectorBadge(c) + '</div>';
      }).join('') + '</div></div>' +
      '<div class="msec"><div class="msec-title">' + UI.icon('file') + '输入附件</div><div class="stack-6" style="margin-top:9px">' +
      (files.length ? files.map(function (name) {
        return '<div class="agent-bind-row"><span class="chip">' + UI.icon('file') + UI.esc(name) + '</span><span class="tiny muted">工作区附件</span></div>';
      }).join('') : '<div class="tiny muted">未绑定工作区附件，运行时使用已启用 MCP 与网页检索。</div>') + '</div></div>' +
      '</div>';
    UI.drawer({
      title: '<span class="row" style="gap:9px"><span class="agent-orb">' + UI.icon('spark') + '</span><span>' + UI.esc(a.name) + '</span></span>',
      subtitle: '<span class="chip mono">' + UI.esc(a.id) + '</span>' + UI.badge('p1') + '<span class="chip">' + UI.esc(a.schedule) + '</span>',
      wide: true,
      body: body,
      footer: '<button type="button" class="btn" data-close-drawer>' + UI.icon('x') + '关闭</button>',
      onMount: function (el, close) {
        el.querySelectorAll('[data-close-drawer]').forEach(function (b) {
          b.addEventListener('click', function () { close(); });
        });
      }
    });
  }

  window.openSkillDetail = openSkillDetail;
  window.openConnectorDetail = openConnectorDetail;

  Pages.extensions = {
    render: render,
    mount: function (view) {
      const root = view.querySelector('.extensions-page');
      if (!root) return;
      root.addEventListener('click', function (e) {
        const tab = e.target.closest('[data-ext-tab]');
        if (tab) {
          const key = tab.getAttribute('data-ext-tab');
          if (state.tab === key) { window.rerender(); return; }
          location.hash = '#/extensions?tab=' + key;
          return;
        }
        if (e.target.closest('[data-ext-refresh]')) {
          UI.toast('目录已刷新（只读目录）');
          return;
        }
        const viewBtn = e.target.closest('[data-skill-view]');
        if (viewBtn) { state.skillView = viewBtn.getAttribute('data-skill-view'); refreshGrid(); return; }
        const detail = e.target.closest('[data-skill-detail]');
        if (detail) { openSkillDetail(detail.getAttribute('data-skill-detail')); return; }
        const connDetail = e.target.closest('[data-connector-detail]');
        if (connDetail) { openConnectorDetail(connDetail.getAttribute('data-connector-detail')); return; }
        const agDetail = e.target.closest('[data-agent-detail]');
        if (agDetail) { openAgentDetail(agDetail.getAttribute('data-agent-detail')); }
      });
      const search = root.querySelector('#ext-skill-search');
      if (search) {
        search.addEventListener('input', function () {
          state.skillQ = search.value;
          refreshGrid();
        });
      }
    }
  };
})();
