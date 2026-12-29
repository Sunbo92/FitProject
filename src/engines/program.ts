import { addDays, weekday } from './dates'
import type { Constraint, Exercise, MuscleGroup } from './exercises'
import type { Goal, TrainingSettings } from './profile'

// Moteur de programme : mêmes réponses, même programme. Aucun hasard, aucun accès à la base.

export const PROGRAM_WEEKS = 8
/** Blocs de 4 semaines : la dernière est allégée. */
export const BLOCK_WEEKS = 4
/** Nombre de séances faites avant de proposer les poids libres (8 semaines à 2 séances). */
const GUIDED_SESSIONS = 16
export const WARMUP_MINUTES = 5
export const SECONDS_PER_SET = 40
/** Trouver la machine, la régler, lire la consigne. */
const SETUP_SECONDS = 90
const MIN_EXERCISES = 4
const MAX_EXERCISES = 6
const MAX_CARDIO_MINUTES = 15

export interface ProgramExercise {
  exerciseId: string
  /** Rôle dans la séance, voir SLOTS. */
  slot: SlotId
  sets: number
  /** Fourchette de répétitions, ou de secondes si l'exercice se mesure en durée. */
  range: [number, number]
  restSeconds: number
  /** Exercice prévu à l'origine, écarté à cause d'une zone sensible. */
  replaces?: { exerciseId: string; constraints: Constraint[] }
}

export interface SessionTemplate {
  key: string
  name: string
  exercises: ProgramExercise[]
  /** Cardio de fin de séance ; absent si la salle n'a pas d'appareil ou si le temps manque. */
  cardio?: { exerciseId: string; minutes: number }
  estimatedMinutes: number
}

export interface Program {
  startDate: string
  weeks: number
  /** Machines guidées en priorité, pour apprendre les gestes. */
  guided: boolean
  /** Séances types, à enchaîner dans l'ordre puis en boucle. Les réglages de `tuning` y sont déjà appliqués. */
  templates: SessionTemplate[]
  /** Retouches faites depuis la création, dans l'ordre : rejouées quand le programme est recalculé. */
  tuning?: Tuning[]
}

/** Retouche des séances types : une série de plus ou de moins pour un groupe, ou un exercice remplacé (`engines/volume`). */
export type Tuning = { type: 'sets'; group: MuscleGroup; delta: 1 | -1 } | { type: 'swap'; from: string; to: string }

export interface CalendarEntry {
  date: string
  status: 'planned'
  templateKey: string
  /** Semaine du programme, à partir de 1. */
  week: number
}

/** Séance de calibrage : trouver les charges de ces exercices, sans séries de travail. */
export interface CalibrationPart {
  exerciseIds: string[]
  /** Rang de cette séance, à partir de 1. */
  part: number
  parts: number
}

export const CALIBRATION_KEY = 'calibrage'
const MAX_CALIBRATION_SESSIONS = 2
/** Installer la machine, deux ou trois séries d'essai et leurs repos. */
const CALIBRATION_MINUTES = 4.5

export const calibrationMinutes = (exercises: number) => Math.ceil((WARMUP_MINUTES + exercises * CALIBRATION_MINUTES) / 5) * 5

/**
 * Répartit les exercices à calibrer en une ou deux séances, selon la durée choisie.
 * S'il en reste, leur charge se trouve pendant les séances normales.
 */
export function calibrationParts(exerciseIds: string[], sessionMinutes: number): CalibrationPart[] {
  const room = Math.max(1, Math.floor((sessionMinutes - WARMUP_MINUTES) / CALIBRATION_MINUTES))
  const parts = Math.min(MAX_CALIBRATION_SESSIONS, Math.ceil(exerciseIds.length / room))
  const size = Math.min(room, Math.ceil(exerciseIds.length / parts))
  return Array.from({ length: parts }, (_, i) => ({ exerciseIds: exerciseIds.slice(i * size, (i + 1) * size), part: i + 1, parts }))
}

/** Nom, durée et contenu à afficher pour une séance prévue, calibrage compris. */
export function describeSession(
  program: Program,
  { templateKey, calibration }: { templateKey: string; calibration?: CalibrationPart },
): { name: string; exercises: number; minutes: number; template?: SessionTemplate } {
  if (calibration) {
    const { exerciseIds, part, parts } = calibration
    return {
      name: parts > 1 ? `Calibrage ${part} sur ${parts}` : 'Calibrage',
      exercises: exerciseIds.length,
      minutes: calibrationMinutes(exerciseIds.length),
    }
  }
  const template = program.templates.find(({ key }) => key === templateKey)
  return { name: template?.name ?? 'Séance', exercises: template?.exercises.length ?? 0, minutes: template?.estimatedMinutes ?? 60, template }
}

