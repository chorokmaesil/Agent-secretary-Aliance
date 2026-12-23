// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/renderer/App';
import { entry, fakeApi } from './fake-api';

afterEach(cleanup);

describe('Output', () => {
  const open = async (api: ReturnType<typeof fakeApi>) => {
    render(<App api={api} />);
    await userEvent.click(screen.getByRole('button', { name: 'Output' }));
  };
  it('shows stored commands with their answers, filters, searches and deletes', async () => {
    const api = fakeApi({ history: [entry(), entry({ id: 'e2', agent: 'duet', prompt: '영상 기획', state: 'failed', answer: null, error: '사용량을 다 썼습니다' })] });
    await open(api);
    expect(await screen.findByRole('article', { name: 'Dots 답변' })).toHaveTextContent('저장된 답변');
    expect(screen.getByText('릴스 스크립트 초안')).toBeInTheDocument();
    expect(screen.getByText('Duet: 사용량을 다 썼습니다')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Duet' }));
    await waitFor(() => expect(screen.queryByText('릴스 스크립트 초안')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: '전체' }));
    await userEvent.type(screen.getByLabelText('기록 검색'), '저장된');
    await waitFor(() => expect(screen.queryByText('영상 기획')).toBeNull());
    await userEvent.click(await screen.findByRole('button', { name: 'Dots 릴스 스크립트 초안 기록 삭제' }));
    expect(api['history:remove']).toHaveBeenCalledWith('e1');
    expect(await screen.findByText('맞는 기록이 없습니다.')).toBeInTheDocument();
  });
  it('asks before deleting everything', async () => {
    const api = fakeApi({ history: [entry()] });
    await open(api);
    await userEvent.click(await screen.findByRole('button', { name: '모든 기록 삭제' }));
    expect(api['history:clear']).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '모든 기록 삭제 확인' }));
    expect(await screen.findByText(/아직 답변이 없습니다/)).toBeInTheDocument();
  });
  it('lets the user pick the report agent only after the settings are read, and prefers a quick one', async () => {
    const api = fakeApi({ statuses: (['pickle', 'dots', 'duet'] as const).map((id) => ({ id, mode: 'account', tool: 'ready', model: null, running: false })) });
    let ready!: () => void;
    api['report:get'].mockImplementationOnce(() => new Promise((r) => { ready = () => r({ on: false, time: '18:00', agent: null }); }));
    await open(api);
    const pick = screen.getByLabelText('리포트를 쓸 에이전트');
    expect(pick).toBeDisabled();
    await act(async () => ready());
    await waitFor(() => expect(pick).toHaveValue('dots'));
    await userEvent.selectOptions(pick, 'duet');
    await userEvent.click(screen.getByRole('button', { name: '지금 받기' }));
    expect(api['report:run']).toHaveBeenCalledWith('duet');
  });
  it('gets a daily report now, and saves the automatic schedule', async () => {
    const api = fakeApi();
    await open(api);
    await waitFor(() => expect(screen.getByRole('button', { name: '지금 받기' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '지금 받기' }));
    expect(api['report:run']).toHaveBeenCalledWith('dots'); // 처음에는 연결된 에이전트를 고른다
    expect(await screen.findByText('오늘 요약', undefined, { timeout: 4000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '매일 자동으로 받기' }));
    expect(api['report:set']).toHaveBeenLastCalledWith({ on: true, time: '18:00', agent: 'dots' });
    expect(await screen.findByText(/매일 18:00에 받습니다/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('리포트를 쓸 에이전트'), 'muse');
    expect(screen.getByRole('button', { name: '지금 받기' })).toBeDisabled(); // 연결 전
  });
});

describe('Instructions', () => {
  it('edits and saves an agent instruction', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Instructions' }));
    await user.click(await screen.findByRole('button', { name: 'Muse' }));
    const box = screen.getByLabelText('Muse 지침');
    await user.clear(box);
    await user.type(box, '새 뮤즈 지침');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(api['instructions:set']).toHaveBeenCalledWith(
      expect.objectContaining({ muse: { on: true, text: '새 뮤즈 지침' } }),
    );
    expect(await screen.findByText('저장했습니다.')).toBeInTheDocument();
  });

  it('toggles an instruction off', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Instructions' }));
    await user.click(await screen.findByRole('button', { name: /사용 중/ }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(api['instructions:set']).toHaveBeenCalledWith(
      expect.objectContaining({ common: expect.objectContaining({ on: false }) }),
    );
  });
});

describe('Console', () => {
  it('records send outcomes', async () => {
    const api = fakeApi({ sendResult: [{ agent: 'dots', result: { ok: true, mode: 'answer', answer: { text: 'a', truncated: false }, remoteId: 'u' }, entryId: 'e' }] });
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    await screen.findByRole('article', { name: 'Dots 답변' });
    await user.click(screen.getByRole('button', { name: 'Console' }));
    expect(await screen.findByText(/Dots의 답변을 받았습니다/)).toBeInTheDocument();
  });
});
