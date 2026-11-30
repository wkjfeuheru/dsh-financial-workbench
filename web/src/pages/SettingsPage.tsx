import { FormEvent, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { auditLogs, Connector, errorMessage, settings } from '../api'
import { Icon } from '../icons'
import { LoadMore, usePagedList } from '../pagination'
import { Skeleton, toast } from '../ui'
import { Members } from './Members'

const labels: Record<string, string> = {
  postgres: 'PostgreSQL', redis: 'Redis', minio: 'MinIO',
  data_gateway: '行情 MCP', knowledge: '知识 MCP', model: '云端模型',
}
const statusText: Record<string, string> = { ok: '可用', unavailable: '不可用', unconfigured: '未配置', online: '在线', offline: '未配置' }
const tabs = [['models', '模型与成本'], ['gateway', '数据网关'], ['members', '成员与权限'], ['security', '安全与审计']] as const
type Identity = { account_enabled: boolean; user: { id: string; role: string; display_name?: string } }

const policies = [
  { icon: 'shield', title: '密钥托管', desc: '模型与 MCP 密钥只写入服务端，前端不回显。' },
  { icon: 'list', title: '审计留存', desc: '审批、导出、配置与成员变更写入审计日志，管理员可检索。' },
  { icon: 'download', title: '导出水印', desc: '覆盖研究时点、来源链与免责声明，不会改写已冻结的报告文件。' },
  { icon: 'checkCircle', title: '独立复核', desc: 'review 请求修订时保留人工处置；运行时失败仅允许管理员显式降级。' },
]

export function SettingsPage({ query }: { query?: URLSearchParams }) {
  const requested = query?.get('tab')
  const active = tabs.some(([key]) => key === requested) ? requested! : 'models'
  return <div className="page">
    <div className="page-head"><div>
      <div className="eyebrow"><Icon name="settings" />系统</div>
      <h1>设置</h1>
      <div className="head-sub">模型与成本、数据网关、成员权限和安全审计集中在这里。密钥只保存在服务端。</div>
    </div></div>
    <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
      {tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={active === key}
        onClick={() => { location.hash = key === 'models' ? '#/settings' : '#/settings?tab=' + key }}>{label}</button>)}
    </div>
    {active === 'models' && <ModelsPanel />}
    {active === 'gateway' && <GatewayPanel />}
    {active === 'members' && <MembersPanel />}
    {active === 'security' && <SecurityPanel />}
  </div>
}

function ModelsPanel() {
  const readiness = useQuery({
    queryKey: ['readiness'],
    queryFn: async (): Promise<Record<string, string>> => {
      const response = await fetch('/readyz', { cache: 'no-store' })
      if (!response.ok && response.status !== 503) throw new Error('获取状态失败')
      const { checks } = await response.json()
      if (!checks) throw new Error('获取状态失败')
      return checks
    },
    refetchInterval: 30000,
  })
  const models = useQuery({ queryKey: ['models'], queryFn: settings.models })
  const cost = useQuery({ queryKey: ['cost'], queryFn: settings.cost })
  const unknown = cost.data?.unknown
  return <>
    <section className="card card-table mb-16">
      <div className="card-head"><div className="card-title"><Icon name="cpu" />模型档位
        <span className="card-sub">由服务端配置，前端只读</span></div>
        {cost.data && <span className="chip outline"><Icon name="wallet" />近 30 天 ¥ {cost.data.total.cost_cny}</span>}</div>
      {models.isPending && <Skeleton rows={3} />}
      {models.isError && <div className="card-pad"><div className="notice red" role="alert"><Icon name="alert" /><span>{errorMessage(models.error)}</span></div></div>}
      {models.data && <div className="tbl-wrap"><table className="stage-table">
        <thead><tr><th>档位</th><th>模型</th><th>提供方</th><th>状态</th><th className="r">百万 token 价格（元）</th></tr></thead>
        <tbody>{models.data.map((item) => <tr key={item.tier}>
          <td><span className={'chip tier-' + item.tier}>{item.tier}</span>{item.is_default && <span className="chip outline" style={{ marginLeft: 6 }}>默认</span>}</td>
          <td><span className="num">{item.model_name || '未配置'}</span></td>
          <td>{item.provider}</td>
          <td><span className={'badge ' + (item.status === 'ok' ? 'ok' : 'idle')}><span className="d" />{statusText[item.status] || item.status}</span></td>
          <td className="num r">{item.price_per_mtok}</td>
        </tr>)}</tbody></table></div>}
      {cost.data && <div className="card-pad" style={{ paddingTop: 12 }}>
        <div className="filterbar" style={{ margin: 0 }}>
          <span className="chip outline">调用 {cost.data.total.model_calls} 次</span>
          <span className="chip outline">输入 {cost.data.total.prompt_tokens} tokens</span>
          <span className="chip outline">输出 {cost.data.total.completion_tokens} tokens</span>
          {unknown && <span className="chip amber">未知用量 {unknown.count} 次 · {unknown.cost_cny} 元</span>}
        </div>
        {unknown && <p className="tiny" style={{ marginTop: 8 }}>{unknown.ttl_hours > 0 ? `未知用量将在 ${unknown.ttl_hours} 小时内保留` : '未知用量不自动回收'}</p>}
      </div>}
    </section>
    <section className="card card-table">
      <div className="card-head"><div className="card-title"><Icon name="activity" />服务状态<span className="card-sub">每 30 秒刷新</span></div></div>
      {readiness.isPending && <Skeleton rows={4} />}
      {readiness.isError && <div className="card-pad"><div className="notice red" role="alert"><Icon name="alert" /><span>无法读取服务状态</span></div></div>}
      {readiness.data && Object.entries(readiness.data).map(([key, state]) => <div className="stage-row" key={key}>
        <span className="row-ico"><Icon name="activity" /></span>
        <span className="grow">{labels[key] ?? key}<small>{key}</small></span>
        <span className={'badge ' + (state === 'ok' ? 'ok' : state === 'unavailable' ? 'bad' : 'idle')}><span className="d" />{statusText[state] ?? state}</span>
      </div>)}
    </section>
  </>
}

