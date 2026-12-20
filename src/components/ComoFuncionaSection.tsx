import { useMemo, useState } from 'react';
import { ArrowUpRight, Filter, RefreshCw } from 'lucide-react';
import {
  DIRETORIO_PLATAFORMAS,
  type ModoIntegracaoPlataforma,
} from '@/lib/plataformas';

interface ComoFuncionaSectionProps {
  contagemPorPlataforma?: Record<string, number>;
  onFiltrarPlataforma?: (plataforma: string) => void;
}

const PILARES = [
  {
    numero: '01',
    titulo: 'Radar Unificado',
    descricao:
      'A meta é todos os torneios abertos do Brasil. Hoje 12 fontes públicas são lidas todo dia — Tênis Integrado, LetzPlay, TorneioJá, COBRAPA, Sympla, Ranking BT, ITF, CBP, OTicket Play, FIP e Tournify — e cada torneio futuro entra automaticamente.',
  },
  {
    numero: '02',
    titulo: 'Quem ainda não abre os dados',
    descricao:
      'Gripo, BoraProPlay, RankedIn e outros apps sem listagem pública ficam no diretório com acesso direto, enquanto buscamos parceria/feed — e o organizador pode enviar a etapa aberta gratuitamente.',
  },
  {
    numero: '03',
    titulo: 'Convite Pronto para a Dupla',
    descricao:
      'Botão Chamar Dupla que monta a mensagem formatada no WhatsApp com nome da etapa, data, arena, categorias e link oficial.',
  },
  {
    numero: '04',
    titulo: 'Alertas de Vagas',
    descricao:
      'Aviso por e-mail ou WhatsApp quando abre etapa nova na sua cidade e na categoria em que você compete.',
  },
];

