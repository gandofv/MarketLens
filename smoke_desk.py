"""Standalone smoke test against isolated local memory and simulated responses."""
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from playwright.sync_api import sync_playwright

origin = 'http://127.0.0.1:8765'
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    srv = subprocess.Popen([sys.executable,'server.py'], env=dict(os.environ, MARKETLENS_HOME=temp, BROWSER='true'))
    try:
        for _ in range(50):
            if srv.poll() is not None:
                raise RuntimeError('Stop the existing server first')
            try:
                urllib.request.urlopen(origin,timeout=.2).close()
                break
            except OSError:
                time.sleep(.05)
        b = pw.chromium.launch(executable_path=os.environ.get('CHROME'))
        p = b.new_page()
        p.set_default_timeout(4000)
        errors, calls = [], []
        p.on('pageerror',lambda e:errors.append(str(e)))
        def reply(route):
            calls.append(route.request.post_data_json)
            route.fulfill(json=dict(answer='test',refs=['F1' if len(calls)==1 else 'INVALID']))
        p.route('**/ask',reply)
        for path in ['quote','minute','fund']:
            p.route('**/'+path+'/*',lambda r:r.abort())
        p.goto(origin)
        p.wait_for_function('!busy')
        assert srv.poll() is None
        def click(arg):
            p.locator('[data-action=desk][data-arg="'+arg+'"]').click()
        for width in [1280,390]:
            p.set_viewport_size(dict(width=width,height=900))
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            if os.getenv('DESK_SCREEN'):
                p.screenshot(path='/tmp/desk%d.png'%width)
        click('health')
        assert '更新失败' in p.inner_text('#healthRows')
        p.keyboard.press('Escape')
        click('notes')
        click('new')
        p.fill('textarea','测试记忆')
        p.click('form button')
        p.wait_for_selector('dialog',state='hidden')
        p.reload()
        p.wait_for_function('!busy && Desk.recall(["QQQ"],"2026-01-01",true).length')
        assert not p.evaluate('Desk.recall(["QQQ"],"2026-01-01",false).length')
        p.click('[data-action=investigate]')
        p.click('[data-arg^="chat:"]')
        for q in ['请总结','还有呢']:
            p.fill('#askForm textarea',q)
            p.click('#askForm button')
            p.wait_for_selector('#askForm button:enabled')
        assert '测试记忆' in str(calls[0]['facts'])
        assert calls[1]['history'][0][0]=='请总结'
        assert '引用无效' in p.inner_text('#turns')
        assert not errors, errors
        print('Desk smoke passed')
    finally:
        srv.terminate()
        srv.wait()
