// Signal de fin de repos, généré sur place (aucun fichier). iOS n'autorise le son
// qu'après un appui : `unlockSound` doit être appelé depuis un bouton.
let context: AudioContext | null = null

export function unlockSound(): void {
  if (!('AudioContext' in window)) return
  context ??= new AudioContext()
  if (context.state !== 'running') void context.resume()
}

export function beep(): void {
  if (!context) return
  for (const [delay, frequency] of [[0, 880], [0.25, 880], [0.5, 1320]]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const start = context.currentTime + delay
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.5, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.2)
  }
}
