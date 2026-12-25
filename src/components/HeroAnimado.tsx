import { useEffect, useRef } from 'react';
import type { Esporte } from '@/lib/constants';
import { cn } from '@/lib/utils';

/**
 * Hero aprovado pela Alessandra (24/12/2026): bolinha ultrarealista em
 * jogo, título entrando linha a linha, faixas diagonais dos 4 esportes
 * com jogadores jogando em vídeo em loop e diferencial. Tocar numa
 * faixa filtra a modalidade e desce para a busca. Estrutura e desenho
 * do site intactos. As etiquetas "vários sites/grupos/buscas" saíram
 * a pedido dela em 25/12, sem nada no lugar.
 */

const FAIXAS: {
  esporte: Esporte;
  video: string;
  poster: string;
  posicao: string;
}[] = [
  {
    esporte: 'Beach Tennis',
    video: '/assets/hero/beach-tennis-jogando.mp4',
    poster: '/assets/hero/beach-tennis-poster.webp',
    posicao: 'object-[38%_18%]',
  },
  {
    esporte: 'Tênis',
    video: '/assets/hero/tenis-jogando.mp4',
    poster: '/assets/hero/tenis-poster.webp',
    posicao: 'object-[55%_30%]',
  },
  {
    esporte: 'Padel',
    video: '/assets/hero/padel-jogando.mp4',
    poster: '/assets/hero/padel-poster.webp',
    posicao: 'object-[45%_30%]',
  },
  {
    esporte: 'Pickleball',
    video: '/assets/hero/pickleball-jogando.mp4',
    poster: '/assets/hero/pickleball-poster.webp',
    posicao: 'object-[42%_35%]',
  },
];

