export const ESPORTES = [
  'Beach Tennis',
  'Tênis',
  'Padel',
  'Pickleball',
] as const;

export type Esporte = (typeof ESPORTES)[number];

export const PLATAFORMAS_INTEGRADAS = [
  'SportScore',
  'Gripo',
  'BoraProPlay',
  'Placar.app',
  'Ranking Brasil',
  'Pró Torneios',
  'Ticket Sports',
  'CBBT / SPBT Tour',
  'Playtomic',
  'RankedIn',
  'LetzPlay',
  'Tênis Integrado',
  'Torneios Já',
  'COBRAPA',
  'ITF / CBT',
  'Pickleball Integrado',
  'OTicket Play',
  'Ranking BT',
  'Sympla',
  'CAASP',
  'Total Tickets',
  'Tournify',
  'Site Oficial',
  'Outro',
] as const;

export const CATEGORIAS_PADRAO = [
  'Iniciante / Fun',
  'D',
  'C',
  'B',
  'A',
  'Open / Pro',
  'Sub-14',
  'Sub-18',
  '30+',
  '40+',
  '50+',
  '60+',
] as const;

export const MODALIDADES_PADRAO = [
  'Duplas Masculinas',
  'Duplas Femininas',
  'Duplas Mistas',
  'Simples Masculino',
  'Simples Feminino',
  'Por Equipes',
] as const;

export const ESTADOS_BRASIL = [
  { uf: 'AC', nome: 'Acre' },
  { uf: 'AL', nome: 'Alagoas' },
  { uf: 'AP', nome: 'Amapá' },
  { uf: 'AM', nome: 'Amazonas' },
  { uf: 'BA', nome: 'Bahia' },
  { uf: 'CE', nome: 'Ceará' },
  { uf: 'DF', nome: 'Distrito Federal' },
  { uf: 'ES', nome: 'Espírito Santo' },
  { uf: 'GO', nome: 'Goiás' },
  { uf: 'MA', nome: 'Maranhão' },
  { uf: 'MT', nome: 'Mato Grosso' },
  { uf: 'MS', nome: 'Mato Grosso do Sul' },
  { uf: 'MG', nome: 'Minas Gerais' },
  { uf: 'PA', nome: 'Pará' },
  { uf: 'PB', nome: 'Paraíba' },
  { uf: 'PR', nome: 'Paraná' },
  { uf: 'PE', nome: 'Pernambuco' },
  { uf: 'PI', nome: 'Piauí' },
  { uf: 'RJ', nome: 'Rio de Janeiro' },
  { uf: 'RN', nome: 'Rio Grande do Norte' },
  { uf: 'RS', nome: 'Rio Grande do Sul' },
  { uf: 'RO', nome: 'Rondônia' },
  { uf: 'RR', nome: 'Roraima' },
  { uf: 'SC', nome: 'Santa Catarina' },
  { uf: 'SP', nome: 'São Paulo' },
  { uf: 'SE', nome: 'Sergipe' },
  { uf: 'TO', nome: 'Tocantins' },
] as const;

export const ESPORTE_ESTILOS: Record<
  Esporte,
  { badge: string; dot: string; gradient: string; accentBorder: string }
> = {
  'Beach Tennis': {
    badge: 'bg-orange-100 text-orange-800 border-orange-200',
    dot: 'bg-orange-500',
    gradient: 'from-orange-500 via-amber-500 to-orange-600',
    accentBorder: 'border-l-orange-500',
  },
  Tênis: {
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-600',
    gradient: 'from-emerald-600 via-green-600 to-teal-700',
    accentBorder: 'border-l-emerald-600',
  },
  Padel: {
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
    dot: 'bg-sky-600',
    gradient: 'from-sky-600 via-blue-600 to-slate-900',
    accentBorder: 'border-l-sky-600',
  },
  Pickleball: {
    badge: 'bg-lime-100 text-lime-800 border-lime-300',
    dot: 'bg-lime-600',
    gradient: 'from-lime-500 via-emerald-500 to-green-700',
    accentBorder: 'border-l-lime-500',
  },
};
