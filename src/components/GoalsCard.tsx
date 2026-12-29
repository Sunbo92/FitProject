import type { ReactNode } from 'react'
import { MIN_CALORIES } from '../engines/menu'
import { HABIT_IDS, HABITS, type HabitId } from '../engines/mealDay'
import type { Needs } from '../engines/nutrition'
import type { Goal } from '../engines/profile'
import { Card } from './Screen'

const GOAL_NOTES: Record<Goal, string> = {
  perte: 'On vise 15 % de moins pour perdre du gras, avec des protéines hautes pour garder le muscle.',
  forme: 'On reste à ce niveau pour te remettre en forme.',
  muscle: 'On vise 10 % de plus pour construire du muscle.',
}

/** Repères et habitudes du jour. `onToggle` absent : jour à venir, rien à cocher. */
export function GoalsCard({ title, needs, goal, habits, onToggle, children }: {
  title: string
  needs: Needs & { note?: string }
  goal: Goal
  habits: HabitId[]
  onToggle?: (habit: HabitId) => void
  children?: ReactNode
}) {
  return (
    <Card title={title}>
      <div className="needs">
        <div><strong>{needs.calories}</strong>kcal environ</div>
        <div><strong>{needs.protein} g</strong>de protéines</div>
      </div>
      <div className="habits">
        {HABIT_IDS.map((id) => (
          <div key={id} className="shop">
            <label>
              <input type="checkbox" checked={habits.includes(id)} disabled={!onToggle} onChange={() => onToggle?.(id)} />
              <span>{HABITS[id]}</span>
            </label>
          </div>
        ))}
      </div>
      {habits.length === HABIT_IDS.length && <p className="victory">Journée au top !</p>}
      {children}
      <details>
        <summary>D’où viennent ces chiffres ?</summary>
        <p>
          Au repos tu brûles environ {needs.basal} kcal, {needs.maintenance} avec ton activité. {GOAL_NOTES[goal]}
        </p>
        {needs.note && <p>{needs.note}</p>}
        {needs.calories < MIN_CALORIES && (
          <p>Tes dîners sont calculés sur {MIN_CALORIES} kcal par jour minimum : en dessous, demande un avis médical.</p>
        )}
        <p>Rien à compter : ce sont des repères, pas un avis médical.</p>
      </details>
    </Card>
  )
}
