'use strict';
const $ = id => document.getElementById(id);
const DURATION = 180000;
const RESPONSE_WINDOW = 3000;
const LAPSE = 500;
const DISTANCE_LEVELS = [
  {name: "near", gain: 1.0},
  {name: "mid", gain: 0.60},
  {name: "far", gain: 0.35}
];
const STORAGE = 'side-shift:last-session';
let audio, step, phase = 'intro', session, trial, timer, lastSound, turn;
let locked = false;

async function prepareAudio() {
  audio ||= new AudioContext({latencyHint: 'interactive'});
  await audio.resume();
  if (audio.state !== 'running') throw new Error('Audio is unavailable');
  if (step) return;
  step = audio.createBuffer(1, Math.round(audio.sampleRate * .38), audio.sampleRate);
  const samples = step.getChannelData(0);
  let noise = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate;
    noise = .79 * noise + .21 * (Math.random() * 2 - 1);
    const heel = (noise * .48 + .23 * Math.sin(2 * Math.PI * (67 * t - 45 * t * t))) * Math.exp(-19 * t);
    const sole = t > .065 ? noise * .38 * Math.exp(-26 * (t - .065)) : 0;
    samples[i] = (heel + sole) * Math.min(t / .002, 1);
  }
}
function play(side, time, gain = 0.60) {
  const source = audio.createBufferSource();
  const pan = audio.createStereoPanner();
  pan.pan.value = side === 'left' ? -1 : 1;
  source.buffer = step;
  const volume = audio.createGain();
  volume.gain.value = gain;
  source.connect(volume).connect(pan).connect(audio.destination);
  source.onended = () => { source.disconnect(); volume.disconnect(); pan.disconnect(); };
  source.start(time);
  return source;
}
function stopSound() {
  try { lastSound?.stop(); } catch { /* Already ended. */ }
  lastSound = null;
}
for (const side of ['left', 'right']) {
  $(side).onclick = async () => {
    try {
      await prepareAudio();
      if (phase !== 'intro' || locked) return;
      stopSound();
      lastSound = play(side, audio.currentTime + .025);
      $('audioStatus').textContent = 'Playing in the ' + side + ' ear.';
    } catch {
      $('audioStatus').textContent = 'Could not start audio. Check your browser audio settings.';
    }
  };
}
function audioToPerformance(time) {
  const stamp = audio.getOutputTimestamp?.();
  if (stamp?.performanceTime > 0) {
    return {onset: stamp.performanceTime + (time - stamp.contextTime) * 1000, method: 'output_timestamp'};
  }
  return {onset: performance.now() + (time - audio.currentTime + (audio.baseLatency || 0) + (audio.outputLatency || 0)) * 1000,
          method: 'latency_estimate'};
}
function persist() {
  try { localStorage.setItem(STORAGE, JSON.stringify(session)); } catch { /* CSV remains available. */ }
}
function beginTrial() {
  if (performance.now() >= session.deadline) return finish('complete');
  $('cue').textContent = '';
  const delay = 1000 + Math.random() * 2000;
  const side = Math.random() < .5 ? 'left' : 'right';
  const distance = DISTANCE_LEVELS[Math.floor(Math.random() * DISTANCE_LEVELS.length)];
  trial = {side, delay, distance, onset: null, method: ''};
  phase = 'waiting';
  timer = setTimeout(() => {
    if (performance.now() >= session.deadline) return finish('complete');
    const time = audio.currentTime + .04;
    const estimate = audioToPerformance(time);
    if (estimate.onset >= session.deadline) {
      timer = setTimeout(() => finish('complete'), Math.max(0, session.deadline - performance.now()));
      return;
    }
    trial.onset = estimate.onset;
    trial.method = estimate.method;
    lastSound = play(side, time, trial.distance.gain);
    timer = setTimeout(() => resolveTrial('', null, 'timeout'),
      Math.max(0, trial.onset + RESPONSE_WINDOW - performance.now()));
  }, Math.max(0, Math.min(delay - 40, session.deadline - performance.now())));
}
function resolveTrial(response, rt, outcome) {
  clearTimeout(timer);
  phase = 'feedback';
  const shown = outcome !== 'false_start';
  session.rows.push({
    trial: session.rows.length + 1,
    planned_delay_ms: Math.round(trial.delay),
    stimulus_side: shown ? trial.side : '',
    distance_level: shown ? trial.distance.name : "",
    audio_gain: shown ? trial.distance.gain : "",
    response_side: response,
    rt_ms: rt === null ? '' : +rt.toFixed(3),
    outcome,
    lapse: outcome === 'correct' && rt >= LAPSE ? 1 : 0,
    audio_onset_ms: shown ? +(trial.onset - session.start).toFixed(3) : '',
    response_ms: response ? +(inputTime - session.start).toFixed(3) : '',
    onset_method: shown ? trial.method : ''
  });
  persist();
  trial = null;
  stopSound();
  if (shown && response) {
    turn = {
      side: response,
      start: performance.now(),
      doorOpen: Math.random() < .5,
      lampDipAt: Math.random() < .35 ? 205 + Math.random() * 180 : null,
      paintingSwing: Math.random() < .35 ? (Math.random() < .5 ? -1 : 1) * (.12 + Math.random() * .10) : 0
    };
    $('cue').textContent = {correct:'Door checked', wrong_side:'Wrong door', anticipation:'Too early'}[outcome];
  } else {
    $('cue').textContent = shown ? 'No response' : 'Wait for footsteps';
  }
  timer = setTimeout(beginTrial, turn ? 1080 : 560);
}
let inputTime = 0;
window.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || !['waiting', 'feedback'].includes(phase)) return;
  event.preventDefault();
  if (phase !== 'waiting' || event.repeat || event.isComposing) return;
  const now = performance.now();
  inputTime = event.timeStamp >= 0 && Math.abs(now - event.timeStamp) < 30000 ? event.timeStamp : now;
  if (inputTime >= session.deadline && trial.onset === null) return finish('complete');
  const side = event.key === 'ArrowLeft' ? 'left' : 'right';
  if (trial.onset === null || inputTime < trial.onset) return resolveTrial(side, null, 'false_start');
  const rt = inputTime - trial.onset;
  if (rt >= RESPONSE_WINDOW) return resolveTrial('', null, 'timeout');
  resolveTrial(side, rt, rt < 100 ? 'anticipation' : side === trial.side ? 'correct' : 'wrong_side');
});

