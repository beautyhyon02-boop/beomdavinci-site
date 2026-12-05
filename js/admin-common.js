import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export const state = { classes: [], courses: [], consents: [], guides: [], schedule: null, rosterPrefill: null, tab: 'classes' };

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

export function fail(error, msg = '저장하지 못했어요. 다시 시도해 주세요.') {
  console.error(error);
  toast(msg);
}

// 과정 안내를 저장하고(빈칸이면 지우고) state.guides 를 맞춘다
export async function saveCourseGuide(courseId, step, text) {
  const body = text.trim();
  const res = body
    ? await sb.from('course_guides').upsert({ course_id: courseId, step, body, updated_at: new Date().toISOString() }).select().single()
    : await sb.from('course_guides').delete().eq('course_id', courseId).eq('step', step);
  if (res.error) { fail(res.error, '과정 안내를 저장하지 못했어요.'); return false; }
  state.guides = state.guides.filter(g => !(g.course_id === courseId && g.step === step));
  if (body) state.guides.push(res.data);
  return true;
}
