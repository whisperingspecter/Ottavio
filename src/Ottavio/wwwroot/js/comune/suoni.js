let contesto = null;

export const contestoAudio = () => contesto ??= new AudioContext();

/** Breve segnale acustico che sale di tono. */
export function bip(frequenza = 660, durata = .06, volume = .03) {
  const audio = contestoAudio();
  if (audio.state !== 'running') return;   // prima del primo clic il browser non lascia suonare
  const onda = audio.createOscillator(), guadagno = audio.createGain(), ora = audio.currentTime;
  onda.frequency.setValueAtTime(frequenza, ora);
  onda.frequency.exponentialRampToValueAtTime(frequenza * 1.5, ora + durata);
  guadagno.gain.setValueAtTime(volume, ora);
  guadagno.gain.exponentialRampToValueAtTime(.0001, ora + durata + .05);
  onda.connect(guadagno).connect(audio.destination);
  onda.start();
  onda.stop(ora + durata + .06);
}
