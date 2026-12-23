import type { AgentId } from '../../core/types';

// 직접 그린 캐릭터. 각 회사의 로고나 공식 이미지가 아니다(docs/service-terms.md).
export function AgentArt({ id, size = 88 }: { id: AgentId; size?: number }) {
  const common = { viewBox: '0 0 100 100', width: size, height: size, 'aria-hidden': true } as const;
  switch (id) {
    case 'pickle':
      return (
        <svg {...common}>
          <path d="M20 38c0-14 14-20 30-14 16-6 30 0 30 14 0 8-3 12-5 16 4 8 2 28-12 30H36C22 82 16 62 25 54c-3-4-5-8-5-16z" fill="#5FAE3B" />
          <ellipse cx="38" cy="50" rx="7" ry="10" fill="#1E2A14" /><ellipse cx="62" cy="50" rx="7" ry="10" fill="#1E2A14" />
          <circle cx="40" cy="46" r="2.4" fill="#fff" /><circle cx="64" cy="46" r="2.4" fill="#fff" />
        </svg>
      );
    case 'dots':
      return (
        <svg {...common}>
          <path d="M22 58c-4-14 6-26 18-26 4-6 16-6 20 0 12 0 22 12 18 26 4 8-2 20-14 20H36C24 78 18 66 22 58z" fill="#DFDCEE" />
          <path d="M28 34c2-12 18-16 30-12 8 2 14 8 14 14-14 4-30 4-44-2z" fill="#26386B" />
          <ellipse cx="42" cy="56" rx="4" ry="6" fill="#26233A" /><ellipse cx="60" cy="56" rx="4" ry="6" fill="#26233A" />
        </svg>
      );
    case 'muse':
      return (
        <svg {...common}>
          <path d="M26 84V52c0-16 10-26 24-26s24 10 24 26v32z" fill="#DCCBAE" />
          <ellipse cx="50" cy="50" rx="15" ry="14" fill="#F3E5CE" />
          <circle cx="45" cy="49" r="2.2" fill="#3A2E22" /><circle cx="55" cy="49" r="2.2" fill="#3A2E22" />
          <path d="M46 56q4 3 8 0" stroke="#3A2E22" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'duet':
      return (
        <svg {...common}>
          <path d="M24 52c0-18 12-26 26-26s26 8 26 26v26c0 4-3 6-6 6H30c-3 0-6-2-6-6z" fill="#D98A3D" />
          <path d="M36 50c4-8 9 8 14 0s9 8 14 0" stroke="#3A2210" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <circle cx="42" cy="38" r="3" fill="#3A2210" /><circle cx="58" cy="38" r="3" fill="#3A2210" />
        </svg>
      );
    case 'gemini':
      return (
        <svg {...common}>
          <path d="M42 84V48c0-12 8-20 20-20s20 8 20 20v30c0 4-2 6-6 6z" fill="#A9CDEB" />
          <path d="M18 84V56c0-13 8-21 20-21s20 8 20 21v22c0 4-2 6-6 6z" fill="#4A8FD0" />
          <circle cx="32" cy="55" r="3" fill="#14283C" /><circle cx="45" cy="55" r="3" fill="#14283C" />
          <path d="M34 64q5 4 9 0" stroke="#14283C" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <circle cx="66" cy="46" r="2.6" fill="#14283C" /><circle cx="75" cy="46" r="2.6" fill="#14283C" />
        </svg>
      );
  }
}
