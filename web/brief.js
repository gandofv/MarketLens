const Brief = (() => {
  const storage = "marketlens-briefs",
    modes = { week: "周报", current: "本周至今", day: "日报" },
    benchmarks = ["QQQ", "SPY", "510300.SS"];
  let mode = "week",
    offset = 0,
    book = [],
    showing = null,
    current,
    pending = false,
    status = "",
    answer = null;
  try {
    const a = JSON.parse(localStorage.getItem(storage));
    if (Array.isArray(a)) book = a;
  } catch {}
  const dateOf = (d) => d.toISOString().slice(0, 10);
  const shift = (day, n) => dateOf(new Date(Date.parse(day) + 86400000 * n));
  const monday = (day) => shift(day, -((new Date(day).getUTCDay() + 6) % 7));
  const action = (arg, label, cls = "flat") => btn("brief", label, cls, arg);
  function windowFor(day, kind, back, closed, settled = null) {
    if (kind === "day") return [day, day];
    let start = monday(day);
    if (kind === "current")
      return [start, day > shift(start, 4) ? shift(start, 4) : day];
    if (!(
      settled ??
      (day > shift(start, 4) || (day === shift(start, 4) && closed))
    ))
      start = shift(start, -7);
    start = shift(start, -7 * back);
    return [start, shift(start, 4)];
  }
  function measure(rows, start, end, daily, region = null) {
    const past = rows.filter((r) => r[0] < start),
      base = last(past);
    const points = rows.filter((r) => r[0] >= start && r[0] <= end);
    if (
      !points.length ||
      !base ||
      (base[0] < shift(start, -7) &&
        (!region || base[0] !== Policy.lastOpen(region, shift(start, -1))))
    )
      return null;
    const final = last(points);
    let peak = base[1],
      draw = 0;
    for (const [, price] of points) {
      peak = Math.max(peak, price);
      draw = Math.min(draw, ret(peak, price));
    }
    const previous = daily
      ? past.at(-2)
      : last(past.filter((r) => r[0] < shift(start, -7)));
    const history = past.slice(-20).map((x) => x[2]);
    const volumeRatio =
      history.length === 20 && history.every((v) => v > 0) && final[2] > 0
        ? final[2] / mean(history)
        : 0;
    return {
      volumeRatio,
      from: base[0],
      to: final[0],
      price: final[1],
      change: ret(base[1], final[1]),
      draw,
      prior:
        previous && previous[0] >= shift(start, -14)
          ? ret(previous[1], base[1])
          : null,
    };
  }
  function build(modeOverride, back) {
    const period = modeOverride || mode,
      distance = back ?? offset;
    const symbols = [...new Set([...benchmarks, ...state.watch])];
    const demo = symbols.every((s) => quotes[s].demo);
    const now = new Date();
    const today = Policy.local("US", now).slice(0, 10);
    const dates = [
      ...new Set(
        symbols.flatMap((s) =>
          quotes[s].demo !== true || demo
            ? quotes[s].rows.map((r) => r[0])
            : [],
        ),
      ),
    ]
      .filter((d) => d <= today)
      .sort();
    const day =
      period === "day" ? dates.at(-1 - distance) : demo ? last(dates) : today;
    if (!day) return null;
    const markets = [
      ...new Set(symbols.filter((s) => !quotes[s].demo).map(Policy.market)),
    ];
    const [start, end] = windowFor(
      day,
      period,
      distance,
      true,
      demo || period !== "week"
        ? null
        : Policy.settled(shift(monday(day), 4), markets, now),
    );
    const rows = [],
      missing = [];
    for (const s of symbols) {
      const q = quotes[s],
        value = measure(
          q.rows,
          start,
          end,
          period === "day",
          q.demo || q.csv ? null : Policy.market(s),
        );
      const region = Policy.market(s);
      const partialWeek =
        period === "week" &&
        !q.demo &&
        !q.csv &&
        value &&
        (value.to !== Policy.lastOpen(region, end) ||
          value.from !== Policy.lastOpen(region, shift(start, -1)));
      if (!value || partialWeek || (q.demo && !demo)) {
        missing.push(s);
        continue;
      }
      rows.push({
        s,
        ...value,
        watch: state.watch.includes(s),
        source: q.demo ? "模拟" : q.csv ? "CSV" : "Yahoo Finance",
      });
    }
    rows.sort((a, b) => b.change - a.change);
    const reports = Research.reports()
      .filter(
        (r) =>
          rows.some(
            (x) =>
              x.s === r.s && x.source === "Yahoo Finance" && x.to >= r.date,
          ) &&
          r.date >= start &&
          r.date <= end,
      )
      .map((r) => ({
        s: r.s,
        date: r.date,
        key: r.key,
        excerpt: r.items[0]?.excerpt,
        title: r.items[0]?.title || "暂无新闻标题",
      }));
    return {
      mode: period,
      start,
      end,
      rows,
      missing,
      reports,
      demo,
      day,
      id: [period, start, end, demo ? "demo" : "real"].join("-"),
    };
  }
  function overviewText(r) {
    const list = r.rows.filter((x) => x.watch),
      up = list.filter((x) => x.change > 0).length,
      down = list.filter((x) => x.change < 0).length;
    return {
      list,
      up,
      down,
      flat: list.length - up - down,
      title: list.length
        ? "自选中，" +
          up +
          " 只上涨，" +
          down +
          " 只下跌" +
          (list.length > up + down
            ? "，" + (list.length - up - down) + " 只持平"
            : "")
        : "暂无可比较的自选行情",
    };
  }
  const label = (r) =>
    (r.demo ? "模拟 · " : "") +
    modes[r.mode] +
    " · " +
    r.start +
    (r.end === r.start ? "" : " 至 " + r.end);
  const caveat =
    "按本币收盘价计算，未计分红再投资。以区间前最后可用收盘为基准。日期提前可能是休市或数据缺失，请核对起止日。";
  function summary() {
    const r = build("day", 0);
    if (!r) return "暂无日线";
    const saved = book.find(
      (x) =>
        x.mode === "day" &&
        x.ai &&
        x.end === r.end &&
        x.demo === r.demo &&
        JSON.stringify(x.rows) === JSON.stringify(r.rows),
    );
    return (
      (r.demo ? "模拟 · " : "") +
      r.end +
      " · " +
      (saved
        ? "已存 AI 摘要 · " + saved.ai.summary.slice(0, 75)
        : overviewText(r).title)
    );
  }
  function review(r) {
    if (!r.rows.length) return [];
    const lines = [],
      list = r.rows.filter((x) => x.watch);
    const q = r.rows.find((x) => x.s === "QQQ"),
      sp = r.rows.find((x) => x.s === "SPY");
    if (
      q &&
      sp &&
      q.from === sp.from &&
      q.to === sp.to &&
      q.source === sp.source
    )
      lines.push(
        "同期比较 · QQQ 相对 SPY " + fmt(q.change - sp.change) + " 个百分点。",
      );
    if (list.length) {
      const worst = list.reduce((a, b) => (a.draw <= b.draw ? a : b));
      lines.push(
        "风险观察 · " +
          (worst.draw < 0
            ? worst.s + " 的区间最大回撤最深，为 " + pct(worst.draw) + "。"
            : "有效自选未出现收盘回撤。"),
      );
      const flip = list.filter(
        (x) => x.prior != null && x.prior * x.change < 0,
      );
      if (flip.length)
        lines.push(
          "涨跌方向反转 · " +
            flip
              .slice(0, 4)
              .map((x) => x.s + " " + pct(x.prior) + " → " + pct(x.change))
              .join("，") +
            "。",
        );
      if (worst.draw < 0)
        lines.push(
          "下期跟踪 · 核对 " + worst.s + " 是否收复区间高点，并对照同期调查。",
        );
    }
    return lines;
  }
  function markdown(r) {
    return [
      "# MarketLens · " + label(r),
      overviewText(r).title,
      ...review(r),
      caveat,
      "| 标的 | 基准日 | 截止日 | 收盘 | 涨跌 | 最大回撤 | 来源 |",
      "|---|---|---|---|---|---|---|",
      ...r.rows.map(
        (x) =>
          "| " +
          [
            x.s,
            x.from,
            x.to,
            x.price,
            pct(x.change),
            pct(x.draw),
            x.source,
          ].join(" | ") +
          " |",
      ),
      "",
      r.missing.length ? "未纳入 " + r.missing.join("、") : "",
      ...r.reports.map((x) => x.date + " " + x.s + " · " + x.title),
      r.ai
        ? "本地 AI 草稿 · " + r.ai.summary + "（" + r.ai.refs.join("、") + "）"
        : "",
      r.note ? "复盘笔记 · " + r.note : "",
    ].join("\n");
  }
  function view() {
    const r = (current = showing || build());
    if (!r)
      return (
        '<div class="card">没有更早的日线。' +
        action("latest", "返回最新") +
        "</div>"
      );
    const { list, up, down, flat, title } = overviewText(r);
    const early = r.rows.filter((x) =>
      x.source === "Yahoo Finance"
        ? x.to !== Policy.lastOpen(Policy.market(x.s), r.end) ||
          x.from !== Policy.lastOpen(Policy.market(x.s), shift(r.start, -1))
        : x.to !== r.end,
    );
    const ai = showing
      ? r.ai
      : answer?.signature === JSON.stringify(r)
        ? answer
        : null;
    const high = list[0],
      low = last(list);
    return `<div class="digest">
  <div class="card lead"><div class="row"><div class="tabs">${Object.keys(modes)
    .map((k) => action(k, modes[k], !showing && k === mode ? "on" : ""))
    .join("")}</div>
  <div>${showing ? action("latest", "退出归档", "link") : mode === "current" ? "" : action("prev", "上一期") + " " + (offset ? action("next", "下一期") : "")}</div></div>
  <div><p class="muted">${showing ? "已归档 · " : ""}${esc(label(r))}</p><h2>${esc(title)}</h2></div>
  ${
    list.length
      ? `<div class="strip" aria-hidden="true">${[
          [up, "#139965"],
          [flat, "#adb5bd"],
          [down, "#df5056"],
        ]
          .filter((x) => x[0])
          .map(
            ([n, c]) =>
              '<span style="flex:' + n + ";background:" + c + '"></span>',
          )
          .join("")}</div>
  <div class="briefActions"><span>最高　${esc(high.s)} ${tag(high.change)}</span> ${list.length > 1 ? "<span>最低　" + esc(low.s) + " " + tag(low.change) + "</span>" : ""}</div>`
      : ""
  }
  <div class="briefActions">${!showing && r.rows.length ? action("save", "保存复盘", "primary") : ""}${action("download", "导出 Markdown")}${showing ? action("delete", "删除归档") : ""}</div></div>
  ${r.rows.length ? '<div class="card"><div class="row"><h2>本期观察</h2>' + (online ? action("memo", "存入研究记忆", "link") : "") + "</div><p>" + esc(review(r).join("\n")) + "</p><small>按现有收盘数据计算，反转对比上一交易日或上一周。本周至今与上周完整区间比较。</small></div>" : ""}
  <div class="card"><h2>基准 ETF 与自选</h2>
  ${
    r.rows.length
      ? table(
          [
            "标的 / 来源",
            "收盘",
            "涨跌幅",
            "上期",
            "最大回撤",
            "基准日 → 截止日",
          ],
          r.rows.map((x) => [
            "<b>" +
              esc(x.s) +
              "</b><small>" +
              esc(x.source) +
              (benchmarks.includes(x.s) ? " · 基准" : "") +
              "</small>",
            fmt(x.price, 3),
            tag(x.change),
            x.prior == null ? "—" : tag(x.prior),
            pct(x.draw),
            esc(x.from + " → " + x.to),
          ]),
        )
      : "该区间没有足够的收盘记录。"
  }
  <p class="muted">${caveat}${early.length ? "\n日期需核对 · " + esc(early.map((x) => x.s).join("、")) : ""}${r.missing.length ? "\n未纳入（缺少有效数据或混入模拟行情） · " + esc(r.missing.join("、")) : ""}</p></div>
  <div class="columns"><div class="card"><div class="row"><h2>本地 AI 复盘</h2>${online && !showing && !pending && r.rows.length ? action("plan", "开始分析", "link") : ""}</div>
  ${ai ? "<p>" + esc(ai.summary) + "</p><small>AI 草稿 · " + esc(ai.refs.join("、")) + " · " + esc(ai.trace.join(" → ")) + "</small>" : '<p class="muted">' + esc(showing ? "未保存 AI 解读" : pending ? status : online ? status || "按需调用 Ollama，优先覆盖基准、涨跌两端、深回撤与放量标的。模型可查上期表现、回撤、调查标题和已保存的笔记。" : "启动本地服务并运行 Ollama 后可用。") + "</p>"}
  ${r.rows.length ? "<small>有效标的 " + r.rows.length + " · AI 样本上限 " + Math.min(20, r.rows.length) + " · 未纳入 " + r.missing.length + "</small>" : ""}
  ${r.note ? "<p>复盘笔记\n" + esc(r.note) + "</p>" : ""}</div>
  <div class="card"><h2>同期调查线索</h2>${r.reports.map((x) => action("report:" + x.key, esc(x.date + " · " + x.s + "　" + x.title), "link")).join("") || '<p class="muted">本期没有已保存的调查。可从「调查」页发起异动分析。</p>'}</div></div>
  <div class="card"><h2>复盘档案</h2><div class="archive">${book.map((x, i) => action("open:" + i, esc(label(x)) + "　›", "alertline")).join("") || "保存后可在此回看当时的数据和笔记。"}</div><small>仅保存在当前浏览器，最多保留 52 份。同一期再次保存会更新快照。</small></div></div>`;
  }
  async function run(r, ask) {
    const rows = Policy.sample(r.rows, state.selected),
      trace = [],
      evidence = {};
    const select = (field) =>
      rows.map((x) => [x.s, x[field] == null ? null : pct(x[field])]);
    const tools = {
      history: () => select("prior"),
      risk: () => select("draw"),
      news: () =>
        r.reports
          .filter((x) => rows.some((y) => y.s === x.s))
          .slice(0, 4)
          .map((x) => [
            x.date,
            x.s,
            x.title.slice(0, 130) + (x.excerpt ? " · " + x.excerpt : ""),
          ]),
      memory: () =>
        !Desk.enabled()
          ? []
          : [
              ...Desk.recall(
                rows.map((x) => x.s),
                shift(r.start, -1),
                r.demo,
              ).map((n) => [n.day, n.symbol + " " + n.note.slice(0, 180)]),
              ...book
                .filter(
                  (x) =>
                    x.demo === r.demo &&
                    x.end < r.start &&
                    x.note &&
                    x.rows.some((y) => rows.some((z) => z.s === y.s)),
                )
                .sort((a, b) => b.end.localeCompare(a.end))
                .slice(0, 3)
                .map((x) => [x.end, x.note.slice(0, 180)]),
            ].slice(0, 3),
    };
    const names = {
      history: "上期表现",
      risk: "区间回撤",
      news: "调查标题",
      memory: "历史笔记",
    };
    for (let step = 0; step < 5; step++) {
      const available = Object.keys(tools).filter(
        (t) => !Object.hasOwn(evidence, t),
      );
      const a = await ask({
        goal: label(r) + " 复盘，分析区间涨跌与风险",
        coverage: {
          valid: r.rows.length,
          missing: r.missing.length,
          sampled: rows.length,
          watch: overviewText(r).title,
        },
        returns: rows.map((x) => [x.s, x.from, x.to, pct(x.change)]),
        available,
        evidence,
      });
      if (
        a.tool === "finish" &&
        typeof a.summary === "string" &&
        a.summary.trim() &&
        Array.isArray(a.refs) &&
        a.refs.length &&
        a.refs.every((s) => rows.some((x) => x.s === s)) &&
        Policy.supported(
          a.summary,
          rows
            .filter((x) => a.refs.includes(x.s))
            .map((x) =>
              [
                x.s,
                pct(x.change),
                evidence.history && x.prior != null ? pct(x.prior) : "",
                evidence.risk ? pct(x.draw) : "",
                ...(evidence.news || [])
                  .filter((t) => t[1] === x.s)
                  .map((t) => t[2]),
              ].join(" "),
            ),
        )
      )
        return {
          summary: a.summary.slice(0, 600),
          refs: a.refs.slice(0, 20),
          trace: [...trace, "生成复盘"],
        };
      if (!available.includes(a.tool)) throw Error("无效的工具或引用");
      evidence[a.tool] = tools[a.tool]();
      trace.push(names[a.tool]);
      status = "已查询 · " + trace.join(" → ");
      if (page === 9) render();
    }
    throw Error("已达到执行上限");
  }
  function readBook() {
    const rows = JSON.parse(localStorage.getItem(storage) ?? "[]");
    if (!Array.isArray(rows)) throw Error("归档格式异常，已停止写入");
    return rows;
  }
  // Serialize read/merge/write across tabs, including deletes.
  function editBook(change) {
    const commit = () => {
      const next = change(readBook());
      localStorage.setItem(storage, JSON.stringify(next));
      book = next;
    };
    return navigator.locks
      ? navigator.locks.request(storage, commit)
      : commit();
  }
  function download(snapshot) {
    const a = document.createElement("a");
    a.download = "MarketLens-" + snapshot.id + ".md";
    a.href = URL.createObjectURL(
      new Blob([markdown(snapshot)], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function handle(s) {
    const r = current;
    if (s === "memo")
      return Desk.editor({
        symbol: r.rows.find((x) => x.s === state.selected)?.s || r.rows[0].s,
        day: r.end,
        demo: r.demo,
        note: r.note || review(r).join("\n"),
      });
    if (s === "download") return download(withAnswer(r));
    if (s === "save") {
      let rows;
      try {
        rows = readBook();
      } catch {
        return toast("无法读取归档，已停止写入");
      }
      const old = rows.find((x) => x.id === r.id);
      const victim = !old && rows.length >= 52 ? last(rows) : null;
      const warning = victim
        ? '<p class="down">归档已满。将移除 ' +
          esc(label(victim)) +
          (victim.note ? "（含笔记）" : "（无笔记）") +
          '。<a href="#" id="exportOld">先导出该期 Markdown</a></p>' +
          '<label><input type="checkbox" required> 确认移除该期并保存</label>'
        : "";
      form(
        "保存复盘",
        warning +
          '<label>可选笔记 · 本地 AI 可回顾此前的笔记<textarea name="note" maxlength="600">' +
          esc(old?.note || "") +
          "</textarea></label>",
        ({ note }) =>
          editBook((latest) => {
            const entry = latest.find((x) => x.id === r.id);
            const drop = !entry && latest.length >= 52 ? last(latest) : null;
            if (!same(entry, old) || !same(drop, victim))
              throw Error(
                "其他标签页已更改归档。请复制当前草稿，关闭后重新打开保存窗口核对。",
              );
            return [
              { ...withAnswer(r), note },
              ...latest.filter((x) => x.id !== r.id && x !== drop),
            ];
          }),
        old ? "更新本期快照" : "保存",
      );
      if (victim)
        $("#exportOld").onclick = (event) => {
          event.preventDefault();
          download(victim);
        };
      return;
    }
    if (s === "delete") {
      const target = showing;
      if (!confirm("删除这份简报和笔记？")) return;
      try {
        await editBook((latest) => {
          if (
            !same(
              latest.find((x) => x.id === target.id),
              target,
            )
          )
            throw Error("归档已变更，请刷新后核对");
          return latest.filter((x) => x.id !== target.id);
        });
      } catch (error) {
        return toast(error.message);
      }
    }
    if (s === "plan") {
      if (pending) return;
      pending = true;
      status = "正在规划分析步骤…";
      answer = null;
      render();
      try {
        const result = await run(r, async (data) => {
          const res = await fetch("/plan", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-MarketLens": "1",
            },
            body: JSON.stringify(data),
            signal: AbortSignal.timeout(65000),
          });
          if (!res.ok) throw Error();
          return res.json();
        });
        answer = { ...result, signature: JSON.stringify(r) };
        status = "";
      } catch {
        status = "模型不可用或输出校验失败。请检查 Ollama，行情统计仍可使用。";
      } finally {
        pending = false;
        if (page === 9) render();
      }
      return;
    }
    if (s.startsWith("report:")) {
      if (!Research.reports().some((x) => x.key === s.slice(7)))
        return toast("原调查已移出最近记录");
      page = 8;
      Research.handle("openReport", s.slice(7));
      render();
      window.scrollTo(0, 0);
      return;
    }
    showing = s.startsWith("open:") ? book[+s.slice(5)] : null;
    if (Object.hasOwn(modes, s)) {
      mode = s;
      offset = 0;
    }
    if (s === "prev") offset++;
    if (s === "next") offset = Math.max(0, offset - 1);
    if (s === "latest") offset = 0;
    render();
    window.scrollTo(0, 0);
  }
  function withAnswer(r) {
    if (answer?.signature !== JSON.stringify(r)) return r;
    const { summary, refs, trace } = answer;
    return { ...r, ai: { summary, refs, trace } };
  }
  return { summary, view, handle, measure, windowFor, run, build };
})();
