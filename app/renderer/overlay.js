'use strict';
const $ = selector => document.querySelector(selector);
const action = window.overlay?.action;
const controls = $('#controls');
let state, achievements, volume = null, page = '', padMode = false;
const mins = n => n >= 60 ? Math.floor(n / 60) + ' ч ' + n % 60 + ' мин' : n + ' мин';
const seconds = () => Math.max(0, Math.floor((Date.now() - state.since) / 1000));

function fit() {
  const panel = $('aside');
  panel.style.zoom = 1;
  // Keep the tiles legible at 720p and limit their footprint on wide displays.
  const base = Math.max(.8, Math.min(innerHeight / 1080, innerWidth / 1600));
  const scale = base * (state?.overlayScale ?? 100) / 100;
  panel.style.zoom = Math.min(scale, innerWidth * .9 / panel.offsetWidth, innerHeight * .89 / panel.offsetHeight);
}
addEventListener('resize', fit);
document.fonts.ready.then(fit);

function paintTheme(accent) {
  if (!/^#[a-f0-9]{6}$/i.test(accent)) return;
  document.body.style.setProperty('--accent', accent);
  const [r, g, b] = accent.slice(1).match(/../g).map(x => parseInt(x, 16));
  document.body.style.setProperty('--ink', r * .299 + g * .587 + b * .114 > 145 ? '#101610' : '#fff');
}

function progress(task) {
  const delta = task.kind === 'ach' ? state.fresh : Math.floor(seconds() / 60);
  return Math.min(task.target, task.progress + delta);
}
function tasks() {
  return state.tasks.slice().sort((a, b) => Number(a.done) - Number(b.done));
}
function tick() {
  if (!state) return;
  const s = seconds();
  $('time').textContent = new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  $('#elapsed').textContent = 'Сессия ' + mins(Math.floor(s / 60)) + ' ' + String(s % 60).padStart(2, '0') + ' с';
  $('#total').textContent = 'Всего ' + mins(state.minutes + Math.floor(s / 60));
  const task = tasks()[0];
  $('#bro b').textContent = task ? progress(task) + '/' + task.target : 'Ур. ' + state.level;
  $('#bro progress').hidden = !task;
  if (task) $('#bro progress').value = 100 * progress(task) / task.target;
  if (page === 'bro' && s % 60 === 0) details();
}

function text(message) {
  const p = document.createElement('p');
  p.textContent = message;
  $('#info').append(p);
}
function details() {
  $('#info').replaceChildren();
  if (page === 'bro') {
    if (!state.tasks.length) text('Нет активных заданий для этой игры.');
    for (const task of tasks()) {
      const title = task.kind === 'week' ? 'За неделю' : task.kind === 'ach' ? 'Открой достижение' : 'Время в игре';
      const units = task.kind === 'ach' ? '' : ' мин';
      text(title + ' · ' + progress(task) + ' / ' + task.target + units + ' · ' + (task.done ? 'Получено ' : '') + '+' + task.xp + ' XP');
      const bar = document.createElement('progress');
      bar.max = task.target;
      bar.value = progress(task);
      $('#info').append(bar);
    }
    if (state.tasks.some(t => !t.done)) text('Опыт начисляется после завершения сессии.');
  } else if (page === 'ach') {
    if (!state.steam) text('Достижения доступны для игр Steam.');
    else if (!achievements) text('Загрузка достижений…');
    else if (achievements.error) text(achievements.error);
    else if (!achievements.total) text('У этой игры нет достижений.');
    else {
      text('Открыто ' + achievements.unlocked + ' из ' + achievements.total);
      for (const name of achievements.recent) text('✓　' + name);
    }
  } else if (page === 'music') text('Управление активным медиаплеером Windows');
  else if (page === 'exit') text('Игра получит запрос на закрытие. Несохранённый прогресс может быть потерян.');
  fit();
}
function button(label, fn, danger = false) {
  const el = document.createElement('button');
  el.textContent = label;
  el.onclick = fn;
  if (danger) el.className = 'danger';
  controls.append(el);
}
function back() {
  if (!page) return action('back');
  const previous = page;
  page = '';
  $('section').hidden = true;
  $('main').hidden = false;
  $('#' + previous).focus();
  fit();
}
function show(key) {
  if (!state) return;
  page = key;
  $('main').hidden = true;
  $('section').hidden = false;
  $('h2').textContent = { volume: 'Громкость', bro: 'Game Bro · Уровень ' + state.level,
    ach: 'Последние достижения', music: 'Музыка', exit: 'Завершить игру?' }[key];
  controls.replaceChildren();
  if (key === 'volume') {
    const range = document.createElement('input');
    range.type = 'range';
    range.setAttribute('aria-label', 'Громкость');
    range.value = volume;
    range.oninput = () => adjust(Number(range.value));
    controls.append(range);
    displayVolume(volume);
  }
  if (key === 'music') {
    for (const [label, cmd] of [['Воспроизвести / пауза', 'pause'], ['Предыдущий трек', 'previous'], ['Следующий трек', 'next']]) {
      button(label, () => action('media', cmd));
    }
  }
  button(key === 'exit' ? 'Отмена' : 'Назад', back);
  if (key === 'exit') button('Завершить игру', async () => {
    if (!await action('close') && page === 'exit') {
      back();
      $('#exit').disabled = true;
      $('#exit').textContent = 'Окно игры недоступно';
      $('#resume').focus();
    }
  }, true);
  details();
  controls.firstElementChild.focus();
}

function displayVolume(level) {
  volume = level;
  $('#volume').disabled = level == null;
  $('#volume b').textContent = level == null ? '—' : level + '%';
  $('#volume progress').value = level || 0;
  if (page === 'volume') {
    $('h2').textContent = level == null ? 'Звук недоступен' : 'Громкость · ' + level + '%';
    $('input').disabled = level == null;
    $('input').value = level || 0;
    $('input').style.setProperty('--level', (level || 0) + '%');
  }
}
let change = 0;
async function adjust(value) {
  const ticket = ++change;
  if (value !== undefined) displayVolume(Math.min(100, Math.max(0, value)));
  const actual = await action('volume', value);
  if (change === ticket) displayVolume(actual);
}

function prompts(pad) {
  padMode = pad;
  $('#back kbd').textContent = pad ? 'B' : 'Esc';
}
function navigate(key) {
  if (!state || document.body.classList.contains('closing')) return;
  if (key === 'back') return back();
  const current = document.activeElement;
  if (key === 'select') {
    if (current.tagName === 'INPUT') back();
    else if (current.tagName === 'BUTTON') current.click();
    return;
  }
  const forward = key === 'right' || key === 'down';
  const horizontal = key === 'left' || key === 'right';
  if (horizontal && current.tagName === 'INPUT' && volume != null) return adjust(volume + (forward ? 5 : -5));
  const list = [...document.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(el => el.offsetWidth);
  if (!list.includes(current)) return list[0]?.focus();
  if (page) {
    const next = list[list.indexOf(current) + (forward ? 1 : -1)];
    return next?.focus();
  }
  const rows = [['resume'], ['volume', 'bro'], ['ach', 'music'], ['exit', 'back']];
  const row = rows.findIndex(ids => ids.includes(current.id));
  if (row < 0) return;
  const col = rows[row].indexOf(current.id);
  const dest = rows[row + (horizontal ? 0 : forward ? 1 : -1)];
  if (!dest) return;
  const target = dest[horizontal ? col + (forward ? 1 : -1) : col];
  const el = target && $('#' + target);
  if (el && !el.disabled) el.focus();
  else if (!horizontal) dest.map(id => $('#' + id)).find(b => !b.disabled)?.focus();
}
const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', Enter: 'select', ' ': 'select' };
addEventListener('keydown', e => {
  if (!keys[e.key]) return;
  e.preventDefault();
  prompts(false);
  if (!e.repeat || e.key.startsWith('Arrow')) navigate(keys[e.key]);
});
let previous = new Set(), repeatAt = 0, armed = false;
function handlePad(down, t) {
  if (!down.size) armed = true;
  if (armed) for (const key of down) {
    if (previous.has(key) && (key === 'select' || key === 'back' || t < repeatAt)) continue;
    if (!padMode) prompts(true);
    navigate(key);
    repeatAt = t + (previous.has(key) ? 110 : 400);
    break;
  }
  previous = down;
}
function poll(t) {
  if (!document.hasFocus()) { armed = false; previous.clear(); }
  else {
    const down = new Set();
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected) continue;
      const pressed = i => pad.buttons[i]?.pressed;
      if (pressed(0)) down.add('select');
      if (pressed(1)) down.add('back');
      if (pressed(12) || pad.axes[1] < -.55) down.add('up');
      else if (pressed(13) || pad.axes[1] > .55) down.add('down');
      else if (pressed(14) || pad.axes[0] < -.55) down.add('left');
      else if (pressed(15) || pad.axes[0] > .55) down.add('right');
    }
    handlePad(down, t);
  }
  requestAnimationFrame(poll);
}

