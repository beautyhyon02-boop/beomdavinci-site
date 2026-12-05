import { sb, toast, fail } from './admin-common.js';
import { escapeHtml, todayKST, addDays, weekdayKo, mdKo, monthsNeedingBreak, rangeOffPlan, MAX_RANGE_DAYS } from './logic.js';
import { loadSchedule, scheduleFor } from './admin-schedule.js';

const cal = { month: null, sel: null, classes: [], sd: null };
const bound = new WeakSet();
const short = c => `${c.day.slice(0, 1)} ${c.title.slice(0, 10)}`;

export async function renderCalendarTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  let sd;
  const cl = await sb.from('classes').select('id, day, time, title, total_steps, current_step, start_date, sort_order').order('sort_order').order('id');
  try { sd = await loadSchedule(); } catch (e) { fail(e, '달력을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  if (cl.error) { fail(cl.error, '달력을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  const today = todayKST();
  if (!cal.month) cal.month = today.slice(0, 7);
  const classes = cl.data.filter(c => c.start_date);
  cal.classes = classes; cal.sd = sd;
  const per = classes.map(c => ({ c, ...scheduleFor(c, sd) }));
  const ev = {};
  const push = (d, o) => { (ev[d] ??= []).push(o); };
  per.forEach(({ c, lessons, breaks }) => {
    lessons.forEach(l => push(l.date, { c, kind: l.extra ? 'extra' : 'lesson', text: `${short(c)} ${l.step}차시${l.extra ? ' 보강' : ''}`, mini: `${c.day.slice(0, 1)}${l.step}${l.extra ? '보' : ''}` }));
    breaks.forEach(b => push(b.date, { c, kind: 'off', text: `${short(c)} 휴강`, mini: `${c.day.slice(0, 1)} 휴` }));
  });

  const need = monthsNeedingBreak({
    lessonDates: per.flatMap(p => p.lessons.map(l => l.date)),
    offDates: sd.days.filter(d => d.kind === 'off').map(d => d.date),
    checked: sd.checks, today, ahead: 3
  });
  const nextYear = String(Number(today.slice(0, 4)) + 1);
  const needHolidays = today.slice(5, 7) === '12' && !Object.keys(sd.holidays).some(d => d.startsWith(nextYear));

  panel.innerHTML = `
    ${need.map(m => `<div class="card notice-row"><span><strong>${Number(m.slice(5))}월</strong> 휴강일을 정해 주세요. 날짜를 누르고 [이 반만 휴강] 또는 [모든 반 휴강]을 고르면 돼요.</span>
      <button class="btn-ghost" type="button" data-cal="no-break" data-month="${m}">이 달은 휴강 없음</button></div>`).join('')}
    ${needHolidays ? `<div class="card notice-row"><span>${nextYear}년 공휴일이 아직 없어요. 날짜를 눌러 [쉬는 날(공휴일)로 정하기]로 넣거나, 개발 담당에게 공휴일 목록 추가를 부탁해 주세요.</span></div>` : ''}
    ${classes.length < cl.data.length ? `<p class="hint">시작일이 없는 반 ${cl.data.length - classes.length}개는 달력에 나오지 않아요. [반 관리] → 반 정보 고치기에서 시작일을 넣어 주세요.</p>` : ''}
    <div class="toolbar">
      <button class="btn-ghost" type="button" data-cal="prev" aria-label="이전 달">‹ 이전</button>
      <h2>${cal.month.slice(0, 4)}년 ${Number(cal.month.slice(5))}월</h2>
      <button class="btn-ghost" type="button" data-cal="next" aria-label="다음 달">다음 ›</button>
    </div>
    <div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map(w => `<div class="cal-w">${w}</div>`).join('')}${cellsHtml(ev, sd, today)}</div>
    ${cal.sel ? dayPanelHtml(cal.sel, per, sd, cl.data) : '<p class="hint">날짜를 누르면 휴강·보강·공휴일을 고칠 수 있어요.</p>'}
    ${rangeCardHtml(classes, today)}`;

  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('click', e => onClick(e, panel));
  }
}

function rangeCardHtml(classes, today) {
  const opts = classes.map(c => `<option value="${c.id}">${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)}만</option>`).join('');
  const from = cal.sel || today;
  return `
    <div class="card cal-panel">
      <h3>여러 날 한 번에 휴강</h3>
      <p class="hint">방학처럼 며칠을 이어서 쉴 때 써요. 시작 날짜와 끝 날짜를 고르고 누르면, 그 사이 날짜가 모두 휴강이 돼요. (한 번에 ${MAX_RANGE_DAYS}일까지)</p>
      <div class="grid2">
        <div class="field"><label for="cal-range-from">시작 날짜</label><input id="cal-range-from" type="date" value="${from}" /></div>
        <div class="field"><label for="cal-range-to">끝 날짜</label><input id="cal-range-to" type="date" value="${from}" /></div>
      </div>
      <div class="field"><label for="cal-range-who">어느 반</label><select id="cal-range-who"><option value="all">모든 반</option>${opts}</select></div>
      <div class="actions"><button class="btn" type="button" data-cal="range-off">이 기간 휴강으로 정하기</button></div>
      <p class="hint">잘못 넣었으면 달력에서 날짜를 눌러 하루씩 되돌릴 수 있어요.</p>
    </div>`;
}

