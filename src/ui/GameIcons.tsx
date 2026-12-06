import React from 'react';

interface IconProps {
  className?: string;
  size?: number;
}

/** Supercell-style Star Gold Coin (replaces bank-temple system emoji 🪙) */
export const CoinIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_2px_rgba(0,0,0,0.65)] ${className}`}
  >
    <circle cx="16" cy="16" r="13.5" fill="#F59E0B" stroke="#120C22" strokeWidth="2.8" />
    <circle cx="16" cy="15.2" r="10.2" fill="#FDE047" stroke="#B45309" strokeWidth="1.6" />
    <path
      d="M8.5 11.5C10.2 7.8 14.5 6.4 18.8 7.2"
      stroke="#FEF9C3"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M16 9.2L17.8 13.1L22 13.6L18.9 16.5L19.7 20.7L16 18.6L12.3 20.7L13.1 16.5L10 13.6L14.2 13.1L16 9.2Z"
      fill="#D97706"
      stroke="#92400E"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

/** Faceted Arcane Sky Gem (replaces system emoji 💎) */
export const GemIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_2px_rgba(0,0,0,0.65)] ${className}`}
  >
    <path
      d="M9.5 5.5H22.5L28.5 13L16 27.5L3.5 13L9.5 5.5Z"
      fill="#38BDF8"
      stroke="#120C22"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    <path d="M9.5 5.5L16 13L22.5 5.5H9.5Z" fill="#BAE6FD" />
    <path d="M3.5 13H28.5L16 27.5L3.5 13Z" fill="#0284C7" fillOpacity="0.65" />
    <path d="M11 13L16 27.5L21 13H11Z" fill="#7DD3FC" fillOpacity="0.85" />
  </svg>
);

/** Chunky Supercell-style Glowing Violet-Magenta Arcane Star Crystal (#120C22 outline) */
export const CrystalIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_4px_rgba(192,38,211,0.55)] ${className}`}
  >
    {/* Outer 6-point faceted arcane crystal silhouette */}
    <path
      d="M16 2.8L25.6 9.8L23.8 22.4L16 29.2L8.2 22.4L6.4 9.8L16 2.8Z"
      fill="#C026D3"
      stroke="#120C22"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    {/* Upper bright lavender-pink crown facet */}
    <path d="M16 4.4L24 10.4L16 14.6L8 10.4L16 4.4Z" fill="#F5D0FE" />
    {/* Center glowing violet prism core */}
    <path d="M10.5 11.2L16 7.4L21.5 11.2L20.2 21L16 25.4L11.8 21L10.5 11.2Z" fill="#E879F9" />
    {/* Lower deep purple shadow bevel */}
    <path
      d="M8.2 22.4L16 16.5L23.8 22.4L16 27.6L8.2 22.4Z"
      fill="#7E22CE"
      fillOpacity="0.82"
    />
    {/* Crisp 4-point star glint */}
    <path
      d="M16 8.4L17.3 12.7L21.6 14L17.3 15.3L16 19.6L14.7 15.3L10.4 14L14.7 12.7L16 8.4Z"
      fill="#FFFFFF"
      fillOpacity="0.92"
    />
  </svg>
);

/** Chunky 3D Beveled Victory & Chapter Star (replaces flat ★ glyph) */
export const Star3DIcon: React.FC<IconProps & { lit?: boolean; uid?: string }> = ({
  className = '',
  size = 44,
  lit = true,
  uid = 's',
}) => {
  const gradId = `starGrad_${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${
        lit
          ? 'drop-shadow-[0_4px_10px_rgba(251,191,36,0.85)]'
          : 'opacity-90 drop-shadow-[0_1px_0_rgba(255,255,255,0.24)]'
      } ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="24" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={lit ? '#FFF799' : '#64748B'} />
          <stop offset="52%" stopColor={lit ? '#FACC15' : '#3B485E'} />
          <stop offset="100%" stopColor={lit ? '#D97706' : '#1E293B'} />
        </linearGradient>
      </defs>
      <path
        d="M24 4.5L29.9 16.6L43.3 18.5L33.6 27.9L35.9 41.2L24 34.9L12.1 41.2L14.4 27.9L4.7 18.5L18.1 16.6L24 4.5Z"
        fill={`url(#${gradId})`}
        stroke="#120C22"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {lit && (
        <path
          d="M24 8.5L28.5 17.8L38.5 19.2L24 23.5L14.5 18.6L19.5 17.8L24 8.5Z"
          fill="#FEF9C3"
          fillOpacity="0.6"
        />
      )}
    </svg>
  );
};

