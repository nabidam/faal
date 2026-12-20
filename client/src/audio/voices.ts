// Registry of self-hosted Hafez ghazal recitation sets.
//
// Files live outside `client/dist/` in repo-root `audio/<id>/ghazal-001.mp3` …
// `ghazal-495.mp3` (gitignored; fetched with `make audio-fetch`, deployed with
// `make audio-sync`). Adding another narrator later only requires adding an
// entry here and placing its numbered MP3s under `audio/<id>/`.

export interface AudioVoice {
  id: string;
  /** Persian narrator name shown in accessible labels and attribution. */
  name: string;
  /** Attribution URL for the narrator's source channel. */
  sourceUrl: string;
}

export const AUDIO_VOICES: readonly AudioVoice[] = [
  {
    id: 'soheil-ghassemi',
    name: 'سهیل قاسمی',
    sourceUrl: 'https://t.me/Setiq',
  },
];

export const DEFAULT_VOICE_ID = 'soheil-ghassemi';

export function getVoice(id: string = DEFAULT_VOICE_ID): AudioVoice {
  return AUDIO_VOICES.find((voice) => voice.id === id) ?? AUDIO_VOICES[0];
}

export function audioUrlFor(
  ghazalNumber: number,
  base: string = '/',
  voiceId: string = DEFAULT_VOICE_ID,
): string {
  const voice = getVoice(voiceId);
  const root = base.endsWith('/') ? base : `${base}/`;
  const padded = String(ghazalNumber).padStart(3, '0');
  return `${root}audio/${voice.id}/ghazal-${padded}.mp3`;
}
