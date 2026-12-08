import { createClient } from '@neondatabase/neon-js';
import { BetterAuthReactAdapter } from '@neondatabase/neon-js/auth/react/adapters';

const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string;
const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL as string;

if (!authUrl || !dataApiUrl) {
  console.warn(
    '[HubRaquets] Variáveis VITE_NEON_AUTH_URL ou VITE_NEON_DATA_API_URL não configuradas.'
  );
}

export const neon = createClient({
  auth: {
    url: authUrl,
    adapter: BetterAuthReactAdapter(),
    allowAnonymous: true,
  },
  dataApi: {
    url: dataApiUrl,
  },
});
