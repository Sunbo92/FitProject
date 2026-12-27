import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { readKey } from '../claude/key'
import { analysePhoto, shrinkPhoto } from '../claude/mealPhoto'
import { PHOTO_DAYS } from '../db/photos'
import { MEAL_DATA } from '../data/meals'
import {
  AMOUNTS, DEFAULT_PLATE, EXTRAS, plateLog, recipeLog, SIZES, SLOTS,
  type Amount, type Extra, type MealLog, type Plate, type Size, type Slot,
} from '../engines/foodLog'
import { FAILURES } from '../engines/mealPhoto'
import { Choices, Field, toggle } from './form'
import { RecipeList } from './RecipeList'
import { Card, Screen } from './Screen'
import { Stepper } from './Stepper'

const options = <T extends string>(labels: Record<T, string>) => Object.entries(labels) as [T, string][]

function PlateForm({ photo, onDone }: { photo?: string; onDone: (log: MealLog) => void }) {
  const [plate, setPlate] = useState<Plate>(DEFAULT_PLATE)
  const log = plateLog(plate)
  const amount = (label: string, key: 'protein' | 'starch' | 'vegetables') => (
    <>
      <h3>{label}</h3>
      <Choices<Amount> label={label} options={options(AMOUNTS)} selected={[plate[key]]} onToggle={(value) => setPlate({ ...plate, [key]: value })} />
    </>
  )
  return (
    <Card title="Ton assiette">
      {photo && <img className="meal-photo" src={photo} alt="Ton repas" />}
      <h3>Taille</h3>
      <Choices<Size> label="Taille" options={options(SIZES)} selected={[plate.size]} onToggle={(size) => setPlate({ ...plate, size })} />
      {amount('Viande, poisson, œufs, laitage', 'protein')}
      {amount('Pâtes, riz, pain, céréales', 'starch')}
      {amount('Légumes', 'vegetables')}
      <h3>En plus</h3>
      <Choices<Extra> label="En plus" options={options(EXTRAS)} selected={plate.extras} onToggle={(extra) => setPlate({ ...plate, extras: toggle(plate.extras, extra) })} />
      <p className="facts" role="status"><span>≈ {log.calories} kcal</span><span>{log.protein} g prot.</span></p>
      <button type="button" className="primary" disabled={log.calories === 0} onClick={() => onDone(photo ? { ...log, label: 'Repas en photo' } : log)}>Noter ce repas</button>
      {photo && <p className="hint">La photo reste sur ton téléphone, {PHOTO_DAYS} jours au plus. Tu pourras la faire analyser quand ta clé Claude sera dans Profil.</p>}
    </Card>
  )
}

function PhotoForm({ slot, photo, apiKey, onDone, onManual }: {
  slot: Slot
  photo: string
  apiKey: string
  onDone: (log: MealLog) => void
  onManual: () => void
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const running = useRef<AbortController>(null)
  // Quitter l'écran arrête l'analyse.
  useEffect(() => () => running.current?.abort(), [])

  const analyse = async () => {
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    setMessage('Claude regarde ton assiette…')
    const outcome = await analysePhoto(apiKey, photo, SLOTS[slot], note, controller.signal).catch(() => ({ failure: 'reseau' as const }))
    if (controller.signal.aborted) return
    setBusy(false)
    if ('log' in outcome) onDone(outcome.log)
    else setMessage(FAILURES[outcome.failure])
  }

  return (
    <Card title="Ta photo">
      <img className="meal-photo" src={photo} alt="Repas à analyser" />
      <Field label="Une précision ? (facultatif)" placeholder="sauce au yaourt, moitié mangée…" maxLength={200} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} />
      {message && <p role="status">{message}</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void analyse()}>Analyser avec Claude</button>
      <p className="hint">La photo part chez Anthropic seulement quand tu touches ce bouton. Une fois le repas noté, FitCoach l’efface.</p>
      <button type="button" className="link" onClick={onManual}>Estimer à la main</button>
    </Card>
  )
}

/** Dernière étape : on ajuste si besoin, puis on enregistre. */
function Review({ draft, onSave }: { draft: MealLog; onSave: (log: MealLog) => void }) {
  const [calories, setCalories] = useState<number | undefined>(draft.calories)
  const [protein, setProtein] = useState<number | undefined>(draft.protein)
  const [vegetables, setVegetables] = useState(draft.vegetables)
  return (
    <Card title={draft.label}>
      <p>Un ordre de grandeur suffit. Ajuste si ça te paraît faux.</p>
      <Stepper label="Calories (kcal)" value={calories} step={50} onChange={setCalories} />
      <Stepper label="Protéines (g)" value={protein} step={5} onChange={setProtein} />
      <div className="habits">
        <div className="shop">
          <label>
            <input type="checkbox" checked={vegetables} onChange={() => setVegetables(!vegetables)} />
            <span>Une vraie part de légumes</span>
          </label>
        </div>
      </div>
      <button
        type="button"
        className="primary"
        disabled={calories === undefined || protein === undefined}
        onClick={() => onSave({ ...draft, calories: Math.round(calories!), protein: Math.round(protein!), vegetables })}
      >
        Enregistrer
      </button>
    </Card>
  )
}

