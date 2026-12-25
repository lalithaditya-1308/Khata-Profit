import { formatMoney } from '../lib/format';
import type { Lang } from '../types';

// Theme colours, so the chart reads well in light and dark mode.
const C = {
  border: 'rgb(var(--c-border))',
  muted: 'rgb(var(--c-ink-muted))',
  primary: 'rgb(var(--c-primary))',
  accent: 'rgb(var(--c-accent))',
  surface: 'rgb(var(--c-surface))',
  ink: 'rgb(var(--c-ink))',
};

export interface LinePoint {
  label: string;
  thisWeekPaise: number;
  lastWeekPaise: number;
  dateLabel?: string;
}

function compactMoney(paise: number, _lang: Lang): string {
  const rupees = paise / 100;
  if (rupees === 0) return '₹0';
  if (rupees >= 10000000) return `₹${(rupees / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `₹${Math.round(rupees)}`;
}

export function LineChart({
  points,
  lang,
  seriesLabels,
}: {
  points: LinePoint[];
  lang: Lang;
  seriesLabels: [string, string];
}) {
  const W = 560;
  const H = 250;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxVal = Math.max(1, ...points.flatMap((p) => [p.thisWeekPaise, p.lastWeekPaise]));
  // round the top grid value up to a friendly step
  const roughStep = maxVal / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const step = Math.ceil(roughStep / magnitude) * magnitude;
  const top = step * 4;

  const x = (i: number) => padL + (points.length <= 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
  const y = (v: number) => padT + innerH - (v / top) * innerH;

  const line = (key: 'thisWeekPaise' | 'lastWeekPaise') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');

  const area =
    points.length > 0
      ? `${line('thisWeekPaise')} L${x(points.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${x(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`
      : '';

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden="true" />
          {seriesLabels[0]}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent/60" aria-hidden="true" />
          {seriesLabels[1]}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${seriesLabels[0]} and ${seriesLabels[1]}`}
      >
        {[0, 1, 2, 3, 4].map((g) => {
          const val = step * g;
          const yy = y(val);
          return (
            <g key={g}>
              <line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke={C.border} strokeWidth="1" />
              <text x={padL - 8} y={yy + 4} textAnchor="end" fontSize="11" fill={C.muted}>
                {compactMoney(val, lang)}
              </text>
            </g>
          );
        })}
        {points.length > 0 && (
          <>
            <path d={area} fill={C.primary} opacity="0.08" />
            <path d={line('lastWeekPaise')} fill="none" stroke={C.accent} strokeWidth="2" strokeDasharray="5 5" opacity="0.75" />
            <path d={line('thisWeekPaise')} fill="none" stroke={C.primary} strokeWidth="2.6" />
            {points.map((p, i) => (
              <g key={`${p.label}-${i}`}>
                <circle cx={x(i)} cy={y(p.thisWeekPaise)} r="4" fill={C.primary} stroke={C.surface} strokeWidth="2">
                  <title>{`${p.dateLabel ?? p.label}: ${formatMoney(p.thisWeekPaise, lang)}`}</title>
                </circle>
                <circle cx={x(i)} cy={y(p.lastWeekPaise)} r="3" fill={C.accent} stroke={C.surface} strokeWidth="1.5">
                  <title>{`${seriesLabels[1]} ${p.label}: ${formatMoney(p.lastWeekPaise, lang)}`}</title>
                </circle>
              </g>
            ))}
            {points.map((p, i) => (
              <text key={`lbl-${i}`} x={x(i)} y={H - 10} textAnchor="middle" fontSize="12" fill={C.muted}>
                {p.label}
              </text>
            ))}
          </>
        )}
      </svg>
    </div>
  );
}

export interface DonutSegment {
  label: string;
  valuePaise: number;
  color: string;
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string;
}) {
  const size = 180;
  const stroke = 24;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const nonNeg = segments.map((s) => ({ ...s, value: Math.max(0, s.valuePaise) }));
  const total = nonNeg.reduce((sum, s) => sum + s.value, 0);

  let offset = 0;
  const arcs = nonNeg.map((s) => {
    const frac = total > 0 ? s.value / total : 0;
    const len = frac * c;
    const arc = { ...s, dash: `${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`, offset };
    offset += len;
    return arc;
  });

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-44 w-44 shrink-0" role="img" aria-label={centerLabel}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.border} strokeWidth={stroke} />
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        {total > 0 &&
          arcs.map((a) => (
            <circle
              key={a.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={stroke}
              strokeDasharray={a.dash}
              strokeDashoffset={-a.offset}
            >
              <title>{`${a.label}: ${formatMoney(a.valuePaise)}`}</title>
            </circle>
          ))}
      </g>
      <text x="50%" y="47%" textAnchor="middle" fontSize="19" fontWeight="700" fill={C.ink}>
        {centerValue}
      </text>
      <text x="50%" y="60%" textAnchor="middle" fontSize="11" fill={C.muted}>
        {centerLabel}
      </text>
    </svg>
  );
}
