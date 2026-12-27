import { roundCalories, roundProtein, type MealLog } from './foodLog'

// Photo d'un repas : ce qu'on demande à Claude et la lecture de sa réponse. Fonctions pures.

export const ESTIMATE_SCHEMA = {
  type: 'object',
  properties: {
    repas_visible: { type: 'boolean', description: 'Faux si la photo ne montre ni plat, ni aliment, ni boisson.' },
    plat: { type: 'string', description: 'Nom court du repas en français, 50 caractères au plus.' },
    calories_kcal: { type: 'integer', description: 'Total estimé pour une personne.' },
    proteines_g: { type: 'integer', description: 'Total estimé pour une personne.' },
    vraie_part_de_legumes: { type: 'boolean', description: 'Au moins 100 g de légumes, sans compter pommes de terre et féculents.' },
  },
  required: ['repas_visible', 'plat', 'calories_kcal', 'proteines_g', 'vraie_part_de_legumes'],
  additionalProperties: false,
} as const

export function estimatePrompt(slot: string, note: string): string {
  const detail = note.trim()
  return [
    `Voici la photo d'un repas (${slot.toLowerCase()}). Estime ce que la personne mange, en ordre de grandeur.`,
    'Compte la portion visible pour une seule personne, avec la matière grasse de cuisson probable. Si plusieurs assiettes sont visibles, compte seulement celle du premier plan.',
    'Donne ta meilleure estimation centrale, sans marge de prudence.',
    ...(detail ? [`Précision donnée par la personne : « ${detail} »`] : []),
  ].join('\n')
}

const MAX_CALORIES = 4000
const MAX_PROTEIN = 300

/** Transforme la réponse en repas ; null si elle n'est pas exploitable. */
export function readEstimate(value: unknown): MealLog | null {
  if (typeof value !== 'object' || value === null) return null
  const { repas_visible, plat, calories_kcal, proteines_g, vraie_part_de_legumes } = value as Record<string, unknown>
  const within = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max
  if (repas_visible !== true || !within(calories_kcal, MAX_CALORIES) || !within(proteines_g, MAX_PROTEIN)) return null
  return {
    source: 'photo',
    label: (typeof plat === 'string' && plat.trim().slice(0, 60)) || 'Repas en photo',
    calories: roundCalories(calories_kcal),
    protein: roundProtein(proteines_g),
    vegetables: vraie_part_de_legumes === true,
  }
}

export type PhotoFailure = 'reseau' | 'cle' | 'portee' | 'navigateur' | 'droits' | 'credit' | 'attente' | 'surcharge' | 'illisible' | 'autre'

export const FAILURES: Record<PhotoFailure, string> = {
  reseau: 'Pas de connexion à Claude. Réessaie avec du réseau, ou estime à la main.',
  cle: 'Claude refuse ta clé : elle est fausse, expirée ou supprimée. Crée-en une nouvelle et colle-la dans Profil.',
  portee: 'Ta clé vaut pour toute l’organisation. Crée-en une limitée à un seul espace de travail (« Scope »), puis colle-la dans Profil.',
  navigateur: 'Un réglage de ton compte Claude Console bloque les appels depuis une app web. En attendant, estime à la main.',
  droits: 'Ta clé n’a pas le droit d’analyser des photos. Vérifie-la dans la Claude Console.',
  credit: 'Tes crédits du mois sont épuisés, pas encore activés, ou ta limite de dépense est atteinte. En attendant, estime à la main.',
  attente: 'Trop de demandes d’un coup. Attends une minute, puis réessaie.',
  surcharge: 'Claude est surchargé pour l’instant. Réessaie dans un moment, ou estime à la main.',
  illisible: 'Je ne reconnais pas de repas sur cette photo. Essaie de plus près, ou estime à la main.',
  autre: 'L’analyse n’a pas marché. Réessaie, ou estime à la main.',
}

/** Cause d'une erreur de l'API. L'épuisement des crédits arrive en 400 sans code dédié : seul le message le dit. */
export function failureOf(status: number | undefined, message: string, spendLimit = false): PhotoFailure {
  if (status === undefined) return 'reseau'
  if (spendLimit || status === 402 || /credit balance|usage limits|spend limit/i.test(message)) return 'credit'
  if (status === 401) return /CORS/.test(message) ? 'navigateur' : 'cle'
  if (status === 400 && /anthropic-workspace-id/i.test(message)) return 'portee'
  if (status === 403) return 'droits'
  if (status === 429) return 'attente'
  if (status >= 500) return 'surcharge'
  return 'autre'
}

/** Une clé développeur, pas une clé d'administration ni un autre texte copié. */
export const looksLikeKey = (text: string) => /^sk-ant-(?!admin)[\w-]{20,}$/.test(text)
