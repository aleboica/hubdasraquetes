import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin, MessageCircle, Trophy } from 'lucide-react';
import type { Torneio } from '@/types/database';
import { buildWhatsAppShareUrl, formatDateRange, parseLocalDate } from '@/lib/torneios';
import { cn, sanitizeExternalUrl } from '@/lib/utils';

const FOTO_MODALIDADE: Record<string, string> = {
  'Beach Tennis': '/assets/img/esportes/beach-tennis.svg',
  Tênis: '/assets/img/esportes/tenis.svg',
  Padel: '/assets/img/esportes/padel.svg',
  Pickleball: '/assets/img/esportes/pickleball.svg',
};

const PADRAO_IMAGEM_GENERICA =
  /(logo|logotipo|default|padrao|placeholder|share|sharing|social[-_]?card|brand|favicon|icon|avatar|sem[-_]?imagem|no[-_]?image|generic|generica|og[-_]?image|meta[-_]?image|thumb[-_]?default|letzplay|tenis[-_]?integrado|oticket|sympla|ticket[-_]?sports|tournify|grippo|rankedin)/i;

/** Logo/placeholder de plataforma não entra na vitrine (defesa no front,
 * além do endpoint): cai para a foto bonita da modalidade. */
function pareceImagemGenerica(url: string): boolean {
  try {
    const caminho = decodeURIComponent(new URL(url).pathname).toLowerCase();
    const arquivo = caminho.split('/').filter(Boolean).pop() ?? '';
    if (PADRAO_IMAGEM_GENERICA.test(arquivo)) return true;
    return /(^|\/)(logos?|brand|icons?|favicons?|avatars?)(\/|$)/.test(caminho);
  } catch {
    return true;
  }
}

function imagemDoTorneio(torneio: Torneio, fotoModalidade: string): string {
  const oficial = sanitizeExternalUrl(torneio.imagem_url);
  return oficial && !pareceImagemGenerica(oficial) ? oficial : fotoModalidade;
}

function diasAte(dataISO: string, hoje: Date): number {
  const alvo = parseLocalDate(dataISO);
  return Math.round((alvo.getTime() - hoje.getTime()) / 86_400_000);
}

/**
 * Vitrine semanal: torneio da Capital (inclui Cotia) ou da Grande SP escolhido
 * deterministicamente pela semana (ver HomePage). Sem rótulo escrito —
 * o bloco se impõe pelo visual, diferente dos cards comuns: foto em
 * tela cheia, faixa diagonal limão, data gigante lateral e rodapé
 * para organizadores. Foto oficial do link de inscrição via endpoint
 * isolado /api/destaque-imagem (que rejeita logo genérico de
 * plataforma), com foto da modalidade como fallback.
 */