interface Slot {
  why: string
  /** Du plus guidé au plus libre. */
  candidates: string[]
  /** Passent en tête une fois les gestes appris. */
  free?: string[]
}

const SLOTS = {
  cuisses: {
    why: 'Les cuisses sont tes plus gros muscles : c’est ce qui dépense le plus d’énergie.',
    candidates: ['presse-cuisses', 'goblet-squat', 'hack-squat', 'fentes-halteres', 'step-up', 'hip-thrust-machine', 'pont-fessier'],
    free: ['goblet-squat'],
  },
  fessiers: {
    why: 'Des fessiers solides protègent ton dos et tes genoux.',
    candidates: ['hip-thrust-machine', 'pont-fessier'],
    free: ['fentes-halteres'],
  },
  quadriceps: {
    why: 'Il complète le travail des cuisses.',
    candidates: ['leg-extension', 'step-up', 'goblet-squat', 'abducteurs'],
  },
  ischios: {
    why: 'L’arrière des cuisses équilibre l’avant et stabilise les genoux.',
    candidates: ['leg-curl-assis', 'leg-curl-allonge', 'sdt-roumain-halteres'],
    free: ['sdt-roumain-halteres'],
  },
  hanches: {
    why: 'Les côtés des hanches stabilisent le bassin quand tu marches ou montes un escalier.',
    candidates: ['abducteurs', 'adducteurs'],
  },
  mollets: {
    why: 'Des mollets toniques aident les chevilles à chaque pas.',
    candidates: ['mollets-presse', 'mollets-debout'],
  },
  pectoraux: {
    why: 'Le mouvement de base pour pousser : pectoraux, épaules et triceps ensemble.',
    candidates: ['chest-press', 'pompes-inclinees'],
  },
  'haut-pectoraux': {
    why: 'Un angle différent pour les pectoraux, sans répéter la même séance.',
    candidates: ['chest-press', 'pompes-inclinees'],
    free: ['ecarte-poulie'],
  },
  epaules: {
    why: 'Pousser vers le haut renforce les épaules, utiles pour porter et ranger en hauteur.',
    candidates: ['shoulder-press-machine', 'chest-press', 'pompes-inclinees'],
  },
  'cote-epaules': {
    why: 'Il cible le côté des épaules, peu sollicité par les autres exercices.',
    candidates: ['elevations-laterales-machine', 'elevations-laterales', 'rotation-externe-poulie'],
  },
  posture: {
    why: 'L’arrière des épaules corrige la posture de quelqu’un souvent assis.',
    candidates: ['reverse-pec-deck', 'face-pull', 'rowing-banc-incline'],
    free: ['face-pull'],
  },
  'dos-horizontal': {
    why: 'Tirer vers soi muscle le milieu du dos et redresse la posture.',
    candidates: ['rowing-machine', 'tirage-horizontal', 'rowing-haltere', 'rowing-banc-incline'],
    free: ['rowing-haltere'],
  },
  'dos-vertical': {
    why: 'Tirer de haut en bas élargit le dos et fait aussi travailler les biceps.',
    candidates: ['tirage-vertical', 'traction-assistee', 'tirage-vertical-serre', 'rowing-machine', 'rowing-haltere', 'rowing-banc-incline'],
  },
  biceps: {
    why: 'Des biceps plus forts t’aident dans tous les exercices de tirage.',
    candidates: ['curl-machine', 'curl-poulie', 'curl-halteres'],
    free: ['curl-halteres'],
  },
  triceps: {
    why: 'Des triceps plus forts t’aident dans tous les exercices de poussée.',
    candidates: ['triceps-poulie', 'triceps-machine', 'triceps-nuque'],
  },
  gainage: {
    why: 'Un tronc solide protège le dos dans tous les autres exercices.',
    candidates: ['planche', 'dead-bug'],
  },
  'gainage-controle': {
    why: 'Il apprend à garder le bassin stable pendant que bras et jambes bougent.',
    candidates: ['dead-bug', 'bird-dog'],
    free: ['pallof-press'],
  },
  complement: {
    why: 'Il complète la séance avec le matériel disponible.',
    candidates: ['bird-dog', 'dead-bug', 'planche', 'pallof-press', 'curl-halteres', 'curl-poulie', 'curl-machine', 'pont-fessier'],
  },
} satisfies Record<string, Slot>

