// Writes public/chime.wav: three soft rising notes (C5, E5, G5), about one second.
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 44100;
const NOTES = [
  { hz: 523.25, start: 0.0 },
  { hz: 659.25, start: 0.16 },
  { hz: 783.99, start: 0.32 },
];
const LENGTH = 1.3;

const samples = new Int16Array(Math.floor(RATE * LENGTH));
for (let i = 0; i < samples.length; i++) {
  const t = i / RATE;
  let value = 0;
  for (const { hz, start } of NOTES) {
    if (t < start) continue;
    const age = t - start;
    const attack = Math.min(age / 0.01, 1);
    const envelope = attack * Math.exp(-age * 4.5);
    // A little of the octave above makes it sound like a bell, not a beep.
    value += envelope * (Math.sin(2 * Math.PI * hz * age) + 0.3 * Math.sin(4 * Math.PI * hz * age));
  }
  samples[i] = Math.max(-1, Math.min(1, value * 0.28)) * 32767;
}

const data = Buffer.from(samples.buffer);
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16); // format chunk size
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28); // bytes per second
header.writeUInt16LE(2, 32); // bytes per sample
header.writeUInt16LE(16, 34); // bits per sample
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

mkdirSync('public', { recursive: true });
writeFileSync('public/chime.wav', Buffer.concat([header, data]));
console.log('Chime written to public/chime.wav');
