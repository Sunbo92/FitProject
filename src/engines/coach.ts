import { addDays, daysBetween, weekday } from './dates'
import type { Exercise } from './exercises'
import { bossBeaten, type Game, type SessionReport } from './game'
import type { Goal, Tone } from './profile'
import { formatKg } from './progression'
import { formatNumber, weekStart, type BodyMeasures } from './tracking'
import { isAssisted, usesWeight } from './workout'

// Messages du coach et bilan de la semaine. Jamais de reproche après une absence.

type Measures = ({ date: string } & BodyMeasures)[]

const ABSENCE_DAYS = 7
const COMPARE_DAYS = 28
/** Écart de poids en dessous duquel on parle de palier. */
const PLATEAU_KG = 0.5
const PLATEAU_DAYS = 14

export interface CoachContext {
  today: string
  game: Game
  goal: Goal
  tone?: Tone
  why: string
  measures: Measures
  library: Map<string, Exercise>
  /** Prochaine séance à faire ; une séance manquée passe avant celles à venir. */
  next?: { date: string; name: string; deload: boolean; boss: boolean; calibration?: boolean }
}

export type MessageKind =
  | 'debut' | 'fait' | 'retour' | 'rattrapage' | 'boss' | 'allegee' | 'jour' | 'record' | 'veille' | 'semaine' | 'palier' | 'comparaison' | 'repos'

export interface CoachMessage { kind: MessageKind; text: string }

/** « Il y a 4 semaines, cette charge était ton maximum. » Null sans vrai progrès. */
export function selfComparison(reports: SessionReport[], library: Map<string, Exercise>, today: string): string | null {
  const limit = addDays(today, -COMPARE_DAYS)
  let top: { name: string; before: number; now: number } | null = null
  const loads = new Map<string, { before: number; now: number }>()
  for (const { session } of reports) {
    for (const { exerciseId, done } of session.exercises) {
      const exercise = library.get(exerciseId)
      if (!exercise || !usesWeight(exercise) || isAssisted(exerciseId) || done.length === 0) continue
      const best = Math.max(...done.map((s) => s.weightKg ?? 0))
      const known = loads.get(exerciseId) ?? { before: 0, now: 0 }
      if (session.date <= limit) known.before = Math.max(known.before, best)
      else known.now = Math.max(known.now, best)
      loads.set(exerciseId, known)
    }
  }
  for (const [id, { before, now }] of loads) {
    if (before > 0 && now > before && (!top || now / before > top.now / top.before)) top = { name: library.get(id)!.name, before, now }
  }
  if (!top) return null
  return `Il y a 4 semaines, ton maximum sur « ${top.name} » était ${formatKg(top.before)}. Tu en es à ${formatKg(top.now)}.`
}

const pointsOf = (measures: Measures, key: 'weightKg' | 'waistCm') =>
  measures
    .flatMap((m) => (m[key] === undefined ? [] : [{ date: m.date, value: m[key] }]))
    .toSorted((a, b) => a.date.localeCompare(b.date))

/** Le poids ne bouge plus depuis au moins 2 semaines. */
export function isPlateau(measures: Measures, today: string): boolean {
  const weights = pointsOf(measures, 'weightKg').filter((p) => p.date >= addDays(today, -2 * PLATEAU_DAYS) && p.date <= today)
  if (weights.length < 3 || daysBetween(weights[0].date, weights.at(-1)!.date) < PLATEAU_DAYS) return false
  const values = weights.map((p) => p.value)
  return Math.max(...values) - Math.min(...values) <= PLATEAU_KG
}