export type SlotId = keyof typeof SLOTS

export function slotReason(slot: SlotId): string {
  return SLOTS[slot].why
}

interface Blueprint {
  key: string
  name: string
  /** Par ordre d'importance : une séance courte garde les premiers. */
  slots: SlotId[]
}

const FULL_BODY: Blueprint[] = [
  { key: 'corps-a', name: 'Corps entier A', slots: ['cuisses', 'pectoraux', 'dos-horizontal', 'gainage', 'ischios', 'posture'] },
  { key: 'corps-b', name: 'Corps entier B', slots: ['fessiers', 'dos-vertical', 'epaules', 'gainage-controle', 'quadriceps', 'triceps'] },
]

const UPPER_LOWER: Blueprint[] = [
  { key: 'haut-a', name: 'Haut du corps A', slots: ['pectoraux', 'dos-horizontal', 'cote-epaules', 'gainage', 'triceps', 'biceps'] },
  { key: 'bas-a', name: 'Bas du corps A', slots: ['cuisses', 'ischios', 'gainage-controle', 'hanches', 'mollets', 'fessiers'] },
  { key: 'haut-b', name: 'Haut du corps B', slots: ['dos-vertical', 'haut-pectoraux', 'posture', 'gainage-controle', 'epaules', 'biceps'] },
  { key: 'bas-b', name: 'Bas du corps B', slots: ['fessiers', 'quadriceps', 'gainage', 'ischios', 'cuisses', 'mollets'] },
]

const CORE_SLOTS: SlotId[] = ['gainage', 'gainage-controle', 'complement']

interface Dosage {
  compound: [number, number]
  isolation: [number, number]
  minCardio: number
}

const DOSAGE: Record<Goal, Dosage> = {
  perte: { compound: [8, 12], isolation: [10, 15], minCardio: 10 },
  forme: { compound: [10, 15], isolation: [12, 15], minCardio: 10 },
  muscle: { compound: [8, 12], isolation: [8, 12], minCardio: 5 },
}

/** Fourchette en secondes pour les exercices tenus. */
const HOLD_RANGE: [number, number] = [20, 40]

function exerciseSeconds({ sets, restSeconds }: ProgramExercise): number {
  return SETUP_SECONDS + sets * SECONDS_PER_SET + (sets - 1) * restSeconds
}

/** Durée estimée, échauffement et cardio compris. */
export function estimateMinutes(exercises: ProgramExercise[], cardioMinutes: number): number {
  const seconds = exercises.reduce((total, exercise) => total + exerciseSeconds(exercise), 0)
  return Math.round(WARMUP_MINUTES + seconds / 60 + cardioMinutes)
}

/** Faisable seul, avec le matériel de la salle. */
export const isAvailable = (exercise: Exercise, { equipment }: Pick<TrainingSettings, 'equipment'>) =>
  !exercise.spotter && (exercise.equipment === 'poids-du-corps' || equipment.includes(exercise.equipment))

/** Ce que le programme d'avant a appris, pour bâtir le suivant sans repartir de zéro (`engines/nextProgram`). */
export interface ProgramMemory {
  /** Séances types d'avant : un exercice garde sa place tant qu'il reste faisable. */
  templates: SessionTemplate[]
  /** Le nombre de séries d'avant est gardé (dosage par muscle) ; à éviter si la durée des séances change. */
  keepSets?: boolean
  /** À changer cette fois (stagnation, exercice évité) : repris seulement faute d'équivalent. */
  change?: ReadonlySet<string>
  /** Jamais proposés : exercices que la personne a remplacés ou évités. */
  avoid?: ReadonlySet<string>
  /** Durée estimée à ne pas dépasser, quand les séances réelles débordent de la durée prévue. */
  limitMinutes?: number
}

