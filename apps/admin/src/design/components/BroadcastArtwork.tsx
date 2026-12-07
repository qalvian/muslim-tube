import {
  BROADCAST_ARTWORK_SPECS,
  type BroadcastArtworkKey,
} from '@muslimtube/shared';

export function BroadcastArtwork({
  artwork,
  size = 44,
  color = 'currentColor',
}: {
  artwork?: BroadcastArtworkKey | null;
  size?: number;
  color?: string;
}) {
  if (!artwork || artwork === 'none') return null;
  const specs = BROADCAST_ARTWORK_SPECS[artwork];
  if (!specs) return null;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0, color }}
    >
      {specs.map((item, idx) => {
        const strokeOnly = item.stroke === true;
        if (item.kind === 'circle') {
          return (
            <circle
              key={idx}
              cx={item.cx}
              cy={item.cy}
              r={item.r}
              fill={strokeOnly ? 'none' : color}
              stroke={strokeOnly ? color : 'none'}
              strokeWidth={item.strokeWidth}
              fillOpacity={strokeOnly ? undefined : item.opacity ?? 1}
              strokeOpacity={strokeOnly ? item.opacity ?? 1 : undefined}
            />
          );
        }
        if (item.kind === 'rect') {
          return (
            <rect
              key={idx}
              x={item.x}
              y={item.y}
              width={item.w}
              height={item.h}
              rx={item.rx}
              fill={strokeOnly ? 'none' : color}
              stroke={strokeOnly ? color : 'none'}
              strokeWidth={item.strokeWidth}
              fillOpacity={strokeOnly ? undefined : item.opacity ?? 1}
              strokeOpacity={strokeOnly ? item.opacity ?? 1 : undefined}
            />
          );
        }
        return (
          <path
            key={idx}
            d={item.d}
            fill={strokeOnly ? 'none' : color}
            stroke={strokeOnly ? color : 'none'}
            strokeWidth={item.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fillOpacity={strokeOnly ? undefined : item.opacity ?? 1}
            strokeOpacity={strokeOnly ? item.opacity ?? 1 : undefined}
          />
        );
      })}
    </svg>
  );
}
