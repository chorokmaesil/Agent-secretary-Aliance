// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { App } from '../../src/renderer/App';
import { entry, fakeApi } from './fake-api';

afterEach(() => { cleanup(); vi.useRealTimers(); });

// Review Important #2
it('does not stack status polls while one is still pending', async () => {
  vi.useFakeTimers();
  const api = fakeApi();
  api['agents:status'].mockImplementation(() => new Promise(() => {}));
  render(<App api={api} />);
  await act(async () => { vi.advanceTimersByTime(10_000); });
  expect(api['agents:status']).toHaveBeenCalledTimes(1);
});

// Review Important #5
it('keeps the send locked when leaving Overview mid-send', async () => {
  const api = fakeApi();
  let finish!: () => void;
  api['agents:send'].mockImplementation(() => new Promise((r) => { finish = () => r([]); }));
  render(<App api={api} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/Prompt/), '해줘');
  await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
  await user.click(screen.getByRole('button', { name: /보내기/ }));
  await user.click(screen.getByRole('button', { name: 'Console' }));
  await user.click(screen.getByRole('button', { name: 'Overview' }));
  expect(screen.getByRole('button', { name: '답변 기다리는 중…' })).toBeDisabled();
  await act(async () => { finish(); });
  expect(await screen.findByRole('button', { name: '보내기' })).toBeEnabled();
});

describe('Agents', () => {
  it('links with one button, shows progress and offers a fallback when it fails', async () => {
    const api = fakeApi();
    const user = await open(api);
    let finish!: (r: { ok: false; reason: 'error'; detail: string }) => void;
    api['agents:link'].mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    await user.click(await screen.findByRole('button', { name: 'Gemini 연동하기' }));
    expect(api['agents:link']).toHaveBeenCalledWith('gemini');
    expect(screen.getByText(/브라우저가 열리면 로그인/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gemini 로그인 창 다시 열기' })).toBeInTheDocument();
    await act(async () => finish({ ok: false, reason: 'error', detail: '로그인이 끝나지 않았습니다' }));
    expect(screen.getByRole('alert')).toHaveTextContent('로그인이 끝나지 않았습니다');
    await user.click(screen.getByRole('button', { name: '창을 열어 직접 진행하기' }));
    expect(api['agents:terminal']).toHaveBeenCalledWith('gemini');
    expect(screen.queryByRole('button', { name: 'Dots 연동하기' })).toBeNull(); // 이미 연결됨
  });
  it('checks again when the window gets focus, not on every render', async () => {
    const api = fakeApi();
    await open(api);
    await screen.findByRole('button', { name: 'Muse 연동하기' });
    expect(api['agents:check']).toHaveBeenCalledTimes(1); // 화면이 다시 그려질 때마다 확인하지 않는다
    const before = 1;
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(api['agents:check'].mock.calls.length).toBeGreaterThan(before));
  });
  it('connects Pickle through the sheet address and shows why it failed', async () => {
    const api = fakeApi();
    api['pickle:connect'].mockResolvedValueOnce({ ok: false, reason: 'error', detail: '웹 앱 주소가 아닙니다' });
    const user = await open(api);
    await user.click(await screen.findByRole('button', { name: 'Pickle 연결 방법' }));
    await user.click(screen.getByRole('button', { name: '연결 코드 복사' }));
    expect(api['pickle:copy-script']).toHaveBeenCalled();
    await user.type(screen.getByLabelText('웹 앱 주소'), 'https://x');
    await user.click(screen.getByRole('button', { name: '연결' }));
    expect(await screen.findByText(/웹 앱 주소가 아닙니다/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '연결' }));
    expect(await screen.findByText(/시트에 연결했습니다/)).toBeInTheDocument();
  });
  const open = async (api: ReturnType<typeof fakeApi>) => {
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Agents' }));
    return user;
  };
  it('registers a key with the default model and hides the form', async () => {
    const api = fakeApi();
    const user = await open(api);
    await user.click(await screen.findByRole('button', { name: 'Muse API 키 등록' }));
    expect(screen.getByLabelText('API 키')).toHaveAttribute('type', 'password');
    await user.type(screen.getByLabelText('API 키'), 'sk-12345678');
    await user.click(screen.getByRole('button', { name: '확인하고 연결' }));
    expect(api['agents:connect']).toHaveBeenCalledWith('muse', 'sk-12345678', 'muse-spark-1.3');
    await screen.findByText(/연결했습니다/);
    expect(screen.queryByLabelText('API 키')).toBeNull();
  });
  it('keeps the form open and says why when the key is rejected', async () => {
    const api = fakeApi();
    api['agents:connect'].mockResolvedValue({ ok: false, reason: 'invalid-key' });
    const user = await open(api);
    await user.click(await screen.findByRole('button', { name: 'Muse API 키 등록' }));
    await user.type(screen.getByLabelText('API 키'), 'sk-12345678');
    await user.click(screen.getByRole('button', { name: '확인하고 연결' }));
    expect(await screen.findByText(/키가 올바르지 않습니다/)).toBeInTheDocument();
    expect(screen.getByLabelText('API 키')).toBeInTheDocument();
  });
  it('deletes a key after confirmation, and offers no key for Pickle', async () => {
    const api = fakeApi();
    const user = await open(api);
    await user.click(await screen.findByRole('button', { name: 'Duet 키 삭제' }));
    expect(api['agents:disconnect']).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Duet 키 삭제 확인' }));
    expect(api['agents:disconnect']).toHaveBeenCalledWith('duet');
    expect(screen.queryByRole('button', { name: /Pickle API/ })).toBeNull();
  });
});

it('replaces a handed-over request with the answer when it arrives', async () => {
  const waiting = entry({ agent: 'pickle', state: 'waiting', answer: null, endedAt: null });
  const api = fakeApi({ history: [waiting], sendResult: [{ agent: 'pickle', entryId: 'e1', result: { ok: true, mode: 'pending', remoteId: 'r1' } }] });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    render(<App api={api} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Pickle 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    expect(await screen.findByText(/Pickle: 맡겼습니다/)).toBeInTheDocument();
    api.push(entry({ agent: 'pickle', answer: '피클이 찾은 답' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(await screen.findByText('피클이 찾은 답')).toBeInTheDocument();
  } finally { vi.useRealTimers(); }
});

it('hides the suggestion marks in an answer and saves only what the user picks', async () => {
  const text = '답변입니다\n\n[기억] 고양이를 키운다\n[기억] 서울에 산다';
  const api = fakeApi({ sendResult: [{ agent: 'dots', result: { ok: true, mode: 'answer', answer: { text, truncated: false }, remoteId: 'r' }, entryId: 'e' }] });
  render(<App api={api} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: /이전 대화에 이어서/ }));
  await user.type(screen.getByLabelText(/Prompt/), '해줘');
  await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
  await user.click(screen.getByRole('button', { name: /보내기/ }));
  await user.click(await screen.findByRole('button', { name: '고양이를 키운다 기억하기' }));
  expect(api['agents:send']).toHaveBeenCalledWith(['dots'], '해줘', false);
  expect(api['memory:add'].mock.calls).toEqual([['고양이를 키운다', 'dots']]);
  expect(screen.getByRole('article', { name: 'Dots 답변' })).not.toHaveTextContent('[기억]');
  await user.click(screen.getByRole('button', { name: 'Memory' }));
  await user.click(await screen.findByRole('button', { name: '고양이를 키운다 기억 삭제' }));
  expect(await screen.findByText(/아직 기억이 없습니다/)).toBeInTheDocument();
});
