import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  /** true = logo claro (branco + limão) para fundos escuros; false = versão para fundos claros */
  light?: boolean;
  /** Permite forçar um arquivo específico; por padrão usa o kit transparente conforme o fundo */
  logoSrc?: string;
}

export function Logo({ className, size = 'md', light = false, logoSrc }: LogoProps) {
  const sizes = {
    sm: 'h-10',
    md: 'h-12 sm:h-14',
    lg: 'h-11 sm:h-12',
  }[size];

  const src =
    logoSrc ??
    (light
      ? '/assets/logo/logo-horizontal-escuro.svg'
      : '/assets/logo/logo-horizontal-claro.svg');

  return (
    <div className={cn('inline-flex items-center select-none', className)}>
      <img
        src={src}
        alt="Hub das Raquetes"
        className={cn('w-auto object-contain', sizes)}
      />
    </div>
  );
}
