import { ArrowUpRight, Mail, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

const WHATSAPP_ORGANIZADOR = `https://wa.me/5511930911488?text=${encodeURIComponent(
  'Olá! Sou organizador/arena e quero divulgar gratuitamente um torneio no Hub das Raquetes.'
)}`;

const BENEFICIOS_ARENA = [
  'Publicação gratuita no calendário nacional sem comissão sobre inscrições.',
  'Redirecionamento direto para o seu link oficial (LetzPlay, OTicket Play, Sympla, Tênis Integrado ou formulário próprio).',
  'Card padronizado com botão Chamar Dupla pronto para compartilhamento no WhatsApp.',
];

export function OrganizadoresSection() {
  return (
    <section
      id="organizadores"
      className="relative isolate flex min-h-[88vh] items-center overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="organizadores-titulo"
    >
      {/* Arte editorial à esquerda fundida ao fundo #0A0A0A */}
      <img
        src="/assets/img/organizadores.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--esquerda"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl justify-end">
        <div className="w-full max-w-xl">
          <div className="painel-vidro">
            <span className="font-mono text-[11px] font-semibold tracking-[0.24em] text-[#A3E635] uppercase">
              05 · Para Organizadores e Arenas
            </span>

            <h2
              id="organizadores-titulo"
              className="mt-3 text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F8F7F4] sm:text-4xl"
            >
              Cadastre sua etapa gratuitamente e lote as chaves.
            </h2>

            <p className="mt-4 text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
              Donos de arenas, produtores de circuitos e federações colocam seus torneios na frente
              de atletas que já estão procurando onde jogar no próximo fim de semana — mantendo a
              gestão das inscrições no sistema que você já usa.
            </p>

            <ul className="mt-6 space-y-3 border-t border-white/10 pt-5 text-sm text-[#D4D4D8]">
              {BENEFICIOS_ARENA.map((texto) => (
                <li key={texto} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3E635]" />
                  <span>{texto}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href={WHATSAPP_ORGANIZADOR} target="_blank" rel="noopener noreferrer">
                <Button
                  variant="lime"
                  size="lg"
                  className="h-12 rounded-full bg-[#A3E635] px-6 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Enviar etapa pelo WhatsApp
                  <ArrowUpRight className="h-4 w-4" />
                </Button>
              </a>

              <a
                href="#alertas"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-white/18 bg-white/5 px-5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:border-white/35 hover:bg-white/10"
              >
                <Mail className="h-4 w-4 text-[#A3E635]" />
                Enviar por e-mail
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
