import { useEffect, useRef } from 'react';
import { ArrowDown, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface CinematicOpeningProps {
  totalTorneios?: number | null;
}

export function CinematicOpening({ totalTorneios }: CinematicOpeningProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = true;
      const playPromise = video.play();
      if (playPromise) {
        playPromise.catch(() => {
          // Alguns navegadores móveis aguardam interação; poster já aparece limpo
        });
      }
    }

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const el = contentRef.current;
        if (!el) return;
        const vh = window.innerHeight || 1;
        const progress = Math.min(1, Math.max(0, window.scrollY / (vh * 0.78)));
        el.style.opacity = String(1 - progress * 0.92);
        el.style.transform = `translate3d(0, ${-progress * 36}px, 0)`;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section
      className="hero-sticky"
      aria-label="Abertura em vídeo Hub das Raquetes"
    >
      {/* Vídeo rodando continuamente em loop, fixo durante a rolagem até a pesquisa */}
      <video
        ref={videoRef}
        src="/assets/video/hero.mp4"
        poster="/assets/video/hero-poster.webp"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        className="absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Degradê editorial suave para leitura fluida sem pop-up nem caixa */}
      <div className="hero-scrim" aria-hidden="true" />

      {/* Tipografia fluida diretamente sobre a cena */}
      <div
        ref={contentRef}
        className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pt-24 pb-12 will-change-transform sm:px-6 sm:pb-16 lg:px-8 lg:pb-20"
      >
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-[0.2em] text-[#A3E635] uppercase sm:text-sm">
            <span className="h-2 w-2 rounded-full bg-[#A3E635]" />
            {typeof totalTorneios === 'number' && totalTorneios > 0
              ? `${totalTorneios} torneios com inscrições abertas`
              : 'Brasil · Atualizado diariamente'}
          </p>

          <h1 className="mt-3 text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-[#F8F7F4] drop-shadow-[0_2px_24px_rgba(0,0,0,0.55)] sm:text-5xl lg:text-6xl">
            Todos os torneios de raquete do Brasil em um só lugar.
          </h1>

          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#E4E4E7] drop-shadow-[0_1px_12px_rgba(0,0,0,0.65)] sm:text-lg">
            Chega de procurar campeonatos em dezenas de sites e grupos. Filtre torneios de Beach
            Tennis, Tênis, Padel e Pickleball por nome, cidade, estado, data e categoria — e chame
            sua dupla em um clique.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <a href="#torneios">
              <Button
                variant="lime"
                size="lg"
                className="h-13 rounded-full bg-[#A3E635] px-8 text-base font-bold text-[#0A0A0A] shadow-lg shadow-black/40 hover:bg-[#84CC16]"
              >
                <Calendar className="h-4 w-4" />
                Pesquisar Torneios
              </Button>
            </a>

            <a
              href="#torneios"
              className="inline-flex items-center gap-2 text-sm font-semibold tracking-wide text-[#E4E4E7] transition-colors hover:text-[#A3E635]"
            >
              <span>Role para entrar no calendário</span>
              <ArrowDown className="h-4 w-4 text-[#A3E635]" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