$('start').onclick = async () => {
  if (locked) return;
  locked = true;
  try {
    await prepareAudio();
    stopSound();
    const start = performance.now();
    session = {id: new Date().toISOString(), start, deadline: start + DURATION, rows: []};
    $('intro').hidden = true;
    $('game').hidden = $('clock').hidden = false;
    document.body.classList.add('playing');
    beginTrial();
  } catch {
    $('audioStatus').textContent = 'Audio could not start. Check your browser and try again.';
  } finally {
    locked = false;
  }
};
$('stop').onclick = () => finish('ended_early');
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['waiting', 'feedback'].includes(phase)) finish('tab_hidden');
});
function finish(status) {
  clearTimeout(timer);
  stopSound();
  trial = null;
  turn = null;
  phase = 'results';
  session.status = status;
  session.elapsed_ms = Math.round(performance.now() - session.start);
  persist();
  $('game').hidden = $('clock').hidden = true;
  $('results').hidden = false;
  document.body.classList.remove('playing');
  showResults();
}
function mean(numbers) {
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
}
function quantile(sorted, p) {
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
}
function score(rows) {
  const rt = rows.filter(row => row.outcome === 'correct').map(row => row.rt_ms).sort((a,b) => a - b);
  const rates = rt.map(value => 1000 / value);
  const tail = Math.ceil(rt.length * .1);
  const count = outcome => rows.filter(row => row.outcome === outcome).length;
  const falseStarts = count('false_start');
  const stimuli = rows.length - falseStarts;
  const wrong = count('wrong_side');
  const lapses = rows.reduce((sum, row) => sum + row.lapse, 0);
  const ratio = (a,b) => b ? 100 * a / b : null;
  return {valid: rt.length, falseStarts, wrong, anticipation: count('anticipation'), timeout: count('timeout'),
    metrics: [
      ['Mean 1/RT', mean(rates), 's⁻¹'],
      ['Mean 1/RT500', mean(rates.filter((_, i) => rt[i] <= 500)), 's⁻¹'],
      ['1/RT variability', rates.length ? quantile(rates, .1) - quantile(rates, .9) : null, 's⁻¹'],
      ['False RT', ratio(falseStarts, stimuli), '%'],
      ['Lapses', lapses, ratio(lapses, rt.length) === null ? '' : '(' + ratio(lapses, rt.length).toFixed(1) + '%)'],
      ['Fastest 10%', mean(rates.slice(0, tail)), 's⁻¹'],
      ['Slowest 10%', mean(tail ? rates.slice(-tail) : []), 's⁻¹'],
      ['Direction accuracy', ratio(rt.length, rt.length + wrong), '%']
    ]};
}
function showResults() {
  const result = score(session.rows);
  $('resultTitle').textContent = session.status === 'complete' ? 'Session complete' : 'Partial session';
  $('summary').textContent = (session.elapsed_ms / 1000).toFixed(1) + ' s · ' + session.rows.length +
    ' trials · ' + result.valid + ' valid · ' + result.falseStarts + ' false starts · ' + result.wrong +
    ' wrong side · ' + result.anticipation + ' anticipations · ' + result.timeout + ' timeouts';
  $('metrics').replaceChildren(...result.metrics.map(([label, value, unit]) => {
    const card = document.createElement('div');
    card.className = 'metric';
    const title = document.createElement('span');
    const number = document.createElement('strong');
    title.textContent = label;
    number.textContent = value === null ? '—' : (label === 'Lapses' ? value : value.toFixed(2)) + ' ' + unit;
    card.append(title, number);
    return card;
  }));
}
$('download').onclick = () => {
  const fields = ['trial','planned_delay_ms','stimulus_side','distance_level','audio_gain','response_side','rt_ms','outcome','lapse',
    'audio_onset_ms','response_ms','onset_method'];
  const csv = [['session_id','session_status','session_elapsed_ms', ...fields],
    ...session.rows.map(row => [session.id, session.status, session.elapsed_ms, ...fields.map(key => row[key])])]
    .map(row => row.join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  link.download = 'side-shift-' + session.id.replace(/[:.]/g, '-') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
$('again').onclick = () => {
  $('results').hidden = true;
  $('intro').hidden = false;
  $('audioStatus').textContent = '';
  phase = 'intro';
};
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE));
  if (saved?.rows?.length) {
    const restore = document.createElement('button');
    restore.textContent = 'Open last session';
    restore.onclick = () => {
      session = saved;
      session.status ||= 'interrupted';
      session.elapsed_ms ||= Math.max(...session.rows.map(row => row.response_ms || row.audio_onset_ms || 0));
      phase = 'results';
      $('intro').hidden = true;
      $('results').hidden = false;
      showResults();
    };
    $('intro').querySelector('.actions').append(restore);
  }
} catch { /* Local storage may be unavailable. */ }


