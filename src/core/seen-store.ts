import { readJsonFile, writeJsonFile } from './json-file';

const MAX = 1000;

/** Pickle에서 이미 가져온 기록의 번호. 이 앱에서 지운 기록이 다시 들어오지 않게 한다. */
export class SeenStore {
  private ids: string[];
  constructor(private readonly file: string) {
    const data = readJsonFile(file);
    this.ids = Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
  }
  has(id: string): boolean { return this.ids.includes(id); }
  add(id: string): void {
    const next = [...this.ids, id].slice(-MAX);
    writeJsonFile(this.file, next);
    this.ids = next;
  }
}
