import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, safeStorage, session } from 'electron';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentAdapter, Credential, Failure } from '../core/adapters/adapter';
import { CLI_PREFIX, CliAdapter, type ToolState } from '../core/adapters/cli-adapter';
import { CLI_TOOLS, type CliAgent } from '../core/adapters/cli-tools';
import { appsScript, isSheetUrl, pickleApiPrompt, picklePrompt, PickleSheetAdapter, type SheetLink } from '../core/adapters/pickle-sheet';
import { ClaudeAdapter } from '../core/adapters/claude-adapter';
import { ResponsesAdapter } from '../core/adapters/responses-adapter';
import { verifyKey } from '../core/adapters/verify-key';
import { webAdapter } from '../core/adapters/web-adapter';
import { findCommand, refreshPath, runCli } from '../core/cli-process';
import { ConversationIndex } from '../core/conversation-index';
import { HistoryStore } from '../core/history-store';
import { InstructionsStore } from '../core/instructions-store';
import { KeyStore } from '../core/key-store';
import { linkTool, powershell } from '../core/link-tool';
import { MemoryStore } from '../core/memory-store';
import { ModelStore } from '../core/model-store';
import { PROVIDERS } from '../core/providers';
import { SeenStore } from '../core/seen-store';
import { ReportStore } from '../core/report-store';
import { wikipediaLookup } from '../core/research';
import { TodoStore } from '../core/todo-store';
import type { AgentId } from '../core/types';
import { CHANNELS, createHandlers, type Handlers } from './ipc';
import { openPickleApp } from './pickle-app';
import { openTerminal } from './terminal';
import { openOutside, restrictPermissions } from './window-policy';

const APP_ID = 'com.agentalliance.app';
const LOOKUP_TIMEOUT_MS = 8000;
/** 맡긴 일의 답과 일일 리포트 시각을 확인하는 간격 */
const TICK_MS = 30_000;
const WATCH_MS = 5_000;
type ApiAgent = Exclude<AgentId, 'pickle' | 'gemini'>;

interface TestConfig { apiBase?: Record<ApiAgent, string>; wikipediaApi?: string; sheetUrl?: string; installer?: { file: string; args: string[] }; userData?: string }

/** 자동 검증(tests/e2e)용 설정. 설치된 앱에서는 읽지 않는다. */
function testConfig(): TestConfig {
  const path = process.env.AGENT_ALLIANCE_TEST_CONFIG;
  return !app.isPackaged && path ? (JSON.parse(readFileSync(path, 'utf8')) as TestConfig) : {};
}

const test = testConfig();
if (test.userData) app.setPath('userData', test.userData);

/** SDK 기본 주소를 환경 변수로 바꿔 키를 다른 서버로 보내게 할 수 없도록 항상 명시한다. */
const API_BASE: Record<ApiAgent, string> = test.apiBase ?? {
  dots: 'https://api.openai.com/v1',
  muse: 'https://api.meta.ai/v1',
  duet: 'https://api.anthropic.com',
};

// SDK와 공식 도구는 환경 변수에서 키·헤더·로그 설정을 읽는다. 다른 회사로 새거나, 계정 로그인 대신 유료 API로 결제되지 않게 지운다.
for (const name of Object.keys(process.env)) if (/^(OPENAI|ANTHROPIC)_|^(CODEX|META|GEMINI|GOOGLE)_API_KEY$|^AGY_/i.test(name)) delete process.env[name];

let win: BrowserWindow | null = null;

/** Chromium 네트워크를 써서 Windows의 프록시·인증서 설정을 따른다. 쿠키는 보내지 않는다. */
const apiFetch: typeof globalThis.fetch = (input, init) =>
  net.fetch(input instanceof URL ? input.href : (input as string | Request), { ...init, credentials: 'omit' });

