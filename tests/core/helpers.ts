import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tempFile(name: string): string {
  return join(mkdtempSync(join(tmpdir(), 'aa-test-')), name);
}
