import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { RunResult } from '../cli-process';
import { MODEL_ID, type Effort, type ModelOption } from '../model-choice';
import type { AgentId } from '../types';
import type { Failure } from './adapter';

export type CliAgent = Exclude<AgentId, 'pickle'>;
export type Parsed = { ok: true; text: string; sessionId: string | null } | Failure;

/** 각 회사가 배포하는 공식 실행 도구. 도구를 고치거나 로그인 정보를 읽지 않고, 설치된 그대로 실행만 한다. */
export interface CliTool {
  command: string;
  loginArgs: string[];
  /** 로그인 여부를 묻는 명령. 없으면 앱에서 로그인을 마쳤는지로 판단한다. */
  status: { args: string[]; loggedIn: (r: RunResult) => boolean } | null;
  /** resume이 있으면 그 대화에 이어서 답한다.
   * 파일을 읽고 쓰거나 명령을 실행하는 기능은 모두 끈다. promptFile은 표준 입력을 못 받는 도구에만 쓴다. */
  args: (o: { sessionId: string; promptFile: string; settingsFile: string; resume?: string; choice: string[] }) => string[];
  /** 모델과 생각 깊이를 정하는 인자. effort가 null이면 도구의 기본값에 맡긴다. */
  choose: (c: { model: string | null; effort: Effort | null }) => string[];
  /** 고를 수 있는 모델. 도구에 물어보거나, 도구가 정한 별칭을 쓴다. */
  models: ModelOption[] | { args: string[]; parse: (stdout: string) => ModelOption[] };
  /** 출력 한 줄에서 답변 조각을 꺼낸다. reset이면 새 글이 시작된 것이다. */
  partial: (event: Record<string, any>) => { text: string; reset?: boolean } | null;
  input: 'stdin' | 'file';
  /** 명령을 도구가 받는 형식으로 바꾼다. 없으면 그대로 넘긴다. */
  encode?: (text: string) => string;
  /** 이번 실행에만 적용할 도구 설정 */
  settings?: object;
  /** load가 없어도 대화 번호로 이어서 답할 수 있는지. 마지막 번호는 앱이 기억한다. */
  /** 로그인하지 않았을 때 오류를 내지 않고 계속 기다리는 도구는 보내기 전에 로그인부터 확인한다 */
  checkFirst?: boolean;
  resumable?: boolean;
  parse: (r: RunResult) => Parsed;
  /** 도구가 이 PC에 남긴 대화에서 마지막 답변을 찾는다. null이면 지워진 것이다. */
  load: ((sessionId: string) => string | null) | null;
}

/** JSON이 한 줄에 하나씩 있는 글. 다른 줄은 건너뛴다. */
export function jsonLines(text: string): Record<string, any>[] {
  return text.split(/\r?\n/).flatMap((line) => {
    if (!line.startsWith('{')) return [];
    try { return [JSON.parse(line) as Record<string, any>]; } catch { return []; }
  });
}

/** 도구가 낸 오류 문장을 이용자가 고칠 수 있는 이유로 바꾼다. */
export function classify(message: string): Failure {
  const m = message.trim();
  if (/not logged in|log ?in (again|required)|please (run|sign|log)|run .{0,12}login|authenticat|unauthori[sz]ed|\b401\b/i.test(m)) return { ok: false, reason: 'not-logged-in' };
  if (/usage limit|rate.?limit|limit reached|hit your .{0,20}limit|quota|\b429\b/i.test(m)) return { ok: false, reason: 'plan-limit' };
  if (/ENOTFOUND|ECONN|fetch failed|stream disconnected|error sending request|unable to connect|network error/i.test(m)) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'error', detail: m.slice(-300) || '도구가 답변 없이 끝났습니다' };
}

const answered = (text: unknown, sessionId: string | null, r: RunResult): Parsed =>
  typeof text === 'string' && text.trim() ? { ok: true, text, sessionId } : classify(r.stderr);

function files(dir: string, match: (name: string) => boolean, depth: number): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name);
      return e.isDirectory() ? (depth > 0 ? files(p, match, depth - 1) : []) : match(e.name) ? [p] : [];
    });
  } catch { return []; }
}