function cellsHtml(ev, sd, today) {
  const first = `${cal.month}-01`;
  const startPad = new Date(`${first}T12:00:00Z`).getUTCDay();
  let html = '';
  for (let i = 0; i < startPad; i++) html += '<div class="cal-cell pad"></div>';
  for (let d = first; d.slice(0, 7) === cal.month; d = addDays(d, 1)) {
    const hol = sd.holidays[d];
    const items = ev[d] || [];
    html += `<button type="button" class="cal-cell ${d === today ? 'today' : ''} ${d === cal.sel ? 'sel' : ''} ${hol ? 'hol' : ''}" data-cal="day" data-date="${d}">
      <span class="cal-d">${Number(d.slice(8))}</span>${hol ? `<span class="cal-h">${escapeHtml(hol)}</span>` : ''}
      ${items.map(x => `<span class="cal-e ${x.kind}"><span class="full">${escapeHtml(x.text)}</span><span class="short">${escapeHtml(x.mini)}</span></span>`).join('')}</button>`;
  }
  return html;
}

function dayPanelHtml(date, per, sd, allClasses) {
  const hol = sd.holidays[date];
  const allOff = sd.days.find(d => d.class_id === null && d.date === date);
  const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
  const rows = per.filter(p => p.lessons.some(l => l.date === date) || p.breaks.some(b => b.date === date)
    || (p.c.start_date <= date && new Date(`${p.c.start_date}T12:00:00Z`).getUTCDay() === wd));
  const extraOpts = allClasses.filter(c => c.start_date && c.start_date <= date).map(c => `<option value="${c.id}">${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)}</option>`).join('');
  const rowHtml = ({ c, lessons, breaks }) => {
    const l = lessons.find(x => x.date === date);
    const b = breaks.find(x => x.date === date);
    const own = sd.days.find(d => d.class_id === c.id && d.date === date);
    let state = '수업 없음 (모든 차시가 끝났어요)';
    let buttons = '';
    if (l && !l.extra) { state = `${l.step}차시 수업`; buttons = `<button class="btn-ghost" type="button" data-cal="off" data-class="${c.id}">이 반만 휴강</button>`; }
    else if (l && l.extra) { state = `${l.step}차시 보강`; buttons = `<button class="btn-ghost" type="button" data-cal="clear" data-class="${c.id}">보강 취소</button>`; }
    else if (b && own?.kind === 'off') { state = '휴강 (이 반만)'; buttons = `<button class="btn-ghost" type="button" data-cal="clear" data-class="${c.id}">수업으로 되돌리기</button>`; }
    else if (b && allOff) { state = '휴강 (모든 반)'; }
    else if (b && hol) { state = `${escapeHtml(hol)} 휴강`; buttons = `<button class="btn-ghost" type="button" data-cal="on" data-class="${c.id}">이 반은 이 날 수업함</button>`; }
    return `<div class="due-row"><span><strong>${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)}</strong> · ${state}</span><span class="actions" style="margin-top:0">${buttons}</span></div>`;
  };
  return `
    <div class="card cal-panel">
      <h3>${mdKo(date)}(${weekdayKo(date)})${hol ? ` · ${escapeHtml(hol)}` : ''}${allOff ? ' · 모든 반 휴강' : ''}</h3>
      ${rows.map(rowHtml).join('') || '<p class="hint">이 날 수업하는 반이 없어요.</p>'}
      <div class="actions">
        ${allOff ? '<button class="btn-ghost" type="button" data-cal="all-on">모든 반 휴강 되돌리기</button>' : '<button class="btn-ghost" type="button" data-cal="all-off">모든 반 휴강</button>'}
        ${hol ? '<button class="btn-ghost" type="button" data-cal="hol-del">공휴일에서 빼기</button>' : ''}
      </div>
      ${hol ? '' : `<div class="grid2"><div class="field"><label for="cal-hol-name">쉬는 날 이름</label><input id="cal-hol-name" maxlength="30" placeholder="예: 임시공휴일" /></div>
        <div class="actions" style="align-items:end"><button class="btn-ghost" type="button" data-cal="hol-add">쉬는 날(공휴일)로 정하기</button></div></div>`}
      ${extraOpts ? `<div class="grid2"><div class="field"><label for="cal-extra">보강 추가할 반</label><select id="cal-extra">${extraOpts}</select></div>
        <div class="actions" style="align-items:end"><button class="btn-ghost" type="button" data-cal="extra">이 날 보강 추가</button></div></div>` : ''}
    </div>`;
}

