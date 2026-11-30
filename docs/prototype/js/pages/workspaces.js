window.Pages = window.Pages || {};

Pages.workspaces = {
  render: function () {
    const active = DB.workspaces.filter(function (w) { return !w.archived; });
    const archived = DB.workspaces.filter(function (w) { return w.archived; });
    const pending = DB.approvals.filter(function (a) { return a.status === 'pending'; }).length;
    const running = DB.plans.filter(function (r) { return r.status === 'running'; }).length;

    const stat = function (k, v, extra, ico) {
      return '<div class="stat"><div class="k">' + k + UI.icon(ico) + '</div><div class="v">' + v + (extra || '') + '</div></div>';
    };

    const card = function (w) {
      return '<article class="ws-card" data-ws="' + w.id + '" tabindex="0" role="link" aria-label="打开工作区 ' + UI.esc(w.name) + '">' +
        '<div class="ws-top">' +
        '<span class="ws-ico">' + UI.icon('folder') + '</span>' +
        '<div class="grow">' +
        '<div class="row" style="gap:6px"><div class="ws-name">' + UI.esc(w.name) + '</div>' +
        (w.pinned ? '<span class="ws-pin" title="置顶">' + UI.icon('bookmark') + '</span>' : '') + '</div>' +
        '<div class="ws-goal">' + UI.esc(w.goal) + '</div>' +
        '</div>' +
        '<button class="mini-icon-btn" data-ws-menu="' + w.id + '" aria-label="工作区操作">' + UI.icon('more') + '</button>' +
        '</div>' +
        '<div class="ws-ticks">' +
        w.tickers.map(function (t) { return '<span class="chip mono">' + UI.esc(t.code) + '<span style="font-family:var(--sans);color:var(--faint);font-weight:500">' + UI.esc(t.name) + '</span></span>'; }).join('') +
        (w.tickers.length ? '' : '<span class="chip outline">无固定标的</span>') +
        '</div>' +
        '<div class="ws-foot"><span>' + w.threads + ' 会话 · ' + w.plans + ' 任务 · ' + w.files + ' 文件</span>' +
        '<span class="row" style="gap:6px">更新 ' + UI.esc(w.updated) + '<span class="arrow">' + UI.icon('arrowRight') + '</span></span></div>' +
        '</article>';
    };

    return '<div class="page">' +
      '<div class="page-head">' +
      '<div><div class="eyebrow">' + UI.icon('grid') + '研究工作区</div>' +
      '<h1>你的研究工作台</h1>' +
      '<div class="head-sub">每个工作区拥有独立的文件树、记忆与会话历史 · 对话与任务共享同一套来源与产物</div></div>' +
      '<div class="page-actions">' +
      '<button class="btn" data-archived-jump>' + UI.icon('archive') + '归档</button>' +
      '<button class="btn primary" data-new-ws>' + UI.icon('plus') + '新建工作区</button>' +
      '</div></div>' +
      '<div class="stat-grid">' +
      stat('活跃工作区', String(active.length), '<small>个</small>', 'folder') +
      stat('进行中的任务', String(running), '<span class="up">实时</span>', 'activity') +
      stat('待审批', String(pending), '<span class="warn">需处理</span>', 'checkCircle') +
      stat('MCP 服务', String(DB.connectors.length), '<small>个</small>', 'globe') +
      '</div>' +
      '<div class="ws-grid">' + active.map(card).join('') + '</div>' +
      (archived.length ? '<details class="archived-block" id="archived-block"><summary>' + UI.icon('chevronRight') + '已归档工作区（' + archived.length + '）</summary>' +
        '<div class="ws-grid archived-grid">' + archived.map(card).join('') + '</div></details>' : '') +
      '</div>';
  },

  mount: function (view) {
    view.addEventListener('click', function (e) {
      const menu = e.target.closest('[data-ws-menu]');
      if (menu) {
        e.stopPropagation();
        const ws = DB.workspaces.find(function (w) { return w.id === menu.getAttribute('data-ws-menu'); });
        if (ws) openWorkspaceMenu(ws);
        return;
      }
      const card = e.target.closest('[data-ws]');
      if (card) { location.hash = '#/workspace/' + card.getAttribute('data-ws'); return; }
      if (e.target.closest('[data-new-ws]')) { openCreateWorkspace(); return; }
      if (e.target.closest('[data-archived-jump]')) {
        const block = document.getElementById('archived-block');
        if (block) { block.open = true; block.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        else UI.toast('当前没有归档工作区', 'warn');
      }
    });

    view.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      const card = e.target.closest('[data-ws]');
      if (card) location.hash = '#/workspace/' + card.getAttribute('data-ws');
    });
  }
};

