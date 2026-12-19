import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
  /** Espaço preparado para substituição futura por arquivo .svg ou .png transparente */
  logoSrc?: string;
}

export function Logo({ className, size = 'md', light = true, logoSrc = '/assets/logo-hr.jpg' }: LogoProps) {
  const sizes = {
    sm: { img: 'h-10', text: 'text-base sm:text-lg', dot: 'h-2 w-2' },
    md: { img: 'h-12 sm:h-14', text: 'text-lg sm:text-xl', dot: 'h-2.5 w-2.5' },
    lg: { img: 'h-14 sm:h-16', text: 'text-xl sm:text-2xl', dot: 'h-3 w-3' },
  }[size];

  if (logoSrc) {
    return (
      <div className={cn('inline-flex items-center select-none', className)}>
        <img
          src={logoSrc}
          alt="Hub das Raquetes"
          className={cn(
            'w-auto rounded-lg object-contain',
            sizes.img,
            // No tema Dia o logo (fundo preto) vira um bloco escuro com acabamento
            !light && 'shadow-sm ring-1 ring-black/15'
          )}
        />
      </div>
    );
  }

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        className={cn('shrink-0 rounded-full bg-[#A3E635]', sizes.dot)}
        aria-hidden="true"
      />
      <span
        className={cn(
          'font-display leading-none tracking-tight',
          sizes.text,
          light ? 'text-[#F8F7F4]' : 'text-[#0A0A0A]'
        )}
      >
        <strong className="font-bold tracking-[-0.03em]">Hub</strong>{' '}
        <span
          className={cn(
            'font-normal tracking-[-0.01em]',
            light ? 'text-[#A1A1AA]' : 'text-[#52525B]'
          )}
        >
          das Raquetes
        </span>
      </span>
    </div>
  );
}
