import cron from 'node-cron';

// Calendar matching for the existing minute-based scheduler, in the server TZ.
export function cronMatchesDate(expression: string, now: Date): boolean {
  if (!cron.validate(expression)) return false;
  const aliases: Record<string,number> = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12,sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
  const fields = expression.toLowerCase().replace(/[a-z]{3}/g, key => String(aliases[key] ?? key)).trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const values = [now.getMinutes(),now.getHours(),now.getDate(),now.getMonth()+1,now.getDay()];
  const bounds = [[0,59],[0,23],[1,31],[1,12],[0,7]];
  return fields.every((field,i) => field.split(',').some(item => {
    const [range, stepString] = item.split('/');
    const step = Number(stepString || 1);
    const [start,end] = range === '*' ? bounds[i] : range.includes('-') ? range.split('-').map(Number) : [Number(range),Number(range)];
    const matches = (value:number) => value >= start && value <= end && (value-start)%step === 0;
    return matches(values[i]) || (i===4 && values[i]===0 && matches(7));
  }));
}