function buildAdapters(keys: KeyStore, models: ModelStore, dataDir: string) {
  const opts = (id: ApiAgent) => ({
    credential: () => keys.get(id), baseURL: API_BASE[id], fetch: apiFetch, webSearch: PROVIDERS[id].api?.webSearch,
  });
  const api: Record<ApiAgent, AgentAdapter> = {
    dots: new ResponsesAdapter(opts('dots')),
    muse: new ResponsesAdapter(opts('muse')),
    duet: new ClaudeAdapter(opts('duet')),
  };
  const workDir = join(dataDir, 'workspace');
  const tool = (id: CliAgent) => new CliAdapter(CLI_TOOLS[id], () => findCommand(CLI_TOOLS[id].command), runCli, workDir, () => models.all()[id]);
  const tools: Record<CliAgent, CliAdapter> = { dots: tool('dots'), muse: tool('muse'), duet: tool('duet'), gemini: tool('gemini') };
  // 시트 주소와 token은 한 줄로 묶어 다른 키와 같이 암호화해 둔다
  const link = (): SheetLink | null => {
    const [url, token] = keys.get('pickle')?.key.split('#') ?? [];
    return url && token ? { url, token } : null;
  };
  const pickle = new PickleSheetAdapter({ link, fetch: apiFetch });

  const states: Partial<Record<AgentId, ToolState>> = {};
  let checking: Promise<void> | null = null;
  const linking = new Map<AgentId, AbortController>();
  app.on('will-quit', () => linking.forEach((a) => a.abort()));
  /** 연결 코드를 복사한 뒤 웹 앱 주소를 넣을 때까지 기억한다 */
  let newToken: string | null = null;

  return {
    adapterFor: (id: AgentId): AgentAdapter => {
      if (id === 'pickle') return pickle;
      if (id !== 'gemini' && keys.get(id)) return api[id];
      return states[id] === 'ready' ? tools[id] : webAdapter;
    },
    load: (id: AgentId, remoteId: string) => {
      if (id === 'pickle') return pickle.load(remoteId);
      return id === 'gemini' || remoteId.startsWith(CLI_PREFIX) ? tools[id].load(remoteId) : api[id].load(remoteId);
    },
    syncPickle: (ids: string[]) => pickle.sync(ids),
    listModels: (id: CliAgent) => tools[id].models(),
    toolStates: () => ({ ...states, pickle: link() ? 'ready' as const : 'not-installed' as const }),
    checkTools: () => (checking ??= (async () => {
      const check = (ids: CliAgent[]) => Promise.all(ids.map(async (id) => { states[id] = await tools[id].state(); }));
      const all = Object.keys(tools) as CliAgent[];
      await check(all);
      // PATH를 새로 읽는 데 몇 초 걸리므로, 찾지 못한 도구가 있을 때만 읽고 다시 찾는다
      const missing = all.filter((id) => states[id] === 'not-installed');
      if (missing.length) { await refreshPath(runCli); await check(missing); }
    })().finally(() => { checking = null; })),
    link: async (id: AgentId): Promise<{ ok: true } | Failure> => {
      if (id === 'pickle') return { ok: false, reason: 'error' };
      linking.get(id)?.abort();
      const abort = new AbortController();
      linking.set(id, abort);
      mkdirSync(workDir, { recursive: true });
      const spec = CLI_TOOLS[id];
      try {
        const r = await linkTool({
          find: () => findCommand(spec.command), installer: test.installer ?? powershell(PROVIDERS[id].tool!.install), refresh: () => refreshPath(runCli),
          loginArgs: spec.loginArgs, hasStatus: spec.status !== null, state: () => tools[id].state(), run: runCli, cwd: workDir,
        }, abort.signal);
        if (r.ok) tools[id].markLinked();
        states[id] = await tools[id].state();
        return r;
      } finally {
        if (linking.get(id) === abort) linking.delete(id);
      }
    },
    /** 이용자가 보이는 창에서 직접 로그인한다 */
    markLinked: (id: AgentId) => { if (id !== 'pickle') tools[id].markLinked(); },
    pickle: {
      copyScript: () => clipboard.writeText(appsScript((newToken ??= link()?.token ?? randomBytes(24).toString('hex')))),
      connect: async (url: string): Promise<{ ok: true } | Failure> => {
        if (!isSheetUrl(url) && url !== test.sheetUrl) return { ok: false, reason: 'error', detail: '웹 앱 주소가 아닙니다. https://script.google.com/… /exec 형태의 주소를 넣어 주세요' };
        const token = newToken ?? link()?.token;
        if (!token) return { ok: false, reason: 'error', detail: '1번에서 연결 코드를 먼저 복사해 시트에 붙여넣어 주세요' };
        const r = await pickle.ping({ url, token });
        if (!r.ok) return r;
        keys.set('pickle', { key: `${url}#${token}`, model: 'sheet' });
        newToken = null;
        return { ok: true };
      },
      copyPrompt: async (): Promise<{ ok: true; outdated?: boolean } | Failure> => {
        const l = link();
        if (!l) return { ok: false, reason: 'not-connected' };
        const r = await pickle.ping(l);
        if (!r.ok) return r;
        clipboard.writeText(r.tools ? pickleApiPrompt(l, r.sync) : picklePrompt(r.sheetUrl));
        void openPickleApp(runCli); // 설치되어 있으면 바로 붙여넣을 수 있게 연다
        return { ok: true, outdated: !r.sync };
      },
    },
  };
}

