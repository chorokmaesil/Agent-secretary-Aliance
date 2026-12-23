import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Run } from '../cli-process';
import { DEFAULT_CHOICE, MODEL_ID, type ModelChoice, type ModelOption } from '../model-choice';
import { toFailure, type AgentAdapter, type LoadResult, type SendOptions, type SendResult } from './adapter';
import { jsonLines, type CliTool, type Parsed } from './cli-tools';

/** 대화 번호가 유료 API 것인지 연결 도구 것인지 구분하는 표시 */
export const CLI_PREFIX = 'cli:';
const UUID = /^[0-9a-f-]{36}$/i;

export type ToolState = 'not-installed' | 'logged-out' | 'ready';

/** 이용자가 자기 계정으로 로그인한 공식 도구를 뒤에서 실행한다. 구독에 포함된 사용량을 쓴다. */
export class CliAdapter implements AgentAdapter {
  readonly mode = 'account';
  constructor(
    private readonly tool: CliTool,
    private readonly find: () => string | null,
    private readonly run: Run,
    /** 도구가 작업 폴더로 삼을 빈 폴더. 이용자의 문서가 있는 곳에서 실행하지 않는다. */
    private readonly workDir: string,
    private readonly choice: () => ModelChoice = () => DEFAULT_CHOICE,
  ) {}

  /** 고를 수 있는 모델 목록 */
  async models(): Promise<ModelOption[]> {
    const { models } = this.tool;
    if (Array.isArray(models)) return models;
    const file = this.find();
    if (!file) return [];
    mkdirSync(this.workDir, { recursive: true });
    const r = await this.run(file, models.args, { cwd: this.workDir, timeoutMs: 20_000 });
    return models.parse(r.stdout).filter((m) => MODEL_ID.test(m.id));
  }

  async state(): Promise<ToolState> {
    const file = this.find();
    if (!file) return 'not-installed';
    if (!this.tool.status) return existsSync(this.linkedFile) ? 'ready' : 'logged-out';
    try {
      mkdirSync(this.workDir, { recursive: true });
      return this.tool.status.loggedIn(await this.run(file, this.tool.status.args, { cwd: this.workDir, timeoutMs: 20_000 })) ? 'ready' : 'logged-out';
    } catch {
      return 'logged-out';
    }
  }

  /** 로그인 여부를 물을 수 없는 도구는, 앱에서 로그인을 마쳤다는 표시를 남겨 둔다. */
  markLinked(): void {
    if (this.tool.status) return;
    mkdirSync(this.workDir, { recursive: true });
    writeFileSync(this.linkedFile, '');
  }

  async send(text: string, { signal, continueFrom, resume: keep, aside, onPartial }: SendOptions = {}): Promise<SendResult> {
    const file = this.find();
    if (!file) return { ok: false, reason: 'not-installed' };
    // 로그인하지 않으면 끝나지 않는 도구는 보내면서 함께 확인하고, 로그인 전이면 멈춘다. 먼저 확인하면 그만큼 답이 늦는다.
    const loggedOut = new AbortController();
    const stop = signal ? AbortSignal.any([signal, loggedOut.signal]) : loggedOut.signal;
    if (this.tool.checkFirst) void this.state().then((s) => { if (s !== 'ready') loggedOut.abort(); });
    const sessionId = randomUUID();
    const promptFile = `prompt-${sessionId}.txt`;
    const settingsFile = `settings-${this.tool.command}.json`;
    const input = this.tool.encode?.(text) ?? text;
    const resume = this.tool.resumable ? (keep ? this.last() : undefined) : this.resumable(continueFrom);
    const viaFile = this.tool.input === 'file';
    try {
      mkdirSync(this.workDir, { recursive: true });
      if (viaFile) writeFileSync(join(this.workDir, promptFile), text, { mode: 0o600 });
      if (this.tool.settings) writeFileSync(join(this.workDir, settingsFile), JSON.stringify(this.tool.settings));
      const ask = async (id?: string): Promise<Parsed> => {
        const once = (choice: string[]) => this.run(file, this.tool.args({ sessionId, promptFile, settingsFile, resume: id, choice }), {
          cwd: this.workDir, input: viaFile ? '' : input, signal: stop, onOutput: onPartial && this.follow(onPartial),
        });
        const { model, effort } = this.choice();
        const chosen = this.tool.choose({ model, effort });
        const plain = this.tool.choose({ model, effort: null });
        const r = await once(chosen);
        const parsed = this.tool.parse(r);
        // 고른 모델이 그 생각 깊이를 받지 않으면 깊이는 빼고 다시 보낸다
        if (!parsed.ok && parsed.reason === 'error' && chosen.length !== plain.length && /effort/i.test(r.stdout + r.stderr)) return this.tool.parse(await once(plain));
        return parsed;
      };
      let r = await ask(resume);
      // 앱이 기억한 대화를 도구에서 지웠으면 새 대화로 다시 보낸다
      if (!r.ok && this.tool.resumable && resume && r.reason === 'error') r = await ask();
      if (!r.ok) {
        if (r.reason === 'not-logged-in') rmSync(this.linkedFile, { force: true });
        return r;
      }
      if (!aside && this.tool.resumable && r.sessionId && UUID.test(r.sessionId)) writeFileSync(this.lastFile, r.sessionId);
      return { ok: true, mode: 'answer', answer: { text: r.text, truncated: false }, remoteId: this.tool.load && r.sessionId && UUID.test(r.sessionId) ? CLI_PREFIX + r.sessionId : null };
    } catch (e) {
      if (loggedOut.signal.aborted && !signal?.aborted) return { ok: false, reason: 'not-logged-in' };
      return toFailure(e);
    } finally {
      if (viaFile) rmSync(join(this.workDir, promptFile), { force: true });
    }
  }

  /** 도구의 출력을 줄 단위로 읽어 지금까지 쓴 답변을 알린다. */
  private follow(onPartial: (text: string) => void): (chunk: string) => void {
    let rest = '';
    let text = '';
    return (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop()!;
      const before = text;
      for (const e of jsonLines(lines.join('\n'))) {
        const p = this.tool.partial(e);
        if (p) text = p.reset ? p.text : text + p.text;
      }
      if (text !== before) onPartial(text);
    };
  }

  private get linkedFile() { return join(this.workDir, `linked-${this.tool.command}.txt`); }
  private get lastFile() { return join(this.workDir, `last-${this.tool.command}.txt`); }

  private last(): string | undefined {
    try {
      const id = readFileSync(this.lastFile, 'utf8');
      return UUID.test(id) ? id : undefined;
    } catch { return undefined; }
  }

  /** 도구에 아직 남아 있는 대화만 잇는다. 지워졌으면 새 대화로 시작한다. */
  private resumable(remoteId = ''): string | undefined {
    const id = remoteId.startsWith(CLI_PREFIX) ? remoteId.slice(CLI_PREFIX.length) : '';
    try {
      return UUID.test(id) && this.tool.load?.(id) != null ? id : undefined;
    } catch {
      return undefined;
    }
  }

  async load(remoteId: string): Promise<LoadResult> {
    const id = remoteId.slice(CLI_PREFIX.length);
    if (!this.tool.load || !UUID.test(id)) return { ok: false, reason: 'gone' };
    try {
      const text = this.tool.load(id);
      if (text === null) return { ok: false, reason: 'gone' };
      return text ? { ok: true, answer: { text, truncated: false } } : { ok: false, reason: 'error', detail: '저장된 답변을 읽지 못했습니다' };
    } catch (e) {
      return toFailure(e);
    }
  }
}