function GatewayPanel() {
  const client = useQueryClient()
  const connectors = useQuery({ queryKey: ['connectors'], queryFn: settings.connectors })
  const refresh = () => client.invalidateQueries({ queryKey: ['connectors'] })
  return <div id="gateway">
    <section className="card card-table mb-16">
      <div className="card-head"><div className="card-title"><Icon name="globe" />数据网关<span className="card-sub">MCP 连接与工具开关</span></div>
        {connectors.data && <span className="chip outline">{connectors.data.items.length} 个连接器</span>}</div>
      <div className="card-pad">
        {connectors.isPending && <Skeleton rows={3} />}
        {connectors.isError && <div className="notice red" role="alert"><Icon name="alert" /><span>{errorMessage(connectors.error)}</span></div>}
        {connectors.data && connectors.data.items.length === 0 && <div className="empty" style={{ padding: '28px 8px' }}>
          <span className="empty-ico"><Icon name="globe" /></span><div className="big">还没有连接器</div>
          <p>配置 FMA_FUYAO_URL 与 FMA_KNOWLEDGE_URL 后重启，或在下方添加用户连接器。</p></div>}
        {connectors.data?.items.map((item) => <ConnectorCard key={item.id} item={item} onChanged={refresh} />)}
      </div>
    </section>
    <section className="card card-pad"><ConnectorForm onCreated={refresh} /></section>
  </div>
}

function MembersPanel() {
  const client = useQueryClient()
  const identity = client.getQueryData<Identity>(['identity'])
  if (identity?.account_enabled) return <Members embedded />
  return <section className="card card-pad">
    <div className="card-title"><Icon name="shield" />成员与权限</div>
    <p style={{ marginTop: 10 }}>当前为本地单用户模式，工作区与研究均由本机账户执行。</p>
    <p className="tiny">P1 预览：成员邀请与角色分配、审批人的显式指派、协作只读范围。账号模式启用后，这里会显示成员管理和权限调整。</p>
  </section>
}

function SecurityPanel() {
  const client = useQueryClient()
  const identity = client.getQueryData<Identity>(['identity'])
  const admin = identity?.user.role === 'admin'
  const audit = usePagedList(['settings', 'audit', String(admin)], cursor => admin
    ? auditLogs.list('limit=20' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''))
    : Promise.resolve({ items: [], next_cursor: null }))
  return <>
    <section className="card card-pad mb-16">
      <div className="card-title"><Icon name="shield" />安全策略</div>
      <div className="def-grid policy-grid" style={{ marginTop: 12 }}>
        {policies.map((item) => <div className="def-card" key={item.title}>
          <div className="msec-title"><Icon name={item.icon} />{item.title}</div>
          <p className="tiny">{item.desc}</p></div>)}
      </div>
    </section>
    <section className="card card-table">
      <div className="card-head"><div className="card-title"><Icon name="list" />审计记录</div>{admin && <span className="chip outline">最近操作</span>}</div>
      {!admin && <div className="empty"><span className="empty-ico amber"><Icon name="shield" /></span><div className="big">无审计日志权限</div><p>审计记录仅对管理员开放。</p></div>}
      {admin && audit.isPending && <Skeleton rows={4} />}
      {admin && audit.isError && <div className="card-pad"><div className="notice red" role="alert"><Icon name="alert" /><span>{errorMessage(audit.error)}</span></div></div>}
      {admin && !audit.isPending && !audit.isError && <>
        {!!audit.items.length && <div className="tbl-wrap"><table className="stage-table">
          <thead><tr><th>操作</th><th>对象类型</th><th>对象</th><th className="r">时间</th></tr></thead>
          <tbody>{audit.items.map((row) => <tr key={row.id}>
            <td><span className="chip mono">{row.action}</span></td>
            <td>{row.target_type || '—'}</td><td className="sub num">{row.target_id || '—'}</td>
            <td className="num r">{row.created_at}</td></tr>)}</tbody></table></div>}
        {!audit.items.length && <div className="empty"><span className="empty-ico"><Icon name="list" /></span><div className="big">还没有审计记录</div>
          <p>审批、导出与配置变更会记录在这里。</p></div>}
        <div className="card-pad" style={{ paddingTop: 0 }}><LoadMore list={audit} label="加载更多审计" /></div>
      </>}
    </section>
  </>
}

