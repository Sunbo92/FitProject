import { useState, type FormEvent } from 'react'
import { forgetKey, readKey, saveKey } from '../claude/key'
import { checkKey } from '../claude/mealPhoto'
import { FAILURES } from '../engines/mealPhoto'
import { ConfirmButton } from './ConfirmButton'
import { Field } from './form'
import { Card } from './Screen'

const LINKS = {
  credits: 'https://claude.ai/settings/billing',
  limit: 'https://platform.claude.com/spending/spend-limits',
  key: 'https://platform.claude.com/keys/api-keys',
}

const Link = ({ to, children }: { to: keyof typeof LINKS; children: string }) => (
  <a href={LINKS[to]} target="_blank" rel="noreferrer">{children}</a>
)

/** Clé d'API personnelle, pour l'analyse des photos de repas. */
export function PhotoKeyCard() {
  const [key, setKey] = useState(readKey)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(false)

  const check = async (value: string) => {
    setChecking(true)
    setMessage('Je vérifie ta clé…')
    const failure = await checkKey(value).catch(() => 'reseau' as const)
    setMessage(failure ? FAILURES[failure] : 'Clé acceptée ✓ Tu peux analyser tes photos.')
    setChecking(false)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!saveKey(typed)) {
      setMessage('Ce n’est pas une clé Claude. Elle commence par « sk-ant- ».')
      return
    }
    setTyped('')
    const saved = readKey()!
    setKey(saved)
    void check(saved)
  }

  return (
    <Card title="Photos de repas" icon="repas">
      {key ? (
        <>
          <p>Ta clé est enregistrée sur ce téléphone (fin : {key.slice(-4)}).</p>
          <button type="button" className="secondary" disabled={checking} onClick={() => void check(key)}>Tester ma clé</button>
          <ConfirmButton
            label="Retirer la clé"
            confirm="Toucher encore : il faudra la recoller"
            onConfirm={() => {
              forgetKey()
              setKey(null)
              setMessage('')
            }}
          />
        </>
      ) : (
        <>
          <p>Avec ta clé Claude, une photo suffit pour estimer un repas. Sans clé, tu peux déjà ajouter tes photos : elles restent sur ce téléphone 30 jours au plus, prêtes à être analysées.</p>
          <form onSubmit={submit} noValidate>
            <Field label="Clé Claude" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="sk-ant-…" value={typed} onChange={(event) => setTyped(event.target.value)} />
            <button type="submit" className="secondary">Enregistrer la clé</button>
          </form>
        </>
      )}
      {message && <p role="status" className="hint">{message}</p>}
      <details>
        <summary>Obtenir une clé avec ton forfait Max</summary>
        <ol>
          <li><Link to="credits">Ouvre la facturation Claude</Link>. Dans « API credits », touche « Link organization » et accepte. La section n’apparaît pas ? Vérifie sur claude.ai dans un navigateur, pas dans l’app Claude, et que ton forfait Max a plus de 7 jours.</li>
          <li>N’achète pas de crédits et laisse le rechargement automatique éteint : sans crédit, l’analyse s’arrête, rien n’est facturé.</li>
          <li><Link to="limit">Fixe une limite de dépense</Link> de 5 $ par mois.</li>
          <li><Link to="key">Crée une clé</Link> nommée FitCoach. « Linked account » : toi. « Scope » : un seul espace de travail, pas « Organization ».</li>
          <li>Copie la clé et colle-la ici. Ne la mets nulle part ailleurs, pas même dans un message.</li>
        </ol>
        <p className="after-list">Une photo coûte environ 2 centimes, pris sur tes crédits du mois. La clé reste sur ce téléphone et n’entre pas dans la sauvegarde. Anthropic peut conserver les photos envoyées 30 jours.</p>
      </details>
    </Card>
  )
}
