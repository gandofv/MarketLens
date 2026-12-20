"""Run after build.py with Playwright. No feed or model needed."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME"))
    p = b.new_page(viewport=dict(width=1280, height=900))
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(4000)
    p.goto((Path(__file__).resolve().parent.parent / 'MarketLens.html').as_uri())
    p.locator('nav [data-arg="9"]').click()
    def click(arg):
        p.locator(f'[data-action="brief"][data-arg="{arg}"]').click()

    assert '模拟' in p.locator('.lead').inner_text()
    assert p.evaluate("Brief.windowFor('2026-01-02','week',0,true)") == ['2025-12-29','2026-01-02']
    assert p.evaluate("Brief.windowFor('2026-01-02','week',0,false)") == ['2025-12-22','2025-12-26']
    rows = [['2025-12-19',80], ['2025-12-24',100], ['2025-12-29',120],
            ['2025-12-31',90], ['2026-01-05',150]]
    value = p.evaluate("rows=>Brief.measure(rows,'2025-12-29','2026-01-02',false)",rows)
    assert abs(value['change']+10)<1e-6 and value['draw']==-25 and value['prior']==25
    assert value['to']=='2025-12-31'
    assert p.evaluate("rows=>Brief.measure(rows,'2026-01-19','2026-01-23',false)",rows) is None
    for width in (1280, 970, 390, 340):
        p.set_viewport_size(dict(width=width,height=900))
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), width
        if os.getenv('BRIEF_SCREEN'):
            p.screenshot(path=f'/tmp/brief{width}.png')
    click('day')
    click('current')
    click('week')
    click('prev')
    click('save')
    p.fill('textarea','<b>复核</b>')
    p.locator('form button').click()
    p.reload()
    p.evaluate('page=9;render()')
    click('open:0')
    assert '<b>复核</b>' in p.locator('.digest').inner_text()
    with p.expect_download() as dl:
        click('download')
    assert '最大回撤' in dl.value.path().read_text()
    click('latest')
    result = p.evaluate("""async()=>{
      const r=Brief.build();
      const ai=await Brief.run(r, async ({available,evidence})=>{
        if(available.length)return {tool:available[0]};
        return {tool:'finish',refs:['QQQ'],summary:evidence.memory[0][1]};
      });
      let blocked=0;
      for(const bad of [{tool:'risk'},{tool:'other'},{tool:'finish',refs:['FAKE'],summary:'test'}]){
        try{await Brief.run(r,async()=>bad)}catch{blocked++}
      }
      quotes.QQQ.demo=false;
      return [ai.summary,ai.trace.length,blocked,Brief.build().rows.some(x=>x.source==='模拟')];
    }""")
    assert result==['<b>复核</b>',5,3,False],result
    assert not errors,errors
    print('Briefing and planner checks passed')
