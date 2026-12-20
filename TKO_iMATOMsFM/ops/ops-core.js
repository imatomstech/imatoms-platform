/* ═══════════════════════════════════════════════════════════════════════
   iMATOMs Towards Sustainable Organization_V1.0
   Reliability › Engineering › Operation_OPT — System Module core
   ─────────────────────────────────────────────────────────────────────
   Shared engine for the system pages (Chiller Plant · VRF Plant ·
   iAHU SMART · Generator). Each page calls OPS.page(cfg) with its own
   equipment model; this file renders the KPI cards, 24-h trend, alarm
   list and equipment table, and refreshes them every few seconds.

   DATA: demo only — generated from a seeded random model (no real site
   data, no backend). Replace cfg.compute() with a live IoT/BMS feed later.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── seeded PRNG (xorshift32) → same demo picture on every reload ── */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  /* typical building cooling / occupancy profile, 0 … 1 by hour-of-day */
  function loadProfile(h) {
    var p = [.32, .30, .29, .28, .28, .30, .40, .58, .76, .86, .91, .94, .95, .97, .98, .96, .92, .84, .70, .56, .47, .41, .37, .34];
    var i = Math.floor(h) % 24, f = h - Math.floor(h);
    return p[i] + (p[(i + 1) % 24] - p[i]) * f;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, dec) { if (v == null || v === '' || isNaN(v)) return v == null ? '—' : esc(v); return Number(v).toLocaleString('en-US', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 }); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var CSS = '' +
    '*{margin:0;padding:0;box-sizing:border-box}' +
    ':root{--bg:#0D1117;--bg2:#161B22;--bg3:#1C2333;--bg4:#21262D;--border:#30363D;--text:#E6EDF3;--text2:#8B949E;--text3:#6E7681;' +
    '--orange:#F97316;--green:#22C55E;--yellow:#EAB308;--red:#EF4444;--blue:#3B82F6;--teal:#14B8A6;--purple:#A855F7;' +
    '--font:"Sarabun",sans-serif;--fd:"Rajdhani",sans-serif;--fm:"JetBrains Mono",monospace}' +
    'body{font-family:var(--font);background:var(--bg);color:var(--text);padding:20px;font-size:13px}' +
    'body.emb{padding:12px 14px}' +
    '.op-hd{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}' +
    '.op-ic{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:22px;background:color-mix(in srgb,var(--sc) 18%,transparent);border:1px solid color-mix(in srgb,var(--sc) 45%,transparent)}' +
    '.op-t{font-family:var(--fd);font-size:22px;font-weight:700;line-height:1.1}' +
    '.op-path{font-size:11px;color:var(--text3);letter-spacing:.5px;margin-top:2px}' +
    '.op-path b{color:var(--sc)}' +
    '.op-r{margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
    '.pill{font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;border:1px solid var(--border);color:var(--text2);background:var(--bg2)}' +
    '.pill.demo{color:var(--yellow);border-color:rgba(234,179,8,.45);background:rgba(234,179,8,.08)}' +
    '.pill.live{color:var(--green);border-color:rgba(34,197,94,.45)}' +
    '.pill.live:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--green);margin-right:6px;vertical-align:1px;animation:pulse 1.4s infinite}' +
    '@keyframes pulse{50%{opacity:.25}}' +
    '.kg{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-bottom:14px}' +
    '.k{background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:12px 14px;position:relative;overflow:hidden}' +
    '.k:before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:var(--kc,var(--border))}' +
    '.k .l{font-size:10.5px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--text3);margin-bottom:6px}' +
    '.k .v{font-family:var(--fd);font-size:26px;font-weight:700;line-height:1;color:var(--kc,var(--text))}' +
    '.k .v small{font-size:13px;font-weight:600;margin-left:3px;color:var(--text2)}' +
    '.k .s{font-size:11px;color:var(--text3);margin-top:5px}' +
    '.g2{display:grid;grid-template-columns:2fr 1fr;gap:12px;margin-bottom:14px}' +
    '@media(max-width:900px){.g2{grid-template-columns:1fr}}' +
    '.card{background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:14px}' +
    '.ct{font-family:var(--fd);font-size:15px;font-weight:700;margin-bottom:10px;display:flex;align-items:center;gap:8px}' +
    '.ct span{margin-left:auto;font-family:var(--font);font-size:11px;font-weight:400;color:var(--text3)}' +
    '.chart{position:relative;height:230px}' +
    '.al{display:flex;flex-direction:column;gap:6px;max-height:230px;overflow-y:auto}' +
    '.ai{display:flex;gap:8px;align-items:flex-start;padding:7px 9px;border-radius:8px;background:var(--bg3);border-left:3px solid var(--ac)}' +
    '.ai b{font-size:12px}.ai div{font-size:11px;color:var(--text2)}' +
    '.ai.blink{animation:pulse 1s infinite}' +
    '.ok{color:var(--green);font-size:12px;padding:10px;text-align:center}' +
    '.tw{overflow-x:auto;border:1px solid var(--border);border-radius:12px}' +
    'table{width:100%;border-collapse:collapse;font-size:12.5px}' +
    'th{background:var(--bg3);color:var(--text3);font-size:10.5px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;text-align:left;padding:9px 10px;white-space:nowrap}' +
    'td{padding:8px 10px;border-top:1px solid var(--border);white-space:nowrap}' +
    'td.n{font-family:var(--fm);text-align:right}th.n{text-align:right}' +
    'tr:hover td{background:rgba(255,255,255,.02)}' +
    '.st{font-size:11px;font-weight:700;padding:2px 9px;border-radius:999px;display:inline-block}' +
    '.st-Running{background:rgba(34,197,94,.14);color:var(--green)}' +
    '.st-Standby{background:rgba(59,130,246,.14);color:var(--blue)}' +
    '.st-Alarm{background:rgba(239,68,68,.16);color:var(--red);animation:pulse 1s infinite}' +
    '.st-Warning{background:rgba(234,179,8,.16);color:var(--yellow)}' +
    '.st-Off{background:rgba(110,118,129,.16);color:var(--text3)}' +
    '.st-Test{background:rgba(168,85,247,.16);color:var(--purple)}' +
    '.bad{color:var(--red);font-weight:700}.warn{color:var(--yellow);font-weight:700}' +
    '.bar{height:6px;border-radius:3px;background:var(--bg4);overflow:hidden;min-width:70px}' +
    '.bar i{display:block;height:100%;border-radius:3px}' +
    '.sec{margin-top:14px}' +
    '.foot{margin-top:14px;font-size:11px;color:var(--text3);text-align:center}';

  var SEV = { critical: ['var(--red)', '🔴'], high: ['var(--orange)', '🟠'], medium: ['var(--yellow)', '🟡'], low: ['var(--blue)', '🔵'] };

  function nowHour() { var d = new Date(); return d.getHours() + d.getMinutes() / 60; }

  /* ── Public: OPS.page(cfg) ─────────────────────────────────────────
     cfg = { key, title, path, icon, color,
             init(R)               → state (equipment list etc., built once)
             compute(state, hour, R) → snap { kpi:{id:value}, rows:[…] , …}
             kpis:[{id,label,unit,dec,target,level(v)→'ok'|'warn'|'bad'}]
             columns:[{k,label,dec,unit,num,cell(row)→html,level(row)→cls}]
             trend:{title, series:[{k,label,color,axis:'y'|'y2',dash}] , y:'label', y2:'label'}
             alarms(snap, state) → [{sev,title,detail}]
             extra(snap, state, R) → html (optional section below the table) } */
  function page(cfg) {
    var emb = window.self !== window.top || /embedded=true/.test(location.search);
    document.body.classList.toggle('emb', emb);
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    document.body.style.setProperty('--sc', cfg.color);

    var R0 = rng(cfg.seed || 20260101);
    var state = cfg.init(R0);
    var chart = null;

    var root = document.getElementById('app') || document.body;
    root.innerHTML =
      '<div class="op-hd">' +
        '<div class="op-ic">' + cfg.icon + '</div>' +
        '<div><div class="op-t">' + esc(cfg.title) + '</div><div class="op-path">' + cfg.path + '</div></div>' +
        '<div class="op-r"><span class="pill demo" title="ข้อมูลจำลองสำหรับสาธิต — ยังไม่ได้เชื่อม BMS / IoT จริง">DEMO DATA</span>' +
        '<span class="pill live" id="op-clock">—</span>' +
        (emb ? '<a class="pill" href="' + location.pathname + '" target="_blank" rel="noopener" style="text-decoration:none">↗ เต็มจอ</a>' : '') +
        '</div></div>' +
      '<div class="kg" id="op-kpi"></div>' +
      '<div class="g2"><div class="card"><div class="ct">📈 ' + esc(cfg.trend.title) + '<span>24 ชั่วโมงล่าสุด</span></div><div class="chart"><canvas id="op-chart"></canvas></div></div>' +
      '<div class="card"><div class="ct">🔔 Alarm / Event<span id="op-acount"></span></div><div class="al" id="op-alarm"></div></div></div>' +
      '<div class="card"><div class="ct">⚙ สถานะอุปกรณ์<span>อัปเดตทุก 5 วินาที</span></div><div class="tw"><table><thead><tr>' +
        cfg.columns.map(function (c) { return '<th' + (c.num ? ' class="n"' : '') + '>' + esc(c.label) + (c.unit ? ' <span style="text-transform:none">(' + esc(c.unit) + ')</span>' : '') + '</th>'; }).join('') +
      '</tr></thead><tbody id="op-rows"></tbody></table></div></div>' +
      '<div class="sec" id="op-extra"></div>' +
      '<div class="foot">iMATOMs Towards Sustainable Organization_V1.0 · Reliability › Engineering › Operation_OPT · ข้อมูลจำลอง (Demo)</div>';

    function kpiHtml(snap) {
      return cfg.kpis.map(function (k) {
        var v = snap.kpi[k.id], lv = k.level ? k.level(v) : '';
        var c = lv === 'bad' ? 'var(--red)' : lv === 'warn' ? 'var(--yellow)' : lv === 'ok' ? 'var(--green)' : cfg.color;
        return '<div class="k" style="--kc:' + c + '"><div class="l">' + esc(k.label) + '</div><div class="v">' + fmt(v, k.dec) + (k.unit ? '<small>' + esc(k.unit) + '</small>' : '') + '</div>' +
          (k.target ? '<div class="s">เป้าหมาย ' + esc(k.target) + '</div>' : '') + '</div>';
      }).join('');
    }
    function rowsHtml(snap) {
      return snap.rows.map(function (r) {
        return '<tr>' + cfg.columns.map(function (c) {
          var cls = (c.num ? 'n ' : '') + (c.level ? c.level(r) : '');
          var inner = c.cell ? c.cell(r) : (c.k === 'status' ? '<span class="st st-' + esc(r.status) + '">' + esc(r.status) + '</span>' : (c.num ? fmt(r[c.k], c.dec) : esc(r[c.k])));
          return '<td class="' + cls + '">' + inner + '</td>';
        }).join('') + '</tr>';
      }).join('');
    }
    function alarmHtml(list) {
      if (!list.length) return '<div class="ok">✅ ไม่มี Alarm — ระบบทำงานปกติ</div>';
      return list.map(function (a) {
        var s = SEV[a.sev] || SEV.low;
        return '<div class="ai' + (a.sev === 'critical' ? ' blink' : '') + '" style="--ac:' + s[0] + '"><span>' + s[1] + '</span><span><b>' + esc(a.title) + '</b><div>' + esc(a.detail || '') + '</div></span></div>';
      }).join('');
    }

    /* 24-h history — one seeded snapshot per hour (stable between reloads) */
    function history() {
      var h0 = Math.floor(nowHour()), out = [];
      for (var i = 23; i >= 0; i--) {
        var h = (h0 - i + 24) % 24;
        var dayOff = h0 - i < 0 ? 1 : 0;
        out.push({ h: h, snap: cfg.compute(state, h, rng((cfg.seed || 7) * 131 + h * 977 + dayOff * 31)) });
      }
      return out;
    }
    function drawChart() {
      if (typeof Chart === 'undefined') return;
      var hist = history();
      var labels = hist.map(function (x) { return (x.h < 10 ? '0' : '') + x.h + ':00'; });
      var ds = cfg.trend.series.map(function (s) {
        return { label: s.label, data: hist.map(function (x) { return x.snap.kpi[s.k]; }), borderColor: s.color, backgroundColor: s.color + '22',
          fill: !!s.fill, tension: .35, pointRadius: 0, borderWidth: 2, borderDash: s.dash || [], yAxisID: s.axis || 'y' };
      });
      var scales = { x: { ticks: { color: '#8B949E', font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: '#21262D' } },
        y: { ticks: { color: '#8B949E', font: { size: 10 } }, grid: { color: '#21262D' }, title: { display: !!cfg.trend.y, text: cfg.trend.y || '', color: '#6E7681', font: { size: 10 } } } };
      if (cfg.trend.series.some(function (s) { return s.axis === 'y2'; }))
        scales.y2 = { position: 'right', ticks: { color: '#8B949E', font: { size: 10 } }, grid: { drawOnChartArea: false }, title: { display: !!cfg.trend.y2, text: cfg.trend.y2 || '', color: '#6E7681', font: { size: 10 } } };
      if (chart) chart.destroy();
      chart = new Chart(document.getElementById('op-chart'), { type: 'line', data: { labels: labels, datasets: ds },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { labels: { color: '#8B949E', font: { size: 11 }, boxWidth: 12 } } }, scales: scales } });
    }

    var lastHour = -1;
    function tick() {
      var h = nowHour();
      /* live jitter: a new seed every 5-s bucket so values move a little */
      var snap = cfg.compute(state, h, rng(Math.floor(Date.now() / 5000)));
      document.getElementById('op-kpi').innerHTML = kpiHtml(snap);
      document.getElementById('op-rows').innerHTML = rowsHtml(snap);
      var al = cfg.alarms ? cfg.alarms(snap, state) : [];
      document.getElementById('op-alarm').innerHTML = alarmHtml(al);
      document.getElementById('op-acount').textContent = al.length ? al.length + ' รายการ' : '';
      if (cfg.extra) document.getElementById('op-extra').innerHTML = cfg.extra(snap, state);
      document.getElementById('op-clock').textContent = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      if (Math.floor(h) !== lastHour) { lastHour = Math.floor(h); drawChart(); }
    }
    tick();
    setInterval(tick, 5000);
  }

  window.OPS = { page: page, rng: rng, loadProfile: loadProfile, clamp: clamp, fmt: fmt, esc: esc };
})();
