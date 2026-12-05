import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CONSENT_VERSION = '2026-11-29';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ status: 'wrong' }, 405);
  let input: { class_id?: unknown; code?: unknown; consent?: { student_name?: unknown; agreed?: unknown; version?: unknown }; phone4?: unknown };
  try { input = await req.json(); } catch { return json({ status: 'wrong' }, 400); }
  const classId = Number(input?.class_id);
  const code = String(input?.code ?? '');
  if (!Number.isInteger(classId) || !/^\d{4}$/.test(code)) return json({ status: 'wrong' });
  const studentName = String(input?.consent?.student_name ?? '').trim();
  const agreed = input?.consent?.agreed === true
    && input?.consent?.version === CONSENT_VERSION
    && studentName.length >= 1 && studentName.length <= 30;

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
  });
  const { data: result, error } = await sb.rpc('get_lesson_notes', { p_class_id: classId, p_code: code });
  if (error) { console.error(error); return json({ status: 'error' }, 500); }
  if (result?.status !== 'ok') return json({ status: result?.status ?? 'wrong' });

  if (!agreed) return json({ status: 'consent_required', version: CONSENT_VERSION });
  const { error: ec } = await sb.from('photo_consents').upsert(
    { class_id: classId, student_name: studentName, consent_version: CONSENT_VERSION },
    { onConflict: 'class_id,student_name,consent_version', ignoreDuplicates: true }
  );
  if (ec) { console.error(ec); return json({ status: 'error' }, 500); }

  const { data: cls, error: e1 } = await sb.from('classes').select('total_steps').eq('id', classId).single();
  if (e1) { console.error(e1); return json({ status: 'error' }, 500); }
  const { data: rows, error: e2 } = await sb.from('lesson_photos').select('step, path')
    .eq('class_id', classId).lte('step', cls.total_steps)
    .order('step').order('sort_order').order('id');
  if (e2) { console.error(e2); return json({ status: 'error' }, 500); }

  const photos: Record<string, string[]> = {};
  if (rows.length) {
    const { data: signed, error: e3 } = await sb.storage.from('lesson-photos').createSignedUrls(rows.map(r => r.path), 3600);
    if (e3) { console.error(e3); return json({ status: 'error' }, 500); }
    rows.forEach((r, i) => {
      const url = signed?.[i]?.signedUrl;
      if (url) (photos[String(r.step)] ??= []).push(url);
    });
  }
  // 수업료: 학생 이름 + 어머니 전화 뒤 4자리가 명단과 맞을 때만 그 학생 상태 (실패해도 안내는 그대로 보여 줌)
  const phone4 = String(input?.phone4 ?? '');
  let fee: string | null = null;
  if (/^\d{4}$/.test(phone4)) {
    const { data: fs, error: ef } = await sb.rpc('parent_fee_status', { p_class_id: classId, p_name: studentName, p_phone4: phone4 });
    if (ef) console.error(ef); else fee = typeof fs === 'string' ? fs : null;
  }
  return json({ status: 'ok', notes: result.notes, photos, fee });
});
