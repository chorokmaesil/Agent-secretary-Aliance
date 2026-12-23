import type { Credential } from './adapters/adapter';
import { readJsonFile, writeJsonFile } from './json-file';
import { AGENT_IDS, type AgentId } from './types';

/** 운영체제의 암호화. Windows에서는 현재 Windows 계정으로만 풀 수 있다(DPAPI). */
export interface Cipher {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(data: Buffer): string;
}

const KEY = /^[\x21-\x7e]{8,500}$/;
const MODEL = /^[\w.:/-]{1,100}$/;

/** API 키를 암호화해서 이 PC에만 둔다. 화면(renderer)에는 키를 절대 돌려주지 않는다. */
export class KeyStore {
  private items: Partial<Record<AgentId, { key: string; model: string }>> = {};

  constructor(private readonly filePath: string, private readonly cipher: Cipher) {
    const data = readJsonFile(filePath) as Record<string, { key?: unknown; model?: unknown }> | null;
    for (const id of AGENT_IDS) {
      const v = data?.[id];
      if (typeof v?.key === 'string' && typeof v.model === 'string') this.items[id] = { key: v.key, model: v.model };
    }
  }

  get(id: AgentId): Credential | null {
    const v = this.items[id];
    if (!v) return null;
    try {
      return { key: this.cipher.decrypt(Buffer.from(v.key, 'base64')), model: v.model };
    } catch {
      return null; // 다른 PC나 다른 계정에서 가져온 파일은 풀 수 없다
    }
  }

  /** 형식 검사와 암호화만 하고 저장하지 않는다. */
  static check(key: string, model: string): Credential {
    const c = { key: key.trim(), model: model.trim() };
    if (!KEY.test(c.key) || !MODEL.test(c.model)) throw new Error('invalid key or model');
    return c;
  }

  set(id: AgentId, credential: Credential): void {
    const { key, model } = KeyStore.check(credential.key, credential.model);
    if (!this.cipher.available()) throw new Error('encryption unavailable'); // 평문으로는 저장하지 않는다
    this.commit({ ...this.items, [id]: { key: this.cipher.encrypt(key).toString('base64'), model } });
  }

  remove(id: AgentId): void {
    const next = { ...this.items };
    delete next[id];
    this.commit(next);
  }

  private commit(next: typeof this.items): void {
    writeJsonFile(this.filePath, next);
    this.items = next;
  }
}
