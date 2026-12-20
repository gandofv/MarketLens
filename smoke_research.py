"""Browser integration checks with a local server and in-memory market fixtures."""
import json
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME'))
    p=browser.new_page(viewport={'width':390,'height':844})
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.set_default_timeout(5000)
    # Install fixtures before the first navigation to avoid live feed requests.
    calls=[]
    def handle(route):
        source=route.request.post_data_json['provider']
        calls.append(source)
        if source=='yahoo':
            route.abort()
        else:
            event=dict(title='Nvidia earnings',url='https://example.org/story',publisher='Example',time='2025-12-31T10:00:00-05:00',topic='财报与指引')
            route.fulfill(json=[event,event])
    p.route('**/news',handle)
    p.route('**/rank',lambda r:r.abort())
    p.route('**/quote/*',lambda r:r.abort())
    p.route('**/minute/*',lambda r:r.abort())
    p.route('**/fund/*',lambda r:r.abort())
    p.goto('http://127.0.0.1:8765/')
    p.wait_for_function('!busy')
    p.click('[data-action=page][data-arg="8"]')
    p.click('[data-action=investigate]')
    p.wait_for_selector('[data-action=exportReport]')
    assert not calls and '模拟行情' in p.inner_text('.investigation')
    p.check('#autoResearch')
    p.check('#modelResearch')
    p.evaluate("""() => {
        for(const s of ['NVDA','SPY']) quotes[s].demo=false;
        state.rules.NVDA=[0.00001,1,1,1];
        Research.refreshDone(['NVDA','SPY'],['SPY']);
        Research.refreshDone(['NVDA'],[]);
    }""")
    p.locator('.grid [data-action=openReport]').filter(has_text='NVDA').click()
    p.wait_for_selector('.investigation .entry a')
    assert calls==['yahoo','google']
    assert p.locator('.investigation .entry a').count()==1
    assert '本地模型不可用' in p.inner_text('.investigation')
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    with p.expect_download() as download:
        p.click('[data-action=exportReport]')
    assert 'https://example.org/story' in download.value.path().read_text()
    p.reload()
    p.click('[data-action=page][data-arg="8"]')
    assert p.locator('.investigation .entry a').count()==1
    assert not errors, errors
    print('Investigation checks passed')
