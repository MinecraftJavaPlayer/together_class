export type UserActivityStatus = 'online' | 'battle' | 'learning' | 'quiz' | 'offline';

export interface UserProfile {
  id: string;
  email: string;
  password?: string;
  name: string;
  role: 'student' | 'teacher';
  nativeLang: string;
  points: number;
  avatarUrl?: string;
  avatarEmoji?: string;
  friendCode?: string;
  friends?: string[];
  classId?: string;
  activityStatus?: UserActivityStatus;
  activityLabel?: string;
  lastActiveAt?: number;
  completedModules: {
    translate: boolean;
    interpret: boolean;
    debate: boolean;
    persona: boolean;
    dictation: boolean;
    writing: boolean;
  };
  isPlacementCompleted?: boolean;
  seasonHistory: Array<{
    seasonKey: string;
    finalPoints: number;
    highestRankName: string;
  }>;
}

export const INITIAL_USERS: UserProfile[] = [
  {
    id: 'student-master-1',
    email: 'master@dahamkke.kr',
    name: '김도윤',
    role: 'student',
    nativeLang: 'ko',
    points: 6200,
    avatarEmoji: '🦁',
    friendCode: 'DK7M4A92',
    activityStatus: 'battle',
    activityLabel: '1v1 랭크전 배틀 중',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [{ seasonKey: '2026-11', finalPoints: 6000, highestRankName: '그랜드마스터' }],
  },
  {
    id: 'student-expert-1',
    email: 'expert@dahamkke.kr',
    name: '이지우',
    role: 'student',
    nativeLang: 'ko',
    points: 5600,
    avatarEmoji: '🦊',
    friendCode: 'JW3K8P51',
    activityStatus: 'learning',
    activityLabel: '교과서 학습 중',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [],
  },
  {
    id: 'student-diamond-1',
    email: 'diamond@dahamkke.kr',
    name: '박서연',
    role: 'student',
    nativeLang: 'ko',
    points: 4600,
    avatarEmoji: '🐼',
    friendCode: 'SY9R2B64',
    activityStatus: 'online',
    activityLabel: '로비 접속 중',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [],
  },
  {
    id: 'student-plat-2',
    email: 'plat2@dahamkke.kr',
    name: '최하은',
    role: 'student',
    nativeLang: 'ko',
    points: 3100,
    avatarEmoji: '🐰',
    friendCode: 'HE5T1N83',
    activityStatus: 'quiz',
    activityLabel: '10문항 평가 풀이 중',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [],
  },
  {
    id: 'student-plat-1',
    email: 'plat1@dahamkke.kr',
    name: '송유진',
    role: 'student',
    nativeLang: 'ko',
    points: 2750,
    avatarEmoji: '🐱',
    friendCode: 'YJ6V4C27',
    activityStatus: 'online',
    activityLabel: '로비 접속 중',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [],
  },
  {
    id: 'student-gold-1',
    email: 'gold@dahamkke.kr',
    name: '안나',
    role: 'student',
    nativeLang: 'ru',
    points: 1850,
    avatarEmoji: '🐻',
    friendCode: 'AN8W3Q19',
    activityStatus: 'offline',
    activityLabel: '오프라인',
    isPlacementCompleted: true,
    completedModules: { translate: true, interpret: true, debate: true, persona: true, dictation: true, writing: true },
    seasonHistory: [],
  },
];

export function isGuestUser(user?: UserProfile | null): boolean {
  if (!user) return true;
  return (
    user.id === 'guest' ||
    user.id.startsWith('guest') ||
    user.email === 'guest@dahamkke.kr'
  );
}

export function isAllLearningCompleted(user: UserProfile): boolean {
  if (!user || !user.completedModules) return false;
  const m = user.completedModules;
  return m.translate || m.interpret || m.debate || m.persona || m.dictation || m.writing;
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_DIGITS = '23456789';
const CODE_ALPHANUM = CODE_LETTERS + CODE_DIGITS;

/**
 * Generates an 8-character alphanumeric profile friend code guaranteed to contain both letters and numbers.
 */
export function generateProfileFriendCode(seed?: string): string {
  let hash = 2166136261;
  const src = seed || `${Date.now()}_${Math.random()}`;
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const nextInt = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return Math.abs(hash);
  };

  return [
    CODE_LETTERS[nextInt() % CODE_LETTERS.length],
    CODE_DIGITS[nextInt() % CODE_DIGITS.length],
    CODE_LETTERS[nextInt() % CODE_LETTERS.length],
    CODE_DIGITS[nextInt() % CODE_DIGITS.length],
    CODE_ALPHANUM[nextInt() % CODE_ALPHANUM.length],
    CODE_LETTERS[nextInt() % CODE_LETTERS.length],
    CODE_DIGITS[nextInt() % CODE_DIGITS.length],
    CODE_ALPHANUM[nextInt() % CODE_ALPHANUM.length],
  ].join('');
}
