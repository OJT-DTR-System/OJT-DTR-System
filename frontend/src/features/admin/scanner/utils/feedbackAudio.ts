export type FeedbackTone = 'success' | 'warning' | 'error'

let sharedAudioCtx: AudioContext | null = null

/* Reuse a single AudioContext across rapid kiosk scans to avoid browser context exhaustion */
function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

  if (!AudioCtx) return null

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx()
  }

  return sharedAudioCtx
}

/* Play short Web Audio API cues for kiosk scan outcomes without external audio assets */
export function playScanFeedbackTone(tone: FeedbackTone): void {
  try {
    const ctx = getSharedAudioContext()
    if (!ctx) return

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }

    const now = ctx.currentTime

    const scheduleBeep = (
      frequency: number,
      startOffset: number,
      duration: number,
      type: OscillatorType,
      gainPeak: number,
    ) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(frequency, now + startOffset)
      gain.gain.setValueAtTime(0.001, now + startOffset)
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + startOffset)
      osc.stop(now + startOffset + duration + 0.02)
    }

    if (tone === 'success') {
      scheduleBeep(587.33, 0, 0.12, 'sine', 0.18) // D5
      scheduleBeep(880.0, 0.12, 0.2, 'sine', 0.2) // A5
    } else if (tone === 'warning') {
      scheduleBeep(440.0, 0, 0.13, 'triangle', 0.18)
      scheduleBeep(440.0, 0.17, 0.16, 'triangle', 0.18)
    } else {
      scheduleBeep(280.0, 0, 0.16, 'sawtooth', 0.12)
      scheduleBeep(210.0, 0.18, 0.22, 'sawtooth', 0.12)
    }
  } catch {
    // Ignore audio errors if browser autoplay policy blocks Web Audio before user gesture.
  }
}
