window.DB = (function () {
  const pad = function (n) { return String(n).padStart(2, '0'); };
  const clock = function (sec) {
    const h = Math.floor(sec / 3600) % 24;
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(s);
  };
  const parseClock = function (hms) {
    const p = hms.split(':').map(Number);
    return p[0] * 3600 + p[1] * 60 + p[2];
  };
  const hashOf = function (str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  };

  const user = {
    name: '张思杰',
    initials: 'ZSJ',
    title: '本地用户 · 开发模式',
    email: 'local@alphastation.local'
  };

  /* ------------------------------------------------------------------ 来源 */

  const sources = [
    {
      id: 'prov-001', type: 'data', source: 'hithink_fuyao',
      title: '利润表 · 600519.SH · 2025Q3',
      tool: 'data.get_financials', endpoint: 'a-share',
      params: { thscode: '600519.SH', statement: 'income', period: '2025Q3' },
      asOf: '2026-11-19', fetchedAt: '2026-11-20 09:42:18',
      hash: 'sha256:9f3c7a2e…a1d2', requestId: 'req_01JFQ8M2K7X0QF3W',
      freshness: 'eod', pit: 'snapshot_only', cache: false, status: 'ok',
      snippet: '营业总收入 1,231.23 亿元，同比增长 16.9%；归母净利润 608.28 亿元，同比增长 15.0%；毛利率 91.48%。',
      warnings: []
    },
    {
      id: 'prov-002', type: 'data', source: 'hithink_fuyao',
      title: '行情快照 · 600519.SH · 2026-11-19 收盘',
      tool: 'data.get_quote', endpoint: 'a-share',
      params: { thscode: '600519.SH' },
      asOf: '2026-11-19', fetchedAt: '2026-11-20 09:42:20',
      hash: 'sha256:41bd98c0…77e4', requestId: 'req_01JFQ8M2M1P4B9HR',
      freshness: 'eod', pit: 'snapshot_only', cache: true, status: 'ok',
      snippet: '收盘价 1,486.32 元，总市值 1.87 万亿元，PE(TTM) 21.4×，PB 7.6×。',
      warnings: []
    },
    {
      id: 'prov-003', type: 'data', source: 'hithink_fuyao',
      title: '估值分位 · 600519.SH · 近十年',
      tool: 'data.get_valuation', endpoint: 'a-share',
      params: { thscode: '600519.SH', window: '10Y' },
      asOf: '2026-11-19', fetchedAt: '2026-11-20 09:42:21',
      hash: 'sha256:7a02df31…3c9e', requestId: 'req_01JFQ8M2N8W6D2KA',
      freshness: 'eod', pit: 'snapshot_only', cache: true, status: 'ok',
      snippet: 'PE(TTM) 十年分位 38.2%，PB 分位 46.7%；样本区间 2016-11 至 2026-11。',
      warnings: ['估值为当前快照回溯，非历史 PIT 序列']
    },
    {
      id: 'prov-004', type: 'document', source: 'financekb',
      title: '《贵州茅台：2025 三季报点评——直营放量支撑韧性》',
      docId: 'doc_7f21c9', chunkId: 'doc_7f21c9#c8',
      publisher: '中信证券', publishedAt: '2025-10-28', score: 0.91, confidence: 'high',
      fetchedAt: '2026-11-20 09:43:02', hash: 'sha256:c8e1440b…d902',
      asOf: '2025-10-28', snippet: 'Q3 单季直销渠道收入占比提升至 46.2%，i茅台平台维持双位数增长，渠道结构继续优化。'
    },
    {
      id: 'prov-005', type: 'document', source: 'financekb',
      title: '《贵州茅台 2025 年第三季度报告》公告 2025-038',
      docId: 'doc_ann_2025038', chunkId: 'doc_ann_2025038#p12',
      publisher: '上交所公告', publishedAt: '2025-10-27', score: 0.88, confidence: 'high',
      fetchedAt: '2026-11-20 09:43:11', hash: 'sha256:2d9a51f7…08cb',
      asOf: '2025-09-30', snippet: '截至 2025 年 9 月 30 日，公司合同负债余额 121.63 亿元，较上年末下降 8.4%。'
    },
    {
      id: 'prov-006', type: 'web', source: 'web',
      title: '贵州茅台投资者关系 · 渠道结构说明',
      url: 'https://www.moutaichina.com/ir/channels',
      publishedAt: null, fetchedAt: '2026-11-20 09:44:37',
      hash: 'sha256:61f0c3aa…441e', confidence: 'medium',
      asOf: '2026-11-20', snippet: '公司销售渠道分为直销与批发代理两类，直销渠道包括自营店与 i茅台数字营销平台。'
    },
    {
      id: 'prov-007', type: 'document', source: 'financekb',
      title: '三季报附注 · 合同负债明细',
      docId: 'doc_ann_2025038', chunkId: 'doc_ann_2025038#notes-18',
      publisher: '上交所公告', publishedAt: '2025-10-27', score: 0.84, confidence: 'high',
      fetchedAt: '2026-11-20 09:44:02', hash: 'sha256:b70e2c95…ee17',
      asOf: '2025-09-30', snippet: '合同负债主要为经销商预收货款，本期减少主要系年初预收订单陆续发货并确认收入。'
    },
    {
      id: 'prov-008', type: 'data', source: 'hithink_fuyao',
      title: '日 K 线 · 600519.SH · 前复权 10Y',
      tool: 'data.get_history', endpoint: 'a-share',
      params: { thscode: '600519.SH', adjust: 'fwd', range: '10Y' },
      asOf: '2026-11-19', fetchedAt: '2026-11-20 09:45:14',
      hash: 'sha256:5b86d0f1…c2a7', requestId: 'req_01JFQ8M4T3R8K5MV',
      freshness: 'eod', pit: 'snapshot_only', cache: false, status: 'ok',
      snippet: '2026-11-19 收盘 1,486.32 元；近 250 日涨跌幅 +6.8%，年化波动率 24.6%。',
      warnings: []
    },
    {
      id: 'prov-009', type: 'document', source: 'financekb',
      title: '《白酒行业 10 月数据点评：高端批价企稳》',
      docId: 'doc_bb31a8', chunkId: 'doc_bb31a8#c3',
      publisher: '招商证券', publishedAt: '2025-11-05', score: 0.79, confidence: 'medium',
      fetchedAt: '2026-11-20 09:46:30', hash: 'sha256:0e44b71d…9a54',
      asOf: '2025-11-05', snippet: '10 月高端白酒批价环比企稳，茅台散瓶批价约 2,180 元，渠道库存约 1.5 个月。'
    }
  ];

  const getSource = function (id) {
    return sources.find(function (s) { return s.id === id; });
  };

  /* ------------------------------------------------------------------ 工作区 */

  const workspaces = [
    {
      id: 'ws-moutai',
      name: '白酒 · 贵州茅台跟踪',
      goal: '跟踪 600519 三季报后的动销、直营渠道与预收款变化，维护单票点评与估值锚。',
      tickers: [
        { code: '600519.SH', name: '贵州茅台' },
        { code: '000858.SZ', name: '五粮液' }
      ],
      threads: 3, plans: 2, files: 11,
      updated: '10 分钟前',
      updatedAt: '2026-11-20 10:54',
      pinned: true,
      archived: false
    },
    {
      id: 'ws-battery',
      name: '动力电池产业链',
      goal: '宁德时代与二线电池厂的出货、盈利与产能利用率对比，跟踪价格战对毛利的影响。',
      tickers: [
        { code: '300750.SZ', name: '宁德时代' },
        { code: '002074.SZ', name: '国轩高科' }
      ],
      threads: 2, plans: 1, files: 7,
      updated: '昨天 18:42',
      updatedAt: '2026-11-19 18:42',
      pinned: false,
      archived: false
    },
    {
      id: 'ws-banks',
      name: '银行 · 息差与分红',
      goal: '跟踪国有行与股份行净息差、资产质量与分红率，评估高股息策略的持续性。',
      tickers: [
        { code: '600036.SH', name: '招商银行' },
        { code: '601398.SH', name: '工商银行' }
      ],
      threads: 1, plans: 1, files: 5,
      updated: '11-18',
      updatedAt: '2026-11-18 16:20',
      pinned: false,
      archived: false
    },
    {
      id: 'ws-macro',
      name: '宏观流动性观察（归档）',
      goal: 'DR007、MLF 与社融脉冲的周度跟踪，已并入固收组周报流程。',
      tickers: [],
      threads: 5, plans: 0, files: 18,
      updated: '10-31',
      updatedAt: '2026-10-31 17:05',
      pinned: false,
      archived: true
    }
  ];

  const threads = [
    {
      id: 'th-moutai-1',
      wsId: 'ws-moutai',
      title: '三季报经营质量速览',
      updated: '10 分钟前',
      kind: 'rich',
      turns: [
        {
          role: 'user', time: '09:38',
          text: '帮我快速看一下贵州茅台 2025 年三季报的经营质量。重点看毛利率、合同负债和经营现金流，和去年同期对比一下，结论要带来源。'
        },
        { role: 'assistant', rich: true, time: '09:40' }
      ]
    },
    {
      id: 'th-moutai-2',
      wsId: 'ws-moutai',
      title: '合同负债下降怎么看',
      updated: '昨天',
      kind: 'simple',
      turns: [
        {
          role: 'user', time: '昨天 16:12',
          text: '合同负债从年初的 132.7 亿降到 121.6 亿，是渠道压力还是确认节奏？'
        },
        {
          role: 'assistant', time: '昨天 16:14',
          paragraphs: [
            '更可能是「确认节奏 + 渠道回款放缓」叠加，单看降幅不足以判断渠道压力。附注说明本期减少主要系年初预收订单陆续发货并确认收入；但收现增速低于收入增速，说明回款边际走弱。',
            '建议把合同负债占季度收入比重做序列跟踪：若 Q4 继续下行且收现比低于 1，才构成渠道压力的强信号。'
          ],
          cites: ['prov-005', 'prov-007']
        }
      ]
    },
    {
      id: 'th-moutai-3',
      wsId: 'ws-moutai',
      title: '当前估值分位',
      updated: '昨天',
      kind: 'simple',
      turns: [
        {
          role: 'user', time: '昨天 15:40',
          text: '按 PE(TTM) 看，现在茅台在什么分位？'
        },
        {
          role: 'assistant', time: '昨天 15:41',
          paragraphs: [
            '按 2026-11-19 收盘价计算，PE(TTM) 为 21.4×，位于近十年 38.2% 分位；PB 位于 46.7% 分位。估值不算极端，但需要提醒：该分位基于当前快照回溯，不是完整 PIT 序列。'
          ],
          cites: ['prov-003']
        }
      ]
    }
  ];

  const files = [
    {
      name: 'inputs', label: '输入（只读）', files: [
        { name: '贵州茅台2025三季报.pdf', size: '2.4 MB', kind: 'pdf', note: '上传于 09:38 · 作为只读 memo', binary: true },
        { name: '白酒渠道调研纪要.docx', size: '860 KB', kind: 'docx', note: '上传于 09:39 · 2026-11 华东渠道', binary: true, preview: '华东 12 城渠道调研纪要（节选）\n\n· 10 月茅台散瓶批价约 2,180 元，环比企稳；\n· 经销商库存约 1.2–1.5 个月，较中秋后回落；\n· i茅台 10 月投放节奏平稳，直营占比继续提升。\n\n注：原型仅展示摘录，实际预览由后端解析。' }
      ]
    },
    {
      name: 'artifacts', label: '产物', files: [
        { name: 'analysis.md', size: '18 KB', kind: 'md', note: 'equity-analyst · 14 claims', preview: '# 贵州茅台 2025Q3 分析备忘录\n\n## 结论\n收入与利润保持双位数增长，毛利率小幅回落 0.32pct；合同负债较年初下降 8.4%，需跟踪 Q4 回款。\n\n## Claims\n- c1 营业总收入 1,231.23 亿元，同比 +16.9% [prov-001]\n- c2 毛利率 91.48%，同比 -0.32pct [prov-001]\n- c3 合同负债 121.63 亿元，较年初 -8.4% [prov-005]\n- ...' },
        { name: 'report_draft.md', size: '32 KB', kind: 'md', note: 'v3 · submit_report 已通过', preview: '# 贵州茅台（600519.SH）2025 年三季报点评\n\n## 核心结论\n- 收入韧性延续，增速环比放缓 ...\n\n## 关键数据\n| 指标 | 2025Q1-Q3 | 2024Q1-Q3 | 同比 |\n...' },
        { name: 'facts.json', size: '6 KB', kind: 'json', note: 'tie-out 白名单 · 18 facts', preview: '{\n  "revenue_2025q3": { "value": 1231.23, "unit": "亿元", "kind": "reported", "source_ref": "prov-001" },\n  "net_profit_2025q3": { "value": 608.28, "unit": "亿元", "kind": "reported", "source_ref": "prov-001" },\n  "contract_liab": { "value": 121.63, "unit": "亿元", "kind": "reported", "source_ref": "prov-005" }\n}' },
        { name: 'revenue_trend.svg', size: '42 KB', kind: 'svg', note: 'chart · 营收与净利趋势', binary: true },
        { name: 'gross_margin.svg', size: '38 KB', kind: 'svg', note: 'chart · 毛利率与费用率', binary: true }
      ]
    },
    {
      name: 'tasks', label: '任务', files: [
        { name: 'envelope.json', size: '8 KB', kind: 'json', note: 'MCP envelope · as-of 2026-11-19 · warnings: news', preview: '{\n  "request_id": "req_01JFQ8M2K7X0QF3W",\n  "connector_id": "fuyao",\n  "as_of": "2026-11-19",\n  "warnings": ["news:unavailable"],\n  "tools": ["data.get_financials", "data.get_quote"]\n}' }
      ]
    },
    {
      name: 'memory', label: '记忆', files: [
        { name: 'agent.md', size: '3 KB', kind: 'md', note: '工作区状态地图 · 每轮注入', preview: '# 工作区状态地图\n\n## 目的\n跟踪茅台三季报后的经营质量，维护点评草稿与估值锚。\n\n## 已确认发现\n- 2025Q3 毛利率同比 -0.32pct，仍处历史高位；\n- 合同负债 121.63 亿，较年初 -8.4%；\n- news 端点不可用，点评不使用新闻事实。\n\n## 开放问题\n- Q4 回款节奏与来年配额政策。' },
        { name: 'memory.md', size: '9 KB', kind: 'md', note: '主题记忆 · 24k 字符上限', preview: '# 主题记忆\n\n## 标的观点\n- 600519.SH：经营韧性延续，关注批价与回款。\n\n## 研究计划\n- 11 月底前完成三季报点评并送审；\n- 12 月跟踪经销商大会与来年配额。' }
      ]
    }
  ];

  /* ------------------------------------------------------------------ 研报 */

  const report = {
    title: '贵州茅台（600519.SH）2025 年三季报点评：直营占比提升，报表质量稳健',
    ticker: '600519.SH',
    name: '贵州茅台',
    type: '个股点评',
    asOf: '2026-11-19',
    planId: 'plan-moutai-20261120',
    skill: 'report_comment',
    skillVersion: '0.1.0',
    skillFingerprint: 'a94f02c7…c821',
    posture: 'review-ready',
    status: 'waiting_approval',
    gaps: [
      { id: 'news_unavailable', level: 'warn', text: 'fuyao news 端点返回 405，正文未使用任何新闻事实；缺口已写入 envelope.warnings。' }
    ],
    citations: [
      { n: 1, sourceId: 'prov-001', locator: 'a-share / data.get_financials' },
      { n: 2, sourceId: 'prov-002', locator: 'a-share / data.get_quote' },
      { n: 3, sourceId: 'prov-005', locator: 'doc_ann_2025038#p12' },
      { n: 4, sourceId: 'prov-004', locator: 'doc_7f21c9#c8' },
      { n: 5, sourceId: 'prov-003', locator: 'a-share / data.get_valuation' },
      { n: 6, sourceId: 'prov-008', locator: 'a-share / data.get_history' },
      { n: 7, sourceId: 'prov-006', locator: 'web / IR 渠道说明' },
      { n: 8, sourceId: 'prov-009', locator: 'doc_bb31a8#c3' },
      { n: 9, sourceId: 'prov-007', locator: 'doc_ann_2025038#notes-18' }
    ],
    versions: [
      { v: 'v3', current: true, at: '2026-11-20 10:54', author: 'equity-analyst', note: '按审核意见补充合同负债与回款节奏分析，QC 通过后提交审批。' },
      { v: 'v2', at: '2026-11-20 10:31', author: 'equity-analyst', note: '补充合同负债季度序列，修订现金流表述。' },
      { v: 'v1', at: '2026-11-20 10:04', author: 'equity-analyst', note: '初稿生成，数字均为 fact 占位符。' }
    ],
    trail: [
      { at: '2026-11-20 10:36', actor: '张思杰', action: '驳回退回', comment: '合同负债解释不足，请补充季度序列与回款节奏判断。' },
      { at: '2026-11-20 10:54', actor: 'equity-analyst', action: '重新提交', comment: 'v3 已补充合同负债分析与风险提示，submit_report 3/3 通过。' },
      { at: '2026-11-20 10:55', actor: '系统', action: '创建审批', comment: '审批人：张思杰 · 截止 2026-11-21 09:41。' }
    ]
  };

  const qaChecks = [
    { id: 'numbers_tie_out', name: '数字一致性', status: 'pass', desc: '正文 18 个数字全部匹配 facts 白名单，无未解析占位符。' },
    { id: 'citations_present', name: '引用覆盖', status: 'pass', desc: '9/9 外部事实已绑定来源，覆盖率 100%。' },
    { id: 'posture_set', name: '结论就绪度', status: 'pass', desc: 'posture = review-ready；免责声明与 as-of 已包含。' }
  ];

  /* ------------------------------------------------------------------ 技能任务 */

  const ARTIFACT_DEFS = {
    envelope: { name: 'envelope.json', path: 'tasks/data-fetch_01/envelope.json', kind: 'json', size: '8 KB', meta: 'MCP envelope · as_of 2026-11-19' },
    facts: { name: 'facts.json', path: 'artifacts/facts.json', kind: 'json', size: '6 KB', meta: 'tie-out 白名单 · 18 facts' },
    analysis: { name: 'analysis.json', path: 'artifacts/analysis.json', kind: 'json', size: '18 KB', meta: '14 claims · 14 evidence' },
    report: { name: 'report.json', path: 'artifacts/report.json', kind: 'json', size: '32 KB', meta: 'schema v1.0' },
    draft: { name: 'draft.md', path: 'artifacts/report_draft.md', kind: 'md', size: '12 KB', meta: 'Markdown · 6 章节' },
    chart_rev: { name: 'revenue_trend.svg', path: 'artifacts/revenue_trend.svg', kind: 'svg', size: '42 KB', meta: '图表 · 营收与净利' },
    chart_margin: { name: 'gross_margin.svg', path: 'artifacts/gross_margin.svg', kind: 'svg', size: '38 KB', meta: '图表 · 毛利率' },
    final_md: { name: 'report_final.md', path: 'artifacts/report_final.md', kind: 'md', size: '14 KB', meta: 'Markdown 终稿' },
    final_docx: { name: 'report_final.docx', path: 'artifacts/report_final.docx', kind: 'docx', size: '186 KB', meta: 'DOCX · 模板渲染' }
  };

  const GATE_CHECKS = {
    provenance_integrity: [
      { ok: true, text: '全部数值 claim 绑定 envelope request_id' },
      { ok: true, text: 'as_of 与 plan 输入一致' },
      { ok: true, text: 'gap 已显式记录：news:unavailable' }
    ],
    submit_report: [
      { ok: true, text: 'numbers_tie_out · 18/18 数字匹配 facts 白名单' },
      { ok: true, text: 'citations_present · 引用覆盖 9/9' },
      { ok: true, text: 'posture_set · review-ready + 免责声明' }
    ]
  };

  /* Task DAG：approval 类型为人工审批 Task；port 为该 Task 的产物输出端口 */
  const tasksFor = function (kind) {
    const base = [
      {
        id: 'collect', name: '经网关取数', type: 'agent', actor: 'data-fetch',
        desc: '调用已启用 MCP 工具，汇编 envelope 事实并登记 warnings',
        status: 'succeeded', duration: '41s', attempt: 1,
        gate: { name: 'provenance_integrity', status: 'passed', checks: GATE_CHECKS.provenance_integrity },
        outputs: ['envelope', 'facts'], port: 'tasks/data-fetch_01', cost: '¥0.08', tokens: '6.1k'
      },
      {
        id: 'analyze', name: '财务分析', type: 'agent', actor: 'equity-analyst', model: 'strong',
        desc: '生成带 evidence 的 claims 与分析备忘录',
        status: 'succeeded', duration: '2m 18s', attempt: 1,
        outputs: ['analysis'], port: 'artifacts/equity-analyst', cost: '¥0.62', tokens: '48.2k',
        thread: 'plan:{plan}:equity-analyst:1'
      },
      {
        id: 'draft', name: '撰写草稿', type: 'agent', actor: 'report-builder', model: 'strong',
        desc: 'report_comment 技能生成结构化草稿，数字使用 fact 占位符',
        status: 'succeeded', duration: '2m 55s', attempt: 1,
        outputs: ['report', 'draft', 'chart_rev', 'chart_margin'], port: 'artifacts/report-builder', cost: '¥0.71', tokens: '56.7k',
        thread: 'plan:{plan}:report-builder:1'
      },
      {
        id: 'qc', name: '报告门禁', type: 'gate', actor: 'submit_report',
        desc: 'submit_report 校验数字一致性、引用覆盖与结论就绪度',
        status: 'succeeded', duration: '12s', attempt: 2,
        attemptNote: '首次 submit_report 未通过数字一致性检查，已将 findings 带回对话修订后重新提交。',
        gate: { name: 'submit_report', status: 'passed', checks: GATE_CHECKS.submit_report },
        outputs: [], cost: '—', tokens: '—'
      },
      {
        id: 'approval', name: '人工审批', type: 'approval', actor: '审批人',
        desc: 'submit_report 通过后创建 approvals 记录；通过前不调用 render_report，导出返回 409',
        status: 'waiting', duration: '—', attempt: 1,
        outputs: [], cost: '—', tokens: '—'
      },
      {
        id: 'render', name: '渲染导出', type: 'job', actor: 'render-worker',
        desc: '审批通过后由 approval_resume turn 调用 render_report 渲染 Markdown + DOCX',
        status: 'pending', duration: '—', attempt: 0,
        outputs: ['final_md', 'final_docx'], port: 'artifacts/render', cost: '—', tokens: '—'
      }
    ];

    if (kind === 'queued') {
      base[0] = Object.assign({}, base[0], { status: 'ready', duration: '—', gate: null, outputs: [], port: null });
      base[1] = Object.assign({}, base[1], { status: 'pending', duration: '—', outputs: [], cost: '—', tokens: '—' });
      base[2] = Object.assign({}, base[2], { status: 'pending', duration: '—', outputs: [], cost: '—', tokens: '—', attempt: 0 });
      base[3] = Object.assign({}, base[3], { status: 'pending', duration: '—', gate: null, attempt: 0, attemptNote: '' });
      base[4].status = 'pending';
      base[5].status = 'pending';
    }
    if (kind === 'running') {
      base[1] = Object.assign({}, base[1], { status: 'running', duration: '—', outputs: [] });
      base[2] = Object.assign({}, base[2], { status: 'pending', duration: '—', outputs: [], cost: '—', tokens: '—', attempt: 0 });
      base[3] = Object.assign({}, base[3], { status: 'pending', duration: '—', gate: null, attempt: 0, attemptNote: '' });
      base[4].status = 'pending';
      base[5].status = 'pending';
    }
    if (kind === 'revising') {
      base[1] = Object.assign({}, base[1], { status: 'succeeded' });
      base[2] = Object.assign({}, base[2], {
        status: 'running', duration: '—', attempt: 2,
        attemptNote: '收到驳回批注，report-builder 正在生成新的 draft。'
      });
      base[3] = Object.assign({}, base[3], { status: 'pending', duration: '—', gate: null, attempt: 0, attemptNote: '' });
      base[4] = Object.assign({}, base[4], { status: 'pending', attempt: 1, actor: '待重新指派' });
      base[5].status = 'pending';
    }
    if (kind === 'failed') {
      base[3] = Object.assign({}, base[3], {
        status: 'failed', duration: '8s', attempt: 1, attemptNote: '',
        gate: {
          name: 'submit_report', status: 'failed',
          checks: [
            { ok: false, text: 'numbers_tie_out · 2 个数字未匹配 facts 白名单' },
            { ok: true, text: 'citations_present · 引用覆盖 6/6' },
            { ok: true, text: 'posture_set · review-ready + 免责声明' }
          ]
        },
        error: 'submit_report 未通过：2 个数字未匹配 facts 白名单。'
      });
      base[4].status = 'pending';
      base[5].status = 'pending';
    }
    if (kind === 'cancelled') {
      base[2] = Object.assign({}, base[2], { status: 'skipped', duration: '—', outputs: [], cost: '—', tokens: '—', attempt: 0 });
      base[3] = Object.assign({}, base[3], { status: 'skipped', duration: '—', gate: null, attempt: 0, attemptNote: '' });
      base[4].status = 'skipped';
      base[5].status = 'skipped';
    }
    if (kind === 'done') {
      base[4] = Object.assign({}, base[4], { status: 'succeeded', duration: '1h 05m', actor: '王一鸣' });
      base[5] = Object.assign({}, base[5], { status: 'succeeded', duration: '9s', attempt: 1 });
    }
    if (kind === 'screen') {
      base[2].attempt = 3;
      base[2].attemptNote = '模型重试 2 次后仍无法稳定生成完整草稿，report-builder 使用已核验事实生成初筛稿（screen-grade）。';
      base[3].gate = {
        name: 'submit_report', status: 'passed',
        checks: [
          { ok: true, text: 'numbers_tie_out · 16/16 数字匹配 facts 白名单' },
          { ok: true, text: 'citations_present · 引用覆盖 7/7' },
          { ok: true, text: 'posture_set · screen-grade + 免责声明', warn: true }
        ]
      };
    }
    return base.map(function (s) {
      if (s.thread && s.thread.indexOf('{plan}') >= 0) {
        s.thread = s.thread.replace('{plan}', 'plan_id');
      }
      return s;
    });
  };

  const makeEvents = function (plan) {
    let sec = parseClock(plan.startClock);
    let seq = 0;
    const list = [];
    const push = function (type, text, tone, gap) {
      sec += (gap == null ? 5 : gap);
      list.push({ seq: ++seq, type: type, text: text, tone: tone || 'run', time: clock(sec) });
    };
    push('plan.started', 'plan 已创建 · ' + plan.skill + '@' + plan.skillVersion, 'run', 0);
    if (plan.status === 'queued') push('plan.queued', '等待 job-worker 调度…', 'idle', 3);
    plan.tasks.forEach(function (task) {
      if (task.status === 'pending') return;
      if (task.status === 'ready') { push('task.ready', task.id + ' 就绪', 'run', 2); return; }
      if (task.status === 'skipped') { push('task.cancelled', task.id + ' 已取消', 'idle', 2); return; }
      if (task.status === 'waiting') { push('task.waiting', task.id + ' 等待人工审批 · task 状态 WAITING', 'wait', 2); return; }
      push('task.started', task.id + ' 开始 · ' + (task.actor || task.name), 'run', 2);
      if (task.gate) {
        push(task.gate.status === 'failed' ? 'gate.failed' : 'gate.passed',
          task.gate.name + (task.gate.status === 'failed' ? ' 未通过' : ' 通过') + ' · 检查 ' + task.gate.checks.length + ' 项',
          task.gate.status === 'failed' ? 'bad' : 'ok', 18);
      }
      if (task.status === 'succeeded') {
        push('task.succeeded', task.id + ' 完成 · ' + (task.outputs.length ? task.outputs.length + ' 个产物' : '通过'), 'ok', 26);
        task.outputs.forEach(function (k) {
          push('artifact.created', ARTIFACT_DEFS[k].name + ' 已写入产物库', 'ok', 6);
        });
      } else if (task.status === 'failed') {
        push('task.failed', task.error || '任务失败', 'bad', 4);
      } else if (task.status === 'running') {
        const runningText = task.id === 'analyze' ? 'equity-analyst · 正在检索并生成带 evidence 的 claims…'
          : task.id === 'draft' ? 'report-builder · 正在生成新的 report draft…'
            : (task.actor || task.name) + ' · 执行中…';
        push('tool.call', runningText, 'run', 4);
      }
    });
    if (plan.status === 'waiting_approval') push('approval.requested', '审批请求已创建 · 等待审批中心处理', 'wait', 7);
    if (plan.status === 'succeeded') {
      if (plan.approvalId) push('approval.approved', '审批通过，approval_resume turn 已启动', 'ok', 6);
      push('plan.finished', 'plan 已完成 · 产物与事件已归档', 'ok', 8);
    }
    if (plan.status === 'failed') push('plan.failed', plan.error || 'plan 失败', 'bad', 4);
    if (plan.status === 'cancelled') push('plan.cancelled', 'plan 已被取消，审批同步终止', 'idle', 4);
    return list;
  };

  const artifactsFor = function (kind, planId) {
    let keys;
    if (kind === 'queued') keys = [];
    else if (kind === 'running') keys = ['envelope', 'facts'];
    else if (kind === 'cancelled') keys = ['envelope', 'facts', 'analysis'];
    else if (kind === 'failed') keys = ['envelope', 'facts', 'analysis', 'report', 'draft', 'chart_rev', 'chart_margin'];
    else keys = ['envelope', 'facts', 'analysis', 'report', 'draft', 'chart_rev', 'chart_margin'];
    if (kind === 'done') keys = keys.concat(['final_md', 'final_docx']);
    return keys.map(function (key, i) {
      const d = ARTIFACT_DEFS[key];
      return {
        key: key, planId: planId, name: d.name, path: d.path, kind: d.kind,
        size: d.size, meta: d.meta,
        hash: 'sha256:' + hashOf(planId + key) + '…' + hashOf(key + i),
        task: key === 'envelope' || key === 'facts' ? 'collect'
          : key === 'analysis' ? 'analyze'
            : key === 'final_md' || key === 'final_docx' ? 'render' : 'draft'
      };
    });
  };

  const usageValue = function (v) {
    return parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, ''));
  };

  const normalizeUsage = function (plan) {
    const rows = plan.tasks.filter(function (s) { return s.status !== 'skipped' && s.cost && s.cost !== '—'; });
    const totalCost = usageValue(plan.cost);
    const totalTokens = usageValue(plan.tokens);
    if (!rows.length || !isFinite(totalCost) || !isFinite(totalTokens)) return;
    const costSum = rows.reduce(function (sum, s) { return sum + usageValue(s.cost); }, 0);
    const tokenSum = rows.reduce(function (sum, s) { return sum + usageValue(s.tokens); }, 0);
    if (!costSum || !tokenSum) return;
    let usedCost = 0;
    let usedTokens = 0;
    rows.forEach(function (s, i) {
      const last = i === rows.length - 1;
      const cost = last ? Math.max(0, totalCost - usedCost) : Math.round(usageValue(s.cost) * totalCost / costSum * 100) / 100;
      const tokens = last ? Math.max(0, totalTokens - usedTokens) : Math.round(usageValue(s.tokens) * totalTokens / tokenSum * 10) / 10;
      usedCost += cost;
      usedTokens += tokens;
      s.cost = '¥' + cost.toFixed(2);
      s.tokens = tokens.toFixed(1) + 'k';
    });
  };

  const makePlan = function (cfg) {
    const plan = Object.assign({
      type: '个股点评',
      skill: 'report_comment',
      skillVersion: '0.1.0',
      skillFingerprint: 'a94f02c7…c821'
    }, cfg);
    plan.tasks = tasksFor(cfg.kind);
    plan.tasks.forEach(function (s) {
      if (s.thread) s.thread = s.thread.replace('plan_id', plan.id);
    });
    normalizeUsage(plan);
    plan.artifacts = artifactsFor(cfg.kind, plan.id);
    plan.events = makeEvents(plan);
    delete plan.kind;
    return plan;
  };

  const plans = [
    makePlan({
      id: 'plan-moutai-20261120', ticker: '600519.SH', name: '贵州茅台',
      title: '2025 年三季报点评', kind: 'waiting',
      status: 'waiting_approval', posture: 'review-ready',
      asOf: '2026-11-19', startedAt: '2026-11-20 09:41:22', startClock: '09:41:22',
      duration: '6m 12s', cost: '¥1.84', tokens: '132.6k',
      approvalId: 'apr-001', waitingSince: '已等待 1 小时 23 分',
      reportAvailable: true
    }),
    makePlan({
      id: 'plan-battery-20261119', ticker: '300750.SZ', name: '宁德时代',
      title: '2025 三季报速评', kind: 'waiting',
      status: 'waiting_approval', posture: 'review-ready',
      asOf: '2026-11-19', startedAt: '2026-11-19 14:02:10', startClock: '14:02:10',
      duration: '6m 10s', cost: '¥1.52', tokens: '109.4k',
      approvalId: 'apr-002', waitingSince: '已等待 21 小时'
    }),
    makePlan({
      id: 'plan-zhongji-20261120', ticker: '300308.SZ', name: '中际旭创',
      title: 'Q3 业绩与订单跟踪点评', kind: 'screen',
      status: 'waiting_approval', posture: 'screen-grade',
      asOf: '2026-11-19', startedAt: '2026-11-20 08:55:41', startClock: '08:55:41',
      duration: '7m 03s', cost: '¥2.06', tokens: '151.8k',
      approvalId: 'apr-003', waitingSince: '已等待 2 小时 09 分'
    }),
    makePlan({
      id: 'plan-byd-20261119', ticker: '002594.SZ', name: '比亚迪',
      title: '2025 三季报点评', kind: 'waiting',
      status: 'waiting_approval', posture: 'review-ready',
      asOf: '2026-11-18', startedAt: '2026-11-19 21:10:33', startClock: '21:10:33',
      duration: '6m 31s', cost: '¥1.71', tokens: '121.3k',
      approvalId: 'apr-004', waitingSince: '审批已过期'
    }),
    makePlan({
      id: 'plan-smic-20261120', ticker: '688981.SH', name: '中芯国际',
      title: '2025 三季报点评', kind: 'running',
      status: 'running', posture: '—',
      asOf: '2026-11-19', startedAt: '2026-11-20 11:02:46', startClock: '11:02:46',
      duration: '进行中 3m 18s', cost: '¥0.28', tokens: '22.6k',
      approvalId: null, waitingSince: null
    }),
    makePlan({
      id: 'plan-haier-20261120', ticker: '600690.SH', name: '海尔智家',
      title: '2025 三季报点评', kind: 'queued',
      status: 'queued', posture: '—',
      asOf: '2026-11-19', startedAt: '2026-11-20 11:14:30', startClock: '11:14:30',
      duration: '已排队 3m 12s', cost: '—', tokens: '—',
      approvalId: null, waitingSince: null
    }),
    makePlan({
      id: 'plan-cmb-20261118', ticker: '600036.SH', name: '招商银行',
      title: '2025 三季报点评', kind: 'done',
      status: 'succeeded', posture: 'review-ready',
      asOf: '2026-11-17', startedAt: '2026-11-18 15:12:08', startClock: '15:12:08',
      duration: '6m 18s', cost: '¥1.44', tokens: '98.7k',
      approvalId: 'apr-005'
    }),
    makePlan({
      id: 'plan-pingan-20261115', ticker: '601318.SH', name: '中国平安',
      title: '2025 三季报点评', kind: 'failed',
      status: 'failed', posture: 'blocked',
      asOf: '2026-11-14', startedAt: '2026-11-15 13:30:22', startClock: '13:30:22',
      duration: '6m 02s', cost: '¥1.33', tokens: '104.9k',
      approvalId: null, error: 'submit_report 未通过：2 个数字未匹配 facts 白名单。'
    }),
    makePlan({
      id: 'plan-gree-20261119', ticker: '000651.SZ', name: '格力电器',
      title: '2025 三季报点评', kind: 'revising',
      status: 'running', posture: '—',
      asOf: '2026-11-19', startedAt: '2026-11-19 10:12:08', startClock: '10:12:08',
      duration: '修订中 6m 05s', cost: '¥1.33', tokens: '104.9k',
      approvalId: 'apr-006', waitingSince: null
    }),
    makePlan({
      id: 'plan-yiwei-20261118', ticker: '300014.SZ', name: '亿纬锂能',
      title: '定增预案事件快评', kind: 'cancelled',
      status: 'cancelled', posture: '—',
      asOf: '2026-11-17', startedAt: '2026-11-18 09:20:14', startClock: '09:20:14',
      duration: '3m 02s · 已取消', cost: '¥0.46', tokens: '28.1k',
      approvalId: 'apr-007', waitingSince: null
    })
  ];

  const getPlan = function (id) {
    return plans.find(function (r) { return r.id === id; });
  };

  const createPlan = function (opts) {
    const now = new Date();
    const date = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    const clockStr = pad(now.getHours()) + ':' + pad(now.getMinutes());
    const plan = makePlan({
      id: 'plan-' + opts.ticker.replace(/\./g, '') + '-' + Date.now().toString(36),
      ticker: opts.ticker,
      name: opts.name || opts.ticker,
      title: opts.title || '2025 年三季报点评',
      kind: 'running',
      status: 'running',
      posture: '—',
      asOf: opts.asOf || '2026-11-19',
      startedAt: date + ' ' + clockStr,
      startClock: clockStr + ':00',
      duration: '进行中 0m 02s',
      cost: '¥0.02',
      tokens: '1.2k',
      approvalId: null,
      waitingSince: null
    });
    plans.unshift(plan);
    return plan;
  };

  /* ------------------------------------------------------------------ 审批 */

  const approvals = [
    {
      id: 'apr-001', planId: 'plan-moutai-20261120', ticker: '600519.SH', name: '贵州茅台',
      reportTitle: '2025 年三季报点评', posture: 'review-ready',
      status: 'pending', overdue: false,
      question: '草稿已通过 submit_report（数字一致性 18/18、引用覆盖 9/9、posture 已设置）。通过后将自动发起 approval_resume turn 继续渲染。',
      gateSummary: [
        { label: 'numbers_tie_out · 18/18', ok: true },
        { label: 'citations_present · 9/9', ok: true },
        { label: 'posture_set · review-ready', ok: true },
        { label: 'news 缺口已标注', warn: true }
      ],
      summary: '收入与利润保持双位数增长，毛利率同比 -0.32pct；合同负债较年初 -8.4%，Q4 回款节奏为主要跟踪点。',
      risk: 'news 端点不可用，正文未包含任何新闻事实；新闻证据缺口已在报告与 envelope.warnings 中标注。',
      assignee: '张思杰', dueAt: '2026-11-21 09:41', dueLabel: '明天 09:41',
      createdAt: '2026-11-20 10:55', decidedBy: null, decision: null, comment: null
    },
    {
      id: 'apr-002', planId: 'plan-battery-20261119', ticker: '300750.SZ', name: '宁德时代',
      reportTitle: '2025 三季报速评', posture: 'review-ready',
      status: 'pending', overdue: false,
      question: '速评已通过 submit_report，盈利预测假设已显式标注。请确认是否进入交付渲染。',
      gateSummary: [
        { label: 'numbers_tie_out · 22/22', ok: true },
        { label: 'citations_present · 7/7', ok: true },
        { label: 'posture_set · review-ready', ok: true },
        { label: '估值数据 snapshot_only', warn: true }
      ],
      summary: 'Q3 出货环比 +9%，单位盈利稳定；预计 2026 年产能利用率回升，毛利率维持 19%–20% 区间假设。',
      risk: '估值使用当前快照回溯，仅用于研究通道，不得进入回测。',
      assignee: '张思杰', dueAt: '2026-11-20 18:00', dueLabel: '今天 18:00',
      createdAt: '2026-11-19 14:08', decidedBy: null, decision: null, comment: null
    },
    {
      id: 'apr-003', planId: 'plan-zhongji-20261120', ticker: '300308.SZ', name: '中际旭创',
      reportTitle: 'Q3 业绩与订单跟踪点评', posture: 'screen-grade',
      status: 'pending', overdue: false,
      question: 'submit_report 已通过，但报告为 screen-grade 初筛稿。通过后仅用于内部流转，不得对外发布；如有异议请驳回并回到对话修订。',
      gateSummary: [
        { label: 'numbers_tie_out · 16/16', ok: true },
        { label: 'citations_present · 7/7', ok: true },
        { label: 'posture_set · screen-grade', warn: true }
      ],
      summary: '初筛稿基于已核验事实生成，结论覆盖 Q3 收入、毛利率与新签订单，但缺少盈利预测章节。',
      risk: '订单数据仅来自公开网页，置信度 medium；不得作为最终交付稿导出。',
      assignee: '王一鸣', dueAt: '2026-11-20 20:00', dueLabel: '今天 20:00',
      createdAt: '2026-11-20 09:03', decidedBy: null, decision: null, comment: null
    },
    {
      id: 'apr-004', planId: 'plan-byd-20261119', ticker: '002594.SZ', name: '比亚迪',
      reportTitle: '2025 三季报点评', posture: 'review-ready',
      status: 'expired', overdue: true,
      question: '该审批已超过 24 小时 SLA，状态由服务端置为 expired；任务仍暂停在 waiting_approval。',
      gateSummary: [
        { label: 'numbers_tie_out · 20/20', ok: true },
        { label: 'citations_present · 8/8', ok: true },
        { label: 'posture_set · review-ready', ok: true },
        { label: '审批已过期', warn: true }
      ],
      summary: 'Q3 销量与单车盈利超预期，海外市场贡献提升；报告建议补充分区域销量拆分。',
      risk: '海外销量数据来自业绩说明会网页，时效性需人工确认。',
      assignee: '张思杰', dueAt: '2026-11-20 09:00', dueLabel: '已过期',
      createdAt: '2026-11-19 21:16', decidedBy: null, decision: null, comment: null,
      expiredAt: '2026-11-20 09:00'
    },
    {
      id: 'apr-005', planId: 'plan-cmb-20261118', ticker: '600036.SH', name: '招商银行',
      reportTitle: '2025 年三季报点评', posture: 'review-ready',
      status: 'approved', overdue: false,
      question: '草稿已通过 submit_report，请审核。',
      gateSummary: [
        { label: 'numbers_tie_out · 17/17', ok: true },
        { label: 'citations_present · 6/6', ok: true },
        { label: 'posture_set · review-ready', ok: true }
      ],
      summary: '净息差降幅收窄，财富管理收入回暖，维持全年分红率假设。',
      risk: '无重大缺口。',
      assignee: '王一鸣', dueAt: '2026-11-18 16:20', dueLabel: '已完成',
      createdAt: '2026-11-18 15:18', decidedBy: '王一鸣', decision: 'approve',
      comment: '同意交付。请补充 Q4 净息差敏感性说明。', decidedAt: '2026-11-18 16:20'
    },
    {
      id: 'apr-006', planId: 'plan-gree-20261119', ticker: '000651.SZ', name: '格力电器',
      reportTitle: '2025 年三季报点评', posture: 'review-ready',
      status: 'rejected', overdue: false,
      question: '草稿已通过 submit_report，请审核。',
      gateSummary: [
        { label: 'numbers_tie_out · 15/15', ok: true },
        { label: 'citations_present · 6/6', ok: true },
        { label: 'posture_set · review-ready', ok: true }
      ],
      summary: '收入端承压但毛利率改善，合同负债环比回升；海外渠道拆分证据不足。',
      risk: '海外渠道拆分仅有公开网页来源，需补充公告或调研证据。',
      assignee: '张思杰', dueAt: '2026-11-19 14:20', dueLabel: '已驳回',
      createdAt: '2026-11-19 10:20', decidedBy: '张思杰', decision: 'reject',
      comment: '海外渠道拆分证据不足，请回到对话补充公告或调研证据后重新起草。', decidedAt: '2026-11-19 11:05'
    },
    {
      id: 'apr-007', planId: 'plan-yiwei-20261118', ticker: '300014.SZ', name: '亿纬锂能',
      reportTitle: '定增预案事件快评', posture: 'review-ready',
      status: 'cancelled', overdue: false,
      question: '定增预案快评已通过 submit_report，等待审批。',
      gateSummary: [
        { label: 'numbers_tie_out · 11/11', ok: true },
        { label: 'citations_present · 5/5', ok: true },
        { label: 'posture_set · review-ready', ok: true }
      ],
      summary: '定增规模与募投项目已披露，短期摊薄有限；需等待交易所问询回复。',
      risk: '事件仍在推进中，公告口径可能变化。',
      assignee: '张思杰', dueAt: '2026-11-19 09:20', dueLabel: '任务已取消',
      createdAt: '2026-11-18 09:26', decidedBy: null, decision: null,
      comment: '任务已由用户取消，审批自动置为 cancelled。', decidedAt: '2026-11-18 10:15'
    }
  ];

  const refreshApprovalBadge = function () {
    const el = document.getElementById('approval-count');
    if (!el) return;
    const n = approvals.filter(function (a) { return a.status === 'pending'; }).length;
    el.textContent = String(n);
    el.style.display = n ? 'inline-flex' : 'none';
  };

  /* ------------------------------------------------------------------ 设置 */

  const models = [
    {
      tier: 'fast', name: 'deepseek-flash', provider: 'DeepSeek', status: 'online',
      use: '工具路由、结构化抽取、短摘要', concurrency: '8', price: '¥0.8 / 百万 tokens',
      latency: '820 ms', tone: 'blue'
    },
    {
      tier: 'standard', name: 'deepseek-chat', provider: 'DeepSeek', status: 'online',
      use: '主对话、data-prep、report-builder', concurrency: '6', price: '¥2.0 / 百万 tokens',
      latency: '1.4 s', tone: 'green'
    },
    {
      tier: 'strong', name: 'claude-sonnet', provider: 'Anthropic', status: 'online',
      use: 'equity-analyst、quant-researcher', concurrency: '3', price: '¥21.0 / 百万 tokens',
      latency: '2.1 s', tone: 'violet'
    }
  ];

  const endpoints = [
    { name: 'a-share', tools: 21, status: 'ok', note: '行情、财报、估值、龙虎榜', limit: '20 req / 60s（窗口待 Q-01 确认）' },
    { name: 'meta', tools: 2, status: 'ok', note: '标的检索与列表', limit: '同上' },
    { name: 'a-share-index', tools: 4, status: 'ok', note: '指数目录、当前成分、行情', limit: '同上' },
    { name: 'fund', tools: 36, status: 'ok', note: '资料、净值、持仓、经理（P0 子集）', limit: '同上' },
    { name: 'futures', tools: 13, status: 'ok', note: '合约、持仓、仓单、基差（P0 子集）', limit: '同上' },
    { name: 'options', tools: 4, status: 'p1', note: '期权链 · P1', limit: '—' },
    { name: 'news', tools: 0, status: 'bad', note: 'POST 返回 405，本期不可用（Q-02）', limit: '不暴露给模型' },
    { name: 'hk-share', tools: 0, status: 'bad', note: 'initialize 失败，本期不可用（Q-02）', limit: '不暴露给模型' }
  ];

  const skills = [
    {
      name: 'report_comment', title: '个股点评', version: '0.1.0',
      desc: '以对话为入口完成单票点评：经数据网关取数、分析、起草、submit_report 门禁、审批与渲染。',
      tools: 4, enabled: true, installed: true, updated: '2026-11-20',
      phase: 'P0', builtin: true, kind: 'official', category: '研究流程',
      contextCost: '~6.8k tokens', installs: 1, scope: '组织 · P0 内置', lastUsed: '今天 10:55',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取工作区附件', '调用数据网关 MCP 工具', '写入报告产物'],
      dependencies: [],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'tool', label: 'load_skill', count: 1 },
        { type: 'tool', label: 'submit_report', count: 1 },
        { type: 'tool', label: 'render_report', count: 1 },
        { type: 'reference', label: 'report-comment.md' },
        { type: 'schema', label: 'report.schema.json' },
        { type: 'template', label: 'stock-comment.md' }
      ],
      changelog: ['P0 内置：三道报告门禁', '审批通过后由 approval_resume turn 继续渲染']
    },
    {
      name: 'research-conventions', title: '研究写作与合规口径', version: '1.2.0',
      desc: '研究口径、附件使用与内部合规写作规范。',
      tools: 3, enabled: true, installed: true, updated: '2026-11-02',
      kind: 'official', category: '研究规范', contextCost: '~2.1k tokens',
      installs: 1280, scope: '组织 · 强制启用', lastUsed: '今天 09:41',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取工作区配置', '读取机构写作规范'],
      dependencies: [],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'writing-conventions.md' },
        { type: 'reference', label: 'compliance-checklist.md' }
      ],
      changelog: ['补充新闻证据缺口写作口径', '新增引用编号格式要求']
    },
    {
      name: 'data-manifest', title: 'MCP 取数与溯源规范', version: '1.0.0',
      desc: '经数据网关调用已启用 MCP 工具；数值 claim 必须绑定 envelope / provenance。',
      tools: 4, enabled: true, installed: true, updated: '2026-11-27',
      kind: 'official', category: '研究规范', contextCost: '~1.4k tokens',
      installs: 1164, scope: '组织 · 强制启用', lastUsed: '今天 09:41',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取 MCP envelope', '写入 warnings 与 provenance'],
      dependencies: [],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'envelope-schema.json' },
        { type: 'tool', label: 'data.get_financials', count: 1 }
      ],
      changelog: ['P0 改为 MCP 工具直出', 'gap 写入 envelope.warnings']
    },
    {
      name: 'equity-analysis', title: '股票基本面分析', version: '1.0.3',
      desc: '财务分析、预测与估值的工作流与 claim 契约。',
      tools: 12, enabled: true, installed: true, updated: '2026-11-12',
      kind: 'official', category: '分析研究', contextCost: '~4.2k tokens',
      installs: 986, scope: '组织 · 全员可用', lastUsed: '今天 09:41',
      updateAvailable: true, source: 'AlphaStation 官方',
      permissions: ['调用已启用 MCP 工具', '读取来源 provenance', '生成分析 artifacts'],
      dependencies: ['data-manifest@>=0.9'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'valuation-framework.md' },
        { type: 'reference', label: 'earnings-review.md' },
        { type: 'tool', label: 'data.get_financials', count: 6 }
      ],
      changelog: ['新增合同负债与回款分析模板', '修正估值分位引用口径']
    },
    {
      name: 'report-writing', title: '研报结构与引用', version: '1.1.0',
      desc: '研报结构、引用要求与数值占位符约定。',
      tools: 5, enabled: true, installed: true, updated: '2026-11-08',
      kind: 'official', category: '写作交付', contextCost: '~3.1k tokens',
      installs: 874, scope: '组织 · 全员可用', lastUsed: '今天 09:43',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取模板', '写入研报草稿'],
      dependencies: ['research-conventions@>=1.2'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'template', label: 'stock-comment.md' },
        { type: 'reference', label: 'citation-rules.md' }
      ],
      changelog: ['新增图表占位符', '调整风险提示章节模板']
    },
    {
      name: 'docx-render', title: 'DOCX 模板渲染', version: '1.0.0',
      desc: 'DOCX 模板渲染与非标准排版处理。',
      tools: 2, enabled: true, installed: true, updated: '2026-10-19',
      kind: 'official', category: '写作交付', contextCost: '~0.8k tokens',
      installs: 702, scope: '组织 · 全员可用', lastUsed: '昨天 16:29',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取产物文件', '生成导出文件'],
      dependencies: ['report-writing@>=1.0'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'template', label: 'report-template.docx' },
        { type: 'tool', label: 'report.render', count: 1 }
      ],
      changelog: ['修复页眉域更新问题']
    },
    {
      name: 'pdf-render', title: 'PDF 渲染与排版', version: '0.8.0',
      desc: 'PDF 渲染与字体、页眉页脚处理（P1 预览）。',
      tools: 2, enabled: false, installed: true, updated: '2026-10-30',
      kind: 'official', category: '写作交付', contextCost: '~0.9k tokens',
      installs: 418, scope: '个人 · 已停用', lastUsed: '10-30 11:20',
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取产物文件', '生成导出文件'],
      dependencies: ['report-writing@>=1.0'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'template', label: 'pdf-theme.css' }
      ],
      changelog: ['中文字体回退修复']
    },
    {
      name: 'peer-comps', title: '可比公司估值矩阵', version: '1.4.2',
      desc: '自动拉取可比公司、统一会计口径并生成估值矩阵。',
      tools: 8, enabled: false, installed: false, updated: '2026-11-14',
      kind: 'official', category: '分析研究', contextCost: '~3.4k tokens',
      installs: 642, scope: '未安装', lastUsed: null,
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取行情与财务数据', '写入分析 artifacts'],
      dependencies: ['equity-analysis@>=1.0'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'comps-methodology.md' },
        { type: 'tool', label: 'data.get_peers', count: 2 }
      ],
      changelog: ['新增 EV/EBITDA 口径', '支持跨市场可比']
    },
    {
      name: 'earnings-call-qa', title: '业绩会问答抽取', version: '0.6.0',
      desc: '从电话会转写中抽取管理层问答、指引与关键表述。',
      tools: 4, enabled: false, installed: false, updated: '2026-11-09',
      kind: 'official', category: '分析研究', contextCost: '~2.7k tokens',
      installs: 388, scope: '未安装', lastUsed: null,
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取附件片段', '写入事实候选'],
      dependencies: ['research-conventions@>=1.2'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'qa-extraction.md' }
      ],
      changelog: ['支持说话人分离结果', '新增指引识别']
    },
    {
      name: 'three-statement-check', title: '三表勾稽校验', version: '1.1.1',
      desc: '检查利润表、资产负债表与现金流量表的勾稽关系与异常项。',
      tools: 7, enabled: false, installed: false, updated: '2026-10-24',
      kind: 'official', category: '分析研究', contextCost: '~2.8k tokens',
      installs: 517, scope: '未安装', lastUsed: null,
      updateAvailable: false, source: 'AlphaStation 官方',
      permissions: ['读取财务 MCP envelope', '写入校验报告'],
      dependencies: ['data-manifest@>=0.9'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'tie-out-rules.md' },
        { type: 'tool', label: 'data.get_financials', count: 3 }
      ],
      changelog: ['新增现金流异常检测']
    },
    {
      name: 'event-driven-comment', title: '事件驱动快评', version: '0.9.0',
      desc: '针对公告、政策与行业事件生成结构化快评骨架。',
      tools: 4, enabled: false, installed: false, updated: '2026-11-06',
      kind: 'community', category: '写作交付', contextCost: '~4.1k tokens',
      installs: 204, scope: '未安装', lastUsed: null,
      updateAvailable: false, source: '社区 · 申万研究',
      permissions: ['读取附件', '写入研报草稿'],
      dependencies: ['report-writing@>=1.0'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'reference', label: 'event-playbook.md' },
        { type: 'template', label: 'flash-note.md' }
      ],
      changelog: ['新增政策事件模板']
    },
    {
      name: 'deck-builder', title: '路演 Deck 生成', version: '0.7.2',
      desc: '将研报要点转换为路演 Deck 结构与图表布局。',
      tools: 5, enabled: false, installed: false, updated: '2026-11-01',
      kind: 'community', category: '写作交付', contextCost: '~5.6k tokens',
      installs: 156, scope: '未安装', lastUsed: null,
      updateAvailable: false, source: '社区 · AlphaStation Labs',
      permissions: ['读取研报产物', '生成 PPTX artifacts'],
      dependencies: ['report-writing@>=1.0', 'docx-render@>=1.0'],
      components: [
        { type: 'skill', label: 'SKILL.md' },
        { type: 'template', label: 'pitch-deck.stptx' },
        { type: 'tool', label: 'deck.render', count: 1 }
      ],
      changelog: ['新增估值页布局']
    }
  ];

  skills.forEach(function (s) {
    if (s.name === 'report_comment') return;
    s.phase = 'P1';
    s.installed = false;
    s.enabled = false;
    s.scope = 'P1 · 未启用';
    s.lastUsed = null;
    s.updateAvailable = false;
  });

  const getSkill = function (name) {
    return skills.find(function (s) { return s.name === name; });
  };

  /* ------------------------------------------------------------------ MCP 连接器 */

  const connectors = [
    {
      id: 'fuyao', name: '同花顺 fuyao', vendor: '同花顺', kind: 'official',
      category: '行情与财务数据', status: 'degraded', scope: '组织',
      transport: 'sse', transportLabel: 'SSE',
      url: 'https://mcp.fuyao.local/stream',
      authType: 'bearer', auth: 'Bearer · 密管引用 fuyao_token',
      builtin: true, enabled: true,
      tools: 8, lastSync: '今天 08:01', latencyMs: 214, lastError: 'news 405 · hk-share initialize 失败',
      installedAt: '2026-10-12', owner: '平台管理员',
      description: '内置 A 股行情、财务、估值、指数、基金与期货。领域工具已归并为 data.* / meta.*；news 与 hk-share 不暴露。',
      permissions: ['读取行情与财务数据', '读取指数成分', '读取基金与期货资料'],
      notes: 'Q-02：news 返回 405、hk-share initialize 失败，两个端点不进入任何 Agent 工具面。',
      toolList: [
        { name: 'data.get_quote', desc: '标的快照行情', enabled: true },
        { name: 'data.get_history', desc: '日/周/月 K 线', enabled: true },
        { name: 'data.get_financials', desc: '三大报表与财务指标', enabled: true },
        { name: 'data.get_valuation', desc: '估值快照（批量 ≤100）', enabled: true },
        { name: 'data.get_index', desc: '指数目录 / 当前成分 / 行情', enabled: true },
        { name: 'data.get_fund', desc: '基金资料 / 净值 / 持仓', enabled: true },
        { name: 'data.get_futures', desc: '期货合约 / 持仓 / 基差', enabled: true },
        { name: 'meta.search', desc: '标的模糊检索', enabled: true }
      ]
    },
    {
      id: 'financekb', name: '内部财务知识库', vendor: 'AlphaStation', kind: 'internal',
      category: '文档与知识库', status: 'ok', scope: '组织',
      transport: 'streamable_http', transportLabel: 'Streamable HTTP',
      url: 'https://kb.local/mcp',
      authType: 'bearer', auth: 'Bearer · 密管引用 kb_token',
      builtin: true, enabled: true,
      tools: 4, lastSync: '今天 09:38', latencyMs: 86, lastError: null,
      installedAt: '2026-10-18', owner: '平台管理员',
      description: '检索内部研报库、公告与会议纪要，返回带 docId / chunkId 的可溯源片段。不接行情端点。',
      permissions: ['读取内部研报库', '读取公告与纪要'],
      notes: '默认只返回带页码定位的片段；无定位的片段会被知识库拒绝。',
      toolList: [
        { name: 'kb.search', desc: '关键词 / 语义检索', enabled: true },
        { name: 'kb.get_chunk', desc: '读取文档片段', enabled: true },
        { name: 'kb.list_documents', desc: '列出命中文档', enabled: true },
        { name: 'kb.resolve_citation', desc: '解析引用定位', enabled: true }
      ]
    },
    {
      id: 'workspace-files', name: '工作区文件', vendor: 'AlphaStation', kind: 'internal',
      category: '本地文件', status: 'ok', scope: '个人',
      transport: 'streamable_http', transportLabel: 'Streamable HTTP',
      url: 'https://files.local/mcp',
      authType: 'none', auth: '本地会话',
      builtin: true, enabled: true,
      tools: 4, lastSync: '今天 10:44', latencyMs: 12, lastError: null,
      installedAt: '2026-10-18', owner: '张思杰',
      description: '读取用户上传的 PDF、XLSX 与文本附件，供当前 Turn/Plan 引用；不写入 financekb。',
      permissions: ['读取当前工作区附件'],
      notes: '仅访问当前工作区挂载目录，不扫描本机其他路径。',
      toolList: [
        { name: 'files.list', desc: '列出工作区文件', enabled: true },
        { name: 'files.read', desc: '读取文件片段', enabled: true },
        { name: 'files.parse_pdf', desc: '解析 PDF', enabled: true },
        { name: 'files.parse_xlsx', desc: '解析表格', enabled: false }
      ]
    },
    {
      id: 'eastmoney', name: '东财基金 MCP', vendor: '用户接入', kind: 'community',
      category: '基金与持仓', status: 'ok', scope: '组织',
      transport: 'streamable_http', transportLabel: 'Streamable HTTP',
      url: 'https://mcp.eastmoney.example/mcp',
      authType: 'bearer', auth: 'Bearer · ••••••••3c21',
      builtin: false, enabled: true,
      tools: 3, lastSync: '今天 11:02', latencyMs: 340, lastError: null,
      installedAt: '2026-11-26', owner: '张思杰',
      description: '用户接入的外部基金 MCP。工具默认不全量暴露，需在详情页勾选。',
      permissions: ['读取基金净值', '读取持仓'],
      notes: '透传命名 eastmoney__*；未勾选的工具不会进入模型工具面。',
      toolList: [
        { name: 'eastmoney__fund_nav', desc: '基金净值序列', enabled: true },
        { name: 'eastmoney__holder', desc: '持仓明细', enabled: true },
        { name: 'eastmoney__manager', desc: '基金经理履历', enabled: false }
      ]
    },
    {
      id: 'macro-sse', name: '宏观日历 MCP', vendor: '用户接入', kind: 'community',
      category: '宏观数据', status: 'down', scope: '组织',
      transport: 'sse', transportLabel: 'SSE',
      url: 'https://mcp.macro.invalid/sse',
      authType: 'header', auth: 'X-API-Key · ••••••••',
      builtin: false, enabled: false,
      tools: 0, lastSync: '今天 10:12', latencyMs: null, lastError: 'handshake timeout after 8s',
      installedAt: '2026-11-27', owner: '张思杰',
      description: '接入失败示例。握手超时后标记 down，并保持停用，避免污染工具面。',
      permissions: [],
      notes: '可编辑 URL/密钥后重新探测；删除仅对用户接入生效。',
      toolList: []
    }
  ];

  connectors.forEach(function (c) {
    c.phase = 'P0';
    if (!c.toolList) c.toolList = [];
    c.tools = c.toolList.length;
  });

  const getConnector = function (id) {
    return connectors.find(function (c) { return c.id === id; });
  };

  /* ------------------------------------------------------------------ 研究 Agent */

  const agents = [
    {
      id: 'agent-moutai', name: '茅台季报跟踪简报', status: 'active', wsId: 'ws-moutai',
      desc: '每周一自动读取茅台最新公告与工作区附件，生成一页季报跟踪简报并提交审批。',
      schedule: '每周一 08:30', cadence: '每周', nextRun: '2026-11-23 08:30',
      lastPlan: '2026-11-16 08:31', lastPlanId: 'plan-moutai-20261120',
      planCount: 6, owner: '张思杰', posture: 'review-ready',
      instructions: '按研究规范汇总收入、利润、合同负债与渠道批价；news 缺口必须显式标注；所有数字绑定来源。',
      skillIds: ['equity-analysis', 'report-writing', 'data-manifest'],
      connectorIds: ['fuyao', 'financekb'],
      fileIds: ['贵州茅台2025三季报.pdf', '白酒渠道调研纪要.docx'],
      output: '一页简报 + 数据表',
      audience: '权益研究组'
    },
    {
      id: 'agent-battery', name: '锂电产业链周报', status: 'active', wsId: 'ws-battery',
      desc: '每周五汇总排产、价格与重点公司公告，输出产业链周报与异动清单。',
      schedule: '每周五 17:00', cadence: '每周', nextRun: '2026-11-27 17:00',
      lastPlan: '2026-11-20 17:02', lastPlanId: 'plan-battery-20261119',
      planCount: 9, owner: '李雨桐', posture: 'review-ready',
      instructions: '关注电芯排产、碳酸锂价格与储能订单；将未经验证的网页抓取排除在结论之外。',
      skillIds: ['equity-analysis', 'data-manifest'],
      connectorIds: ['fuyao', 'financekb'],
      fileIds: [],
      output: '周报 + 异动清单',
      audience: '新能源组'
    },
    {
      id: 'agent-morning', name: '组合异动晨报', status: 'paused', wsId: 'ws-moutai',
      desc: '每个交易日 08:00 检查核心持仓的公告、价格与评级变化，生成晨报草稿。',
      schedule: '交易日 08:00', cadence: '每日', nextRun: '—',
      lastRun: '2026-11-14 08:01', lastRunId: null,
      planCount: 21, owner: '张思杰', posture: 'screen-grade',
      instructions: '仅使用工作区附件与已启用 MCP；新闻端点不可用时跳过新闻触发条件。',
      skillIds: ['equity-analysis', 'event-driven-comment'],
      connectorIds: ['fuyao'],
      fileIds: ['白酒渠道调研纪要.docx'],
      output: '晨报草稿',
      audience: '组合管理组'
    },
    {
      id: 'agent-bank', name: '银行息差月报', status: 'active', wsId: 'ws-banks',
      desc: '每月首个工作日更新银行息差与资产质量观察，输出月报表格与要点。',
      schedule: '每月 1 日 09:00', cadence: '每月', nextRun: '2026-12-01 09:00',
      lastPlan: '2026-11-01 09:03', lastPlanId: 'plan-cmb-20261118',
      planCount: 3, owner: '张思杰', posture: 'review-ready',
      instructions: '对比披露口径与内部测算表；明确标注静态测算不可用于回测。',
      skillIds: ['equity-analysis', 'report-writing'],
      connectorIds: ['fuyao', 'financekb'],
      fileIds: [],
      output: '月报 + 测算表',
      audience: '金融组'
    }
  ];

  agents.forEach(function (a) { a.phase = 'P1'; });

  const getAgent = function (id) {
    return agents.find(function (a) { return a.id === id; });
  };

  const members = [
    { name: '张思杰', initials: 'ZSJ', email: 'local@alphastation.local', role: '管理员', roleKey: 'admin', title: '研究员', tone: '' },
    { name: '李雨桐', initials: 'LYT', email: 'liyt@alphastation.local', role: '成员', roleKey: 'member', title: '研究员', tone: 'b' },
    { name: '王一鸣', initials: 'WYM', email: 'wangym@alphastation.local', role: '审批人', roleKey: 'approver', title: '研究负责人 · 审批人', tone: 'c' },
    { name: '陈可', initials: 'CK', email: 'chenk@alphastation.local', role: '管理员', roleKey: 'admin', title: '平台管理员', tone: 'b' }
  ];

  const notifications = [
    { id: 'n1', tone: 'warn', icon: 'clock', title: '审批已过期', desc: '比亚迪 · 2025 年三季报点评 审批超过 24h SLA，已标记为 expired。', time: '12 分钟前', href: '#/approvals' },
    { id: 'n2', tone: 'ok', icon: 'check', title: '任务完成', desc: '招商银行 · 2025 年三季报点评 已渲染 DOCX，可在任务详情下载。', time: '昨天 16:29', href: '#/plans/plan-cmb-20261118' },
    { id: 'n3', tone: 'info', icon: 'alert', title: '数据源降级', desc: 'fuyao news 端点返回 405，已标记不可用；相关任务会记录 envelope.warnings。', time: '今天 08:01', href: '#/settings?tab=gateway&id=fuyao' }
  ];

  const cost = {
    total: '¥1,284.6',
    delta: '+12.4%',
    rows: [
      { label: 'strong', amount: '¥742.3', pct: 58 },
      { label: 'standard', amount: '¥406.1', pct: 32 },
      { label: 'fast', amount: '¥136.2', pct: 10 }
    ]
  };

  /* ------------------------------------------------------------------ P1 预览 */

  const factors = [
    { name: '动量 · 20D', category: '价量', ic: 0.041, icir: 0.62, turnover: '18.4%', coverage: '98.2%', status: '已验证', updated: '11-12' },
    { name: '波动率 · 60D', category: '价量', ic: -0.038, icir: -0.55, turnover: '12.1%', coverage: '99.1%', status: '已验证', updated: '11-12' },
    { name: '营收增速 · TTM', category: '财务', ic: 0.027, icir: 0.41, turnover: '9.8%', coverage: '94.6%', status: '已验证', updated: '11-05' },
    { name: 'ROE 稳定性 · 8Q', category: '财务', ic: 0.033, icir: 0.48, turnover: '7.4%', coverage: '92.3%', status: '草稿', updated: '10-29' },
    { name: '换手冲击 · 5D', category: '价量', ic: -0.019, icir: -0.22, turnover: '31.6%', coverage: '97.8%', status: '草稿', updated: '10-28' }
  ];

  const experiments = [
    { name: '动量 × 低波动 双因子', snapshot: 'snap_20261115', commit: 'a1006ed', config: 'cfg_81f3d2', ic: '0.052', result: '待复现' },
    { name: '营收增速 × ROE 稳定性', snapshot: 'snap_20261101', commit: '86eed93', config: 'cfg_3be071', ic: '0.044', result: '已登记' },
    { name: '换手冲击反转（行业中性化）', snapshot: 'snap_20261028', commit: 'cd20ca0', config: 'cfg_9f24c8', ic: '0.031', result: '已登记' }
  ];

  const backtests = [
    { name: '中证 300 · 动量 20D 多头', period: '2019-01 ~ 2026-10', annual: '18.4%', sharpe: '1.31', mdd: '-12.6%', turnover: '3.2×' },
    { name: '全 A · 低波动 60D 多头', period: '2019-01 ~ 2026-10', annual: '14.7%', sharpe: '1.08', mdd: '-9.8%', turnover: '2.4×' },
    { name: '中证 500 · 双因子 20/60', period: '2020-01 ~ 2026-10', annual: '20.2%', sharpe: '1.22', mdd: '-15.1%', turnover: '4.1×' }
  ];

  const equityCurve = [100, 104, 103, 109, 114, 112, 119, 124, 121, 129, 135, 132, 141, 148, 145, 154, 162, 158, 167, 176, 172, 181, 190, 187, 198];

  const chatReply = [
    { type: 'h', text: '我先基于当前工作区已启用的 MCP 工具与来源做了核对：' },
    { type: 'p', text: '这份 2025Q3 取数已固定 as-of 为 2026-11-19，覆盖利润表、资产负债表与现金流共 42 个字段；news 端点当前不可用，相关事实已从分析中剔除，并在 envelope.warnings 里记录了 gap。', cites: ['prov-001', 'prov-005'] },
    {
      type: 'ul', items: [
        { text: '收入与利润仍保持双位数增长，增速较上半年放缓，但未出现趋势性恶化；', cites: ['prov-001'] },
        { text: '合同负债较年初下降 8.4%，结合附注判断主要是确认节奏，而非渠道压力的强信号；', cites: ['prov-005', 'prov-007'] },
        { text: '估值处于近十年中位数下方，PE(TTM) 分位 38.2%，但该分位为快照回溯，不适用于回测。', cites: ['prov-003'] }
      ]
    },
    { type: 'p', text: '如果你需要，我可以把上述结论整理成「核心结论 + 关键数据表」两段，写入当前研报草稿的对应章节；涉及数字会自动引用 facts 白名单。' }
  ];

  return {
    user, sources, getSource,
    workspaces, threads, files, report, qaChecks,
    plans, getPlan, createPlan, approvals, refreshApprovalBadge,
    models, endpoints,
    connectors, getConnector, agents, getAgent,
    skills, getSkill, members, notifications, cost,
    factors, experiments, backtests, equityCurve,
    chatReply,
    reportCitation: function (n) {
      return report.citations.find(function (c) { return c.n === n; });
    },
    approvalForPlan: function (planId) {
      return approvals.find(function (a) { return a.planId === planId; });
    },
    /* 兼容别名：旧 run 词汇引用统一迁移到 plan 体系（同一引用，无复制） */
    runs: plans, getRun: getPlan, createRun: createPlan,
    approvalForRun: function (planId) {
      return approvals.find(function (a) { return a.planId === planId; });
    }
  };
})();
