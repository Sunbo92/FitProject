import type { GameState } from '../components/useGame'
import type { SessionTemplate } from '../engines/program'

export interface ScreenProps {
  /** Ouvre le questionnaire de départ, prérempli si le profil existe. */
  onQuestionnaire: () => void
  /** Démarre une séance (ou rouvre celle en cours). */
  onStart: (template: SessionTemplate, express: boolean) => void
  onResume: () => void
  /** Ouvre une séance de calibrage prévue, ou la prochaine s'il y en a une. */
  onCalibrate: (sessionId?: number) => void
  /** Niveau, quêtes et succès ; `undefined` pendant la lecture. */
  gameState: GameState | undefined
}
