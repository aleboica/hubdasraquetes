const PLATAFORMAS_INTEGRADAS = [
  'LetzPlay',
  'OTicket Play',
  'Tênis Integrado',
  'Grippo',
  'RankedIn',
  'Sympla',
  'Ticket Sports',
  'Tournify',
  'CBT',
  'SPBT Tour',
  'CAASP',
  'Total Tickets',
  'Torneios Já',
  'Ranking BT',
  'Bora Pro Play',
];

const PILARES = [
  {
    numero: '01',
    titulo: 'Radar Unificado',
    descricao:
      'Centraliza torneios do LetzPlay, OTicket Play, Tênis Integrado, Grippo, Sympla, Ticket Sports, RankedIn e federações em uma única linha do tempo.',
  },
  {
    numero: '02',
    titulo: 'Busca Sem Ruído',
    descricao:
      'Filtros objetivos por esporte, cidade, fim de semana e categoria — exibindo apenas etapas públicas com inscrições abertas.',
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

export function ComoFuncionaSection() {
  return (
    <section
      id="como-funciona"
      className="relative isolate flex min-h-[92vh] items-center overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="como-funciona-titulo"
    >
      {/* Arte editorial à direita fundida ao fundo #0A0A0A */}
      <img
        src="/assets/img/como-funciona.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--direita"
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="max-w-2xl">
          <div className="painel-vidro">
            <span className="font-mono text-[11px] font-semibold tracking-[0.24em] text-[#A3E635] uppercase">
              03 · O Fim da Busca Fragmentada
            </span>

            <h2
              id="como-funciona-titulo"
              className="mt-3 text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F8F7F4] sm:text-4xl"
            >
              Dezenas de plataformas. Um padrão de leitura.
            </h2>

            <p className="mt-4 text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
              Cada federação, arena e sistema publica datas, categorias e valores de um jeito. O{' '}
              <strong className="font-semibold text-[#F8F7F4]">Hub das Raquetes</strong> coleta,
              padroniza e mantém o calendário atualizado diariamente, redirecionando você para o
              link oficial da inscrição sem intermediários.
            </p>

            <dl className="mt-7 divide-y divide-white/10 border-t border-white/10">
              {PILARES.map((item) => (
                <div
                  key={item.numero}
                  className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-12 sm:items-baseline sm:gap-4"
                >
                  <dt className="flex items-baseline gap-2.5 sm:col-span-5">
                    <span className="font-mono text-[11px] font-semibold text-[#A3E635]">
                      {item.numero}
                    </span>
                    <span className="font-display text-sm font-bold text-[#F8F7F4]">
                      {item.titulo}
                    </span>
                  </dt>
                  <dd className="text-xs leading-relaxed text-[#A1A1AA] sm:col-span-7">
                    {item.descricao}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-6 border-t border-white/10 pt-5">
              <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#71717A] uppercase">
                Fontes monitoradas no Brasil
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {PLATAFORMAS_INTEGRADAS.map((plat) => (
                  <span
                    key={plat}
                    className="rounded-md border border-white/10 bg-[#0A0A0A]/80 px-2.5 py-1 text-[11px] font-medium text-[#D4D4D8]"
                  >
                    {plat}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
