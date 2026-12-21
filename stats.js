/* ==========================================================
   STATISTICHE — salvate nel telefono (localStorage), esportabili in JSON.
   Due parti: Stats (dati e calcoli) e StatsUI (schermate e grafici).
   ========================================================== */

const STATS_KEY = 'vds_stats';

/* ==========================================================
   STELLE — domande segnate da ripassare (salvate nel telefono)
   Le domande sono riconosciute dal contenuto (testo, risposte, esatta, figura),
   quindi una domanda uguale in più specialità ha una sola stella.
   ========================================================== */
const STARS_KEY = 'vds_stars';
const Stars = (function(){
  function hash53(str){
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for(let i = 0; i < str.length; i++){
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  const norm = t => String(t).split(/\s+/).join(' ').trim();
  function id(q){
    return hash53([norm(q.domanda), q.opzioni.map(norm).join('\u0001'), q.esatta, q.figura || ''].join('\u0002')).toString(36);
  }

  let cache = null;
  function clean(o){
    const r = {};
    if(o && typeof o === 'object'){
      for(const [k, v] of Object.entries(o)){
        if(/^[0-9a-z]{4,20}$/.test(k)) r[k] = (Number.isFinite(+v) && +v > 0) ? Math.floor(+v) : Date.now();
      }
    }
    return r;
  }
  function load(){
    if(!cache){
      try{ cache = clean(JSON.parse(localStorage.getItem(STARS_KEY) || '{}')); }catch(e){ cache = {}; }
    }
    return cache;
  }
  function save(){ try{ localStorage.setItem(STARS_KEY, JSON.stringify(cache)); }catch(e){} }

  function has(qid){ return Object.prototype.hasOwnProperty.call(load(), qid); }
  function toggle(qid){
    const s = load();
    if(has(qid)) delete s[qid]; else s[qid] = Date.now();
    save();
    return has(qid);
  }

  // indice id -> domanda (si costruisce una volta sola, alla prima richiesta)
  let index = null;
  function buildIndex(){
    index = new Map();
    for(const sp of Object.values(QUIZ_DATA.specialita)){
      for(const [mk, m] of Object.entries(sp.materie)){
        for(const q of m.domande){
          const k = id(q);
          if(!index.has(k)) index.set(k, { id: k, q, materiaKey: mk, materiaNome: m.nome });
        }
      }
    }
  }
  // le domande con stella che esistono nei dati, in ordine di materia
  function entries(){
    if(!index) buildIndex();
    const s = load(), out = [];
    index.forEach(e => { if(Object.prototype.hasOwnProperty.call(s, e.id)) out.push(e); });
    return out.sort((a, b) => (+a.materiaKey) - (+b.materiaKey));
  }
  function count(){ return entries().length; }

  function all(){ return Object.assign({}, load()); }
  function merge(obj){
    const inc = clean(obj), s = load();
    let added = 0;
    for(const [k, v] of Object.entries(inc)){ if(!(k in s)){ s[k] = v; added++; } }
    if(added) save();
    return added;
  }
  return { id, has, toggle, entries, count, all, merge };
})();

const Stats = (function(){
  /* ---- date (sempre in ora locale, giorno = 'AAAA-MM-GG') ---- */
  const pad2 = n => String(n).padStart(2, '0');
  function dayKey(d){ d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate()); }
  function dayNum(key){ const [y,m,d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m-1, d) / 86400000); }
  function keyFromNum(n){ const d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth()+1) + '-' + pad2(d.getUTCDate()); }
  function keyToDate(key){ const [y,m,d] = key.split('-').map(Number); return new Date(y, m-1, d, 12); }

  /* ---- archivio ----
     days : { 'AAAA-MM-GG': { a, ok, ra, rok } }   a/ok = risposte/esatte (quiz normali), ra/rok = ripasso errori
     exams: [ { t, d, sp, n, ok, pass, full, sec? } ]     una per ogni simulazione d'esame verificata (full = tutte le domande con risposta)
     mat  : { '1'..'9': { a, ok } }                 risposte per materia (quiz normali)           */
  function empty(){ return { v: 1, days: {}, exams: [], mat: {} }; }
  const nn = v => (Number.isFinite(+v) && +v > 0) ? Math.floor(+v) : 0;

  function sanitize(o){
    if(!o || typeof o !== 'object' || (typeof o.days !== 'object' && !Array.isArray(o.exams))) throw new Error('File non valido');
    const r = empty();
    if(o.days && typeof o.days === 'object'){
      for(const [k, v] of Object.entries(o.days)){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
        const a = nn(v.a), ra = nn(v.ra);
        if(a || ra) r.days[k] = { a, ok: Math.min(nn(v.ok), a), ra, rok: Math.min(nn(v.rok), ra) };
      }
    }
    if(Array.isArray(o.exams)){
      o.exams.forEach(e=>{
        if(!e || typeof e !== 'object') return;
        const t = nn(e.t), n = nn(e.n);
        if(!t || !n) return;
        const d = /^\d{4}-\d{2}-\d{2}$/.test(e.d) ? e.d : dayKey(new Date(t));
        // full = simulazione completa (tutte le domande con risposta); i dati vecchi senza il campo valgono come complete
        const rec = { t, d, sp: String(e.sp || '').slice(0, 40), n, ok: Math.min(nn(e.ok), n), pass: !!e.pass, full: e.full === undefined ? true : !!e.full };
        const sec = Math.min(nn(e.sec), 86400);
        if(sec) rec.sec = sec;
        r.exams.push(rec);
      });
      r.exams.sort((x, y) => x.t - y.t);
      r.exams = r.exams.slice(-500);
    }
    if(o.mat && typeof o.mat === 'object'){
      for(const k of ['1','2','3','4','5','6','7','8','9']){
        const v = o.mat[k];
        if(v && typeof v === 'object'){ const a = nn(v.a); if(a) r.mat[k] = { a, ok: Math.min(nn(v.ok), a) }; }
      }
    }
    return r;
  }

  let cache = null;
  function load(){
    if(cache) return cache;
    try{
      const raw = localStorage.getItem(STATS_KEY);
      cache = raw ? sanitize(JSON.parse(raw)) : empty();
    }catch(e){ cache = empty(); }
    return cache;
  }
  function save(){ try{ localStorage.setItem(STATS_KEY, JSON.stringify(cache)); }catch(e){} }

  // Chiede al browser di non cancellare i dati (utile soprattutto fuori dalla schermata Home)
  try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(e){}

  /* ---- registrazione ---- */
  // Conta solo il primo tentativo su ogni domanda della sessione
  function record(isReview, correct, materiaKey){
    const s = load();
    const k = dayKey();
    const d = s.days[k] || (s.days[k] = { a: 0, ok: 0, ra: 0, rok: 0 });
    if(isReview){
      d.ra++; if(correct) d.rok++;
    }else{
      d.a++; if(correct) d.ok++;
      const m = s.mat[materiaKey] || (s.mat[materiaKey] = { a: 0, ok: 0 });
      m.a++; if(correct) m.ok++;
    }
    save();
  }
  // secs = durata della simulazione in secondi (facoltativa)
  function recordExam(sp, n, ok, pass, blanks, secs){
    const s = load();
    const rec = { t: Date.now(), d: dayKey(), sp: String(sp || ''), n, ok, pass: !!pass, full: !blanks };
    if(secs > 0) rec.sec = Math.min(Math.round(secs), 86400);
    s.exams.push(rec);
    s.exams = s.exams.slice(-500);
    save();
  }

  /* ---- serie ----
     Un giorno conta per la serie solo se hai completato almeno una simulazione d'esame
     (tutte le domande con risposta, poi «Verifica risultati»). */
  const total = d => d ? (d.a + d.ra) : 0;
  function examsOn(key, fullOnly){ return load().exams.filter(e => e.d === key && (!fullOnly || e.full)); }
  function todayExams(){ return examsOn(dayKey(), true).length; }
  function hasData(){ const s = load(); return Object.keys(s.days).length > 0 || s.exams.length > 0; }

  function streaks(){
    const s = load();
    const act = new Set();
    s.exams.forEach(e => { if(e.full) act.add(dayNum(e.d)); });
    const sorted = Array.from(act).sort((x, y) => x - y);
    let best = 0, run = 0, prev = null;
    sorted.forEach(n=>{
      run = (prev !== null && n === prev + 1) ? run + 1 : 1;
      if(run > best) best = run;
      prev = n;
    });
    const today = dayNum(dayKey());
    const todayDone = act.has(today);
    let cur = 0, c = todayDone ? today : today - 1;
    while(act.has(c)){ cur++; c--; }
    return { current: cur, best, activeDays: act.size, todayDone };
  }

  /* ---- andamento ---- */
  function range(fromNum, toNum){
    const s = load();
    let a = 0, ok = 0;
    for(let n = fromNum; n <= toNum; n++){
      const d = s.days[keyFromNum(n)];
      if(d){ a += d.a; ok += d.ok; }
    }
    return { a, ok };
  }
  // Ultimi 7 giorni contro i 7 precedenti (servono almeno 10 risposte per lato)
  function trend(){
    const t = dayNum(dayKey());
    const cur = range(t - 6, t), prev = range(t - 13, t - 7);
    const p = r => r.a ? Math.round(r.ok / r.a * 100) : null;
    return { cur: p(cur), curA: cur.a, prev: p(prev), prevA: prev.a, enough: cur.a >= 10 && prev.a >= 10 };
  }
  // Precisione a finestra mobile di 7 giorni, un punto per ogni giorno con quiz
  function rolling(nDays){
    const s = load(), today = dayNum(dayKey()), out = [];
    for(let i = 0; i < nDays; i++){
      const dn = today - (nDays - 1 - i), key = keyFromNum(dn), d = s.days[key];
      if(!d || !d.a) continue;
      const w = range(dn - 6, dn);
      out.push({ i, key, a: d.a, ok: d.ok, wa: w.a, wok: w.ok, pct: Math.round(w.ok / w.a * 100) });
    }
    return out;
  }

  /* ---- esportazione / importazione / azzeramento ---- */
  function exportObject(){
    const s = load();
    return { app: 'esame-vds', v: 1, exported: new Date().toISOString(), days: s.days, exams: s.exams, mat: s.mat, stars: Stars.all() };
  }
  // Unisce i dati del file a quelli presenti (per ogni giorno vale il valore più alto: importare due volte lo stesso file non duplica nulla)
  function importMerge(obj){
    const inc = sanitize(obj), s = load();
    let newDays = 0, newExams = 0;
    for(const [k, v] of Object.entries(inc.days)){
      const c = s.days[k];
      if(!c){ s.days[k] = v; newDays++; }
      else{
        c.a = Math.max(c.a, v.a); c.ok = Math.min(Math.max(c.ok, v.ok), c.a);
        c.ra = Math.max(c.ra, v.ra); c.rok = Math.min(Math.max(c.rok, v.rok), c.ra);
      }
    }
    const seen = new Set(s.exams.map(e => e.t + '|' + e.sp));
    inc.exams.forEach(e=>{ if(!seen.has(e.t + '|' + e.sp)){ s.exams.push(e); newExams++; } });
    s.exams.sort((x, y) => x.t - y.t); s.exams = s.exams.slice(-500);
    for(const [k, v] of Object.entries(inc.mat)){
      const c = s.mat[k];
      if(!c) s.mat[k] = v; else { c.a = Math.max(c.a, v.a); c.ok = Math.min(Math.max(c.ok, v.ok), c.a); }
    }
    save();
    const newStars = Stars.merge(obj.stars);
    return { newDays, newExams, newStars };
  }
  function reset(){ cache = empty(); save(); }

  // 83 -> "01:23", 3725 -> "1:02:05"
  function fmtDur(secs){
    secs = Math.max(0, Math.floor(secs || 0));
    const h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), x = secs % 60;
    const mm = String(m).padStart(2, '0'), ss = String(x).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  return { dayKey, dayNum, keyFromNum, keyToDate, load, record, recordExam, fmtDur, examsOn, todayExams, hasData,
           streaks, trend, rolling, exportObject, importMerge, reset, total };
})();


