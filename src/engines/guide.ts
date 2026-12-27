import type { Exercise } from './exercises'
import { formatKg, type Target } from './progression'
import { isAssisted, usesWeight, weightStep, type SetLog } from './workout'

// Consignes pas à pas de la séance : ce qu'il faut faire, sans rien laisser à deviner.

const BAR_KG = 20
/** Aide ajoutée pour s'échauffer sur une machine assistée. */
const WARMUP_EXTRA_HELP_KG = 15

/** « Règle la charge sur 20 kg », selon le matériel. */
export function loadInstruction(exercise: Exercise, weightKg: number): string {
  if (isAssisted(exercise.id)) return `Règle l’aide sur ${formatKg(weightKg)}`
  if (exercise.equipment === 'halteres') {
    return exercise.singleDumbbell ? `Prends un haltère de ${formatKg(weightKg)}` : `Prends deux haltères de ${formatKg(weightKg)} chacun`
  }
  if (exercise.equipment === 'barre') {
    return weightKg <= BAR_KG
      ? `Prends la barre à vide (${formatKg(BAR_KG)})`
      : `Mets ${formatKg((weightKg - BAR_KG) / 2)} de chaque côté de la barre (${formatKg(weightKg)} avec la barre)`
  }
  return `Règle la charge sur ${formatKg(weightKg)}`
}

/** « 10 répétitions de chaque côté », « 20 secondes ». */
export function repsInstruction(exercise: Exercise, reps: number): string {
  const unit = exercise.measure === 'time' ? 'seconde' : 'répétition'
  return `${reps} ${unit}${reps > 1 ? 's' : ''}${exercise.perSide ? ' de chaque côté' : ''}`
}

/** Consigne complète de la prochaine série. */
export function setInstruction(exercise: Exercise, set: { weightKg?: number; reps: number }): string {
  const effort = repsInstruction(exercise, set.reps)
  if (exercise.measure === 'time') return `Touche « Chronométrer » et tiens ${effort}.`
  return set.weightKg === undefined ? `Fais ${effort}.` : `${loadInstruction(exercise, set.weightKg)} et fais ${effort}.`
}

/** Pourquoi la charge change, ou non, après une série de calibrage. */
export function calibrationReason(exercise: Exercise, set: SetLog, nextKg: number, minReps: number): string {
  const change = (nextKg - (set.weightKg ?? 0)) * (isAssisted(exercise.id) ? -1 : 1)
  if (change > 0) return 'Trop facile : on monte.'
  if (change < 0) return 'Trop lourd pour l’instant : on baisse.'
  if (set.reps < minReps) return 'Garde cette charge et fais ce que tu peux proprement.'
  return set.feeling === 'dur' ? 'C’est ta limite du moment : garde cette charge.' : 'Bonne charge : garde-la.'
}

/** Dernière étape de l'échauffement, sur le premier exercice de la séance. */
export function warmupInstruction(exercise: Exercise, target: Target, firstTime: boolean): string {
  if (firstTime || target.weightKg === undefined) return 'La première série sera légère : elle finit de t’échauffer.'
  const step = weightStep(exercise)
  const half = Math.max(step, Math.round(target.weightKg / 2 / step) * step)
  const weightKg = isAssisted(exercise.id)
    ? target.weightKg + WARMUP_EXTRA_HELP_KG
    : exercise.equipment === 'barre' ? Math.max(BAR_KG, half) : half
  return `${loadInstruction(exercise, weightKg)} et fais 10 répétitions tranquilles, sans les noter.`
}

export const hasSettings = (exercise: Exercise) =>
  usesWeight(exercise) && (exercise.equipment === 'machine' || exercise.equipment === 'poulie')
