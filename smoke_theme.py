"""Check offline appearance, persistence and live system changes."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME'))
    p=b.new_page(color_scheme='dark')
    errors=[]
    p.on('pageerror', lambda e:errors.append(str(e)))
    p.set_default_timeout(3000)
    p.goto((Path(__file__).resolve().parent.parent/'MarketLens.html').as_uri())
    def expect_theme(name):
        p.wait_for_selector('html[data-theme="'+name+'"]')
    def theme(name):
        p.click('#appearance')
        p.click('[data-action=theme][data-arg="'+name+'"]')
    expect_theme('dark')
    p.emulate_media(color_scheme='light')
    expect_theme('light')
    theme('dark')
    p.reload()
    expect_theme('dark')
    for width in (1462,1280,941,390,320):
        p.set_viewport_size(dict(width=width,height=860))
        for index in range(10):
            p.evaluate('i=>{page=i;render()}',index)
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(index,width)
            assert p.evaluate("""Array.from(document.querySelectorAll('nav button,.tabs button:not(.on)')).every(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)')"""),(index,width)
            if width==1280:
                white=p.evaluate("""Array.from(document.querySelectorAll('button, input, select, .card')).filter(el=>el.offsetWidth && getComputedStyle(el).backgroundColor==='rgb(255, 255, 255)').map(x=>x.className)""")
                assert not white,(index,white)
            if index==0 and os.getenv('THEME_SCREEN'):
                p.screenshot(path=f'/tmp/night{width}.png')
    theme('light')
    p.emulate_media(color_scheme='dark')
    expect_theme('light')
    theme('system')
    expect_theme('dark')
    assert not errors,errors
    print('Theme checks passed')
