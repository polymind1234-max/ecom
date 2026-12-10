import { useId } from 'react';

type EcomLogoSize = 'xs' | 'sm' | 'header' | 'md' | 'lg';

interface EcomLogoProps {
  size?: EcomLogoSize;
  showTrademark?: boolean;
  showSwoosh?: boolean;
  className?: string;
}

const SIZE_STYLES: Record<
  EcomLogoSize,
  { text: string; tm: string; tmPad: string; swooshSize: string; swooshMargin: string }
> = {
  xs: {
    text: 'text-[17px]',
    tm: 'text-[6px] -top-[1px]',
    tmPad: 'pr-[11px]',
    swooshSize: 'w-[42px] h-[6.5px]',
    swooshMargin: '-mt-[1.5px]',
  },
  sm: {
    text: 'text-[22px]',
    tm: 'text-[7px] -top-[1px]',
    tmPad: 'pr-[13px]',
    swooshSize: 'w-[54px] h-[8.5px]',
    swooshMargin: '-mt-[2px]',
  },
  header: {
    text: 'text-[28px] sm:text-[32px]',
    tm: 'text-[8px] sm:text-[9px] -top-[1.5px]',
    tmPad: 'pr-[15px] sm:pr-[17px]',
    swooshSize: 'w-[68px] sm:w-[78px] h-[10.5px] sm:h-[12px]',
    swooshMargin: '-mt-[2.5px]',
  },
  md: {
    text: 'text-[26px]',
    tm: 'text-[8px] -top-[1px]',
    tmPad: 'pr-[15px]',
    swooshSize: 'w-[64px] h-[10px]',
    swooshMargin: '-mt-[2.5px]',
  },
  lg: {
    text: 'text-[36px] sm:text-[42px]',
    tm: 'text-[10px] sm:text-[11px] -top-[2px]',
    tmPad: 'pr-[19px] sm:pr-[21px]',
    swooshSize: 'w-[88px] sm:w-[104px] h-[14px] sm:h-[16px]',
    swooshMargin: '-mt-[3.5px]',
  },
};

export function EcomLogo({
  size = 'header',
  showTrademark = true,
  showSwoosh = true,
  className = '',
}: EcomLogoProps) {
  const rawId = useId();
  const gradId = `ecom-swoosh-${rawId.replace(/:/g, '')}`;
  const styles = SIZE_STYLES[size];

  return (
    <span
      className={`inline-flex shrink-0 flex-col items-center select-none leading-none ${
        showTrademark ? styles.tmPad : ''
      } ${className}`}
      aria-label="ecom"
    >
      <span className="relative inline-flex items-baseline leading-[0.86]">
        <span
          className={`font-display font-bold tracking-[-0.065em] inline-flex items-baseline whitespace-nowrap ${styles.text}`}
        >
          <span className="text-[#e53238]">e</span>
          <span className="text-[#0064d2]">c</span>
          <span className="text-[#f5af02]">o</span>
          <span className="text-[#86b817]">m</span>
        </span>
        {showTrademark && (
          <span
            aria-hidden="true"
            className={`font-display font-bold text-[#191919] tracking-normal leading-none absolute left-full ml-[1.5px] whitespace-nowrap ${styles.tm}`}
          >
            TM
          </span>
        )}
      </span>

      {showSwoosh && (
        <svg
          viewBox="0 0 180 26"
          preserveAspectRatio="xMidYMid meet"
          className={`block shrink-0 overflow-visible ${styles.swooshSize} ${styles.swooshMargin}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={gradId}
              x1="4"
              y1="13"
              x2="168"
              y2="13"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#e53238" />
              <stop offset="22%" stopColor="#6c3ea6" />
              <stop offset="36%" stopColor="#0064d2" />
              <stop offset="52%" stopColor="#35827f" />
              <stop offset="68%" stopColor="#f5af02" />
              <stop offset="86%" stopColor="#86b817" />
              <stop offset="100%" stopColor="#86b817" />
            </linearGradient>
          </defs>

          {/* Tapered smiling rainbow crescent */}
          <path
            d="M 4 5.5 C 46 25.5, 118 25.5, 159 6.5 C 118 19.2, 46 19.2, 4 5.5 Z"
            fill={`url(#${gradId})`}
            stroke={`url(#${gradId})`}
            strokeWidth="1.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Curved lime-green arrowhead */}
          <path
            d="M 149.5 3.6 C 155 3.8, 159.8 5, 161.2 6.8 C 160 9.8, 157.4 13, 154.6 15.2"
            fill="none"
            stroke="#86b817"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Accent dot beside arrowhead */}
          <circle cx="167.5" cy="2.8" r="2.1" fill="#86b817" />
        </svg>
      )}
    </span>
  );
}
