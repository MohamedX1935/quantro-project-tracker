import React from 'react';

interface QuantroMarkProps {
  size?: number;
  variant?: 'dark' | 'light';
  className?: string;
}

export const QuantroMark = ({
  size = 28,
  variant = 'dark',
  className = '',
}: QuantroMarkProps) => {
  const isDarkSurface = variant === 'dark';
  const tileBg = isDarkSurface ? '#24221F' : '#161513';
  const primaryCell = '#F6F4EF';
  const secondaryCell = isDarkSurface ? 'rgba(246, 244, 239, 0.28)' : 'rgba(246, 244, 239, 0.34)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="6" fill={tileBg} />
      <rect x="6" y="6" width="8.5" height="8.5" rx="1.5" fill={primaryCell} />
      <rect x="17.5" y="6" width="8.5" height="8.5" rx="1.5" fill={secondaryCell} />
      <rect x="6" y="17.5" width="8.5" height="8.5" rx="1.5" fill={secondaryCell} />
      <rect x="17.5" y="17.5" width="8.5" height="8.5" rx="1.5" fill="#C84B31" />
    </svg>
  );
};

interface QuantroBrandProps {
  variant?: 'dark' | 'light';
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const QuantroBrand = ({
  variant = 'dark',
  subtitle,
  size = 'md',
}: QuantroBrandProps) => {
  const markSize = size === 'lg' ? 34 : size === 'sm' ? 24 : 28;
  const textClass =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-[19px]';
  const inkClass = variant === 'dark' ? 'text-[#F6F4EF]' : 'text-[#181715]';
  const subClass = variant === 'dark' ? 'text-[#8E8982]' : 'text-[#6E6963]';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <QuantroMark size={markSize} variant={variant} className="shrink-0" />
      <div className="leading-none">
        <span className={`font-display font-bold tracking-tight ${textClass} ${inkClass}`}>
          quantro
        </span>
        {subtitle && (
          <p className={`mt-1 text-[11px] font-mono uppercase tracking-[0.12em] ${subClass}`}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
