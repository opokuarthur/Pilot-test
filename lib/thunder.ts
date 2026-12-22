// Thunder made from filtered noise, so there is no audio file to load.

export type Thunder = { strike: () => void; stop: () => void };

/** Must be called from a click: browsers block sound before that. */
export function createThunder(): Thunder {
  const audio = new AudioContext();
  void audio.resume();
  const seconds = 6;
  const noise = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate);
  const data = noise.getChannelData(0);
  let drift = 0;
  for (let i = 0; i < data.length; i++) {
    drift = (drift + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = drift * 3.5;
  }

  const layer = (at: number, type: BiquadFilterType, from: number, to: number, peak: number, attack: number, length: number) => {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(at, Math.random());
    source.stop(at + length);
  };

  return {
    strike: () => {
      const at = audio.currentTime + 0.15 + Math.random() * 0.5;
      layer(at, "bandpass", 1800, 300, 0.7, 0.02, 0.5); // crack
      layer(at + 0.05, "lowpass", 420, 60, 0.8, 0.12, 4.5); // roll
      layer(at + 0.8, "lowpass", 180, 50, 0.55, 0.5, 4); // tail
    },
    stop: () => void audio.close(),
  };
}
