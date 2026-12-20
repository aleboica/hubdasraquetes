/**
 * Divisão de São Paulo pedida pela usuária:
 * - Capital: a cidade de São Paulo (subdividida por zonas) e Cotia,
 *   que fica do lado oeste (Granja Viana) — Cotia NÃO é Interior nem
 *   Grande SP nesta classificação; nos cards a cidade exibida continua
 *   sendo a real ("Cotia");
 * - Litoral Norte: Ubatuba, Caraguatatuba, São Sebastião e Ilhabela;
 * - Litoral Sul: Baixada Santista e litoral sul (Bertioga entra aqui,
 *   pois faz parte da Baixada Santista, junto de Guarujá e Santos);
 * - Interior: todo o restante do estado, incluindo a Grande SP fora da
 *   capital (Guarulhos, Osasco, ABC etc.).
 */
export type RegiaoSPFiltro = '' | 'capital' | 'litoral-norte' | 'litoral-sul' | 'interior';

export function normalizarCidadeSP(cidade: string): string {
  return cidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const CIDADES_LITORAL_NORTE_SP = new Set(
  ['Ubatuba', 'Caraguatatuba', 'São Sebastião', 'Ilhabela'].map(normalizarCidadeSP)
);

const CIDADES_LITORAL_SUL_SP = new Set(
  [
    'Bertioga',
    'Riviera de São Lourenço',
    'Guarujá',
    'Santos',
    'São Vicente',
    'Cubatão',
    'Praia Grande',
    'Mongaguá',
    'Itanhaém',
    'Peruíbe',
    'Iguape',
    'Ilha Comprida',
    'Cananéia',
  ].map(normalizarCidadeSP)
);

/**
 * Grande SP (Região Metropolitana de São Paulo), só para o pool da
 * vitrine semanal. Cotia NÃO entra nesta lista: pela regra da usuária
 * ela é Capital/Zona Oeste, e entra na vitrine por ser Capital.
 */
const CIDADES_GRANDE_SP = new Set(
  [
    'Arujá', 'Barueri', 'Biritiba Mirim', 'Caieiras', 'Cajamar',
    'Carapicuíba', 'Diadema', 'Embu das Artes', 'Embu-Guaçu',
    'Ferraz de Vasconcelos', 'Francisco Morato', 'Franco da Rocha',
    'Guararema', 'Guarulhos', 'Itapecerica da Serra', 'Itapevi',
    'Itaquaquecetuba', 'Jandira', 'Juquitiba', 'Mairiporã', 'Mauá',
    'Mogi das Cruzes', 'Osasco', 'Pirapora do Bom Jesus', 'Poá',
    'Ribeirão Pires', 'Rio Grande da Serra', 'Salesópolis', 'Santa Isabel',
    'Santana de Parnaíba', 'Santo André', 'São Bernardo do Campo',
    'São Caetano do Sul', 'São Lourenço da Serra', 'Suzano',
    'Taboão da Serra', 'Vargem Grande Paulista',
  ].map(normalizarCidadeSP)
);

export function classificarCidadeSP(cidade: string): Exclude<RegiaoSPFiltro, ''> {
  const c = normalizarCidadeSP(cidade);
  if (c === 'sao paulo' || c === 'cotia') return 'capital';
  if (CIDADES_LITORAL_NORTE_SP.has(c)) return 'litoral-norte';
  if (CIDADES_LITORAL_SUL_SP.has(c)) return 'litoral-sul';
  return 'interior';
}

/**
 * Zona da Capital determinada pela própria cidade, quando ela não é a
 * cidade de São Paulo: Cotia é Zona Oeste. Para a cidade de São Paulo a
 * zona depende do bairro/endereço da arena (retorna null aqui).
 */
export function zonaDaCidadeSP(cidade: string): 'Zona Oeste' | null {
  return normalizarCidadeSP(cidade) === 'cotia' ? 'Zona Oeste' : null;
}

/** Pool da vitrine semanal: Capital (inclui Cotia) + Grande SP. */
export function ehElegivelVitrineSP(cidade: string): boolean {
  return (
    classificarCidadeSP(cidade) === 'capital' ||
    CIDADES_GRANDE_SP.has(normalizarCidadeSP(cidade))
  );
}
