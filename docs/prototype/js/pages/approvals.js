window.Pages = window.Pages || {};

Pages.approvals = (function () {
  const state = { filter: 'pending', q: '' };

  const DECISIONS = {
    approve: {
      label: '通过并解锁',
      confirm: '确认通过',
      cls: 'primary',
      impact: '通过后服务端在事务内写决定并自动发起 approval_resume turn，继续调用 render_report；完成后解锁 Markdown / DOCX 导出。'
    },
    reject: {
      label: '驳回并退回修订',
      confirm: '确认驳回',
      cls: 'danger',
      impact: '驳回会把批注写回对话，由 report-builder 生成新的 draft artifact；任务回到修订中，不调用 render_report。如需终止，请到任务详情取消任务。'
    }
  };

  function pending() {
    return DB.approvals.filter(function (a) { return a.status === 'pending'; });
  }

  function matches(a) {
    const q = state.q.trim().toLowerCase();
    if (!q) return true;
    return (a.name + ' ' + a.ticker + ' ' + a.reportTitle + ' ' + a.id + ' ' + a.assignee).toLowerCase().indexOf(q) > -1;
  }

  function filtered() {
    return DB.approvals.filter(function (a) {
      if (state.filter === 'pending' && a.status !== 'pending') return false;
      if (state.filter === 'mine' && !(a.status === 'pending' && a.assignee === '张思杰')) return false;
      if (state.filter === 'expired' && a.status !== 'expired') return false;
      if (state.filter === 'processed' && (a.status === 'pending' || a.status === 'expired')) return false;
      return matches(a);
    });
  }

  function gateChips(a) {
    return (a.gateSummary || []).map(function (g) {
      const cls = g.ok === false ? 'red' : g.warn ? 'amber' : 'green';
      const ico = g.ok === false ? 'x' : g.warn ? 'alert' : 'check';
      return '<span class="chip ' + cls + '" style="height:21px;font-size:10px">' + UI.icon(ico) + UI.esc(g.label) + '</span>';
    }).join('');
  }

  function runLink(a) {
    return '<a class="mono" href="#/plans/' + UI.esc(a.planId) + '" style="font-size:10px">' + UI.esc(a.planId) + '</a>';
  }

  function decisionButtons(a) {
    return '<div class="ac-actions" style="flex-direction:column;align-items:stretch;gap:6px">' +
      '<button type="button" class="btn sm primary" data-decide="approve" data-apr="' + UI.esc(a.id) + '">' + UI.icon('check') + '通过并解锁</button>' +
      '<button type="button" class="btn sm danger" data-decide="reject" data-apr="' + UI.esc(a.id) + '">' + UI.icon('x') + '驳回并退回修订</button>' +
      '</div>' +
      '<div class="tiny" style="color:var(--faint);text-align:right">通过后自动续跑渲染；终止请取消任务</div>';
  }

  function pendingCard(a) {
    return '<article class="approval-card ' + (a.overdue ? 'overdue' : '') + '" id="apr-card-' + UI.esc(a.id) + '">' +
      '<div class="ac-main"><div class="ac-l">' +
      '<div class="ac-title-row"><span class="ac-title">' + UI.esc(a.name) + ' <span class="mono">' + UI.esc(a.ticker) + '</span> · ' + UI.esc(a.reportTitle) + '</span>' +
      UI.badge(a.overdue ? 'overdue' : 'waiting_approval') + UI.posture(a.posture) + '</div>' +
      '<div class="ac-question">' + UI.esc(a.question) + '</div>' +
      '<div class="ac-gates">' + gateChips(a) + '</div>' +
      '<div class="ac-meta"><span class="due ' + (a.overdue ? 'late' : '') + '">' + UI.icon('clock') + (a.overdue ? '已超时 · ' : '截止 ') + UI.esc(a.dueLabel) + '</span>' +
      '<span>指派人 <b style="color:var(--ink-2)">' + UI.esc(a.assignee) + '</b></span>' +
      '<span>发起 ' + UI.esc(a.createdAt.slice(5, 16)) + '</span>' +
      '<span>' + runLink(a) + '</span></div>' +
      '</div><div class="ac-r">' + UI.posture(a.posture) + decisionButtons(a) + '</div></div>' +
      '<details class="ac-expand"><summary>' + UI.icon('chevronRight') + '展开审批依据</summary>' +
      '<div class="ac-expand-body">' +
      '<div><span class="k">核心结论：</span>' + UI.esc(a.summary) + '</div>' +
      '<div><span class="k">风险与缺口：</span>' + UI.esc(a.risk) + '</div>' +
      '<div><span class="k">审计：</span>审批动作会记录 actor、decision、comment、时间戳与 plan_id；可在任务详情的事件流与来源面板复核。</div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap"><a class="btn xs" href="#/plans/' + UI.esc(a.planId) + '">' + UI.icon('play') + '查看任务</a>' +
      (a.id === 'apr-001' ? '<a class="btn xs" href="#/drafts/main">' + UI.icon('doc') + '查看草稿</a>' +
        '<a class="btn xs" href="#/settings?tab=gateway">' + UI.icon('globe') + '数据网关</a>' : '') +
      '</div></div></details></article>';
  }

  function processedCard(a) {
    const tagCls = a.status === 'approved' ? 'approve' : a.status === 'rejected' ? 'reject' : 'changes';
    const tagIco = a.status === 'approved' ? 'check' : a.status === 'rejected' ? 'x' : a.status === 'expired' ? 'clock' : 'stop';
    const label = { approved: '已通过', rejected: '已驳回', expired: '已过期', cancelled: '已取消' }[a.status] || a.status;
    const meta = a.status === 'expired'
      ? '系统 · ' + (a.expiredAt || '已超过 SLA')
      : (a.decidedBy ? a.decidedBy + ' · ' + (a.decidedAt || '—') : '系统 · ' + (a.decidedAt || '—'));
    const decision = a.status === 'expired' ? '未决策 · SLA 超时自动过期'
      : a.status === 'cancelled' ? '任务已取消 · 审批自动终止'
        : a.decision === 'approve' ? 'approve · 自动续跑 render_report'
          : 'reject · 已回到对话修订';
    return '<article class="approval-card" id="apr-card-' + UI.esc(a.id) + '">' +
      '<div class="ac-main"><div class="ac-l">' +
      '<div class="ac-title-row"><span class="ac-title">' + UI.esc(a.name) + ' <span class="mono">' + UI.esc(a.ticker) + '</span> · ' + UI.esc(a.reportTitle) + '</span>' +
      UI.badge(a.status) + UI.posture(a.posture) + '</div>' +
      '<div class="ac-question">' + UI.esc(a.question) + '</div>' +
      '<div class="ac-gates">' + gateChips(a) + '</div>' +
      '<div class="ac-meta"><span>' + UI.esc(meta) + '</span>' +
      '<span>' + runLink(a) + '</span><span>发起 ' + UI.esc(a.createdAt) + '</span></div>' +
      '</div><div class="ac-r"><span class="decided-tag ' + tagCls + '">' + UI.icon(tagIco) + label + '</span>' +
      '<a class="btn xs" href="#/plans/' + UI.esc(a.planId) + '" style="width:100%;justify-content:center">' + UI.icon('play') + '查看任务</a>' +
      '</div></div>' +
      '<details class="ac-expand"><summary>' + UI.icon('chevronRight') + '查看审批记录</summary>' +
      '<div class="ac-expand-body">' +
      '<div><span class="k">批注：</span>' + UI.esc(a.comment || '—') + '</div>' +
      '<div><span class="k">核心结论：</span>' + UI.esc(a.summary) + '</div>' +
      '<div><span class="k">风险与缺口：</span>' + UI.esc(a.risk) + '</div>' +
      '<div><span class="k">决定：</span>' + UI.esc(decision) + '</div>' +
      (a.status === 'expired' ? '<div><span class="k">处理：</span>过期审批不可决策；任务仍暂停在审批前。如需继续，请到任务详情取消任务后重跑。</div>' : '') +
      '</div></details></article>';
  }

  function listHtml() {
    const rows = filtered();
    if (!rows.length) {
      return '<div class="empty" style="padding:34px 16px">' + UI.icon('checkCircle') +
        '<strong>没有匹配的审批</strong><span>试试切换筛选，或调整搜索词。</span></div>';
    }
    return rows.map(function (a) { return a.status === 'pending' ? pendingCard(a) : processedCard(a); }).join('');
  }

  function stamp() {
    const now = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
  }

  function addFinalArtifacts(run) {
    if (run.artifacts.some(function (a) { return a.key === 'final_md'; })) return;
    run.artifacts.push(
      { key: 'final_md', runId: run.id, name: 'report_final.md', path: 'artifacts/report_final.md', kind: 'md', size: '14 KB', meta: 'Markdown 终稿', hash: 'sha256:aprv' + run.id.slice(-6) + '…md', step: 'render' },
      { key: 'final_docx', runId: run.id, name: 'report_final.docx', path: 'artifacts/report_final.docx', kind: 'docx', size: '186 KB', meta: 'DOCX · 模板渲染', hash: 'sha256:aprv' + run.id.slice(-6) + '…dx', step: 'render' }
    );
  }

  function decide(apr, decision, comment) {
    const at = stamp();
    apr.status = decision === 'approve' ? 'approved' : 'rejected';
    apr.decision = decision;
    apr.decidedBy = '张思杰';
    apr.decidedAt = at;
    apr.comment = comment || (decision === 'approve' ? '审阅通过，可交付。' : '');
    apr.overdue = false;

    const run = DB.getRun(apr.runId);
    if (run) {
      run.waitingSince = null;
      if (decision === 'approve') {
        run.status = 'succeeded';
        if (!run.posture || run.posture === '—') run.posture = apr.posture;
        run.steps.forEach(function (s) {
          if (s.id === 'render' && s.status === 'pending') {
            s.status = 'succeeded';
            s.duration = '9s';
            s.attempt = 1;
          }
        });
        addFinalArtifacts(run);
        run.reportAvailable = true;
        run.events.push(
          { seq: run.events.length + 1, type: 'approval.approved', text: '审批通过 · approval_resume turn 已启动，render_report 完成', tone: 'ok', time: '刚刚' },
          { seq: run.events.length + 2, type: 'run.finished', text: 'run 已完成 · final_md / final_docx 已发布', tone: 'ok', time: '刚刚' }
        );
      } else {
        run.status = 'running';
        run.posture = '—';
        run.duration = '修订中';
        run.steps.forEach(function (s) {
          if (s.id === 'draft' && s.status === 'succeeded') {
            s.status = 'running';
            s.attempt = (s.attempt || 1) + 1;
            s.attemptNote = '收到驳回批注，report-builder 正在生成新的 draft。';
          }
        });
        run.events.push({ seq: run.events.length + 1, type: 'approval.rejected', text: '审批已驳回 · 批注写回对话，report-builder 重新起草', tone: 'bad', time: '刚刚' });
      }
    }

    if (apr.id === 'apr-001') {
      DB.report.status = decision === 'approve' ? 'approved' : 'revising';
    }

    DB.refreshApprovalBadge();
    if (decision === 'approve') UI.toast('已通过 ' + apr.name + ' · approval_resume 已启动，导出已解锁');
    else UI.toast('已驳回 ' + apr.name + ' · 批注已写回对话，等待修订', 'warn');

    window.rerender();
  }

  function openDecision(apr, mode) {
    let choice = mode || 'approve';
    const options = ['approve', 'reject'].map(function (key) {
      const d = DECISIONS[key];
      const desc = key === 'approve'
        ? '自动发起 approval_resume turn，继续 render_report，并解锁 Markdown / DOCX 导出。'
        : '批注写回对话并回到起草；不调用 render_report，也不终止 run。';
      return '<label class="decision-option ' + (key === choice ? 'selected' : '') + (key === 'reject' ? ' danger' : '') + '">' +
        '<input type="radio" name="apr-decision" value="' + key + '" ' + (key === choice ? 'checked' : '') + '>' +
        '<div><div class="do-t">' + d.label + '</div><div class="do-d">' + desc + '</div></div></label>';
    }).join('');

    UI.modal({
      title: '审批决策 · ' + apr.name + ' ' + apr.ticker,
      subtitle: UI.esc(apr.reportTitle) + ' · ' + UI.esc(apr.runId) + ' · 指派给 ' + UI.esc(apr.assignee),
      body: '<div class="decision-options">' + options + '</div>' +
        '<div class="field" style="margin-top:13px"><label>批注 <span class="req" id="apr-comment-req" style="display:none">*</span></label>' +
        '<textarea id="apr-comment" placeholder="驳回时必须说明修订要求；通过时可选。"></textarea>' +
        '<span class="input-error" id="apr-comment-err">驳回必须填写批注</span></div>' +
        '<div class="notice" id="apr-impact">' + UI.icon('shield') + '<div>' + DECISIONS[choice].impact + '</div></div>' +
        '<div class="tiny muted" style="margin-top:9px">决定将记录：actor=张思杰、decision、comment、时间戳、run_id=' + UI.esc(apr.runId) + '。</div>',
      actions: [
        {
          label: DECISIONS[choice].confirm, cls: DECISIONS[choice].cls, onClick: function (dialog, close) {
            const commentEl = dialog.querySelector('#apr-comment');
            const comment = commentEl.value.trim();
            if (choice !== 'approve' && !comment) {
              dialog.querySelector('#apr-comment-err').classList.add('show');
              dialog.querySelector('#apr-comment-req').style.display = 'inline';
              commentEl.focus();
              return false;
            }
            decide(apr, choice, comment);
            close();
          }
        },
        { label: '取消', cls: 'ghost' }
      ],
      onMount: function (dialog) {
        const confirmBtn = dialog.querySelector('.modal-foot .btn');
        const impact = dialog.querySelector('#apr-impact');
        dialog.querySelectorAll('input[name="apr-decision"]').forEach(function (radio) {
          radio.addEventListener('change', function () {
            choice = radio.value;
            dialog.querySelectorAll('.decision-option').forEach(function (opt) {
              opt.classList.toggle('selected', opt.querySelector('input').checked);
            });
            if (confirmBtn) {
              confirmBtn.textContent = DECISIONS[choice].confirm;
              confirmBtn.classList.toggle('danger', choice === 'reject');
              confirmBtn.classList.toggle('primary', choice !== 'reject');
            }
            if (impact) impact.innerHTML = UI.icon('shield') + '<div>' + DECISIONS[choice].impact + '</div>';
            const req = dialog.querySelector('#apr-comment-req');
            if (req) req.style.display = choice === 'approve' ? 'none' : 'inline';
            dialog.querySelector('#apr-comment-err').classList.remove('show');
          });
        });
        const req = dialog.querySelector('#apr-comment-req');
        if (req) req.style.display = choice === 'approve' ? 'none' : 'inline';
      }
    });
  }

  function openRules() {
    UI.modal({
      title: 'SLA 与审批规则',
      subtitle: '人工门禁只决定「是否解锁交付」，不替代 submit_report；P0 本地单用户预置 assignee，指派与角色治理为 P1。',
      wide: true,
      body: '<div class="msec"><div class="msec-title">' + UI.icon('clock') + '响应时限（SLA）</div>' +
        '<div class="kv-grid">' +
        '<div><div class="k">review-ready</div><div class="v">24 小时内处理</div></div>' +
        '<div><div class="k">screen-grade</div><div class="v">12 小时内处理</div></div>' +
        '<div><div class="k">blocked / 失败重试</div><div class="v">立即处理</div></div>' +
        '<div><div class="k">超时升级</div><div class="v">状态置为 expired（规则引擎 P1）</div></div>' +
        '</div></div>' +
        '<div class="msec" style="margin-top:11px"><div class="msec-title">' + UI.icon('shield') + '决策语义</div>' +
        '<div class="ac-expand-body" style="margin-top:9px">' +
        '<div><span class="k">通过：</span>事务内写决定并自动发起 approval_resume turn，继续 render_report；完成后 run 置 succeeded，解锁 Markdown / DOCX 导出。</div>' +
        '<div><span class="k">驳回：</span>批注写回对话，agent 重新起草并再次 submit_report；run 回到修订中，不调用 render_report。</div>' +
        '<div><span class="k">终止：</span>到运行详情取消运行；未开始步骤置 skipped，待处理审批置 cancelled。</div>' +
        '<div><span class="k">过期：</span>status=expired，运行仍停在审批前；过期审批不可决策，需取消后重跑。</div>' +
        '<div><span class="k">权限：</span>P0 开发期无认证与角色；上线后启用 approver/admin 指派与决策权限（Q-15）。</div>' +
        '</div></div>' +
        '<div class="notice amber" style="margin-top:11px">' + UI.icon('alert') + '<div>新闻证据缺口（news 405）不会自动阻断审批，但必须在报告中显式标注，且不得包含新闻事实。</div></div>',
      actions: [{ label: '知道了', cls: 'ghost' }]
    });
  }

  function render() {
    const p = pending();
    const overdue = p.filter(function (a) { return a.overdue; }).length;
    const mine = p.filter(function (a) { return a.assignee === '张思杰'; }).length;
    const expired = DB.approvals.filter(function (a) { return a.status === 'expired'; }).length;
    const processed = DB.approvals.filter(function (a) { return a.status !== 'pending' && a.status !== 'expired'; }).length;

    return '<div class="page">' +
      '<div class="page-head"><div><div class="eyebrow">' + UI.icon('checkCircle') + '审批中心 · 人工门禁</div>' +
      '<h1>审批中心</h1><div class="head-sub">通过后自动续跑渲染；驳回带批注回到对话修订；终止任务请在任务详情取消。所有决定写入审计链。</div></div>' +
      '<div class="page-actions">' +
      '<button type="button" class="btn" data-sla>' + UI.icon('info') + 'SLA 与规则</button>' +
      '<a class="btn primary" href="#/plans">' + UI.icon('play') + '全部任务</a>' +
      '</div></div>' +

      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">待处理</div><div class="v">' + p.length + '</div><div class="s">' + (overdue ? overdue + ' 项已超时' : '均在 SLA 内') + '</div></div>' +
      '<div class="stat"><div class="k">由我审批</div><div class="v">' + mine + '</div><div class="s">本地用户 · 开发模式</div></div>' +
      '<div class="stat"><div class="k">已过期</div><div class="v">' + expired + '</div><div class="s">运行仍暂停在审批前</div></div>' +
      '<div class="stat"><div class="k">已处理</div><div class="v">' + processed + '</div><div class="s">通过 / 驳回 / 已取消</div></div>' +
      '</div>' +

      '<div class="filterbar" style="margin-top:14px">' +
      '<div class="seg">' +
      '<button type="button" data-ap-filter="pending" aria-selected="' + (state.filter === 'pending') + '">待处理 <span class="mono">' + p.length + '</span></button>' +
      '<button type="button" data-ap-filter="mine" aria-selected="' + (state.filter === 'mine') + '">我负责 <span class="mono">' + mine + '</span></button>' +
      '<button type="button" data-ap-filter="expired" aria-selected="' + (state.filter === 'expired') + '">已过期 <span class="mono">' + expired + '</span></button>' +
      '<button type="button" data-ap-filter="processed" aria-selected="' + (state.filter === 'processed') + '">已处理 <span class="mono">' + processed + '</span></button>' +
      '</div>' +
      '<label class="search-input" style="margin-left:auto">' + UI.icon('search') +
      '<input type="search" id="ap-search" placeholder="搜索标的、报告、审批人" value="' + UI.esc(state.q) + '"></label>' +
      '</div>' +

      '<div class="approval-list" id="approval-list" style="margin-top:12px">' + listHtml() + '</div>' +
      '</div>';
  }

  function mount(view, ctx) {
    const root = view.querySelector('.page');
    if (!root) return;

    function refreshList() {
      root.querySelector('#approval-list').innerHTML = listHtml();
      root.querySelectorAll('[data-ap-filter]').forEach(function (b) {
        b.setAttribute('aria-selected', String(b.getAttribute('data-ap-filter') === state.filter));
      });
    }

    root.addEventListener('click', function (e) {
      const filt = e.target.closest('[data-ap-filter]');
      if (filt) { state.filter = filt.getAttribute('data-ap-filter'); refreshList(); return; }
      if (e.target.closest('[data-sla]')) { openRules(); return; }
      const btn = e.target.closest('[data-decide]');
      if (btn) {
        const apr = DB.approvals.find(function (a) { return a.id === btn.getAttribute('data-apr'); });
        if (apr && apr.status === 'pending') openDecision(apr, btn.getAttribute('data-decide'));
        return;
      }
    });

    const search = root.querySelector('#ap-search');
    if (search) {
      search.addEventListener('input', function () {
        state.q = search.value;
        refreshList();
      });
    }

    let focusId = null;
    if (ctx && ctx.query && ctx.query.get) focusId = ctx.query.get('focus');
    if (focusId) {
      const target = DB.approvals.find(function (a) { return a.id === focusId; });
      if (target) {
        if (target.status === 'expired') {
          state.filter = 'expired';
        } else if (target.status !== 'pending') {
          state.filter = 'processed';
        } else if (state.filter === 'processed' || state.filter === 'expired' || (state.filter === 'mine' && target.assignee !== '张思杰')) {
          state.filter = 'pending';
        }
        refreshList();
        const card = root.querySelector('#apr-card-' + focusId);
        if (card) {
          if (target.status === 'pending') {
            const details = card.querySelector('details');
            if (details) details.open = true;
          }
          setTimeout(function () {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.style.boxShadow = '0 0 0 3px rgba(17, 108, 86, 0.22)';
            setTimeout(function () { card.style.boxShadow = ''; }, 2400);
          }, 120);
        }
      }
    }
  }

  return { render: render, mount: mount };
})();
