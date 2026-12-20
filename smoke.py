"""Optional end-to-end tests. Run after build.py."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME'))
    p=b.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(4000)
    p.goto((Path(__file__).resolve().parent.parent/'MarketLens.html').as_uri())
    def click(t,s=None):
        if t=='page' and s in [3,5,6,7,9] and p.locator('nav .more').is_visible():
            p.locator('nav .more').click()
            p.locator(f'dialog [data-arg="{s}"]').click()
            return
        p.locator(f' [data-action="{t}"]'+(f'[data-arg="{s}"]' if s!=None else '')+':visible').first.click()
    assert p.locator('.chart').bounding_box()['height']>200
    for width in (1360,390):
        p.set_viewport_size({'width':width,'height':840})
        for i in range(10):
            click('page',i)
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,i)
            assert p.locator('#content').inner_text()
    click('page',0)
    click('range',252)
    click('add')
    click('pin','TSLA')
    p.reload()
    assert p.evaluate("state.watch.includes('TSLA') && state.selected==='TSLA'")
    click('page',2)
    assert p.evaluate('Math.abs(sum(exposure("SPY","XLK",100).map(x=>x.total))-sum(Object.values(funds.SPY.weights)))<0.0001')
    p.fill('#shock','0')
    assert p.locator('[data-exposure]').first.inner_text()=='0.00%'
    click('page',3)
    assert p.evaluate('similar(calc("QQQ").px,20).length===5')
    click('page',4)
    click('rule','QQQ')
    p.fill('input[name=r0]','0.01')
    p.click('form button')
    assert p.evaluate('hits("QQQ").length>=1')
    click('page',5)
    click('note')
    p.fill('textarea','Test <script>')
    p.click('form button')
    assert 'Test <script>' in p.inner_text('#content')
    for t,body,s in [('csv','date,close,volume\n2025-01-01,10,100\n2025-01-02,11,200','TEST'),('hold','symbol,weight\nNVDA,20\nAAPL,25','FUND')]:
        click('page',6)
        click(t)
        p.fill('input[name=s]',s)
        if t=='hold':p.fill('input[name=date]','2025-01-01')
        p.set_input_files('input[type=file]',dict(name='test.csv',mimeType='text/csv',buffer=body.encode()))
        p.click('form button')
        p.wait_for_selector('dialog',state='hidden')
        assert s in p.inner_text('#content')
    p.evaluate('validateBackup(state)')
    if os.getenv('CHECK_SERVER'):
        p.route('**/quote/**',lambda route:route.abort())
        p.goto('http://127.0.0.1:8765/')
        assert p.evaluate('online')
        p.wait_for_function('!busy')
        assert '更新失败' in p.inner_text('#toast')
        assert p.evaluate('quotes.QQQ.rows.length>400')
        p.unroute('**/quote/**')
        p.evaluate('refresh()')
        print(p.inner_text('#toast'),p.evaluate('Object.keys(state.custom)'))
        assert p.evaluate('state.custom.QQQ.rows.length>400')
    assert not errors,errors
    print('Browser smoke tests passed')