function buildTemplate(
  blueprint: Blueprint,
  settings: TrainingSettings,
  guided: boolean,
  library: Map<string, Exercise>,
  memory?: ProgramMemory,
): SessionTemplate {
  const dosage = DOSAGE[settings.goal]
  const used = new Set<string>()
  const limit = memory?.limitMinutes ?? settings.sessionMinutes
  const same = memory?.templates.find(({ key }) => key === blueprint.key)
  /** L'exercice qui tenait ce rôle : dans la même séance type, sinon dans une autre. */
  const before = (slotId: SlotId) =>
    [...(same ? [same] : []), ...(memory?.templates ?? [])].flatMap((t) => t.exercises).find((e) => e.slot === slotId && !used.has(e.exerciseId))

  /** Candidats d'un rôle, dans l'ordre : l'exercice d'avant s'il progresse, sinon ses équivalents les plus proches. */
  function candidates(slotId: SlotId, previous?: ProgramExercise): string[] {
    const slot: Slot = SLOTS[slotId]
    const base = [...(guided ? [] : (slot.free ?? [])), ...slot.candidates]
    const change = memory?.change
    let ids = base
    if (previous && library.has(previous.exerciseId)) {
      const old = library.get(previous.exerciseId)!
      // Même groupe musculaire d'abord, pour ne pas déséquilibrer la séance.
      ids = change?.has(old.id)
        ? [...base.filter((id) => library.get(id)!.group === old.group), ...old.substitutes.filter((id) => library.has(id)), ...base, old.id]
        : [old.id, ...base]
    }
    const allowed = [...new Set(ids)].filter((id) => !memory?.avoid?.has(id))
    return [...allowed.filter((id) => !change?.has(id)), ...allowed.filter((id) => change?.has(id))]
  }
  const blockedBy = (exercise: Exercise) => exercise.contraindications.filter((c) => settings.constraints.includes(c))
  const available = (exercise: Exercise) => isAvailable(exercise, settings)

  function pick(slotId: SlotId): ProgramExercise | null {
    const previous = memory && before(slotId)
    const ids = candidates(slotId, previous)
    let ruledOut: ProgramExercise['replaces']
    for (const id of ids) {
      const exercise = library.get(id)!
      if (used.has(id) || !available(exercise)) continue
      const constraints = blockedBy(exercise)
      if (constraints.length > 0) {
        ruledOut ??= { exerciseId: id, constraints }
        continue
      }
      used.add(id)
      return {
        exerciseId: id,
        slot: slotId,
        sets: previous && memory.keepSets ? previous.sets : settings.sessionMinutes === 30 ? 2 : 3,
        range: exercise.measure === 'time' ? HOLD_RANGE : exercise.compound ? dosage.compound : dosage.isolation,
        restSeconds: exercise.compound ? 120 : 90,
        ...(ruledOut && { replaces: ruledOut }),
      }
    }
    return null
  }

  const hasCardio = settings.equipment.includes('cardio')
  const minCardio = hasCardio ? Math.min(dosage.minCardio, settings.sessionMinutes === 60 ? 10 : 5) : 0
  const queue: SlotId[] = [...blueprint.slots, ...Array<SlotId>(MAX_EXERCISES).fill('complement')]
  const exercises: ProgramExercise[] = []
  for (const slotId of queue) {
    if (exercises.length === MAX_EXERCISES) break
    const next = pick(slotId)
    if (!next) continue
    const fits = estimateMinutes([...exercises, next], minCardio) <= limit
    if (!fits && exercises.length >= MIN_EXERCISES) break
    exercises.push(next)
  }
  // Les mouvements complets d'abord, tant qu'on est frais ; le gainage en dernier, car un tronc fatigué protège moins le dos.
  const rank = (exercise: ProgramExercise) =>
    CORE_SLOTS.includes(exercise.slot) ? 2 : library.get(exercise.exerciseId)!.compound ? 0 : 1
  const ordered = exercises.toSorted((a, b) => rank(a) - rank(b))

  const spare = limit - estimateMinutes(ordered, 0)
  const cardioMinutes = hasCardio ? Math.min(MAX_CARDIO_MINUTES, Math.floor(spare / 5) * 5) : 0
  // Marche inclinée et vélo n'ont aucune contre-indication dans la bibliothèque.
  const cardioId = blueprint.key.endsWith('a') ? 'marche-inclinee' : 'velo'
  return {
    key: blueprint.key,
    name: blueprint.name,
    exercises: ordered,
    ...(cardioMinutes > 0 && { cardio: { exerciseId: cardioId, minutes: cardioMinutes } }),
    estimatedMinutes: estimateMinutes(ordered, cardioMinutes),
  }
}

