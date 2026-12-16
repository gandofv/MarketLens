"""Local-server browser tests. Quote, minute, news and fund responses are fixtures."""
import os
import time
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME"))
    p = b.new_page(viewport=dict(width=390,height=850))
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.set_default_timeout(6000)
    origin="http://127.0.0.1:8765"
    now=int(time.time())
    day="2026-01-06"
    stale=False
    fail=False
    seen=[]
    p.add_init_script("""localStorage.setItem('marketlens-v1', JSON.stringify({
        watch:['QQQ','SPY'], selected:'QQQ',imports:{XLK:{date:'2025-01-01',weights:{TEST:100}}},
        custom:{SPY:{csv:true,unit:'USD',name:'SPY',rows:[['2026-01-02',91,10],['2026-01-05',92,10]]}}
    }));localStorage.setItem('marketlens-investigations',JSON.stringify({auto:true}))""")
    def mock(route):
        path=route.request.url.split(origin)[-1]
        seen.append(path)
        if path.startswith('/quote/'):
            route.fulfill(json=dict(name='Example',unit='USD',rows=[['2026-01-02',100,30],['2026-01-05',100,40]]))
        elif path.startswith('/minute/'):
            if fail:
                route.abort()
                return
            stamp=now-200 if stale else now
            rows=[['10:%02d'%i,100+i/5,50 if i>=20 else 10,stamp-(25-i)*60] for i in range(26)]
            route.fulfill(json=dict(date=day,unit='USD',phase='regular',zone='America/New_York',
                                    previous=100,checked=now,stamp=stamp,sessionStart=now-3600,sessionEnd=now+3600,rows=rows))
        elif path.startswith('/fund/'):
            route.fulfill(json=dict(date='2026-01-05',issuer=True,weights={'TEST':100}))
        elif path=='/news':
            assert route.request.post_data_json.get('cutoff')==now
            route.fulfill(json=[])
        else:
            route.continue_()
    p.route('**/*',mock)
    p.goto(origin)
    p.wait_for_function('!busy && Market.context("QQQ") && funds.SPY.issuer')
    p.wait_for_function('JSON.parse(localStorage.getItem("marketlens-investigations")).reports?.length')
    assert "/minute/SPY" not in seen and '/quote/SPY' not in seen and '/fund/XLK' not in seen
    assert p.evaluate('Market.context("QQQ").burst')==5
    assert p.inner_text('.price')=='105.00'
    assert p.evaluate('calc("QQQ").p===100 && state.custom.QQQ.rows.length===2')
    assert '10:00' in p.locator('.chart svg').text_content()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.click('[data-action=range][data-arg="21"]')
    assert p.inner_text('.price')=='100.00'
    p.click('[data-action=range][data-arg="0"]')
    p.evaluate('Market.pulse(true)')
    assert p.evaluate('JSON.parse(localStorage.getItem("marketlens-investigations")).reports.length')==1
    stale=True
    p.evaluate('Market.pulse(true)')
    assert not p.evaluate("Market.context('QQQ')")
    assert '更新失败' in p.inner_text('.quote-status')
    fail=True
    p.evaluate('Market.pulse(true)')
    assert p.inner_text('.price')=='105.00'
    assert not errors,errors
    print('Market monitoring browser checks passed')
