// Only ticker, dates and (optionally) public headlines leave this browser.
const Research = (() => {
  const storage = "marketlens-investigations";
  const peers = {
    MU: ["SNDK"],
    NVDA: ["AMD", "AVGO"],
    MSFT: ["GOOGL", "ORCL"],
    AAPL: ["MSFT", "GOOGL"],
    TSLA: ["GM", "F"],
    META: ["GOOGL", "SNAP"],
    AMZN: ["WMT", "GOOGL"],
    GOOGL: ["META", "MSFT"],
    QQQ: ["XLK", "VOO"],
    SPY: ["QQQ", "DIA"],
    VOO: ["QQQ", "DIA"],
    XLK: ["QQQ", "SOXX"],
  };
  let archive = [],
    automatic = false,
    model = false,
    focus = null,
    running = null,
    queue = [];
  try {
    const prefs = JSON.parse(localStorage.getItem(storage) || "{}");
    archive = prefs.reports || [];
    automatic = !!prefs.auto;
    model = !!prefs.model;
  } catch {}
  function saveReports() {
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ reports: archive, auto: automatic, model }),
      );
    } catch {
      toast("存储已满，请导出报告");
    }
  }
  const kind = (q) =>
    q.demo ? "模拟行情" : q.csv ? "导入日线" : "Yahoo Finance";
  const repaint = () => {
    if (page === 8) $("#content").innerHTML = view();
  };
  const keyOf = (s) => [s, calc(s).date, kind(quotes[s])].join("/");
  function enqueue(s, auto = false, minute = null) {
    const key = minute ? [s, minute.date, minute.phase].join("/") : keyOf(s);
    if (!auto) {
      page = 8;
      state.selected = s;
      focus = key;
      render();
      window.scrollTo(0, 0);
    }
    if (running?.key === key || queue.some((x) => x.key === key)) return;
    if (auto && archive.some((x) => x.key === key)) return;
    const a = calc(s),
      q = quotes[s],
      [one, two, w] = state.pair;
    if (minute) {
      a.change = minute.change;
      a.date = minute.date;
      a.z = null;
      a.ratio = minute.burst;
      a.draw = ret(
        Math.max(...minute.rows.map((row) => row[1])),
        last(minute.rows)[1],
      );
    }
    const weight =
      s === one
        ? w
        : s === two
          ? 100 - w
          : exposure(one, two, w).find((row) => row.s === s)?.total;
    const r = {
      key,
      s,
      date: a.date,
      previous: minute?.previousDate || a.rows.at(-2)[0],
      cutoff: minute?.stamp,
      source: minute ? "分时 · " + minute.phaseText : kind(q),
      change: a.change,
      z: a.z,
      ratio: a.ratio,
      draw: a.draw,
      triggers: minute ? minute.triggers : hits(s),
      steps: [],
      comparisons: [],
      items: [],
      issues: [],
      auto,
      impact:
        weight != null
          ? one +
            " " +
            w +
            "% + " +
            two +
            " " +
            (100 - w) +
            "% 的模拟组合中，" +
            s +
            " 权重约 " +
            fmt(weight) +
            "%。若其他价格不变，对组合的单日影响约 " +
            fmt((weight * a.change) / 100) +
            " 个百分点。" +
            (s === one || s === two
              ? ""
              : Market.fundSource(one) === "模拟数据" ||
                  Market.fundSource(two) === "模拟数据"
                ? "含模拟持仓。"
                : "持仓日期 " +
                  funds[one].date +
                  " / " +
                  funds[two].date +
                  "。")
          : "当前双 ETF 组合未匹配到该证券的直接权重。",
    };
    queue.push({ key, r, q, cache: { ...quotes } });
    drain();
    repaint();
  }
  async function drain() {
    if (running || !queue.length) return;
    running = queue.shift();
    const { r, key } = running;
    try {
      r.timing = [];
      await investigate(running);
    } catch {
      r.issues.push("任务未完成，保留已取得的结果。");
    }
    if (r.timing.length) last(r.timing).ms = Date.now() - last(r.timing).start;
    r.created = new Date().toISOString();
    archive = [r, ...archive.filter((x) => x.key !== key)].slice(0, 30);
    running = null;
    saveReports();
    repaint();
    if (page !== 8) toast(r.s + " 异动调查已完成，可在「调查」查看");
    drain();
  }
  async function api(path, data, timeout = 13000) {
    const control = new AbortController(),
      timer = setTimeout(() => control.abort(), timeout);
    try {
      const response = await fetch(path, {
        signal: control.signal,
        ...(data
          ? {
              method: "POST",
              headers: {
                "X-MarketLens": "1",
                "Content-Type": "application/json",
              },
              body: JSON.stringify(data),
            }
          : {}),
      });
      if (!response.ok) throw Error("offline");
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  function clean(items) {
    const urls = new Set(),
      titles = new Set();
    return items
      .filter((x) => {
        const k = x.title.toLowerCase().replace(/[^a-z0-9一-龥]/g, "");
        if (
          !k ||
          titles.has(k) ||
          urls.has(x.url) ||
          !/^https:\/\//.test(x.url)
        )
          return false;
        urls.add(x.url);
        titles.add(k);
        return true;
      })
      .sort(
        (a, b) =>
          Number(a.topic === "市场动态") - Number(b.topic === "市场动态"),
      )
      .slice(0, 12);
  }
  async function investigate({ r, q, cache }) {
    const { s, date, previous } = r;
    const group = Policy.sector(s);
    function step(name) {
      if (r.timing.length)
        last(r.timing).ms = Date.now() - last(r.timing).start;
      r.timing.push({ start: Date.now() });
      r.steps.push(name);
      repaint();
    }
    step(r.cutoff ? "按报价时点计算盘中变化" : "计算收盘涨跌、量比与波动偏离");
    const cn = /\.(SS|SZ)$/.test(s) && q.unit === "CNY",
      us = q.unit === "USD" && !s.includes(".");
    const bench = cn
      ? s === "510300.SS"
        ? "510500.SS"
        : "510300.SS"
      : us
        ? ["SPY", "VOO"].includes(s)
          ? "IWM"
          : "SPY"
        : null;
    const live = online && !q.csv && !q.demo && bench;
    async function compare(code, label) {
      try {
        let d = cache[code];
        if (r.cutoff) {
          if (d?.csv) return null;
          let m = Market.get(code);
          if (!m || m.stamp < r.cutoff - 120) m = await api("/minute/" + code);
          const bar = last(m.rows.filter((x) => x[3] <= r.cutoff));
          if (
            !bar ||
            m.date !== date ||
            m.unit !== q.unit ||
            r.cutoff - bar[3] > 120
          )
            return null;
          // Only compare returns based on the same verified prior session.
          if (Market.prior(code, m, d) !== previous) {
            if (!live) return null;
            d = await api("/quote/" + code, null, 22000);
            if (Market.prior(code, m, d) !== previous) return null;
          }
          const change = ret(m.previous, bar[1]);
          return { code, label, change, gap: r.change - change };
        }
        const index = (x) => x?.rows.findIndex((row) => row[0] === date);
        if (live && (!d || d.demo || d.csv || index(d) < 1))
          d = await api("/quote/" + code, null, 22000);
        const i = index(d);
        if (
          !d ||
          kind(d) !== kind(q) ||
          q.unit !== d.unit ||
          !(i > 0) ||
          d.rows[i - 1][0] !== previous
        )
          throw Error();
        const change = ret(d.rows[i - 1][1], d.rows[i][1]);
        return { code, label, change, gap: r.change - change };
      } catch {
        return null;
      }
    }
    if (bench) {
      step(
        "对齐 " + bench + (r.cutoff ? " 的盘中报价时间" : " 的两个收盘日期"),
      );
      const b = await compare(bench, "参考市场");
      if (b) r.comparisons.push(b);
      else
        r.issues.push(
          bench +
            (r.cutoff
              ? " 无法核对盘中报价或昨收，已跳过比较。"
              : " 缺少同口径、同日期行情。"),
        );
      const gap = b && Math.abs(b.gap);
      if (
        group ||
        !b ||
        gap >= 0.75 ||
        Math.abs(r.z) >= 1.5 ||
        r.ratio >= 1.5 ||
        r.triggers.length
      ) {
        const others = cn
          ? ["510050.SS", "510500.SS"]
          : group
            ? [group.etf, peers[s]?.[0] || group.peer]
            : peers[s] || ["QQQ", "DIA"];
        const symbols = others.filter((k) => k !== bench && k !== s);
        step("交叉检查 " + symbols.join("、"));
        const results = await Promise.all(
          symbols.map((k) =>
            compare(
              k,
              group
                ? k === group.etf
                  ? group.name + " ETF"
                  : group.name + " 对照"
                : "对照标的",
            ),
          ),
        );
        results.forEach((item, i) =>
          item
            ? r.comparisons.push(item)
            : r.issues.push(symbols[i] + " 缺少可比行情。"),
        );
      }
    } else r.issues.push("当前市场未配置参考标的与收盘时区。");
    if (!live) {
      step("仅使用本地数据，跳过网络检索");
      r.issues.push("模拟、导入、离线或不支持的市场不会匹配外部新闻。");
    } else {
      const search = async (provider) => {
        const name = provider === "yahoo" ? "Yahoo Finance" : "Google News";
        step("检索 " + name + " 的交易窗口新闻");
        try {
          const items = await api(
            "/news",
            {
              provider,
              symbol: s,
              date,
              previous,
              cutoff: r.cutoff,
              deep: provider === "yahoo",
            },
            18000,
          );
          r.items = clean([
            ...r.items,
            ...items.map((x) => ({ ...x, via: name })),
          ]);
          step(
            name +
              " 匹配 " +
              items.length +
              " 条标题，读取 " +
              items.filter((x) => x.excerpt).length +
              " 条正文摘录",
          );
        } catch {
          r.issues.push(name + " 检索失败。");
        }
      };
      if (!cn) await search("yahoo");
      const events = r.items.filter((x) => x.topic !== "市场动态");
      if (cn || new Set(events.map((x) => x.publisher)).size < 2) {
        if (!cn) step("事件线索来源不足，扩大检索范围");
        await search("google");
      }
      if (model && r.items.length) {
        step("由本机 Ollama 筛选候选标题");
        try {
          const ids = await api(
            "/rank",
            { symbol: s, titles: r.items.map((x) => x.title) },
            28000,
          );
          r.picks = ids;
          r.model = true;
        } catch {
          r.issues.push("本地模型不可用，已使用规则筛选。");
        }
      }
    }
    if (!r.picks)
      r.picks = r.items
        .map((x, i) => (x.topic === "市场动态" ? -1 : i))
        .filter((i) => i >= 0)
        .slice(0, 3);
    step("核对来源并计算模拟组合影响");
  }
  function conclusion(r) {
    const b = r.comparisons.find((x) => x.label === "参考市场"),
      others = r.comparisons.filter((x) => x !== b);
    let text = b
      ? r.s +
        " 当日" +
        (b.gap >= 0 ? "跑赢" : "跑输") +
        " " +
        b.code +
        " " +
        fmt(Math.abs(b.gap)) +
        " 个百分点。"
      : "缺少同一交易区间的市场参照，无法判断是否为市场共振。";
    if (
      b &&
      Math.abs(b.gap) < 0.75 &&
      Math.sign(b.change) === Math.sign(r.change)
    )
      text += "方向一致且差距较小，优先核查市场整体因素。";
    if (
      (others.length >= 2 && others.every((x) => x.gap >= 0.75)) ||
      (others.length >= 2 && others.every((x) => x.gap <= -0.75))
    )
      text += "相对两只对照标的也有明显偏离，值得核查标的自身事件。";
    const picks = (r.picks || []).map((i) => r.items[i]);
    if (!picks.length)
      return text + "未找到足以解释波动的事件线索，原因未确认。";
    return (
      text +
      "可先核查" +
      picks.map((x, i) => x.topic + " [" + (r.picks[i] + 1) + "]").join("、") +
      "。标题只能提供线索，无法证明因果。"
    );
  }
  function followup(r) {
    const questions = {
      财报与指引:
        "核对财报发布时间、实际业绩与事前预期，区分已披露结果和分析师预测。",
      监管与政策: "查找官方文件的生效日和适用范围，核对公司披露的受影响业务。",
      评级与预期:
        "核对原始研报的发布日期与评级变化，区分目标价调整和公司新披露。",
      利率与宏观:
        "对照数据公布时间与行业、市场的同步表现，区分共同因素和个体波动。",
      业务与产品:
        "核对公司公告中的订单金额、履约时间和业务占比，确认消息是否属于新增信息。",
    };
    const lead = r.items[r.picks?.[0]];
    if (!lead)
      return r.source === "模拟行情"
        ? "启动本机服务并刷新行情，再用真实数据调查。"
        : "核查公司公告与交易所披露，排除除息和拆股等价格口径变化。";
    const count = new Set(
      r.items.filter((x) => x.topic === lead.topic).map((x) => x.publisher),
    ).size;
    return (
      lead.topic +
      " [" +
      (r.picks[0] + 1) +
      "] · " +
      count +
      " 家发布方涉及同类话题，可能包含转载。" +
      (questions[lead.topic] || "核对原始出处与消息发布时间。")
    );
  }
  function body(r, active = false) {
    const links = r.items
      .map(
        (x, i) =>
          `<div class="entry"><a href="${esc(x.url.startsWith("https://") ? x.url : "#")}" target="_blank" rel="noopener noreferrer">[${i + 1}] ${esc(x.title)} ↗</a><br><small>${esc(x.publisher)} · ${esc(x.time)} · ${esc(x.via)} · ${x.excerpt ? "正文摘录" : "仅标题"}</small>${x.excerpt ? "<p>" + esc(x.excerpt) + "</p>" : ""}</div>`,
      )
      .join("");
    return `<div class="card investigation"><div class="row wrap"><h2>${esc(r.s)}　${tag(r.change)}</h2><small>${esc(r.previous)} → ${esc(r.date)} · ${esc(r.source)}</small></div>
   <p class="muted">${esc(r.triggers.join(" · ") || "手动观察，未触发阈值")}</p>
   <div class="insight">${active ? '<b class="working">调查中</b>　' + esc(last(r.steps) || "准备数据") : esc(conclusion(r))}</div>
   <div class="metrics">${metric("波动偏离", r.z == null ? "—" : fmt(r.z) + "σ") + metric(r.cutoff ? "5 分钟量比" : "20 日量比", r.ratio == null ? "—" : fmt(r.ratio) + "×") + metric(r.cutoff ? "分时回撤" : "近期回撤", pct(r.draw)) + metric("标题线索", r.items.length)}</div>
   ${
     r.comparisons.length
       ? table(
           ["标的", "涨跌幅", "相差百分点"],
           r.comparisons.map((x) => [
             esc(x.code) + " · " + esc(x.label),
             tag(x.change),
             fmt(x.gap),
           ]),
         )
       : ""
   }
   ${!active ? "<h3>下一步核查</h3><p>" + esc(followup(r)) + "</p>" : ""}
   ${active ? "" : Desk.panel(r)}
   <h3>组合影响</h3><p>${esc(r.impact)}</p>
   ${links ? "<h3>新闻证据</h3><small>按市场当地时间展示，限前收盘后至本次报价或日线收盘。正文摘录仅提供上下文，不能证明因果。" + (r.model ? "已用 Ollama 筛选。" : "按关键词分类。") + "</small>" + links : ""}
   ${r.issues.length ? '<div class="muted">' + esc(r.issues.join(" ")) + "</div>" : ""}
   <details ${active ? "open" : ""}><summary>调查过程 · ${r.steps.length} 步</summary><ol>${r.steps.map((x, i) => "<li>" + esc(x) + (r.timing?.[i] ? " · " + (r.timing[i].ms == null ? "执行中" : fmt(r.timing[i].ms / 1000, 1) + " 秒") : "") + "</li>").join("")}</ol></details>
   ${!active ? '<div class="row wrap"><small>' + esc(new Date(r.created).toLocaleString("zh-CN")) + (r.auto ? " · 自动" : " · 手动") + "</small>" + btn("exportReport", "导出报告", "link", r.key) + "</div>" : ""}</div>`;
  }
  function view() {
    const selected =
      running?.key === focus
        ? running.r
        : archive.find((x) => x.key === focus) || running?.r || archive[0];
    return `<div class="stack">
   <div class="card research-controls"><div class="row wrap"><h2>市场异动调查</h2><div class="tools"><select aria-label="调查标的" id="instrument">${opt(Object.keys(quotes), state.selected)}</select><span id="minuteInvest">${Market.investButton(state.selected)}</span>${btn("investigate", "调查日线", "primary", state.selected)}</div></div>
   <p class="muted">${online ? "最新分时与日线分开调查。报价延迟超过两分钟时暂停盘中调查。模拟行情与手动导入仅做本地对比。" : "离线版提供量价、对照与组合分析。启动本机服务并刷新行情后可查新闻。"}</p>
   ${online ? '<div class="tools"><label><input type="checkbox" id="autoResearch" ' + (automatic ? "checked" : "") + '> 刷新后自动调查异常</label><label><input type="checkbox" id="modelResearch" ' + (model ? "checked" : "") + "> Ollama 筛选标题</label></div>" : ""}
   ${running ? btn("openReport", "查看进度 · " + esc(running.r.s) + "　排队 " + queue.length, "link", running.key) : ""}</div>
   <div class="grid">
   ${selected ? body(selected, selected === running?.r) : '<div class="card empty">选择标的开始调查，或从异常提醒直接进入。</div>'}
   <div class="card"><h2>调查记录</h2><small>保留最近 30 份，同一标的、日期与来源合并。</small>
   ${archive.map((r) => btn("openReport", "<span>" + esc(r.s) + "　" + esc(r.date) + "<small> · " + esc(r.source) + "</small></span>" + tag(r.change), "alertline", r.key)).join("")}</div></div></div>`;
  }
  function handle(t, s) {
    if (t === "intraday") {
      const m = Market.context(s);
      if (!m) return toast("当前报价已过期，等待下次刷新");
      enqueue(s, false, m);
    }
    if (t === "investigate") enqueue(s);
    if (t === "openReport") {
      focus = s;
      repaint();
    }
    if (t === "exportReport") {
      const r = archive.find((x) => x.key === s);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            [
              r.s + " · " + r.previous + " → " + r.date + " · " + r.source,
              "单日 " +
                pct(r.change) +
                (r.cutoff ? "　分时回撤 " : "　近期回撤 ") +
                pct(r.draw) +
                "　波动偏离 " +
                (r.z == null ? "—" : fmt(r.z) + "σ") +
                "　量比 " +
                (r.ratio == null ? "—" : fmt(r.ratio)),
              ...r.triggers,
              "",
              conclusion(r),
              followup(r),
              "",
              ...r.comparisons.map(
                (x) =>
                  x.code +
                  " " +
                  pct(x.change) +
                  " · 相差 " +
                  fmt(x.gap) +
                  " 个百分点",
              ),
              "",
              r.impact,
              "",
              "新闻标题（仅为线索）",
              ...r.items.map(
                (x, i) =>
                  "[" +
                  (i + 1) +
                  "] " +
                  x.title +
                  (x.excerpt ? "\n正文摘录 · " + x.excerpt : "") +
                  "\n" +
                  x.publisher +
                  " · " +
                  x.time +
                  "\n" +
                  x.url,
              ),
              ...r.issues,
              "",
              "调查过程",
              ...r.steps,
            ].join("\n"),
          ],
          { type: "text/plain" },
        ),
      );
      a.download = r.s + "-" + r.date + ".txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  }
  function settings(id, checked) {
    if (id === "autoResearch") {
      automatic = checked;
      if (!checked) queue = queue.filter((x) => !x.r.auto);
    } else if (id === "modelResearch") model = checked;
    else return;
    saveReports();
  }
  function refreshDone(symbols, bad) {
    if (online && automatic)
      for (const s of symbols)
        if (!bad.includes(s) && !quotes[s].demo && !quotes[s].csv)
          enqueue(s, true);
  }
  return {
    view,
    handle,
    settings,
    refreshDone,
    reports: () => archive.slice(),
    onMinute(s, m) {
      if (automatic) enqueue(s, true, m);
    },
  };
})();
