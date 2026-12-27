import { useLayoutEffect, useState } from 'react'
import { Choices, Field, Question, toggle } from '../components/form'
import { XpBar } from '../components/game'
import { Screen } from '../components/Screen'
import { db } from '../db/db'
import { PROFILE_ID, saveProfile } from '../db/program'
import { toIsoDate, WEEKDAYS } from '../engines/dates'
import { CONSTRAINTS, EQUIPMENT, type Constraint, type Equipment } from '../engines/exercises'
import { canTrainWith, checkBody, GOALS, GYM_EQUIPMENT, sameTraining, SESSION_MINUTES, SEXES, type Goal, type Profile, type Sex } from '../engines/profile'
import { lacksRest } from '../engines/program'

const STEPS = ['Toi', 'Ton objectif', 'Tes séances', 'Ta salle', 'Ton corps', 'Tes repas']
const FOODS = ['Poisson', 'Fruits de mer', 'Porc', 'Viande rouge', 'Volaille', 'Œufs', 'Produits laitiers', 'Gluten', 'Fruits à coque', 'Champignons', 'Vinaigrette']

const entries = <K extends string>(labels: Record<K, string>) => Object.entries(labels) as [K, string][]
/** Accepte la virgule du clavier français ; NaN si vide ou illisible. */
const toNumber = (text: string) => (text.trim() ? Number(text.replace(',', '.')) : NaN)
const toText = (value?: number) => (value === undefined ? '' : String(value).replace('.', ','))

interface Props {
  /** Réponses actuelles, pour les modifier. */
  profile?: Profile
  onSaved: () => void
  onCancel: () => void
}

