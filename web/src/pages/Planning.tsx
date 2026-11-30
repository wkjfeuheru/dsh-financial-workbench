import { FormEvent, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '../icons'
import { Skeleton } from '../ui'
import { api, errorMessage, Page, workspaces } from '../api'

const base='/api/v1'
const profileNames: Record<string, string> = {
  leader: 'Leader', 'data-research': 'Data', 'domain-research': 'Domain',
  'financial-analysis': 'Model', review: 'Review',
}
const profileName = (id: string) => profileNames[id] ?? id
export type Skill = {name:string;description:string;kind:string;status:string;version:string;fingerprint:string;adapter:string;allowed_profiles:string[];required_capabilities:string[];user_selectable:boolean;references:{name:string;description:string}[]}
type Task = {id:string;task_key:string;kind:string;profile:string;status:string;last_error:string;attempts:number;input_ports:string[];output_ports:string[];skill_binding?:{name:string;fingerprint:string};task_runs?:{id:string;attempt:number;status:string;input_fingerprint:string;output_ports:unknown;resolved_inputs:unknown;error:string}[]}
type Plan = {id:string;title:string;source:string;status:string;waiting_reason:string;workspace_id:string;ticker:string;mode_rationale:string;plan_version:number;task_summary:{total:number;succeeded:number};tasks:Task[];dependencies:{from_task_id:string;to_task_id:string}[];pause_requested:boolean;completion_verdict:unknown}
type Artifact = {id:string;logical_id:string;version:number;kind:string;sha256:string}
const states:Record<string,string>={planned:'已排期',running:'执行中',waiting:'等待处理',succeeded:'已完成',failed:'失败',cancelled:'已取消',pending:'待执行',ready:'就绪',retrying:'等待重试'}
const state=(s:string)=>states[s.toLowerCase()]||s
const tone=(s:string)=>({succeeded:'ok',ready:'ok',running:'run',waiting:'wait',retrying:'wait',planned:'idle',pending:'idle',failed:'bad',cancelled:'idle'} as Record<string,string>)[s.toLowerCase()]||'idle'
const post=(path:string,body:object={})=>api<Plan>(base+path,{method:'POST',body:JSON.stringify(body)})
export const skillList=(selectable=false)=>api<Page<Skill>>(base+'/skills'+(selectable?'?user_selectable=true':''))
const sampleGraph=(objective:string)=>[{task_key:'research',kind:'agent',profile:'financial-analysis',skill:'financial_analysis',brief:{objective},outputs_spec:{analysis:'artifact'}},
  {task_key:'evaluate',kind:'agent',profile:'leader',tool_grant:{capabilities:[]},deps:['research'],brief:{objective:'依据上游分析核验研究目标是否完成。'},input_bindings:{analysis:{kind:'task_output',task_key:'research',port:'analysis'}},outputs_spec:{verdict:'json'}}]

function CreatePlan({initial,skill,fingerprint}:{initial:string;skill?:string|null;fingerprint?:string|null}){
  const ws=useQuery({queryKey:['plan-workspaces'],queryFn:()=>workspaces.list()})
  const [workspace,setWorkspace]=useState(initial)
  const [options,setOptions]=useState<string[]>([])
  const [op,setOp]=useState('percent_change'),[rawValues,setRawValues]=useState('')
  const operations:Record<string,string>={percent_change:'变动率（基期、本期）',add:'求和',subtract:'相减',multiply:'乘积',divide:'相除',mean:'算术平均'}
  const [source,setSource]=useState('direct'),[question,setQuestion]=useState(''),[ticker,setTicker]=useState(''),[date,setDate]=useState('')
  const [err,setErr]=useState(''),[busy,setBusy]=useState(false)
  async function submit(e:FormEvent){
    e.preventDefault();setBusy(true);setErr('')
    const pure=source==='pure_calculation'
    const title=pure?operations[op]:question
    const inputs=pure?{direct_mode:'pure_calculation',calculation:{operation:op,values:rawValues.trim().split(/[，,\s]+/)}}:{question,ticker,as_of:date}
    const payload={workspace_id:workspace||ws.data?.items[0]?.id,source:pure?'direct':source,title,mode_rationale:title,inputs,
      ...(skill&&fingerprint?{skill_refs:[{name:skill,fingerprint}]}:{}),
      ...(source==='delegated'?{tasks:sampleGraph(question),evaluator_task_key:'evaluate'}:{}),...(source==='workflow'?{template:'report_comment',activated_optional_task_keys:options}:{})}
    try{const p=await post('/plans',payload);location.hash='/plans/'+p.id}catch(e){setErr(errorMessage(e))}finally{setBusy(false)}
  }
  return <form className="stage-form card" onSubmit={submit}><h2>新建研究任务</h2><label>工作区<select value={workspace||ws.data?.items[0]?.id||''} onChange={e=>setWorkspace(e.target.value)} required>{ws.data?.items.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <label>执行模式<select value={source} onChange={e=>setSource(e.target.value)}><option value="direct">Direct · 单步取数</option>{!skill&&<option value="pure_calculation">Direct · 纯计算</option>}<option value="delegated">Delegated · 财务分析与验收</option><option value="workflow">Workflow · 个股点评</option></select></label>
    {source==='pure_calculation'?<><label>运算<select value={op} onChange={e=>setOp(e.target.value)}>{Object.entries(operations).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>
    <label>输入数值<input required value={rawValues} onChange={e=>setRawValues(e.target.value)} placeholder="按运算顺序填写，用空格分隔，如 100 125"/></label></>:<><label>研究目标<textarea required value={question} onChange={e=>setQuestion(e.target.value)}/></label>
    <label>标的<input value={ticker} onChange={e=>setTicker(e.target.value)} required={source==='workflow'}/></label>
    <label>研究日期<input type="date" value={date} onChange={e=>setDate(e.target.value)} required={source==='workflow'}/></label></>}
    {source==='workflow'&&<fieldset><legend>可选研究与审核</legend><div className="stage-tools">{Object.entries({macro_memo:'宏观研究',industry_memo:'行业研究',domain_memo:'公司研究',valuation:'估值模型',review:'独立审核'}).map(([key,label])=><label key={key}><input type="checkbox" checked={options.includes(key)} onChange={e=>setOptions(e.target.checked?[...options,key]:options.filter(k=>k!==key))}/>{label}</label>)}</div></fieldset>}
    {skill&&<p className="tiny">已锁定技能 {skill}{fingerprint?` · ${fingerprint.slice(0,19)}`:''}</p>}
    {err&&<div className="notice red" role="alert"><Icon name="alert"/><span>{err}</span></div>}<button className="btn primary" disabled={busy}>{busy?'创建中…':'创建任务'}</button></form>
}

export function WorkspacePlans({ws}:{ws:string}){
  const result=useQuery({queryKey:['workspace-plans',ws],queryFn:()=>api<Page<Plan>>(base+'/workspaces/'+ws+'/plans'),refetchInterval:4000})
  if(result.error)return <p role="alert">{errorMessage(result.error)}</p>
  return <div className="panel-block">{result.data?.items.map(p=><a className="stage-row" key={p.id} href={'#/plans/'+p.id}>{p.title}<span>{state(p.status)}</span></a>)}
    {result.data?.items.length===0&&<p>还没有任务记录</p>}<a href={'#/plans?workspace='+ws}>查看任务中心</a></div>
}

export function WorkspaceAgents({ws}:{ws:string}){
  const plans=useQuery({queryKey:['workspace-plans',ws],queryFn:()=>api<Page<Plan>>(base+'/workspaces/'+ws+'/plans'),refetchInterval:4000})
  const [selected,setSelected]=useState('')
  const id=selected||plans.data?.items[0]?.id
  const detail=useQuery({queryKey:['plan',id],enabled:!!id,queryFn:()=>api<Plan>(base+'/plans/'+id),refetchInterval:3000})
  return <div className="panel-block">{id?<><label>研究计划<select value={id} onChange={e=>setSelected(e.target.value)}>{plans.data?.items.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    {detail.data?.tasks.filter(t=>t.kind==='agent').map(t=><a className="stage-row" key={t.id} href={'#/plans/'+id}>{profileName(t.profile)} · {t.task_key}<span>{state(t.status)}</span></a>)}</>:<p>还没有研究任务</p>}</div>
}

const TRACE_STAGE:Record<string,{name:string;done:string;run:string}>={
  collect:{name:'数据获取',done:'已获取标的财务与行情数据（经数据网关）',run:'正在获取财务与行情数据…'},
  analyze:{name:'分析计算',done:'已完成财务分析与 claims',run:'正在计算盈利能力与估值指标…'},
  draft:{name:'撰写草稿',done:'已生成结构化点评草稿',run:'正在按 report_comment 起草…'},
  qc:{name:'质量门禁',done:'submit_report 门禁已通过',run:'正在校验数字一致性与引用覆盖…'},
  approval:{name:'人工审批',done:'审批已通过，渲染已解锁',run:'等待人工审批…'},
  render:{name:'渲染导出',done:'已渲染 Markdown / DOCX',run:'正在渲染终稿…'},
}
const TASK_STAGE:Record<string,string>={fetch:'collect',fin_analyze:'analyze',valuation:'analyze',macro_memo:'analyze',industry_memo:'analyze',domain_memo:'analyze',draft:'draft',submit_report:'draft',qc:'qc',approval:'approval',render:'render'}

export function PlansPage({id,query}:{id:string|null;query:URLSearchParams}){
  const [filter,setFilter]=useState(''),[q,setQ]=useState(''),[show,setShow]=useState(query.get('new')==='1')
  const [cursor,setCursor]=useState(''),[previous,setPrevious]=useState<string[]>([])
  const ws=query.get('workspace')||''
  const params=new URLSearchParams({limit:'30',...(ws?{workspace_id:ws}:{}),...(filter?{status:filter}:{}),...(q?{q}:{}),...(cursor?{cursor}:{})})
  const list=useQuery({queryKey:['plans',params.toString()],queryFn:()=>api<Page<Plan>>(base+'/plans?'+params),refetchInterval:4000})
  useEffect(()=>{setCursor('');setPrevious([])},[filter,q,ws])
  const hasFilter=!!(filter||q||ws)
  return <main className="page">
    <header className="page-head"><div><div className="eyebrow"><Icon name="play"/>研究编排</div><h1>任务中心</h1>
      <div className="head-sub">创建研究计划，追踪每个任务的执行轨迹与产物。</div></div>
      <div className="page-actions"><a className="btn" href="#/approvals"><Icon name="checkCircle"/>审批中心</a>
      <button className="btn primary" onClick={()=>setShow(!show)}><Icon name="plus"/>{show?'收起表单':'新建任务'}</button></div></header>
    {show&&<CreatePlan initial={ws} skill={query.get('skill')} fingerprint={query.get('fingerprint')}/>}
    <div className="filterbar">
      <div className="search-input" style={{flex:'1 1 280px'}}><Icon name="search"/>
        <input aria-label="搜索任务" placeholder="搜索标题或标的" value={q} onChange={e=>setQ(e.target.value)}/></div>
      <select aria-label="任务状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">全部状态</option>{['planned','running','waiting','succeeded','failed','cancelled'].map(s=><option key={s} value={s}>{state(s)}</option>)}</select>
      {list.isFetching&&<span className="chip outline"><Icon name="activity"/>刷新中…</span>}
    </div>
    <div className="tc-layout">
    <section className="card card-table">
    {list.isPending?<Skeleton rows={7}/>:<>
    <div className="tbl-wrap"><table className="stage-table"><thead><tr><th>研究任务</th><th>模式</th><th>进度</th><th>状态</th></tr></thead><tbody>{list.data?.items.map(p=>{
      const pct=p.task_summary.total?Math.round(p.task_summary.succeeded/p.task_summary.total*100):0
      return <tr key={p.id} className={p.id===id?'chosen':undefined}><td><a href={'#/plans/'+p.id}>{p.title}</a></td>
        <td><span className="chip mono">{p.source}</span></td>
        <td><div className="cell-bar"><div className="meter"><span className={p.status==='failed'?'red':''} style={{width:pct+'%'}}/></div><span className="num">{p.task_summary.succeeded}/{p.task_summary.total}</span></div></td>
        <td><span className={'badge '+tone(p.status)}><span className="d"/>{state(p.status)}</span></td></tr>})}</tbody></table></div>
    {list.data&&!list.data.items.length&&<div className="empty"><span className="empty-ico"><Icon name="play"/></span>
      <div className="big">{hasFilter?'没有符合条件的任务':'还没有研究任务'}</div>
      <p>{hasFilter?'调整搜索关键词或状态筛选后再试。':'从新建任务开始，选择执行模式并发起第一次研究。'}</p>
      {!hasFilter&&<div className="empty-actions"><button className="btn primary" onClick={()=>setShow(true)}><Icon name="plus"/>新建任务</button></div>}</div>}</>}
    {list.error&&<div className="card-pad"><div className="notice red" role="alert"><Icon name="alert"/><span>{errorMessage(list.error)}</span></div></div>}
    <div className="list-foot">{previous.length>0&&<button className="btn sm subtle" onClick={()=>{setCursor(previous.at(-1)!);setPrevious(previous.slice(0,-1))}}>上一页</button>}
    {list.data?.next_cursor&&<button className="btn sm" onClick={()=>{setPrevious([...previous,cursor]);setCursor(list.data!.next_cursor!)}}>下一页</button>}</div></section>
    <section className={'card'+(id?' card-pad':' tc-detail-empty')}>{id?<PlanDetail key={id} id={id}/>:<div className="empty"><span className="empty-ico"><Icon name="list"/></span>
      <div className="big">选择一个研究任务</div><p>在左侧列表点击任务，即可查看计划视图、任务详情与执行轨迹，无需离开列表。</p></div>}</section>
    </div></main>
}

function PlanDetail({id}:{id:string}){
  const qc=useQueryClient(),[focus,setFocus]=useState(''),[feedback,setFeedback]=useState(''),[err,setErr]=useState(''),[busy,setBusy]=useState(false)
  const [history,setHistory]=useState<{seq:number;type:string;text:string;stage?:string}[]>([]),[extra,setExtra]=useState(''),[tab,setTab]=useState<'plan'|'task'|'trace'>('plan')
  const plan=useQuery({queryKey:['plan',id],queryFn:()=>api<Plan>(base+'/plans/'+id),refetchInterval:2000})
  const p=plan.data,selected=focus||p?.tasks[0]?.id||''
  const task=useQuery({queryKey:['task',selected],queryFn:()=>api<Task>(base+'/tasks/'+selected),enabled:!!selected,refetchInterval:2500})
  const artifacts=useQuery({queryKey:['artifacts',id],queryFn:()=>api<Page<Artifact>>(base+'/plans/'+id+'/artifacts'),refetchInterval:3500})
  const tasksRef=useRef<Task[]>([])
  tasksRef.current=p?.tasks||[]
  useEffect(()=>{const es=new EventSource(base+'/plans/'+id+'/events')
    const listen=(e:Event)=>{const msg=JSON.parse((e as MessageEvent).data) as Record<string, unknown>
      const taskId=String(msg.task_id||'')
      const key=tasksRef.current.find(t=>t.id===taskId)?.task_key || String(msg.task_key||'')
      const stage=TASK_STAGE[key]
      const label=TRACE_STAGE[stage]
      let text=String(msg.plan_seq||'')+' · '
      if(e.type==='tool.call'&&label) text+=label.run+' · '+String(msg.tool||'')
      else if(e.type==='task_run.succeeded'&&label) text+=label.done
      else if(e.type==='task_run.started'&&label) text+=label.run
      else text+=e.type
      if(msg.error_code) text+=' · '+String(msg.error_code)
      setHistory(h=>[...h.slice(-99),{seq:Number(msg.plan_seq||0),type:e.type,text,stage}])
    }
    for(const type of ['plan.created','plan.started','plan.resumed','plan.succeeded','plan.waiting','plan.cancelled','task_run.started','task_run.succeeded','task_run.failed','task.failed','task.cancelled','task.revised','plan.revised','tool.call','tool.result'])es.addEventListener(type,listen)
    return ()=>es.close()},[id])
  async function act(path:string,body:object={}){
    setBusy(true);setErr('')
    try{await post('/plans/'+id+'/'+path,body);await qc.invalidateQueries({queryKey:['plan',id]});await qc.invalidateQueries({queryKey:['task',selected]})}catch(e){setErr(errorMessage(e))}finally{setBusy(false)}
  }
  if(!p)return plan.error?<div className="notice red" role="alert"><Icon name="alert"/><span>{errorMessage(plan.error)}</span></div>:<Skeleton rows={6}/>
  const t=task.data,terminal=['cancelled','succeeded','failed'].includes(p.status)
  return <div><header className="page-head"><div><div className="eyebrow"><Icon name="play"/>研究任务</div><h2>{p.title}</h2>
    <div className="head-sub"><span className={'badge '+tone(p.status)}><span className="d"/>{state(p.status)}</span>
      <span className="chip mono">{p.source}</span>{p.waiting_reason&&<span className="chip amber">{p.waiting_reason}</span>}<span className="chip outline">v{p.plan_version}</span></div></div>
    <div className="stage-tools" style={{margin:0}}>{!terminal&&(p.pause_requested?<button className="btn" disabled={busy} onClick={()=>act('resume')}><Icon name="play"/>恢复</button>:['running','planned'].includes(p.status)&&<button className="btn" disabled={busy} onClick={()=>act('pause')}>暂停</button>)}{!terminal&&<button className="btn danger" disabled={busy} onClick={()=>{if(confirm('取消此计划及尚未完成的任务？'))void act('cancel',{reason:'任务中心取消'})}}>取消计划</button>}</div></header>
    {err&&<div className="notice red" role="alert"><Icon name="alert"/><span>{err}</span></div>}
    <div className="side-tabs" role="tablist">{([['plan','计划视图'],['task','任务详情'],['trace','执行轨迹']] as const).map(([key,label])=>
      <button key={key} type="button" role="tab" aria-selected={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>
    {tab==='plan'&&<div>{p.tasks.map(n=><button key={n.id} className={'stage-node '+(n.id===selected?'chosen':'')} onClick={()=>{setFocus(n.id);setTab('task')}}><strong>{n.task_key}</strong><span>{state(n.status)}</span><small>{p.dependencies.filter(e=>e.to_task_id===n.id).map(e=>p.tasks.find(x=>x.id===e.from_task_id)?.task_key).join(' + ')||'入口'} → {n.task_key}</small></button>)}</div>}
    {tab==='task'&&<div>{t&&<><h3>{t.task_key} · {state(t.status)}</h3><p>{profileName(t.profile)||t.kind} · 执行 {t.attempts} 次</p><p>输入　{t.input_ports.join('、')||'—'}<br/>输出　{t.output_ports.join('、')||'—'}</p>
    {t.skill_binding&&<a href={'#/extensions/'+t.skill_binding.name}>技能　{t.skill_binding.name}</a>}{t.last_error&&<p role="alert">{t.last_error}</p>}
    {t.status==='FAILED'&&p.status!=='cancelled'&&<button className="btn" disabled={busy} onClick={()=>act('tasks/'+t.id+'/retry')}>重试</button>}
    {p.waiting_reason==='needs_attention'&&t.kind==='agent'&&<div className="stage-tools"><label>修订意见<input value={feedback} onChange={e=>setFeedback(e.target.value)}/></label><button className="btn" disabled={!feedback.trim()||busy} onClick={()=>act('tasks/'+t.id+'/revise',{feedback})}>修订并重新执行</button></div>}
    {t.task_runs?.map(r=><details key={r.id}><summary>第 {r.attempt} 次 · {state(r.status)}</summary><pre>{JSON.stringify(r,null,2)}</pre></details>)}</>}
    <h3>产物</h3>{artifacts.data?.items.map(a=><a className="stage-row" key={a.id} href={a.kind==='draft'?'#/drafts/'+a.id:base+'/artifacts/'+a.id+'/content'} target={a.kind==='draft'?undefined:'_blank'} rel="noreferrer">{a.logical_id.split('/').pop()} · v{a.version}<small>{a.kind}</small></a>)}
    {artifacts.data&&!artifacts.data.items.length&&<p className="tiny">任务完成或生成草稿后，产物会出现在这里。</p>}
    {!terminal&&(p.source==='workflow'||p.waiting_reason==='completion_unsatisfied')&&<details><summary>追加研究</summary><label className="field"><span>追加请求 JSON</span><textarea value={extra} onChange={e=>setExtra(e.target.value)} placeholder='{"tasks":[{"task_key":"industry_memo"}]}'/></label><button className="btn" disabled={busy||!extra} onClick={()=>{try{void act('append-research',JSON.parse(extra))}catch{setErr('请输入有效的 JSON')}}}>追加</button></details>}</div>}
    {tab==='trace'&&<ol className="stage-events">{Object.values(TRACE_STAGE).map(stage=>{
      const hit=history.filter(item=>item.stage && TRACE_STAGE[item.stage]?.name===stage.name)
      const latest=hit.at(-1)
      return <li key={stage.name}><strong>{stage.name}</strong> · {latest?latest.text:'待执行'}</li>
    })}{history.map(item=><li key={item.seq+item.type}>{item.text}</li>)}</ol>}
  </div>
}

type Version={version:string;fingerprint:string;status:string;files:{path:string;sha256:string}[]}
export function SkillsPage({name,query}:{name:string|null;query?:URLSearchParams}){
  const all=useQuery({queryKey:['skills'],queryFn:()=>skillList()}),[search,setSearch]=useState(''),[fp,setFp]=useState('')
  const tab=query?.get('tab')||'skills'
  const skill=all.data?.items.find(s=>s.name===name)
  const versions=useQuery({queryKey:['versions',name],enabled:!!name,queryFn:()=>api<Page<Version>>(base+'/skills/'+name+'/versions')})
  const v=versions.data?.items.find(x=>x.fingerprint===fp)||versions.data?.items[0]
  const filtered=all.data?.items.filter(s=>(s.name+s.description).includes(search))||[]
  return <main className="page"><header className="page-head"><div>
    {name&&<a className="page-back" href="#/extensions"><Icon name="chevronRight"/>全部技能</a>}
    <div className="eyebrow"><Icon name="cpu"/>技能中心</div>
    <h1>{skill?.description||'技能中心'}</h1>
    <div className="head-sub">浏览可复用的研究技能，锁定历史版本发起研究任务。</div></div></header>
    <div className="side-tabs" role="tablist">
      <a href="#/extensions" className={tab==='skills'?'active':undefined}>技能包</a>
      <a href="#/automations">定时任务</a>
      <a href="#/extensions?tab=connectors" className={tab==='connectors'?'active':undefined}>连接器</a>
    </div>
    {tab==='connectors'&&<section className="card card-pad"><div className="card-title"><Icon name="globe"/>连接器已迁移</div>
      <p className="tiny" style={{marginTop:8}}>数据网关与 MCP 连接器改在设置中管理。</p>
      <div className="stage-tools" style={{marginTop:12}}><a className="btn primary" href="#/settings?tab=gateway"><Icon name="globe"/>打开设置 · 数据网关</a></div></section>}
    {tab!=='connectors'&&<>
    {all.error&&<div className="notice red" role="alert"><Icon name="alert"/><span>{errorMessage(all.error)}</span></div>}
    {name&&skill?<section className="card">
      <div className="card-head"><div className="card-title"><Icon name="cpu"/><span className="num">{skill.name}</span>
        <span className={'badge '+(skill.status==='enabled'?'ok':'idle')}><span className="d"/>{skill.status==='enabled'?'已启用':skill.status}</span></div>
        {skill.user_selectable&&v&&<button className="btn primary" type="button" onClick={()=>{location.hash='#/plans?new=1&skill='+encodeURIComponent(skill.name)+'&fingerprint='+encodeURIComponent(v.fingerprint)}}><Icon name="play"/>用此版本发起研究</button>}</div>
      <div className="card-pad">
        <div className="kv-grid">
          <div><div className="k">类型</div><div className="v">{skill.kind} · {skill.adapter}</div></div>
          <div><div className="k">执行画像</div><div className="v">{skill.allowed_profiles.map(profileName).join('、')||'—'}</div></div>
          <div><div className="k">必需 MCP 能力</div><div className="v">{skill.required_capabilities.join('、')||'无'}</div></div>
        </div>
        <div className="filterbar" style={{marginTop:12,marginBottom:0}}>
          <label className="field-inline"><span>历史版本</span>
            <select value={v?.fingerprint||''} onChange={e=>setFp(e.target.value)}>{versions.data?.items.map(x=><option key={x.fingerprint} value={x.fingerprint}>{x.version}</option>)}</select></label>
          {v&&<span className="chip mono" title={v.fingerprint}>{v.version}</span>}
          {versions.isFetching&&<span className="chip outline"><Icon name="activity"/>读取版本…</span>}
        </div>
        {versions.error&&<div className="notice red" role="alert"><Icon name="alert"/><span>{errorMessage(versions.error)}</span></div>}
      </div>
      <div className="card-pad" style={{paddingTop:0}}>
        <div className="card-title"><Icon name="folder"/>包内文件<span className="card-sub">{v?.files.length??0} 个</span></div>
      </div>
      <div>{v?.files.map(f=><a className="stage-row" key={f.path} href={base+'/skills/'+name+'/versions/'+v.fingerprint+'/files/'+f.path.split('/').map(encodeURIComponent).join('/')} download>
        <span className="row-ico"><Icon name="doc"/></span><span className="grow">{f.path}</span><small className="num">{f.sha256.slice(0,12)}</small></a>)}</div>
    </section>:<>
      <div className="filterbar"><div className="search-input"><Icon name="search"/>
        <input aria-label="搜索技能" placeholder="搜索技能名称" value={search} onChange={e=>setSearch(e.target.value)}/></div>
        {search&&<span className="chip outline">关键词 “{search}”</span>}</div>
      {all.isPending&&<section className="card"><Skeleton rows={5}/></section>}
      {!all.isPending&&<div className="stage-cards">{filtered.map(s=><a className="card" key={s.name} href={'#/extensions/'+s.name}><small>{s.kind} · v{s.version}</small><h2>{s.description}</h2><p>{s.name}</p><span>{s.allowed_profiles.map(profileName).join(' / ')}</span></a>)}</div>}
      {all.data&&!filtered.length&&<div className="card"><div className="empty"><span className="empty-ico"><Icon name="cpu"/></span>
        <div className="big">{search?'没有匹配的技能':'暂无技能包'}</div><p>{search?'尝试更换关键词。':'技能包发布后会出现在这里，可用于锁定版本发起研究。'}</p></div></div>}</>}
    </>}
  </main>
}
