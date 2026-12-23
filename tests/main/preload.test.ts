import { vi } from 'vitest';
import { CHANNELS } from '../../src/main/ipc';

const exposed: Record<string, unknown> = {};
const invoke = vi.fn(async (..._args: unknown[]) => 'result');

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (key: string, value: unknown) => { exposed[key] = value; } },
  ipcRenderer: { invoke: (...args: unknown[]) => invoke(...args) },
}));

describe('preload', () => {
  it('exposes exactly the main-process channels as window.api', async () => {
    await import('../../src/preload/preload');
    const api = exposed.api as Record<string, (...a: unknown[]) => Promise<unknown>>;
    expect(Object.keys(api).sort()).toEqual([...CHANNELS].sort());
    await api['agents:send']!(['dots'], '해줘');
    expect(invoke).toHaveBeenCalledWith('agents:send', ['dots'], '해줘');
  });
});