async function checkKey(id: AgentId, credential: Credential): Promise<Failure | null> {
  if (id === 'pickle' || id === 'gemini') return { ok: false, reason: 'error' };
  return verifyKey(id === 'duet' ? 'claude' : 'openai', API_BASE[id], credential, apiFetch);
}

function registerIpc(handlers: Handlers): void {
  for (const ch of CHANNELS) {
    ipcMain.handle(ch, (event, ...args: unknown[]) => {
      // 우리 앱 화면에서 온 요청만 받는다.
      if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('unauthorized sender');
      return (handlers[ch] as (...a: unknown[]) => unknown)(...args);
    });
  }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Agent Alliance',
    backgroundColor: '#F1F3F9',
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl && !app.isPackaged) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));

  // 메인 창을 닫으면 진행 중인 요청이 있어도 앱을 끝낸다.
  win.on('closed', () => { win = null; app.quit(); });
}

function start(): void {
  app.setAppUserModelId(APP_ID);
  if (app.isPackaged) Menu.setApplicationMenu(null);
  restrictPermissions(session.defaultSession);
  // 맞춤법 사전을 받으려고 Google 서버에 접속하지 않게 한다(창의 spellcheck: false만으로는 막히지 않는다).
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);

  // Linux에서 자동 검증할 때만: 키 저장소가 없는 환경에서도 저장 흐름을 확인한다.
  if (test.userData && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);

  const dataDir = app.getPath('userData');
  const keys = new KeyStore(join(dataDir, 'keys.json'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b),
  });
  const models = new ModelStore(join(dataDir, 'models.json'));
  const adapters = buildAdapters(keys, models, dataDir);
  const backend = createHandlers({
    ...adapters,
    openTerminal: (id) => {
      if (id === 'pickle') return;
      adapters.markLinked(id);
      const file = findCommand(CLI_TOOLS[id].command);
      openTerminal(file ? { file, args: CLI_TOOLS[id].loginArgs } : { script: PROVIDERS[id].tool!.install });
    },
    keys,
    models,
    verifyKey: checkKey,
    instructions: new InstructionsStore(join(dataDir, 'instructions.json')),
    conversations: new ConversationIndex(join(dataDir, 'conversations.json')),
    history: new HistoryStore(join(dataDir, 'history')),
    seen: new SeenStore(join(dataDir, 'pickle-seen.json')),
    report: new ReportStore(join(dataDir, 'report.json')),
    memories: new MemoryStore(join(dataDir, 'memory.json')),
    todos: new TodoStore(join(dataDir, 'todos.json')),
    lookup: wikipediaLookup(
      (url) => net.fetch(url, {
        credentials: 'omit',
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        headers: { 'Api-User-Agent': `AgentAlliance/${app.getVersion()} (desktop app)` },
      }),
      test.wikipediaApi,
    ),
    now: () => new Date().toISOString(),
    openWeb: (id, text) => {
      if (text) clipboard.writeText(text); // 보낼 내용이 없으면 사용자의 클립보드를 건드리지 않는다
      const site = () => openOutside(PROVIDERS[id].web.url);
      if (id === 'pickle') void openPickleApp(runCli).then((opened) => { if (!opened) site(); });
      else site();
    },
  });
  registerIpc(backend);
  // 도구의 로그인 상태를 안 뒤에 시작해야 연결된 에이전트를 놓치지 않는다
  void adapters.checkTools().finally(() => {
    const tick = () => void backend.tick().catch(() => {});
    tick();
    setInterval(tick, TICK_MS);
    setInterval(() => void backend.watch().catch(() => {}), WATCH_MS);
  });
  createWindow();
}

if (!app.requestSingleInstanceLock()) {
  app.quit(); // 이미 실행 중이면 아무것도 준비하지 않고 끝낸다(기존 창이 앞으로 나온다)
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch((e: unknown) => {
    // 시작 중 오류로 창 없이 프로세스만 남지 않게 한다.
    dialog.showErrorBox('Agent Alliance를 시작하지 못했습니다', `앱을 다시 실행해 주세요. 문제가 계속되면 문의해 주세요.\n\n${e instanceof Error ? e.message : String(e)}`);
    app.quit();
  });
}
