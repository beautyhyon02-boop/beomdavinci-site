import { sb, toast, fail } from './admin-common.js';
import { loadSchedule, scheduleFor } from './admin-schedule.js';
import { shrink } from './admin-compose.js';
import { escapeHtml, mdKo, weekdayKo, MAX_PHOTOS_PER_UPLOAD } from './logic.js';

// 반별 사진 앨범: 차시(수업 날짜)마다 사진을 올리고 지운다. 사진은 공지 만들기의 차시 사진과 같은 것.
const alb = { classId: null, step: null, uploading: false };
const bound = new WeakSet();
const classLabel = c => `${c.day} ${c.time} · ${c.title}`;

export async function renderAlbumTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const cls = await sb.from('classes').select('*').order('sort_order').order('id');
  if (cls.error) { panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; fail(cls.error, '반 목록을 불러오지 못했어요.'); return; }
  const classes = cls.data;
  if (!classes.length) { panel.innerHTML = '<p class="empty">먼저 [반 관리]에서 반을 추가해 주세요.</p>'; return; }
  if (!classes.some(c => c.id === alb.classId)) alb.classId = classes[0].id;
  const c = classes.find(x => x.id === alb.classId);

  const [ph, sdRes] = await Promise.all([
    sb.from('lesson_photos').select('*').eq('class_id', c.id).order('sort_order').order('id'),
    loadSchedule().then(data => ({ data }), error => ({ error }))
  ]);
  if (ph.error) { panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; fail(ph.error, '사진을 불러오지 못했어요.'); return; }
  if (sdRes.error) console.error(sdRes.error);
  if (alb.classId !== c.id) return; // 불러오는 사이 다른 반을 골랐음

  let urls = {};
  if (ph.data.length) {
    const { data: signed, error } = await sb.storage.from('lesson-photos').createSignedUrls(ph.data.map(p => p.path), 3600);
    if (error) fail(error, '사진 미리보기를 불러오지 못했어요.');
    ph.data.forEach((p, i) => { urls[p.id] = signed?.[i]?.signedUrl || ''; });
  }
  const byStep = {};
  ph.data.forEach(p => { (byStep[p.step] ??= []).push(p); });
  const lessons = c.start_date && sdRes.data ? scheduleFor(c, sdRes.data).lessons : [];
  const dateOf = step => lessons.find(l => l.step === step)?.date || null;

  const sectionHtml = step => {
    const list = byStep[step] || [];
    const d = dateOf(step);
    return `
      <div class="card album-day" data-step="${step}">
        <div class="album-head">
          <h3>${d ? `${mdKo(d)}(${weekdayKo(d)})` : '날짜 미정'} · ${step}차시</h3>
          <span class="hint" style="margin-top:0">사진 ${list.length}장</span>
        </div>
        <div class="actions" style="margin-top:8px"><button class="btn" type="button" data-alb="pick" ${alb.uploading ? 'disabled' : ''}>사진 올리기 (한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지)</button></div>
        <p class="hint" data-alb-status>${alb.uploading && alb.step === step ? '올리는 중…' : ''}</p>
        ${list.length ? `<div class="thumbs">${list.map(p => `<div class="thumb" data-photo="${p.id}" data-path="${escapeHtml(p.path)}">${urls[p.id] ? `<img src="${escapeHtml(urls[p.id])}" alt="${step}차시 사진" loading="lazy" />` : '<p class="hint">미리보기 없음</p>'}<button type="button" data-alb="del">삭제</button></div>`).join('')}</div>` : ''}
      </div>`;
  };
  // 지난 수업·이번 수업은 최근 것부터, 앞으로 할 수업은 접어 둔다
  const cur = Math.min(c.current_step, c.total_steps);
  const past = [];
  for (let s = Math.max(cur, 1); s >= 1; s--) past.push(s);
  const future = [];
  for (let s = Math.max(cur, 1) + 1; s <= c.total_steps; s++) future.push(s);

  panel.innerHTML = `
    <div class="toolbar"><h2>📷 사진 앨범</h2></div>
    <div class="card">
      <div class="field" style="margin-top:0"><label for="alb-class">반</label><select id="alb-class" ${alb.uploading ? 'disabled' : ''}>${classes.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${escapeHtml(classLabel(x))}</option>`).join('')}</select></div>
      <p class="hint">수업 날짜(차시)별로 사진을 올려요. 그 반 학부모만 4자리 코드를 넣고 [수업 앨범]에서 볼 수 있어요. [공지 만들기]의 차시 사진과 같은 사진이에요.</p>
    </div>
    <input type="file" id="alb-files" accept="image/*" multiple hidden />
    ${past.map(sectionHtml).join('')}
    ${future.length ? `<details class="card"><summary>앞으로 할 수업 ${future.length}개 (미리 올릴 때만 펼치기)</summary>${future.map(sectionHtml).join('')}</details>` : ''}`;

  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('change', e => {
      if (e.target.id === 'alb-class') { alb.classId = Number(e.target.value); renderAlbumTab(panel); return; }
      if (e.target.id === 'alb-files') { const files = Array.from(e.target.files || []); e.target.value = ''; upload(files, panel); }
    });
    panel.addEventListener('click', e => onClick(e, panel));
  }
}

async function onClick(e, panel) {
  const btn = e.target.closest('[data-alb]');
  if (!btn) return;
  const step = Number(btn.closest('[data-step]')?.dataset.step);
  if (btn.dataset.alb === 'pick') {
    if (alb.uploading) { toast('사진을 올리는 중이에요. 끝난 뒤 다시 골라 주세요.'); return; }
    alb.step = step;
    document.getElementById('alb-files').click();
  } else if (btn.dataset.alb === 'del') {
    if (!confirm('이 사진을 삭제할까요? 학부모 앨범에서도 사라져요.')) return;
    const box = btn.closest('[data-photo]');
    btn.disabled = true;
    const { data: removed, error: e1 } = await sb.storage.from('lesson-photos').remove([box.dataset.path]);
    if (e1 || (removed?.length ?? 0) !== 1) { btn.disabled = false; fail(e1 || new Error('storage remove returned nothing'), '사진을 지우지 못했어요.'); return; }
    const { error: e2 } = await sb.from('lesson_photos').delete().eq('id', Number(box.dataset.photo));
    if (e2) { fail(e2, '사진 기록을 지우지 못했어요.'); return; }
    toast('사진을 삭제했어요');
    if (!alb.uploading) renderAlbumTab(panel); else box.remove();
  }
}

async function upload(files, panel) {
  if (!files.length || alb.uploading) return;
  if (files.length > MAX_PHOTOS_PER_UPLOAD) { toast(`한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지 올릴 수 있어요. 나눠서 올려 주세요.`); return; }
  const classId = alb.classId;
  const step = alb.step;
  if (!Number.isInteger(step) || step < 1) return;
  alb.uploading = true;
  panel.querySelectorAll('[data-alb=pick], #alb-class').forEach(el => { el.disabled = true; });
  const status = panel.querySelector(`.album-day[data-step="${step}"] [data-alb-status]`);
  let done = 0;
  const skipped = [];
  try {
    for (const file of files) {
      if (status) status.textContent = `${done + skipped.length + 1}/${files.length}장 올리는 중…`;
      try {
        const blob = await shrink(file);
        const path = `${classId}/${step}/${crypto.randomUUID()}.jpg`;
        const { error: e1 } = await sb.storage.from('lesson-photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (e1) { console.error(e1); skipped.push(file.name); continue; }
        const { error: e2 } = await sb.from('lesson_photos').insert({ class_id: classId, step, path, sort_order: Date.now() % 2147483647 });
        if (e2) { console.error(e2); await sb.storage.from('lesson-photos').remove([path]); skipped.push(file.name); continue; }
        done += 1;
      } catch (err) {
        console.error(err);
        skipped.push(file.name);
      }
    }
  } finally {
    alb.uploading = false;
  }
  toast(skipped.length ? `${done}장 올렸어요. ${skipped.length}장은 올리지 못했어요(형식 확인).` : `${done}장 올렸어요`);
  if (panel.isConnected) renderAlbumTab(panel);
}
