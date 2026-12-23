import { contextBridge, ipcRenderer } from 'electron';

// sandbox preload는 다른 파일을 require할 수 없어서 채널 목록을 여기 직접 둔다.
// src/main/ipc.ts의 CHANNELS와 같아야 하며 tests/main/preload.test.ts가 확인한다.
const channels = [
  'agents:status', 'agents:send', 'agents:partial', 'agents:cancel', 'agents:open-web', 'agents:connect', 'agents:disconnect',
  'agents:check', 'agents:link', 'agents:terminal', 'pickle:copy-script', 'pickle:connect', 'pickle:copy-prompt',
  'instructions:get', 'instructions:set',
  'history:recent', 'history:search', 'history:get', 'history:remove', 'history:clear', 'history:check',
  'report:get', 'report:set', 'report:run',
  'models:get', 'models:list', 'models:set',
  'memory:list', 'memory:add', 'memory:remove',
  'todos:list', 'todos:add', 'todos:set-done', 'todos:remove', 'todos:lookup', 'todos:ask',
] as const;

const api = Object.fromEntries(
  channels.map((ch) => [ch, (...args: unknown[]) => ipcRenderer.invoke(ch, ...args)]),
);

contextBridge.exposeInMainWorld('api', api);
