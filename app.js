/* ==========================================================
   ESAME VDS — logica applicativa
   Dati e regole di correzione ricostruiti dall'app originale.
   ========================================================== */

const MATERIA_ORDER = ["1","2","3","4","5","6","7","8","9"];

// Versione dell'app. BUILD va aggiornato ad ogni pubblicazione, insieme a version.json
const APP_VERSION = '2.2';
const BUILD = '20261220161039';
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
  };
  document.body.classList.toggle('on-quiz', state.screen === 'quiz');
  (map[state.screen] || renderSpecialtyScreen)();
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
    <div class="eyebrow">Passo 1</div>
    <h1 class="screen-title">Scegli la specialità</h1>
    <p class="screen-sub">La banca dati e le quote d'esame corrispondono all'apparecchio VDS scelto, come nel questionario ufficiale.</p>
    <div class="spec-grid" id="specGrid"></div>
    <div class="foot-credit">Ricostruzione fedele del questionario esame_VDS — nuova interfaccia, stessi contenuti</div>
  `;
  $main.appendChild(el);
  const grid = el.querySelector('#specGrid');
  el.insertBefore(StatsUI.homeCard(), grid);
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
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <div class="eyebrow">Passo 2</div>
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
    </div>
  `;
  $main.appendChild(el);
  el.querySelector('#cardEsame').addEventListener('click', ()=> startEsame());
  el.querySelector('#cardMateria').addEventListener('click', ()=>{
    state.screen = 'subjectPick';
    render();
  });
}

/* ---------------- SCREEN: SUBJECT PICK ---------------- */

function renderSubjectPickScreen(){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = `
    <div class="eyebrow">Passo 3</div>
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
    picked.forEach(d=> qs.push({materiaKey:k, materiaNome: materia.nome, ...d}));
  });
  state.mode = 'esame';
  state.materiaKey = null;
  state.questions = qs;
  state.answers = new Array(qs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = false;
  state.screen = 'quiz';
  render();
}

function startMateria(k){
  const sp = QUIZ_DATA.specialita[state.specialtyKey];
  const materia = sp.materie[k];
  let ordered = materia.domande;
  if(state.randomOrder) ordered = shuffle(ordered);
  const qs = ordered.map(d=> ({materiaKey:k, materiaNome: materia.nome, ...d}));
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

function startReviewWrong(){
  const wrongQs = state.questions.filter((q,i)=> state.answers[i] !== null && state.answers[i] !== q.esatta);
  if(wrongQs.length === 0) return;
  state.questions = wrongQs;
  state.answers = new Array(wrongQs.length).fill(null);
  state.index = 0;
  state.verified = false;
  state.isReview = true;
  state.screen = 'quiz';
  render();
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
      <div>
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
  if(total > 60) dotmap.classList.add('dense');     // con tante domande i puntini diventano più piccoli, così occupano poche righe
  state.questions.forEach((qq, i)=>{
    const ans = state.answers[i];
    let cls = 'dot';
    if(i===state.index) cls += ' current';
    if(ans !== null) cls += (ans === qq.esatta ? ' correct' : ' wrong');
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
    if(state.mode === 'esame' && !state.isReview){
      const t = tally();
      // la serie giornaliera conta solo con una simulazione completa: avviso se restano domande senza risposta
      if(t.bianche > 0 && !confirm('Hai lasciato ' + t.bianche + (t.bianche === 1 ? ' domanda' : ' domande') + ' senza risposta: la simulazione non conterà per la serie. Verificare lo stesso?')) return;
      if(t.esatte + t.errate > 0) Stats.recordExam(state.specialtyKey, t.total, t.esatte, t.esatte >= t.total - Math.floor(t.total/10), t.bianche);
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
    <h1 class="screen-title">${state.isReview ? 'Risultato ripasso errori' : (state.mode==='esame' ? 'Risultato simulazione esame' : 'Risultato — ' + currentMateriaName())}</h1>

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
        </div>
      </div>
    </div>

    <div id="streakSlot"></div>

    <div class="quiz-nav" style="margin-bottom:8px;">
      <button class="btn btn-ghost" id="btnRetry">↻ Riprova</button>
      ${errate > 0 ? `<button class="btn btn-primary" id="btnReviewWrong">Ripassa ${errate===1 ? '1 errore' : errate+' errori'}</button>` : ''}
      <button class="btn ${errate > 0 ? 'btn-ghost' : 'btn-primary'}" id="btnMenu">Torna al menu</button>
    </div>

    <div class="section-label">Revisione domande</div>
    <div id="reviewList"></div>
  `;
  $main.appendChild(el);

  el.querySelector('#streakSlot').appendChild(StatsUI.resultNote({ exam: showIdoneo, blanks: bianche }));

  const list = el.querySelector('#reviewList');
  state.questions.forEach((q,i)=>{
    const a = state.answers[i];
    const status = a===null ? 'blank' : (a===q.esatta ? 'ok' : 'no');
    const item = document.createElement('div');
    item.className = 'review-item';
    item.innerHTML = `
      <div class="review-head">
        <span class="review-status ${status}">${status==='ok'?'✓':status==='no'?'✕':'–'}</span>
        <span>DOMANDA ${i+1} · ${q.materiaNome.toUpperCase()}</span>
      </div>
      <p class="review-q">${escapeHtml(q.domanda)}</p>
      ${q.figura ? `<img class="question-figure" src="${IMAGES['fig'+q.figura+'.jpg']}" alt="Figura ${q.figura}">` : ''}
      <div class="review-opts">
        ${q.opzioni.map((opt,oi)=>{
          let cls = '';
          if(oi===q.esatta) cls='correct';
          else if(oi===a) cls='wrong';
          return `<div class="review-opt ${cls}"><span class="letter">${String.fromCharCode(65+oi)}</span><span>${escapeHtml(opt)}</span></div>`;
        }).join('')}
      </div>
    `;
    list.appendChild(item);
  });

  el.querySelector('#btnRetry').addEventListener('click', ()=>{
    if(state.mode==='esame') startEsame(); else startMateria(state.materiaKey);
  });
  if(errate > 0){
    el.querySelector('#btnReviewWrong').addEventListener('click', startReviewWrong);
  }
  el.querySelector('#btnMenu').addEventListener('click', ()=>{
    state.screen = 'menu';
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
