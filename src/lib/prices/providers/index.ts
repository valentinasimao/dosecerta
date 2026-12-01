import { getState } from '@/lib/store'
import type { PriceProvider } from '../types'
import { feedProvider } from './feed'
import { reportedProvider } from './reported'

/*
 * The price sources the app knows about. Adding a pharmacy or aggregator = adding one entry here
 * (and, for feeds, a converter in pipeline/ofertas). Nothing is active until it has real,
 * authorised data — see docs/PESQUISA_FARMACIAS.md for the status of each source.
 */
export const PROVIDERS: PriceProvider[] = [
  feedProvider({
    id: 'awin',
    name: 'Awin (Pague Menos e outras redes)',
    notConfigured: 'Aguardando conta de afiliado aprovada na Awin para receber o feed de produtos.',
  }),
  feedProvider({
    id: 'lomadee',
    name: 'Lomadee (Drogaria São Paulo, Pacheco, Drogasil)',
    notConfigured: 'Aguardando conta aprovada na Lomadee e token de API.',
  }),
  reportedProvider(getState),
]

/** Community reports need a server; listed so the app can say they are not available yet. */
export const COMMUNITY_STATUS = 'Preços informados pela comunidade: em preparação (precisa de servidor e moderação).'
