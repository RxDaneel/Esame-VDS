/* ==========================================================
   ESAME VDS — logica applicativa
   Dati e regole di correzione ricostruiti dall'app originale.
   ========================================================== */

const MATERIA_ORDER = ["1","2","3","4","5","6","7","8","9"];

// Versione dell'app. BUILD va aggiornato ad ogni pubblicazione, insieme a version.json
const APP_VERSION = '3.0';
const BUILD = '20261222084639';
function buildLabel(b){
  return b.slice(6,8) + '/' + b.slice(4,6) + '/' + b.slice(0,4) + ' ' + b.slice(8,10) + ':' + b.slice(10,12);
}

const state = {
  screen: "specialty",
  specialtyKey: null,
  mode: null,          // "esame" | "materia"
  materiaKey: null,
  randomOrder: localStorage.getItem('vds_random_order') === '1',
  questions: [],        // [{materiaKey, materiaNome, domanda, opzioni, esatta, figura}]
  answers: [],           // parallel array, null = non risposta
  index: 0,
  verified: false,
  isReview: false,       // true = sessione di ripasso dei soli errori
  examStart: null,       // simulazione d'esame: istante di inizio (ms)
  examEnd: null,         // ... e di verifica (ms); null = in corso
};

const $main = document.getElementById('main');

/* ---------------- LAYOUT AUTOMATICO (web / telefono) ---------------- */

function detectDevice(){
  const small = window.innerWidth < 760;
  const phoneLandscape = window.innerHeight < 500 && window.matchMedia('(pointer: coarse)').matches;
  return (small || phoneLandscape) ? 'mobile' : 'web';
}
let currentDevice = null;
function applyDeviceClass(){
  currentDevice = detectDevice();
  document.body.classList.toggle('device-web', currentDevice === 'web');
  document.body.classList.toggle('device-mobile', currentDevice === 'mobile');
}
window.addEventListener('resize', ()=>{
  if(detectDevice() !== currentDevice) render();
});

/* ---------------- TEMA ---------------- */

