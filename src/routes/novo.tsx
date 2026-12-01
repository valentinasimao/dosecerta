import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AppHeader } from '@/components/ui'
import { MedForm } from '@/components/MedForm'
import { saveMed } from '@/lib/store'

export const Route = createFileRoute('/novo')({
  validateSearch: (s: Record<string, unknown>): { barcode?: string } =>
    typeof s.barcode === 'string' || typeof s.barcode === 'number' ? { barcode: String(s.barcode) } : {},
  component: NewMed,
})

function NewMed() {
  const { barcode } = Route.useSearch()
  const navigate = useNavigate()
  return (
    <main className="screen">
      <AppHeader title="Novo remédio" back />
      {barcode && (
        <p className="info">
          Código <strong>{barcode}</strong> lido. Ainda não temos o catálogo de medicamentos, então preencha os dados da
          caixa — da próxima vez que escanear, o DoseCerta reconhece este remédio.
        </p>
      )}
      <MedForm
        barcode={barcode}
        onSave={(m) => {
          saveMed(m)
          navigate({ to: '/remedio/$id', params: { id: m.id }, replace: true })
        }}
      />
    </main>
  )
}