function ConnectorCard({ item, onChanged }: { item: Connector; onChanged: () => void }) {
  const [message, setMessage] = useState('')
  const test = useMutation({
    mutationFn: () => settings.testConnector(item.id),
    onSuccess: (result) => { setMessage(`握手成功，${result.tools_discovered} 个工具，${result.latency_ms} ms`); onChanged() },
    onError: (error) => setMessage(errorMessage(error)),
  })
  const save = useMutation({
    mutationFn: (body: object) => settings.patchConnector(item.id, body),
    onSuccess: () => { toast('已更新 ' + item.display_name); onChanged() },
    onError: (error) => toast(errorMessage(error), 'error'),
  })
  const tone = item.status === 'ok' ? 'ok' : item.status === 'down' ? 'bad' : 'idle'
  return <article className="conn-card">
    <div className="conn-head"><span className="row-ico"><Icon name="globe" /></span><strong>{item.display_name}</strong>
      <span className={'badge ' + (item.enabled ? tone : 'idle')}><span className="d" />{item.enabled ? statusText[item.status] || item.status : '已关闭'}</span></div>
    <p className="conn-meta">{item.id} · {item.transport} · {item.endpoint}</p>
    {item.last_error && <div className="notice red"><Icon name="alert" /><span>{item.last_error}</span></div>}
    <div className="conn-actions">
      <button type="button" className="btn sm" onClick={() => test.mutate()} disabled={test.isPending}>
        <Icon name="activity" />{test.isPending ? '测试中…' : '连接测试'}</button>
      <button type="button" className="btn sm ghost" onClick={() => save.mutate({ enabled: !item.enabled })}>{item.enabled ? '关闭' : '启用'}</button>
      {!!item.discovered_tools?.length && <span className="chip outline">{item.enabled_tools.length}/{item.discovered_tools.length} 个工具启用</span>}
      {item.latency_ms != null && <span className="chip outline">{item.latency_ms} ms</span>}
    </div>
    {message && <p className="tiny">{message}</p>}
    {!!item.discovered_tools?.length && <div className="conn-tools">
      {item.discovered_tools.map((tool) => <label key={tool.name}>
        <input type="checkbox" checked={item.enabled_tools.includes(tool.name)} onChange={(event) => {
          const next = event.target.checked ? [...item.enabled_tools, tool.name] : item.enabled_tools.filter((name) => name !== tool.name)
          save.mutate({ enabled_tools: next })
        }} />
        <span>{tool.name}</span>
      </label>)}
    </div>}
  </article>
}

function ConnectorForm({ onCreated }: { onCreated: () => void }) {
  const create = useMutation({
    mutationFn: (body: object) => settings.createConnector(body),
    onSuccess: () => { toast('连接器已接入'); onCreated() },
    onError: (error) => toast(errorMessage(error), 'error'),
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const token = String(form.get('token') || '')
    create.mutate({
      id: String(form.get('id') || ''),
      display_name: String(form.get('display_name') || ''),
      transport: String(form.get('transport') || 'streamable_http'),
      endpoint: String(form.get('endpoint') || ''),
      auth: token ? { type: 'bearer', token } : { type: 'none' },
      enabled: true,
    })
    event.currentTarget.reset()
  }
  return <form onSubmit={submit}>
    <div className="card-title"><Icon name="plus" />添加用户连接器</div>
    <p className="tiny" style={{ marginTop: 4 }}>连接器只在服务端保存密钥，握手成功后即可在研究任务中启用其工具。</p>
    <div className="form-grid-2" style={{ marginTop: 12 }}>
      <label className="field"><span>ID</span><input name="id" required pattern="[a-z][a-z0-9_-]{1,31}" placeholder="my-data" /></label>
      <label className="field"><span>显示名</span><input name="display_name" required /></label>
      <label className="field"><span>地址</span><input name="endpoint" required type="url" placeholder="https://example.com/mcp" /></label>
      <label className="field"><span>传输</span><select name="transport"><option value="streamable_http">streamable_http</option><option value="sse">sse</option></select></label>
      <label className="field"><span>密钥</span><input name="token" type="password" autoComplete="off" placeholder="只写入服务端，不会回显" /></label>
    </div>
    <button className="btn primary" type="submit" disabled={create.isPending} style={{ marginTop: 12 }}>{create.isPending ? '保存中…' : '保存并握手'}</button>
  </form>
}