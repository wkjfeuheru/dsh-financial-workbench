// Use the isolated stack's Web port. NODE_PATH may point to an installed Playwright.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const port = Number(process.argv[2])
assert(port > 0 && port <= 65535)
const base = `http://127.0.0.1:${port}`

async function main() {
  const browser = await chromium.launch({ headless: true, channel:process.env.FMA_BROWSER_CHANNEL || undefined })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))

    const response = await page.request.post(base + '/api/v1/workspaces', {
      data: { name: '浏览器回归-' + Date.now() },
    })
    assert.equal(response.status(), 201)
    const ws = await response.json()
    const create = async title => {
      const result = await page.request.post(base + '/api/v1/threads', { data: { workspace_id: ws.id, title } })
      assert.equal(result.status(), 201)
      return (await result.json()).id
    }
    const running = await create('正在生成的原线程')
    const empty = await create('空白线程')
    const snapshot = /\/threads\/([^/]+)\/turns\?[^#]*status=running(?:&|$)/
    await page.route(snapshot, route => route.fulfill({json: {
      items: snapshot.exec(route.request().url())[1] === running ? [{ id: 'turn-1', status: 'running' }] : [],
      next_cursor: null,
    }}))
    await page.route(new RegExp('/threads/' + running + '/events$'), route => route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: agent.token\ndata: {"turn_id":"turn-1","delta":"只属于原线程"}\n\n',
    }))
    await page.goto(base + '/#/workspace/' + ws.id + '?thread=' + running)
    await page.getByText('只属于原线程').waitFor()
    const textbox = page.getByRole('textbox', {name: '输入研究问题'})
    assert(await textbox.isEnabled())
    await page.getByRole('button', {name:'补充到当前回答'}).waitFor()
    await page.getByRole('tab', {name:'空白线程'}).click()
    await textbox.fill('新线程可以输入')
    assert.equal(await page.getByText('只属于原线程').count(), 0)
    assert.equal(await page.getByRole('button', { name: '取消', exact: true }).count(), 0)

    const endpoint = '/api/v1/artifacts/art_browser'
    await page.route('**'+endpoint, route => route.fulfill({json: {id:'art_browser', plan_id:'pl_browser',
      title:'分页来源',version:1,compiled_artifact_id:'art_browser_json',exportable:false}}))
    await page.route('**'+endpoint+'/content', route => route.fulfill({body:'## 财务分析\n收入 123元'}))
    await page.route('**'+endpoint+'/versions', route => route.fulfill({json:{items:[{id:'art_browser',version:1}],next_cursor:null}}))
    await page.route('**/api/v1/plans/pl_browser', route => route.fulfill({json:{title:'分页来源'}}))
    await page.route('**'+endpoint+'_json/content', route => route.fulfill({json:{claims:[
      {claim_id:'claim',value:'123',unit:'元',fact_ids:['revenue'],evidence_refs:['req_last']},
    ]}}))
    const seen = []
    await page.route(new RegExp(endpoint+'/provenance(?:\\?.*)?$'), route => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor')
      seen.push(cursor)
      const source = (n, request_id) => ({id:'prv_'+n,request_id,tool:'fixture',snippet:'数据来源 '+n})
      return route.fulfill({json:cursor ?
        {items:[source(51,'req_last')],next_cursor:null} :
        {items:Array.from({length:50}, (_,i)=>source(i+1,'req_'+(i+1))),next_cursor:'page2'}})
    })
    await page.goto(base+'/#/drafts/art_browser')
    await page.getByRole('button', {name:'123元'}).click()
    await page.getByText('数据来源 51', {exact:true}).waitFor()
    assert.deepEqual(seen, [null,'page2'])
    assert.deepEqual(errors, [])
    console.log('PASS B18 active thread switch and B20 source on page 2')
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
