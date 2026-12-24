// Minute bars are ephemeral. Never append them to daily research or backtest data.
const Market = (() => {
  const snapshots = new Map(),
    pending = new Map(),
    due = new Map(),
    failed = new Set();
  const phases = {
    pre: "盘前",
    regular: "交易中",
    break: "午休",
    post: "盘后",
    closed: "已休市",
  };
  let intraday = true,
    workers = 0,
    news = null,
    newsAt = 0,
    newsBusy = false,
    holdAt = 0,
    fundBusy = false,
    holdError = false;
  let dailyDue = 0;
  // A tab may remain open across the close or overnight. Recheck after settlement.
  function checkClose() {
    if (busy || clock() < dailyDue) return;
    for (const s of new Set([state.selected, ...state.watch])) {
      const m = get(s),
        q = quotes[s];
      if (!m || q.csv || !m.sessionEnd) continue;
      const event = m.sessionEnd + 1200;
      if (
        (clock() >= event &&
          m.stamp >= m.sessionStart &&
          (q.demo || calc(s).date < m.date)) ||
        (fresh(s) && (!prior(s, m) || q.demo))
      ) {
        dailyDue = clock() + 900;
        refresh();
        return;
      }
    }
  }
  const clock = () => Math.floor(Date.now() / 1000);
  const get = (s) => (online && !quotes[s]?.csv ? snapshots.get(s) : null);
  const current = (s) => (intraday && get(s)?.rows.length >= 2 ? get(s) : null);
  const stale = (s, m) =>
    failed.has(s) ||
    (clock() - m.checked > 180 && !(m.phase === "closed" && due.get(s) > clock())) ||
    (["pre", "regular", "post"].includes(m.phase) && clock() - m.stamp > 120);
  const fresh = (s) => {
    const m = get(s);
    return m && !stale(s, m) && ["pre", "regular", "post"].includes(m.phase);
  };
  const time = (m) =>
    new Date(m.stamp * 1000).toLocaleTimeString("en-GB", {
      timeZone: m.zone,
      hour12: false,
    });
  function reading(s) {
    const m = get(s);
    if (!m) return null;
    const p = last(m.rows)[1],
      px = m.rows.map((x) => x[1]);
    return {
      p,
      px,
      change: ret(m.previous, p),
      rows: m.rows,
      date: m.date,
      previous: m.previous,
      unit: m.unit,
    };
  }
  function source(s) {
    const m = get(s);
    if (!m)
      return quotes[s].csv
        ? "导入日线"
        : (failed.has(s) ? "分时不可用 · " : "") +
            (quotes[s].demo ? "模拟日线" : "已收盘日线");
    return (
      phases[m.phase] +
      " · " +
      m.date +
      " " +
      time(m) +
      " " +
      m.zone +
      " · " +
      (failed.has(s)
        ? "更新失败，保留旧报价"
        : stale(s, m)
          ? "报价已延迟"
          : "Yahoo Finance，可能延迟")
    );
  }
  function bar(s) {
    if (!online || quotes[s].csv) return "";
    const m = get(s);
    return (
      '<div class="quote-status ' +
      (m && stale(s, m) ? "lag" : "") +
      '">' +
      esc(
        m
          ? source(s)
          : failed.has(s)
            ? "分钟行情暂不可用，仅显示日线"
            : "正在获取分钟行情…",
      ) +
      "</div>"
    );
  }
  function watchPrice(s) {
    const m = get(s),
      a = reading(s);
    return a
      ? "<strong>" +
          fmt(a.p, s.endsWith(".SS") ? 3 : 2) +
          '</strong><small class="' +
          tone(a.change) +
          '">' +
          pct(a.change) +
          '</small><small class="when">' +
          (stale(s, m) ? "延迟" : phases[m.phase]) +
          " " +
          time(m).slice(0, 5) +
          "</small>"
      : "";
  }
  function settings() {
    if (!online) return "";
    return (
      '<div class="market-settings"><label>交易时段报价检查 <select id="cadence">' +
      [15, 30, 60]
        .map(
          (x) =>
            '<option value="' +
            x +
            '" ' +
            (x === cadence() ? "selected" : "") +
            ">" +
            x +
            " 秒</option>",
        )
        .join("") +
      "</select></label><small>按交易所时间显示。休市或午休降低频率，离开页面暂停分钟检查。报价来自分钟接口，可能延迟。</small></div>"
    );
  }
  const cadence = () =>
    [15, 30, 60].includes(state.cadence) ? state.cadence : 15;
  async function load(path) {
    const r = await fetch(path, { signal: AbortSignal.timeout(17500) });
    if (!r.ok) throw Error("feed");
    return r.json();
  }
  async function read(s) {
    if (pending.has(s)) return pending.get(s);
    const started = clock();
    Desk.attempt(s, started);
    const task = load("/minute/" + s)
      .then((m) => {
        if (quotes[s]?.csv) return;
        if (
          !Array.isArray(m.rows) ||
          !m.rows.length ||
          !Number.isFinite(m.previous) ||
          m.previous <= 0 ||
          !Number.isFinite(m.stamp) ||
          !Number.isFinite(m.checked) ||
          m.stamp > clock() + 90 ||
          !Object.hasOwn(phases, m.phase) ||
          m.rows.some(
            (row, i) =>
              !Number.isFinite(row[1]) ||
              row[1] <= 0 ||
              !Number.isFinite(row[3]) ||
              (i && row[3] <= m.rows[i - 1][3]),
          ) ||
          m.stamp < (get(s)?.stamp || 0)
        )
          throw Error("old");
        time(m);
        snapshots.set(s, m);
        Desk.success(s, clock());
        failed.delete(s);
        due.set(
          s,
          Math.max(
            clock() + 1,
            started +
              (m.phase === "closed" &&
              !Policy.close(
                Policy.market(s),
                Policy.local(Policy.market(s), new Date()).slice(0, 10),
              )
                ? 900
                : ["closed", "break"].includes(m.phase)
                  ? 120
                  : cadence()),
          ),
        );
        return m;
      })
      .catch(() => {
        failed.add(s);
        due.set(s, clock() + 60);
      })
      .finally(() => pending.delete(s));
    pending.set(s, task);
    return task;
  }
  function prior(s, m, q = quotes[s]) {
    if (!Number.isFinite(m.previous) || m.previous <= 0) return null;
    if (!q || q.csv || q.demo || q.unit !== m.unit) return null;
    const rows = q.rows.filter((x) => x[0] < m.date);
    if (
      !rows.length ||
      !(last(rows)[1] > 0) ||
      Math.abs(ret(last(rows)[1], m.previous)) > 0.5
    )
      return null;
    return last(rows)[0];
  }
  // A volume burst compares completed consecutive minutes, never partial-day vs daily volume.
  function burst(m) {
    if (m.phase !== "regular") return null;
    const a = m.rows.filter((x) => x[3] >= m.sessionStart).slice(-26, -1);
    if (
      a.length !== 25 ||
      a.some((x, i) => !x[2] || (i && x[3] - a[i - 1][3] !== 60))
    )
      return null;
    return (
      mean(a.slice(-5).map((x) => x[2])) / mean(a.slice(0, 20).map((x) => x[2]))
    );
  }
  function signals(s) {
    const m = get(s);
    if (!fresh(s)) return [];
    const [limit, , volume] = state.rules[s] || [2, 2, 2],
      change = reading(s).change,
      ratio = burst(m),
      h = [];
    if (Math.abs(change) >= limit) h.push("较昨收 " + pct(change));
    if (ratio >= volume) h.push("近 5 分钟放量 " + fmt(ratio) + "×");
    return h;
  }
  function context(s) {
    const m = get(s);
    if (!fresh(s) || !prior(s, m)) return null;
    return {
      ...m,
      burst: burst(m),
      previousDate: prior(s, m),
      change: reading(s).change,
      triggers: signals(s),
      phaseText: phases[m.phase] + " " + time(m),
    };
  }
  function trigger(s) {
    const h = signals(s),
      m = get(s);
    if (!h.length || !state.watch.includes(s)) return;
    const ctx = context(s);
    if (ctx) Research.onMinute(s, ctx);
    const id = m.date + "-" + m.phase;
    if (
      state.notifications &&
      window.Notification?.permission === "granted" &&
      state.minuteSent?.[s] !== id
    ) {
      try {
        new Notification("MarketLens · " + s + " · " + phases[m.phase], {
          body: h.join(" · "),
          tag: "minute-" + s,
        });
        (state.minuteSent ??= {})[s] = id;
        save();
      } catch {}
    }
  }
  function paint() {
    const restore = rememberFocus();
    if (page === 0) {
      Desk.paint();
      const s = state.selected,
        hero = $(".hero");
      if (hero && (!hero.matches(":hover") || !$(".tip:not([hidden])"))) {
        hero.outerHTML = chartCard(s);
        drawChart();
      }
      document.querySelectorAll(".stocks .watch").forEach((b) => {
        b.outerHTML = watchRow(b.dataset.arg);
      });
      const head = $("header .muted");
      if (head && get(s))
        head.textContent = current(s)
          ? "分钟行情 · Yahoo Finance"
          : calc(s).date + " · " + (quotes[s].demo ? "模拟日线" : "已收盘日线");
      if ($("#headline")) $("#headline").innerHTML = headlines();
    }
    if (page === 1 || page === 4) {
      document
        .querySelectorAll("[data-minute]")
        .forEach((el) => (el.innerHTML = cell(el.dataset.minute, page === 4)));
    }
    if (page === 8 && $("#minuteInvest"))
      $("#minuteInvest").innerHTML = investButton(state.selected);
    restore();
  }
  function investButton(s) {
    return context(s) ? btn("intraday", "调查盘中", "link", s) : "";
  }
  function cell(s, alert) {
    const m = get(s);
    if (!m) return "<small>" + esc(source(s)) + "</small>";
    const prefix = alert
      ? esc(
          signals(s).join(" · ") ||
            (stale(s, m) ? "报价延迟，暂停触发" : "未触发"),
        )
      : watchPrice(s);
    return (
      prefix +
      "<br><small>" +
      esc(source(s)) +
      "</small>" +
      (alert ? " " + investButton(s) : "")
    );
  }
  async function pulse(force = false) {
    if (!online || (document.hidden && !force)) return;
    const symbols = [...new Set([state.selected, ...state.watch])].filter(
      (s) => !quotes[s]?.csv,
    );
    if (force) for (const s of symbols) due.delete(s);
    if (workers) return;
    const jobs = symbols.filter((s) => !(due.get(s) > clock()));
    if (!jobs.length) return;
    workers = 3;
    async function worker() {
      try {
        while (jobs.length) {
          const s = jobs.shift(),
            m = await read(s);
          if (m) trigger(s);
          if (s === state.selected) {
            paint();
            headlinesUpdate();
          }
        }
      } finally {
        workers--;
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    paint();
  }
  async function holdings() {
    if (!online || fundBusy || clock() < holdAt) return;
    fundBusy = true;
    holdError = false;
    const day = new Date().toISOString().slice(0, 10);
    await Promise.all(
      ["SPY", "XLK"].map(async (s) => {
        if (state.imports[s] || state.official?.[s]?.checkedDay === day) return;
        try {
          const f = await load("/fund/" + s);
          if (state.imports[s]) return;
          if (f.date < (state.official?.[s]?.date || ""))
            throw Error("old fund");
          f.checkedDay = day;
          funds[s] = (state.official ??= {})[s] = f;
          save();
        } catch {
          holdError = true;
        }
      }),
    );
    fundBusy = false;
    holdAt = clock() + (holdError ? 900 : 300);
    if (page === 2 || page === 6) {
      if (!document.activeElement.matches("input,select")) render();
    }
  }
  function fundSource(s) {
    return state.imports[s]
      ? "手动导入"
      : funds[s].issuer
        ? "State Street"
        : "模拟数据";
  }
  function fundNotice() {
    return holdError ? " · 发行方更新失败，已保留原数据" : "";
  }
  function headlines() {
    const s = state.selected;
    if (!online || !get(s) || !prior(s, get(s)) || quotes[s].csv) return "";
    return (
      '<div class="newsPanel"><div class="row"><h3>市场新闻 · ' +
      esc(s) +
      "</h3>" +
      investButton(s) +
      "</div>" +
      (news?.symbol === s
        ? "<small>" +
          esc(news.info) +
          "</small>" +
          news.items
            .map(
              (x) =>
                '<div class="entry"><a href="' +
                esc(x.url) +
                '" rel="noopener noreferrer" target="_blank">' +
                esc(x.title) +
                " ↗</a><br><small>" +
                esc(x.publisher + " · " + x.time) +
                "</small></div>",
            )
            .join("")
        : "<small>等待新闻检查</small>") +
      "</div>"
    );
  }
  async function headlinesUpdate() {
    const s = state.selected,
      m = get(s);
    if (
      !m ||
      newsBusy ||
      !prior(s, m) ||
      !((m.unit === "USD" && !s.includes(".")) || /\.(SS|SZ)$/.test(s))
    )
      return;
    if (news?.symbol === s && news.date === m.date && clock() < newsAt) return;
    newsBusy = true;
    try {
      const cutoff = Math.min(clock(), m.stamp);
      const r = await fetch("/news", {
        method: "POST",
        headers: { "X-MarketLens": "1", "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: s,
          previous: prior(s, m),
          date: m.date,
          cutoff,
          provider: m.unit === "USD" ? "yahoo" : "google",
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error();
      const items = (await r.json()).slice(0, 3);
      news = {
        symbol: s,
        date: m.date,
        items,
        info:
          (items.length ? "标题线索" : "暂无匹配标题") +
          " · 截至 " +
          m.date +
          " " +
          time(m) +
          " · 5 分钟检查一次",
      };
    } catch {
      news = {
        symbol: s,
        date: m.date,
        items: news?.symbol === s && news.date === m.date ? news.items : [],
        info: "网络检索失败，稍后重试",
      };
    } finally {
      newsBusy = false;
      newsAt = clock() + 300;
      if ($("#headline")) $("#headline").innerHTML = headlines();
    }
  }
  function afterDaily() {
    dailyDue = Math.max(dailyDue, clock() + 60);
    if (!online) return;
    for (const s of state.watch) trigger(s);
    paint();
    headlinesUpdate();
  }
  function dailyLabel(s) {
    const m = get(s);
    if (!m) return "";
    return "日线截至 " + calc(s).date + (quotes[s].demo ? " · 模拟数据" : "");
  }
  function start() {
    if (!online) return;
    refresh();
    pulse(true);
    holdings();
    setInterval(() => {
      if (!document.hidden) {
        pulse();
        checkClose();
        holdings();
        headlinesUpdate();
      }
    }, 3000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        pulse(true);
        holdings();
      }
    });
  }
  return {
    get,
    prior,
    health(s) {
      const m = get(s);
      const label = quotes[s].csv
        ? "CSV"
        : !online
          ? "离线"
          : failed.has(s)
            ? "更新失败"
            : !m
              ? "等待分时"
              : stale(s, m)
                ? "报价陈旧"
                : phases[m.phase];
      return {
        label,
        due: due.get(s),
        pending: pending.has(s),
        warn: failed.has(s) || !!(m && stale(s, m)),
      };
    },
    current,
    dailyLabel,
    reading,
    source,
    bar,
    cell,
    settings,
    context,
    watchPrice,
    investButton,
    headlines,
    afterDaily,
    paint,
    start,
    pulse,
    fundNotice,
    fundSource,
    setMode(value) {
      intraday = value;
    },
    hasMinute: (s) => get(s)?.rows.length >= 2,
  };
})();