export function HeroAnimado({
  isDark,
  esporteFiltro,
  onSelecionarEsporte,
}: {
  isDark: boolean;
  esporteFiltro: Esporte | 'Todos';
  onSelecionarEsporte: (esporte: Esporte) => void;
}) {
  const heroRef = useRef<HTMLElement | null>(null);
  const bolaRef = useRef<HTMLDivElement | null>(null);
  const sombraRef = useRef<HTMLDivElement | null>(null);

  // Vídeos: pausados com reduced-motion; hover/toque acelera o jogo.
  // Correção 25/12: no Android da Alessandra o hero ficou parado.
  // Autoplay pode ser barrado por economia de dados/bateria e o React
  // nem sempre aplica a propriedade muted, então forçamos muted no
  // elemento, tentamos tocar de novo em vários momentos e mantemos um
  // poster animado atrás do vídeo: mesmo se o navegador barrar o
  // vídeo, a faixa nunca fica morta.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const videos = Array.from(hero.querySelectorAll<HTMLVideoElement>('video[data-jogando]'));
    // Reduced-motion (ex.: "efeitos de animação" desligados no Windows)
    // não mata mais o hero: os jogadores seguem jogando em loop, só sem
    // acelerar no mouse/toque. Era isso que deixava o desktop parado
    // enquanto o celular estava vivo (25/12).
    const limpezas: (() => void)[] = [];
    let heroVisivel = true;
    const tentarTocar = (v: HTMLVideoElement) => {
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      if (v.paused && heroVisivel && !document.hidden) {
        void v.play().catch(() => undefined);
      }
    };
    videos.forEach((v) => {
      const faixa = v.closest('button');
      if (!faixa) return;
      const aoTocar = () => {
        v.dataset.tocando = '1';
      };
      const aoPausar = () => {
        delete v.dataset.tocando;
      };
      const aoCarregar = () => tentarTocar(v);
      v.addEventListener('playing', aoTocar);
      v.addEventListener('pause', aoPausar);
      v.addEventListener('canplay', aoCarregar);
      v.addEventListener('loadeddata', aoCarregar);
      limpezas.push(() => {
        v.removeEventListener('playing', aoTocar);
        v.removeEventListener('pause', aoPausar);
        v.removeEventListener('canplay', aoCarregar);
        v.removeEventListener('loadeddata', aoCarregar);
      });
      tentarTocar(v);
      if (reduzido) return;
      const rapido = () => {
        v.playbackRate = 1.6;
      };
      const normal = () => {
        v.playbackRate = 1;
      };
      faixa.addEventListener('mouseenter', rapido);
      faixa.addEventListener('mouseleave', normal);
      faixa.addEventListener('touchstart', rapido, { passive: true });
      faixa.addEventListener('touchend', normal);
      limpezas.push(() => {
        faixa.removeEventListener('mouseenter', rapido);
        faixa.removeEventListener('mouseleave', normal);
        faixa.removeEventListener('touchstart', rapido);
        faixa.removeEventListener('touchend', normal);
      });
    });
    // Só toca o que está visível, para não pesar a página. Limiar baixo
    // para o vídeo já tocar com a faixa ainda entrando na tela.
    const observador = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((e) => {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting) tentarTocar(v);
          else v.pause();
        });
      },
      { threshold: 0.05 }
    );
    videos.forEach((v) => observador.observe(v));
    const observadorHero = new IntersectionObserver((entradas) => {
      heroVisivel = entradas.some((e) => e.isIntersecting);
      if (heroVisivel) videos.forEach(tentarTocar);
    });
    observadorHero.observe(hero);
    // Vigia: se algum vídeo visível estiver pausado, tenta de novo.
    const vigia = window.setInterval(() => videos.forEach(tentarTocar), 1500);
    const aoVoltar = () => {
      if (!document.hidden) videos.forEach(tentarTocar);
    };
    document.addEventListener('visibilitychange', aoVoltar);
    // Primeiro toque em qualquer lugar libera o autoplay barrado.
    const aoInteragir = () => videos.forEach(tentarTocar);
    document.addEventListener('pointerdown', aoInteragir, { passive: true });
    document.addEventListener('touchstart', aoInteragir, { passive: true });
    return () => {
      observador.disconnect();
      observadorHero.disconnect();
      window.clearInterval(vigia);
      document.removeEventListener('visibilitychange', aoVoltar);
      document.removeEventListener('pointerdown', aoInteragir);
      document.removeEventListener('touchstart', aoInteragir);
      limpezas.forEach((fn) => fn());
    };
  }, []);

  // Bolinha em jogo: cai, quica, gira, atravessa o hero e é rebatida
  // pelo mouse ou pelo dedo. Clique rebate forte.
  // Correção 25/12: com "remover animações" ligado (desktop dela), a
  // bolinha caía numa flutuação de CSS de 14px em 7s — 1 a 2px em 2s
  // medidos, ou seja, parada para quem olha. Agora a física roda
  // também nesse modo, só mais calma: quica e atravessa devagar, mas
  // se mexe de verdade, com a sombra acompanhando.
  useEffect(() => {
    const hero = heroRef.current;
    const bola = bolaRef.current;
    const sombra = sombraRef.current;
    if (!hero || !bola || !sombra) return;
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gravidade = calmo ? 0.13 : 0.22;
    const quiqueMinimo = calmo ? -5.2 : -6.5;
    const rebate = calmo ? 5 : 7;
    const impulso = calmo ? -6.5 : -8.5;

    let x = 0;
    let y = 0;
    let vx = calmo ? 1.7 : 2.6;
    let vy = 0;
    let rot = 0;
    let comecou = false;
    let raf = 0;
    let visivel = true;

    const passo = () => {
      if (!visivel) {
        raf = requestAnimationFrame(passo);
        return;
      }
      const W = hero.clientWidth;
      const H = hero.clientHeight;
      const s = bola.offsetWidth;
      vy += gravidade;
      x += vx;
      y += vy;
      rot += vx * 1.4;
      const chao = H - s - 8;
      if (y > chao) {
        y = chao;
        vy *= -0.78;
        if (Math.abs(vy) < 2.2) vy = quiqueMinimo;
      }
      if (y < 6) {
        y = 6;
        vy = Math.abs(vy) * 0.8;
      }
      if (x < 6) {
        x = 6;
        vx = Math.abs(vx);
      }
      if (x > W - s - 6) {
        x = W - s - 6;
        vx = -Math.abs(vx);
      }
      bola.style.transform = `translate(${x - bola.offsetLeft}px, ${y - bola.offsetTop}px) rotate(${rot}deg)`;
      const altura = Math.max(0, (chao - y) / Math.max(chao, 1));
      sombra.style.left = `${x + s * 0.08}px`;
      sombra.style.top = `${H - 26}px`;
      sombra.style.transform = `scale(${1 - altura * 0.45})`;
      sombra.style.opacity = String(0.85 - altura * 0.5);
      raf = requestAnimationFrame(passo);
    };

    const comecar = () => {
      x = bola.offsetLeft;
      y = bola.offsetTop;
      bola.style.animation = 'none';
      // Sem esta classe, a animação de reserva do modo calmo
      // (!important no CSS) vence a física e a bolinha fica presa
      // numa flutuação de poucos pixels — era o relato dela.
      bola.classList.add('hero-bola-jogando');
      sombra.style.opacity = '1';
      comecou = true;
      raf = requestAnimationFrame(passo);
    };
    const timer = window.setTimeout(comecar, 200);

    const rebater = (cx: number, cy: number) => {
      if (!comecou) return;
      const r = hero.getBoundingClientRect();
      const s = bola.offsetWidth;
      const dx = x + s / 2 - (cx - r.left);
      const dy = y + s / 2 - (cy - r.top);
      const d = Math.hypot(dx, dy);
      if (d < s * 1.15) {
        vx = (dx / (d || 1)) * rebate + (vx > 0 ? 1.5 : -1.5);
        vy = impulso;
      }
    };
    const onMouse = (e: MouseEvent) => rebater(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) rebater(t.clientX, t.clientY);
    };
    const onClick = () => {
      vy = calmo ? -8 : -11;
      vx = vx > 0 ? (calmo ? 4 : 6) : calmo ? -4 : -6;
    };
    hero.addEventListener('mousemove', onMouse);
    hero.addEventListener('touchmove', onTouch, { passive: true });
    bola.addEventListener('click', onClick);

    const observador = new IntersectionObserver((entradas) => {
      visivel = entradas.some((e) => e.isIntersecting);
    });
    observador.observe(hero);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      hero.removeEventListener('mousemove', onMouse);
      hero.removeEventListener('touchmove', onTouch);
      bola.removeEventListener('click', onClick);
      observador.disconnect();
    };
  }, []);

  // Parallax leve das faixas seguindo o mouse.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const mover = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      hero.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    };
    const sair = () => {
      hero.style.setProperty('--px', '0');
      hero.style.setProperty('--py', '0');
    };
    hero.addEventListener('pointermove', mover);
    hero.addEventListener('pointerleave', sair);
    return () => {
      hero.removeEventListener('pointermove', mover);
      hero.removeEventListener('pointerleave', sair);
    };
  }, []);

  return (
    <section
      ref={heroRef}
      className={cn('hero-animado', isDark ? 'hero-animado--noite' : 'hero-animado--dia')}
      aria-label="Hub das Raquetes"
    >
      <div ref={sombraRef} className="hero-bola-sombra" aria-hidden="true" />
      <div ref={bolaRef} className="hero-bola" title="Rebate a bolinha" aria-hidden="true" />

      <div className="hero-animado-inner">
        <span className="hero-badge">
          <span className="hero-badge-dot" aria-hidden="true" />
          Chega de procurar torneio
        </span>

        <h1 className="hero-titulo">
          <span>
            <i>Nunca foi</i>
          </span>
          <span>
            <i>
              tão fácil <em>achar</em>
            </i>
          </span>
          <span>
            <i className="hero-titulo-vazado">um torneio</i>
          </span>
        </h1>

        <p className="hero-sub">
          Os melhores sites de torneio do Brasil em um único site, com diversos filtros para
          você achar do seu jeito, por modalidade, cidade, data e categoria.
        </p>

        <div className="hero-faixas">
          {FAIXAS.map((faixa) => (
            <button
              key={faixa.esporte}
              type="button"
              onClick={() => onSelecionarEsporte(faixa.esporte)}
              className={cn('hero-faixa', esporteFiltro === faixa.esporte && 'hero-faixa--ativa')}
              aria-label={`Ver torneios de ${faixa.esporte}`}
              aria-pressed={esporteFiltro === faixa.esporte}
            >
              <img
                src={faixa.poster}
                alt=""
                aria-hidden="true"
                className={`hero-faixa-poster ${faixa.posicao}`}
              />
              <video
                data-jogando
                ref={(v) => {
                  if (v) {
                    v.muted = true;
                    v.defaultMuted = true;
                    v.playsInline = true;
                  }
                }}
                src={faixa.video}
                poster={faixa.poster}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                className={faixa.posicao}
                aria-hidden="true"
              />
              <b>{faixa.esporte}</b>
            </button>
          ))}
        </div>

        <div className="hero-quatro">
          <span className="hero-mini-bola" aria-hidden="true" />
          <span className="hero-mini-bola" aria-hidden="true" />
          <span className="hero-mini-bola" aria-hidden="true" />
          <span className="hero-mini-bola" aria-hidden="true" />
          Quatro esportes, um hub
        </div>

      </div>
    </section>
  );
}
