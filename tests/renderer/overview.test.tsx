// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DispatchOutcome } from '../../src/core/dispatch';
import { App } from '../../src/renderer/App';
import { entry, fakeApi } from './fake-api';

afterEach(cleanup);

describe('Overview', () => {
  it('sends the typed command to the selected agents', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    const box = screen.getByLabelText(/Prompt/);
    await user.clear(box);
    await user.type(box, '릴스 만들어줘');
    // 기본 선택: 없음. Pickle과 Dots를 선택한다.
    await user.click(screen.getByRole('button', { name: 'Pickle 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: '보내기' }));
    expect(api['agents:send'].mock.calls).toEqual([[['pickle'], '릴스 만들어줘', true], [['dots'], '릴스 만들어줘', true]]);
  });

  it('shows the answer as plain text while it is being written', async () => {
    const api = fakeApi();
    api['agents:send'].mockImplementation(() => new Promise(() => {}));
    api['agents:partial'].mockResolvedValue([{ agent: 'dots', kind: 'report', entryId: 'r', text: '리포트' }, { agent: 'dots', kind: 'chat', entryId: 'c', text: '## 제목\n**쓰는 중**' }]);
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: '보내기' }));
    expect(await screen.findByText((_, el) => el?.className === 'answer-text' && el.textContent === '제목\n쓰는 중')).toBeVisible();
  });

  it('sends to a free agent while another is still writing, and shows only the agents picked last', async () => {
    const api = fakeApi({ history: [entry({ id: 'old', agent: 'gemini', answer: '제미나이의 옛 답변' })] });
    const answer = (agent: 'dots' | 'duet', text: string) => [{ agent, entryId: agent, result: { ok: true as const, mode: 'answer' as const, answer: { text, truncated: false }, remoteId: null } }];
    let finishDots!: () => void;
    api['agents:send'].mockImplementation(([id]) => (id === 'dots' ? new Promise((r) => { finishDots = () => r(answer('dots', '늦은 답변')); }) : Promise.resolve(answer('duet', '빠른 답변'))));
    render(<App api={api} />);
    const user = userEvent.setup();
    expect(await screen.findByText('제미나이의 옛 답변')).toBeVisible();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    expect(screen.queryByText('제미나이의 옛 답변')).toBeNull(); // 고르지 않은 에이전트의 답은 숨긴다
    await user.click(screen.getByRole('button', { name: '보내기' }));
    await user.click(screen.getByRole('button', { name: 'Duet 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: '보내기' }));
    expect(await screen.findByText('빠른 답변')).toBeVisible(); // Dots를 기다리지 않는다
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: '보내기' })); // Duet에게만 다시
    await act(async () => finishDots());
    expect(await screen.findByText('빠른 답변')).toBeVisible();
    expect(screen.queryByText('늦은 답변')).toBeNull();
    expect(api['agents:send'].mock.calls.map((c) => c[0])).toEqual([['dots'], ['duet'], ['duet']]);
  });

  it('picks the model and depth from the small icon on a connected card', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Dots 모델과 생각 깊이' }));
    await user.selectOptions(await screen.findByLabelText('생각 깊이'), '깊게');
    await screen.findByRole('option', { name: '모델 하나' });
    await user.selectOptions(screen.getByLabelText('모델'), 'm-1');
    expect(api['models:set'].mock.calls).toEqual([['dots', { model: null, effort: 'high' }], ['dots', { model: 'm-1', effort: 'high' }]]);
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('생각 깊이')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pickle 모델과 생각 깊이' })).toBeNull();
  });

  it('shows a message and calls nothing for a blank command', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText(/Prompt/));
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    expect(await screen.findByText('명령을 입력해 주세요.')).toBeInTheDocument();
    expect(api['agents:send']).not.toHaveBeenCalled();
  });

  it('shows a message when no agent is selected', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    expect(await screen.findByText('보낼 에이전트를 한 명 이상 선택해 주세요.')).toBeInTheDocument();
    expect(api['agents:send']).not.toHaveBeenCalled();
  });

  it('shows each answer as it arrives, as plain text with links', async () => {
    const api = fakeApi();
    let finishDuet!: (o: DispatchOutcome[]) => void;
    api['agents:send'].mockImplementation(async ([id]) => {
      if (id === 'duet') return new Promise((r) => { finishDuet = r; });
      if (id === 'muse') return [{ agent: 'muse', result: { ok: false, reason: 'no-credit' }, entryId: 'a' }];
      return [{ agent: 'dots', result: { ok: true, mode: 'answer', answer: { text: '<b>굵게</b> 참고 https://a.test/1 끝', truncated: false }, remoteId: 'r' }, entryId: 'b' }];
    });
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    for (const n of ['Dots', 'Muse', 'Duet']) await user.click(screen.getByRole('button', { name: `${n} 대상으로 선택` }));
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    const answer = await screen.findByRole('article', { name: 'Dots 답변' });
    expect(answer).toHaveTextContent('<b>굵게</b> 참고 https://a.test/1 끝');
    expect(within(answer).getByRole('link')).toHaveAttribute('href', 'https://a.test/1');
    expect(screen.getByText(/Muse: API 사용 금액이 부족합니다/)).toBeInTheDocument();
    expect(screen.getByText('Duet 답변을 기다리고 있습니다.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '중지' }));
    expect(api['agents:cancel']).toHaveBeenCalledWith(['duet']);
    await act(async () => finishDuet([{ agent: 'duet', result: { ok: true, mode: 'answer', answer: { text: '끝', truncated: true }, remoteId: null }, entryId: null }]));
    const duet = screen.getByRole('article', { name: 'Duet 답변' });
    expect(duet).toHaveTextContent('중간에 끊겼습니다');
    expect(duet).toHaveTextContent('저장하지 못했습니다');
  });

  it('offers copy-and-open for an agent that is not connected yet', async () => {
    const api = fakeApi({ sendResult: [{ agent: 'muse', result: { ok: true, mode: 'web', text: '지침\n\n해줘' }, entryId: 'c' }] });
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Muse 대상으로 선택' }));
    await user.click(screen.getByRole('button', { name: /보내기/ }));
    expect(await screen.findByText(/연결되지 않아 보내지 않았습니다/)).toBeInTheDocument();
    expect(api['agents:open-web']).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '복사하고 Meta AI 열기' }));
    expect(api['agents:open-web']).toHaveBeenCalledWith('muse', '지침\n\n해줘');
    expect(await screen.findByText(/붙여넣어/)).toBeInTheDocument();
  });

  it('opens the real service from a card, with the composed command if there is one', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Duet 웹 열기' }));
    expect(api['agents:open-web']).toHaveBeenLastCalledWith('duet', '');
    await user.type(screen.getByLabelText(/Prompt/), '해줘');
    await user.click(screen.getByRole('button', { name: 'Duet 웹 열기' }));
    expect(api['agents:open-web']).toHaveBeenLastCalledWith('duet', expect.stringMatching(/[\s\S]+\n해줘$/));
  });

  it('shows status chips from the main process', async () => {
    render(<App api={fakeApi()} />);
    await waitFor(() => expect(screen.getByTestId('status-muse')).toHaveTextContent('연결 필요'));
    expect(screen.getByTestId('status-pickle')).toHaveTextContent('연결 필요');
    expect(screen.getByTestId('status-duet')).toHaveTextContent('RUNNING');
    expect(screen.getByTestId('status-dots')).toHaveTextContent('IDLE');
  });

  it('previews the composed prompt for the first selected agent', async () => {
    render(<App api={fakeApi()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Dots 대상으로 선택' }));
    const preview = await screen.findByRole('group', { name: '전송 미리보기' });
    expect(preview).not.toHaveAttribute('open'); // 처음에는 접혀 있다
    await user.click(within(preview).getByText(/실제로 Dots에게/));
    expect(preview).toHaveAttribute('open');
    expect(within(preview).getByText('Dots 지침')).toBeInTheDocument();
    expect(within(preview).getByText('공통 지침')).toBeInTheDocument();
  });

  it('always has an output window: empty, then the latest stored answers', async () => {
    const { unmount } = render(<App api={fakeApi()} />);
    expect(within(screen.getByRole('region', { name: '결과' })).getByText(/답변/, { selector: '.empty' })).toBeInTheDocument();
    unmount();
    render(<App api={fakeApi({ history: [entry()] })} />);
    const output = screen.getByRole('region', { name: '결과' });
    expect(await within(output).findByRole('article', { name: 'Dots 답변' })).toHaveTextContent('저장된 답변');
    expect(within(output).getByText('릴스 스크립트 초안')).toBeInTheDocument();
  });

  it('marks answers that arrive while another screen is open, and shows them in the output window', async () => {
    const api = fakeApi();
    render(<App api={api} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Memory' }));
    const now = new Date(Date.now() + 1000).toISOString();
    api.push(entry({ kind: 'report', prompt: '일일 리포트', answer: '오늘 요약', at: now, endedAt: now }));
    expect(await screen.findByLabelText('새 답변 1개', undefined, { timeout: 4000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Overview' }));
    expect(screen.getByRole('article', { name: 'Dots 답변' })).toHaveTextContent('오늘 요약');
  });
});