const canvas = $('view');
const ctx = canvas.getContext('2d');
const wall = 1.75;
const floor = -1.55;
const ceiling = 1.25;
const scene = [];
function quad(a,b,c,d,color,reveal = '') {
  scene.push({vertices:[a,b,c,d],color,reveal});
}
function wallRectangle(x1, x2, y1, y2, z, color) {
  quad([x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z],color);
}
for (let x = -30; x < 30; x += 2) {
  const end = x + 2;
  const tone = (x * x + 13) % 11;
  quad([x,floor,-wall],[end,floor,-wall],[end,floor,wall],[x,floor,wall], '#252126');
  quad([x,ceiling,-wall],[end,ceiling,-wall],[end,ceiling,wall],[x,ceiling,wall], '#242228');
  for (const z of [-wall,wall]) {
    quad([x,floor,z],[end,floor,z],[end,ceiling,z],[x,ceiling,z],
      'rgb(' + (55 + tone) + ',' + (43 + tone) + ',' + (45 + tone) + ')');
    quad([x,floor,z*.998],[end,floor,z*.998],[end,-1.32,z*.998],[x,-1.32,z*.998], '#29232b');
    quad([x,-.34,z*.997],[end,-.34,z*.997],[end,-.29,z*.997],[x,-.29,z*.997], '#87524b');
  }
}
for (const x of [-30,30]) {
  quad([x,floor,-wall],[x,floor,wall],[x,ceiling,wall],[x,ceiling,-wall], '#19161a');
}
for (let x = -24; x <= 24; x += 4) {
  const z = wall * .994;
  for (const side of [-1,1]) {
    if ((x === 4 && side === 1) || (x === -8 && side === -1)) continue;
    const a = x + .35, b = x + 1.45, face = z * side;
    quad([a,floor,face],[b,floor,face],[b,.61,face],[a,.61,face], '#131219');
    quad([a + .08,floor,face*.992],[b - .08,floor,face*.992],
      [b - .08,.53,face*.992],[a + .08,.53,face*.992], '#30272b');
    quad([b-.25,-.62,face*.985],[b-.12,-.62,face*.985],
      [b-.12,-.55,face*.985],[b-.25,-.55,face*.985], '#ba8a70');
    quad([x,ceiling,face],[x+.13,ceiling,face],[x+.13,floor,face],[x,floor,face], '#30272d');
  }
}
for (const x of [-23,-17,-11,-5,5,11,17,23]) {
  quad([x-.53,ceiling-.025,-.08],[x+.53,ceiling-.025,-.08],
       [x+.53,ceiling-.025,.08],[x-.53,ceiling-.025,.08], '#813e35');
}
function makeDoor(x, side) {
  const z = side * wall;
  const near = x - .68, far = x + .68;
  wallRectangle(near-.075,far+.075,floor,.91,z*.994,'#58423d');
  const closedStart = scene.length;
  wallRectangle(near,far,floor,.83,z*.989,'#4a3533');
  wallRectangle(near+.10,far-.10,-1.28,.69,z*.984,'#31262b');
  const knob = side === 1 ? near+.16 : far-.16;
  wallRectangle(knob-.07,knob+.07,-.55,-.48,z*.978,'#a18363');
  const openStart = scene.length;
  wallRectangle(near,far,floor,.83,z*.989,'#09080d');
  wallRectangle(near+.11,far-.08,floor,.70,z*.984,'#17131c');
  const hinge = side === 1 ? far : near;
  const point = (u,y,offset = 0) =>
    [hinge - side * u * .64,y,z - side * (.025 + u * .77 + offset)];
  quad(point(0,floor),point(1.26,floor),point(1.26,.82),point(0,.82),'#51403c');
  quad(point(.13,-1.19,.015),point(1.12,-1.19,.015),
       point(1.12,.64,.015),point(.13,.64,.015),'#31262b');
  quad(point(.99,-.55,.03),point(1.16,-.55,.03),
       point(1.16,-.48,.03),point(.99,-.48,.03),'#a18363');
  for (let i = closedStart; i < scene.length; i++) {
    scene[i].doorSide = side === 1 ? 'right' : 'left';
    scene[i].doorOpen = i >= openStart;
  }
}

