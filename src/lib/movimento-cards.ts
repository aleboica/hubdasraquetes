/**
 * Movimento 3D cinematográfico só dos cards de torneio (aprovado em
 * 24/12/2026). O desenho assentado do card não muda: entrada girando
 * presa à rolagem em cascata, inclinação seguindo mouse/dedo, camadas
 * com profundidade, brilho varrendo e virada ao filtrar.
 * Respeita prefers-reduced-motion.
 */

interface EstadoCard {
  col: number;
  linha: number;
  rx: number;
  ry: number;
  trx: number;
  try_: number;
  lift: number;
  tlift: number;
  glow: number;
  tglow: number;
}

const estados = new WeakMap<HTMLElement, EstadoCard>();
let rafGlobal = 0;
let ouvintesLigados = false;

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const suavizar = (t: number) => 1 - Math.pow(1 - t, 3);
const reduzido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function estadoDe(card: HTMLElement, indice: number): EstadoCard {
  let e = estados.get(card);
  if (!e) {
    e = {
      col: indice % 4,
      linha: Math.floor(indice / 4),
      rx: 0,
      ry: 0,
      trx: 0,
      try_: 0,
      lift: 0,
      tlift: 0,
      glow: 0,
      tglow: 0,
    };
    estados.set(card, e);
  }
  return e;
}

function inclinar(card: HTMLElement, x: number, y: number) {
  const e = estadoDe(card, 0);
  const r = card.getBoundingClientRect();
  const px = limitar((x - r.left) / r.width, 0, 1);
  const py = limitar((y - r.top) / r.height, 0, 1);
  e.try_ = (px - 0.5) * 30;
  e.trx = (0.5 - py) * 24;
  e.tlift = 26;
  e.tglow = 1;
  card.style.setProperty('--mx', `${px * 100}%`);
  card.style.setProperty('--my', `${py * 100}%`);
}

function desinclinar(card: HTMLElement) {
  const e = estadoDe(card, 0);
  e.trx = 0;
  e.try_ = 0;
  e.tlift = 0;
  e.tglow = 0;
  card.classList.remove('card-tocado');
}

function ligarOuvintes() {
  if (ouvintesLigados) return;
  ouvintesLigados = true;
  const cardDe = (alvo: EventTarget | null) =>
    alvo instanceof Element ? (alvo.closest('[data-card-3d]') as HTMLElement | null) : null;

  document.addEventListener(
    'pointermove',
    (ev) => {
      if (reduzido()) return;
      const card = cardDe(ev.target);
      if (card) inclinar(card, ev.clientX, ev.clientY);
    },
    { passive: true }
  );
  document.addEventListener(
    'pointerdown',
    (ev) => {
      if (reduzido()) return;
      const card = cardDe(ev.target);
      if (!card) return;
      document
        .querySelectorAll<HTMLElement>('[data-card-3d].card-tocado')
        .forEach((o) => o !== card && desinclinar(o));
      card.classList.add('card-tocado');
      inclinar(card, ev.clientX, ev.clientY);
    },
    { passive: true }
  );
  document.addEventListener(
    'pointerout',
    (ev) => {
      const card = cardDe(ev.target);
      if (card && !card.contains(ev.relatedTarget as Node | null)) desinclinar(card);
    },
    { passive: true }
  );
  document.addEventListener(
    'pointerup',
    (ev) => {
      if (ev.pointerType === 'mouse') return;
      const card = cardDe(ev.target);
      if (card) window.setTimeout(() => desinclinar(card), 650);
    },
    { passive: true }
  );
  document.addEventListener(
    'pointercancel',
    (ev) => {
      const card = cardDe(ev.target);
      if (card) desinclinar(card);
    },
    { passive: true }
  );
}

function quadro() {
  const vh = window.innerHeight;
  const cards = document.querySelectorAll<HTMLElement>('[data-card-3d]');
  cards.forEach((card, indice) => {
    const e = estadoDe(card, indice);
    e.col = indice % 4;
    e.linha = Math.floor(indice / 4);
    e.rx += (e.trx - e.rx) * 0.12;
    e.ry += (e.try_ - e.ry) * 0.12;
    e.lift += (e.tlift - e.lift) * 0.12;
    e.glow += (e.tglow - e.glow) * 0.14;

    const r = card.getBoundingClientRect();
    // Fora da tela e assentado: não gasta quadro.
    if ((r.bottom < -80 || r.top > vh + 80) && e.glow < 0.01) return;

    let p = limitar((vh * 1.02 - r.top) / (vh * 0.72), 0, 1);
    p = limitar(p * 1.28 - e.col * 0.09, 0, 1);
    const entrada = suavizar(p);
    const entradaRx = (1 - entrada) * 58;
    const entradaY = (1 - entrada) * 90;
    const entradaZ = (1 - entrada) * -260;
    const saida = limitar((vh * 0.16 - r.bottom) / (vh * 0.5), 0, 1);
    const centro = (r.top + r.height / 2 - vh / 2) / vh;
    const parallax = limitar(centro, -1, 1) * (e.linha % 2 ? 7 : -7) * entrada;
    const rx = entradaRx - saida * 16 + e.rx;
    const ry = e.ry + (1 - entrada) * (e.col - 1.5) * 7;

    card.style.opacity = (0.15 + 0.85 * entrada).toFixed(3);
    card.style.transform =
      `translateY(${(entradaY + parallax - e.lift).toFixed(1)}px) ` +
      `translateZ(${(entradaZ + e.lift * 1.6).toFixed(1)}px) ` +
      `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) ` +
      `scale(${(0.94 + 0.06 * entrada + e.lift * 0.0009).toFixed(4)})`;
    card.style.setProperty('--rx', e.rx.toFixed(2));
    card.style.setProperty('--ry', e.ry.toFixed(2));
    card.style.setProperty('--glow', e.glow.toFixed(3));
    card.style.setProperty('--phshift', `${(limitar(centro, -1, 1) * -10).toFixed(1)}px`);
  });
  rafGlobal = requestAnimationFrame(quadro);
}

/** Liga o movimento 3D dos cards. Retorna função para desligar. */
export function ligarMovimentoCards(): () => void {
  if (reduzido()) return () => undefined;
  ligarOuvintes();
  cancelAnimationFrame(rafGlobal);
  rafGlobal = requestAnimationFrame(quadro);
  return () => cancelAnimationFrame(rafGlobal);
}

/** Virada 3D dos cards quando o filtro de modalidade muda. */
export function virarCardsAoFiltrar() {
  if (reduzido()) return;
  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-card-3d]'));
  cards.slice(0, 24).forEach((card, i) => {
    card.animate(
      [
        {
          transform:
            'translateY(70px) translateZ(-300px) rotateX(52deg) rotateY(' +
            (i % 2 ? -100 : 100) +
            'deg) scale(.84)',
          opacity: 0,
        },
        {
          transform:
            'translateY(-10px) translateZ(60px) rotateX(-7deg) rotateY(' +
            (i % 2 ? 7 : -7) +
            'deg) scale(1.03)',
          opacity: 1,
          offset: 0.72,
        },
        { transform: 'translateY(0) translateZ(0) rotateX(0deg) rotateY(0deg) scale(1)', opacity: 1 },
      ],
      { duration: 780, delay: i * 60, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'backwards' }
    );
  });
}
