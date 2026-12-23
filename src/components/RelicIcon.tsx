import type { UpgradeId } from '../game/types';

interface RelicIconProps {
  id: UpgradeId;
  color: string;
}

export function RelicIcon({ id, color }: RelicIconProps) {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {id === 'multishot' && (
        <>
          <path d="M16 26L8 7" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M16 26V5" stroke="#fff3cf" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M16 26L24 7" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="8" cy="7" r="2.2" fill={color} />
          <circle cx="16" cy="5" r="2.5" fill="#fff3cf" />
          <circle cx="24" cy="7" r="2.2" fill={color} />
        </>
      )}
      {id === 'pierce' && (
        <>
          <path d="M5 16H27" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M21 10L27 16L21 22" stroke="#fff3cf" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="16" r="4" stroke="#fff3cf" strokeWidth="1.6" strokeOpacity="0.8" />
        </>
      )}
      {id === 'firerate' && (
        <>
          <path d="M16 4C21 11 24 15 24 20C24 24.4 20.4 28 16 28C11.6 28 8 24.4 8 20C8 15 11 11 16 4Z" stroke={color} strokeWidth="2.2" />
          <path d="M16 11C18.8 15 20 17.5 20 20C20 22.2 18.2 24 16 24C13.8 24 12 22.2 12 20C12 17.5 13.2 15 16 11Z" fill={color} />
        </>
      )}
      {id === 'dash' && (
        <>
          <path d="M6 12H18" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M4 17H22" stroke="#fff3cf" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M8 22H16" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18 11L27 17L18 23" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {id === 'vitality' && (
        <>
          <path
            d="M16 5L26 9V16C26 22 21.8 26.2 16 28C10.2 26.2 6 22 6 16V9L16 5Z"
            stroke={color}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16 11V21M11 16H21" stroke="#fff3cf" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {id === 'nova' && (
        <>
          <circle cx="16" cy="16" r="5" fill="#fff3cf" />
          <circle cx="16" cy="16" r="9.5" stroke={color} strokeWidth="1.8" strokeDasharray="3 3" />
          <path d="M16 3V6M16 26V29M3 16H6M26 16H29M6.8 6.8L9 9M23 23L25.2 25.2M25.2 6.8L23 9M9 23L6.8 25.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {id === 'magnet' && (
        <>
          <path d="M9 6V16C9 20.4 12.1 24 16 24C19.9 24 23 20.4 23 16V6" stroke={color} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M6.5 9.5H11.5M20.5 9.5H25.5" stroke="#fff3cf" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {id === 'ricochet' && (
        <>
          <path d="M6 22L16 9L26 22" stroke="#fff3cf" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 22H26V17" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6 8H26" stroke={color} strokeWidth="1.6" strokeOpacity="0.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
