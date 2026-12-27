import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 40, className }: BrandLogoProps) {
  const rawId = useId().replace(/:/g, '');
  const bgId = `${rawId}-bg`;
  const hId = `${rawId}-h`;
  const cId = `${rawId}-c`;
  const mId = `${rawId}-m`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Tiku Studio"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0052FF" />
          <stop offset="100%" stopColor="#0068FF" />
        </linearGradient>
        <pattern id={hId} width="12" height="12" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="12" stroke="#fff" strokeWidth="2.2" strokeOpacity="0.11" />
        </pattern>
        <clipPath id={cId}>
          <rect width="512" height="512" rx="126" />
        </clipPath>
        <mask id={mId}>
          <rect width="512" height="512" fill="#fff" />
          <path d="M174 168h158v48h-104v44h86v46h-86v68h-54Z" fill="#000" />
        </mask>
      </defs>
      <g clipPath={`url(#${cId})`}>
        <rect width="512" height="512" fill={`url(#${bgId})`} />
        <path d="M0 0h118v118H0zm114 396h284v116H114z" fill={`url(#${hId})`} />
        <g stroke="#fff" strokeWidth="2" strokeDasharray="9 8" strokeOpacity="0.13" fill="none">
          <line x1="114" y1="0" x2="114" y2="512" />
          <line x1="398" y1="0" x2="398" y2="512" />
          <line x1="0" y1="138" x2="512" y2="48" />
          <line x1="0" y1="444" x2="512" y2="354" />
        </g>
        <g transform="translate(256 256) skewY(-10) translate(-256 -256)">
          <path
            mask={`url(#${mId})`}
            fill="#fff"
            d="M158 112h206a34 34 0 0 1 34 34v118h-62v124a10 10 0 0 1-10 10H150a36 36 0 0 1-36-36V158h44Z"
          />
          <rect x="348" y="294" width="50" height="44" rx="2" fill="#fff" />
          <rect x="348" y="352" width="50" height="46" rx="2" fill="#fff" />
        </g>
      </g>
    </svg>
  );
}
