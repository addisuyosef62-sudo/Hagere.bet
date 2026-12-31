let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

function playTone(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  volume: number,
  type: OscillatorType,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.03);
}

export async function prepareGameAudio(): Promise<void> {
  const context = getAudioContext();
  if (context.state !== "running") {
    await context.resume();
  }
}

export function playBetSound(): void {
  const context = audioContext;
  if (!context || context.state === "closed") return;

  const playSound = () => {
    const now = context.currentTime;
    playTone(context, 440, now, 0.12, 0.035, "triangle");
    playTone(context, 659.25, now + 0.06, 0.16, 0.04, "sine");
  };

  if (context.state === "running") {
    playSound();
  } else {
    void context.resume().then(playSound).catch((error: unknown) => {
      console.error("Unable to play the bet sound.", error);
    });
  }
}

export function playCashoutSound(): void {
  const context = audioContext;
  if (!context || context.state === "closed") return;

  const playSound = () => {
    const now = context.currentTime;
    [659.25, 880, 1174.66].forEach((frequency, index) => {
      playTone(context, frequency, now + index * 0.085, 0.2, 0.06, "sine");
    });
  };

  if (context.state === "running") {
    playSound();
  } else {
    void context.resume().then(playSound).catch((error: unknown) => {
      console.error("Unable to play the cashout sound.", error);
    });
  }
}