function openCreateWorkspace() {
  UI.modal({
    title: '新建工作区',
    subtitle: '工作区是文件、记忆与运行的最小隔离单元。',
    body: '<div class="stack-16">' +
      '<div class="field"><label>工作区名称 <span class="req">*</span></label><input type="text" id="ws-name" placeholder="例如：光伏 · 供需与盈利跟踪" maxlength="40"><span class="input-error" id="err-name">请输入工作区名称</span></div>' +
      '<div class="field"><label>研究目标</label><textarea id="ws-goal" placeholder="描述这个工作区要回答的问题、覆盖范围与产出"></textarea></div>' +
      '<div class="field"><label>关注标的</label><input type="text" id="ws-tickers" placeholder="代码或名称，逗号分隔，例如 600519.SH, 300750.SZ"><span class="hint">检索与取数时会优先提示这些标的；可留空。</span></div>' +
      '<div class="notice">' + UI.icon('info') + '<div>原型会直接在当前页面创建工作区；不会调用后端。</div></div>' +
      '</div>',
    actions: [
      { label: '取消', cls: 'ghost' },
      {
        label: '创建工作区', cls: 'primary',
        onClick: function (dialog) {
          const name = dialog.querySelector('#ws-name').value.trim();
          if (!name) {
            dialog.querySelector('#err-name').classList.add('show');
            dialog.querySelector('#ws-name').focus();
            return false;
          }
          const goal = dialog.querySelector('#ws-goal').value.trim() || '尚未填写研究目标。';
          const raw = dialog.querySelector('#ws-tickers').value.trim();
          const list = raw ? raw.split(/[,，;；]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
          DB.workspaces.unshift({
            id: 'ws-' + Date.now(),
            name: name,
            goal: goal,
            tickers: list.map(function (code) { return { code: code.toUpperCase(), name: '' }; }),
            threads: 0, runs: 0, files: 0,
            updated: '刚刚', updatedAt: '刚刚', pinned: false, archived: false
          });
          UI.toast('工作区「' + UI.esc(name) + '」已创建（原型模拟）');
          window.rerender();
        }
      }
    ]
  });
}

function openWorkspaceMenu(ws) {
  UI.modal({
    title: '工作区设置',
    subtitle: ws.name,
    body: '<div class="stack-16">' +
      '<div class="field"><label>名称</label><input type="text" id="ws-rename" value="' + UI.esc(ws.name) + '"></div>' +
      '<div class="field"><label>研究目标</label><textarea id="ws-goal-edit">' + UI.esc(ws.goal) + '</textarea></div>' +
      '<div class="field"><label>关注标的</label><input type="text" id="ws-ticks-edit" value="' + UI.esc(ws.tickers.map(function (t) { return t.code; }).join(', ')) + '" placeholder="600519.SH, 300750.SZ"><span class="hint">逗号分隔；检索与发起运行时优先提示这些标的。</span></div>' +
      '<div class="row" style="justify-content:space-between;padding:10px 12px;border:1px solid var(--line-soft);border-radius:9px;background:var(--panel-soft)">' +
      '<div><div style="font-size:12px;font-weight:650">置顶工作区</div><div class="tiny muted" style="margin-top:2px">置顶后会出现在列表最前。</div></div>' +
      '<button class="switch" role="switch" aria-checked="' + (ws.pinned ? 'true' : 'false') + '" id="ws-pin-toggle"></button>' +
      '</div>' +
      '</div>',
    footerText: '<button class="text-btn danger" id="ws-archive-btn">' + UI.icon('archive') + '归档该工作区</button>',
    actions: [
      { label: '取消', cls: 'ghost' },
      {
        label: '保存', cls: 'primary',
        onClick: function (dialog) {
          const name = dialog.querySelector('#ws-rename').value.trim();
          if (!name) return false;
          ws.name = name;
          ws.goal = dialog.querySelector('#ws-goal-edit').value.trim() || ws.goal;
          const raw = dialog.querySelector('#ws-ticks-edit').value.trim();
          const codes = raw ? raw.split(/[,，;；]/).map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean) : [];
          const old = ws.tickers.reduce(function (m, t) { m[t.code] = t.name; return m; }, {});
          ws.tickers = codes.map(function (code) { return { code: code, name: old[code] || '' }; });
          ws.pinned = dialog.querySelector('#ws-pin-toggle').getAttribute('aria-checked') === 'true';
          UI.toast('工作区设置已保存（原型模拟）');
          window.rerender();
        }
      }
    ],
    onMount: function (dialog, close) {
      const toggle = dialog.querySelector('#ws-pin-toggle');
      toggle.addEventListener('click', function () {
        toggle.setAttribute('aria-checked', toggle.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
      });
      dialog.querySelector('#ws-archive-btn').addEventListener('click', function () {
        close();
        UI.confirm({
          title: '归档工作区',
          message: '归档后工作区将移入「已归档」，会话与产物仍可访问。',
          confirmText: '确认归档', danger: true,
          onConfirm: function () {
            ws.archived = true;
            UI.toast('已归档「' + UI.esc(ws.name) + '」');
            window.rerender();
          }
        });
      });
    }
  });
}
