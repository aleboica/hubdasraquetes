const PILARES = [
  {
    numero: '01',
    titulo: 'Todos os torneios em um só lugar',
    descricao:
      'Beach Tennis, Tênis, Padel e Pickleball de todo o Brasil reunidos num calendário só, com apenas torneios que ainda vão começar.',
  },
  {
    numero: '02',
    titulo: 'Ache pelo seu jogo',
    descricao:
      'Filtre por esporte, estado, cidade, região, data, categoria e formato para encontrar a etapa certa para você.',
  },
  {
    numero: '03',
    titulo: 'Convite pronto para a dupla',
    descricao:
      'O botão Chamar Dupla monta a mensagem no WhatsApp com nome da etapa, data, local, categorias e o link de inscrição.',
  },
  {
    numero: '04',
    titulo: 'Alertas de vagas',
    descricao:
      'Aviso por e-mail ou WhatsApp quando abre etapa nova na sua cidade e na categoria em que você compete.',
  },
];

export function ComoFuncionaSection() {
  return (
    <section
      id="como-funciona"
      className="relative z-10 isolate overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="como-funciona-titulo"
    >
      <img
        src="/assets/img/como-funciona.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--direita"
      />
      <div className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="max-w-xl lg:max-w-2xl">
          <h2
            id="como-funciona-titulo"
            className="mt-3 text-3xl font-bold leading-[1.06] tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl"
          >
            Todos os torneios. Um só lugar.
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
            O <strong className="font-semibold text-[#F8F7F4]">Hub das Raquetes</strong> reúne os
            torneios abertos do Brasil num calendário único e gratuito. Você encontra a etapa,
            chama sua dupla e se inscreve pelo link oficial do torneio.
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
      </div>
    </section>
  );
}
