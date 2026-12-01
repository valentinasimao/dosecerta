import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AppHeader, Card } from '@/components/ui'
import { MedForm } from '@/components/MedForm'
import { PresentationCard } from '@/components/catalog'
import { getItem, getMeta, useAsync } from '@/lib/catalog/catalog'
import { saveMed } from '@/lib/store'

export const Route = createFileRoute('/novo')({
  validateSearch: (s: Record<string, unknown>): { barcode?: string; catalogo?: string } => ({
    ...(s.barcode != null && String(s.barcode) ? { barcode: String(s.barcode).replace(/\D/g, '') } : {}),
    ...(s.catalogo != null && String(s.catalogo) ? { catalogo: String(s.catalogo) } : {}),
  }),
  component: NewMed,
})

function NewMed() {
  const { barcode, catalogo } = Route.useSearch()
  const navigate = useNavigate()
  const { data, loading, error } = useAsync(
    async () => (catalogo ? { item: await getItem(catalogo), meta: await getMeta() } : null),
    [catalogo],
  )

  const save = (m: Parameters<typeof saveMed>[0]) => {
    saveMed(m)
    navigate({ to: '/remedio/$id', params: { id: m.id }, replace: true })
  }

  return (
    <main className="screen">
      <AppHeader title="Novo remédio" back />
      {catalogo && loading && <p className="muted center">Carregando dados do catálogo…</p>}
      {catalogo && !loading && (error || !data?.item) && (
        <p className="info">Não foi possível carregar o catálogo agora. Preencha os dados da caixa manualmente.</p>
      )}
      {data?.item && (
        <>
          <PresentationCard item={data.item} />
          <p className="info">
            Preenchemos nome, princípio ativo, concentração e quantidade da caixa a partir do catálogo oficial.{' '}
            <b>A dose e os horários vêm da sua receita</b> — preencha abaixo.
          </p>
        </>
      )}
      {!catalogo && barcode && (
        <Card className="soft">
          <p className="small">
            Código <strong>{barcode}</strong> sem correspondência no catálogo. Preencha os dados da caixa — da próxima vez
            que escanear, o DoseCerta reconhece este remédio.
          </p>
        </Card>
      )}
      {(!catalogo || !loading) && (
        <MedForm key={data?.item?.id ?? 'manual'} barcode={barcode} catalogItem={data?.item ?? undefined} catalogVersion={data?.meta?.versao} onSave={save} />
      )}
    </main>
  )
}
