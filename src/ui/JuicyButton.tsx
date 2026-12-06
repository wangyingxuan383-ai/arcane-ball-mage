import React, { useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';

export type JuicyButtonVariant = 'gold' | 'green' | 'blue' | 'purple' | 'crimson' | 'slate';
export type JuicyButtonSize = 'sm' | 'md' | 'lg' | 'xl' | 'icon';

export interface JuicyButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: JuicyButtonVariant;
  size?: JuicyButtonSize;
  badgeCount?: number;
  badgeDot?: boolean;
  faceClassName?: string;
  labelClassName?: string;
  children: React.ReactNode;
}

const SIZE_FACE_CLASSES: Record<JuicyButtonSize, string> = {
  sm: 'min-h-[42px] px-3 py-1.5 text-sm',
  md: 'min-h-[48px] px-4 py-2 text-base',
  lg: 'min-h-[56px] px-6 py-2.5 text-lg',
  xl: 'min-h-[66px] px-7 py-3 text-2xl',
  icon: 'min-h-[44px] min-w-[44px] px-2.5 py-1.5 text-lg',
};

const SIZE_RADIUS_LIP: Record<JuicyButtonSize, React.CSSProperties> = {
  sm: { '--btn-lip': '5px', '--btn-radius': '13px' } as React.CSSProperties,
  md: { '--btn-lip': '6px', '--btn-radius': '15px' } as React.CSSProperties,
  lg: { '--btn-lip': '6px', '--btn-radius': '18px' } as React.CSSProperties,
  xl: { '--btn-lip': '6px', '--btn-radius': '20px' } as React.CSSProperties,
  icon: { '--btn-lip': '5px', '--btn-radius': '14px' } as React.CSSProperties,
};

export const JuicyButton: React.FC<JuicyButtonProps> = ({
  variant = 'gold',
  size = 'md',
  badgeCount = 0,
  badgeDot = false,
  className = '',
  faceClassName = '',
  labelClassName = '',
  style,
  disabled,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onClick,
  children,
  type = 'button',
  ...rest
}) => {
  const [pressed, setPressed] = useState(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!disabled) {
      setPressed(true);
      soundDirector.unlock();
      soundDirector.playButtonDown();
    }
    onPointerDown?.(e);
  };

  const clearPressed = () => {
    if (pressed) {
      setPressed(false);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) {
      e.preventDefault();
      return;
    }
    setPressed(false);
    soundDirector.playButtonUp();
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      style={{ ...SIZE_RADIUS_LIP[size], ...style }}
      className={`sc-btn sc-btn--${variant} ${pressed ? 'is-pressed' : ''} ${className}`}
      onPointerDown={handlePointerDown}
      onPointerUp={(e) => {
        clearPressed();
        onPointerUp?.(e);
      }}
      onPointerLeave={(e) => {
        clearPressed();
        onPointerLeave?.(e);
      }}
      onPointerCancel={(e) => {
        clearPressed();
        onPointerCancel?.(e);
      }}
      onClick={handleClick}
      {...rest}
    >
      <span className="sc-btn__edge" aria-hidden="true" />
      <span className={`sc-btn__face ${SIZE_FACE_CLASSES[size]} ${faceClassName}`}>
        <span className={`sc-btn__label ${labelClassName}`}>{children}</span>
      </span>
      {badgeCount > 0 ? (
        <span
          data-testid="button-badge-pip"
          className="animate-badge-pip pointer-events-none absolute -top-1.5 -right-1.5 z-20 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d] px-1.5 text-xs font-black text-white shadow-md"
        >
          {badgeCount}
        </span>
      ) : badgeDot ? (
        <span
          data-testid="button-badge-dot"
          aria-hidden="true"
          className="animate-badge-pip pointer-events-none absolute -top-1 -right-1 z-20 h-[11px] w-[11px] rounded-full border-[1.5px] border-[#120c22] bg-gradient-to-b from-[#fbbf24] via-[#f97316] to-[#e11d48] shadow-[0_2px_6px_rgba(225,29,72,0.55)]"
        />
      ) : null}
    </button>
  );
};
