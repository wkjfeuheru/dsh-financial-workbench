import { useQuery } from '@tanstack/react-query'
import { errorMessage, provenance, type Provenance } from '../api'

export function SourcesPanel({ turnId }: { turnId: string | null }) {
  const query = useQuery({
    queryKey: ['provenance', turnId],
    queryFn: () => provenance.list(turnId!),
    enabled: Boolean(turnId),
  })
  if (!turnId) return <div className="empty" style={{ padding: 36 }}><div className="big">选择一条回答</div><p className="tiny">从来源入口打开后，这里对应该次调用。</p></div>
  if (query.isError) return <p role="alert">{errorMessage(query.error)}</p>
  if (query.isPending) return <p className="tiny">正在读取来源…</p>
  if (!query.data.items.length) return <div className="empty" style={{ padding: 36 }}><div className="big">这次没有来源记录</div><p className="tiny">普通对话不会创建取数来源。失败的调用会标成错误，而不是成功。</p></div>
  return <div className="panel-block">{query.data.items.map(item=><ProvenanceRecord key={item.id} item={item}/>)}</div>
}

export function ProvenanceDetail({id}:{id:string}) {
  const query=useQuery({queryKey:['source-record',id],queryFn:()=>provenance.get(id)})
  if(query.error) return <p role="alert">{errorMessage(query.error)}</p>
  return query.data ? <ProvenanceRecord item={query.data}/> : <p>正在读取来源记录…</p>
}

function ProvenanceRecord({item}:{item:Provenance}) {
  return <article className="msec" style={{ marginBottom: 10 }}>
    <div className="msec-title">{item.source} · {item.tool} · {item.status === 'ok' ? '成功' : '失败'}{item.cache_hit ? ' · 缓存' : ''}</div>
    <div className="kv-grid">
      <div><div className="k">记录</div><div className="v">{item.id}</div></div>
      <div><div className="k">Plan / TaskRun</div><div className="v">{item.plan_id || '—'} / {item.task_run_id || '—'}</div></div>
      <div><div className="k">as_of</div><div className="v">{item.as_of || '—'}</div></div>
      <div><div className="k">fetched_at</div><div className="v">{item.fetched_at || '—'}</div></div>
      <div><div className="k">结果哈希</div><div className="v">{item.result_hash || '—'}</div></div>
      <div><div className="k">定位</div><div className="v">{item.locator || '—'}</div></div>
      <div><div className="k">时点质量</div><div className="v">{item.pit_quality || '—'}</div></div>
    </div>
    <p className="tiny" style={{ marginTop: 8 }}>参数 {JSON.stringify(item.params_redacted || {})}</p>
    <pre className="code-block" style={{ maxHeight: 180, overflow: 'auto' }}>{item.snippet || '无摘录'}</pre>
    {item.warnings?.length ? <p className="tiny">{item.warnings.join('；')}</p> : null}
  </article>
}
