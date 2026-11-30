window.Pages = window.Pages || {};

Pages.mcp = (function () {
  const state = { openId: null };

  function connectors() {
    return DB.connectors;
  }

  function byId(id) {
    return connectors().find(function (c) { return c.id === id; });
  }

  function statusKey(c) {
    if (!c.enabled) return 'idle';
    if (c.status === 'ok' || c.status === 'connected') return 'ok';
    if (c.status === 'degraded') return 'degraded';
    if (c.status === 'down' || c.status === 'error' || c.status === 'bad') return 'down';
    return c.status || 'idle';
  }

  function statusLabel(c) {
    const k = statusKey(c);
    if (k === 'idle') return '已关闭';
    if (k === 'ok') return '已连接';
    if (k === 'degraded') return '已连接 · 降级';
    if (k === 'down') return '连接失败';
    return k;
  }

  function enabledToolCount(c) {
    return (c.toolList || []).filter(function (t) { return t.enabled; }).length;
  }

  function slugFrom(name, url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '').replace(/^mcp\./, '').split('.')[0];
      if (/^[a-z][a-z0-9-]{1,31}$/.test(host)) return host;
    } catch (e) { /* ignore */ }
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return /^[a-z][a-z0-9-]{1,31}$/.test(s) ? s : 'mcp';
  }

  function uniqueId(base) {
    let id = base;
    let n = 2;
    while (byId(id)) { id = base + '-' + n; n += 1; }
    return id;
  }

  function toolsHtml(c) {
    const tools = c.toolList || [];
    if (!tools.length) {
      return '<div class="mcp-tools-empty">还没有工具。重连后会从服务拉取。</div>';
    }
    return tools.map(function (t) {
      return '<label class="mcp-tool">' +
        '<input type="checkbox" data-tool-toggle="' + UI.esc(c.id) + '" data-tool-name="' + UI.esc(t.name) + '"' + (t.enabled ? ' checked' : '') + '>' +
        '<span class="mono">' + UI.esc(t.name) + '</span>' +
        (t.desc ? '<span class="muted">' + UI.esc(t.desc) + '</span>' : '') +
        '</label>';
    }).join('');
  }

  function rowHtml(c) {
    const k = statusKey(c);
    const open = c.id === state.openId;
    const n = (c.toolList || []).length;
    const on = enabledToolCount(c);
    return '<article class="mcp-server' + (open ? ' open' : '') + '">' +
      '<div class="mcp-server-head">' +
      '<button type="button" class="mcp-server-main" data-mcp-open="' + UI.esc(c.id) + '" aria-expanded="' + open + '">' +
      '<i class="mcp-dot ' + k + '" aria-hidden="true"></i>' +
      '<span class="mcp-server-text">' +
      '<span class="mcp-server-name">' + UI.esc(c.name) +
      (c.builtin ? '<span class="mcp-tag">内置</span>' : '') +
      '</span>' +
      '<span class="mcp-server-meta">' + UI.esc(statusLabel(c)) +
      ' · ' + (c.transport === 'sse' ? 'SSE' : 'HTTP') +
      (n ? ' · ' + on + '/' + n + ' 工具' : '') +
      '</span></span>' +
      UI.icon('chevronDown') +
      '</button>' +
      '<button type="button" class="switch" role="switch" aria-checked="' + (c.enabled ? 'true' : 'false') +
      '" aria-label="' + (c.enabled ? '关闭 ' : '开启 ') + UI.esc(c.name) +
      '" data-mcp-toggle="' + UI.esc(c.id) + '"></button>' +
      '</div>' +
      (open
        ? '<div class="mcp-server-body">' +
          (c.lastError ? '<p class="mcp-err">' + UI.esc(c.lastError) + '</p>' : '') +
          (c.url ? '<p class="mcp-url mono">' + UI.esc(c.url) + '</p>' : '') +
          '<div class="mcp-tools">' + toolsHtml(c) + '</div>' +
          '<div class="mcp-server-actions">' +
          '<button type="button" class="btn xs" data-mcp-test="' + UI.esc(c.id) + '">' + UI.icon('refresh') + '重连</button>' +
          '<button type="button" class="btn xs" data-mcp-edit="' + UI.esc(c.id) + '">编辑</button>' +
          (c.builtin ? '' : '<button type="button" class="btn xs" data-mcp-delete="' + UI.esc(c.id) + '">删除</button>') +
          '</div></div>'
        : '') +
      '</article>';
  }

  function listHtml() {
    const rows = connectors();
    if (!rows.length) {
      return '<div class="empty" style="padding:40px 16px">' + UI.icon('globe') +
        '<strong>还没有 MCP</strong><span>添加一个 HTTP 或 SSE 服务，Agent 就能经网关调用它的工具。</span></div>';
    }
    return rows.map(rowHtml).join('');
  }

  function panelHtml() {
    return '<div class="mcp-gateway">' +
      '<div class="mcp-gateway-bar">' +
      '<span class="tiny muted">点开一行查看工具，开关控制是否加载。</span>' +
      '<button type="button" class="btn sm primary" data-mcp-add>' + UI.icon('plus') + '添加</button>' +
      '</div>' +
      '<div class="mcp-stack" id="mcp-list">' + listHtml() + '</div>' +
      '<p class="tiny muted mcp-gateway-note">全局限流 20 req / 60s · 连续 5 次失败熔断 60s。Agent 不直连 MCP。</p>' +
      '</div>';
  }

  function refreshList() {
    const list = document.querySelector('#mcp-list');
    if (list) list.innerHTML = listHtml();
  }

  function addFormBody(c) {
    const isEdit = !!c;
    return '<div class="field"><label>名称</label>' +
      '<input type="text" id="mcp-name" value="' + UI.esc(c ? c.name : '') + '" placeholder="例如 东财基金" autocomplete="off"></div>' +
      '<div class="field" style="margin-top:12px"><label>URL</label>' +
      '<input type="url" id="mcp-url" value="' + UI.esc(c ? (c.url || '') : '') + '" placeholder="https://mcp.example.com/mcp"></div>' +
      '<div class="form-grid-2" style="margin-top:12px">' +
      '<div class="field"><label>类型</label><select id="mcp-transport">' +
      '<option value="streamable_http"' + (!c || c.transport !== 'sse' ? ' selected' : '') + '>HTTP</option>' +
      '<option value="sse"' + (c && c.transport === 'sse' ? ' selected' : '') + '>SSE</option>' +
      '</select></div>' +
      '<div class="field"><label>密钥</label>' +
      '<input type="password" id="mcp-secret" placeholder="' + (isEdit ? '留空则不变' : '可选') + '" autocomplete="new-password"></div>' +
      '</div>' +
      (isEdit ? '<input type="hidden" id="mcp-id" value="' + UI.esc(c.id) + '">' : '');
  }

  function collectForm(dialog, isEdit) {
    const name = dialog.querySelector('#mcp-name').value.trim();
    const url = dialog.querySelector('#mcp-url').value.trim();
    const transport = dialog.querySelector('#mcp-transport').value;
    const secret = dialog.querySelector('#mcp-secret').value;
    if (!name || !url) { UI.toast('填写名称和 URL', 'warn'); return null; }
    if (transport !== 'streamable_http' && transport !== 'sse') {
      UI.toast('仅支持 HTTP / SSE', 'warn');
      return null;
    }
    const id = isEdit ? dialog.querySelector('#mcp-id').value : uniqueId(slugFrom(name, url));
    return { name: name, id: id, url: url, transport: transport, secret: secret };
  }

  function openAdd() {
    UI.modal({
      title: '添加 MCP',
      subtitle: 'HTTP 或 SSE',
      body: addFormBody(null),
      actions: [
        { label: '取消', cls: 'ghost' },
        {
          label: '添加', cls: 'primary', onClick: function (dialog, close) {
            const spec = collectForm(dialog, false);
            if (!spec) return false;
            const now = '刚刚';
            const c = {
              id: spec.id, name: spec.name, vendor: '用户接入', kind: 'community',
              category: '金融数据', status: 'ok', scope: '组织',
              transport: spec.transport, transportLabel: spec.transport === 'sse' ? 'SSE' : 'HTTP',
              url: spec.url, authType: spec.secret ? 'bearer' : 'none',
              auth: spec.secret ? 'Bearer · ••••••••' : '无',
              builtin: false, enabled: true, phase: 'P0',
              tools: 2, lastSync: now, latencyMs: 180, lastError: null,
              installedAt: now, owner: DB.user.name,
              description: '', permissions: ['经数据网关取数'], notes: '',
              toolList: [
                { name: spec.id + '__quote', desc: '行情快照', enabled: false },
                { name: spec.id + '__history', desc: '历史序列', enabled: false }
              ]
            };
            DB.connectors.push(c);
            state.openId = c.id;
            close();
            refreshList();
            UI.toast('已添加 ' + c.name);
          }
        }
      ]
    });
  }

  function openEdit(c) {
    UI.modal({
      title: '编辑 ' + c.name,
      body: addFormBody(c),
      actions: [
        { label: '取消', cls: 'ghost' },
        {
          label: '保存', cls: 'primary', onClick: function (dialog, close) {
            const spec = collectForm(dialog, true);
            if (!spec) return false;
            c.name = spec.name;
            c.url = spec.url;
            if (!c.builtin) c.transport = spec.transport;
            c.transportLabel = c.transport === 'sse' ? 'SSE' : 'HTTP';
            if (spec.secret) {
              c.authType = 'bearer';
              c.auth = 'Bearer · ••••••••';
            }
            close();
            refreshList();
            UI.toast('已保存');
          }
        }
      ]
    });
  }

  function confirmDelete(c) {
    UI.modal({
      title: '删除 ' + c.name + '？',
      body: '<p class="tiny muted" style="line-height:1.6">删除后 Agent 立刻看不到它的工具。内置服务不能删。</p>',
      actions: [
        { label: '取消', cls: 'ghost' },
        {
          label: '删除', cls: 'primary', onClick: function (dialog, close) {
            const i = DB.connectors.indexOf(c);
            if (i >= 0) DB.connectors.splice(i, 1);
            if (state.openId === c.id) state.openId = null;
            close();
            refreshList();
            UI.toast('已删除');
          }
        }
      ]
    });
  }

  function handleClick(e) {
    if (e.target.closest('[data-mcp-add]')) { openAdd(); return true; }

    const tog = e.target.closest('[data-mcp-toggle]');
    if (tog) {
      e.stopPropagation();
      const c = byId(tog.getAttribute('data-mcp-toggle'));
      if (!c) return true;
      c.enabled = !c.enabled;
      refreshList();
      return true;
    }

    const test = e.target.closest('[data-mcp-test]');
    if (test) {
      const c = byId(test.getAttribute('data-mcp-test'));
      if (!c) return true;
      if (c.status === 'down') {
        UI.toast(c.name + ' 连接失败', 'warn');
        return true;
      }
      c.lastSync = '刚刚';
      c.latencyMs = 90 + Math.floor(Math.random() * 200);
      UI.toast(c.name + ' 已连接');
      refreshList();
      return true;
    }

    const ed = e.target.closest('[data-mcp-edit]');
    if (ed) {
      const c = byId(ed.getAttribute('data-mcp-edit'));
      if (c) openEdit(c);
      return true;
    }

    const del = e.target.closest('[data-mcp-delete]');
    if (del) {
      const c = byId(del.getAttribute('data-mcp-delete'));
      if (c) confirmDelete(c);
      return true;
    }

    const open = e.target.closest('[data-mcp-open]');
    if (open) {
      const id = open.getAttribute('data-mcp-open');
      state.openId = state.openId === id ? null : id;
      refreshList();
      return true;
    }
    return false;
  }

  function handleChange(e) {
    const box = e.target.closest('[data-tool-toggle]');
    if (!box) return false;
    const c = byId(box.getAttribute('data-tool-toggle'));
    const name = box.getAttribute('data-tool-name');
    if (!c) return true;
    const t = (c.toolList || []).find(function (x) { return x.name === name; });
    if (!t) return true;
    t.enabled = box.checked;
    refreshList();
    return true;
  }

  function open(id) {
    if (id && byId(id)) state.openId = id;
  }

  return {
    panelHtml: panelHtml,
    handleClick: handleClick,
    handleChange: handleChange,
    open: open
  };
})();