window.overlay?.onHide(() => document.body.classList.add('closing'));
$('#resume').onclick = $('#back').onclick = back;
for (const id of ['volume', 'ach', 'music', 'bro', 'exit']) $('#' + id).onclick = () => show(id);
async function refresh() {
  const data = await action('state');
  if (!data) return;
  state = data;
  $('h1').textContent = state.name;
  paintTheme(state.theme.accent);
  const pad = state.pads[0];
  $('#battery').textContent = pad ? (pad.wired ? 'Геймпад · USB' : 'Заряд · ' + ['почти разряжен', 'низкий', 'средний', 'полный'][pad.level]) : '';
  $('#exit').disabled = !state.canClose;
  $('#music').disabled = !state.media;
  if (page === 'bro') details();
  $('#exit').title = state.canClose ? '' : 'Открой оверлей из окна самой игры';
  tick();
  fit();
}
async function loadAchievements() {
  if (!state?.steam) return;
  achievements = await action('achievements');
  if (!achievements) return;
  $('#ach b').textContent = achievements.total ? achievements.unlocked + '/' + achievements.total : '—';
  if (page === 'ach') details();
}
if (window.parent !== window && location.search === '?preview') {
  document.body.inert = true;
  $('h1').textContent = 'HUMANKIND™';
  state = { since: Date.now() - 12 * 60000, minutes: 108, tasks: [], level: 4 };
  displayVolume(72);
  $('#ach b').textContent = '12/98';
  tick();
  addEventListener('message', event => {
    if (event.source !== parent || !Number.isFinite(event.data?.scale)) return;
    state.overlayScale = event.data.scale;
    paintTheme(event.data.accent);
    fit();
  });
} else {
  refresh().then(() => {
    $('#resume').focus();
    prompts(!!state?.pads.length);
    adjust();
    loadAchievements();
    if (state?.inactive) {
      window.overlay.onKey(key => { prompts(false); navigate(key); });
      window.overlay.onPad(keys => handlePad(new Set(keys), performance.now()));
    } else requestAnimationFrame(poll);
    setInterval(tick, 1000);
    setInterval(refresh, 15000);
    setInterval(loadAchievements, 60000);
  });
}