export const CLI_TOOLS: Record<CliAgent, CliTool> = {
  dots: {
    command: 'codex',
    loginArgs: ['login'],
    status: { args: ['login', 'status'], loggedIn: (r) => r.code === 0 },
    input: 'stdin',
    choose: ({ model, effort }) => [...(model ? ['-m', model] : []), ...(effort ? ['-c', `model_reasoning_effort=${effort}`] : [])],
    models: {
      args: ['debug', 'models'],
      parse: (out) => (JSON.parse(out).models as Record<string, any>[]).filter((m) => m.visibility === 'list')
        .sort((a, b) => a.priority - b.priority).map((m) => ({ id: String(m.slug), name: String(m.display_name ?? m.slug) })),
    },
    // codex exec은 글자 단위로 내보내지 않고 문단이 끝날 때마다 알려 준다
    partial: (e) => (e.type === 'item.completed' && e.item?.type === 'agent_message' ? { text: String(e.item.text ?? ''), reset: true } : null),
    args: ({ resume, choice }) => [
      'exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only',
      ...['shell_tool', 'unified_exec', 'view_image', 'apps', 'plugins', 'hooks', 'multi_agent', 'goals'].flatMap((f) => ['--disable', f]),
      '-c', 'web_search=live', ...choice, ...(resume ? ['resume', resume] : []), '-',
    ],
    parse: (r) => {
      const events = jsonLines(r.stdout);
      const failed = events.findLast((e) => e.type === 'turn.failed' || e.type === 'error');
      if (failed && !events.some((e) => e.type === 'turn.completed')) return classify(String(failed.error?.message ?? failed.message ?? ''));
      const text = events.findLast((e) => e.type === 'item.completed' && e.item?.type === 'agent_message')?.item.text;
      return answered(text, events.find((e) => e.type === 'thread.started')?.thread_id ?? null, r);
    },
    load: (id) => {
      const [file] = files(join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions'), (n) => n.endsWith(`${id}.jsonl`), 3);
      return file ? String(jsonLines(readFileSync(file, 'utf8')).findLast((e) => e.payload?.type === 'task_complete')?.payload.last_agent_message ?? '') : null;
    },
  },
  duet: {
    command: 'claude',
    loginArgs: ['auth', 'login'],
    status: { args: ['auth', 'status'], loggedIn: (r) => /"loggedIn":\s*true/.test(r.stdout) },
    input: 'stdin',
    choose: ({ model, effort }) => [...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])],
    models: [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }, { id: 'fable', name: 'Fable' }],
    partial: (e) => {
      if (e.type !== 'stream_event' || e.parent_tool_use_id) return null;
      if (e.event?.type === 'message_start') return { text: '', reset: true };
      return e.event?.delta?.type === 'text_delta' ? { text: String(e.event.delta.text) } : null;
    },
    args: ({ sessionId, resume, choice }) => [
      '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...choice, ...(resume ? ['--resume', resume] : ['--session-id', sessionId]), '--tools', 'WebSearch', '--allowedTools', 'WebSearch',
      '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands',
    ],
    parse: (r) => {
      const res = jsonLines(r.stdout).findLast((e) => e.type === 'result');
      if (!res) return classify(r.stderr || r.stdout);
      if (res.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
      if (res.is_error) return classify(String(res.result ?? res.subtype ?? ''));
      return answered(res.result, res.session_id ?? null, r);
    },
    load: (id) => {
      const [file] = files(join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects'), (n) => n === `${id}.jsonl`, 1);
      if (!file) return null;
      const texts = jsonLines(readFileSync(file, 'utf8'))
        .filter((e) => e.message?.role === 'assistant' && !e.isSidechain && Array.isArray(e.message.content))
        .map((e) => (e.message.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join(''));
      return texts.findLast((t) => t.trim()) ?? '';
    },
  },
  muse: {
    command: 'muse',
    loginArgs: ['login'],
    status: null,
    input: 'file',
    choose: ({ model, effort }) => [...(model ? ['--model', model] : []), ...(effort ? ['--reasoning-effort', effort] : [])],
    models: [],
    partial: (e) => (e.payload_type === 'run.output.delta' ? { text: String(e.payload?.text ?? '') } : null),
    args: ({ sessionId, promptFile, choice }) => ['exec', '--json', ...choice, '--session-id', sessionId, '--disable-shell', '--disable-write', '--disable-web-tools', '--prompt-file', promptFile],
    parse: (r) => {
      const events = jsonLines(r.stdout);
      const text = events.findLast((e) => e.payload_type === 'run.terminal.completed')?.payload?.text;
      const failed = events.findLast((e) => /^run\.terminal\./.test(e.payload_type ?? ''))?.payload;
      // 저장 위치가 공개되지 않아 나중에 다시 불러오는 것은 지원하지 않는다
      return text ? answered(text, null, r) : classify(String(failed?.message ?? failed?.error?.message ?? failed?.error ?? r.stderr));
    },
    load: null,
  },
  // 형식: https://antigravity.google/docs/cli/headless/ (Google 약관이 수정하지 않은 도구를 다른 화면에서 이렇게 실행하는 것을 허용한다)
  gemini: {
    command: 'agy',
    loginArgs: ['login'],
    status: { args: ['login', '--status'], loggedIn: (r) => r.code === 0 },
    input: 'stdin',
    checkFirst: true,
    encode: (text) => `${JSON.stringify({ event: 'user', message: { content: text } })}\n`,
    settings: { agentMode: '', permissions: { allow: [], ask: [], deny: ['command(*)', 'write_file(*)', 'read_file(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)'] } },
    // 모델 이름에 생각 깊이가 들어 있어(gemini-…-high) 모델을 고르면 깊이를 따로 넘기지 않는다
    choose: ({ model, effort }) => (model ? ['--model', model] : effort ? ['--effort', effort] : []),
    models: {
      args: ['models'],
      parse: (out) => out.split(/\r?\n/).flatMap((l) => {
        const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(l);
        return m && MODEL_ID.test(m[1]!) && m[1]!.includes('-') ? [{ id: m[1]!, name: m[2]! }] : [];
      }),
    },
    partial: (e) => (e.step_update?.step_type === 'agent_response' && e.step_update.text_delta ? { text: String(e.step_update.text_delta) } : null),
    args: ({ settingsFile, resume, choice }) => [
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', '--settings', settingsFile, ...choice, ...(resume ? ['--conversation', resume] : []),
    ],
    parse: (r) => {
      const res = jsonLines(r.stdout).findLast((e) => e.event === 'result')?.result;
      if (!res) return classify(r.stderr);
      return res.status === 'SUCCESS' ? answered(res.response, res.conversation_id ?? null, r) : classify(String(res.error || r.stderr || res.status));
    },
    // 지난 답변을 꺼내는 공식 방법이 없어 다시 불러오기는 지원하지 않는다
    load: null,
    resumable: true,
  },
};
