import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { AppHeader } from '@/components/ui'
import { MedForm } from '@/components/MedForm'
import { saveMed, useAppState } from '@/lib/store'

export const Route = createFileRoute('/editar/$id')({
  component: EditMed,
})

function EditMed() {
  const { id } = Route.useParams()
  const s = useAppState()
  const navigate = useNavigate()
  const med = s.meds.find((m) => m.id === id)
  return (
    <main className="screen">
      <AppHeader title="Editar remédio" back />
      {med ? (
        <MedForm
          initial={med}
          onSave={(m) => {
            saveMed(m)
            navigate({ to: '/remedio/$id', params: { id: m.id }, replace: true })
          }}
        />
      ) : (
        <div className="empty"><p>Remédio não encontrado.</p><Link to="/" className="btn">Início</Link></div>
      )}
    </main>
  )
}