export function Questionnaire({ profile, onSaved, onCancel }: Props) {
  const today = toIsoDate(new Date())
  const [step, setStep] = useState(0)
  const [showErrors, setShowErrors] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  const [sex, setSex] = useState<Sex | undefined>(profile?.sex)
  const [birthYear, setBirthYear] = useState(toText(profile?.birthYear))
  const [heightCm, setHeightCm] = useState(toText(profile?.heightCm))
  const [weightKg, setWeightKg] = useState(toText(profile?.weightKg))
  const [goal, setGoal] = useState<Goal | undefined>(profile?.goal)
  const [why, setWhy] = useState(profile?.why ?? '')
  const [target, setTarget] = useState(profile?.target ?? '')
  const [trainingDays, setTrainingDays] = useState(profile?.trainingDays ?? [0, 2, 4])
  const [sessionMinutes, setSessionMinutes] = useState(profile?.sessionMinutes ?? 60)
  const [startDate, setStartDate] = useState(profile ? '' : today)
  const [equipment, setEquipment] = useState<Equipment[]>(profile?.equipment ?? [...GYM_EQUIPMENT])
  const [constraints, setConstraints] = useState<Constraint[]>(profile?.constraints ?? [])
  const [servings, setServings] = useState(profile?.food.servings ?? 2)
  const [excluded, setExcluded] = useState(profile?.food.excluded ?? [])

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [step])

  const body = { birthYear: toNumber(birthYear), heightCm: toNumber(heightCm), weightKg: toNumber(weightKg) }
  const bodyErrors = checkBody(body, new Date().getFullYear())
  const daysOk = trainingDays.length >= 2 && trainingDays.length <= 4
  const startOk = startDate ? startDate >= today : Boolean(profile)
  const valid = [
    sex !== undefined && Object.keys(bodyErrors).length === 0,
    goal !== undefined,
    daysOk && startOk,
    canTrainWith(equipment),
    true,
    true,
  ][step]
  const isLast = step === STEPS.length - 1
  const training = { goal: goal ?? 'forme', trainingDays, sessionMinutes, equipment, constraints }
  const replacesProgram = profile && (startDate !== '' || !sameTraining(profile, training))

  async function next() {
    if (!valid) return setShowErrors(true)
    setShowErrors(false)
    if (!isLast) return setStep(step + 1)
    setSaving(true)
    try {
      await saveProfile(
        db,
        { ...training, ...body, id: PROFILE_ID, sex: sex!, why: why.trim(), target: target.trim(), food: { servings, excluded } },
        today,
        startDate || undefined,
      )
      onSaved()
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }

  return (
    <Screen title={STEPS[step]}>
      <XpBar value={step + 1} max={STEPS.length} label="étapes" />

      {step === 0 && (
        <>
          <Question title="Sexe" hint="Il sert uniquement au calcul de tes besoins en calories.">
            <Choices label="Sexe" options={entries(SEXES)} selected={sex ? [sex] : []} onToggle={setSex} />
            {showErrors && !sex && <p className="warning">Choisis une réponse.</p>}
          </Question>
          <Field label="Année de naissance" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} error={showErrors ? bodyErrors.birthYear : undefined} />
          <Field label="Taille" unit="cm" inputMode="decimal" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} error={showErrors ? bodyErrors.heightCm : undefined} />
          <Field label="Poids" unit="kg" inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} error={showErrors ? bodyErrors.weightKg : undefined} />
          <p>Tes réponses restent sur ce téléphone.</p>
        </>
      )}

      {step === 1 && (
        <>
          <Question title="Qu’est-ce que tu vises ?">
            <Choices label="Objectif" options={entries(GOALS)} selected={goal ? [goal] : []} onToggle={setGoal} />
            {showErrors && !goal && <p className="warning">Choisis un objectif.</p>}
          </Question>
          <Field label="Pourquoi t’y mettre maintenant ?" placeholder="Facultatif" value={why} onChange={(e) => setWhy(e.target.value)} />
          <Field label="Ton objectif chiffré dans 12 semaines" placeholder="Ex. 24 séances faites" value={target} onChange={(e) => setTarget(e.target.value)} />
          <p>Je te les rappellerai les jours sans envie.</p>
        </>
      )}

      {step === 2 && (
        <>
          <Question title="Quels jours ?" hint="Choisis 2 à 4 jours. Tu pourras les changer quand tu veux.">
            <Choices label="Jours de séance" options={WEEKDAYS.map((day, index) => [index, day] as const)} selected={trainingDays} onToggle={(day) => setTrainingDays(toggle(trainingDays, day).sort())} />
            {!daysOk && <p className="warning">Il faut entre 2 et 4 jours.</p>}
            {daysOk && lacksRest(trainingDays) && (
              <p className="warning">Deux séances se suivent. Un jour de repos entre les deux t’aidera à récupérer.</p>
            )}
          </Question>
          <Question title="Combien de temps par séance ?">
            <Choices label="Durée" options={SESSION_MINUTES.map((minutes) => [minutes, `${minutes} min`] as const)} selected={[sessionMinutes]} onToggle={setSessionMinutes} />
          </Question>
          <Field
            label={profile ? 'Nouvelle date de début (vide : inchangée)' : 'Commencer à partir du'}
            type="date"
            min={today}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            error={startOk ? undefined : 'Choisis aujourd’hui ou une date à venir'}
          />
        </>
      )}

      {step === 3 && (
        <Question title="Qu’y a-t-il dans ta salle ?" hint="Une salle classique a tout. En cas de doute, laisse coché : chaque exercice a un remplaçant.">
          <Choices label="Matériel" options={GYM_EQUIPMENT.map((item) => [item, EQUIPMENT[item]] as const)} selected={equipment} onToggle={(item) => setEquipment(toggle(equipment, item))} />
          {!canTrainWith(equipment) && <p className="warning">Garde au moins les machines, la poulie ou les haltères : sans eux, impossible de travailler le dos.</p>}
        </Question>
      )}

      {step === 4 && (
        <Question title="Une zone sensible ?" hint="J’écarte les exercices déconseillés pour cette zone. Ne coche rien si tout va bien.">
          <Choices label="Zones sensibles" options={entries(CONSTRAINTS).map(([id, name]) => [id, name[0].toUpperCase() + name.slice(1)] as const)} selected={constraints} onToggle={(zone) => setConstraints(toggle(constraints, zone))} />
          <p>Avant de débuter, demande l’avis d’un médecin. En cas de douleur pendant un exercice, arrête-toi.</p>
        </Question>
      )}

      {step === 5 && (
        <>
          <Question title="Tu cuisines pour combien ?">
            <Choices label="Nombre de personnes" options={[1, 2, 3, 4, 5, 6].map((count) => [count, String(count)] as const)} selected={[servings]} onToggle={setServings} />
          </Question>
          <Question title="Qu’est-ce que tu ne manges pas ?">
            <Choices label="Aliments exclus" options={FOODS.map((food) => [food, food] as const)} selected={excluded} onToggle={(food) => setExcluded(toggle(excluded, food))} />
          </Question>
          {replacesProgram && <p className="warning">Tes séances à venir seront remplacées par un nouveau programme. Celles déjà faites sont gardées.</p>}
          {failed && <p className="warning" role="alert">L’enregistrement a échoué. Réessaie.</p>}
        </>
      )}

      <div className="dock split">
        <button type="button" className="secondary" onClick={() => (step === 0 ? onCancel() : setStep(step - 1))}>
          {step === 0 ? 'Plus tard' : 'Retour'}
        </button>
        <button type="button" className="primary" disabled={saving} onClick={() => void next()}>
          {!isLast ? 'Continuer' : profile ? 'Enregistrer' : 'Créer mon programme'}
        </button>
      </div>
    </Screen>
  )
}
