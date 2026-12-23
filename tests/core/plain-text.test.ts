import { plainText } from '../../src/core/plain-text';

describe('plainText', () => {
  it.each([
    ['# 제목 #\n\n**굵게** 그리고 *기울임* `코드`', '제목\n\n굵게 그리고 기울임 코드'],
    ['- 하나\n  * 둘\n1. 셋\n- [ ] 남음\n- [x] 끝', '• 하나\n  • 둘\n1. 셋\n☐ 남음\n☑ 끝'],
    ['| 이름 | 값 |\n|---|:--:|\n| **가** | 1 |', '이름 · 값\n가 · 1'],
    ['> 인용\n\n---\n\n끝', '인용\n\n끝'],
    ['[문서](https://a.test/x) [https://b.test](https://b.test)', '문서 (https://a.test/x) https://b.test'],
    ['```js\n# 그대로 **코드**\n```\n끝', '# 그대로 **코드**\n끝'],
  ])('turns %j into plain text', (md, text) => expect(plainText(md)).toBe(text));

  it.each(['2*3*4 = 24', 'snake_case_name __init__', 'a * b * c', '#해시태그', '<b>글자</b>', '가 | 나', '-5도', '`a*b*c`'.slice(1, -1)])('leaves %j alone', (s) => expect(plainText(s)).toBe(s));
  it('copes with an answer that is still being written', () => expect(plainText('**굵')).toBe('**굵'));
});
