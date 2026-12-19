import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, MessageCircle, Sparkles, Trophy } from 'lucide-react';
import type { Torneio } from '@/types/database';
import { buildWhatsAppShareUrl, formatDateRange, parseLocalDate } from '@/lib/torneios';
import { cn, sanitizeExternalUrl } from '@/lib/utils';

const FOTO_MODALIDADE: Record<string, string> = {
  'Beach Tennis': '/assets/img/esportes/beach-tennis.svg',
  Tênis: '/assets/img/esportes/tenis.svg',
  Padel: '/assets/img/esportes/padel.svg',
  Pickleball: '/assets/img/esportes/pickleball.svg',
};

function diasAte(dataISO: string, hoje: Date): number {
  const alvo = parseLocalDate(dataISO);
  return Math.round((alvo.getTime() - hoje.getTime()) / 86_400_000);
}

/**
 * Destaque da semana: torneio da capital ou da Grande SP escolhido
 * deterministicamente pela semana (ver HomePage). Foto oficial do link de
 * inscrição via endpoint isolado /api/destaque-imagem, com foto da
 * modalidade como fallback. Sem selo de patrocínio: é curadoria do Hub.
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
  const [imagem, setImagem] = useState<string>(
    sanitizeExternalUrl(torneio.imagem_url) ?? fotoModalidade
  );

  useEffect(() => {
    setImagem(sanitizeExternalUrl(torneio.imagem_url) ?? fotoModalidade);
    if (torneio.imagem_url) return;
    const link = sanitizeExternalUrl(torneio.link_inscricao);
    if (!link) return;
    let ativo = true;
    fetch(`/api/destaque-imagem?url=${encodeURIComponent(link)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((dados: { imagem?: string | null } | null) => {
        const oficial = dados?.imagem ? sanitizeExternalUrl(dados.imagem) : null;
        if (ativo && oficial) setImagem(oficial);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [torneio.id, torneio.imagem_url, torneio.link_inscricao, fotoModalidade]);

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
  // Cidade real do torneio (pode ser Grande SP, ex.: Cotia) — nunca
  // chamar outra cidade de capital.
  const cidadeUf = `${torneio.cidade} - ${torneio.estado}`;
  const arena =
    torneio.local_nome &&
    torneio.local_nome.trim().toLowerCase() !== cidadeUf.toLowerCase() &&
    torneio.local_nome.trim().toLowerCase() !== torneio.cidade.trim().toLowerCase()
      ? torneio.local_nome
      : null;
  const local = arena ? `${arena} · ${cidadeUf}` : cidadeUf;

  return (
    <section
      aria-label="Destaque da semana"
      className={cn('py-6 sm:py-8', isDark ? 'bg-[#0A0A0A]' : 'bg-[#F8F9FA]')}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <article
          className={cn(
            'tema-fixo-escuro relative overflow-hidden rounded-3xl border shadow-2xl',
            isDark ? 'border-[#A3E635]/35' : 'border-[#65A30D]/40'
          )}
        >
          <img
            src={imagem}
            alt={`Foto de ${torneio.esporte}`}
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => {
              if (imagem !== fotoModalidade) setImagem(fotoModalidade);
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/25" />
          <div className="relative flex min-h-[340px] flex-col justify-end gap-3 p-5 sm:min-h-[400px] sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#A3E635] px-3 py-1 text-xs font-black tracking-wide text-[#0A0A0A] uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                Destaque da semana
              </span>
              <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-[#BEF264]">
                {torneio.esporte} · Capital
              </span>
              <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white">
                {contagem}
              </span>
            </div>
            <h2 className="max-w-3xl text-3xl leading-tight font-black tracking-tight text-white sm:text-5xl">
              {torneio.titulo}
            </h2>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm font-semibold text-[#E4E4E7] sm:text-base">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4.5 w-4.5 text-[#A3E635]" aria-hidden />
                {formatDateRange(torneio.data_inicio, torneio.data_fim)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4.5 w-4.5 text-[#A3E635]" aria-hidden />
                {local}
              </span>
              {torneio.premiacao && (
                <span className="inline-flex items-center gap-1.5">
                  <Trophy className="h-4.5 w-4.5 text-[#A3E635]" aria-hidden />
                  {torneio.premiacao}
                </span>
              )}
            </div>
            {categorias.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {categorias.map((c) => (
                  <span
                    key={c}
                    className="rounded-full border border-white/35 bg-black/45 px-2.5 py-0.5 text-xs font-semibold text-white"
                  >
                    {c}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-2.5">
              {linkOficial && (
                <a
                  href={linkOficial}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center rounded-full bg-[#A3E635] px-6 text-sm font-black text-[#0A0A0A] transition hover:bg-[#BEF264]"
                >
                  Inscrever-se
                </a>
              )}
              <a
                href={buildWhatsAppShareUrl(torneio)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-black text-[#052E16] transition hover:brightness-110"
              >
                <MessageCircle className="h-4.5 w-4.5" aria-hidden />
                Chamar Dupla
              </a>
              <Link
                to={`/torneio/${torneio.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-white/50 bg-black/40 px-5 text-sm font-bold text-white transition hover:bg-black/60"
              >
                Ver detalhes
              </Link>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
