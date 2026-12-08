import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, Calendar, ChevronDown, Film, MapPin, Search } from 'lucide-react';
import { ESPORTES, type Esporte } from '@/lib/constants';
import type { PeriodoFiltro } from '@/lib/torneios';
import { Button } from '@/components/ui/button';

export interface HeroSearchFilters {
  esporte: Esporte | 'Todos';
  onde: string;
  periodo: PeriodoFiltro;
  categoria: string;
}

interface CinematicOpeningProps {
  totalTorneios?: number | null;
  totalFrames?: number;
  cidadesSugestoes?: string[];
  filters: HeroSearchFilters;
  onChangeFilters: (next: Partial<HeroSearchFilters>) => void;
  onSearchSubmit: () => void;
}

const CAPITULOS = [
  { id: 0, label: '01 · Overgrip', targetProgress: 0.04 },
  { id: 1, label: '02 · Radar Unificado', targetProgress: 0.48 },
  { id: 2, label: '03 · Busca em Quadra', targetProgress: 0.9 },
];

const CATEGORIAS_HERO = ['Iniciante', 'D', 'C', 'B', 'A', 'Open', 'Mista'];

export function CinematicOpening({
  totalTorneios,
  totalFrames = 160,
  cidadesSugestoes = [],
  filters,
  onChangeFilters,
  onSearchSubmit,
}: CinematicOpeningProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ativoIndex, setAtivoIndex] = useState(0);
  const [progressoUI, setProgressoUI] = useState(0);
  const [frameAtualUI, setFrameAtualUI] = useState(1);

  const irParaCapitulo = useCallback((targetProgress: number) => {
    const cine = sectionRef.current;
    if (!cine) return;
    const curso = Math.max(1, cine.offsetHeight - window.innerHeight);
    const destinoY = cine.offsetTop + curso * targetProgress;
    window.scrollTo({ top: destinoY, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const cine = sectionRef.current;
    const canvas = canvasRef.current;
    if (!cine || !canvas || !totalFrames) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const celular = window.matchMedia('(max-width: 760px)').matches;
    const padrao = celular
      ? '/assets/frames/mobile/f_{n}.webp'
      : '/assets/frames/desktop/f_{n}.webp';

    const src = (i: number) => padrao.replace('{n}', String(i + 1).padStart(4, '0'));
    const quadros: (HTMLImageElement | undefined)[] = new Array(totalFrames);

    let alvo = 0;
    let atual = 0;
    let desenhado = -1;
    let lastUiFrame = -1;
    let rafId = 0;
    let timerId = 0;
    let mounted = true;

    const pronto = (i: number) => {
      const img = quadros[i];
      return Boolean(img && img.complete && img.naturalWidth > 0);
    };

    const maisProximo = (i: number) => {
      for (let d = 0; d < totalFrames; d++) {
        if (i - d >= 0 && pronto(i - d)) return i - d;
        if (i + d < totalFrames && pronto(i + d)) return i + d;
      }
      return -1;
    };

    const desenhar = (i: number, forcar = false) => {
      const j = maisProximo(i);
      if (j < 0 || (j === desenhado && !forcar)) return;
      const img = quadros[j];
      if (!img) return;
      const cw = canvas.width;
      const ch = canvas.height;
      if (!cw || !ch) return;
      const escala = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
      const w = img.naturalWidth * escala;
      const h = img.naturalHeight * escala;
      ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
      desenhado = j;
    };

    const carregar = (i: number) => {
      if (quadros[i]) return quadros[i];
      const img = new Image();
      img.decoding = 'async';
      img.src = src(i);
      img.onload = () => {
        if (!mounted) return;
        if (Math.round(atual) === i || desenhado === -1) {
          desenhar(i, true);
        }
      };
      quadros[i] = img;
      return img;
    };

    carregar(0);
    const fila: number[] = [];
    for (const passo of [8, 4, 2, 1]) {
      for (let i = 0; i < totalFrames; i += passo) {
        if (!fila.includes(i)) fila.push(i);
      }
    }
    let k = 0;
    const lote = () => {
      if (!mounted) return;
      for (let n = 0; n < 8 && k < fila.length; n++) {
        carregar(fila[k++]);
      }
      if (k < fila.length) {
        timerId = window.setTimeout(lote, 28);
      }
    };
    lote();

    const ajustar = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      desenhado = -1;
      desenhar(Math.round(atual), true);
    };

    const progresso = () => {
      const r = cine.getBoundingClientRect();
      const curso = cine.offsetHeight - window.innerHeight;
      return Math.min(1, Math.max(0, -r.top / (curso || 1)));
    };

    const quadro = () => {
      if (!mounted) return;
      alvo = progresso() * (totalFrames - 1);
      if (reduzir) {
        atual = alvo;
      } else {
        atual += (alvo - atual) * 0.18;
        if (Math.abs(alvo - atual) < 0.05) atual = alvo;
      }
      const frameIdx = Math.round(atual);
      desenhar(frameIdx);

      if (frameIdx !== lastUiFrame) {
        lastUiFrame = frameIdx;
        const p = atual / (totalFrames - 1);
        setProgressoUI(p);
        setFrameAtualUI(frameIdx + 1);
        if (p < 0.34) {
          setAtivoIndex(0);
        } else if (p < 0.68) {
          setAtivoIndex(1);
        } else {
          setAtivoIndex(2);
        }
      }

      rafId = window.requestAnimationFrame(quadro);
    };

    window.addEventListener('resize', ajustar);
    ajustar();
    rafId = window.requestAnimationFrame(quadro);

    return () => {
      mounted = false;
      window.removeEventListener('resize', ajustar);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [totalFrames]);

  function handleHeroSubmit(e: FormEvent) {
    e.preventDefault();
    onSearchSubmit();
  }

  return (
    <section
      ref={sectionRef}
      className="cine"
      aria-label="Abertura cinematográfica Hub das Raquetes"
    >
      <div className="cine-palco cine-grain">
        <canvas ref={canvasRef} className="cine-canvas" aria-hidden="true" />
        <div className="cine-vinheta" aria-hidden="true" />

        {/* HUD Superior de Cinema (contador de frames ao vivo + atalho direto) */}
        <div className="pointer-events-none absolute top-20 right-4 left-4 z-12 mx-auto flex max-w-7xl items-center justify-between px-1 sm:top-22 sm:px-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A]/70 px-3 py-1 font-mono text-[11px] font-medium tracking-wider text-[#F8F7F4]/90 backdrop-blur-md">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#A3E635]" />
            <Film className="h-3.5 w-3.5 text-[#A3E635]" />
            <span>
              {String(frameAtualUI).padStart(3, '0')} / {totalFrames}
            </span>
          </div>

          <a
            href="#torneios"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0A0A0A]/70 px-3.5 py-1.5 text-xs font-semibold text-[#F8F7F4] backdrop-blur-md transition-colors hover:border-[#A3E635]/60 hover:text-[#A3E635]"
          >
            Ir para o calendário
            <ArrowDown className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Momento 1 (0–34%): Overgrip e entrada em quadra */}
        <div className={`momento ${ativoIndex === 0 ? 'ativo' : ''}`}>
          <div className="painel-vidro text-[#F8F7F4]">
            <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#A3E635]/35 bg-[#A3E635]/12 px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.18em] text-[#A3E635] uppercase">
              {typeof totalTorneios === 'number' && totalTorneios > 0
                ? `${totalTorneios} torneios com inscrições abertas`
                : 'Brasil · Atualizado diariamente'}
            </span>
            <h1 className="text-3xl font-bold leading-[1.04] tracking-[-0.03em] text-[#F8F7F4] sm:text-5xl">
              Todos os torneios de raquete do Brasil em um só lugar.
            </h1>
            <p className="mt-3.5 text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
              Chega de procurar campeonatos em dezenas de sites e grupos. Filtre torneios de Beach
              Tennis, Tênis, Padel e Pickleball por cidade, data e categoria — e chame sua dupla em
              um clique.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a href="#torneios">
                <Button
                  variant="lime"
                  size="lg"
                  className="rounded-full bg-[#A3E635] px-6 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <Calendar className="h-4 w-4" />
                  Explorar Calendário
                </Button>
              </a>
              <button
                type="button"
                onClick={() => irParaCapitulo(0.48)}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-4 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12 cursor-pointer"
              >
                Avançar cena
                <ArrowDown className="h-3.5 w-3.5 text-[#A3E635]" />
              </button>
            </div>
          </div>
        </div>

        {/* Momento 2 (34–68%): Saque em suspensão sob os refletores */}
        <div className={`momento momento--direita ${ativoIndex === 1 ? 'ativo' : ''}`}>
          <div className="painel-vidro text-[#F8F7F4]">
            <span className="mb-3 block font-mono text-[11px] font-semibold tracking-[0.22em] text-[#A3E635] uppercase">
              02 · Radar Unificado
            </span>
            <p className="font-display text-2xl font-bold leading-[1.1] tracking-[-0.02em] text-[#F8F7F4] sm:text-4xl">
              Um único calendário público. Zero ruído entre plataformas.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[#D4D4D8]">
              LetzPlay, OTicket Play, Tênis Integrado, Grippo, RankedIn, Sympla, Ticket Sports,
              Tournify e federações padronizados por modalidade, cidade, data e categoria.
            </p>
          </div>
        </div>

        {/* Momento 3 (68–100%): Quadra aberta + Busca Rápida Interativa */}
        <div className={`momento momento--centro ${ativoIndex === 2 ? 'ativo' : ''}`}>
          <div className="painel-vidro text-[#F8F7F4]">
            <div className="mb-4 text-center sm:text-left">
              <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-[#A3E635] uppercase">
                03 · Busca Rápida
              </span>
              <p className="mt-1.5 font-display text-2xl font-bold leading-tight tracking-[-0.02em] text-[#F8F7F4] sm:text-3xl">
                Escolha o torneio e entre em quadra.
              </p>
            </div>

            <form
              onSubmit={handleHeroSubmit}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12 lg:items-center"
            >
              <div className="relative rounded-xl border border-white/12 bg-[#0A0A0A]/75 px-3 py-2 lg:col-span-3">
                <label
                  htmlFor="hero-esporte"
                  className="block text-[10px] font-semibold tracking-[0.16em] text-[#A1A1AA] uppercase"
                >
                  Esporte
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="hero-esporte"
                    value={filters.esporte}
                    onChange={(e) => onChangeFilters({ esporte: e.target.value as Esporte | 'Todos' })}
                    className="w-full appearance-none bg-transparent pr-5 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
                  >
                    <option value="Todos">Todos</option>
                    {ESPORTES.map((esp) => (
                      <option key={esp} value={esp}>
                        {esp}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-[#A3E635]" />
                </div>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/75 px-3 py-2 lg:col-span-3">
                <label
                  htmlFor="hero-cidade"
                  className="block text-[10px] font-semibold tracking-[0.16em] text-[#A1A1AA] uppercase"
                >
                  Cidade
                </label>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
                  <input
                    id="hero-cidade"
                    type="text"
                    list="hero-cidades-list"
                    value={filters.onde}
                    onChange={(e) => onChangeFilters({ onde: e.target.value })}
                    placeholder="São Paulo, SP..."
                    className="w-full min-w-0 bg-transparent text-base font-semibold text-[#F8F7F4] placeholder:font-normal placeholder:text-white/35 focus:outline-none sm:text-sm"
                  />
                  <datalist id="hero-cidades-list">
                    {cidadesSugestoes.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="relative rounded-xl border border-white/12 bg-[#0A0A0A]/75 px-3 py-2 lg:col-span-2">
                <label
                  htmlFor="hero-data"
                  className="block text-[10px] font-semibold tracking-[0.16em] text-[#A1A1AA] uppercase"
                >
                  Data
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="hero-data"
                    value={filters.periodo}
                    onChange={(e) => onChangeFilters({ periodo: e.target.value as PeriodoFiltro })}
                    className="w-full appearance-none bg-transparent pr-5 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
                  >
                    <option value="todos">Qualquer</option>
                    <option value="fim_de_semana">Fim de Semana</option>
                    <option value="proximos_7">7 dias</option>
                    <option value="este_mes">Este Mês</option>
                    <option value="proximo_mes">Próximo Mês</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-[#A3E635]" />
                </div>
              </div>

              <div className="relative rounded-xl border border-white/12 bg-[#0A0A0A]/75 px-3 py-2 lg:col-span-2">
                <label
                  htmlFor="hero-categoria"
                  className="block text-[10px] font-semibold tracking-[0.16em] text-[#A1A1AA] uppercase"
                >
                  Categoria
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="hero-categoria"
                    value={filters.categoria}
                    onChange={(e) => onChangeFilters({ categoria: e.target.value })}
                    className="w-full appearance-none bg-transparent pr-5 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
                  >
                    <option value="">Todas</option>
                    {CATEGORIAS_HERO.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat.length === 1 ? `Cat. ${cat}` : cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-[#A3E635]" />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  className="h-12 w-full rounded-xl bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <Search className="h-4 w-4" />
                  Filtrar
                </Button>
              </div>
            </form>
          </div>
        </div>

        {/* Barra Interativa de Capítulos e Progresso Cinematográfico */}
        <div className="absolute inset-x-0 bottom-0 z-14 px-4 pb-4 sm:px-8 sm:pb-6">
          <div className="mx-auto max-w-5xl rounded-2xl border border-white/12 bg-[#0A0A0A]/78 px-4 py-3 backdrop-blur-md">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:gap-2">
                {CAPITULOS.map((cap) => {
                  const active = ativoIndex === cap.id;
                  return (
                    <button
                      key={cap.id}
                      type="button"
                      onClick={() => irParaCapitulo(cap.targetProgress)}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#A3E635] text-[#0A0A0A]'
                          : 'bg-white/6 text-[#A1A1AA] hover:bg-white/14 hover:text-[#F8F7F4]'
                      }`}
                    >
                      {cap.label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden font-mono text-[11px] font-semibold text-[#A3E635] sm:inline">
                {Math.round(progressoUI * 100)}%
              </span>
            </div>

            <div className="h-1 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full rounded-full bg-[#A3E635] transition-[width] duration-75"
                style={{ width: `${Math.max(2, progressoUI * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
