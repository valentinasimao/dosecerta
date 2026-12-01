import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, Card } from '@/components/ui'
import { addProfile, removeProfile, renameProfile, setActiveProfile, useAppState } from '@/lib/store'

export const Route = createFileRoute('/perfis')({
  component: Perfis,
})

function Perfis() {
  const s = useAppState()
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editName, setEditName] = useState('')

  return (
    <main className="screen">
      <AppHeader title="Perfis" back />

      <Card>
        <h2>Família</h2>
        <p className="muted small">Cuide dos remédios de mais de uma pessoa — pais, filhos, quem você acompanha.</p>
        <ul className="profile-list">
          {s.profiles.map((p) => {
            const count = s.meds.filter((m) => m.profileId === p.id).length
            return (
              <li key={p.id} className={s.activeProfileId === p.id ? 'active' : ''}>
                {editing === p.id ? (
                  <form className="searchbar" onSubmit={(e) => { e.preventDefault(); if (editName.trim()) renameProfile(p.id, editName); setEditing(null) }}>
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus aria-label="Nome" />
                    <button className="btn" type="submit">OK</button>
                  </form>
                ) : (
                  <>
                    <button className="profile-main" onClick={() => setActiveProfile(p.id)}>
                      <span className="avatar" style={{ background: p.color }}>{p.name.slice(0, 1).toUpperCase()}</span>
                      <span>
                        <strong>{p.name}</strong>
                        <span className="muted small block">{count} {count === 1 ? 'remédio' : 'remédios'}{s.activeProfileId === p.id && ' · selecionado'}</span>
                      </span>
                    </button>
                    <button className="icon-btn small" onClick={() => { setEditing(p.id); setEditName(p.name) }} aria-label={`Renomear ${p.name}`}>✎</button>
                    {s.profiles.length > 1 && (
                      <button className="icon-btn small" aria-label={`Remover ${p.name}`}
                        onClick={() => { if (confirm(`Remover ${p.name}${count ? ` e ${count} remédio(s)` : ''}?`)) removeProfile(p.id) }}>×</button>
                    )}
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {s.profiles.length > 1 && (
          <button className={`chip${s.activeProfileId === 'all' ? ' on' : ''}`} onClick={() => setActiveProfile('all')}>Ver todos juntos</button>
        )}
        <form className="searchbar mt" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { const p = addProfile(newName); setActiveProfile(p.id); setNewName('') } }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ex: Mãe, João" aria-label="Nome do novo perfil" />
          <button className="btn" type="submit">Adicionar</button>
        </form>
      </Card>

      <Card>
        <h2>Seus dados</h2>
        <p className="muted small">
          Tudo fica guardado só neste aparelho — nada é enviado para servidores. Faça backups com senha, restaure, veja cópias de
          recuperação ou apague tudo.
        </p>
        <Link to="/dados" className="btn outline block mt">Backup, recuperação e privacidade</Link>
      </Card>

      <p className="center small"><Link to="/sobre" className="link">Sobre o DoseCerta</Link> · <Link to="/privacidade" className="link">Privacidade</Link></p>
    </main>
  )
}
