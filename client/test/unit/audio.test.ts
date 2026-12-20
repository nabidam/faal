import { describe, expect, it } from 'vitest';
import {
  AUDIO_VOICES,
  DEFAULT_VOICE_ID,
  audioUrlFor,
  getVoice,
} from '../../src/audio/voices';

describe('audio voices', () => {
  it('defaults to Soheil Ghassemi', () => {
    expect(DEFAULT_VOICE_ID).toBe('soheil-ghassemi');
    const voice = getVoice();
    expect(voice.id).toBe('soheil-ghassemi');
    expect(voice.name).toBe('سهیل قاسمی');
    expect(AUDIO_VOICES.length).toBeGreaterThanOrEqual(1);
  });

  it('falls back to the default voice for unknown ids', () => {
    expect(getVoice('does-not-exist').id).toBe(DEFAULT_VOICE_ID);
  });

  it('builds zero-padded same-origin MP3 URLs', () => {
    expect(audioUrlFor(1)).toBe('/audio/soheil-ghassemi/ghazal-001.mp3');
    expect(audioUrlFor(42, '/')).toBe('/audio/soheil-ghassemi/ghazal-042.mp3');
    expect(audioUrlFor(495, '/sub')).toBe('/sub/audio/soheil-ghassemi/ghazal-495.mp3');
  });
});
