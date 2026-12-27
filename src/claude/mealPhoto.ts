import type { MealLog } from '../engines/foodLog'
import { ESTIMATE_SCHEMA, estimatePrompt, failureOf, readEstimate, type PhotoFailure } from '../engines/mealPhoto'

// Seul endroit de l'app qui parle à un serveur : l'API Claude, avec la clé de l'utilisateur, quand il le demande.

const MODEL = 'claude-opus-5-6'
/** Assez pour reconnaître un plat ; garde l'envoi rapide et l'analyse à quelques centimes au plus. */
const MAX_SIDE = 1000
const TIMEOUT_MS = 60_000

export type Outcome = { log: MealLog } | { failure: PhotoFailure }

const JPEG_PREFIX = 'data:image/jpeg;base64,'

/** Réduit la photo et la réécrit en JPEG (« data URL ») : ni la position ni les autres informations du fichier n'y restent. */
export async function shrinkPhoto(file: File): Promise<string> {
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
  } finally {
    URL.revokeObjectURL(url)
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

/** Chargée à la demande : la bibliothèque ne pèse pas sur l'ouverture de l'app. */
async function connect(apiKey: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: TIMEOUT_MS })
  const explain = (error: unknown): PhotoFailure => {
    if (!(error instanceof Anthropic.APIError)) return 'illisible'
    return failureOf(error.status, error.message, error instanceof Anthropic.EnforcedSpendLimitReachedError)
  }
  return { client, explain }
}

export async function analysePhoto(apiKey: string, photo: string, slot: string, note: string, signal: AbortSignal): Promise<Outcome> {
  const [{ client, explain }, { jsonSchemaOutputFormat }] = await Promise.all([connect(apiKey), import('@anthropic-ai/sdk/helpers/json-schema')])
  try {
    const message = await client.messages.parse(
      {
        model: MODEL,
        max_tokens: 16_000,
        output_config: { effort: 'low', format: jsonSchemaOutputFormat(ESTIMATE_SCHEMA) },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo.slice(JPEG_PREFIX.length) } },
              { type: 'text', text: estimatePrompt(slot, note) },
            ],
          },
        ],
      },
      { signal },
    )
    const log = message.stop_reason === 'end_turn' ? readEstimate(message.parsed_output) : null
    return log ? { log } : { failure: 'illisible' }
  } catch (error) {
    return { failure: explain(error) }
  }
}

/** Vérifie la clé sans rien dépenser. Null si elle est acceptée. */
export async function checkKey(apiKey: string): Promise<PhotoFailure | null> {
  const { client, explain } = await connect(apiKey)
  try {
    await client.models.retrieve(MODEL)
    return null
  } catch (error) {
    return explain(error)
  }
}
