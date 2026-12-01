import React from 'react';

interface AptLogoMarkProps {
  size?: number;
  radius?: number;
  style?: React.CSSProperties;
}

let gradientCounter = 0;

/** Official aptPOS brand mark (blue gradient rounded tile with shopping bag) */
export const AptLogoMark: React.FC<AptLogoMarkProps> = ({ size = 40, radius, style }) => {
  const gradientId = React.useMemo(() => `apt-brand-${(gradientCounter += 1)}`, []);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 136 136"
      role="img"
      aria-label="aptPOS"
      style={{ display: 'block', flexShrink: 0, borderRadius: radius, ...style }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#00B4FF" />
          <stop offset="1" stopColor="#0A4BD9" />
        </linearGradient>
      </defs>
      <rect width="136" height="136" rx="28" fill={`url(#${gradientId})`} />
      <path
        d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25"
        fill="none"
        stroke="#ffffff"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
};
