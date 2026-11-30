window.Pages = window.Pages || {};

(function () {
  const P1_BANNER = function (desc) {
    return '<div class="p1-banner"><span class="p1-ico">' + UI.icon('flask') + '</span>' +
      '<div><div class="p1-t">P1 规划预览 · 不在 P0 交付范围</div><div class="p1-d">' + desc + '</div></div>' +
      '<span class="chip mono">P1</span></div>';
  };

  function factorStatus(s) {
    return s === '已验证' ? '<span class="badge ok">已验证</span>' : '<span class="badge idle">草稿</span>';
  }

  Pages.factors = (function () {
    function render() {
      const verified = DB.factors.filter(function (f) { return f.status === '已验证'; }).length;
      const avgIcir = (DB.factors.reduce(function (s, f) { return s + f.icir; }, 0) / DB.factors.length).toFixed(3);

      return '<div class="page">' +
        '<div class="page-head"><div><div class="eyebrow">' + UI.icon('flask') + '因子实验室 · 研究通道</div>' +
        '<h1>因子实验室</h1><div class="head-sub">因子定义、IC 检验与实验登记。依赖 PIT 完整数据集与可复现实验快照，当前为规划预览。</div></div>' +
        '<div class="page-actions"><button type="button" class="btn" data-lab-experiments>' + UI.icon('activity') + '实验记录</button>' +
        '<button type="button" class="btn primary" data-new-factor>' + UI.icon('plus') + '新建因子 · P1</button></div></div>' +

        P1_BANNER('所有因子必须绑定 snapshot 与 commit 才能登记；PIT 不完整的数据集会在检验前被阻断。') +

        '<div class="stat-grid">' +
        '<div class="stat"><div class="k">因子</div><div class="v">' + DB.factors.length + '</div><div class="s">' + verified + ' 已验证 · ' + (DB.factors.length - verified) + ' 草稿</div></div>' +
        '<div class="stat"><div class="k">平均 ICIR</div><div class="v">' + avgIcir + '</div><div class="s">样本区间 2019-01 ~ 2026-10</div></div>' +
        '<div class="stat"><div class="k">实验</div><div class="v">' + DB.experiments.length + '</div><div class="s">1 项待复现</div></div>' +
        '<div class="stat"><div class="k">可用快照</div><div class="v">4</div><div class="s warn">2 个 snapshot_only</div></div>' +
        '</div>' +

        '<div class="lab-grid" style="margin-top:14px">' +
        '<section class="card"><div class="card-head"><div class="card-title">' + UI.icon('chart') + '因子清单</div>' +
        '<span class="chip mono">P1</span></div><div style="overflow-x:auto"><table class="tbl"><thead><tr>' +
        '<th>因子</th><th>类别</th><th>IC</th><th>ICIR</th><th>换手</th><th>覆盖</th><th>状态</th><th>更新</th></tr></thead><tbody>' +
        DB.factors.map(function (f, i) {
          return '<tr data-factor="' + i + '" style="cursor:pointer"><td><span style="font-weight:620">' + UI.esc(f.name) + '</span></td>' +
            '<td><span class="chip ' + (f.category === '财务' ? 'blue' : '') + '" style="height:20px;font-size:9.5px">' + UI.esc(f.category) + '</span></td>' +
            '<td class="mono">' + (f.ic > 0 ? '+' : '') + f.ic.toFixed(3) + '</td>' +
            '<td class="mono">' + f.icir.toFixed(2) + '</td>' +
            '<td class="mono">' + UI.esc(f.turnover) + '</td>' +
            '<td class="mono">' + UI.esc(f.coverage) + '</td>' +
            '<td>' + factorStatus(f.status) + '</td>' +
            '<td class="tiny muted">' + UI.esc(f.updated) + '</td></tr>';
        }).join('') + '</tbody></table></div></section>' +

        '<section class="card chart-box"><div class="cb-head"><div><div class="cb-t">IC 衰减 · 动量 20D</div>' +
        '<div class="cb-d">T+1 至 T+20 · 全 A · 行业中性化</div></div><span class="badge wait">示意</span></div>' +
        UI.lineChart([0.052, 0.046, 0.039, 0.031, 0.022, 0.014], { stroke: '#5c55a0', h: 160, w: 460 }) +
        '<div class="chart-axis"><span>T+1</span><span>T+3</span><span>T+5</span><span>T+10</span><span>T+15</span><span>T+20</span></div>' +
        '<div class="legend"><span><i style="background:#5c55a0"></i>IC</span><span style="color:var(--faint)">衰减过快（> 60% @ T+5）时需要提高换手约束</span></div>' +
        '<div class="metric-mini-grid" style="margin-top:13px">' +
        '<div class="metric-mini"><div class="k">IC 均值</div><div class="v up">0.029</div></div>' +
        '<div class="metric-mini"><div class="k">ICIR</div><div class="v">0.148</div></div>' +
        '<div class="metric-mini"><div class="k">覆盖率</div><div class="v">96.4<small>%</small></div></div>' +
        '<div class="metric-mini"><div class="k">日均换手</div><div class="v">15.9<small>%</small></div></div>' +
        '</div>' +
        '<div class="notice violet" style="margin-top:11px">' + UI.icon('lock') + '<div>检验使用快照回溯，非严格 PIT；结果只能用于因子筛选，不能直接进入回测。</div></div>' +
        '</section></div>' +

        '<section class="card" style="margin-top:14px" id="factor-experiments"><div class="card-head"><div class="card-title">' + UI.icon('activity') + '实验登记</div>' +
        '<div class="card-actions"><button type="button" class="btn sm" disabled title="P1 未开放">对比实验</button>' +
        '<button type="button" class="btn sm" disabled title="P1 未开放">新建实验</button></div></div>' +
        '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>实验</th><th>快照</th><th>Commit</th><th>配置</th><th>IC</th><th>结果</th><th></th></tr></thead><tbody>' +
        DB.experiments.map(function (x, i) {
          return '<tr><td><span style="font-weight:620">' + UI.esc(x.name) + '</span></td>' +
            '<td class="mono tiny">' + UI.esc(x.snapshot) + '</td>' +
            '<td class="mono tiny">' + UI.esc(x.commit) + '</td>' +
            '<td class="mono tiny">' + UI.esc(x.config) + '</td>' +
            '<td class="mono">' + UI.esc(x.ic) + '</td>' +
            '<td>' + (x.result === '待复现' ? '<span class="badge wait">待复现</span>' : '<span class="badge ok">已登记</span>') + '</td>' +
            '<td style="text-align:right"><button type="button" class="btn xs" data-repro="' + i + '">' + UI.icon('refresh') + '复现</button></td></tr>';
        }).join('') + '</tbody></table></div></section>' +
        '</div>';
    }

    function openFactor(i) {
      const f = DB.factors[i];
      if (!f) return;
      UI.modal({
        title: '因子 · ' + f.name,
        subtitle: f.category + ' · ' + f.status + ' · 更新 ' + f.updated,
        body: '<div class="stack-16"><div class="kv-grid">' +
          '<div><div class="k">IC</div><div class="v">' + f.ic.toFixed(3) + '</div></div>' +
          '<div><div class="k">ICIR</div><div class="v">' + f.icir.toFixed(2) + '</div></div>' +
          '<div><div class="k">换手</div><div class="v">' + UI.esc(f.turnover) + '</div></div>' +
          '<div><div class="k">覆盖率</div><div class="v">' + UI.esc(f.coverage) + '</div></div></div>' +
          '<div class="msec"><div class="msec-title">' + UI.icon('wrench') + '定义（示意）</div>' +
          '<pre class="code-block" style="margin-top:8px">' + UI.esc('rank(corr(close, volume, 20))\nneutralize(industry)\nwinsorize(0.01, 0.99)') + '</pre></div>' +
          '<div class="notice amber">' + UI.icon('alert') + '<div>该因子基于 snapshot_only 数据检验，登记实验前需补齐 PIT 序列。</div></div></div>',
        actions: [
          { label: '关闭', cls: 'ghost' }
        ]
      });
    }

    function newFactor() {
      UI.modal({
        title: '新建因子 · P1 预览',
        subtitle: 'P0 不提供因子写入、IC 检验或实验登记。',
        body: '<div class="stack-16">' +
          '<div class="notice violet">' + UI.icon('lock') + '<div><strong>只读预览：</strong>因子定义、版本与实验登记依赖 quant-researcher 与 PIT 数据集，P0 不写入任何因子记录。</div></div>' +
          '<div class="field"><label>因子名称</label><input type="text" value="动量 · 10D" disabled></div>' +
          '<div class="form-grid-2">' +
          '<div class="field"><label>类别</label><input type="text" value="价量" disabled></div>' +
          '<div class="field"><label>方向</label><input type="text" value="正向（越大越好）" disabled></div>' +
          '</div>' +
          '<div class="field"><label>定义</label><textarea disabled>rank(corr(close, volume, 20))\nneutralize(industry)\nwinsorize(0.01, 0.99)</textarea></div>' +
          '<div class="tiny muted">P1 开放后：保存草稿 → IC 检验 → 绑定快照与 commit → 实验登记。</div>' +
          '</div>',
        actions: [
          { label: '关闭', cls: 'ghost' }
        ]
      });
    }

    function mount(view) {
      const root = view.querySelector('.page');
      if (!root) return;
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-new-factor]')) { newFactor(); return; }
        if (e.target.closest('[data-lab-experiments]')) {
          const el = root.querySelector('#factor-experiments');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        const row = e.target.closest('[data-factor]');
        if (row) { openFactor(Number(row.getAttribute('data-factor'))); return; }
        const repro = e.target.closest('[data-repro]');
        if (repro) {
          const x = DB.experiments[Number(repro.getAttribute('data-repro'))];
          if (x) UI.toast('P1 未开放：不会创建复现任务', 'warn');
        }
      });
    }

    return { render: render, mount: mount };
  })();

  Pages.backtests = (function () {
    function render() {
      return '<div class="page">' +
        '<div class="page-head"><div><div class="eyebrow">' + UI.icon('chart') + '回测控制台 · 研究通道</div>' +
        '<h1>回测控制台</h1><div class="head-sub">策略配置、PIT 门禁与净值复盘。所有回测必须绑定快照、commit 与配置哈希；当前为规划预览。</div></div>' +
        '<div class="page-actions"><button type="button" class="btn" data-bt-roadmap>' + UI.icon('info') + 'P1 路线图</button>' +
        '<button type="button" class="btn primary" data-bt-new>' + UI.icon('play') + '新建回测</button></div></div>' +

        P1_BANNER('回测依赖 PIT 完整数据集、job-worker 隔离与可复现实验；snapshot_only 数据集会被 pit_gate 直接阻断。') +

        '<div class="stat-grid">' +
        '<div class="stat"><div class="k">累计收益</div><div class="v">+98.0%</div><div class="s">2020-01 ~ 2026-10</div></div>' +
        '<div class="stat"><div class="k">年化</div><div class="v">18.4%</div><div class="s">示意组合 · 含成本</div></div>' +
        '<div class="stat"><div class="k">Sharpe</div><div class="v">1.31</div><div class="s">无风险 2%</div></div>' +
        '<div class="stat"><div class="k">最大回撤</div><div class="v">-12.6%</div><div class="s">修复 47 个交易日</div></div>' +
        '</div>' +

        '<div class="lab-grid" style="margin-top:14px">' +
        '<section class="card chart-box"><div class="cb-head"><div><div class="cb-t">策略净值 · 中证 300 动量 20D 多头</div>' +
        '<div class="cb-d">归一 100 · 2019-01 ~ 2026-10 · 含双边费率 0.15%</div></div>' +
        '<div class="row" style="gap:5px"><span class="badge ok">示意</span><span class="chip mono">P1</span></div></div>' +
        UI.lineChart(DB.equityCurve, { stroke: '#116c56', h: 170, w: 560 }) +
        '<div class="chart-axis"><span>2019-01</span><span>2020-07</span><span>2022-01</span><span>2023-07</span><span>2025-01</span><span>2026-10</span></div>' +
        '<div class="legend"><span><i style="background:#116c56"></i>策略净值</span><span style="color:var(--faint)">基准与超额在 P1 开放后展示</span></div>' +
        '<div class="metric-mini-grid" style="margin-top:13px">' +
        '<div class="metric-mini"><div class="k">年化波动</div><div class="v">14.1<small>%</small></div></div>' +
        '<div class="metric-mini"><div class="k">换手</div><div class="v">3.2<small>×/年</small></div></div>' +
        '<div class="metric-mini"><div class="k">胜率</div><div class="v">57.4<small>%</small></div></div>' +
        '<div class="metric-mini"><div class="k">成本占比</div><div class="v bad">-3.8<small>%</small></div></div>' +
        '</div>' +
        '</section>' +

        '<section class="card card-pad"><div class="section-heading"><div class="card-title">' + UI.icon('settings') + '回测配置</div>' +
        '<span class="badge violet">P1</span></div>' +
        '<div class="backtest-form disabled-zone" style="margin-top:12px">' +
        '<div class="field"><label>策略</label><select><option>动量 20D · 多头</option><option>双因子 20/60</option></select></div>' +
        '<div class="field"><label>标的池</label><select><option>中证 300（当前成分）</option><option>全 A</option></select></div>' +
        '<div class="field"><label>起始</label><input type="date" value="2020-01-02"></div>' +
        '<div class="field"><label>结束</label><input type="date" value="2026-10-31"></div>' +
        '<div class="field"><label>费率</label><input type="text" value="0.15% 双边"></div>' +
        '<div class="field"><label>滑点</label><input type="text" value="5 bps"></div>' +
        '<div class="field full"><label>快照</label><select><option>snap_20261115（PIT 完整）</option><option>snap_20261101（snapshot_only）</option></select></div>' +
        '</div>' +
        '<button type="button" class="btn primary" disabled style="width:100%;margin-top:12px" title="P1 未开放">' + UI.icon('lock') + 'P1 未开放</button>' +
        '<div class="notice amber" style="margin-top:11px">' + UI.icon('alert') + '<div>标的池为当前成分（无历史），pit_gate 会阻断该回测；需先构建 PIT 历史成分数据集。</div></div>' +
        '<div class="tiny muted" style="margin-top:9px">解锁条件：PIT 数据集 · 可复现配置哈希 · job-worker 隔离 · 实验登记。</div>' +
        '</section></div>' +

        '<section class="card" style="margin-top:14px"><div class="card-head"><div class="card-title">' + UI.icon('activity') + '回测记录</div>' +
        '<span class="chip mono">' + DB.backtests.length + '</span></div>' +
        '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>回测</th><th>区间</th><th>年化</th><th>Sharpe</th><th>最大回撤</th><th>换手</th><th></th></tr></thead><tbody>' +
        DB.backtests.map(function (b, i) {
          return '<tr><td><span style="font-weight:620">' + UI.esc(b.name) + '</span></td>' +
            '<td class="mono tiny">' + UI.esc(b.period) + '</td>' +
            '<td class="mono">' + UI.esc(b.annual) + '</td>' +
            '<td class="mono">' + UI.esc(b.sharpe) + '</td>' +
            '<td class="mono" style="color:var(--red)">' + UI.esc(b.mdd) + '</td>' +
            '<td class="mono">' + UI.esc(b.turnover) + '</td>' +
            '<td style="text-align:right"><button type="button" class="btn xs" data-bt-detail="' + i + '">' + UI.icon('eye') + '详情</button></td></tr>';
        }).join('') + '</tbody></table></div></section>' +
        '</div>';
    }

    function openBacktest(i) {
      const b = DB.backtests[i];
      if (!b) return;
      UI.drawer({
        title: '回测 · ' + b.name,
        subtitle: b.period + ' · 快照 snap_20261115 · commit a1006ed',
        wide: true,
        body: '<div class="stack-16"><div class="metric-mini-grid">' +
          '<div class="metric-mini"><div class="k">年化</div><div class="v up">' + UI.esc(b.annual) + '</div></div>' +
          '<div class="metric-mini"><div class="k">Sharpe</div><div class="v">' + UI.esc(b.sharpe) + '</div></div>' +
          '<div class="metric-mini"><div class="k">最大回撤</div><div class="v bad">' + UI.esc(b.mdd) + '</div></div>' +
          '<div class="metric-mini"><div class="k">年换手</div><div class="v">' + UI.esc(b.turnover) + '</div></div></div>' +
          '<div class="msec"><div class="msec-title">' + UI.icon('chart') + '净值曲线</div>' +
          UI.lineChart(DB.equityCurve, { stroke: '#116c56', h: 140, w: 600 }) + '</div>' +
          '<div class="kv-grid"><div><div class="k">配置哈希</div><div class="v">cfg_81f3d2</div></div>' +
          '<div><div class="k">数据快照</div><div class="v">snap_20261115</div></div>' +
          '<div><div class="k">代码 commit</div><div class="v">a1006ed</div></div>' +
          '<div><div class="k">PIT 门禁</div><div class="v">passed（示意）</div></div></div>' +
          '<div class="notice violet">' + UI.icon('lock') + '<div>P1 未开放：回测结果仅供规划演示，不能用于投资决策或对外发布。</div></div></div>',
        footer: '<button type="button" class="btn sm" data-bt-repro>' + UI.icon('refresh') + '复现</button>',
        onMount: function (el) {
          const btn = el.querySelector('[data-bt-repro]');
          if (btn) btn.addEventListener('click', function () { UI.toast('已提交复现任务（P1 原型模拟）', 'warn'); });
        }
      });
    }

    function roadmap(which) {
      UI.modal({
        title: which === 'new' ? '新建回测 · P1 预览' : 'P1 路线图',
        subtitle: '回测不是 P0 交付物；这里只展示门禁与可复现要求。',
        wide: true,
        body: '<div class="msec"><div class="msec-title">' + UI.icon('shield') + '进入回测前必须满足</div>' +
          '<div class="ac-expand-body" style="margin-top:9px">' +
          '<div><span class="k">PIT 数据集：</span>universe 与字段都有历史快照；snapshot_only 会被 pit_gate 阻断。</div>' +
          '<div><span class="k">可复现：</span>快照 ID + 配置哈希 + 代码 commit 三者缺一不可。</div>' +
          '<div><span class="k">隔离：</span>回测在独立 job-worker 执行，禁止访问外部网络与非白名单工具。</div>' +
          '<div><span class="k">登记：</span>实验必须先登记，回测结果回到因子实验室做对比。</div>' +
          '</div></div>' +
          '<div class="notice amber" style="margin-top:11px">' + UI.icon('alert') + '<div>当前中证银行 / 沪深 300 数据集只有当前成分，存在幸存者偏差；不能用于回测。</div></div>' +
          '<div class="notice violet" style="margin-top:9px">' + UI.icon('info') + '<div>P1 开放顺序：PIT 数据快照 → 因子检验 → 回测门禁 → 实验对比。</div></div>',
        actions: [{ label: '知道了', cls: 'ghost' }]
      });
    }

    function mount(view) {
      const root = view.querySelector('.page');
      if (!root) return;
      root.addEventListener('click', function (e) {
        if (e.target.closest('[data-bt-roadmap]')) { roadmap('roadmap'); return; }
        if (e.target.closest('[data-bt-new]')) { roadmap('new'); return; }
        const det = e.target.closest('[data-bt-detail]');
        if (det) { openBacktest(Number(det.getAttribute('data-bt-detail'))); }
      });
    }

    return { render: render, mount: mount };
  })();
})();