async function onClick(e, panel) {
  const btn = e.target.closest('[data-cal]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.cal;
  const rerender = () => renderCalendarTab(panel);
  if (act === 'prev' || act === 'next') {
    const [y, m] = cal.month.split('-').map(Number);
    cal.month = new Date(Date.UTC(y, m - 1 + (act === 'next' ? 1 : -1), 1)).toISOString().slice(0, 7);
    cal.sel = null; rerender(); return;
  }
  if (act === 'day') { cal.sel = btn.dataset.date === cal.sel ? null : btn.dataset.date; rerender(); return; }
  if (act === 'range-off') { await rangeOff(btn, rerender); return; }
  btn.disabled = true;
  const date = cal.sel;
  const classId = btn.dataset.class ? Number(btn.dataset.class) : null;
  const setClassDay = async kind => {
    const r1 = await sb.from('class_days').delete().eq('class_id', classId).eq('date', date);
    if (r1.error) return r1;
    return kind ? sb.from('class_days').insert({ class_id: classId, date, kind }) : r1;
  };
  let res;
  let msg = '바꿨어요. 뒤 차시 날짜를 다시 계산했어요.';
  if (act === 'off') res = await setClassDay('off');
  else if (act === 'on') res = await setClassDay('on');
  else if (act === 'clear') res = await setClassDay(null);
  else if (act === 'extra') { const id = Number(document.getElementById('cal-extra').value); res = await sb.from('class_days').delete().eq('class_id', id).eq('date', date); if (!res.error) res = await sb.from('class_days').insert({ class_id: id, date, kind: 'extra' }); }
  else if (act === 'all-off') res = await sb.from('class_days').insert({ class_id: null, date, kind: 'off' });
  else if (act === 'all-on') res = await sb.from('class_days').delete().is('class_id', null).eq('date', date);
  else if (act === 'hol-del') { if (!confirm('이 날을 공휴일에서 뺄까요? 모든 반이 이 날 수업하는 것으로 계산돼요.')) { btn.disabled = false; return; } res = await sb.from('holidays').delete().eq('date', date); }
  else if (act === 'hol-add') { const name = document.getElementById('cal-hol-name').value.trim() || '쉬는 날'; res = await sb.from('holidays').insert({ date, name }); }
  else if (act === 'no-break') { res = await sb.from('break_checks').insert({ month: btn.dataset.month }); msg = '알겠어요. 이번 달은 휴강 없이 계산해요.'; }
  if (res?.error) { btn.disabled = false; fail(res.error); return; }
  toast(msg);
  rerender();
}

async function rangeOff(btn, rerender) {
  const from = document.getElementById('cal-range-from').value;
  const to = document.getElementById('cal-range-to').value;
  const who = document.getElementById('cal-range-who').value;
  const c = who === 'all' ? null : cal.classes.find(x => String(x.id) === who);
  if (who !== 'all' && !c) { toast('반을 다시 골라 주세요.'); return; }
  const days = cal.sd?.days || [];
  const existing = days.filter(d => d.class_id === null || (c && d.class_id === c.id)).map(d => d.date);
  const plan = rangeOffPlan({ from, to, classStart: c?.start_date ?? null, existing });
  if (plan.error) { toast(plan.error); return; }
  const target = c ? `${c.day} ${c.time} · ${c.title}` : '모든 반';
  const range = `${mdKo(from)}(${weekdayKo(from)}) ~ ${mdKo(to)}(${weekdayKo(to)})`;
  if (!plan.dates.length) {
    toast(plan.skipped ? '이 기간은 이미 모두 휴강(또는 따로 정한 날)이에요.' : '이 기간에는 그 반 수업 날짜가 없어요.');
    return;
  }
  const list = plan.dates.map(d => `${mdKo(d)}(${weekdayKo(d)})`).join(', ');
  const note = plan.skipped ? `
(이미 정해 둔 ${plan.skipped}일은 그대로 둬요.)` : '';
  if (!confirm(`${range}
${target} 휴강으로 정할까요?

휴강으로 넣는 날 ${plan.dates.length}일: ${list}${note}`)) return;
  btn.disabled = true;
  const res = await sb.from('class_days').insert(plan.dates.map(date => ({ class_id: c ? c.id : null, date, kind: 'off' })));
  if (res.error) { btn.disabled = false; fail(res.error, '휴강을 넣지 못했어요. 새로고침한 뒤 다시 해 주세요.'); return; }
  toast(`${plan.dates.length}일을 휴강으로 정했어요. 뒤 차시 날짜를 다시 계산했어요.`);
  cal.month = from.slice(0, 7); cal.sel = null;
  rerender();
}
