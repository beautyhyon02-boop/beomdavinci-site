import { sb } from './admin-common.js';
import { lessonSchedule } from './logic.js';

export async function loadSchedule() {
  const [h, d, b] = await Promise.all([
    sb.from('holidays').select('date, name'),
    sb.from('class_days').select('*'),
    sb.from('break_checks').select('month')
  ]);
  const err = h.error || d.error || b.error;
  if (err) throw err;
  return {
    holidays: Object.fromEntries(h.data.map(x => [x.date, x.name])),
    days: d.data,
    checks: new Set(b.data.map(x => x.month))
  };
}

export function scheduleFor(c, sd) {
  const mine = sd.days.filter(x => x.class_id === c.id);
  return lessonSchedule({
    startDate: c.start_date, totalSteps: c.total_steps, holidays: sd.holidays,
    offs: sd.days.filter(x => x.kind === 'off' && (x.class_id === c.id || x.class_id === null)).map(x => x.date),
    extras: mine.filter(x => x.kind === 'extra').map(x => x.date),
    ons: mine.filter(x => x.kind === 'on').map(x => x.date)
  });
}