/** Un message par jour, choisi selon la situation. */
export function coachMessage(context: CoachContext): CoachMessage {
  const { today, game, goal, tone = 'bienveillant', why, measures, library, next } = context
  const say = (kind: MessageKind, kind1: string, firm: string): CoachMessage => ({ kind, text: tone === 'exigeant' ? firm : kind1 })
  const last = game.reports.at(-1)
  const since = last ? daysBetween(last.session.date, today) : 0
  const isToday = next?.date === today
  const reason = why ? ` Ta raison de t’y mettre : ${why}` : ''

  if (!last && next?.calibration) {
    return say(
      'debut',
      'On commence par trouver tes poids, une machine à la fois et sans forcer. Rien à prouver : c’est moi qui m’adapte à toi.',
      'D’abord, on règle tes charges. Essais légers, réponses honnêtes, et le programme démarre sur du solide.',
    )
  }
  if (!last) {
    return say(
      'debut',
      'Tout commence par une première séance. Vise la découverte, pas la performance : je te guide à chaque étape.',
      'Première séance : tu y vas, tu suis les consignes, et c’est déjà gagné.',
    )
  }
  if (since === 0) {
    return last.records.length > 0
      ? say('fait', 'Séance faite, et avec un record. Mange bien, dors bien : c’est là que le corps progresse.', 'Séance faite, record battu. Maintenant, récupère sérieusement.')
      : say('fait', 'Séance faite. C’est la régularité qui change tout, et tu viens d’en ajouter une.', 'Séance faite. Une de plus au compteur, repos.')
  }
  if (since >= ABSENCE_DAYS) {
    return say(
      'retour',
      `Content de te revoir. Ton niveau et ton XP sont intacts. Une séance express de 20 minutes suffit pour relancer la machine.${reason}`,
      `On reprend. Rien n’est perdu, ni niveau ni XP. Aujourd’hui : 20 minutes en version express.${reason}`,
    )
  }
  if (next && next.date < today) {
    return say(
      'rattrapage',
      `Ta séance ${next.name} t’attend toujours. Fais-la aujourd’hui si tu peux, sinon reporte-la : le plan se décale avec toi.`,
      `${next.name} reste à faire. Aujourd’hui, ou tu la reportes et le plan suit.`,
    )
  }
  if (isToday && next.boss) {
    return say('boss', 'Jour de boss : la séance qui ferme ton bloc de 4 semaines. Un seul record suffit pour gagner, toujours avec un geste propre.', 'Jour de boss. Un record à battre, un geste impeccable. À toi.')
  }
  if (isToday && next.deload) {
    return say('allegee', 'Séance allégée aujourd’hui. Lever le pied fait partie du plan : tu repartiras plus fort.', 'Séance allégée : tu respectes les charges légères, sans en rajouter.')
  }
  if (isToday) {
    return say('jour', `C’est le jour de ta séance ${next.name}. Tu n’as qu’à venir, je m’occupe du reste.`, `${next.name} aujourd’hui. Sac prêt, téléphone chargé, on y va.`)
  }
  if (since === 1 && last.records.length > 0) {
    const name = library.get(last.records[0])!.name
    return say('record', `Hier, record sur « ${name} ». Savoure, et laisse tes muscles récupérer.`, `Record hier sur « ${name} ». C’est la nouvelle base.`)
  }
  if (next && next.date === addDays(today, 1)) {
    return next.boss
      ? say('veille', 'Demain, c’est le boss de fin de bloc. Ce soir, bon repas et bonne nuit.', 'Boss demain. Ce soir : repas correct, coucher tôt.')
      : say('veille', `Demain, ${next.name}. Prépare ton sac ce soir, ce sera déjà la moitié du chemin.`, `${next.name} demain. Le sac se prépare ce soir.`)
  }
  if (game.weeks.at(-1)?.success) {
    const { current } = game.streak
    return say(
      'semaine',
      `Semaine réussie${current > 1 ? `, la ${current}e d’affilée` : ''}. Profite du repos, il est mérité.`,
      `Semaine bouclée${current > 1 ? `, ${current} d’affilée` : ''}. On garde le rythme la semaine prochaine.`,
    )
  }
  // Les jours sans actualité alternent entre la preuve des progrès et le rappel du repos.
  const comparison = selfComparison(game.reports, library, today)
  if (goal === 'perte' && isPlateau(measures, today) && weekday(today) % 2 === 0) {
    return say(
      'palier',
      'La balance stagne, c’est normal et passager. Regarde plutôt ton tour de taille, tes charges et ta régularité.',
      'La balance fait une pause, pas toi. Mesure ton tour de taille et continue le plan.',
    )
  }
  if (comparison) return { kind: 'comparaison', text: comparison }
  return say('repos', 'Jour de repos : une marche tranquille suffit. Les muscles se construisent entre les séances.', 'Repos aujourd’hui, marche conseillée. On se retrouve à la prochaine séance.')
}

