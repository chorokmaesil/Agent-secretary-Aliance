import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 공식 도구를 흉내 낸 실행 파일을 만든다. 출력 모양은 실제 codex 0.179.0과 claude 2.1.354를
 * 로컬 가짜 서버에 연결해 얻은 결과를 따른다. 받은 인자와 입력은 calls.jsonl에 남긴다.
 */
export function installFakeCli(dir: string, name: 'codex' | 'claude' | 'muse' | 'agy', home: string): void {
  mkdirSync(dir, { recursive: true });
  const js = join(dir, `${name}.cjs`);
  writeFileSync(js, `
const fs = require('fs'), path = require('path');
const name = ${JSON.stringify(name)}, home = ${JSON.stringify(home)}, args = process.argv.slice(2);
const has = (f) => fs.existsSync(path.join(home, f));
if (args[0] === 'login' && args[1] === '--status') process.exit(has('agy-in') ? 0 : 1);
if (args[0] === 'login' && args[1] === 'status') process.exit(has('codex-in') ? 0 : 1);
if (args[0] === 'auth' && args[1] === 'status') { console.log(JSON.stringify({ loggedIn: has('claude-in') }, null, 2)); process.exit(has('claude-in') ? 0 : 1); }
if (args[0] === 'login' || args[1] === 'login') { fs.writeFileSync(path.join(home, name + '-in'), ''); process.exit(0); }
if (args[0] === 'models') { console.log('gemini-4-neon-low Gemini Neon (Low)\\n...'); process.exit(0); }
if (args[0] === 'debug') { const m = (slug, display_name, visibility, priority) => ({ slug, display_name, visibility, priority }); console.log(JSON.stringify({ models: [m('gpt-b', 'B', 'list', 2), m('gpt-x', 'X', 'hide', 0), m('gpt-a', 'A', 'list', 1)] })); process.exit(0); }
if (name === 'agy' && !has('agy-in')) { setInterval(() => {}, 1000); return; } // 진짜 도구는 로그인 전에 답 없이 기다린다
let input = fs.readFileSync(0, 'utf8');
const pf = args.indexOf('--prompt-file'); if (pf >= 0) input = fs.readFileSync(args[pf + 1], 'utf8');
fs.appendFileSync(path.join(home, 'calls.jsonl'), JSON.stringify({ name, args, input, cwd: process.cwd(), key: process.env.OPENAI_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? process.env.GEMINI_API_KEY ?? null }) + '\\n');
const out = (o) => console.log(JSON.stringify(o));
if (has('hang')) { setInterval(() => {}, 1000); }
else if (has('limit')) {
  if (name === 'codex') { out({ type: 'thread.started', thread_id: 't' }); out({ type: 'turn.failed', error: { message: "You've hit your usage limit." } }); }
  else out({ type: 'result', is_error: true, result: "You've hit your session limit", session_id: 's' });
  process.exit(1);
}
else if (name === 'codex') {
  const id = '01a29bfa-ef70-7d52-a6e8-8d510206fde2', text = '코덱스 답변 <b>글자</b>\\n참고 https://source.test/doc';
  const d = path.join(home, 'sessions', '2026', '12', '22'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'rollout-x-' + id + '.jsonl'), JSON.stringify({ type: 'event_msg', payload: { type: 'task_complete', last_agent_message: text } }) + '\\n');
  out({ type: 'thread.started', thread_id: id }); out({ type: 'item.completed', item: { type: 'error', message: 'warn', severity: 'warning' } });
  out({ type: 'item.completed', item: { type: 'agent_message', text } }); out({ type: 'turn.completed', usage: {} });
} else if (name === 'claude') {
  const id = args[Math.max(args.indexOf('--session-id'), args.indexOf('--resume')) + 1], text = '클로드 답변\\n\\n[기억] 담백한 말투를 좋아한다';
  const d = path.join(home, 'projects', 'p'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, id + '.jsonl'), JSON.stringify({ message: { role: 'assistant', content: [{ type: 'text', text }] } }) + '\\n');
  for (const t of [text.slice(0, 4), text.slice(4)]) out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } }, parent_tool_use_id: null });
  out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: text, session_id: id });
} else if (name === 'agy') {
  // 출력 모양은 https://antigravity.google/docs/cli/headless/ 의 예시를 따른다
  const at = args.indexOf('--conversation'), old = at < 0 ? null : args[at + 1];
  if (old && has('agy-gone')) { out({ event: 'result', result: { conversation_id: '', status: 'ERROR', response: '', error: 'conversation not found' } }); process.exit(1); }
  const id = old ?? '055a398f-db14-4c5f-abbb-1bf03f8120a7';
  out({ event: 'init', conversation_id: id, init: {} });
  if (args.includes('--effort') && has('no-effort')) { out({ event: 'result', result: { status: 'ERROR', response: '', error: 'invalid model selection (--effort "low")' } }); process.exit(1); }
  out({ event: 'step_update', step_update: { step_type: 'agent_response', state: 'DONE', text_delta: '제미나이 답변' } });
  out({ event: 'result', result: { conversation_id: id, status: 'SUCCESS', response: '제미나이 답변\\n' } });
} else { out({ payload_type: 'run.output.delta', payload: { text: '뮤' } }); out({ payload_type: 'run.terminal.completed', payload: { text: '뮤즈 답변' } }); }
`);
  if (process.platform === 'win32') writeFileSync(join(dir, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`);
  else { writeFileSync(join(dir, name), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`); chmodSync(join(dir, name), 0o755); }
}
