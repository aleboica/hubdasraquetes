import { useEffect, useState } from 'react';

const WHATSAPP_NUMERO = '5511930911488';
const WHATSAPP_MENSAGEM =
  'Olá! Vim pelo site do Hub das Raquetes e gostaria de falar sobre torneios ou divulgação de evento.';

export function WhatsAppButton() {
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    let formNaTela = false;

    const atualizar = () => {
      setVisivel(window.scrollY > window.innerHeight * 0.55 && !formNaTela);
    };

    const formEl = document.getElementById('alertas');
    let observer: IntersectionObserver | null = null;

    if (formEl && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        ([entry]) => {
          formNaTela = entry.isIntersecting;
          atualizar();
        },
        { threshold: 0.15 }
      );
      observer.observe(formEl);
    }

    window.addEventListener('scroll', atualizar, { passive: true });
    atualizar();

    return () => {
      window.removeEventListener('scroll', atualizar);
      observer?.disconnect();
    };
  }, []);

  const href = `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(WHATSAPP_MENSAGEM)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Falar no WhatsApp do Hub das Raquetes"
      title="Falar no WhatsApp (11) 93091-1488"
      className={`whats-fab ${visivel ? 'visivel' : ''}`}
    >
      <svg viewBox="0 0 32 32" fill="currentColor" className="h-7 w-7" aria-hidden="true">
        <path d="M16.01 3.2c-7.07 0-12.8 5.73-12.8 12.8 0 2.26.59 4.46 1.71 6.4L3.1 29l6.78-1.78a12.75 12.75 0 0 0 6.13 1.57h.01c7.06 0 12.8-5.73 12.8-12.8 0-3.42-1.33-6.64-3.75-9.05a12.72 12.72 0 0 0-9.06-3.74Zm0 23.43h-.01a10.6 10.6 0 0 1-5.41-1.48l-.39-.23-4.02 1.06 1.07-3.92-.25-.4a10.62 10.62 0 0 1-1.63-5.66c0-5.87 4.78-10.64 10.65-10.64 2.84 0 5.52 1.11 7.53 3.12a10.58 10.58 0 0 1 3.11 7.53c0 5.87-4.78 10.62-10.64 10.62Zm5.84-7.97c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.51-.16-.72.16-.21.32-.83 1.04-1.01 1.25-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.89-1.78-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.74-.99-2.38-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.26 3.45 5.48 4.84.77.33 1.36.53 1.83.68.77.24 1.47.21 2.02.13.62-.09 1.89-.77 2.16-1.52.27-.75.27-1.39.19-1.52-.08-.13-.29-.21-.61-.37Z" />
      </svg>
    </a>
  );
}