export function ComoFuncionaSection({
  contagemPorPlataforma = {},
  onFiltrarPlataforma,
}: ComoFuncionaSectionProps) {
  const [filtroModo, setFiltroModo] = useState<'todas' | ModoIntegracaoPlataforma>('todas');

  const plataformasVisiveis = useMemo(() => {
    if (filtroModo === 'todas') return DIRETORIO_PLATAFORMAS;
    return DIRETORIO_PLATAFORMAS.filter((p) => p.modo === filtroModo);
  }, [filtroModo]);

  const totalSync = DIRETORIO_PLATAFORMAS.filter((p) => p.modo === 'sync_diario').length;
  const totalDireto = DIRETORIO_PLATAFORMAS.filter((p) => p.modo === 'acesso_direto').length;

  function contarEtapas(chaves: string[]): { total: number; chavePrincipal: string | null } {
    let total = 0;
    let chavePrincipal: string | null = null;
    let maxVal = 0;
    for (const ch of chaves) {
      const n = contagemPorPlataforma[ch] ?? 0;
      total += n;
      if (n > maxVal) {
        maxVal = n;
        chavePrincipal = ch;
      }
    }
    return { total, chavePrincipal };
  }

  return (
    <section
      id="como-funciona"
      className="relative z-10 isolate overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="como-funciona-titulo"
    >
      {/* Arte editorial à direita dissolvida no fundo #0A0A0A */}
      <img
        src="/assets/img/como-funciona.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--direita"
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl space-y-16">
        {/* Bloco editorial superior (texto fluido direto no fundo escuro) */}
        <div className="max-w-xl lg:max-w-2xl">

          <h2
            id="como-funciona-titulo"
            className="mt-3 text-3xl font-bold leading-[1.06] tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl"
          >
            Todos os sites de torneio. Um só lugar.
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
            Cada federação, arena e sistema publica datas e categorias de um jeito. O{' '}
            <strong className="font-semibold text-[#F8F7F4]">Hub das Raquetes</strong> lê todo dia
            as fontes públicas de torneios do Brasil, mostra só o que ainda vai começar e mantém
            transparente, no diretório abaixo, quais fontes já geram torneios e quais ainda
            dependem de parceria.
          </p>

          <dl className="mt-8 divide-y divide-white/10 border-t border-white/10">
            {PILARES.map((item) => (
              <div
                key={item.numero}
                className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-12 sm:items-baseline sm:gap-4"
              >
                <dt className="flex items-baseline gap-2.5 sm:col-span-5">
                  <span className="font-mono text-[11px] font-semibold text-[#A3E635]">
                    {item.numero}
                  </span>
                  <span className="font-display text-sm font-bold text-[#F8F7F4]">
                    {item.titulo}
                  </span>
                </dt>
                <dd className="text-xs leading-relaxed text-[#A1A1AA] sm:col-span-7 sm:text-sm">
                  {item.descricao}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Diretório Interativo das 17 Plataformas (Sync Automático + Acesso Direto) */}
        <div className="border-t border-white/10 pt-12">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.22em] text-[#A3E635] uppercase">
                Radar de Plataformas · Brasil & Circuito Internacional
              </p>
              <h3 className="mt-2 text-2xl font-bold tracking-tight text-[#F8F7F4] sm:text-3xl">
                Todas as fontes em um diretório transparente
              </h3>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
                12 fontes monitoradas diariamente e 5 em acesso direto, com a contagem real de
                etapas de cada uma — sem número inventado.
              </p>
            </div>

            <div className="inline-flex w-fit flex-wrap gap-1.5 rounded-xl border border-white/12 bg-[#18181B]/90 p-1">
              <button
                type="button"
                onClick={() => setFiltroModo('todas')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  filtroModo === 'todas'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                Todas ({DIRETORIO_PLATAFORMAS.length})
              </button>
              <button
                type="button"
                onClick={() => setFiltroModo('sync_diario')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  filtroModo === 'sync_diario'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                Sync diário ({totalSync})
              </button>
              <button
                type="button"
                onClick={() => setFiltroModo('acesso_direto')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  filtroModo === 'acesso_direto'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                Acesso direto ({totalDireto})
              </button>
            </div>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {plataformasVisiveis.map((plat) => {
              const { total, chavePrincipal } = contarEtapas(plat.chavesBanco);
              const isSync = plat.modo === 'sync_diario';

              return (
                <article
                  key={plat.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#18181B]/90 p-4 transition-colors hover:border-white/25"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-[#F8F7F4] sm:text-base">
                        {plat.nome}
                      </h4>
                      {isSync ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#A3E635]/35 bg-[#A3E635]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#A3E635]">
                          <RefreshCw className="h-2.5 w-2.5" />
                          Sync diário
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#A1A1AA]">
                          Acesso direto
                        </span>
                      )}
                    </div>

                    <p className="mt-1 font-mono text-[10px] text-[#71717A]">{plat.regiao}</p>
                    <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">{plat.resumo}</p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {plat.esportes.map((esp) => (
                        <span
                          key={esp}
                          className="rounded-md border border-white/10 bg-[#0A0A0A]/80 px-2 py-0.5 text-[10px] font-medium text-[#D4D4D8]"
                        >
                          {esp}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    {total > 0 && chavePrincipal && onFiltrarPlataforma ? (
                      <button
                        type="button"
                        onClick={() => onFiltrarPlataforma(chavePrincipal)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A3E635] hover:underline cursor-pointer"
                      >
                        <Filter className="h-3 w-3" />
                        Ver {total} {total === 1 ? 'etapa' : 'etapas'} aqui
                      </button>
                    ) : (
                      <a
                        href="#alertas"
                        onClick={() => window.dispatchEvent(new Event('hub:abrir-sugerir'))}
                        className="text-[11px] font-medium text-[#71717A] transition-colors hover:text-[#F8F7F4]"
                      >
                        Enviar etapa encontrada
                      </a>
                    )}

                    <a
                      href={plat.urlOficial}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#0A0A0A]/75 px-2.5 py-1 text-[11px] font-semibold text-[#F8F7F4] transition-colors hover:border-[#A3E635]/50 hover:text-[#A3E635]"
                    >
                      {plat.rotuloLink}
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
