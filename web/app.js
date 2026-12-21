"use strict";
const $ = (q) => document.querySelector(q),
  online = location.origin === "http://127.0.0.1:8765",
  key = "marketlens-v1";
let state = {
  watch: ["QQQ", "SPY", "NVDA", "AAPL", "MSFT", "510300.SS"],
  selected: "QQQ",
  range: 63,
  custom: {},
  imports: {},
  rules: {},
  notes: [],
  pair: ["SPY", "XLK", 60],
  interval: 0,
  notifications: false,
  sent: {},
};
try {
  Object.assign(state, JSON.parse(localStorage.getItem(key) || "{}"));
} catch {}
const quotes = { ...seed.quotes, ...state.custom },
  funds = { ...seed.funds, ...state.official, ...state.imports };
for (const f of Object.values(funds)) delete f.weights["-"];
let page = 0,
  busy = false,
  timer,
  notice,
  windowSize = 20;
const paths = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M3 5h18v14H3z M6 14l4-4 3 3 5-5",
  "M12 3v9h9A9 9 0 1 1 12 3M16 3v5h5a7 7 0 0 0-5-5",
  "M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v5l3 2",
  "M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4",
  "M5 3h14v18H5z M9 8h6M9 12h4M3 7h3M3 16h3",
  "M3 6q9-7 18 0v12q-9 7-18 0zM3 6q9 7 18 0M3 12q9 7 18 0",
  "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  "M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6",
  "M5 12h14M12 5v14",
  "M6 6l12 12M6 18L18 6",
  "M5 12h14m-6-6 6 6-6 6",
  "M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z",
];
const icon = (i) =>
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[i] +
  '"/></svg>';
