window.UI = (function () {
  const ICONS = {
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    play: '<path d="M7.5 4.8v14.4L19.5 12z"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6"/><path d="M4.5 11.5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6"/>',
    checkCircle: '<path d="M8.6 12.2l2.3 2.3 4.6-4.9"/><circle cx="12" cy="12" r="8.5"/>',
    flask: '<path d="M9.3 3.5h5.4M10 3.5v5.3L4.9 17.9a2 2 0 0 0 1.8 3.1h10.6a2 2 0 0 0 1.8-3.1L14 8.8V3.5"/><path d="M7.2 14.2h9.6"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12.7 16V8M17.3 16v-6"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.8 12H2.4M21.6 12h-2.4M6.9 6.9 5.2 5.2M18.8 18.8l-1.7-1.7M17.1 6.9l1.7-1.7M5.2 18.8l1.7-1.7"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8.2v.2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    bell: '<path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 5 2 6 2 6H4.5s2-1 2-6"/><path d="M10 19.5a2.2 2.2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevronRight: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
    chevronLeft: '<path d="M15 5.5 8.5 12 15 18.5"/>',
    chevronDown: '<path d="M5.5 9 12 15.5 18.5 9"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUpRight: '<path d="M7 17 17 7M9 7h8v8"/>',
    folder: '<path d="M3.5 6.8a1.7 1.7 0 0 1 1.7-1.7h4l2 2.3h7.6a1.7 1.7 0 0 1 1.7 1.7v8.7a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7z"/>',
    file: '<path d="M6.5 3.5h7l4.5 4.5V20a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M13 3.5V8.5h5"/>',
    doc: '<path d="M6.5 3.5h7l4.5 4.5V20a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M13 3.5V8.5h5M8.8 13h6.4M8.8 16.4h4.4"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="M5 12.5l4.4 4.4L19 6.8"/>',
    alert: '<path d="M12 3.5 21 20H3z"/><path d="M12 9.5v4.6M12 17.2v.2"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.2-4.6L4 8.5"/><path d="M4 4.5v4h4"/><path d="M4 13a8 8 0 0 0 14.2 4.6L20 15.5"/><path d="M20 19.5v-4h-4"/>',
    send: '<path d="M20 4 10.5 20l-1.8-7.7L4 10.2z"/><path d="M20 4 8.7 12.3"/>',
    paperclip: '<path d="M20 11.5 11 20.5a5 5 0 0 1-7-7l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7L8.7 18.2a1.7 1.7 0 0 1-2.4-2.4l8.4-8.4"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
    edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    spark: '<path d="M12 3.5l1.8 5.2L19 10.5l-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z"/><path d="M18.6 15.2l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"/>',
    user: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/>',
    link: '<path d="M10.2 13.8a4.2 4.2 0 0 0 6 0l2.6-2.6a4.2 4.2 0 0 0-6-6l-1.4 1.4"/><path d="M13.8 10.2a4.2 4.2 0 0 0-6 0l-2.6 2.6a4.2 4.2 0 0 0 6 6l1.4-1.4"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="9.8" y="9.8" width="4.4" height="4.4" rx="1"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="4" ry="8.5"/><path d="M3.8 9h16.4M3.8 15h16.4"/>',
    upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4.5 16.5v3h15v-3"/>',
    shield: '<path d="M12 3.2 19.5 6v6c0 4.5-3.2 7.5-7.5 9-4.3-1.5-7.5-4.5-7.5-9V6z"/><path d="M9 12l2.2 2.2L15.5 9.7"/>',
    wrench: '<path d="M15.5 3.8a4.6 4.6 0 0 0-5.9 5.9L3.8 15.5l4.7 4.7 5.8-5.8a4.6 4.6 0 0 0 5.9-5.9l-2.9 2.9-2.6-2.6z"/>',
    archive: '<rect x="3.5" y="4" width="17" height="4" rx="1.2"/><path d="M5 8v11a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8M10 12h4"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12 20 3M17 3h3v3"/>',
    layers: '<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="M3 12.5 12 17l9-4.5M3 17 12 21.5 21 17"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    activity: '<path d="M3 12h4l2.5-6 4.5 12 2.5-6h4.5"/>',
    zap: '<path d="M13 2.5 4.5 14H11l-1 7.5L19.5 10H13z"/>',
    more: '<circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.7a4 4 0 0 1 8 0v2.8"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/><path d="M10.2 11v5.5M13.8 11v5.5"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    bookmark: '<path d="M6.5 3.5h11v17L12 16.5 6.5 20.5z"/>',
    list: '<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12"/><circle cx="4" cy="6.5" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="17.5" r="1"/>'
  };

  function icon(name, cls) {
    const path = ICONS[name] || ICONS.info;
    return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }

  function decorateIcons(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-ico]').forEach(function (el) {
      const name = el.getAttribute('data-ico');
      el.removeAttribute('data-ico');
      el.innerHTML = icon(name);
      if (el.classList.contains('rail-ico')) el.firstChild.style.width = '17px';
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const STATUS = {
    succeeded: { label: '已完成', tone: 'ok' },
    running: { label: '运行中', tone: 'run' },
    waiting: { label: '等待审批', tone: 'wait' },
    waiting_approval: { label: '待审批', tone: 'wait' },
    pending: { label: '未开始', tone: 'idle' },
    ready: { label: '就绪', tone: 'run' },
    queued: { label: '排队中', tone: 'idle' },
    skipped: { label: '已跳过', tone: 'idle' },
    failed: { label: '失败', tone: 'bad' },
    cancelled: { label: '已取消', tone: 'idle' },
    approved: { label: '已通过', tone: 'ok' },
    rejected: { label: '已驳回', tone: 'bad' },
    expired: { label: '已过期', tone: 'bad' },
    overdue: { label: '已超时', tone: 'bad' },
    online: { label: '在线', tone: 'ok' },
    ok: { label: '可用', tone: 'ok' },
    idle: { label: '已停用', tone: 'idle' },
    connected: { label: '已连接', tone: 'ok' },
    degraded: { label: '降级', tone: 'wait' },
    down: { label: '异常', tone: 'bad' },
    bad: { label: '不可用', tone: 'bad' },
    warn: { label: '降级', tone: 'wait' },
    p1: { label: 'P1', tone: 'violet' },
    planned: { label: 'P1 规划', tone: 'violet' },
    screen: { label: '初筛稿', tone: 'wait' },
    revising: { label: '修订中', tone: 'wait' },
    blocked: { label: '受阻', tone: 'bad' }
  };

  function badge(status, label, extra) {
    const m = STATUS[status] || { label: status, tone: 'idle' };
    return '<span class="badge ' + m.tone + ' ' + (extra || '') + '"><i class="d"></i>' + esc(label || m.label) + '</span>';
  }

  function posture(p) {
    if (!p || p === '—') return '<span class="badge idle">无结论就绪度</span>';
    if (p === 'review-ready') return '<span class="posture">' + icon('shield') + '审核就绪</span>';
    if (p === 'screen-grade') return '<span class="posture screen">' + icon('clock') + '初筛稿</span>';
    if (p === 'blocked') return '<span class="posture blocked">' + icon('alert') + '受阻</span>';
    return '<span class="posture">' + esc(p) + '</span>';
  }

  const STEP_TYPES = {
    agent: { label: 'Agent', cls: 'agent', ico: 'spark' },
    tool: { label: 'Tool', cls: 'tool', ico: 'wrench' },
    gate: { label: 'Gate', cls: 'gate', ico: 'shield' },
    human: { label: 'Human', cls: 'human', ico: 'user' },
    approval: { label: 'Approval', cls: 'human', ico: 'user' },
    job: { label: 'Job', cls: 'tool', ico: 'cpu' }
  };

  function stepType(type) {
    const m = STEP_TYPES[type] || STEP_TYPES.tool;
    const toneCls = type === 'agent' ? 'violet' : type === 'gate' ? 'amber' : (type === 'human' || type === 'approval') ? 'green' : 'blue';
    return '<span class="chip ' + toneCls + '" style="height:20px;font-size:10px;padding:0 7px">' + esc(m.label) + '</span>';
  }

  const SOURCE_TYPES = {
    data: { label: '数据', cls: 'tool-ico data', ico: 'database' },
    document: { label: '文档', cls: 'tool-ico doc', ico: 'doc' },
    web: { label: '网页', cls: 'tool-ico web', ico: 'globe' },
    upload: { label: '上传', cls: 'tool-ico doc', ico: 'upload' }
  };

  function sourceIcon(type) {
    const m = SOURCE_TYPES[type] || SOURCE_TYPES.data;
    return '<span class="' + m.cls + '">' + icon(m.ico) + '</span>';
  }

  function sourceLabel(type) {
    return (SOURCE_TYPES[type] || SOURCE_TYPES.data).label;
  }

  function citeChip(sourceId, label) {
    return '<button class="cite wide" data-source="' + esc(sourceId) + '" title="查看来源" style="width:auto;padding:0 6px;font-size:9.5px;vertical-align:1px">' + esc(label || '来源') + '</button>';
  }

  /* ------------------------------- toast ------------------------------- */

  function toast(message, type) {
    const host = document.getElementById('toasts');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' warn' : type === 'error' ? ' error' : '');
    const ico = type === 'warn' ? 'alert' : type === 'error' ? 'alert' : 'check';
    el.innerHTML = '<span class="t-ico">' + icon(ico) + '</span><div class="t-body">' + message + '</div><button class="t-close" aria-label="关闭">' + icon('x') + '</button>';
    host.appendChild(el);
    const close = function () {
      if (!el.parentNode) return;
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 200);
    };
    el.querySelector('.t-close').addEventListener('click', close);
    setTimeout(close, 3600);
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板'); }, function () { toast('复制失败，请手动选择文本', 'warn'); });
    } else {
      toast('当前环境不支持剪贴板，请手动复制', 'warn');
    }
  }

  /* ------------------------------ overlays ----------------------------- */

  const stack = [];
  let modalEl = null;

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && stack.length) {
      e.preventDefault();
      stack[stack.length - 1].close();
    }
  });

  function pushCloser(closeFn) {
    const entry = {
      close: function () {
        const i = stack.indexOf(entry);
        if (i >= 0) stack.splice(i, 1);
        closeFn();
      }
    };
    stack.push(entry);
    return entry;
  }

  function modal(opts) {
    if (modalEl) {
      const old = stack.find(function (e) { return e.modal; });
      if (old) old.close();
    }
    const root = document.getElementById('modal-root');
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const actionHtml = (opts.actions || []).map(function (a, i) {
      return '<button type="button" class="btn ' + (a.cls || '') + '" data-act="' + i + '">' + (a.icon ? icon(a.icon) : '') + esc(a.label) + '</button>';
    }).join('');
    overlay.innerHTML =
      '<div class="modal ' + (opts.wide ? 'wide' : '') + ' ' + (opts.cls || '') + '" role="dialog" aria-modal="true" aria-label="' + esc(opts.title) + '">' +
      '<div class="modal-head"><div><div class="mh-t">' + esc(opts.title) + '</div>' + (opts.subtitle ? '<div class="mh-s">' + opts.subtitle + '</div>' : '') + '</div>' +
      '<button type="button" class="mini-icon-btn" data-close aria-label="关闭">' + icon('x') + '</button></div>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      ((opts.actions || []).length || opts.footerText ? '<div class="modal-foot">' + (opts.footerText ? '<span class="left">' + opts.footerText + '</span>' : '') + '<div class="row">' + actionHtml + '</div></div>' : '') +
      '</div>';
    root.appendChild(overlay);
    decorateIcons(overlay);

    const dialog = overlay.querySelector('.modal');
    const close = function () {
      overlay.remove();
      if (modalEl === overlay) modalEl = null;
      if (document.body) document.body.style.overflow = '';
    };
    const entry = pushCloser(close);
    entry.modal = true;
    modalEl = overlay;
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay && opts.dismissible !== false) entry.close(); });
    overlay.querySelector('[data-close]').addEventListener('click', function () { entry.close(); });

    (opts.actions || []).forEach(function (a, i) {
      const btn = overlay.querySelector('[data-act="' + i + '"]');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (typeof a.onClick === 'function') {
          const keep = a.onClick(dialog, entry.close, overlay);
          if (keep === false) return;
        }
        if (a.keepOpen) return;
        if (a.close !== false) entry.close();
      });
    });

    if (opts.onMount) opts.onMount(dialog, entry.close);
    const focusTarget = overlay.querySelector('.modal-body input:not([type=radio]), .modal-body textarea, .modal-foot .btn.primary, .modal-foot .btn.danger');
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 40);
    return entry;
  }

  let drawerEntry = null;

  function drawer(opts) {
    if (drawerEntry) drawerEntry.close();
    const root = document.getElementById('drawer-root');
    const overlay = document.createElement('div');
    overlay.className = 'drawer-overlay';
    const overlayEntry = document.createElement('div');
    overlayEntry.className = 'drawer ' + (opts.wide ? 'wide' : '');
    overlayEntry.setAttribute('role', 'dialog');
    overlayEntry.setAttribute('aria-modal', 'true');
    overlayEntry.innerHTML =
      '<div class="drawer-head"><div class="grow"><div class="dh-t">' + opts.title + '</div>' +
      (opts.subtitle ? '<div class="dh-s">' + opts.subtitle + '</div>' : '') + '</div>' +
      '<button class="mini-icon-btn" data-close aria-label="关闭">' + icon('x') + '</button></div>' +
      '<div class="drawer-body">' + (opts.body || '') + '</div>' +
      (opts.footer ? '<div class="drawer-foot">' + opts.footer + '</div>' : '');
    root.appendChild(overlay);
    root.appendChild(overlayEntry);
    decorateIcons(overlayEntry);

    const close = function () {
      overlay.remove();
      overlayEntry.remove();
      if (drawerEntry) drawerEntry = null;
    };
    const entry = pushCloser(close);
    drawerEntry = entry;
    overlay.addEventListener('click', function () { entry.close(); });
    overlayEntry.querySelector('[data-close]').addEventListener('click', function () { entry.close(); });
    if (opts.onMount) opts.onMount(overlayEntry, entry.close);
    return entry;
  }

  function confirmDialog(opts) {
    return modal({
      title: opts.title || '确认操作',
      body: '<p style="font-size:12.5px;line-height:1.7;color:var(--ink-2)">' + opts.message + '</p>' +
        (opts.note ? '<div class="notice amber" style="margin-top:12px">' + icon('alert') + '<div>' + opts.note + '</div></div>' : ''),
      actions: [
        { label: '取消', cls: 'ghost' },
        {
          label: opts.confirmText || '确认', cls: opts.danger ? 'danger' : 'primary',
          onClick: function () { if (opts.onConfirm) opts.onConfirm(); }
        }
      ]
    });
  }

  /* ---------------------------- shared views --------------------------- */

  function paramsJson(p) {
    if (!p) return '—';
    return JSON.stringify(p, null, 2);
  }

  function openSource(sourceId) {
    const s = window.DB.getSource(sourceId);
    if (!s) { toast('未找到该来源记录', 'warn'); return; }
    const isData = s.type === 'data';
    const cite = window.DB.report.citations.find(function (c) { return c.sourceId === s.id; });
    const meta = [];
    meta.push('<span class="chip mono">' + esc(s.id) + '</span>');
    meta.push('<span class="chip">' + esc(isData ? (s.source === 'hithink_fuyao' ? '同花顺 fuyao' : s.source) : s.source === 'financekb' ? 'financekb' : '公开网页') + '</span>');
    meta.push('<span class="badge ' + (s.type === 'data' || s.type === 'document' ? 'ok' : 'run') + '">' + esc(s.status || '已验证') + '</span>');
    if (cite) meta.push('<span class="chip green">报告引用 [' + cite.n + ']</span>');

    const kv = [];
    if (isData) {
      kv.push(['gateway tool', s.tool]);
      kv.push(['endpoint', s.endpoint]);
      kv.push(['as-of', s.asOf]);
      kv.push(['fetched_at', s.fetchedAt]);
      kv.push(['freshness', s.freshness]);
      kv.push(['pit_quality', s.pit]);
      kv.push(['request_id', s.requestId]);
      kv.push(['cache_hit', s.cache ? 'true' : 'false']);
      kv.push(['result_hash', s.hash]);
    } else if (s.type === 'document') {
      kv.push(['doc_id', s.docId]);
      kv.push(['chunk', s.chunkId || '—']);
      kv.push(['publisher', s.publisher]);
      kv.push(['published_at', s.publishedAt || '未知']);
      kv.push(['score', String(s.score)]);
      kv.push(['retrieved_at', s.fetchedAt]);
      kv.push(['result_hash', s.hash]);
    } else {
      kv.push(['url', s.url]);
      kv.push(['fetched_at', s.fetchedAt]);
      kv.push(['result_hash', s.hash]);
    }

    const body =
      '<div class="source-detail">' +
      '<div class="kv-grid">' + kv.map(function (r) {
        return '<div><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div></div>';
      }).join('') + '</div>' +
      (isData ? '<div class="msec" style="margin-top:14px"><div class="msec-title">' + icon('list') + '请求参数</div><pre class="code-block">' + esc(paramsJson(s.params)) + '</pre></div>' : '') +
      '<div class="msec" style="margin-top:14px"><div class="msec-title">' + icon('doc') + '原文摘录</div><div class="quote-block">' + esc(s.snippet) + '</div></div>' +
      (s.warnings && s.warnings.length ? '<div class="gap-box" style="margin-top:12px">' + icon('alert') + '<div>' + s.warnings.map(esc).join('<br>') + '</div></div>' : '') +
      '<div class="notice" style="margin-top:12px">' + icon('shield') + '<div>来源只读。任何结论改动后都需要重新运行 provenance 与引用覆盖门禁。</div></div>' +
      '</div>';

    const footer = isData
      ? '<button class="btn subtle" data-copy>' + icon('copy') + '复制 request_id</button>' +
      (cite ? '<button class="btn primary" data-jump>在报告中定位 [' + cite.n + ']</button>' : '')
      : '<button class="btn subtle" data-copy>' + icon('copy') + '复制定位符</button>' +
      (cite ? '<button class="btn primary" data-jump>在报告中定位 [' + cite.n + ']</button>' : '');

    drawer({
      title: '<span class="row" style="gap:9px">' + sourceIcon(s.type) + '<span>' + esc(s.title) + '</span></span>',
      subtitle: meta.join(''),
      body: body,
      footer: footer,
      onMount: function (el, close) {
        const copyBtn = el.querySelector('[data-copy]');
        if (copyBtn) copyBtn.addEventListener('click', function () { copy(isData ? s.requestId : (s.chunkId || s.docId || s.url)); });
        const jump = el.querySelector('[data-jump]');
        if (jump) jump.addEventListener('click', function () {
          close();
          const draftHash = '#/drafts/main';
          if (location.hash !== draftHash) location.hash = draftHash;
          setTimeout(function () {
            const target = document.querySelector('[data-cite-n="' + cite.n + '"]');
            if (target) {
              target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              target.classList.add('flash');
              setTimeout(function () { target.classList.remove('flash'); }, 1600);
            }
          }, location.hash === draftHash ? 120 : 420);
        });
      }
    });
  }

  function openArtifact(art) {
    drawer({
      title: '<span class="row" style="gap:9px">' + sourceIcon('data') + '<span>' + esc(art.name) + '</span></span>',
      subtitle: '<span class="chip mono">' + esc(art.path) + '</span><span class="chip">' + esc(art.size) + '</span>',
      body:
        '<div class="kv-grid">' +
        '<div><div class="k">类型</div><div class="v">' + esc(art.meta) + '</div></div>' +
        '<div><div class="k">产出自任务</div><div class="v">' + esc(art.task || art.step || '—') + '</div></div>' +
        '<div><div class="k">content hash</div><div class="v">' + esc(art.hash) + '</div></div>' +
        '<div><div class="k">存储</div><div class="v">MinIO / artifacts</div></div>' +
        '</div>' +
        '<div class="notice" style="margin-top:14px">' + icon('info') + '<div>原型仅展示产物元数据。实际工作台中由 <span class="mono">GET /api/v1/artifacts/{id}</span> 返回内容或下载链接。</div></div>',
      footer: '<button class="btn subtle" data-copy>' + icon('copy') + '复制哈希</button><button class="btn primary" data-download>' + icon('download') + '下载产物</button>',
      onMount: function (el) {
        el.querySelector('[data-copy]').addEventListener('click', function () { copy(art.hash); });
        el.querySelector('[data-download]').addEventListener('click', function () { toast('已创建下载链接（原型模拟）'); });
      }
    });
  }

  function openFile(file, folder) {
    const body =
      '<div class="kv-grid">' +
      '<div><div class="k">所在目录</div><div class="v">' + esc(folder) + '</div></div>' +
      '<div><div class="k">大小</div><div class="v">' + esc(file.size) + '</div></div>' +
      '<div><div class="k">类型</div><div class="v">' + esc(file.kind) + '</div></div>' +
      '<div><div class="k">备注</div><div class="v">' + esc(file.note || '—') + '</div></div>' +
      '</div>' +
      (file.preview
        ? '<div class="msec" style="margin-top:14px"><div class="msec-title">' + icon('doc') + '预览（原型节选）</div><pre class="code-block" style="max-height:320px;overflow:auto">' + esc(file.preview) + '</pre></div>'
        : '<div class="gap-box" style="margin-top:14px">' + icon('info') + '<div>该文件为二进制格式，原型环境不做解析预览。实际工作台将由后端转换后展示。</div></div>');
    drawer({
      title: '<span class="row" style="gap:9px">' + sourceIcon(file.kind === 'pdf' || file.kind === 'docx' ? 'upload' : 'document') + '<span>' + esc(file.name) + '</span></span>',
      subtitle: '<span class="chip">工作区文件</span><span class="chip mono">' + esc(file.kind.toUpperCase()) + '</span>',
      body: body,
      wide: true,
      footer: '<button class="btn subtle" data-copy>' + icon('copy') + '复制路径</button><button class="btn primary" data-download>' + icon('download') + '下载</button>',
      onMount: function (el, close) {
        el.querySelector('[data-copy]').addEventListener('click', function () { copy('ws-moutai/' + folder + '/' + file.name); });
        el.querySelector('[data-download]').addEventListener('click', function () { toast('已创建下载链接（原型模拟）'); });
      }
    });
  }

  /* ------------------------------- charts ------------------------------ */

  let gradientSeq = 0;

  function lineChart(values, opts) {
    const o = opts || {};
    const w = o.w || 320;
    const h = o.h || 100;
    const pad = o.pad == null ? 7 : o.pad;
    const stroke = o.stroke || '#1f7259';
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = (max - min) || 1;
    const x = function (i) { return pad + i * (w - 2 * pad) / Math.max(values.length - 1, 1); };
    const y = function (v) { return h - pad - (v - min) / span * (h - 2 * pad); };
    const pts = values.map(function (v, i) { return [x(i), y(v)]; });
    let d = '';
    pts.forEach(function (p, i) { d += (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); });
    const area = d + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + (h - pad) + ' L' + pad + ',' + (h - pad) + ' Z';
    const id = 'lc' + (++gradientSeq);
    return '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + stroke + '" stop-opacity="0.2"/><stop offset="100%" stop-color="' + stroke + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="2.5" fill="' + stroke + '"/>' +
      '</svg>';
  }

  function barChart(values, labels, opts) {
    const o = opts || {};
    const h = o.h || 130;
    const pad = 10;
    const max = Math.max.apply(null, values.map(Math.abs));
    const bars = values.map(function (v, i) {
      const height = Math.max(3, Math.abs(v) / max * (h - pad * 2 - 12));
      const isNeg = v < 0;
      const baseline = h / 2;
      const top = isNeg ? baseline + 2 : baseline - 2 - height;
      const color = isNeg ? '#c08a3a' : '#2c7a60';
      const x = 8 + i * (100 / values.length);
      return '<g><rect x="' + x + '%" y="' + top + '" width="' + (70 / values.length) + '%" height="' + height + '" rx="2" fill="' + color + '" opacity="0.9"/>' +
        (labels ? '<text x="' + (x + 35 / values.length) + '%" y="' + (h - 2) + '" text-anchor="middle" font-size="8" fill="#8c9a93" font-family="Segoe UI">' + esc(labels[i]) + '</text>' : '') +
        '</g>';
    }).join('');
    return '<svg viewBox="0 0 100 ' + h + '" class="big-chart" preserveAspectRatio="none" style="height:' + h + 'px">' +
      '<line x1="0" y1="' + (h / 2) + '" x2="100" y2="' + (h / 2) + '" stroke="#e0e7e2" stroke-width="0.5"/>' + bars + '</svg>';
  }

  function closeOverlays() {
    while (stack.length) stack[stack.length - 1].close();
    if (drawerEntry) drawerEntry.close();
    modalEl = null;
    document.body.style.overflow = '';
  }

  return {
    icon: icon, decorateIcons: decorateIcons, esc: esc,
    badge: badge, posture: posture, stepType: stepType,
    sourceIcon: sourceIcon, sourceLabel: sourceLabel, citeChip: citeChip,
    toast: toast, copy: copy,
    modal: modal, drawer: drawer, closeOverlays: closeOverlays, confirm: confirmDialog,
    openSource: openSource, openArtifact: openArtifact, openFile: openFile,
    lineChart: lineChart, barChart: barChart,
    statusMap: STATUS
  };
})();
