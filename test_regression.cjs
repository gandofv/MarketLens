// Run with node --test test_regression.cjs. No network or installed packages.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

function tab(disk = new Map()) {
  const noop = () => {};
  const ctx = vm.createContext({
    localStorage: {getItem:k=>disk.get(k), setItem:(k,v)=>disk.set(k,v)},
    location:{origin:"http://127.0.0.1:8765"},
    document:{addEventListener:noop, querySelector:()=>({})},
    window:{addEventListener:noop,scrollTo:noop},
    navigator:{locks:{request:(_,cb)=>Promise.resolve().then(cb)}},
    AbortController, AbortSignal, setTimeout, clearTimeout, console,
  });
  const run = code => vm.runInContext(code, ctx);
  for (const name of ["sessions","policy","data","market","research","brief","app"]) {
    const js = fs.readFileSync(__dirname+"/web/"+name+".js","utf8");
    run(name === "app" ? js.slice(0,js.lastIndexOf("\nrender();")) : js);
  }
  run(`render = toast = () => {};
    form = (title,body,submit) => { globalThis.body=body; globalThis.submit=submit };
    async function open(mode) {
      await Brief.handle(mode); Brief.view(); await Brief.handle("save");
    }`);
  return run;
}
const storage = "marketlens-briefs";
test("two tabs merge different periods and reject stale same-period saves",async()=>{
  const disk = new Map(), a=tab(disk), b=tab(disk);
  await a('open("day")'); await b('open("week")');
  await Promise.all([a('submit({note:"day"})'),b('submit({note:"week"})')]);
  assert.deepEqual(JSON.parse(disk.get(storage)).map(x=>x.note).sort(),["day","week"]);
  await a('open("day")'); await b('open("day")');
  await a('submit({note:"new"})');
  await assert.rejects(b('submit({note:"stale"})'),/更改归档/);
  assert.equal(JSON.parse(disk.get(storage))[0].note,"new");
});
test("eviction requires explicit consent and rechecks the actual victim",async()=>{
  const rows=Array.from({length:52},(_,id)=>({id,mode:"day",start:"2026-01-01",end:"2026-01-01",note:"old"}));
  const disk=new Map([[storage,JSON.stringify(rows)]]);
  const a=tab(disk);
  await a('open("week")');
  assert.match(a("body"),/含笔记.*exportOld.*checkbox.*required/);
  assert.equal(disk.get(storage),JSON.stringify(rows));
  rows.reverse(); disk.set(storage,JSON.stringify(rows));
  await assert.rejects(a('submit({note:"stale"})'),/更改归档/);
  await a('open("week")'); await a('submit({note:"new"})');
  const saved=JSON.parse(disk.get(storage));
  assert.equal(saved.length,52);
  assert.deepEqual(saved.slice(1),rows.slice(0,-1));
  await a('open("week")'); assert.doesNotMatch(a("body"),/checkbox/);
});
test("intraday benchmark must agree with daily price and session",async()=>{
  for(const [price,day,ok] of [[98,"2026-01-05",false],[100,"2026-01-02",false],[100,"2026-01-05",true]]) {
    const run=tab();
    run(`const daily={unit:"USD",rows:[["2025-12-31",99],["${day}",100]]};
      quotes.SPY=daily; quotes.QQQ={...daily,rows:[["2026-01-02",99],["2026-01-05",100]]};
      Market.get = () => ({date:"2026-01-06",unit:"USD",previous:${price},stamp:1000,rows:[["10:00",100,1,1000]]});
      globalThis.fetch=async path=>({ok:true,json:async()=>path==="/news"?[]:daily});
      Research.settings("autoResearch",true);
      Research.onMinute("QQQ",{date:"2026-01-06",previousDate:"2026-01-05",stamp:1000,phase:"regular",
        rows:[["10:00",101,1,1000]],change:1,triggers:[]})`);
    await new Promise(resolve=>setImmediate(resolve));
    const r=run("Research.reports()[0]");
    assert.ok(!r.issues.join().includes("任务未完成"),r.issues.join());
    const spy=r.comparisons.find(x=>x.code==="SPY");
    if(ok) assert.equal(spy.gap,1);
    else { assert.equal(spy,undefined); assert.match(r.issues.join(),/SPY 无法核对/); }
  }
});
test("retry only failed symbols once, and manual refresh cancels retry",async()=>{
  const run=tab();
  run(`const Desk={daily(){}}, calls=[], timers=new Map();
    Market.afterDaily=()=>{}; state.watch=["QQQ","SPY"];
    setTimeout=(cb,ms)=>{timers.set(cb,ms); return cb};
    clearTimeout=id=>timers.delete(id);
    request=async s=>{calls.push(s); if(s==="QQQ" && calls.filter(x=>x===s).length===1) throw Error()}`);
  await run("refresh()");
  assert.equal(run("[...timers.values()][0]"),60000);
  await run("[...timers.keys()][0]()");
  assert.equal(run('calls.filter(s=>s==="SPY").length'),1);
  assert.equal(run('calls.filter(s=>s==="QQQ").length'),2);
  assert.equal(run("timers.size"),0);
  await run("calls.length=0; refresh()"); await run("refresh()");
  assert.equal(run("timers.size"),0);
});
test("restore replaced control without stealing another control's focus",()=>{
  const run=tab();
  run(`const old={dataset:{action:"range",arg:"21"},closest:g=>g===".hero"};
    document.activeElement=old;
    const restore=rememberFocus();
    let count=0;
    document.querySelectorAll=()=>[{dataset:{action:"range",arg:"0"}},{dataset:old.dataset,focus:()=>count++}];
    document.activeElement={}; restore();`);
  assert.equal(run("count"),0);
  assert.equal(run("document.activeElement=document.body={}; restore(); count"),1);
});
test("watchlist resolves Micron names to MU and clears previous errors", async () => {
  const run = tab();
  run(`const nodes = {"#query":{value:"",focus(){}}, "#matches":{}, "#err":{textContent:"old"}};
    document.querySelector = key => nodes[key];
    modal = () => {};
    search(true);
    function typeName(value) {
      nodes["#query"].value=value;
      nodes["#query"].oninput();
      return nodes["#matches"].innerHTML;
    }`);
  for (const term of ["micron","MU","美光科技","美光"," Micron  Technology "]) {
    const html = run("typeName("+JSON.stringify(term)+")");
    assert.match(html,/data-action="load" data-arg="MU"/);
    assert.doesNotMatch(html,/data-arg="MICRON"/);
  }
  assert.equal(run('nodes["#err"].textContent'),"");
  assert.match(run('typeName("AMD")'),/data-arg="AMD"/);
  run(`globalThis.fetch=async path=>{globalThis.path=path;return {ok:true,json:async()=>({
    name:"Micron Technology",unit:"USD",rows:[["2026-01-02",90],["2026-01-05",100]]
  })}}`);
  await run('request("MU")');
  assert.equal(run("path"),"/quote/MU");
  assert.match(run('typeName("micron")'),/data-action="pin" data-arg="MU"/);
  assert.match(run('state.watch.push("MU"); typeName("micron")'),/已在自选/);
});