/* ==========================================================
   INTERFACCIA STATISTICHE
   ========================================================== */
const StatsUI = (function(){
  const pl = (n, s, p) => n === 1 ? s : p;
  const fmtDay = (key, opts) => Stats.keyToDate(key).toLocaleDateString('it-IT', opts);
  const SVG_FLAME = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c.6 3.2-1.8 4.6-3.2 6.6C7.4 11.6 7 13 7 14.4a5 5 0 0 0 10 0c0-1.7-.7-3-1.7-4.2-.4 1.1-1.2 1.8-2.1 2 .6-3.1-.2-6.8-1.2-9.2z"/></svg>';
  const SVG_CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const SVG_CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

  function goStats(){ state.screen = 'stats'; render(); }

  const dayWord = n => n + ' ' + pl(n, 'giorno', 'giorni');

  /* ---- scheda nella home ---- */
  function homeCard(){
    const st = Stats.streaks();
    let title, sub;
    if(st.todayDone){
      title = dayWord(st.current) + ' di fila';
      sub = 'Simulazione d\'esame di oggi completata';
    }else if(st.current > 0){
      title = dayWord(st.current) + ' di fila';
      sub = 'Completa una simulazione d\'esame oggi per non perdere la serie';
    }else if(Stats.hasData()){
      title = 'Riparti oggi';
      sub = 'Completa una simulazione d\'esame per iniziare una nuova serie';
    }else{
      title = 'Inizia la tua serie';
      sub = 'Completa una simulazione d\'esame al giorno';
    }
    const b = document.createElement('button');
    b.className = 'streak-card' + (st.todayDone ? ' done' : '');
    b.id = 'streakCard';
    b.innerHTML = `
      <span class="streak-flame">${SVG_FLAME}</span>
      <span class="streak-text">
        <b>${title}</b>
        <span>${sub}</span>
      </span>
      <span class="streak-go" aria-hidden="true">${SVG_CHEV}</span>
    `;
    b.setAttribute('aria-label', 'Statistiche e serie giornaliera');
    b.addEventListener('click', goStats);
    return b;
  }

  /* ---- riga nei risultati ---- */
  // opts: { exam: è una simulazione d'esame, blanks: domande senza risposta }
  function resultNote(opts){
    const st = Stats.streaks();
    const d = document.createElement('div');
    let msg, done = false;
    if(opts.exam && opts.blanks === 0){
      msg = 'Simulazione completa · serie di ' + dayWord(st.current); done = true;
    }else if(opts.exam){
      msg = 'Simulazione incompleta (' + opts.blanks + ' senza risposta): non conta per la serie.';
      done = st.todayDone;
    }else if(st.todayDone){
      msg = 'Serie di ' + dayWord(st.current) + ' · la simulazione di oggi è già completata'; done = true;
    }else{
      msg = 'Per la serie serve una simulazione d\'esame completa oggi.';
    }
    d.className = 'streak-note' + (done ? ' done' : '');
    d.innerHTML = `<span class="streak-flame sm">${SVG_FLAME}</span><span class="txt"></span><button class="link-btn" type="button">Statistiche</button>`;
    d.querySelector('.txt').textContent = msg;
    d.querySelector('button').addEventListener('click', goStats);
    return d;
  }

  /* ---- grafici (SVG disegnato alla larghezza reale del contenitore) ---- */
  const NS = 'http://www.w3.org/2000/svg';
  function tipRows(rows){
    return rows.map(r=>{
      const row = document.createElement('div');
      row.className = r.strong ? 'tip-strong' : 'tip-row';
      row.textContent = r.text;
      return row;
    });
  }

  // cfg: { pts:[{xi, v, color, rows:[{text,strong}]}], nx, xTicks:[{xi,label}], refLabel, label }
  function drawChart(wrap, cfg){
    wrap.innerHTML = '';
    const W = Math.max(260, Math.floor(wrap.clientWidth || 300)), H = 168;
    const padL = 38, padR = 14, padT = 12, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const vals = cfg.pts.map(p => p.v);
    let lo = Math.floor((Math.min(...vals) - 5) / 10) * 10;
    lo = Math.max(0, Math.min(70, lo));
    const span = 100 - lo;
    const ticks = span >= 40 ? [lo, Math.round((lo + 100) / 20) * 10, 100] : [lo, 100];
    const yP = v => padT + (1 - (v - lo) / span) * plotH;
    const xP = xi => padL + (cfg.nx <= 1 ? plotW / 2 : xi / (cfg.nx - 1) * plotW);
    cfg.pts.forEach(p => { p.x = xP(p.xi); p.y = yP(p.v); });

    let s = `<svg class="chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${cfg.label}">`;
    ticks.forEach(t=>{
      s += `<line class="gl" x1="${padL}" x2="${W - padR}" y1="${yP(t)}" y2="${yP(t)}"/>`;
      s += `<text class="ax" x="${padL - 7}" y="${yP(t) + 3.5}" text-anchor="end">${t}%</text>`;
    });
    // soglia d'esame: tratteggiata, in colore secondario
    s += `<line class="refl" x1="${padL}" x2="${W - padR}" y1="${yP(90)}" y2="${yP(90)}"/>`;
    s += `<text class="ax refx" x="${padL + 4}" y="${yP(90) - 5}" text-anchor="start">${cfg.refLabel}</text>`;
    if(cfg.pts.length > 1){
      s += `<polyline class="ln" points="${cfg.pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')}"/>`;
    }
    cfg.xTicks.forEach((t, i)=>{
      const anchor = cfg.xTicks.length === 1 ? 'middle' : (i === 0 ? 'start' : (i === cfg.xTicks.length - 1 ? 'end' : 'middle'));
      s += `<text class="ax" x="${xP(t.xi)}" y="${H - 7}" text-anchor="${anchor}">${t.label}</text>`;
    });
    s += `<line class="cross" x1="0" x2="0" y1="${padT}" y2="${padT + plotH}" style="display:none"/>`;
    cfg.pts.forEach(p=>{
      s += `<circle class="pt" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" style="fill:${p.color || 'var(--amber)'}"/>`;
    });
    s += `<circle class="hl" r="8" style="display:none"/>`;
    s += `<rect class="hit" x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;
    s += `</svg><div class="chart-tip" hidden></div>`;
    wrap.innerHTML = s;

    const svg = wrap.querySelector('svg'), tip = wrap.querySelector('.chart-tip');
    const cross = svg.querySelector('.cross'), hl = svg.querySelector('.hl'), hit = svg.querySelector('.hit');
    function show(clientX){
      const x = clientX - svg.getBoundingClientRect().left;
      let best = cfg.pts[0];
      cfg.pts.forEach(p => { if(Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
      cross.setAttribute('x1', best.x); cross.setAttribute('x2', best.x); cross.style.display = '';
      hl.setAttribute('cx', best.x); hl.setAttribute('cy', best.y); hl.style.display = '';
      tip.replaceChildren(...tipRows(best.rows));
      tip.hidden = false;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let left = Math.min(Math.max(best.x - tw / 2, 0), W - tw);
      let top = best.y - th - 12;
      if(top < 0) top = best.y + 14;
      tip.style.left = left + 'px'; tip.style.top = top + 'px';
    }
    function hide(){ cross.style.display = 'none'; hl.style.display = 'none'; tip.hidden = true; }
    hit.addEventListener('pointerdown', e => show(e.clientX));
    hit.addEventListener('pointermove', e => { if(e.pointerType === 'mouse' || e.buttons) show(e.clientX); });
    hit.addEventListener('pointerleave', e => { if(e.pointerType === 'mouse') hide(); });
    document.addEventListener('pointerdown', e => { if(!wrap.contains(e.target)) hide(); });
  }

  function accuracyChart(wrap){
    const pts = Stats.rolling(30);
    if(!pts.length){
      wrap.innerHTML = '<div class="chart-empty">Nessuna risposta negli ultimi 30 giorni.</div>';
      return;
    }
    const first = pts[0], last = pts[pts.length - 1];
    drawChart(wrap, {
      nx: 30,
      refLabel: 'obiettivo 90%',
      label: 'Precisione a 7 giorni, ultimi 30 giorni: dal ' + first.pct + '% al ' + last.pct + '%',
      xTicks: [
        { xi: 0, label: fmtDay(Stats.keyFromNum(Stats.dayNum(Stats.dayKey()) - 29), { day: 'numeric', month: 'short' }) },
        { xi: 14, label: fmtDay(Stats.keyFromNum(Stats.dayNum(Stats.dayKey()) - 15), { day: 'numeric', month: 'short' }) },
        { xi: 29, label: 'oggi' },
      ],
      pts: pts.map(p => ({
        xi: p.i, v: p.pct,
        rows: [
          { text: fmtDay(p.key, { weekday: 'short', day: 'numeric', month: 'short' }) },
          { text: p.pct + '% corrette (7 giorni)', strong: true },
          { text: 'Quel giorno: ' + p.ok + '/' + p.a + ' · ' + Math.round(p.ok / p.a * 100) + '%' },
        ],
      })),
    });
  }

  function examChart(wrap, exams){
    const last = exams.slice(-20);
    drawChart(wrap, {
      nx: Math.max(last.length, 2),
      refLabel: 'idoneità 90%',
      label: 'Ultime ' + last.length + ' simulazioni d\'esame',
      xTicks: last.length > 1
        ? [
            { xi: 0, label: fmtDay(last[0].d, { day: 'numeric', month: 'short' }) },
            { xi: last.length - 1, label: fmtDay(last[last.length - 1].d, { day: 'numeric', month: 'short' }) },
          ]
        : [{ xi: 0.5, label: fmtDay(last[0].d, { day: 'numeric', month: 'short' }) }],
      pts: last.map((e, i)=>{
        const v = Math.round(e.ok / e.n * 100);
        return {
          xi: last.length > 1 ? i : 0.5, v,
          color: e.pass ? 'var(--green)' : 'var(--red)',
          rows: [
            { text: fmtDay(e.d, { weekday: 'short', day: 'numeric', month: 'short' }) },
            { text: v + '% · ' + (e.pass ? 'Idoneo' : 'Non idoneo'), strong: true },
            { text: e.ok + '/' + e.n + ' esatte' },
          ],
        };
      }),
    });
  }

  /* ---- calendario ---- */
  let cal = null;   // { y, m (0-11), sel }
  function drawCalendar(box){
    const s = Stats.load(), todayKey = Stats.dayKey();
    const t = new Date();
    const first = new Date(cal.y, cal.m, 1, 12);
    const nDays = new Date(cal.y, cal.m + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;          // la settimana parte da lunedì
    const isCurrent = cal.y === t.getFullYear() && cal.m === t.getMonth();
    let activeCount = 0;
    let cells = '';
    for(let i = 0; i < lead; i++) cells += '<span class="cal-day empty"></span>';
    for(let d = 1; d <= nDays; d++){
      const key = cal.y + '-' + String(cal.m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const tot = Stats.total(s.days[key]);
      const full = Stats.examsOn(key, true).length;
      let cls = 'cal-day';
      if(full){ cls += ' on'; activeCount++; }
      else if(tot > 0 || Stats.examsOn(key).length) cls += ' part';
      if(key === todayKey) cls += ' today';
      if(key > todayKey) cls += ' future';
      if(key === cal.sel) cls += ' sel';
      const label = fmtDay(key, { day: 'numeric', month: 'long' }) + ': ' + (full ? 'simulazione d\'esame completata' : (tot ? tot + ' domande' : 'nessun quiz'));
      cells += `<button type="button" class="${cls}" data-key="${key}" aria-label="${label}"${key > todayKey ? ' disabled' : ''}>${d}</button>`;
    }
    const monthName = first.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
    box.innerHTML = `
      <div class="cal-head">
        <div>
          <div class="cal-title">${monthName}</div>
          <div class="cal-sub">${activeCount} ${pl(activeCount, 'giorno', 'giorni')} con simulazione completa</div>
        </div>
        <div class="cal-nav">
          <button type="button" class="icon-btn" id="calPrev" aria-label="Mese precedente"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>
          <button type="button" class="icon-btn" id="calNext" aria-label="Mese successivo"${isCurrent ? ' disabled' : ''}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>
        </div>
      </div>
      <div class="cal-grid">
        ${['L','M','M','G','V','S','D'].map(x => `<span class="cal-dow">${x}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-detail" id="calDetail" aria-live="polite"></div>
      <div class="cal-legend">
        <span><i class="lg on"></i>simulazione d'esame completa</span>
        <span><i class="lg part"></i>solo altri quiz</span>
      </div>`;
    const detail = box.querySelector('#calDetail');
    function showDetail(key){
      const d = s.days[key];
      const day = fmtDay(key, { weekday: 'long', day: 'numeric', month: 'long' });
      const ex = Stats.examsOn(key);
      if((!d || !Stats.total(d)) && !ex.length){ detail.textContent = day + ': nessun quiz.'; return; }
      const parts = [];
      const full = ex.filter(e => e.full).length, partial = ex.length - full;
      if(full) parts.push(full + ' ' + pl(full, 'simulazione completa', 'simulazioni complete'));
      if(partial) parts.push(partial + ' ' + pl(partial, 'simulazione incompleta', 'simulazioni incomplete'));
      if(d && d.a) parts.push(d.a + ' ' + pl(d.a, 'domanda', 'domande') + ' · ' + Math.round(d.ok / d.a * 100) + '% corrette');
      if(d && d.ra) parts.push(d.ra + ' ' + pl(d.ra, 'errore ripassato', 'errori ripassati'));
      detail.textContent = day + ': ' + parts.join(' · ') + '.';
    }
    if(cal.sel && cal.sel.startsWith(cal.y + '-' + String(cal.m + 1).padStart(2, '0'))) showDetail(cal.sel);
    else detail.textContent = 'Tocca un giorno per vedere i dettagli.';
    box.querySelectorAll('.cal-day[data-key]').forEach(b=>{
      b.addEventListener('click', ()=>{
        cal.sel = b.dataset.key;
        box.querySelectorAll('.cal-day.sel').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        showDetail(cal.sel);
      });
    });
    box.querySelector('#calPrev').addEventListener('click', ()=>{
      cal.m--; if(cal.m < 0){ cal.m = 11; cal.y--; }
      drawCalendar(box);
    });
    box.querySelector('#calNext').addEventListener('click', ()=>{
      if(isCurrent) return;
      cal.m++; if(cal.m > 11){ cal.m = 0; cal.y++; }
      drawCalendar(box);
    });
  }

  /* ---- esportazione / importazione ---- */
  async function exportStats(msgEl){
    const text = JSON.stringify(Stats.exportObject(), null, 1);
    const name = 'esame-vds-statistiche-' + Stats.dayKey() + '.json';
    try{
      const file = new File([text], name, { type: 'application/json' });
      if(navigator.canShare && navigator.canShare({ files: [file] })){
        await navigator.share({ files: [file], title: 'Statistiche Esame VDS' });
        msgEl.textContent = 'Statistiche esportate.';
        return;
      }
    }catch(e){
      if(e && e.name === 'AbortError') return;     // l'utente ha chiuso il foglio di condivisione
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    msgEl.textContent = 'File ' + name + ' scaricato.';
  }

  let pendingMsg = '';

  /* ---- schermata ---- */
  function renderScreen(){
    const s = Stats.load();
    const st = Stats.streaks(), tr = Stats.trend();
    const todayN = Stats.todayExams();
    const t = new Date();
    if(!cal) cal = { y: t.getFullYear(), m: t.getMonth(), sel: Stats.dayKey() };

    // andamento
    let trendHead;
    if(tr.cur === null) trendHead = '<div class="trend-head"><span class="trend-sub">Nessuna risposta negli ultimi 7 giorni.</span></div>';
    else{
      let delta = '';
      if(tr.enough){
        const diff = tr.cur - tr.prev;
        if(diff === 0) delta = '<span class="delta flat">= come i 7 giorni precedenti (' + tr.prev + '%)</span>';
        else delta = '<span class="delta ' + (diff > 0 ? 'up' : 'down') + '">' + (diff > 0 ? '▲ +' : '▼ −') + Math.abs(diff) + ' punti rispetto ai 7 giorni precedenti (' + tr.prev + '%)</span>';
      }else{
        delta = '<span class="delta flat">Il confronto con la settimana prima compare dopo 10 risposte per periodo.</span>';
      }
      trendHead = `<div class="trend-head"><div class="trend-big"><b>${tr.cur}%</b><span>corrette negli ultimi 7 giorni · ${tr.curA} ${pl(tr.curA, 'risposta', 'risposte')}</span></div>${delta}</div>`;
    }

    // materie
    const mats = Object.keys(s.mat).map(k => ({ k, ...s.mat[k], p: Math.round(s.mat[k].ok / s.mat[k].a * 100) })).sort((a, b) => a.p - b.p);
    const refSp = QUIZ_DATA.specialita[Object.keys(QUIZ_DATA.specialita)[0]];
    const matRows = mats.map(m => `
      <div class="mat-row" title="${m.ok}/${m.a} esatte">
        <span class="mat-name">${m.k}. ${escapeHtml(refSp.materie[m.k] ? refSp.materie[m.k].nome : 'Materia ' + m.k)}</span>
        <span class="mat-bar"><i style="width:${m.p}%"></i></span>
        <span class="mat-val">${m.p}%</span>
        <span class="mat-n">${m.a} ${pl(m.a, 'risposta', 'risposte')}</span>
      </div>`).join('');

    // simulazioni
    const exams = s.exams;
    const passN = exams.filter(e => e.pass).length;
    const best = exams.length ? Math.max(...exams.map(e => Math.round(e.ok / e.n * 100))) : 0;
    const examList = exams.slice(-5).reverse().map(e => {
      const v = Math.round(e.ok / e.n * 100);
      return `<div class="exam-row"><span class="exam-date">${fmtDay(e.d, { day: 'numeric', month: 'short' })}</span><span class="exam-score">${e.ok}/${e.n} · ${v}%${e.sec ? ' · ' + Stats.fmtDur(e.sec) : ''}</span><span class="exam-badge ${e.pass ? 'pass' : 'fail'}">${e.pass ? 'Idoneo' : 'Non idoneo'}</span></div>`;
    }).join('');

    const el = document.createElement('div');
    el.className = 'screen stats-screen';
    el.innerHTML = `
      <div class="eyebrow">Statistiche</div>
      <h1 class="screen-title">I tuoi progressi</h1>
      <p class="screen-sub">Salvate su questo dispositivo. In fondo alla pagina le puoi esportare per tenerne una copia.</p>

      <div class="stat-tiles">
        <div class="tile ${st.current > 0 ? 'hot' : ''}"><b>${st.current}</b><span>${pl(st.current, 'giorno', 'giorni')} di fila</span></div>
        <div class="tile"><b>${st.best}</b><span>record</span></div>
        <div class="tile"><b>${st.activeDays}</b><span>giorni con simulazione</span></div>
      </div>

      <div class="stat-card">
        <div class="goal-top"><span>Oggi</span><b>${todayN ? (todayN === 1 ? '1 simulazione completa' : todayN + ' simulazioni complete') : 'nessuna simulazione completa'}</b>${st.todayDone ? `<span class="goal-ok">${SVG_CHECK} fatto</span>` : ''}</div>
        <p class="backup-text" style="margin:10px 0 0">${st.todayDone
          ? 'La serie di oggi è al sicuro.'
          : 'La serie avanza con una simulazione d\'esame completa al giorno: rispondi a tutte le domande e premi «Verifica risultati».'}</p>
        ${st.todayDone ? '' : '<button type="button" class="btn btn-primary btn-block" id="btnGoExam" style="margin-top:14px">Vai alle simulazioni</button>'}
      </div>

      <div class="section-label">Andamento</div>
      <div class="stat-card">
        ${trendHead}
        <div class="chart-title">Precisione a 7 giorni · ultimi 30 giorni</div>
        <div class="chart-wrap" id="chartAcc"></div>
      </div>

      <div class="section-label">Calendario</div>
      <div class="stat-card cal-card" id="calBox"></div>

      <div class="section-label">Simulazioni d'esame</div>
      <div class="stat-card">
        ${exams.length ? `
          <div class="trend-head"><div class="trend-big"><b>${passN}/${exams.length}</b><span>${pl(exams.length, 'simulazione idonea', 'simulazioni idonee')} · migliore ${best}%</span></div></div>
          <div class="chart-title">Ultime ${Math.min(20, exams.length)} simulazioni</div>
          <div class="chart-wrap" id="chartExam"></div>
          <div class="exam-list">${examList}</div>
        ` : '<div class="chart-empty">Nessuna simulazione verificata. Dopo aver premuto «Verifica risultati» in una simulazione d\'esame il risultato compare qui.</div>'}
      </div>

      ${mats.length ? `<div class="section-label">Materie · dalla più debole</div><div class="stat-card">${matRows}</div>` : ''}

      <div class="section-label">Copia dei dati</div>
      <div class="stat-card">
        <p class="backup-text">Statistiche e domande con stella stanno solo in questa app, su questo dispositivo. Esportale in un file per tenerne una copia o per spostarle altrove; con «Importa» le riunisci a quelle presenti.</p>
        <div class="backup-btns">
          <button type="button" class="btn btn-primary" id="btnExport">Esporta</button>
          <button type="button" class="btn" id="btnImport">Importa</button>
          <button type="button" class="btn btn-danger-outline" id="btnReset">Azzera</button>
        </div>
        <input type="file" id="fileImport" accept=".json,application/json" hidden>
        <div class="stats-msg" id="statsMsg" role="status" aria-live="polite"></div>
      </div>
    `;
    $main.appendChild(el);

    const msg = el.querySelector('#statsMsg');
    if(pendingMsg){ msg.textContent = pendingMsg; pendingMsg = ''; }

    // grafici (disegnati dopo l'inserimento, per conoscere la larghezza)
    const drawCharts = () => {
      accuracyChart(el.querySelector('#chartAcc'));
      if(exams.length) examChart(el.querySelector('#chartExam'), exams);
    };
    drawCharts();
    el._redraw = drawCharts;
    drawCalendar(el.querySelector('#calBox'));

    const goExam = el.querySelector('#btnGoExam');
    if(goExam) goExam.addEventListener('click', goHome);
    el.querySelector('#btnExport').addEventListener('click', () => exportStats(msg));
    const file = el.querySelector('#fileImport');
    el.querySelector('#btnImport').addEventListener('click', () => file.click());
    file.addEventListener('change', async ()=>{
      const f = file.files && file.files[0];
      file.value = '';
      if(!f) return;
      try{
        const r = Stats.importMerge(JSON.parse(await f.text()));
        pendingMsg = 'Importazione riuscita: ' + r.newDays + ' ' + pl(r.newDays, 'giorno nuovo', 'giorni nuovi') + ', ' + r.newExams + ' ' + pl(r.newExams, 'simulazione nuova', 'simulazioni nuove') + ', ' + r.newStars + ' ' + pl(r.newStars, 'stella nuova', 'stelle nuove') + '.';
        render();
      }catch(e){
        msg.textContent = 'Non riesco a leggere questo file: serve un file esportato da questa app.';
      }
    });
    el.querySelector('#btnReset').addEventListener('click', ()=>{
      if(!confirm('Cancellare tutte le statistiche salvate su questo dispositivo? Le domande con stella restano. Non si può annullare.')) return;
      Stats.reset();
      pendingMsg = 'Statistiche azzerate.';
      render();
    });
  }

  // ridisegna i grafici se la larghezza cambia (rotazione, finestra ridimensionata)
  let rz = null;
  window.addEventListener('resize', ()=>{
    clearTimeout(rz);
    rz = setTimeout(()=>{
      if(state.screen !== 'stats') return;
      const el = document.querySelector('.stats-screen');
      if(el && el._redraw) el._redraw();
    }, 150);
  });

  return { renderScreen, homeCard, resultNote };
})();