export interface WeekReport {
  start: string
  sessions: number
  target: number
  success: boolean
  joker: boolean
  xp: number
  volumeKg: number
  records: string[]
  cardioMinutes: number
  boss: 'beaten' | 'resisted' | null
  /** Évolution depuis la mesure précédant la semaine ; absente sans mesure cette semaine. */
  weightDelta?: number
  waistDelta?: number
  /** Une phrase qui met en avant le progrès le plus parlant. */
  highlight: string
}

function delta(measures: Measures, key: 'weightKg' | 'waistCm', start: string): number | undefined {
  const points = pointsOf(measures, key)
  const current = points.findLast((p) => weekStart(p.date) === start)
  const before = points.findLast((p) => p.date < start)
  return current && before && Math.round((current.value - before.value) * 10) / 10
}

export function weekReport(game: Game, measures: Measures, start: string, library: Map<string, Exercise>, goal: Goal): WeekReport {
  const reports = game.reports.filter((r) => weekStart(r.session.date) === start)
  const week = game.weeks.find((w) => w.start === start)
  const boss = reports.find((r) => r.session.boss)
  const records = [...new Set(reports.flatMap((r) => r.records))]
  const weightDelta = delta(measures, 'weightKg', start)
  const waistDelta = delta(measures, 'waistCm', start)
  const end = addDays(start, 6)

  let highlight: string
  if (reports.length === 0 && week && week.done > 0) highlight = 'Tu as trouvé tes charges de départ : le programme peut commencer.'
  else if (reports.length === 0) highlight = 'Semaine sans séance. Rien n’est perdu : la prochaine relance tout.'
  else if (goal === 'perte' && weightDelta !== undefined && weightDelta <= -0.2) highlight = `Tu as perdu ${formatNumber(-weightDelta)} kg depuis la pesée précédente.`
  else if (waistDelta !== undefined && waistDelta < 0) highlight = `Ton tour de taille a baissé de ${formatNumber(-waistDelta)} cm : la preuve que ça avance, quoi que dise la balance.`
  else if (records.length > 0) highlight = `Tu as battu un record sur « ${library.get(records[0])!.name} ».`
  else if (goal === 'perte' && isPlateau(measures, end)) highlight = 'La balance fait une pause, c’est normal. Tes séances, elles, sont bien là.'
  else highlight = selfComparison(game.reports, library, end) ?? 'Chaque séance faite compte, même celles qui paraissent ordinaires.'

  return {
    start,
    sessions: week?.done ?? reports.length,
    target: week?.target ?? 0,
    success: week?.success ?? false,
    joker: week?.joker ?? false,
    xp: game.gains.filter((g) => weekStart(g.date) === start).reduce((total, g) => total + g.amount, 0),
    volumeKg: reports.reduce((total, r) => total + r.volumeKg, 0),
    records,
    cardioMinutes: reports.reduce((total, { session: { cardio } }) => total + (cardio?.done ? cardio.minutes : 0), 0),
    boss: boss ? (bossBeaten(boss) ? 'beaten' : 'resisted') : null,
    ...(weightDelta !== undefined && { weightDelta }),
    ...(waistDelta !== undefined && { waistDelta }),
    highlight,
  }
}

/** Semaine dont le bilan est à lire : celle en cours le dimanche, sinon la précédente jusqu'au mercredi. */
export function reportDue(game: Game, readPeriods: string[], today: string): string | null {
  const current = weekStart(today)
  const start = weekday(today) === 6 ? current : weekday(today) <= 2 ? addDays(current, -7) : null
  if (!start || readPeriods.includes(start) || !game.weeks.some((w) => w.start === start)) return null
  return start
}
