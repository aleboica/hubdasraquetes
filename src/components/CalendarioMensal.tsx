import { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Torneio } from '@/types/database';
import { ESPORTE_ESTILOS, ESPORTES } from '@/lib/constants';
import { parseLocalDate, toISODateLocal } from '@/lib/torneios';
import { TorneioCard } from '@/components/TorneioCard';
import { useTheme } from '@/contexts/theme-context';
import { cn } from '@/lib/utils';

interface CalendarioMensalProps {
  torneios: Torneio[];
  onQuickView?: (torneio: Torneio) => void;
}

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function CalendarioMensal({ torneios, onQuickView }: CalendarioMensalProps) {
  const { isDark } = useTheme();
  const hoje = new Date();
  const [mesAtual, setMesAtual] = useState(
    () => new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  );
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);

  const hojeIso = toISODateLocal(hoje);

  const torneiosPorDia = useMemo(() => {
    const map = new Map<string, Torneio[]>();
    for (const torneio of torneios) {
      const inicio = parseLocalDate(torneio.data_inicio);
      const fim = torneio.data_fim ? parseLocalDate(torneio.data_fim) : inicio;
      const cursor = new Date(inicio);
      let guard = 0;
      while (cursor <= fim && guard < 31) {
        const key = toISODateLocal(cursor);
        const list = map.get(key) ?? [];
        list.push(torneio);
        map.set(key, list);
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }
    return map;
  }, [torneios]);

  const ano = mesAtual.getFullYear();
  const mes = mesAtual.getMonth();
  const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();

  const tituloMes = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(mesAtual);

  const celulas: (number | null)[] = [
    ...Array.from({ length: primeiroDiaSemana }, () => null),
    ...Array.from({ length: diasNoMes }, (_, idx) => idx + 1),
  ];

  const torneiosDoDia = useMemo(() => {
    if (!diaSelecionado) return [];
    return torneiosPorDia.get(diaSelecionado) ?? [];
  }, [diaSelecionado, torneiosPorDia]);

  const torneiosDoMes = useMemo(() => {
    const mesPrefix = `${ano}-${String(mes + 1).padStart(2, '0')}`;
    const seen = new Set<string>();
    const list: Torneio[] = [];
    for (const [dateKey, items] of torneiosPorDia.entries()) {
      if (!dateKey.startsWith(mesPrefix)) continue;
      for (const t of items) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          list.push(t);
        }
      }
    }
    return list.sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
  }, [ano, mes, torneiosPorDia]);

  const listaExibida = diaSelecionado ? torneiosDoDia : torneiosDoMes;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Grade do Calendário Editorial */}
      <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4 text-[#F8F7F4] shadow-xl sm:p-5 lg:col-span-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold capitalize text-[#F8F7F4]">{tituloMes}</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setMesAtual(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
                setDiaSelecionado(null);
              }}
              className="h-8 rounded-lg border border-white/12 bg-white/5 px-2.5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12 cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-white/5 text-[#F8F7F4] hover:bg-white/12 cursor-pointer"
              onClick={() => {
                setMesAtual(new Date(ano, mes - 1, 1));
                setDiaSelecionado(null);
              }}
              aria-label="Mês anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-white/5 text-[#F8F7F4] hover:bg-white/12 cursor-pointer"
              onClick={() => {
                setMesAtual(new Date(ano, mes + 1, 1));
                setDiaSelecionado(null);
              }}
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] font-semibold uppercase tracking-wide text-[#71717A]">
          {DIAS_SEMANA.map((dia) => (
            <div key={dia} className="py-1.5">
              {dia}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {celulas.map((dia, idx) => {
            if (!dia) {
              return <div key={`empty-${idx}`} className="h-11 rounded-lg sm:h-12" />;
            }

            const dateIso = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
            const eventos = torneiosPorDia.get(dateIso) ?? [];
            const isSelected = diaSelecionado === dateIso;
            const isToday = hojeIso === dateIso;

            const esportesNoDia = Array.from(new Set(eventos.map((e) => e.esporte)));

            return (
              <button
                key={dateIso}
                type="button"
                onClick={() => setDiaSelecionado(isSelected ? null : dateIso)}
                className={cn(
                  'relative flex h-11 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition-all sm:h-12 sm:text-sm cursor-pointer',
                  isSelected
                    ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                    : eventos.length > 0
                      ? 'border-[#A3E635]/35 bg-[#A3E635]/12 text-[#F8F7F4] hover:bg-[#A3E635]/20'
                      : 'border-transparent text-[#71717A] hover:bg-white/6 hover:text-[#F8F7F4]',
                  isToday && !isSelected && 'ring-1 ring-[#F8F7F4]/50'
                )}
              >
                <span className="leading-none">{dia}</span>
                {esportesNoDia.length > 0 && (
                  <div className="mt-1 flex items-center gap-0.5">
                    {esportesNoDia.slice(0, 4).map((esp) => (
                      <span
                        key={esp}
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          isSelected ? 'bg-[#0A0A0A]' : ESPORTE_ESTILOS[esp].dot
                        )}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Legenda */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-[11px] font-medium text-[#A1A1AA]">
          {ESPORTES.map((esp) => (
            <span key={esp} className="inline-flex items-center gap-1.5">
              <span className={cn('h-2 w-2 rounded-full', ESPORTE_ESTILOS[esp].dot)} />
              {esp}
            </span>
          ))}
        </div>
      </div>

      {/* Lista de torneios do dia ou do mês */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#F8F7F4]">
              {diaSelecionado
                ? `Torneios em ${new Intl.DateTimeFormat('pt-BR', {
                    day: '2-digit',
                    month: 'long',
                  }).format(parseLocalDate(diaSelecionado))}`
                : `Torneios em ${tituloMes}`}
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              {listaExibida.length}{' '}
              {listaExibida.length === 1 ? 'campeonato encontrado' : 'campeonatos encontrados'}
            </p>
          </div>
          {diaSelecionado && (
            <button
              type="button"
              onClick={() => setDiaSelecionado(null)}
              className="rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#F8F7F4] hover:bg-white/12 cursor-pointer"
            >
              Ver o mês inteiro
            </button>
          )}
        </div>

        {listaExibida.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#18181B]/60 px-6 py-12 text-center">
            <CalendarIcon className="mb-3 h-8 w-8 text-[#52525B]" />
            <p className="text-sm font-semibold text-[#F8F7F4]">
              Nenhum torneio agendado para {diaSelecionado ? 'esta data' : 'este mês'}.
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Selecione outro dia destacado ou avance para os próximos meses.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {listaExibida.map((torneio) => (
              <TorneioCard key={torneio.id} torneio={torneio} onQuickView={onQuickView} isDark={isDark} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
