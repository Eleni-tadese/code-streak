import { lastWeek } from '@/lib/core';

/** Seven small squares, filled for each day with activity on any site. */
export function WeekStrip({ week }: { week?: boolean[] }) {
  if (!week) {
    return (
      <span className="mini-week unknown" title="Not known until every site can be read">
        ?
      </span>
    );
  }
  const days = lastWeek();
  const active = week.filter(Boolean).length;
  return (
    <span className="mini-week" title={`Active on ${active} of the last 7 days`}>
      {week.map((on, i) => {
        const name = new Date(`${days[i]}T12:00`).toLocaleDateString([], { weekday: 'long' });
        return <i key={i} className={on ? 'on' : undefined} title={`${name}: ${on ? 'active' : 'no activity'}`} />;
      })}
      <span className="mono">{active}/7</span>
    </span>
  );
}
