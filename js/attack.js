// Attack mode: one task, one countdown, nothing else on screen. When it runs out, the task is done.
const SPRINT = 'dash:sprint', LENGTHS = [25, 50, 90];
let sprint = null; // {task, from, end}
let aim = { task: null, length: 25 }, awake = null, sound = null, ticker = null;

const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const keepSprint = () => { try { sprint ? localStorage.setItem(SPRINT, JSON.stringify(sprint)) : localStorage.removeItem(SPRINT); } catch { /* private window */ } };

// Called once the tasks are loaded: picks up a sprint that was running.
function resumeSprint() {
  try { sprint = JSON.parse(localStorage.getItem(SPRINT)); } catch { sprint = null; }
  if (!sprint) return;
  const t = tasks.find(x => x.id === sprint.task);
  if (t && sprint.end > Date.now()) { runSprint(); openAttack(); return; }
  if (t && !did(t, today) && iso(new Date(sprint.end)) === today) toast(`Your ${t.name} sprint ended while Dash was closed. Mark it if you finished.`);
  sprint = null; keepSprint();
}

function openAttack() {
  const open = scoreOn(today).planned;
  if (!sprint) aim.task = (open.find(t => !did(t, today)) || open[0])?.id;
  if (!sprint && !aim.task) return editTask();
  drawAttack();
  if (!$('attack').open) $('attack').showModal();
}

function drawAttack() {
  const t = tasks.find(x => x.id === (sprint ? sprint.task : aim.task));
  const left = sprint ? sprint.end - Date.now() : aim.length * 60000, whole = sprint ? sprint.end - sprint.from : 1;
  $('attack').classList.toggle('running', !!sprint);
  $('attack').style.setProperty('--power', sprint ? 1 - left / whole : .15);
  fill($('burn'), svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' },
    svg('circle', { class: 'heat', cx: 100, cy: 100, r: 66 }), svg('circle', { class: 'spin', cx: 100, cy: 100, r: 62 }), svg('path', { class: 'time-track', d: arc(94, -90, 270) }),
    svg('path', { class: 'arc', d: arc(79, -90, 270) }), sprint && svg('path', { class: 'arc on', d: arc(79, -90, -90 + Math.max(.1, 360 * (1 - left / whole))) })),
  el('b', {}, sprint ? clock(left) : 'Go'), el('small', {}, t.name));
  $('burn').setAttribute('aria-label', sprint ? `${t.name}, ${clock(left)} left` : `Start ${aim.length} minutes of ${t.name}`);
  const pick = (list, on, set, label) => list.map(x => el('button', { type: 'button', class: 'pick', 'aria-pressed': String(on(x)), onclick: () => { set(x); drawAttack(); } }, label(x)));
  fill($('attack-task'), !sprint && pick(scoreOn(today).planned, x => x.id === aim.task, x => { aim.task = x.id; }, x => x.name));
  fill($('attack-length'), !sprint && pick(LENGTHS, n => n === aim.length, n => { aim.length = n; }, n => `${n} min`));
  $('attack-stop').hidden = !sprint;
}

function runSprint() {
  navigator.wakeLock?.request('screen').then(lock => { awake = lock; }, () => {});
  clearInterval(ticker);
  ticker = setInterval(() => {
    if (!sprint) return;
    if (Date.now() >= sprint.end) return endSprint(true);
    if ($('attack').open) { $('burn').querySelector('b').textContent = clock(sprint.end - Date.now()); if (Math.floor(Date.now() / 1000) % 5 === 0) drawAttack(); }
    else if (view === 'today') $('core').querySelector('b').textContent = clock(sprint.end - Date.now());
  }, 500);
}

function startSprint() {
  if (sprint) return;
  sprint = { task: aim.task, from: Date.now(), end: Date.now() + aim.length * 60000 };
  try { sound = new AudioContext(); } catch { sound = null; }
  keepSprint(); runSprint(); drawAttack();
}

async function endSprint(done) {
  const { task, from, end } = sprint, t = tasks.find(x => x.id === task), date = iso(new Date(end)), minutes = Math.round((done ? end - from : Date.now() - from) / 60000);
  sprint = null; keepSprint(); clearInterval(ticker); awake?.release?.(); awake = null;
  $('attack').close();
  if (done && t) {
    navigator.vibrate?.([200, 100, 200]); chime();
    const was = did(t, date);
    if (!was) toggle(t, date); else draw();
    toast(`${t.name}: ${minutes} minutes done.`, was ? null : () => toggle(t, date));
  } else { draw(); if (t) toast(`Stopped after ${plural(minutes, 'minute')}.`); }
}

function chime() {
  if (!sound) return;
  [440, 660, 880].forEach((hz, i) => {
    const o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime + i * .18;
    o.frequency.value = hz; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.2, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .5);
    o.connect(g).connect(sound.destination); o.start(at); o.stop(at + .55);
  });
}