test("large watchlists preserve extremes, benchmark, risk, focus and unusual volume",()=>{
  const run=tab();
  const ids=run(`Policy.sample(Array.from({length:50},(_,i)=>({
    s:i===10?"SPY":"T"+i,change:25-i,draw:i===23?-70:-1,volumeRatio:i===22?9:1
  })),"T16").map(x=>x.s)`);
  assert.equal(new Set(ids).size,20);
  for(const key of ["SPY","T0","T49","T23","T22","T16"])assert.ok(ids.includes(key));
});
test("holiday-aware cutoff distinguishes a US-only from a mixed report",()=>{
  const run=tab();
  assert.equal(run('Policy.close("US","2026-12-24")'),13);
  assert.equal(run('Policy.lastOpen("US","2026-12-25")'),"2026-12-24");
  assert.equal(run('Policy.lastOpen("CN","2026-02-23")'),"2026-02-13");
  assert.equal(run('Policy.settled("2026-12-25",["US"],new Date("2026-12-24T18:19Z"))'),false);
  assert.equal(run('Policy.settled("2026-12-25",["US"],new Date("2026-12-24T18:20Z"))'),true);
  assert.equal(run('Policy.settled("2026-12-25",["US","CN"],new Date("2026-12-24T18:20Z"))'),false);
  assert.equal(run('Policy.settled("2026-12-25",["US","CN"],new Date("2026-12-25T07:20Z"))'),true);
  assert.equal(run('Policy.settled("2026-07-10",["US"],new Date("2026-07-10T20:20Z"))'),true);
});
test("unsupported claims fail even with a real evidence ID",()=>{
  const run=tab();
  for(const text of ["MU -12%","MU 财报不及预期","由于芯片需求导致下跌","MU +5%","MU -5 个百分点"])
    assert.equal(run('Policy.supported('+JSON.stringify(text)+',["MU -5%"])'),false);
  assert.equal(run('Policy.supported("MU -5.00%",["MU -5%"])'),true);
});
test("MU uses a sector control, unknown tickers do not get a fabricated sector",()=>{
  const run=tab();
  assert.equal(run('Policy.sector("MU").etf'),"SOXX");
  assert.equal(run('Policy.sector("UNKNOWN")'),undefined);
});
test("brief passes full breadth alongside a bounded and balanced sample",async()=>{
  const run=tab();
  await run(`Brief.run({rows:Array.from({length:50},(_,i)=>({s:"T"+i,watch:true,change:24-i})),missing:["BAD"],reports:[],mode:"week",start:"2026-12-21",end:"2026-12-25"},
    async input=>{globalThis.snapshot=input;return {tool:"finish",summary:"T49 -25%",refs:["T49"]}})`);
  assert.equal(run("snapshot.coverage.valid"),50);
  assert.equal(run("snapshot.coverage.missing"),1);
  assert.equal(run("snapshot.returns.length"),20);
  assert.match(run("snapshot.coverage.watch"),/24 只上涨，25 只下跌/);
});