const names = [
  "市场总览",
  "我的自选",
  "ETF 穿透",
  "历史相似行情",
  "异常提醒",
  "投资日记",
  "数据管理",
  "定投回测",
  "异动调查",
  "市场简报",
];
const companyAliases = {
  MU: ["Micron Technology", "Micron", "Micron Technology Inc", "美光", "美光科技"],
  AAPL: ["Apple"], NVDA: ["Nvidia"], MSFT: ["Microsoft"], TSLA: ["Tesla"],
  GOOGL: ["Google", "Alphabet"], AMZN: ["Amazon"],
};
const labels = {
  MU: ["美光科技", "#1769bc", "M"],
  QQQ: ["纳斯达克 100 ETF", "#2761df", "Q"],
  SPY: ["标普 500 ETF", "#252d48", "S"],
  "510300.SS": ["沪深 300 ETF", "#dc544e", "沪"],
  NVDA: ["英伟达", "#70ad20", "N"],
  AAPL: ["苹果", "#222637", "A"],
  MSFT: ["微软", "#1689cc", "M"],
  TSLA: ["特斯拉", "#de3343", "T"],
  GOOGL: ["谷歌", "#367af3", "G"],
  AMZN: ["亚马逊", "#ee9118", "a"],
  META: ["Meta", "#2275ef", "∞"],
  VOO: ["标普 500 ETF", "#ae2644", "V"],
  XLK: ["科技精选 ETF", "#7452bd", "X"],
};
const esc = (s) =>
    String(s).replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";"),
  fmt = (n, d = 2) =>
    Number(n).toLocaleString("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }),
  pct = (n) => (n > 0 ? "+" : "") + fmt(n) + "%",
  tone = (n) => (n >= 0 ? "up" : "down"),
  tag = (n) => '<span class="tag ' + tone(n) + '">' + pct(n) + "</span>",
  mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
  dev = (a) => Math.sqrt(mean(a.map((n) => (n - mean(a)) ** 2))),
  ret = (a, b) => (b / a - 1) * 100,
  last = (a) => a.at(-1),
  sum = (a) => a.reduce((x, y) => x + y, 0),
  valid = (s) => /^[A-Z0-9][A-Z0-9.\-]{0,17}$/.test(s);
const btn = (action, label, cls = "flat", arg = "") =>
    '<button type="button" class="' +
    cls +
    '" data-action="' +
    action +
    '" data-arg="' +
    esc(arg) +
    '">' +
    label +
    "</button>",
  opt = (list, v) =>
    list
      .map(
        (x) => "<option " + (x === v ? "selected" : "") + ">" + x + "</option>",
      )
      .join("");
function badge(s) {
  const marks = {
    QQQ: '<path fill="#087aee" d="M3 24 10 6h6L9 24zm10 0 7-18h6l-7 18z"/><path d="m11 6 8 18h-5L6 6z" fill="#58baff"/>',
    SPY: '<path fill="#213a6c" d="M3 9 15 3l12 6v2H3zM5 13h4v10H5zm8 0h4v10h-4zm8 0h4v10h-4zM3 25h24v2H3z"/>',
    NVDA: '<path fill="#73aa00" fill-rule="evenodd" d="M12 4h17v22H12v-4Q5 21 1 15 6 8 12 8zm0 6Q7 10 4 15q3 4 8 5v-3l-3-2 3-2v-2q-4 0-6 4 2 3 6 4zm0-2v2q6-1 10 5-4 5-10 5v2q9 1 15-6l-3-1 2-2q-6-6-14-5zm0 5v4l3 1 4-3q-3-4-7-4z"/>',
    MSFT: ["#f45022", "#7fba00", "#00a4ef", "#ffb900"]
      .map(
        (c, i) =>
          '<rect x="' +
          (4 + (i % 2) * 12) +
          '" y="' +
          (4 + Math.floor(i / 2) * 12) +
          '" width="10.8" height="10.8" fill="' +
          c +
          '"/>',
      )
      .join(""),
    AAPL: '<path d="M20 2q0 5-5 6 0-5 5-6M24 11q-5 4 1 10-3 7-6 6l-4-1-4 1C5 27 0 9 10 9l5 1q6-3 9 1" fill="#1d1d1f"/>',
    "510300.SS":
      '<path fill="#eb4740" d="m3 23 9-17h6L9 23zm10 0 7-13 7 13h-6l-1-3-2 3z"/>',
  };
  if (marks[s])
    return (
      '<span class="badge mark"><svg viewBox="0 0 30 30" aria-hidden="true">' +
      marks[s] +
      "</svg></span>"
    );

  const [, color, c] = labels[s] || ["", "#5963b6", s[0]];
  return (
    '<span class="badge" style="background:' + color + '">' + c + "</span>"
  );
}
function id(s, minute = false) {
  return (
    '<div class="identity">' +
    badge(s) +
    "<div>" +
    s.replace(".SS", "") +
    "<small>" +
    esc(labels[s]?.[0] || quotes[s]?.name || "") +
    (!minute && quotes[s]?.demo ? " · 模拟" : "") +
    "</small></div></div>"
  );
}
function toast(t) {
  clearTimeout(notice);
  $("#toast").textContent = t;
  notice = setTimeout(() => ($("#toast").textContent = ""), 4000);
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    toast("浏览器存储不可用或已满，本次修改仅在当前页面有效");
  }
}
function calc(s) {
  const rows = quotes[s].rows,
    px = rows.map((r) => r[1]),
    p = last(px),
    v = last(rows)[2],
    change = ret(px.at(-2), p);
  const hist = px
      .slice(-62, -1)
      .map((n, i, a) => (i ? ret(a[i - 1], n) : 0))
      .slice(1),
    vol = rows.slice(-21, -1).map((r) => r[2]);
  const z =
    hist.length === 60 && dev(hist) > 0
      ? (change - mean(hist)) / dev(hist)
      : null;
  const ratio =
    vol.length === 20 && vol.every((x) => x > 0) && v > 0
      ? v / mean(vol)
      : null;
  return {
    s,
    rows,
    px,
    p,
    change,
    z,
    ratio,
    date: last(rows)[0],
    draw: ret(Math.max(...px.slice(-60)), p),
  };
}
function hits(s) {
  const a = calc(s),
    [move, z, vol, dd] = state.rules[s] || [2, 2, 2, 10],
    h = [];
  if (Math.abs(a.change) >= move) h.push("单日涨跌幅 " + pct(a.change));
  if (a.z != null && Math.abs(a.z) >= z) h.push("波动偏离 " + fmt(a.z) + "σ");
  if (a.ratio >= vol) h.push("成交量 " + fmt(a.ratio) + " 倍");
  if (a.draw <= -dd) h.push("距近期高点 " + pct(a.draw));
  return h;
}
function line(px, w, h, pad = 0) {
  const min = Math.min(...px),
    max = Math.max(...px),
    span = max - min || 1;
  return px.map((p, i) => [
    pad + (i * (w - 2 * pad)) / (px.length - 1),
    max === min ? h / 2 : pad + ((max - p) * (h - 2 * pad)) / span,
  ]);
}
let uid = 0;
function area(points, w, h, color, stroke = 2) {
  const d = "M" + points.map((x) => x.join(",")).join(" L"),
    k = "g" + uid++;
  return `<defs><linearGradient id="${k}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".23"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs><path d="${d} L${w},${h} L0,${h}Z" fill="url(#${k})"/><path d="${d}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-width="${stroke}" vector-effect="non-scaling-stroke"/>`;
}
function spark(a) {
  return (
    '<svg class="spark" viewBox="0 0 130 45" preserveAspectRatio="none">' +
    area(
      line(a.px.slice(-28), 130, 39, 2),
      130,
      45,
      a.change >= 0 ? "#19a469" : "#ff4a55",
      1.7,
    ) +
    "</svg>"
  );
}
function watchRow(s, act = "select") {
  const live = Market.reading(s);
  if (live)
    return btn(
      act,
      id(s, true) +
        spark(live.px.length >= 2 ? live : { ...live, px: [live.p, live.p] }) +
        "<div>" +
        Market.watchPrice(s) +
        "</div>",
      "watch",
      s,
    );
  const a = calc(s);
  return btn(
    act,
    id(s) +
      spark(a) +
      "<div><strong>" +
      fmt(a.p, s.endsWith(".SS") ? 3 : 2) +
      '</strong><small class="' +
      tone(a.change) +
      '">' +
      pct(a.change) +
      "</small></div>",
    "watch " + (s === state.selected ? "active" : ""),
    s,
  );
}
const metric = (k, v) => "<div><small>" + k + "</small><b>" + v + "</b></div>";
function chartCard(s) {
  const m = Market.current(s);
  let a = m ? Market.reading(s) : calc(s),
    rows = m ? a.rows : a.rows.slice(-state.range),
    px = rows.map((r) => r[1]);
  const diff = a.p - (m ? a.previous : a.px.at(-2)),
    decimals = s.endsWith(".SS") ? 3 : 2;
  return `<div class="card hero">
    <div class="row wrap chart-head">
    ${btn("search", id(s, !!m) + '<span class="chev">⌄</span>', "ticker")}
    <div class="tabs">${Market.hasMinute(s) ? btn("range", "分时", m ? "on" : "", 0) : ""}${[21, 63, 126, 252, 504].map((x, i) => btn("range", ["1 个月", "3 个月", "6 个月", "1 年", "2 年"][i], !m && x === state.range ? "on" : "", x)).join("")}</div></div>
    <div class="stats"><b class="price">${fmt(a.p, decimals)}</b><small>${esc(m ? m.unit : quotes[s].unit)}</small>
    <span class="${tone(diff)}">${diff > 0 ? "+" : ""}${fmt(diff, decimals)}（${pct(a.change)}）</span><small>${m ? "较昨收" : "单日"}</small></div>
    ${m || !Market.get(s) ? Market.bar(s) : '<div class="quote-status">' + Market.dailyLabel(s) + "</div>"}
    <div class="chart"></div>
    <div class="metrics">${metric("区间涨跌", '<span class="' + tone(ret(px[0], a.p)) + '">' + pct(ret(px[0], a.p)) + "</span>") + metric(m ? "分钟最高" : "最高收盘", fmt(Math.max(...px), decimals)) + metric(m ? "分钟最低" : "最低收盘", fmt(Math.min(...px), decimals)) + (m ? metric("昨收", fmt(m.previous, decimals)) : metric("20 日量比", a.ratio ? fmt(a.ratio) + "×" : "—"))}</div></div>`;
}
function drawChart() {
  const box = $(".chart");
  if (!box) return;
  const minute = Market.current(state.selected),
    rows = minute?.rows || quotes[state.selected].rows.slice(-state.range),
    px = rows.map((r) => r[1]),
    w = box.clientWidth - 59,
    h = box.clientHeight - 76,
    min = Math.min(...px),
    max = Math.max(...px),
    vmax = Math.max(1, ...rows.map((r) => r[2])),
    pts = line(px, w, h, 0);
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    let y = (h * i) / 4;
    svg +=
      '<path d="M0 ' +
      y +
      "H" +
      w +
      '" stroke="#e8e8ed" stroke-dasharray="4 4"/><text x="' +
      (w + 9) +
      '" y="' +
      (y + 4) +
      '">' +
      fmt(max - ((max - min) * i) / 4, max < 10 ? 3 : 2) +
      "</text>";
  }
  svg += area(pts, w, h, "#007aff", 2.35);
  rows.forEach(([d, p, v], i) => {
    let z = (31 * v) / vmax;
    svg +=
      '<rect x="' +
      pts[i][0] +
      '" y="' +
      (h + 43 - z) +
      '" width="' +
      Math.max(0.55, (w / rows.length) * 0.65) +
      '" height="' +
      z +
      '" fill="' +
      (p >= px[i - 1] ? "#afd4ff" : "#d1ddea") +
      '"/>';
  });
  const ticks = Math.min(rows.length, w < 400 ? 4 : 6);
  for (let i = 0; i < ticks; i++) {
    let n = Math.round(((rows.length - 1) * i) / (ticks - 1));
    svg +=
      '<text x="' +
      pts[n][0] +
      '" text-anchor="' +
      (!i ? "start" : i === ticks - 1 ? "end" : "middle") +
      '" y="' +
      (h + 63) +
      '">' +
      (minute ? rows[n][0] : rows[n][0].slice(rows.length > 252 ? 2 : 5)) +
      "</text>";
  }
  box.innerHTML =
    '<svg style="padding-top:6px" fill="#77777e" font-size="11">' +
    svg +
    '<g id="cursor"><path stroke="#69adff" stroke-dasharray="4 3"/><circle r="5.6" fill="#007aff" stroke="white" stroke-width="2.5"/></g></svg><div class="tip" hidden></div>';
  function cursor(i, show) {
    const [x, y] = pts[i],
      t = $(".tip");
    $("#cursor path").setAttribute("d", show ? "M" + x + " 0v" + (h + 43) : "");
    $("#cursor circle").setAttribute("cx", x);
    $("#cursor circle").setAttribute("cy", y);
    t.hidden = !show;
    t.style.left = Math.max(0, Math.min(x + 10, w - 105)) + "px";
    t.innerHTML =
      rows[i][0] +
      (minute ? "<br>分钟价 " : "<br>收盘 ") +
      fmt(px[i], 3) +
      "<br>成交量 " +
      (rows[i][2] ? fmt(rows[i][2], 0) : "—");
  }
  box.onpointermove = (e) =>
    cursor(
      Math.min(
        px.length - 1,
        Math.max(
          0,
          Math.round(
            ((e.clientX - box.getBoundingClientRect().left) / w) *
              (px.length - 1),
          ),
        ),
      ),
      true,
    );
  box.onpointerleave = () => cursor(px.length - 1, false);
  box.onpointerleave();
}
window.addEventListener("resize", drawChart);
function facts(s) {
  const a = calc(s),
    bench = s === "SPY" ? "QQQ" : "SPY",
    b = calc(bench);
  return (
    s +
    (quotes[s].demo ? "（模拟）在 " : " 在 ") +
    a.date +
    " 收盘较前一交易日变动 " +
    pct(a.change) +
    "。" +
    (a.z != null
      ? "相对前 60 个交易日的平均涨跌幅偏离 " + fmt(a.z) + " 个标准差。"
      : "") +
    (a.ratio ? "成交量为此前 20 日均值的 " + fmt(a.ratio) + " 倍。" : "") +
    (!!quotes[s].demo === !!quotes[bench].demo &&
    a.date === b.date &&
    quotes[s].unit === "USD"
      ? "与 " +
        bench +
        " 的同日涨跌幅相差 " +
        fmt(a.change - b.change) +
        " 个百分点。"
      : "")
  );
}
function overview() {
  const s = state.selected,
    alerts = state.watch.filter((x) => hits(x).length);
  return `<div id="desk">${Desk.home()}</div><div class="grid">
 ${chartCard(s)}
 <div class="card favorites">
 <div class="row listhead"><h2>我的自选</h2>${btn("add", icon(9) + '<span class="sr">添加自选</span>', "plus")}</div>
 <div class="stocks">${
   state.watch
     .slice(0, 6)
     .map((x) => watchRow(x))
     .join("") || '<div class="empty">点击右上角添加标的</div>'
 }</div>
 ${btn("page", "查看全部自选  ›", "link all", 1)}
 </div></div>
 <div class="grid lower">
 <div class="card brief">
 <div class="row"><h2>${icon(12)} 日线解读</h2>${btn("page", "相似行情  ›", "link", 3)}</div>
 <p>${facts(s)}</p><div id="ai"></div>
 <div id="headline">${Market.headlines()}</div><div class="row wrap"><small>统计描述不代表事件因果</small><div>${btn("investigate", "调查日线", "link", s) + btn("note", "记一笔", "link", s)}${btn("ai", "本地 AI 解读", "link")}</div></div>
 </div>
 <div class="card alerts">
 <div class="row"><h2>日线提醒 <small>${alerts.length}</small></h2>${btn("page", "查看全部  ›", "link", 4)}</div>
 ${
   alerts
     .slice(0, 3)
     .map((x) =>
       btn(
         "page",
         "<strong>" + x + "</strong><span>" + hits(x)[0] + "</span>",
         "alertline",
         4,
       ),
     )
     .join("") || '<div class="empty">当前没有触发的规则</div>'
 }
 </div></div>`;
}
function table(headers, rows) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    headers.map((x) => "<th>" + x + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r) => "<tr>" + r.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function watchlist(alert) {
  return (
    '<div class="card"><div class="row wrap"><h2>' +
    state.watch.length +
    " 个标的</h2>" +
    btn("add", icon(9) + " 添加自选", "primary") +
    "</div>" +
    (alert
      ? '<p class="insight">盘中监控使用较昨收涨跌和近 5 分钟均量相对此前 20 分钟的倍数，沿用涨跌和量比阈值。延迟超过 2 分钟暂停触发。日线独立按已收盘数据判断。任一规则达到阈值即触发，每次更新后重新计算。点击「规则」可为不同标的单独设置。仅本机版可在页面打开时启用桌面通知。</p>' +
        (online
          ? btn(
              "notify",
              state.notifications ? "关闭桌面通知" : "开启桌面通知",
              "link",
            )
          : "")
      : "") +
    table(
      alert
        ? ["标的", "盘中监控", "日线日期", "日线触发条件", "日线设置"]
        : [
            "标的",
            "最新报价",
            "日线日期",
            "收盘",
            "单日",
            "量比",
            "近期回撤",
            "操作",
          ],
      state.watch.map((s) => {
        const a = calc(s),
          h = hits(s);
        return [
          btn("select", id(s), "flat", s),
          `<div data-minute="${s}">${Market.cell(s, alert)}</div>`,
          a.date,
          ...(alert
            ? [
                h.length
                  ? '<span class="tag down">' + h.join(" · ") + "</span>"
                  : "未触发",
                btn("investigate", "调查", "link", s) +
                  "　" +
                  btn("rule", "规则", "link", s),
              ]
            : [
                fmt(a.p, 3) + " " + esc(quotes[s].unit),
                tag(a.change),
                a.ratio ? fmt(a.ratio) + "×" : "—",
                pct(a.draw),
                btn("note", "记录", "link", s) +
                  btn("remove", "移除", "flat", s),
              ]),
        ];
      }),
    ) +
    "</div>"
  );
}
function exposure(a, b, r) {
  const x = funds[a].weights,
    y = funds[b].weights;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])]
    .map((s) => {
      const u = x[s] || 0,
        v = y[s] || 0;
      return {
        s,
        u,
        v,
        total: (u * r + v * (100 - r)) / 100,
        common: Math.min(u, v),
      };
    })
    .sort((a, b) => b.total - a.total);
}
const tile = (k, v) =>
  '<div class="card"><small>' +
  k +
  '</small><b class="big">' +
  v +
  "</b></div>";