const THEME_COLORS = { base: '#000000', light: '#F3F1EA' };
function getTheme(){
  try{ return localStorage.getItem('vds_theme') === 'light' ? 'light' : 'base'; }catch(e){ return 'base'; }
}
function applyTheme(theme){
  if(theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', THEME_COLORS[theme] || THEME_COLORS.base);
  document.querySelectorAll('.theme-opt').forEach(b=>{
    const on = b.dataset.theme === theme;
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.classList.toggle('on', on);
  });
}
function setTheme(theme){
  try{ localStorage.setItem('vds_theme', theme); }catch(e){}
  applyTheme(theme);
}

/* ---------------- BARRA IN ALTO + IMPOSTAZIONI ---------------- */

document.getElementById('btnHome').addEventListener('click', goHome);
document.getElementById('btnSettings').addEventListener('click', ()=>{
  document.getElementById('infoOverlay').hidden = false;
});
document.getElementById('btnCloseInfo').addEventListener('click', ()=>{
  document.getElementById('infoOverlay').hidden = true;
});
document.getElementById('infoOverlay').addEventListener('click', e=>{
  if(e.target.id === 'infoOverlay') e.currentTarget.hidden = true;
});
document.querySelectorAll('.theme-opt').forEach(b=>{
  b.addEventListener('click', ()=> setTheme(b.dataset.theme));
});
document.getElementById('appVersion').textContent = 'v' + APP_VERSION + ' · ' + buildLabel(BUILD);
applyTheme(getTheme());

/* ---------------- PALLINI NEUTRI ----------------
   Opzione: i pallini restano ma sono tutti grigi, senza dire se la risposta è giusta o sbagliata.
   Il colore lo decide il CSS (body.dots-neutral), quindi vale subito, anche a quiz in corso. */
function getDotsNeutral(){
  try{ return localStorage.getItem('vds_dots_neutral') === '1'; }catch(e){ return false; }
}
function applyDotsNeutral(on){
  document.body.classList.toggle('dots-neutral', on);
  const t = document.getElementById('toggleDots');
  if(!t) return;
  t.setAttribute('aria-pressed', on ? 'true' : 'false');
  t.querySelector('.toggle-switch').classList.toggle('on', on);
}
document.getElementById('toggleDots').addEventListener('click', ()=>{
  const on = !getDotsNeutral();
  try{ localStorage.setItem('vds_dots_neutral', on ? '1' : '0'); }catch(e){}
  applyDotsNeutral(on);
});
applyDotsNeutral(getDotsNeutral());

/* ---------------- TIMER DELLA SIMULAZIONE ----------------
   Cronometro che parte con l'esame e si ferma alla verifica. Si calcola dall'orologio (non
   conta i "tick"), così resta giusto anche se l'iPhone si blocca o l'app va in background. */
let timerHandle = null;
function examElapsedSecs(){
  if(!state.examStart) return 0;
  return Math.max(0, Math.floor(((state.examEnd || Date.now()) - state.examStart) / 1000));
}
function isExamRun(){ return state.mode === 'esame' && !state.isReview; }
function syncExamTimer(){
  clearInterval(timerHandle); timerHandle = null;
  const box = document.getElementById('examTimer'), txt = document.getElementById('examTimerTxt');
  const show = state.screen === 'quiz' && isExamRun() && !!state.examStart && !state.examEnd;
  box.hidden = !show;
  if(!show) return;
  const tick = ()=>{ txt.textContent = Stats.fmtDur(examElapsedSecs()); };
  tick();
  timerHandle = setInterval(tick, 500);
}
document.addEventListener('visibilitychange', ()=>{
  if(!document.hidden && timerHandle){ document.getElementById('examTimerTxt').textContent = Stats.fmtDur(examElapsedSecs()); }
});

/* ---------------- AGGIORNAMENTO AUTOMATICO ----------------
   GitHub Pages e Safari tengono in memoria la versione vecchia per qualche minuto:
   se version.json indica una build più nuova, scarico di nuovo la pagina e la ricarico.
   Non ricarico durante un quiz, per non perdere le risposte date. */
async function checkUpdate(){
  if(state.screen === 'quiz') return;
  try{
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const { v } = await r.json();
    const slot = v + ':' + Math.floor(Date.now() / 300000);   // al massimo un tentativo ogni 5 minuti
    if(v && v !== BUILD && sessionStorage.getItem('vds.upd') !== slot){
      sessionStorage.setItem('vds.upd', slot);
      await fetch(location.pathname, { cache: 'reload' }).catch(()=>{});
      location.replace(location.pathname + '?v=' + v);
    }
  }catch(e){}
}
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) checkUpdate(); });

function goHome(){
  if(state.screen === 'quiz'){
    if(!confirm('Uscire dalla simulazione in corso? I progressi andranno persi.')) return;
  }
  state.specialtyKey = null;
  state.mode = null;
  state.materiaKey = null;
  state.isReview = false;
  state.screen = 'specialty';
  render();
  checkUpdate();
}

function shuffle(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}
function sample(arr, n){
  return shuffle(arr).slice(0, Math.min(n, arr.length));
}
function pct(part, total){ return total ? Math.round((part/total)*100) : 0; }

/* ---------------- ORDINE DELLE RISPOSTE ----------------
   Le risposte A-D vanno in ordine casuale ogni volta che una domanda entra in una nuova sessione
   (esame, materia, ripasso, stelle): l'ordine resta fisso finché la sessione è aperta, così le
   risposte date non si spostano. L'indice della risposta esatta viene ricalcolato di conseguenza.

   Alcune domande hanno opzioni che rimandano alle altre e perderebbero senso se spostate:
   - tipo A: "le risposte a e b sono corrette", "entrambe le risposte...": domanda lasciata com'è;
   - tipo B: "nessuna delle precedenti", "tutte le risposte sopra elencate": le altre opzioni si
     mescolano e queste restano in fondo, dopo le opzioni a cui si riferiscono. */
