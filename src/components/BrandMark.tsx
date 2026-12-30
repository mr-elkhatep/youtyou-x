interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showWordmark?: boolean;
  className?: string;
}

export function BrandMark({
  size = 'md',
  inverted = false,
  showWordmark = true,
  className = '',
}: BrandMarkProps) {
  const iconDim =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-lg';
  const radiusClass = size === 'lg' ? 'rounded-[10px]' : 'rounded-[8px]';

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`${iconDim} ${radiusClass} bg-[#E50914] flex items-center justify-center shrink-0`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="w-[58%] h-[58%]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M8.5 6.25L18.25 12L8.5 17.75V6.25Z"
            fill="#FFFFFF"
          />
          <path
            d="M5.25 8.5L7.1 12L5.25 15.5"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.72"
          />
        </svg>
      </span>
      {showWordmark && (
        <span
          className={`font-display ${textClass} font-extrabold tracking-tight leading-none ${
            inverted ? 'text-white' : 'text-zinc-950 dark:text-white'
          }`}
        >
          يوتيو<span className="text-[#E50914]">-إكس</span>
        </span>
      )}
    </span>
  );
}
