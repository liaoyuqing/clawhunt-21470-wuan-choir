export const PART_LABELS: Record<string, string> = {
  S: '女高音',
  A: '女低音',
  T: '男高音',
  B: '男低音'
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const index = ((midi % 12) + 12) % 12;
  return `${NOTE_NAMES[index]}${octave}`;
}

export function rangeText(low: number, high: number): string {
  return `${midiToNote(low)}–${midiToNote(high)}`;
}

function parts(iso: string): { date: string; time: string } {
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const chunks = formatter.formatToParts(new Date(iso));
  const grab = (type: string) => chunks.find((c) => c.type === type)?.value ?? '';
  return {
    date: `${grab('month')}-${grab('day')}`,
    time: `${grab('hour')}:${grab('minute')}`
  };
}

export function formatWindow(startIso: string, endIso: string): string {
  const start = parts(startIso);
  const end = parts(endIso);
  if (start.date === end.date) return `${start.date} ${start.time}–${end.time}`;
  return `${start.date} ${start.time} – ${end.date} ${end.time}`;
}