const paintings = [
  {x: 3.15, z: -wall*.965, tilt: -.09},
  {x: -4.25, z: wall*.965, tilt: .11}
];

makeDoor(5.1,1);
makeDoor(-6.6,-1);
for (const x of [-4.1,4.1]) {
  quad([x-.52,ceiling-.08,-.19],[x+.52,ceiling-.08,-.19],
       [x+.52,ceiling-.08,.19],[x-.52,ceiling-.08,.19],'#2f292d');
  quad([x-.43,ceiling-.087,-.13],[x+.43,ceiling-.087,-.13],
       [x+.43,ceiling-.087,.13],[x-.43,ceiling-.087,.13],'#bc9072','lamp');
}

function addPainting(painting, swing, add) {
  const angle = painting.tilt + swing;
  const sine = Math.sin(angle), cosine = Math.cos(angle);
  const point = ([x,y]) => [painting.x+x*cosine-y*sine,.29+x*sine+y*cosine,painting.z];
  const layer = (coords,color) => add(coords.map(point),color,.065);
  const rectangle = (x0,x1,y0,y1,color) =>
    layer([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],color);
  rectangle(-.44,.44,-.53,.51,'#977056');
  rectangle(-.365,.365,-.45,.43,'#31232b');
  rectangle(-.30,.30,-.37,.35,'#685556');
  layer([[-.30,-.34],[-.16,-.12],[-.06,-.31],[.12,-.10],[.30,-.29],[.30,-.37],[-.30,-.37]],'#342d37');
  layer([[-.08,-.21],[-.06,.08],[0,.16],[.07,.10],[.10,-.22]],'#201c29');
  rectangle(.10,.19,.12,.23,'#b08b7c');
}