export function DestaqueSemana({
  torneio,
  hoje,
  isDark,
}: {
  torneio: Torneio;
  hoje: Date;
  isDark: boolean;
}) {
  const fotoModalidade = FOTO_MODALIDADE[torneio.esporte] ?? FOTO_MODALIDADE['Beach Tennis'];
  const [imagem, setImagem] = useState<string>(() => imagemDoTorneio(torneio, fotoModalidade));

  useEffect(() => {
    setImagem(imagemDoTorneio(torneio, fotoModalidade));
    if (imagemDoTorneio(torneio, fotoModalidade) !== fotoModalidade) return;
    const link = sanitizeExternalUrl(torneio.link_inscricao);
    if (!link) return;
    let ativo = true;
    fetch(`/api/destaque-imagem?url=${encodeURIComponent(link)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((dados: { imagem?: string | null } | null) => {
        const oficial = dados?.imagem ? sanitizeExternalUrl(dados.imagem) : null;
        if (ativo && oficial && !pareceImagemGenerica(oficial)) setImagem(oficial);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [torneio, fotoModalidade]);

  const linkOficial = sanitizeExternalUrl(torneio.link_inscricao);
  const diasPrazo = torneio.prazo_inscricao ? diasAte(torneio.prazo_inscricao, hoje) : null;
  const diasInicio = diasAte(torneio.data_inicio, hoje);
  const contagem =
    diasPrazo !== null && diasPrazo >= 0 && diasPrazo <= 30
      ? diasPrazo === 0
        ? 'Inscrições fecham hoje'
        : `Inscrições fecham em ${diasPrazo} ${diasPrazo === 1 ? 'dia' : 'dias'}`
      : `Começa em ${Math.max(diasInicio, 1)} ${diasInicio === 1 ? 'dia' : 'dias'}`;
  const categorias = [...(torneio.categorias ?? []), ...(torneio.modalidades ?? [])]
    .filter(Boolean)
    .slice(0, 6);
  // Cidade real do torneio (ex.: Cotia, classificada na Capital/Zona
  // Oeste) — o card mostra sempre a cidade verdadeira.
  const cidadeUf = `${torneio.cidade} - ${torneio.estado}`;
  const arena =
    torneio.local_nome &&
    torneio.local_nome.trim().toLowerCase() !== cidadeUf.toLowerCase() &&
    torneio.local_nome.trim().toLowerCase() !== torneio.cidade.trim().toLowerCase()
      ? torneio.local_nome
      : null;
  const local = arena ? `${arena} · ${cidadeUf}` : cidadeUf;

  const inicio = parseLocalDate(torneio.data_inicio);
  const diaGigante = String(inicio.getDate()).padStart(2, '0');
  const mesGigante = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(inicio)
    .replace('.', '')
    .toUpperCase();
  const anoGigante = inicio.getFullYear();

  return (
    <section
      aria-label="Torneio em vitrine nesta semana"
      className={cn('py-6 sm:py-8', isDark ? 'bg-[#0A0A0A]' : 'bg-[#F8F9FA]')}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <article
          className={cn(
            'tema-fixo-escuro relative overflow-hidden rounded-[2rem] shadow-2xl ring-1',
            isDark ? 'ring-[#A3E635]/40' : 'ring-[#65A30D]/50'
          )}
        >
          {/* Foto em tela cheia do bloco */}
          <img
            src={imagem}
            alt={`Foto de ${torneio.esporte}`}
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => {
              if (imagem !== fotoModalidade) setImagem(fotoModalidade);
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/92 via-black/70 to-black/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35" />
          {/* Faixas diagonais limão, assinatura da vitrine */}
          <div
            aria-hidden
            className="absolute -top-16 right-[16%] h-[130%] w-3 rotate-[24deg] bg-[#A3E635]/85"
          />
          <div
            aria-hidden
            className="absolute -top-16 right-[13%] h-[130%] w-1.5 rotate-[24deg] bg-white/70"
          />
          <div aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-[#A3E635]" />

          <div className="relative flex min-h-[420px] flex-col justify-between gap-6 p-5 sm:min-h-[480px] sm:p-9">
            {/* Topo: modalidade + cidade real + contagem regressiva */}
            <div className="flex flex-wrap items-center gap-2 pr-10 sm:pr-24">
              <span className="rounded-full bg-[#A3E635] px-3.5 py-1.5 text-xs font-black tracking-widest text-[#0A0A0A] uppercase">
                {torneio.esporte}
              </span>
              <span className="rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-bold tracking-wide text-white uppercase">
                {torneio.cidade} · {torneio.estado}
              </span>
              <span className="rounded-full border border-[#A3E635]/70 bg-black/65 px-3.5 py-1.5 text-xs font-black tracking-wide text-[#BEF264] uppercase">
                {contagem}
              </span>
            </div>

            <div className="flex items-end justify-between gap-5">
              <div className="min-w-0 max-w-3xl">
                <h2 className="text-4xl leading-[1.02] font-black tracking-tight text-white drop-shadow-lg sm:text-6xl">
                  {torneio.titulo}
                </h2>
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm font-semibold text-[#E4E4E7] sm:text-base">
                  <span className="inline-flex items-center gap-1.5 sm:hidden">
                    <CalendarDays className="h-5 w-5 shrink-0 text-[#A3E635]" aria-hidden />
                    {formatDateRange(torneio.data_inicio, torneio.data_fim)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-5 w-5 shrink-0 text-[#A3E635]" aria-hidden />
                    {local}
                  </span>
                  {torneio.premiacao && (
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className="h-5 w-5 shrink-0 text-[#A3E635]" aria-hidden />
                      {torneio.premiacao}
                    </span>
                  )}
                </div>
                {categorias.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {categorias.map((c) => (
                      <span
                        key={c}
                        className="rounded-full border border-white/35 bg-black/50 px-2.5 py-0.5 text-xs font-semibold text-white"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-6 flex flex-wrap gap-2.5">
                  {linkOficial && (
                    <a
                      href={linkOficial}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-12 items-center rounded-full bg-[#A3E635] px-7 text-base font-black text-[#0A0A0A] shadow-lg shadow-[#A3E635]/30 transition hover:bg-[#BEF264]"
                    >
                      Inscrever-se
                    </a>
                  )}
                  <a
                    href={buildWhatsAppShareUrl(torneio)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#25D366] px-6 text-base font-black text-[#052E16] transition hover:brightness-110"
                  >
                    <MessageCircle className="h-5 w-5" aria-hidden />
                    Chamar Dupla
                  </a>
                  <Link
                    to={`/torneio/${torneio.id}`}
                    className="inline-flex min-h-12 items-center rounded-full border border-white/50 bg-black/45 px-6 text-base font-bold text-white transition hover:bg-black/65"
                  >
                    Ver detalhes
                  </Link>
                </div>
              </div>

              {/* Data gigante lateral */}
              <div className="hidden shrink-0 flex-col items-center rounded-3xl border border-white/25 bg-black/55 px-6 py-5 text-center backdrop-blur-sm sm:flex">
                <span className="text-7xl leading-none font-black tracking-tight text-white">
                  {diaGigante}
                </span>
                <span className="mt-1 text-xl font-black tracking-[0.3em] text-[#A3E635]">
                  {mesGigante}
                </span>
                <span className="mt-0.5 text-sm font-bold tracking-widest text-white/80">
                  {anoGigante}
                </span>
                <span className="mt-3 border-t border-white/20 pt-2.5 text-xs font-semibold text-white/85">
                  {formatDateRange(torneio.data_inicio, torneio.data_fim)}
                </span>
              </div>
            </div>
          </div>

          {/* Rodapé da vitrine: convite ao organizador */}
          <a
            href="#organizadores"
            className="relative flex items-center justify-between gap-3 bg-[#A3E635] px-5 py-3 text-sm font-black text-[#0A0A0A] transition hover:bg-[#BEF264] sm:px-9 sm:text-base"
          >
            <span>Quer seu torneio aqui? Fale com o Hub</span>
            <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
          </a>
        </article>
      </div>
    </section>
  );
}
