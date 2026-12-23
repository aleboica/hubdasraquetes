import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Modo = 'android' | 'iphone' | 'interno' | null;

const CHAVE_DISPENSA = 'hub_raquetes_instalar_dispensado_em';
const DIAS_DISPENSA = 14;

function dispensadoRecentemente(): boolean {
  try {
    const em = Number(window.localStorage.getItem(CHAVE_DISPENSA) || 0);
    return em > 0 && Date.now() - em < DIAS_DISPENSA * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function jaInstalado(): boolean {
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

function detectarModoSemPrompt(): Modo {
  const ua = window.navigator.userAgent || '';
  // Navegador interno de WhatsApp/Instagram/Facebook não oferece instalação.
  if (/WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|; wv\)/i.test(ua)) return 'interno';
  // iPhone/iPad: a Apple não libera o botão automático; instrução manual.
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iphone';
  return null;
}

/**
 * Convite discreto para instalar o Hub como app (PWA).
 * - Android/Chrome: só aparece quando o navegador confirma que é instalável
 *   (beforeinstallprompt) e o botão dispara a instalação de verdade.
 * - iPhone: instrução curta Compartilhar → Adicionar à Tela de Início.
 * - Navegador interno (WhatsApp/Instagram): orienta abrir no Chrome/Safari.
 * Some se já instalado ou dispensado (volta depois de 14 dias).
 */
export function InstallApp() {
  const [modo, setModo] = useState<Modo>(null);
  const [promptEvento, setPromptEvento] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (jaInstalado() || dispensadoRecentemente()) return;

    const semPrompt = detectarModoSemPrompt();
    if (semPrompt) {
      setModo(semPrompt);
      return;
    }

    const aoPoderInstalar = (event: Event) => {
      event.preventDefault();
      setPromptEvento(event as BeforeInstallPromptEvent);
      setModo('android');
    };
    const aoInstalar = () => {
      setModo(null);
      setPromptEvento(null);
    };
    window.addEventListener('beforeinstallprompt', aoPoderInstalar);
    window.addEventListener('appinstalled', aoInstalar);
    return () => {
      window.removeEventListener('beforeinstallprompt', aoPoderInstalar);
      window.removeEventListener('appinstalled', aoInstalar);
    };
  }, []);

  if (!modo) return null;

  const dispensar = () => {
    try {
      window.localStorage.setItem(CHAVE_DISPENSA, String(Date.now()));
    } catch {
      /* sem armazenamento, só fecha desta vez */
    }
    setModo(null);
  };

  const instalar = async () => {
    if (!promptEvento) return;
    await promptEvento.prompt();
    const escolha = await promptEvento.userChoice;
    setPromptEvento(null);
    if (escolha.outcome === 'accepted') {
      setModo(null);
    } else {
      dispensar();
    }
  };

  return (
    <div
      role="region"
      aria-label="Instalar o app Hub das Raquetes"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[var(--linha)] bg-[var(--superficie)]/95 p-3 shadow-[0_12px_40px_var(--sombra)] backdrop-blur-md sm:inset-x-auto sm:right-5 sm:bottom-5 sm:mx-0"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <img
        src="/icons/icon-192.png"
        alt=""
        width={44}
        height={44}
        className="h-11 w-11 shrink-0 rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-[var(--texto)]">Instale o Hub das Raquetes</p>
        <p className="text-xs leading-snug text-[var(--texto-suave)]">
          {modo === 'android' &&
            'Todos os torneios na sua tela inicial, abrindo como app.'}
          {modo === 'iphone' && (
            <>
              Toque em <Share className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Compartilhar" />{' '}
              Compartilhar e depois em “Adicionar à Tela de Início”.
            </>
          )}
          {modo === 'interno' &&
            'Para instalar, abra este link no Chrome ou no Safari (menu ⋯ → Abrir no navegador).'}
        </p>
      </div>
      {modo === 'android' && (
        <button
          type="button"
          onClick={instalar}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#A3E635] px-4 py-2 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
        >
          <Download className="h-4 w-4" />
          Instalar app
        </button>
      )}
      <button
        type="button"
        onClick={dispensar}
        aria-label="Dispensar convite de instalação"
        className="shrink-0 cursor-pointer rounded-full p-1.5 text-[var(--texto-suave)] transition-colors hover:text-[var(--texto)]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