function projectPolygon(vertices, sine, cosine) {
  const points = vertices.map(([x,y,z]) => [x*cosine-z*sine,y,x*sine+z*cosine]);
  const clipped = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (a[2] >= .06) clipped.push(a);
    if ((a[2] >= .06) !== (b[2] >= .06)) {
      const t = (.06-a[2])/(b[2]-a[2]);
      clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,.06]);
    }
  }
  if (clipped.length < 3) return null;
  return { points: clipped, depth: clipped.reduce((sum,p) => sum + p[2],0) / clipped.length };
}
const smooth = x => x*x*(3-2*x);
let texture;
function makeTexture() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 160;
  const brush = surface.getContext('2d');
  const grain = brush.createImageData(160, 160);
  for (let i = 0; i < grain.data.length; i += 4) {
    const shade = Math.random() > .5 ? 230 : 0;
    grain.data[i] = grain.data[i+1] = grain.data[i+2] = shade;
    grain.data[i+3] = Math.floor(Math.random() * 24);
  }
  brush.putImageData(grain,0,0);
  return ctx.createPattern(surface,'repeat');
}
function draw(now) {
  if (phase === 'waiting' || phase === 'feedback') {
    const seconds = Math.max(0, Math.ceil((session.deadline - now)/1000));
    const clock = String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
    if ($('clock').textContent !== clock) $('clock').textContent = clock;
  }
  const scale = Math.min(devicePixelRatio || 1, 1.5);
  const width = Math.round(innerWidth * scale), height = Math.round(innerHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const playing = phase === 'waiting' || phase === 'feedback';
  let yaw = playing ? 0 : .94;
  let revealTime = null;
  if (turn) {
    const elapsed = now - turn.start;
    if (elapsed >= 180 && elapsed < 1000) revealTime = elapsed - 180;
    const progress = elapsed < 235 ? smooth(Math.max(0, elapsed/235)) :
      elapsed < 720 ? 1 : smooth(Math.max(0, 1-(elapsed-720)/330));
    yaw = (turn.side === 'right' ? 1 : -1) * Math.PI / 2 * progress;
    if (elapsed >= 1050) turn = null;
  }
  ctx.fillStyle = '#131117';
  ctx.fillRect(0,0,width,height);
  const projected = [];
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  const lens = Math.max(height * .69, width * .51);
  const vx = width * .5, vy = height * .48;
  // One brief dimming during the reveal. The central waiting view stays steady.
  const lampDip = revealTime === null || turn.lampDipAt === null ? 0 :
    Math.max(0, 1 - Math.abs(revealTime - turn.lampDipAt)/100) * .78;
  function project(vertices,color,bias = 0) {
    const polygon = projectPolygon(vertices,sine,cosine);
    if (polygon) projected.push({...polygon,depth:polygon.depth-bias,color});
  }
  for (const {vertices,color,reveal,doorSide,doorOpen} of scene) {
    if (doorSide && doorOpen !== Boolean(turn?.side === doorSide && turn.doorOpen)) continue;
    const tint = reveal === 'lamp' && lampDip > .25 ? '#4b3935' : color;
    project(vertices,tint);
  }
  for (const painting of paintings) {
    const swing = revealTime === null ? 0 :
      Math.sin(revealTime/82) * Math.exp(-revealTime/490) * turn.paintingSwing;
    addPainting(painting,swing,project);
  }
  projected.sort((a,b) => b.depth - a.depth);
  for (const {points,depth,color} of projected) {
    ctx.beginPath();
    points.forEach(([x,y,z],i) => {
      const method = i ? 'lineTo' : 'moveTo';
      ctx[method](vx + lens*x/z,vy - lens*y/z);
    });
    ctx.closePath();
    ctx.globalAlpha = Math.max(.15, 1-depth/34);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#170f1468';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const beamX = playing ? vx : width*.72;
  const radius = Math.min(width,height) * (playing ? .57 : .76);
  const beam = ctx.createRadialGradient(beamX,vy,0,beamX,vy,radius);
  beam.addColorStop(0,'rgba(255,225,171,' + (.16 - lampDip*.08) + ')');
  beam.addColorStop(.20,'rgba(249,205,158,.055)');
  beam.addColorStop(.4,'rgba(14,9,11,.24)');
  beam.addColorStop(.72,'rgba(5,5,8,.75)');
  beam.addColorStop(1,'rgba(5,5,8,.96)');
  ctx.fillStyle = beam;
  ctx.fillRect(0,0,width,height);
  texture ||= makeTexture();
  ctx.fillStyle = texture;
  ctx.fillRect(0,0,width,height);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