type Step =
  | { name: 'choix' | 'recettes' }
  | { name: 'assiette'; photo?: string }
  | { name: 'photo'; photo: string }
  /** `photo` : à garder avec le repas ; absente une fois analysée. */
  | { name: 'bilan'; draft: MealLog; photo?: string }

export function MealLogger({ slot, current, photo, planned, excluded, backLabel, onSave, onClose }: {
  slot: Slot
  current?: MealLog
  /** Photo gardée avec ce repas, pas encore analysée. */
  photo?: string
  /** Dîner prévu au menu ce jour-là. */
  planned?: MealLog
  excluded: string[]
  backLabel: string
  onSave: (log: MealLog | null, options: { planned?: boolean; photo?: string }) => void
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>({ name: 'choix' })
  const apiKey = readKey()
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [step.name])
  const [message, setMessage] = useState('')
  const review = (draft: MealLog, kept?: string) => setStep({ name: 'bilan', draft, photo: kept })
  const save = (log: MealLog | null, options: { planned?: boolean; photo?: string } = {}) => {
    onSave(log, options)
    onClose()
  }
  const choosePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setMessage('')
    try {
      const chosen = await shrinkPhoto(file)
      setStep(apiKey ? { name: 'photo', photo: chosen } : { name: 'assiette', photo: chosen })
    } catch {
      input.value = ''
      setMessage('Impossible de lire cette photo. Essaie avec une autre.')
    }
  }

  const first = step.name === 'choix'
  return (
    <>
      <button type="button" className="back" onClick={() => (first ? onClose() : setStep({ name: 'choix' }))}>‹ {first ? backLabel : SLOTS[slot]}</button>
      <Screen title={step.name === 'recettes' ? 'Quelle recette ?' : SLOTS[slot]}>
        {step.name === 'recettes' && (
          <RecipeList
            excluded={excluded}
            initial={slot === 'diner' ? 'dejeuner' : slot}
            onOpen={(recipe) => review(recipeLog(recipe, MEAL_DATA.ingredients))}
          />
        )}
        {step.name === 'assiette' && <PlateForm photo={step.photo} onDone={(log) => save(log, { photo: step.photo })} />}
        {step.name === 'photo' && apiKey && (
          <PhotoForm slot={slot} photo={step.photo} apiKey={apiKey} onDone={(log) => review(log)} onManual={() => setStep({ name: 'assiette', photo: step.photo })} />
        )}
        {step.name === 'bilan' && <Review draft={step.draft} onSave={(log) => save(log, { photo: step.photo })} />}
        {first && (
          <>
            {current && (
              <Card title="Déjà noté" className="rested">
                {photo && <img className="meal-photo" src={photo} alt="Ton repas" />}
                <p>{current.label}</p>
                <p className="facts"><span>≈ {current.calories} kcal</span><span>{current.protein} g prot.</span></p>
                {photo && apiKey && (
                  <button type="button" className="primary spaced" onClick={() => setStep({ name: 'photo', photo })}>Faire analyser la photo</button>
                )}
                <div className="split even">
                  <button type="button" className="secondary" onClick={() => review(current, photo)}>Ajuster</button>
                  <button type="button" className="secondary" onClick={() => save(null)}>Effacer</button>
                </div>
              </Card>
            )}
            <Card title={current ? 'Noter autre chose' : 'Qu’as-tu mangé ?'}>
              {planned && !current && (
                <button type="button" className="row" onClick={() => save(planned, { planned: true })}>
                  {planned.label}
                  <small>Le dîner prévu · {planned.calories} kcal</small>
                </button>
              )}
              <label className={photo && apiKey ? 'secondary file' : 'primary file'}>
                {photo ? 'Changer la photo' : 'Ajouter une photo'}
                <input type="file" accept="image/*" onChange={(event) => void choosePhoto(event)} />
              </label>
              {message && <p role="status">{message}</p>}
              <button type="button" className="secondary" onClick={() => setStep({ name: 'recettes' })}>Une recette de l’app</button>
              <button type="button" className="secondary" onClick={() => setStep({ name: 'assiette' })}>Estimer à la main</button>
              {!apiKey && <p className="hint">Sans clé Claude, ta photo est gardée avec le repas et tu estimes toi-même, en quelques touches.</p>}
            </Card>
          </>
        )}
      </Screen>
    </>
  )
}