/** Cardio gardé au plus quand la séance est raccourcie. */
const shortCardio = (minutes: number) => (minutes <= 30 ? 5 : 10)

/**
 * Raccourcit une séance pour le temps disponible aujourd'hui. Les mouvements complets
 * sont gardés le plus longtemps possible : on retire d'abord les exercices d'isolation
 * (en partant de la fin), puis des séries, puis le cardio, puis les derniers exercices.
 */
export function fitSession(template: SessionTemplate, minutes: number, library: Map<string, Exercise>): SessionTemplate {
  if (template.estimatedMinutes <= minutes) return template
  const exercises = [...template.exercises]
  let cardio = Math.min(template.cardio?.minutes ?? 0, shortCardio(minutes))
  const over = () => estimateMinutes(exercises, cardio) > minutes

  for (let i = exercises.length - 1; i >= 0 && over() && exercises.length > 2; i--) {
    if (!library.get(exercises[i].exerciseId)!.compound) exercises.splice(i, 1)
  }
  for (let i = exercises.length - 1; i >= 0 && over(); i--) {
    exercises[i] = { ...exercises[i], sets: Math.min(exercises[i].sets, 2) }
  }
  if (over()) cardio = 0
  while (over() && exercises.length > 2) exercises.pop()

  const { cardio: planned, ...rest } = template
  return {
    ...rest,
    exercises,
    ...(planned && cardio > 0 && { cardio: { ...planned, minutes: cardio } }),
    estimatedMinutes: estimateMinutes(exercises, cardio),
  }
}

/** Corps entier jusqu'à 3 séances par semaine, haut/bas à partir de 4. */
export const isFullBody = (trainingDays: number[]) => trainingDays.length < 4

/**
 * Programme de 8 semaines : corps entier A/B jusqu'à 3 séances, haut/bas à partir de 4.
 * Avec `memory`, il part du programme d'avant au lieu de repartir de zéro.
 */
export function generateProgram(
  settings: TrainingSettings,
  library: Map<string, Exercise>,
  startDate: string,
  guided = true,
  memory?: ProgramMemory,
): Program {
  const blueprints = isFullBody(settings.trainingDays) ? FULL_BODY : UPPER_LOWER
  return {
    startDate,
    weeks: PROGRAM_WEEKS,
    guided,
    templates: blueprints.map((blueprint) => buildTemplate(blueprint, settings, guided, library, memory)),
  }
}

/** Vrai pour un programme créé avant que les exercices avec pareur soient écartés. */
export function needsSpotter(program: Program, library: Map<string, Exercise>): boolean {
  return program.templates.some((template) => template.exercises.some((e) => library.get(e.exerciseId)?.spotter))
}

export function isGuidedPhase(sessionsDone: number): boolean {
  return sessionsDone < GUIDED_SESSIONS
}

/** Dernière semaine d'un bloc : celle du boss. Allégée ou non, voir `weekRecovery` (`engines/recovery`). */
export const endsBlock = (week: number) => week % BLOCK_WEEKS === 0

/** Boss de fin de bloc : la dernière séance prévue de la semaine allégée, faite à charge normale. */
export function isBossSession(
  session: { week: number; date: string },
  pending: { week: number; date: string }[],
): boolean {
  return endsBlock(session.week) && !pending.some((other) => other.week === session.week && other.date > session.date)
}

/** Une séance par jour choisi à partir de la date de début, séances types en alternance. */
export function generateCalendar(program: Program, trainingDays: number[]): CalendarEntry[] {
  const entries: CalendarEntry[] = []
  const total = trainingDays.length * program.weeks
  for (let date = program.startDate; entries.length < total; date = addDays(date, 1)) {
    if (!trainingDays.includes(weekday(date))) continue
    entries.push({
      date,
      status: 'planned',
      templateKey: program.templates[entries.length % program.templates.length].key,
      week: Math.floor(entries.length / trainingDays.length) + 1,
    })
  }
  return entries
}

/** Vrai si deux séances corps entier se suivent sans jour de repos. */
export function lacksRest(trainingDays: number[]): boolean {
  return trainingDays.length <= 3 && trainingDays.some((day) => trainingDays.includes((day + 1) % 7))
}

export function describeSets(exercise: ProgramExercise, measure: Exercise['measure']): string {
  const [min, max] = exercise.range
  return `${exercise.sets} × ${min} à ${max} ${measure === 'time' ? 'secondes' : 'répétitions'}`
}