function portfolio() {
  let [a, b, r] = state.pair,
    all = Object.keys(funds),
    rows = exposure(a, b, r),
    max = rows[0].total || 1;
  return `<div class="stack"><div class="card"><div class="row wrap"><h2>双 ETF 模拟组合</h2>${btn("hold", "导入持仓", "link")}</div>
 <div class="tools" style="margin:16px 0"><select id="first">${opt(all, a)}</select><b>${r}%</b><input style="flex:1;accent-color:#007aff" type="range" min="0" max="100" value="${r}" id="allocation"><b>${100 - r}%</b><select id="second">${opt(all, b)}</select></div>
 <small>${a} · ${Market.fundSource(a)} ${funds[a].date}　${b} · ${Market.fundSource(b)} ${funds[b].date}${Market.fundNotice()}　权重按证券代码合并，未匹配部分保留为空缺。</small></div>
 <div class="three">${tile("持仓重叠度", fmt(sum(rows.map((x) => x.common))) + "%") + tile("前十集中度", fmt(sum(rows.slice(0, 10).map((x) => x.total))) + "%") + tile("组合覆盖率", fmt(sum(rows.map((x) => x.total))) + "%")}</div>
 <div class="card"><div class="row wrap"><h2>底层证券敞口</h2><div>单只变动 <input id="shock" class="narrow" type="number" min="-100" max="1000" value="-20"> %</div></div>
 <p class="muted">假设其余证券价格与汇率不变。重叠度为两基金各相同证券较小权重之和，独立于配置比例。</p><div id="positions" style="max-height:510px;overflow:auto">${table(
   ["代码", a, b, "合并权重", "占比对比", "组合影响"],
   rows.map((x) => [
     x.s,
     fmt(x.u) + "%",
     fmt(x.v) + "%",
     "<b>" + fmt(x.total) + "%</b>",
     '<div class="bar"><div style="width:' +
       (x.total / max) * 100 +
       '%"></div></div>',
     '<span data-exposure="' + x.total + '">' + pct(-0.2 * x.total) + "</span>",
   ]),
 )}</div></div></div>`;
}
function similar(px, n) {
  const changes = px.slice(1).map((p, i) => ret(px[i], p)),
    target = changes.slice(-n),
    out = [],
    picks = [];
  for (let i = n; i + 30 < px.length - 1 - n; i++) {
    const dist = Math.sqrt(
      mean(changes.slice(i - n, i).map((x, j) => (x - target[j]) ** 2)),
    );
    out.push({ i, dist });
  }
  for (const x of out.sort((a, b) => a.dist - b.dist)) {
    if (picks.every((y) => Math.abs(y.i - x.i) > n + 30)) picks.push(x);
    if (picks.length === 5) break;
  }
  return picks;
}
function historyView() {
  const a = calc(state.selected),
    n = windowSize,
    list = similar(a.px, n);
  const body = list.map(({ i, dist }) => {
    const norm = (arr) => arr.map((x) => ret(arr[0], x)),
      now = norm(a.px.slice(-n - 1)),
      old = norm(a.px.slice(i - n, i + 1)),
      all = [...now, ...old],
      low = Math.min(...all),
      high = Math.max(...all);
    function plot(data, color) {
      return (
        '<polyline points="' +
        data
          .map((x, j) =>
            [(j / n) * 200, 48 - (46 * (x - low)) / (high - low || 1)].join(
              ",",
            ),
          )
          .join(" ") +
        '" fill="none" stroke="' +
        color +
        '" stroke-width="2"/>'
      );
    }
    return [
      a.rows[i - n][0] + " — " + a.rows[i][0],
      '<svg width="200" height="52">' +
        plot(old, "#22a06b") +
        plot(now, "#007aff") +
        "</svg>",
      fmt(dist, 3),
      tag(ret(a.px[i], a.px[i + 5])),
      tag(ret(a.px[i], a.px[i + 30])),
    ];
  });
  return (
    '<div class="card"><div class="row wrap"><div class="tools"><select id="instrument">' +
    opt(Object.keys(quotes), a.s) +
    '</select><h2>历史走势对比</h2></div><div class="tabs">' +
    [10, 20, 40]
      .map((x) => btn("window", x + " 日", x === n ? "on" : "", x))
      .join("") +
    '</div></div><div class="insight"><b>蓝色 · 当前窗口</b>　<span class="up">绿色 · 历史窗口</span>　曲线从 0% 起算，截止 ' +
    a.date +
    "。<br>按每日涨跌幅的均方根误差排序，误差越小越接近。各段及其后 30 个交易日互不重叠，后续表现仅用于回看。</div>" +
    (body.length
      ? table(
          ["历史区间", "累计涨跌", "误差（百分点）", "后 5 日", "后 30 日"],
          body,
        )
      : '<div class="empty">历史数据不足，请选择较短窗口或换一个标的。</div>') +
    "</div>"
  );
}
function journal() {
  return (
    '<div class="card"><div class="row"><h2>研究记录</h2>' +
    btn("note", icon(9) + " 新建记录", "primary", state.selected) +
    "</div>" +
    (state.notes
      .map((x, i) => {
        const a = calc(x.s),
          future = a.rows.filter((r) => r[0] > x.date);
        return (
          '<div class="entry"><div class="row"><div>' +
          id(x.s) +
          "</div>" +
          btn("delete", "删除", "flat", i) +
          "</div><small>" +
          esc(x.time) +
          " 记录 · 基准收盘 " +
          x.date +
          " / " +
          fmt(x.p, 3) +
          "</small><p>" +
          esc(x.text) +
          '</p><div class="tools">' +
          [30, 90, 180]
            .map(
              (d) =>
                d +
                " 个交易日 " +
                (future.length >= d
                  ? tag(ret(x.p, future[d - 1][1]))
                  : "待复盘"),
            )
            .join("　") +
          "</div></div>"
        );
      })
      .join("") ||
      '<div class="empty">记录关注理由、风险和需要验证的假设。行情更新后自动计算阶段涨跌幅。</div>') +
    "</div>"
  );
}
function dataView() {
  return (
    '<div class="stack"><div class="card"><h2>行情与本地存储</h2><p class="insight">' +
    (online
      ? "启动时自动更新日线、分钟报价和 SPY / XLK 持仓。新闻每 5 分钟检查一次。日线刷新会请求自选、当前标的、日记标的及 QQQ、SPY、510300.SS。仅页面打开时定时检查，后台标签可能延迟。"
      : "离线预览使用模拟数据。可导入 CSV 更新行情，联网拉取和本地模型需要运行源码包。") +
    "</p>" +
    Market.settings() +
    '<div class="tools" style="margin-top:16px">' +
    btn("csv", "导入日线 CSV", "primary") +
    btn("hold", "导入持仓 CSV", "") +
    btn("export", "导出本地备份", "") +
    btn("restore", "恢复备份", "") +
    (online
      ? '<select id="interval">' +
        [0, 15, 60, 240]
          .map(
            (x) =>
              '<option value="' +
              x +
              '" ' +
              (x === state.interval ? "selected" : "") +
              ">" +
              (x ? "日线每 " + x + " 分钟" : "日线启动及收盘后更新") +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    '</div><p class="muted" style="margin-top:14px">数据保存在当前浏览器。离线文件与本机服务使用不同存储空间，可通过备份迁移。备份包含私人日记，请妥善保管。</p></div><div class="card"><h2>日线数据</h2>' +
    table(
      ["标的", "来源", "起始日", "截止日", "交易日数"],
      Object.entries(quotes).map(([s, x]) => [
        s,
        x.demo ? "模拟数据" : x.csv ? "手动导入" : "Yahoo Finance",
        x.rows[0][0],
        last(x.rows)[0],
        x.rows.length,
      ]),
    ) +
    '</div><div class="card"><h2>ETF 持仓</h2>' +
    table(
      ["ETF", "来源", "持仓日期", "证券数"],
      Object.entries(funds).map(([s, f]) => [
        s,
        Market.fundSource(s),
        f.date,
        Object.keys(f.weights).length,
      ]),
    ) +
    "</div></div>"
  );
}
let budget = 500,
  months = 12;
function backtest() {
  const s = state.selected,
    data = quotes[s],
    rows = data.rows,
    byMonth = new Map();
  rows.forEach((row) => {
    const m = row[0].slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, row);
  });
  const entries = [...byMonth.values()].slice(-months),
    capital = entries.length * budget,
    final = last(rows)[1];
  let shares = 0;
  const body = entries.map(([day, p], i) => {
    shares += budget / p;
    return [
      day,
      fmt(p, 3),
      fmt((i + 1) * budget),
      fmt(shares, 4),
      fmt(shares * p),
      fmt((capital * p) / entries[0][1]),
    ];
  });
  const first = (capital * final) / entries[0][1],
    dca = shares * final;
  return (
    '<div class="stack"><div class="card"><div class="row wrap"><h2>定投与一次投入</h2><select id="instrument">' +
    opt(Object.keys(quotes), s) +
    '</select></div><div class="tools"><label>每月投入（' +
    esc(data.unit) +
    '） <input class="narrow" id="budget" type="number" min="1" max="100000000" value="' +
    budget +
    '"></label><label>回看月数 <select id="months">' +
    opt([3, 6, 12, 24], months) +
    '</select></label></div><p class="muted">从每月首条可用收盘价买入，允许碎股。一次投入使用全部预算，定投的闲置现金无利息。忽略税费、分红、汇率和滑点，按 ' +
    last(rows)[0] +
    ' 收盘估值。</p></div><div class="three">' +
    tile(entries.length + " 期本金", fmt(capital, 0)) +
    tile("定投终值", fmt(dca, 0)) +
    tile("一次投入终值", fmt(first, 0)) +
    '</div><div class="card"><h2>各次买入日的持仓市值</h2><small>定投市值不含剩余现金。历史结果不代表未来。</small>' +
    table(
      ["买入日", "价格", "累计投入", "定投份额", "定投市值", "一次投入市值"],
      body,
    ) +
    "</div></div>"
  );
}

function rememberFocus() {
  const el = document.activeElement;
  const group = [".hero", ".stocks", "#minuteInvest"].find((g) => el?.closest(g));
  return () => {
    if (!group || el.isConnected || document.activeElement !== document.body) return;
    const match = [...document.querySelectorAll(group + " button[data-action]")].find(
      (b) => b.dataset.action === el.dataset.action && b.dataset.arg === el.dataset.arg,
    );
    match?.focus({ preventScroll: true });
  };
}
function render() {
  const restore = rememberFocus();
  const scroll = $("nav").scrollLeft;
  const total = state.watch.filter((x) => hits(x).length).length;
  $("nav").innerHTML = [0, 1, 8, 2, 9, 3, 7, 5, 6]
    .map((i) =>
      btn(
        "page",
        [
          "总览",
          "自选",
          "ETF 穿透",
          "历史对比",
          "",
          "投资日记",
          "数据管理",
          "定投回测",
          "调查",
          "简报",
        ][i],
        page === i ? "on" : "",
        i,
      ),
    )
    .join("");
  $("nav").innerHTML += btn(
    "more",
    '更多 <span aria-hidden="true">⌄</span>',
    "more " + ([9, 3, 7, 5, 6].includes(page) ? "on" : ""),
  );
  $("nav").scrollLeft = scroll;
  $("footer").innerHTML =
    `<button id="appearance" class="action" data-action="appearance" aria-label="切换外观" aria-haspopup="dialog" title="外观 · ${appearance.labels[appearance.mode]}">
      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
        <path class="moon" d="M20.8 14.1A9 9 0 0 1 9.9 3.2a9 9 0 1 0 10.9 10.9Z"/>
        <g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
      </svg>
    </button>` +
    btn("search", icon(7) + '<span class="sr">搜索标的</span>', "action") +
    btn(
      "page",
      icon(4) + '<span class="sr">异常提醒 ' + total + "</span>",
      "action " + (total ? "unread" : ""),
      4,
    );
  const dates = [
    ...new Set(
      ["QQQ", "SPY", "510300.SS", ...state.watch, state.selected].map(
        (s) => calc(s).date,
      ),
    ),
  ];
  const asOf =
    page === 0 || page === 3 || page === 7
      ? calc(state.selected).date
      : dates.length === 1
        ? dates[0]
        : null;
  const dateText =
    page === 2
      ? "持仓日期见组合"
      : asOf
        ? new Date(asOf + "T12:00:00").toLocaleDateString("zh-CN", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : "各标的日期见数据管理";
  $("header").innerHTML =
    "<div><h1>" +
    names[page] +
    '</h1><div class="muted">' +
    dateText +
    '<span class="sep">·</span>' +
    (page === 2
      ? state.pair.slice(0, 2).some((k) => Market.fundSource(k) === "模拟数据")
        ? "含模拟持仓"
        : "发行方或导入持仓"
      : [0, 3, 7].includes(page)
        ? quotes[state.selected].demo
          ? "模拟行情"
          : quotes[state.selected].csv
            ? "导入日线"
            : "Yahoo Finance"
        : state.watch.some((k) => quotes[k].demo)
          ? "自选含模拟行情"
          : "日线") +
    '</div></div><div class="tools">' +
    btn(
      online ? "refresh" : "csv",
      icon(online ? 8 : 9) +
        (online ? (busy ? "更新中" : "刷新行情") : "导入数据"),
      "primary",
    ) +
    "</div>";
  if (page === 9) $("header .muted").textContent = "自选与基准 · 收盘后复盘";
  if (page === 8) $("header .muted").textContent = "Market Research Agent";
  $("#content").innerHTML = [
    overview,
    () => watchlist(false),
    portfolio,
    historyView,
    () => watchlist(true),
    journal,
    dataView,
    backtest,
    Research.view,
    Brief.view,
  ][page]();
  $("#source").innerHTML =
    "分钟行情可能延迟 · 回测使用收盘价 · 不含分红再投资 · 绿涨红跌 · 数据可能延迟　" +
    btn("page", "查看数据来源", "link", 6);
  if (page === 0 && Market.current(state.selected))
    $("header .muted").textContent = "分钟行情 · Yahoo Finance";
  drawChart();
  restore();
  save();
}
function modal(title, html) {
  const d = $("dialog");
  d.innerHTML =
    '<div class="row"><h2>' +
    title +
    "</h2>" +
    btn("close", icon(10)) +
    "</div>" +
    html;
  if (!d.open) d.showModal();
}
function form(title, body, submit, label = "保存") {
  modal(
    title,
    "<form>" +
      body +
      '<div class="down" id="err"></div><button class="primary">' +
      label +
      "</button></form>",
  );
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    f.querySelector("button").disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(f)));
      if (f.isConnected) {
        $("dialog").close();
        render();
      }
    } catch (error) {
      if (f.isConnected) {
        $("#err").textContent = error.message;
        f.querySelector("button").disabled = false;
      }
    }
  };
}
function choose(s, add = false) {
  if (add && !state.watch.includes(s)) state.watch.push(s);
  state.selected = s;
  page = 0;
  $("dialog").close();
  render();
  Market.pulse();
  window.scrollTo(0, 0);
}
async function request(s) {
  const r = await fetch("/quote/" + s, { signal: AbortSignal.timeout(22000) });
  if (!r.ok) throw Error("行情不可用，请检查代码或稍后重试");
  const x = await r.json();
  if (
    !Array.isArray(x.rows) ||
    x.rows.length < 2 ||
    x.rows.some(
      ([d, p], i) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        !Number.isFinite(p) ||
        p <= 0 ||
        (i && d <= x.rows[i - 1][0]),
    )
  )
    throw Error("日线格式异常");
  if (quotes[s]?.csv) return;
  if (quotes[s] && !quotes[s].demo && last(x.rows)[0] < calc(s).date)
    throw Error("日期过旧");
  quotes[s] = state.custom[s] = x;
}
let retryDaily;
async function refresh(retry = null) {
  if (!online || busy) return;
  clearTimeout(retryDaily);
  busy = true;
  render();
  const bad = [],
    queue = [
      ...new Set([
        "SPY",
        "QQQ",
        "510300.SS",
        state.selected,
        ...state.watch,
        ...state.notes.map((x) => x.s),
      ]),
    ].filter((s) => !quotes[s].csv && (!retry || retry.includes(s)));
  async function worker() {
    while (queue.length) {
      let s = queue.shift();
      try {
        await request(s);
        Desk.daily(s, true);
      } catch {
        Desk.daily(s, false);
        bad.push(s);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  busy = false;
  if (bad.length && !retry) retryDaily = setTimeout(() => refresh(bad), 60000);
  render();
  const triggered = state.watch.filter(
    (s) => (!retry || retry.includes(s)) && !quotes[s].demo && !bad.includes(s) && hits(s).length,
  );
  Research.refreshDone(triggered, bad);
  Market.afterDaily();
  if (state.notifications && window.Notification?.permission === "granted") {
    for (const s of triggered) {
      const date = calc(s).date;
      if (
        quotes[s].demo ||
        bad.includes(s) ||
        quotes[s].csv ||
        state.sent?.[s] === date
      )
        continue;
      try {
        new Notification("MarketLens · " + s + " · " + date, {
          body: hits(s).join(" · "),
          tag: "marketlens-" + s,
        });
        state.sent[s] = date;
      } catch {
        toast("当前浏览器不支持桌面通知");
      }
    }
    save();
  }
  toast(
    (bad.length ? "更新失败，保留旧数据 " + bad.join("、") : "检查完成") +
      (triggered.length ? " · 日线异常 " + triggered.join("、") : ""),
  );
}
function schedule() {
  clearInterval(timer);
  if (online && state.interval)
    timer = setInterval(refresh, state.interval * 60000);
}
function search(add) {
  modal(
    add ? "添加自选" : "搜索标的",
    '<input id="query" placeholder="代码或常用公司名，如 MU、Micron、美光…" style="margin:14px 0"><div id="matches"></div><div class="down" id="err"></div>',
  );
  const q = $("#query");
  q.oninput = () => {
    $("#err").textContent = "";
    const term = q.value.trim().replace(/\s+/g, " ").toUpperCase();
    const alias = Object.keys(companyAliases).find((s) =>
      companyAliases[s].some((name) => name.toUpperCase() === term),
    );
    const code = alias || term;
    const list = Object.keys(quotes).filter((s) =>
      (!add || !state.watch.includes(s)) &&
      (s === code || [s, quotes[s].name, labels[s]?.[0] || "", ...(companyAliases[s] || [])]
        .join(" ").toUpperCase().includes(term)),
    );
    const matches = $("#matches");
    if (add && state.watch.includes(code)) {
      matches.innerHTML = '<p class="muted">' + esc(code) + " 已在自选中。</p>";
      return;
    }
    const local = list.sort((a,b) => Number(b === code) - Number(a === code))
      .map((s) => watchRow(s, add ? "pin" : "select")).join("");
    const name = Object.hasOwn(companyAliases, code) ? companyAliases[code][0] : "";
    const load = online && valid(code) && !quotes[code]
      ? btn("load", "从 Yahoo 加载并添加 " + code + (name ? " · " + name : ""), "link", code)
      : "";
    matches.innerHTML = ((name ? load + local : local + load) ||
      '<p class="muted">' + (online ? "暂无匹配项，请输入股票代码。" : "暂无本地行情，请启动本机服务或导入 CSV。") + "</p>");
  };
  q.oninput();
  q.focus();
  q.onkeydown = (e) => {
    if (!e.isComposing && e.key === "Enter") $("#matches button")?.click();
  };
}
function parseDate(d) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
    !Number.isFinite(Date.parse(d)) ||
    new Date(d).toISOString().slice(0, 10) !== d
  )
    throw Error("日期格式应为 YYYY-MM-DD");
  return d;
}
function check(ok) {
  if (!ok) throw Error("格式或数值无效，请检查输入、重复记录与数据范围。");
}
function importer(hold) {
  const example = hold
    ? "symbol,weight<br>AAPL,8.5<br>MSFT,6.2"
    : "date,close,volume<br>2026-01-05,123.50,10000<br>2026-01-06,125.10,9500";
  form(
    hold ? "导入 ETF 持仓" : "导入日线行情",
    '<p class="insight">UTF-8 CSV 格式示例<br>' +
      example +
      '</p><label>标的代码<input name="s" required maxlength="18" placeholder="如 QQQ"></label>' +
      (hold
        ? '<label>持仓日期<input required type="date" name="date"></label>'
        : '<label>币种<select name="unit">' +
          opt(["USD", "CNY", "GBP", "HKD", "EUR"], "USD") +
          "</select></label>") +
      '<label>数据文件<input type="file" accept=".csv" required name="file"></label><p class="muted">同代码将替换整份数据。' +
      (hold
        ? "权重填百分数，合计不超过 100.05%。"
        : "至少两行已收盘数据。手动导入后不自动覆盖。") +
      "</p>",
    async (f) => {
      const s = f.s.trim().toUpperCase();
      check(valid(s) && f.file.size < 2000000);
      const lines = (await f.file.text())
        .trim()
        .split(/\r?\n/)
        .map((l) => l.split(",").map((x) => x.trim()));
      check(
        lines.shift().join(",").toLowerCase() ===
          (hold ? "symbol,weight" : "date,close,volume") && lines.length > 0,
      );
      if (hold) {
        let weights = {};
        for (let [k, w, ...extra] of lines) {
          k = k.toUpperCase();
          check(
            !extra.length && valid(k) && !weights[k] && +w > 0 && +w <= 100,
          );
          weights[k] = +w;
        }
        check(sum(Object.values(weights)) <= 100.05);
        funds[s] = state.imports[s] = { date: parseDate(f.date), weights };
        state.pair = [s, Object.keys(funds).find((x) => x !== s), 60];
        page = 2;
      } else {
        const days = new Set(),
          rows = lines
            .map(([d, p, v, ...extra]) => {
              check(
                !extra.length &&
                  !days.has(d) &&
                  +p > 0 &&
                  Number.isFinite(+p) &&
                  Number.isSafeInteger(+v) &&
                  +v >= 0,
              );
              days.add(d);
              return [parseDate(d), +p, +v];
            })
            .sort((a, b) => a[0].localeCompare(b[0]));
        check(rows.length >= 2);
        quotes[s] = state.custom[s] = {
          rows,
          unit: f.unit,
          name: s,
          csv: true,
        };
        choose(s, true);
      }
    },
    "导入并替换",
  );
}
function validateBackup(x) {
  const codes = new Set(Object.keys(seed.quotes)),
    fs = new Set(Object.keys(seed.funds));
  for (const [s, q] of Object.entries(x.custom)) {
    check(
      valid(s) &&
        q.rows.length >= 2 &&
        typeof q.unit === "string" &&
        typeof q.name === "string",
    );
    q.rows.forEach(([d, p, v], i) =>
      check(
        parseDate(d) &&
          (!i || d > q.rows[i - 1][0]) &&
          Number.isFinite(p) &&
          p > 0 &&
          Number.isFinite(v) &&
          v >= 0,
      ),
    );
    codes.add(s);
  }
  for (const [s, f] of Object.entries(x.imports)) {
    check(
      valid(s) &&
        parseDate(f.date) &&
        Object.keys(f.weights).length &&
        Object.entries(f.weights).every(
          ([k, v]) => valid(k) && Number.isFinite(v) && v > 0,
        ) &&
        sum(Object.values(f.weights)) <= 100.05,
    );
    fs.add(s);
  }
  check(
    x.watch.every((s) => codes.has(s)) &&
      codes.has(x.selected) &&
      [21, 63, 126, 252, 504].includes(x.range) &&
      [0, 15, 60, 240].includes(x.interval),
  );
  check(
    fs.has(x.pair[0]) &&
      fs.has(x.pair[1]) &&
      Number.isInteger(x.pair[2]) &&
      x.pair[2] >= 0 &&
      x.pair[2] <= 100,
  );
  check(
    x.notes.every(
      (n) =>
        codes.has(n.s) &&
        parseDate(n.date) &&
        Number.isFinite(n.p) &&
        n.p > 0 &&
        typeof n.text === "string",
    ),
  );
  check(
    Object.entries(x.rules).every(
      ([s, v]) =>
        codes.has(s) &&
        v.length === 4 &&
        v.every((n) => Number.isFinite(n) && n > 0),
    ),
  );
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-action]");
  if (!b) return;
  const { action: t, arg: s } = b.dataset;
  switch (t) {
    case "appearance":
      modal(
        "外观",
        '<div class="looks">' +
          ["light", "dark", "system"]
            .map(
              (mode) =>
                `<button data-action="theme" data-arg="${mode}" aria-pressed="${appearance.mode === mode}"><span class="sample" aria-hidden="true"></span>${appearance.labels[mode]}</button>`,
            )
            .join("") +
          "</div><small>跟随系统会自动适应设备的浅色或深色外观。</small>",
      );
      break;
    case "theme":
      if (!appearance.set(s)) toast("当前浏览器无法保存外观偏好，本次已生效");
      $("dialog").close();
      $("#appearance").focus();
      break;
    case "desk":
      Desk.handle(s);
      break;
    case "brief":
      Brief.handle(s);
      break;
    case "intraday":
    case "investigate":
    case "openReport":
    case "exportReport":
      Research.handle(t, s);
      break;
    case "more":
      modal(
        "更多功能",
        '<div class="menu">' +
          [9, 3, 7, 5, 6]
            .map((i) => btn("page", names[i] + icon(11), "alertline", i))
            .join("") +
          "</div>",
      );
      break;
    case "page":
      $("dialog").close();
      page = +s;
      render();
      window.scrollTo(0, 0);
      break;
    case "close":
      $("dialog").close();
      break;
    case "range":
      Market.setMode(+s === 0);
      if (+s) state.range = +s;
      render();
      break;
    case "window":
      windowSize = +s;
      render();
      break;
    case "select":
    case "pin":
      choose(s, t === "pin");
      break;
    case "add":
    case "search":
      search(t === "add");
      break;
    case "notify":
      if (state.notifications) state.notifications = false;
      else {
        try {
          state.notifications =
            (await Notification.requestPermission()) === "granted";
        } catch {
          state.notifications = false;
        }
        if (!state.notifications) toast("浏览器未授权通知，仍可在页面查看提醒");
        else toast("下次成功更新行情时检查通知，定时频率可在数据管理设置");
      }
      render();
      break;
    case "refresh":
      Market.pulse(true);
      refresh();
      break;
    case "load":
      b.disabled = true;
      b.textContent = "正在请求行情…";
      try {
        await request(s);
        if (b.isConnected) choose(s, true);
      } catch (err) {
        if (b.isConnected) {
          $("#err").textContent = err.message;
          b.disabled = false;
          b.textContent = "重试 " + s;
        }
      }
      break;
    case "remove":
      state.watch = state.watch.filter((x) => x !== s);
      render();
      break;
    case "csv":
    case "hold":
      importer(t === "hold");
      break;
    case "rule":
      form(
        s + " · 触发阈值",
        [
          "单日涨跌绝对值（%）",
          "偏离前 60 日均值（σ）",
          "相对前 20 日成交量（倍）",
          "距近 60 日最高收盘回撤（%）",
        ]
          .map(
            (x, i) =>
              "<label>" +
              x +
              '<input name="r' +
              i +
              '" type="number" required step="any" min=".01" value="' +
              (state.rules[s] || [2, 2, 2, 10])[i] +
              '"></label>',
          )
          .join(""),
        (f) => {
          state.rules[s] = Object.values(f).map(Number);
        },
      );
      break;
    case "note":
      form(
        "新建研究记录",
        '<label>标的<select name="symbol">' +
          opt(Object.keys(quotes), s) +
          '</select></label><label>研究假设<textarea name="note" required rows="6" maxlength="5000" placeholder="为什么关注？有哪些风险？如何验证？"></textarea></label>',
        (f) => {
          check(f.note.trim());
          const a = calc(f.symbol);
          state.notes.unshift({
            s: a.s,
            p: a.p,
            date: a.date,
            time: new Date().toLocaleDateString("zh-CN"),
            text: f.note.trim(),
          });
          page = 5;
        },
      );
      break;
    case "delete":
      if (confirm("删除这条记录？")) {
        state.notes.splice(+s, 1);
        render();
      }
      break;
    case "export": {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(state)], { type: "application/json" }),
      );
      a.download = "marketlens-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      break;
    }
    case "restore":
      form(
        "恢复本地备份",
        '<label>将覆盖当前设置、自选、导入数据和日记。<input type="file" required name="file" accept=".json"></label>',
        async (f) => {
          check(f.file.size < 6000000);
          const x = JSON.parse(await f.file.text());
          delete x.official;
          delete x.minuteSent;
          validateBackup(x);
          x.notifications = false;
          x.sent = {};
          localStorage.setItem(key, JSON.stringify(x));
          location.reload();
        },
        "恢复并覆盖",
      );
      break;
    case "ai": {
      if (!online) {
        toast("需启动本机服务和 Ollama。离线版可直接查看统计解读。");
        break;
      }
      const out = $("#ai");
      out.textContent = "正在请求本地模型…";
      b.disabled = true;
      try {
        let r = await fetch("/explain", {
          method: "POST",
          body: facts(state.selected),
          headers: { "X-MarketLens": "1" },
        });
        if (!r.ok) throw Error();
        out.textContent = "模型解读（需核查） · " + (await r.text());
      } catch {
        out.textContent = "本地模型不可用，请检查 Ollama 服务和模型配置。";
      }
      b.disabled = false;
      break;
    }
  }
});
document.addEventListener("change", (e) => {
  let { id, value } = e.target;
  Research.settings(id, e.target.checked);
  if (id === "cadence") {
    state.cadence = +value;
    save();
    Market.pulse(true);
  }
  if (["allocation", "first", "second"].includes(id)) {
    const [a, b, r] = state.pair;
    state.pair =
      id === "allocation"
        ? [a, b, +value]
        : id === "first"
          ? [value, value === b ? a : b, r]
          : [value === a ? b : a, value, r];
    render();
  }
  if (id === "months") {
    months = +value;
    render();
  }
  if (id === "budget" && e.target.validity.valid && +value >= 1) {
    budget = +value;
    render();
  }
  if (id === "instrument") {
    state.selected = value;
    render();
    Market.pulse();
  }
  if (id === "interval") {
    state.interval = +value;
    save();
    schedule();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "shock")
    document
      .querySelectorAll("[data-exposure]")
      .forEach(
        (node) =>
          (node.textContent =
            e.target.validity.valid && e.target.value !== ""
              ? pct((+node.dataset.exposure * +e.target.value) / 100)
              : "—"),
      );
});
document.addEventListener("keydown", (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "k" &&
    !$("dialog").open
  ) {
    e.preventDefault();
    search(false);
  }
});
render();
schedule();
Market.start();
Desk.start();
