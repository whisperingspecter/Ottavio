let context = null;

export const audioContext = () => context ??= new AudioContext();

/** A short beep that rises in pitch. */
export function beep(frequency = 660, duration = .06, volume = .03) {
  const audio = audioContext();
  if (audio.state !== 'running') return;   // before the first click the browser does not allow sound
  const oscillator = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  oscillator.frequency.setValueAtTime(frequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.5, now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration + .05);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(now + duration + .06);
}
