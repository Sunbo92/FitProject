import type { SessionTemplate } from '../engines/program'

export interface ScreenProps {
  /** Ouvre le questionnaire de départ, prérempli si le profil existe. */
  onQuestionnaire: () => void
  /** Démarre une séance (ou rouvre celle en cours). */
  onStart: (template: SessionTemplate, express: boolean) => void
  onResume: () => void
}
