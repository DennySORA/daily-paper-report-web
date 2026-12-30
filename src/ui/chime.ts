/* One short sound for something the owner wants to hear, such as the end of a job. */
let context: AudioContext | undefined;

/** Two soft tones. A browser that does not let the page sound yet leaves it out instead of playing it late. */
export function chime(): void {
  context ??= new AudioContext();
  const { state, currentTime: now, destination } = context;
  if (state !== "running") {
    const asked = performance.now();
    void context.resume().then(() => {
      if (performance.now() - asked < 400) chime();
    });
    return;
  }
  for (const [index, pitch] of [880, 1318.5].entries()) {
    const start = now + index * 0.09;
    const tone = new OscillatorNode(context, { type: "sine", frequency: pitch });
    const loudness = new GainNode(context, { gain: 0 });
    loudness.gain.setValueAtTime(0, start);
    loudness.gain.linearRampToValueAtTime(0.12, start + 0.012);
    loudness.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    tone.connect(loudness).connect(destination);
    tone.start(start);
    tone.stop(start + 0.52);
  }
}
