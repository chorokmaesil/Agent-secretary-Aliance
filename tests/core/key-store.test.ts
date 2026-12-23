import { readFileSync } from 'node:fs';
import { KeyStore, type Cipher } from '../../src/core/key-store';
import { tempFile } from './helpers';

const cipher = (over: Partial<Cipher> = {}): Cipher => ({
  available: () => true,
  encrypt: (s) => Buffer.from([...s].reverse().join('')),
  decrypt: (b) => [...b.toString()].reverse().join(''),
  ...over,
});
const cred = { key: 'sk-test-abcdefgh', model: 'gpt-6.3-astra' };

it('stores the key encrypted, reads it back after a restart, and removes it', () => {
  const f = tempFile('keys.json');
  new KeyStore(f, cipher()).set('dots', cred);
  expect(readFileSync(f, 'utf8')).not.toContain(cred.key);
  const again = new KeyStore(f, cipher());
  expect(again.get('dots')).toEqual(cred);
  again.remove('dots');
  expect(new KeyStore(f, cipher()).get('dots')).toBeNull();
});
it('refuses to store in plain text when encryption is unavailable', () => {
  const s = new KeyStore(tempFile('keys.json'), cipher({ available: () => false }));
  expect(() => s.set('dots', cred)).toThrow();
  expect(s.get('dots')).toBeNull();
});
it('treats a key it cannot decrypt as missing', () => {
  const f = tempFile('keys.json');
  new KeyStore(f, cipher()).set('dots', cred);
  expect(new KeyStore(f, cipher({ decrypt: () => { throw new Error('other user'); } })).get('dots')).toBeNull();
});
it.each([['short', 'm'], ['has space in key', 'm'], ['sk-ok-12345678', 'bad model!'], ['sk-ok-12345678\nX-Header: 1', 'm']])('rejects malformed input %j', (key, model) => {
  expect(() => KeyStore.check(key, model)).toThrow();
});