/** Crisp Outlined Retry Arrow (replaces clashing blue-square Windows emoji 🔄) */
export const RetryIcon: React.FC<IconProps> = ({ className = '', size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_0_#120c22] ${className}`}
  >
    <path
      d="M22.5 14A8.5 8.5 0 1 1 19.8 7.8M22.5 4.5V10.5H16.5"
      stroke="#FFFFFF"
      strokeWidth="3.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Crisp Outlined Double-Chevron Next Icon (replaces clashing blue-square emoji ⏭️) */
export const NextIcon: React.FC<IconProps> = ({ className = '', size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_0_#120c22] ${className}`}
  >
    <path
      d="M6.5 6.5L15 14L6.5 21.5V6.5Z"
      fill="#FFFFFF"
      stroke="#120C22"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M15 6.5L23.5 14L15 21.5V6.5Z"
      fill="#FFFFFF"
      stroke="#120C22"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
  </svg>
);

/** Crisp Outlined Pause Bars Icon */
export const PauseIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_0_#120c22] ${className}`}
  >
    <rect x="5" y="4" width="5.2" height="16" rx="2" fill="#FFFFFF" stroke="#120C22" strokeWidth="2" />
    <rect x="13.8" y="4" width="5.2" height="16" rx="2" fill="#FFFFFF" stroke="#120C22" strokeWidth="2" />
  </svg>
);

/** FGO-Style Golden Astral Summon Ticket (星轨呼符 🎫) */
export const TicketIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)] ${className}`}
  >
    <path
      d="M5 8C5 6.9 5.9 6 7 6H25C26.1 6 27 6.9 27 8V12.5C25.1 12.5 23.5 14.1 23.5 16C23.5 17.9 25.1 19.5 27 19.5V24C27 25.1 26.1 26 25 26H7C5.9 26 5 25.1 5 24V19.5C6.9 19.5 8.5 17.9 8.5 16C8.5 14.1 6.9 12.5 5 12.5V8Z"
      fill="#F59E0B"
      stroke="#120C22"
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <rect x="9.5" y="9" width="13" height="14" rx="2" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.4" />
    <path
      d="M16 11L17.4 14.2L20.8 14.6L18.2 16.9L18.9 20.3L16 18.5L13.1 20.3L13.8 16.9L11.2 14.6L14.6 14.2L16 11Z"
      fill="#2563EB"
      stroke="#1E3A8A"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

/** Rainbow Prismatic Starlight Quartz (星芒圣晶 🌟) */
export const StarlightIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_4px_rgba(244,114,182,0.65)] ${className}`}
  >
    <path
      d="M16 2.5L20.2 11.4L29.5 16L20.2 20.6L16 29.5L11.8 20.6L2.5 16L11.8 11.4L16 2.5Z"
      fill="#F472B6"
      stroke="#120C22"
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <path
      d="M16 6L18.8 12.6L25.5 16L18.8 19.4L16 26L13.2 19.4L6.5 16L13.2 12.6L16 6Z"
      fill="#FDE047"
    />
    <circle cx="16" cy="16" r="3.4" fill="#FFFFFF" />
  </svg>
);

/** Arcane Tome / Encyclopedia Book Icon (万象图鉴 📖) */
export const CodexBookIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_2px_rgba(0,0,0,0.65)] ${className}`}
  >
    <path
      d="M6 6.5C6 5.1 7.1 4 8.5 4H24.5C25.6 4 26.5 4.9 26.5 6V25C26.5 26.7 25.2 28 23.5 28H8.5C6.8 28 5.5 26.7 5.5 25V7.5C5.5 6.9 5.7 6.7 6 6.5Z"
      fill="#7C3AED"
      stroke="#120C22"
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <path d="M9.5 4V24H26" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" />
    <rect x="8" y="23" width="16.5" height="3.2" rx="1.5" fill="#FEF3C7" />
    <path
      d="M17.5 9.5L18.7 12.4L21.8 12.7L19.4 14.8L20.1 17.9L17.5 16.3L14.9 17.9L15.6 14.8L13.2 12.7L16.3 12.4L17.5 9.5Z"
      fill="#FDE047"
    />
  </svg>
);

/** Crisp Outlined Settings Gear Icon (偏好设置 ⚙️) */
export const SettingsGearIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_0_#120c22] ${className}`}
  >
    <path
      d="M11.8 3.5H16.2L17 6.4L19.4 7.8L22.3 6.9L24.5 10.7L22.3 12.8V15.2L24.5 17.3L22.3 21.1L19.4 20.2L17 21.6L16.2 24.5H11.8L11 21.6L8.6 20.2L5.7 21.1L3.5 17.3L5.7 15.2V12.8L3.5 10.7L5.7 6.9L8.6 7.8L11 6.4L11.8 3.5Z"
      fill="#E2E8F0"
      stroke="#120C22"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
    <circle cx="14" cy="14" r="4.2" fill="#38BDF8" stroke="#120C22" strokeWidth="2.2" />
  </svg>
);

/** Crimson Master Command Seal Crest (御主三划令咒 🩸) */
export const CommandSealIcon: React.FC<IconProps & { charges?: number }> = ({
  className = '',
  size = 22,
  charges = 3,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_4px_rgba(225,29,72,0.75)] ${className}`}
  >
    <circle
      cx="16"
      cy="16"
      r="13.5"
      fill="#1E1028"
      stroke={charges > 0 ? '#FB7185' : '#475569'}
      strokeWidth="2.4"
    />
    {/* Stroke 1: Center Sword */}
    <path
      d="M16 4.5L18.6 13.5L16 26.5L13.4 13.5L16 4.5Z"
      fill={charges >= 1 ? '#F43F5E' : '#334155'}
      stroke="#120C22"
      strokeWidth="1.4"
    />
    {/* Stroke 2: Left Wing */}
    <path
      d="M6.5 12.5C9.5 10.2 12.2 12 13 16.5C10.2 18.8 7.5 17.5 6.5 12.5Z"
      fill={charges >= 2 ? '#FB7185' : '#334155'}
      stroke="#120C22"
      strokeWidth="1.4"
    />
    {/* Stroke 3: Right Wing */}
    <path
      d="M25.5 12.5C22.5 10.2 19.8 12 19 16.5C21.8 18.8 24.5 17.5 25.5 12.5Z"
      fill={charges >= 3 ? '#FDA4AF' : '#334155'}
      stroke="#120C22"
      strokeWidth="1.4"
    />
  </svg>
);
