const Desk = (() => {
  const action = (s, label, cls = "link") => btn("desk", label, cls, s);
  let notes = [],
    selected = null,
    threads = new WeakMap();
  const stamps = new Map(),
    info = (s) => {
      if (!stamps.has(s)) stamps.set(s, {});
      return stamps.get(s);
    };
  const enabled = () => !state.disableRecall;
  const recall = (symbols, date, demo) =>
    enabled()
      ? notes
          .filter(
            (n) =>
              symbols.includes(n.symbol) &&
              n.day <= date &&
              !!n.demo === !!demo,
          )
          .slice(0, 3)
      : [];
  async function post(path, data) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-MarketLens": "1" },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(path === "/ask" ? 65000 : 6000),
    });
    if (!res.ok) throw Error("服务不可用或记录已变更，请重新打开后重试");
    return res.json();
  }
  async function sync(data = { op: "list" }) {
    if (!online) return;
    notes = await post("/memory", data);
  }
  const tickers = () => [
    ...new Set([state.selected, ...state.watch, "SPY", "QQQ", "510300.SS"]),
  ];
  const local = (t) =>
    t
      ? new Date(t * 1000).toLocaleString("zh-CN", {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : "—";
  function health() {
    return (
      "<small>交易所当地时间 · 美股 " +
      Policy.calendar("US") +
      " · 沪深 " +
      Policy.calendar("CN") +
      '</small><div class="healthList">' +
      tickers()
        .map((s) => {
          const m = Market.get(s),
            h = Market.health(s),
            x = info(s);
          return `<div class="entry"><div class="row"><b>${esc(s)}</b><span class="${h.warn ? "down" : ""}">${esc(h.label)}</span></div>
   <small>日线 · ${esc(calc(s).date)} ${quotes[s].demo ? "模拟" : quotes[s].csv ? "CSV" : "Yahoo"} ${x.bad ? " · 更新失败，沿用旧值" : ""}</small>
   <p>分时行情　${local(m?.stamp)}<br>最近请求　${local(x.try)}<br>最近成功　${local(x.ok)}<br>下次检查　${h.pending ? "请求中" : local(h.due)}</p></div>`;
        })
        .join("") +
      "</div>"
    );
  }
  function home() {
    const warn = tickers().filter((s) => Market.health(s).warn || info(s).bad);
    const clocks = [
      ["伦敦", "Europe/London"],
      ["纽约", "America/New_York"],
      ["上海", "Asia/Shanghai"],
    ]
      .map(
        ([name, timeZone]) =>
          name +
          " " +
          new Date().toLocaleTimeString("en-GB", {
            timeZone,
            hour: "2-digit",
            minute: "2-digit",
          }),
      )
      .join("　");
    const latest = Research.reports()[0];
    return `<div class="row wrap"><small>${clocks}</small><div>${action("health", warn.length ? warn.length + " 项需检查" : "数据状态")}　${action("notes", "研究记忆")}</div></div>
  <div class="benchmarks">${["510300.SS", "SPY", "QQQ"]
    .map((s) => {
      const m = Market.reading(s),
        q = m || calc(s);
      return btn(
        "select",
        "<span>" +
          esc(labels[s][0]) +
          "<small>" +
          esc(
            m
              ? Market.health(s).label + " · " + q.date
              : (quotes[s].demo ? "模拟" : quotes[s].csv ? "CSV" : "日线") +
                  " · " +
                  q.date,
          ) +
          "</small></span><b>" +
          pct(q.change) +
          "</b>",
        "bench " + tone(q.change),
        s,
      );
    })
    .join("")}</div>
  <div class="row wrap pulseLine"><span>${esc(Brief.summary())}</span><div>${latest ? action("recent", "最近调查 · " + esc(latest.s)) + "　" : ""}${btn("page", "市场简报 ›", "link", 9)}</div></div>`;
  }
  function paint() {
    if ($("#desk")) $("#desk").innerHTML = home();
    if ($("dialog[open] #healthRows")) $("#healthRows").innerHTML = health();
  }
  function manage() {
    modal(
      "研究记忆",
      online
        ? `<p>保存在本机 SQLite，按标的和日期供复盘及追问检索。模拟记录单独保存。</p>
  <div class="row wrap">${action("new", "新增笔记", "primary")}${action("toggle", enabled() ? "关闭自动引用" : "开启自动引用")}</div>
  <div class="healthList">${notes.map((n) => `<div class="entry"><strong>${esc(n.symbol)} · ${esc(n.day)} ${n.demo ? "模拟" : ""}</strong><p>${esc(n.note)}</p>${action("edit:" + n.id, "编辑")}　${action("remove:" + n.id, "删除")}</div>`).join("") || "还没有笔记。可以从调查报告或简报保存。"}</div>`
        : "请运行 python3 server.py 后使用本机记忆库。",
    );
  }
  function editor(n) {
    form(
      n.id ? "编辑笔记" : "存入研究记忆",
      `<label>标的<input name="symbol" required maxlength="18" value="${esc(n.symbol)}"></label><label>研究日期<input type="date" name="day" required value="${esc(n.day)}"></label><label>笔记<textarea maxlength="1200" required name="note">${esc(n.note)}</textarea></label><small>${n.demo ? "模拟记录" : "研究记录"} · 保存到本机</small>`,
      async (data) => {
        await sync({
          ...data,
          symbol: data.symbol.trim().toUpperCase(),
          op: n.id ? "edit" : "add",
          id: n.id,
          revision: n.revision,
          demo: !!n.demo,
        });
        toast("已存入研究记忆");
      },
    );
  }
  function facts(r) {
    const list = [
      r.s + " " + r.date + " " + r.source + " 涨跌 " + pct(r.change),
      ...r.comparisons.map(
        (c) =>
          c.code +
          " " +
          pct(c.change) +
          "，" +
          r.s +
          " 相对差值 " +
          fmt(c.gap) +
          " 个百分点",
      ),
      r.impact,
      ...r.items
        .slice(0, 5)
        .map(
          (x, i) =>
            "新闻 [" +
            (i + 1) +
            "] " +
            x.title.slice(0, 150) +
            (x.excerpt ? " 正文摘录 " + x.excerpt : " 仅标题"),
        ),
    ];
    for (const n of recall([r.s], r.date, r.source === "模拟行情"))
      list.push("个人笔记 " + n.day + " " + n.note.slice(0, 180));
    return Object.fromEntries(list.map((v, i) => ["F" + (i + 1), v]));
  }
  function panel(r) {
    const b = r.comparisons.find((x) => x.label === "参考市场");
    const check = !b
      ? "缺少可比数据，暂时无法判断市场是否同步。"
      : (Math.sign(b.change) === Math.sign(r.change)
          ? "与 " + b.code + " 方向一致。"
          : "与 " + b.code + " 方向不同。") +
        "相对差值 " +
        fmt(b.gap) +
        " 个百分点。" +
        (Math.abs(b.gap) >= 0.75
          ? "还需核查个股或行业因素。"
          : "可优先核查市场共同因素。");
    return `<div class="hypothesis"><h3>核查假设</h3><p>${esc(check)}</p><p>${r.items.length ? "发现 " + r.items.length + " 条同期标题，需查原文与发布时间，尚不能确认催化因素。" : "缺少新闻证据，无法确认事件原因。"}</p>${action("chat:" + r.key, "继续追问", "primary")}　${online ? action("remember:" + r.key, "保存观点") : ""}</div>`;
  }
  function chat(r) {
    selected = r;
    if (!threads.has(r)) threads.set(r, { turns: [], text: "" });
    const thread = threads.get(r);
    modal(
      esc(r.s + " · " + r.date + " 追问"),
      `<small>限本份报告。对话仅在本次页面保留。</small><div id="turns">${thread.turns.map((t) => '<div class="entry"><b>' + esc(t.question) + "</b><p>" + esc(t.answer) + "</p><small>" + esc(t.source) + "</small></div>").join("")}</div>
  ${["大盘对比", "新闻线索", "组合影响"].map((q) => action("prompt:" + q, q)).join("　")}
  <form id="askForm"><textarea maxlength="400" required placeholder="输入追问…">${esc(thread.text)}</textarea><button class="primary" ${thread.busy ? "disabled" : ""}>${thread.busy ? "分析中…" : "发送"}</button></form>
  <small>快捷问题可直接查证据。自由追问使用本机 Ollama，失败时展示报告摘录。</small>${thread.turns.length ? action("clear", "清空对话") : ""}`,
    );
    const box = $("#askForm textarea");
    box.oninput = () => (thread.text = box.value);
    $("#askForm").onsubmit = (e) => {
      e.preventDefault();
      ask(r, box.value.trim());
    };
    box.scrollIntoView({ block: "nearest" });
  }
  async function ask(r, question) {
    const thread = threads.get(r);
    if (!question || thread.busy) return;
    thread.busy = true;
    thread.text = "";
    chat(r);
    const f = facts(r),
      history = thread.turns
        .slice(-4)
        .map((t) => [t.question.slice(0, 180), t.answer.slice(0, 260)]);
    let source = "报告摘录",
      answer;
    if (question === "组合影响") answer = r.impact;
    else if (question === "新闻线索")
      answer =
        r.items.map((x, i) => "[" + (i + 1) + "] " + x.title).join("\n") ||
        "暂无可验证的新闻标题。";
    else if (question === "大盘对比")
      answer =
        r.comparisons[0]?.label === "参考市场" ? f.F2 : "没有同口径的基准。";
    else
      try {
        if (!online) throw Error();
        const a = await post("/ask", { facts: f, history, question });
        if (
          typeof a.answer !== "string" ||
          !a.answer.trim() ||
          !Array.isArray(a.refs) ||
          !a.refs.length ||
          !a.refs.every((k) => typeof k === "string" && Object.hasOwn(f, k))
        )
          throw Error();
        if (
          !Policy.supported(
            a.answer,
            a.refs.map((k) => f[k]),
          )
        ) {
          source = "证据不足，已隐藏推断 · 以下为引用原文";
          answer = [...new Set(a.refs)].map((k) => k + " · " + f[k]).join("\n");
        } else {
          source = "本地 AI · 请核实引用";
          answer =
            a.answer.slice(0, 700) +
            "\n" +
            [...new Set(a.refs)].map((k) => k + " · " + f[k]).join("\n");
        }
      } catch {
        source = "模型不可用或引用无效，以下为报告摘录";
        answer = Object.values(f).slice(0, 4).join("\n");
      }
    thread.turns.push({ question, answer, source });
    thread.busy = false;
    if (
      threads.get(r) === thread &&
      selected === r &&
      $("dialog[open] #askForm")
    )
      chat(r);
  }
  async function handle(s) {
    const [op, ...rest] = s.split(":"),
      arg = rest.join(":");
    const n = notes.find((x) => x.id === +arg),
      r = Research.reports().find((x) => x.key === arg);
    try {
      if (op === "health")
        return modal(
          "行情状态",
          '<small>浏览器当地时间 · 后台标签页暂停分时检查</small><div id="healthRows">' +
            health() +
            "</div>",
        );
      if (op === "notes") {
        await sync();
        return manage();
      }
      if (op === "toggle") {
        state.disableRecall = enabled();
        if (state.disableRecall) threads = new WeakMap();
        save();
        return manage();
      }
      if (op === "edit" && n) return editor(n);
      if (op === "remove" && n && confirm("删除这条本机研究记忆？")) {
        await sync({ op: "delete", id: n.id, revision: n.revision });
        return manage();
      }
      if (op === "new")
        return editor({
          symbol: state.selected,
          day: calc(state.selected).date,
          note: "",
          demo: quotes[state.selected].demo,
        });
      if (op === "recent") {
        page = 8;
        Research.handle("openReport", Research.reports()[0].key);
        render();
      }
      if (op === "remember" && r)
        return editor({
          symbol: r.s,
          day: r.date,
          note: r.s + " " + pct(r.change) + "\n",
          demo: r.source === "模拟行情",
        });
      if (op === "chat" && r) return chat(r);
      if (op === "prompt") return ask(selected, arg);
      if (op === "clear") {
        threads.delete(selected);
        chat(selected);
      }
    } catch {
      toast("记忆库不可用或记录有变动，请重新打开");
    }
  }
  return {
    panel,
    home,
    paint,
    handle,
    recall,
    editor,
    enabled,
    attempt: (s, t) => (info(s).try = t),
    success: (s, t) => (info(s).ok = t),
    daily: (s, ok) => (info(s).bad = !ok),
    start() {
      if (online) sync().catch(() => toast("本机研究记忆暂不可用"));
      setInterval(paint, 30000);
    },
  };
})();
