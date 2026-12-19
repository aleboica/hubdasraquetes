import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

type Documento = 'termos' | 'privacidade' | 'lgpd' | 'sobre';

const DOCUMENTOS: Record<Documento, { titulo: string; paragrafos: string[] }> = {
  termos: {
    titulo: 'Termos de Uso',
    paragrafos: [
      'O Hub das Raquetes é uma plataforma gratuita de descoberta de torneios de Beach Tennis, Tênis, Padel e Pickleball. Reunimos em um só lugar etapas divulgadas em portais, arenas, federações e organizadores.',
      'As inscrições acontecem sempre no site oficial de cada torneio. O Hub das Raquetes não vende inscrições, não cobra comissão do atleta e não se responsabiliza por regulamentos, horários, valores ou alterações feitas pelos organizadores.',
      'As informações exibidas (datas, locais, categorias e links) vêm das fontes oficiais e são atualizadas periodicamente, mas podem mudar sem aviso. Confirme sempre os detalhes na página oficial antes de se inscrever ou viajar.',
      'Organizadores e arenas podem divulgar etapas gratuitamente. As informações enviadas são conferidas antes da publicação e podem ser corrigidas ou removidas a pedido do responsável.',
    ],
  },
  privacidade: {
    titulo: 'Política de Privacidade',
    paragrafos: [
      'Coletamos apenas os dados que você nos envia voluntariamente: nome e contato nos alertas de torneios, e nome, contato e informações da etapa nos envios de organizadores.',
      'Esses dados são usados somente para enviar os alertas que você pediu e para responder sobre etapas enviadas ou corrigidas. Não vendemos nem compartilhamos seus dados com terceiros para publicidade.',
      'Você pode pedir a exclusão dos seus dados a qualquer momento pelo e-mail ale.boica@outlook.com.br ou respondendo SAIR em qualquer aviso recebido.',
    ],
  },
  lgpd: {
    titulo: 'LGPD — Seus direitos',
    paragrafos: [
      'Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você tem direito a confirmar a existência de tratamento dos seus dados, acessar, corrigir e solicitar a exclusão das informações que nos enviou.',
      'A base legal do tratamento é o seu consentimento, dado ao ativar um alerta ou enviar uma etapa. Você pode revogar esse consentimento quando quiser, sem custo.',
      'Para exercer qualquer direito, fale com a gente pelo e-mail ale.boica@outlook.com.br. Respondemos em até 15 dias.',
    ],
  },
  sobre: {
    titulo: 'Sobre o Hub das Raquetes',
    paragrafos: [
      'O Hub das Raquetes nasceu de uma dor simples: os torneios de esportes de raquete estão espalhados por dezenas de portais, aplicativos, sites de arenas, federações e grupos de WhatsApp — e o atleta perde tempo (e etapas) procurando.',
      'Aqui você busca torneios de Beach Tennis, Tênis, Padel e Pickleball de todo o Brasil em um só lugar, filtra por cidade, região, data e categoria, chama sua dupla no WhatsApp e acessa a inscrição oficial.',
      'Para arenas e organizadores, a divulgação é gratuita. Nossa meta é ser o primeiro lugar que o atleta abre quando decide competir.',
    ],
  },
};

const LINKS: { id: Documento; rotulo: string }[] = [
  { id: 'termos', rotulo: 'Termos de Uso' },
  { id: 'privacidade', rotulo: 'Privacidade' },
  { id: 'lgpd', rotulo: 'LGPD' },
  { id: 'sobre', rotulo: 'Sobre' },
];

export function RodapeLegal() {
  const [aberto, setAberto] = useState<Documento | null>(null);

  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aberto]);

  const doc = aberto ? DOCUMENTOS[aberto] : null;

  return (
    <>
      <ul className="mt-3 space-y-2 text-xs">
        {LINKS.map((link) => (
          <li key={link.id}>
            <button
              type="button"
              onClick={() => setAberto(link.id)}
              className="text-[#D4D4D8] transition-colors hover:text-[#A3E635] cursor-pointer"
            >
              {link.rotulo}
            </button>
          </li>
        ))}
      </ul>

      {doc && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="documento-titulo"
          onClick={() => setAberto(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/12 bg-[#18181B] p-6 text-[#F8F7F4] shadow-2xl sm:rounded-3xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="documento-titulo" className="text-xl font-bold tracking-tight sm:text-2xl">
                {doc.titulo}
              </h3>
              <button
                type="button"
                onClick={() => setAberto(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/6 text-[#F8F7F4] hover:bg-white/14 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#D4D4D8]">
              {doc.paragrafos.map((p) => (
                <p key={p.slice(0, 32)}>{p}</p>
              ))}
            </div>
            <p className="mt-5 border-t border-white/10 pt-4 text-[11px] text-[#71717A]">
              Hub das Raquetes · Dúvidas: ale.boica@outlook.com.br
            </p>
          </div>
        </div>
      )}
    </>
  );
}