const OPT_REF_A = [
  /(^|[\s(•\-–,;:])[A-Da-d]\s*\)/,                                                // "A)" "b)"
  /\b(risposte?|voci|opzioni|punti|alternative|affermazioni|frasi|lettere)\s+(n\.?\s*)?[A-Da-d1-4]\b(?!['’a-zàèéìòù])/i, // "risposte a e b"
  /\b[A-D]\s*(e|ed|o|,|\+|&|\/|con)\s*[A-D]\b/,                                    // "A e B"
  /\b(sia|la|le)\s+[a-d]\s+(che|e)\s+(la\s+)?[a-d]\b/i,
  /\b(entramb[ei]|ambedue|ambo)\s+(le\s+|i\s+|gli\s+|queste\s+|quelle\s+)?(risposte|affermazioni|voci|opzioni|alternative|frasi|precedent\w*|suddett\w*|indicat\w*|elencat\w*|citat\w*|condizioni|cause|fattori|soluzioni|proposte)/i,
  /\b(prime|ultime)\s+(due|tre)\b/i,
];
const OPT_REF_B = [
  /\b(precedent[ei]|suddett[aeio]|summenzionat[aeio]|di cui sopra|qui sopra|appena\s+dett[aeio])\b/i,
  /\bsopra\s*(elencat|indicat|citat|riportat|menzionat|dett|descritt|esposti|esposte|scritt)\w*/i,
  /\b(elencat|indicat|citat|riportat|menzionat|descritt)\w*\s+sopra\b/i,
  /\brisposta\b|\brisposte\b/i,
  /\b(tutt[aei]|nessun[ao]?)\s+(di|delle|degli|dei|tra|fra)\s+(quest[eoi]|quell[eoi]|ess[eoi]|altr[eoi]|tre|due|quattro)\b/i,
  /\b(tutt[aei]|nessun[ao]?)\s+(le|i|gli)\s+(affermazioni|opzioni|alternative|voci|frasi|condizioni)\b/i,
  /^\s*(tutte|tutti|nessuna|nessuno|nessun[ao]?|tutto|entrambe|entrambi)(\s+e\s+(tre|due|quattro))?\s*[.;:]?\s*$/i,
];
// "l'aereo precedente", "nelle tre ore precedenti": "precedente" qui non rimanda alle opzioni
const OPT_REF_SKIP = /\b(ore|ora|aere[oi]|aeromobil\w*|velivol\w*|volo|voli|giorn[oi]|ann[oi]|minut[oi]|second[oi])\s+precedent[ei]/gi;
const optIsRefA = o => OPT_REF_A.some(r => r.test(o));
const optIsRefB = o => { const t = o.replace(OPT_REF_SKIP, ''); return OPT_REF_B.some(r => r.test(t)); };

// copia della domanda con le opzioni mescolate (la risposta esatta segue il suo testo)
function mixOptions(q){
  const n = q.opzioni.length;
  if(n < 2 || q.opzioni.some(optIsRefA)) return q;
  const movable = [], pinned = [];
  q.opzioni.forEach((o, i)=> (optIsRefB(o) ? pinned : movable).push(i));
  const order = shuffle(movable).concat(pinned);
  return {...q, opzioni: order.map(i => q.opzioni[i]), esatta: order.indexOf(q.esatta)};
}

/* ---------------- ROUTER / RENDER ---------------- */

function render(){
  applyDeviceClass();
  $main.innerHTML = '';
  const map = {
    specialty: renderSpecialtyScreen,
    menu: renderMenuScreen,
    subjectPick: renderSubjectPickScreen,
    quiz: renderQuizScreen,
    results: renderResultsScreen,
    stats: StatsUI.renderScreen,
    stars: renderStarsScreen,
  };
  document.body.classList.toggle('on-quiz', state.screen === 'quiz');
  (map[state.screen] || renderSpecialtyScreen)();
  syncExamTimer();
  window.scrollTo(0,0);
}

function currentMateriaName(){
  if(!state.materiaKey) return '';
  return QUIZ_DATA.specialita[state.specialtyKey].materie[state.materiaKey].nome;
}

/* ---------------- SCREEN: SPECIALTY ---------------- */

function renderSpecialtyScreen(){
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <h1 class="screen-title">Scegli la specialità</h1>
    <p class="screen-sub">La banca dati e le quote d'esame corrispondono all'apparecchio VDS scelto, come nel questionario ufficiale.</p>
    <div class="spec-grid" id="specGrid"></div>
    <div class="foot-credit">Ricostruzione fedele del questionario esame_VDS — nuova interfaccia, stessi contenuti</div>
  `;
  $main.appendChild(el);
  const grid = el.querySelector('#specGrid');
  const cards = document.createElement('div');
  cards.className = 'home-cards';
  cards.append(StatsUI.homeCard());
  el.insertBefore(cards, grid);
  Object.entries(QUIZ_DATA.specialita).forEach(([key, sp])=>{
    const btn = document.createElement('button');
    btn.className = 'spec-card';
    const imgUrl = IMAGES[sp.immagine.split('/').pop()];
    btn.innerHTML = `
      <span class="spec-tag">${sp.num_domande_esame} domande</span>
      <span class="spec-img" style="background-image:url('${imgUrl}')"></span>
      <span class="spec-label">${sp.nome}</span>
    `;
    btn.addEventListener('click', ()=>{
      state.specialtyKey = key;
      state.screen = 'menu';
      render();
    });
    grid.appendChild(btn);
  });
}

/* ---------------- SCREEN: MENU ---------------- */

function renderMenuScreen(){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const starsN = Stars.count();
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <h1 class="screen-title">${sp.nome}</h1>
    <p class="screen-sub">Scegli come vuoi allenarti.</p>
    <div class="mode-grid">
      <button class="mode-card" id="cardEsame">
        <span class="mode-icon">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 13l6-1.5L15 4l2 1-4 8.5 5-1 2 2-7 3-2 5-2-1 1-5-5-2 1-2 4 2z" fill="currentColor"/></svg>
        </span>
        <span class="mode-title">Simula Esame</span>
        <span class="mode-desc">Estrazione casuale delle domande nelle stesse quote per materia dell'esame reale, con verifica finale e idoneità.</span>
        <span class="mode-meta">${sp.num_domande_esame} DOMANDE · SOGLIA ${Math.floor(sp.num_domande_esame/10)} ERRORI</span>
      </button>
      <button class="mode-card" id="cardMateria">
        <span class="mode-icon">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 4h16v16H4z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </span>
        <span class="mode-title">Simula per Materia</span>
        <span class="mode-desc">Tutte le domande di una singola materia, per studiare un argomento alla volta.</span>
        <span class="mode-meta">9 MATERIE DISPONIBILI</span>
      </button>
      <button class="mode-card mode-card-wide" id="cardStars">
        <span class="mode-icon">${starSvg(20)}</span>
        <span class="mode-title">Domande con stella</span>
        <span class="mode-desc">Le domande che hai segnato perché sono difficili: le ripassi tutte insieme, anche se le sai.</span>
        <span class="mode-meta">${starsN ? starsN + (starsN === 1 ? ' DOMANDA' : ' DOMANDE') : 'NESSUNA ANCORA'}</span>
      </button>
    </div>
  `;
  $main.appendChild(el);
  el.querySelector('#cardEsame').addEventListener('click', ()=> startEsame());
  el.querySelector('#cardMateria').addEventListener('click', ()=>{
    state.screen = 'subjectPick';
    render();
  });
  el.querySelector('#cardStars').addEventListener('click', ()=>{
    state.screen = 'stars';
    render();
  });
}

/* ---------------- SCREEN: SUBJECT PICK ---------------- */

function renderSubjectPickScreen(){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <h1 class="screen-title">Scegli la materia</h1>
    <p class="screen-sub">Verranno proposte tutte le domande disponibili per la materia selezionata.</p>
    <button class="toggle-row" id="toggleRandom" aria-pressed="${state.randomOrder}">
      <span class="toggle-row-text">
        <span class="toggle-row-title">Ordine casuale</span>
        <span class="toggle-row-desc">Mescola l'ordine delle domande della materia</span>
      </span>
      <span class="toggle-switch ${state.randomOrder?'on':''}"><span class="toggle-knob"></span></span>
    </button>
    <div class="subject-list" id="subjList"></div>
  `;
  $main.appendChild(el);
  el.querySelector('#toggleRandom').addEventListener('click', ()=>{
    state.randomOrder = !state.randomOrder;
    localStorage.setItem('vds_random_order', state.randomOrder ? '1' : '0');
    render();
  });
  const list = el.querySelector('#subjList');
  MATERIA_ORDER.forEach(k=>{
    const m = sp.materie[k];
    const row = document.createElement('button');
    row.className = 'subject-row';
    row.innerHTML = `
      <span class="num">${k}</span>
      <span class="name">${m.nome}</span>
      <span class="count">${m.numero_domande}</span>
    `;
    row.addEventListener('click', ()=> startMateria(k));
    list.appendChild(row);
  });
}

/* ---------------- QUIZ SETUP ---------------- */

function startEsame(){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const qs = [];
  MATERIA_ORDER.forEach((k, i)=>{
    const materia = sp.materie[k];
    const quota = sp.quote_esame[i];
    const picked = sample(materia.domande, quota);
    picked.forEach(d=> qs.push(mixOptions({materiaKey:k, materiaNome: materia.nome, ...d, qid: Stars.id(d)})));
  });
  state.mode = 'esame';
  state.materiaKey = null;
  state.questions = qs;
  state.answers = new Array(qs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = false;
  state.examStart = Date.now();
  state.examEnd = null;
  state.screen = 'quiz';
  render();
}

function startMateria(k){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const materia = sp.materie[k];
  let ordered = materia.domande;
  if(state.randomOrder) ordered = shuffle(ordered);
  const qs = ordered.map(d=> mixOptions({materiaKey:k, materiaNome: materia.nome, ...d, qid: Stars.id(d)}));
  state.mode = 'materia';
  state.materiaKey = k;
  state.questions = qs;
  state.answers = new Array(qs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = false;
  state.screen = 'quiz';
  render();
}

// domande da ripassare: quelle sbagliate più quelle con la stella (anche se giuste o senza risposta)
function reviewTargets(){
  return state.questions.filter((q,i)=> (state.answers[i] !== null && state.answers[i] !== q.esatta) || Stars.has(q.qid));
}

function startReviewWrong(){
  // nel ripasso le risposte si rimescolano di nuovo
  const wrongQs = reviewTargets().map(mixOptions);
  if(wrongQs.length === 0) return;
  state.questions = wrongQs;
  state.answers = new Array(wrongQs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = true;
  state.screen = 'quiz';
  render();
}

function startStarred(){
  let qs = Stars.entries().map(e=> mixOptions({materiaKey: e.materiaKey, materiaNome: e.materiaNome, ...e.q, qid: e.id}));
  if(qs.length === 0) return;
  if(state.randomOrder) qs = shuffle(qs);
  state.mode = 'stelle';
  state.materiaKey = null;
  state.questions = qs;
  state.answers = new Array(qs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = true;
  state.screen = 'quiz';
  render();
}

/* ---------------- STELLE ---------------- */

const STAR_PATH = '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"/>';
function starSvg(size){
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' + STAR_PATH + '</svg>';
}
function setStarState(btn, on){
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const label = on ? 'Togli la stella da questa domanda' : 'Segna questa domanda con la stella';
  btn.setAttribute('aria-label', label);
  btn.title = label;
}
// Pulsante stella: aggiorna se stesso senza ridisegnare la schermata e avvisa con l'evento 'starchange'
function starButton(qid, small){
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon-btn star-btn' + (small ? ' sm' : '');
  b.innerHTML = starSvg(small ? 17 : 20);
  setStarState(b, Stars.has(qid));
  b.addEventListener('click', e=>{
    e.stopPropagation();
    const on = Stars.toggle(qid);
    setStarState(b, on);
    b.dispatchEvent(new CustomEvent('starchange', { bubbles: true, detail: { qid, on } }));
  });
  return b;
}

// Scheda di una domanda per la revisione: risposta giusta evidenziata, stella per segnarla
function buildReviewItem(q, label, status, answer){
  const item = document.createElement('div');
  item.className = 'review-item';
  item.innerHTML = `
    <div class="review-head">
      ${status ? `<span class="review-status ${status}">${status==='ok'?'✓':status==='no'?'✕':'–'}</span>` : ''}
      <span class="review-label"></span>
    </div>
    <p class="review-q">${escapeHtml(q.domanda)}</p>
    ${q.figura ? `<img class="question-figure" src="${IMAGES['fig'+q.figura+'.jpg']}" alt="Figura ${q.figura}">` : ''}
    <div class="review-opts">
      ${q.opzioni.map((opt,oi)=>{
        let cls = '';
        if(oi===q.esatta) cls='correct';
        else if(oi===answer) cls='wrong';
        return `<div class="review-opt ${cls}"><span class="letter">${String.fromCharCode(65+oi)}</span><span>${escapeHtml(opt)}</span></div>`;
      }).join('')}
    </div>
  `;
  item.querySelector('.review-label').textContent = label;
  item.querySelector('.review-head').appendChild(starButton(q.qid, true));
  return item;
}

function renderStarsScreen(){
  const list = Stars.entries();
  const el = document.createElement('div');
  el.className = 'screen stars-screen';
  el.innerHTML = `
    <div class="eyebrow">Da ripassare</div>
    <h1 class="screen-title">Domande con stella</h1>
    <p class="screen-sub">Le domande che hai segnato perché sono difficili. Entrano nel ripasso dopo ogni verifica, anche se rispondi giusto.</p>
    <div id="starsBody"></div>
  `;
  $main.appendChild(el);
  const body = el.querySelector('#starsBody');
  if(list.length === 0){
    body.innerHTML = '<div class="stat-card"><p class="backup-text" style="margin:0">Nessuna domanda con la stella. Durante un quiz tocca la stella in alto a destra per salvare le domande che vuoi ripassare.</p></div>';
    return;
  }
  const study = document.createElement('button');
  study.className = 'btn btn-primary btn-block';
  study.textContent = 'Ripassa le domande con stella (' + list.length + ')';
  study.addEventListener('click', startStarred);
  body.appendChild(study);
  const note = document.createElement('p');
  note.className = 'review-hint';
  note.textContent = 'Togliendo la stella da una domanda, resta qui finché non esci dalla pagina.';
  body.appendChild(note);

  let lastKey = null, n = 0;
  const counts = {};
  list.forEach(e => { counts[e.materiaKey] = (counts[e.materiaKey] || 0) + 1; });
  list.forEach(e=>{
    if(e.materiaKey !== lastKey){
      lastKey = e.materiaKey; n = 0;
      const lab = document.createElement('div');
      lab.className = 'section-label';
      lab.textContent = e.materiaKey + '. ' + e.materiaNome + ' · ' + counts[e.materiaKey];
      body.appendChild(lab);
    }
    n++;
    body.appendChild(buildReviewItem({ ...e.q, qid: e.id }, n + ' / ' + counts[e.materiaKey], null, null));
  });
}

/* ---------------- SCREEN: QUIZ ---------------- */

function renderQuizScreen(){
  const total = state.questions.length;
  const q = state.questions[state.index];
  const answered = state.answers.filter(a=>a!==null).length;

  const el = document.createElement('div');
  el.className = 'screen screen-quiz';
  const circumference = 2*Math.PI*18;
  const offset = circumference - (pct(state.index+1,total)/100)*circumference;

  el.innerHTML = `
    <div class="quiz-body" id="quizBody">
    <div class="quiz-head">
      <div class="quiz-head-main">
        <div class="materia-chip">${q.materiaNome}</div>
        <div class="quiz-progress-txt">Domanda <b>${state.index+1}</b> / ${total} &nbsp;·&nbsp; risposte date: <b>${answered}</b>/${total}</div>
      </div>
      <div class="gauge-mini">
        <svg width="46" height="46" viewBox="0 0 46 46">
          <circle class="track" cx="23" cy="23" r="18" fill="none" stroke-width="4"/>
          <circle class="fill" cx="23" cy="23" r="18" fill="none" stroke-width="4"
            stroke-linecap="round"
            stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"/>
        </svg>
        <span class="val">${state.index+1}/${total}</span>
      </div>
    </div>

    <div class="progress-track"><div class="progress-fill" style="width:${pct(state.index+1,total)}%"></div></div>

    <div class="question-card">
      <p class="question-text">${escapeHtml(q.domanda)}</p>
      ${q.figura ? `<img class="question-figure" src="${IMAGES['fig'+q.figura+'.jpg']}" alt="Figura ${q.figura}">` : ''}
      <div class="options" id="optionsWrap"></div>
    </div>
    </div>

    <div class="quiz-footer">
      <div class="dotmap" id="dotmap"></div>

      <div class="quiz-nav">
        <div class="side">
          <button class="btn btn-ghost" id="btnPrev" ${state.index===0?'disabled':''}>← Precedente</button>
        <button class="btn btn-ghost" id="btnNext" ${state.index===total-1?'disabled':''}>Successivo →</button>
      </div>
      <button class="btn btn-primary" id="btnVerify">Verifica risultati</button>
      </div>
    </div>
  `;
  $main.appendChild(el);

  const head = el.querySelector('.quiz-head');
  head.insertBefore(starButton(q.qid, false), head.querySelector('.gauge-mini'));

  const optWrap = el.querySelector('#optionsWrap');
  const given = state.answers[state.index];
  q.opzioni.forEach((opt, i)=>{
    const b = document.createElement('button');
    let cls = 'option';
    if(given === i) cls += ' selected';
    if(given !== null){
      if(i === q.esatta) cls += ' correct';
      else if(i === given) cls += ' wrong';
    }
    b.className = cls;
    b.innerHTML = `<span class="letter">${String.fromCharCode(65+i)}</span><span>${escapeHtml(opt)}</span>`;
    b.addEventListener('click', ()=>{
      if(state.answers[state.index] === null) Stats.record(state.isReview, i === q.esatta, q.materiaKey);
      state.answers[state.index] = i;
      if(state.index < total - 1){
        state.index++;
      }
      render();
    });
    optWrap.appendChild(b);
  });

  const dotmap = el.querySelector('#dotmap');
  state.questions.forEach((qq, i)=>{
    const ans = state.answers[i];
    let cls = 'dot';
    if(i===state.index) cls += ' current';
    if(ans !== null) cls += ' answered' + (ans === qq.esatta ? ' correct' : ' wrong');
    const d = document.createElement('button');
    d.className = cls;
    d.title = 'Domanda ' + (i+1);
    d.addEventListener('click', ()=>{ state.index = i; render(); });
    dotmap.appendChild(d);
  });
  // porta il puntino della domanda attuale al centro della mappa (se la mappa scorre)
  const curDot = dotmap.querySelector('.dot.current');
  if(curDot){
    if(dotmap.scrollWidth > dotmap.clientWidth + 1) dotmap.scrollLeft = curDot.offsetLeft - (dotmap.clientWidth - curDot.offsetWidth) / 2;
    if(dotmap.scrollHeight > dotmap.clientHeight + 1) dotmap.scrollTop = curDot.offsetTop - (dotmap.clientHeight - curDot.offsetHeight) / 2;
  }

  el.querySelector('#btnPrev').addEventListener('click', ()=>{ state.index--; render(); });
  el.querySelector('#btnNext').addEventListener('click', ()=>{ state.index++; render(); });
  el.querySelector('#btnVerify').addEventListener('click', ()=>{
    if(isExamRun()){
      const t = tally();
      // la serie giornaliera conta solo con una simulazione completa: avviso se restano domande senza risposta
      if(t.bianche > 0 && !confirm('Hai lasciato ' + t.bianche + (t.bianche === 1 ? ' domanda' : ' domande') + ' senza risposta: la simulazione non conterà per la serie. Verificare lo stesso?')) return;
      state.examEnd = Date.now();   // il cronometro si ferma qui
      if(t.esatte + t.errate > 0) Stats.recordExam(state.specialtyKey, t.total, t.esatte, t.esatte >= t.total - Math.floor(t.total/10), t.bianche, examElapsedSecs());
    }
    state.verified = true;
    state.screen = 'results';
    render();
  });
}

/* ---------------- SCREEN: RESULTS ---------------- */

function tally(){
  const total = state.questions.length;
  let esatte=0, errate=0, bianche=0;
  state.questions.forEach((q,i)=>{
    const a = state.answers[i];
    if(a===null) bianche++;
    else if(a===q.esatta) esatte++;
    else errate++;
  });
  return { total, esatte, errate, bianche };
}

function renderResultsScreen(){
  const { total, esatte, errate, bianche } = tally();
  const maxErrate = Math.floor(total/10);
  const idoneo = esatte >= (total - maxErrate);
  // L'idoneità vale solo per le simulazioni d'esame, non per il ripasso errori né per le singole materie
  const showIdoneo = state.mode === 'esame' && !state.isReview;

  const circumference = 2*Math.PI*58;
  const offset = circumference - (pct(esatte,total)/100)*circumference;

  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <div class="eyebrow">Esito</div>
    <h1 class="screen-title">${state.mode==='stelle' ? 'Risultato ripasso domande con stella' : (state.isReview ? 'Risultato ripasso errori' : (state.mode==='esame' ? 'Risultato simulazione esame' : 'Risultato — ' + currentMateriaName()))}</h1>

    <div class="result-top">
      <div class="gauge-big">
        <svg width="132" height="132" viewBox="0 0 132 132">
          <circle class="track" cx="66" cy="66" r="58" fill="none" stroke-width="9"/>
          <circle class="fill ${showIdoneo ? (idoneo ? 'is-pass' : 'is-fail') : ''}" cx="66" cy="66" r="58" fill="none" stroke-width="9"
            stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"/>
        </svg>
        <div class="center"><b>${pct(esatte,total)}%</b><span>corrette</span></div>
      </div>
      <div class="result-info">
        ${showIdoneo ? `<div class="result-badge ${idoneo?'pass':'fail'}">${idoneo ? 'IDONEO' : 'NON IDONEO'}</div>` : ''}
        <div class="result-stats">
          <div class="stat esatte"><b>${esatte}</b><span>Esatte</span></div>
          <div class="stat errate"><b>${errate}</b><span>Errate</span></div>
          <div class="stat bianche"><b>${bianche}</b><span>Non risposte</span></div>
          ${showIdoneo && state.examStart ? `<div class="stat tempo"><b>${Stats.fmtDur(examElapsedSecs())}</b><span>Tempo</span></div>` : ''}
          <div class="stat stelle"><b id="starCount">0</b><span>Con stella</span></div>
        </div>
      </div>
    </div>

    <div class="review-cta">
      <button class="btn btn-primary" id="btnReviewWrong" hidden></button>
      <p class="review-hint" id="reviewHint" hidden>Il ripasso comprende gli errori e le domande con stella, anche se giuste.</p>
    </div>

    <div class="quiz-nav" style="margin-bottom:8px;">
      <button class="btn btn-ghost" id="btnRetry">↻ Riprova</button>
      <button class="btn btn-ghost" id="btnMenu">${state.mode==='stelle' ? 'Torna alle stelle' : 'Torna al menu'}</button>
    </div>

    <div id="streakSlot" class="result-streak"></div>

    <div class="section-label">Revisione domande</div>
    <div id="reviewList"></div>
  `;
  $main.appendChild(el);

  el.querySelector('#streakSlot').appendChild(StatsUI.resultNote({ exam: showIdoneo, blanks: bianche }));

  const list = el.querySelector('#reviewList');
  state.questions.forEach((q,i)=>{
    const a = state.answers[i];
    const status = a===null ? 'blank' : (a===q.esatta ? 'ok' : 'no');
    list.appendChild(buildReviewItem(q, 'DOMANDA ' + (i+1) + ' · ' + q.materiaNome.toUpperCase(), status, a));
  });

  // pulsante di ripasso: errori + domande con stella (si aggiorna quando metti o togli una stella)
  const btnReview = el.querySelector('#btnReviewWrong'), btnMenu = el.querySelector('#btnMenu');
  function updateReviewBtn(){
    const targets = reviewTargets();
    const n = targets.length;
    const starred = state.questions.filter(q => Stars.has(q.qid)).length;
    const wrongN = state.questions.filter((q,i)=> state.answers[i] !== null && state.answers[i] !== q.esatta).length;
    const wrongOnly = n === wrongN;
    el.querySelector('#starCount').textContent = starred;
    btnReview.hidden = n === 0;
    el.querySelector('#reviewHint').hidden = n === 0 || wrongOnly;
    btnReview.textContent = wrongOnly
      ? 'Ripassa ' + (n === 1 ? '1 errore' : n + ' errori')
      : 'Ripassa ' + n + (n === 1 ? ' domanda' : ' domande');
    btnMenu.classList.toggle('btn-primary', n === 0);
    btnMenu.classList.toggle('btn-ghost', n !== 0);
  }
  updateReviewBtn();
  el.addEventListener('starchange', updateReviewBtn);

  el.querySelector('#btnRetry').addEventListener('click', ()=>{
    if(state.mode==='stelle') startStarred();
    else if(state.mode==='esame') startEsame(); else startMateria(state.materiaKey);
  });
  btnReview.addEventListener('click', startReviewWrong);
  btnMenu.addEventListener('click', ()=>{
    state.screen = state.mode === 'stelle' ? 'stars' : 'menu';
    render();
  });
}

function escapeHtml(s){
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

render();
checkUpdate();
