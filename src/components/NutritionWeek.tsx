import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../db/db'
import { loadMealDays } from '../db/menu'
import { addDays, formatDate, weekday } from '../engines/dates'
import { nutritionReportDue, weekNutrition, type Verdict, type WeekNutrition } from '../engines/foodLog'
import { HABIT_IDS, HABITS } from '../engines/mealDay'
import { mondayOf, type Target } from '../engines/menu'
import { Card } from './Screen'

const VERDICTS: Record<Verdict, string> = {
  dessous: 'en dessous de ton repère',
  cible: 'proche de ton repère ✓',
  dessus: 'au-dessus de ton repère',
}

const useWeekNutrition = (needs: Target | undefined, start: string | null, today: string) =>
  useLiveQuery(
    async () => (needs && start ? weekNutrition(await loadMealDays(db, start, addDays(start, 6)), needs, start, today) : undefined),
    [needs?.calories, needs?.protein, start, today],
  )

function Report({ week, needs }: { week: WeekNutrition; needs: Target }) {
  const { typical, vegetables } = week
  const missing = week.expected - week.logged
  return (
    <>
      <p className="target">{week.highlight}</p>
      {typical && (
        <>
          <h3>Ta journée type</h3>
          <div className="needs">
            <div><strong>≈ {typical.calories}</strong>kcal, {VERDICTS[typical.caloriesVerdict]}</div>
            <div><strong>≈ {typical.protein} g</strong>de protéines, {typical.proteinReached ? 'objectif atteint ✓' : `repère : ${needs.protein} g`}</div>
          </div>
        </>
      )}
      <ul>
        {week.logged > 0 && (
          <li>
            Déjeuners et dîners notés : {week.logged} sur {week.expected}
            {missing > 0 && (missing > 1 ? `. Les ${missing} autres ne faussent pas la moyenne` : '. L’autre ne fausse pas la moyenne')}
          </li>
        )}
        {week.breakfasts > 0 && <li>Petit-déjeuner : {week.breakfasts} jour{week.breakfasts > 1 && 's'}</li>}
        {vegetables.meals > 0 && <li>Légumes : {vegetables.meals} déjeuners et dîners sur {vegetables.logged} notés</li>}
        {HABIT_IDS.filter((id) => week.habits[id] > 0).map((id) => <li key={id}>{HABITS[id]} : {week.habits[id]} jour{week.habits[id] > 1 && 's'} sur 7</li>)}
      </ul>
      {week.started && <p className="hint">Des estimations, à 20 ou 30 % près. La tendance compte plus que le chiffre.</p>}
    </>
  )
}

/** Bilan complet, semaine par semaine. */
export function NutritionWeekView({ needs, today }: { needs: Target; today: string }) {
  const current = mondayOf(today)
  const [start, setStart] = useState(() => nutritionReportDue(today, weekday(today)) ?? current)
  const week = useWeekNutrition(needs, start, today)
  return (
    <>
      <div className="split even">
        <button type="button" className="secondary" onClick={() => setStart(addDays(start, -7))}>‹ Avant</button>
        <button type="button" className="secondary" disabled={start >= current} onClick={() => setStart(addDays(start, 7))}>Après ›</button>
      </div>
      {week && (
        <Card title={start === current ? 'Cette semaine' : `Semaine du ${formatDate(start)}`} icon="coffre">
          <Report week={week} needs={needs} />
        </Card>
      )}
    </>
  )
}

/** Le dimanche et le lundi, si au moins un repas est noté. */
export function NutritionDueCard({ needs, today }: { needs: Target | undefined; today: string }) {
  const start = nutritionReportDue(today, weekday(today))
  const week = useWeekNutrition(needs, start, today)
  if (!start || !needs || !week?.started) return null
  return (
    <Card title="Ta semaine à table" icon="repas">
      <p className="date">Semaine du {formatDate(start)}</p>
      <Report week={week} needs={needs} />
    </Card>
  )
}
