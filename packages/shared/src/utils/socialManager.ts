import { UserProfile, UserActivityStatus } from '../constants/userStore';
import { getCurrentUser, getAllUsers, saveCurrentUser } from './userPointsManager';

export interface Classroom {
  id: string;
  code: string; // Random unique 6-digit numeric code (e.g., "482915")
  name: string;
  photoUrl?: string;
  photoEmoji?: string;
  teacherId: string;
  teacherName: string;
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

const CLASSROOMS_STORAGE_KEY = 'dahamkke_classrooms_v1';
const SOCIAL_CHANNEL_NAME = 'dahamkke_social_sync_v1';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALPHANUM = LETTERS + DIGITS;

/**
 * Generates an 8-character alphanumeric friend code guaranteed to contain both letters and numbers.
 * Deterministic when a seed (e.g. user.id + email) is provided.
 */
export function generateFriendCode(seed?: string): string {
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

  // Format: L D L D L L D L (guaranteed letters + numbers, 8 chars)
  const chars = [
    LETTERS[nextInt() % LETTERS.length],
    DIGITS[nextInt() % DIGITS.length],
    LETTERS[nextInt() % LETTERS.length],
    DIGITS[nextInt() % DIGITS.length],
    ALPHANUM[nextInt() % ALPHANUM.length],
    LETTERS[nextInt() % LETTERS.length],
    DIGITS[nextInt() % DIGITS.length],
    ALPHANUM[nextInt() % ALPHANUM.length],
  ];
  return chars.join('');
}

/**
 * Generates a unique random 6-digit numeric classroom code ("100000" ~ "999999").
 */
export function generateSixDigitClassCode(existingCodes: string[] = []): string {
  const used = new Set(existingCodes);
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (!used.has(code)) return code;
  }
  return String(Math.floor(100000 + (Date.now() % 900000)));
}

export function broadcastSocialUpdate(type: string, payload?: any): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dahamkke_social_updated', { detail: { type, payload } }));
    if ('BroadcastChannel' in window) {
      try {
        const bc = new BroadcastChannel(SOCIAL_CHANNEL_NAME);
        bc.postMessage({ type, payload });
        bc.close();
      } catch (e) {}
    }
  }
}

// ==========================================
// 1. PROFILE UPDATE & LIVE ACTIVITY STATUS
// ==========================================

export function updateUserProfileInfo(updates: {
  name?: string;
  avatarUrl?: string | null;
  avatarEmoji?: string;
  nativeLang?: string;
}): UserProfile {
  const user = getCurrentUser();
  const nextUser: UserProfile = {
    ...user,
    friendCode: user.friendCode || generateFriendCode(`${user.id}_${user.email}`),
    name: updates.name !== undefined && updates.name.trim() ? updates.name.trim() : user.name,
    avatarUrl: updates.avatarUrl === null ? undefined : updates.avatarUrl !== undefined ? updates.avatarUrl : user.avatarUrl,
    avatarEmoji: updates.avatarEmoji !== undefined ? updates.avatarEmoji : user.avatarEmoji,
    nativeLang: updates.nativeLang !== undefined ? updates.nativeLang : user.nativeLang,
  };
  saveCurrentUser(nextUser);

  // Sync teacherName in classrooms created by this user
  if (updates.name && updates.name.trim()) {
    const classes = getAllClassrooms();
    let changed = false;
    const updatedClasses = classes.map((c) => {
      if (c.teacherId === nextUser.id) {
        changed = true;
        return { ...c, teacherName: nextUser.name, updatedAt: Date.now() };
      }
      return c;
    });
    if (changed) saveAllClassrooms(updatedClasses);
  }

  broadcastSocialUpdate('PROFILE_UPDATED', { userId: nextUser.id });
  return nextUser;
}

export function updateUserActivityStatus(status: UserActivityStatus, label: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const saved = localStorage.getItem('dahamkke_current_user');
  if (!saved) return;

  try {
    const user = getCurrentUser();
    if (!user || !user.id || user.id === 'guest') return;

    const updated: UserProfile = {
      ...user,
      friendCode: user.friendCode || generateFriendCode(`${user.id}_${user.email}`),
      activityStatus: status,
      activityLabel: label,
      lastActiveAt: Date.now(),
    };
    saveCurrentUser(updated);
    broadcastSocialUpdate('STATUS_UPDATED', { userId: updated.id, status, label });
  } catch (e) {}
}

export function getEffectiveUserStatus(user: UserProfile): {
  status: UserActivityStatus;
  label: string;
  color: string;
  bgColor: string;
  icon: string;
} {
  const now = Date.now();
  const isPresetDemo = user.id.startsWith('student-');
  const isRecentlyActive = typeof user.lastActiveAt === 'number' && now - user.lastActiveAt < 180000;

  let status: UserActivityStatus = 'offline';
  let label = '오프라인';

  if (isRecentlyActive && user.activityStatus) {
    status = user.activityStatus;
    label = user.activityLabel || '온라인';
  } else if (isPresetDemo && user.activityStatus) {
    status = user.activityStatus;
    label = user.activityLabel || '온라인';
  }

  switch (status) {
    case 'battle':
      return { status, label: label || '1v1 배틀 중', color: '#F59E0B', bgColor: 'rgba(245, 158, 11, 0.16)', icon: '⚔️' };
    case 'learning':
      return { status, label: label || '학습 중', color: '#3B82F6', bgColor: 'rgba(59, 130, 246, 0.16)', icon: '📚' };
    case 'quiz':
      return { status, label: label || '10문항 평가 중', color: '#8B5CF6', bgColor: 'rgba(139, 92, 246, 0.16)', icon: '📝' };
    case 'online':
      return { status, label: label || '로비 접속 중', color: '#10B981', bgColor: 'rgba(16, 185, 129, 0.16)', icon: '🟢' };
    case 'offline':
    default:
      return { status: 'offline', label: '오프라인', color: '#94A3B8', bgColor: 'rgba(148, 163, 184, 0.16)', icon: '⚫' };
  }
}

// ==========================================
// 2. FRIENDS MANAGEMENT (Alphanumeric Code)
// ==========================================

export function getFriendsList(user: UserProfile): UserProfile[] {
  const friendIds = user.friends || [];
  if (friendIds.length === 0) return [];

  const allUsers = getAllUsers();
  const result: UserProfile[] = [];
  for (const fid of friendIds) {
    const found = allUsers.find(
      (u) => u.id === fid || (u.friendCode && u.friendCode.toUpperCase() === fid.toUpperCase())
    );
    if (found && found.id !== user.id) {
      result.push(found);
    }
  }
  return result;
}

export function addFriendByCode(inputCode: string): {
  success: boolean;
  message: string;
  friend?: UserProfile;
  updatedUser?: UserProfile;
} {
  const normalized = inputCode.trim().toUpperCase().replace(/\s+/g, '');
  if (!normalized || normalized.length < 4) {
    return { success: false, message: '올바른 프로필 고유 코드(숫자와 문자)를 입력해 주세요.' };
  }

  const me = getCurrentUser();
  const myCode = (me.friendCode || generateFriendCode(`${me.id}_${me.email}`)).toUpperCase();
  if (normalized === myCode) {
    return { success: false, message: '자신의 프로필 코드는 친구로 추가할 수 없습니다.' };
  }

  const allUsers = getAllUsers();
  const target = allUsers.find(
    (u) => (u.friendCode || generateFriendCode(`${u.id}_${u.email}`)).toUpperCase() === normalized
  );

  if (!target) {
    return { success: false, message: `'${normalized}' 코드에 해당하는 사용자를 찾을 수 없습니다.` };
  }

  const existingFriends = me.friends || [];
  if (existingFriends.includes(target.id)) {
    return { success: false, message: `${target.name}님은 이미 친구 목록에 있습니다.` };
  }

  const updatedMe: UserProfile = {
    ...me,
    friendCode: myCode,
    friends: [...existingFriends, target.id],
  };
  saveCurrentUser(updatedMe);

  // Also add mutual link in local DB if target exists
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem('dahamkke_all_users_v2');
      if (raw) {
        const list: UserProfile[] = JSON.parse(raw);
        const updatedList = list.map((u) => {
          if (u.id === target.id) {
            const targetFriends = u.friends || [];
            if (!targetFriends.includes(me.id)) {
              return { ...u, friends: [...targetFriends, me.id] };
            }
          }
          return u;
        });
        localStorage.setItem('dahamkke_all_users_v2', JSON.stringify(updatedList));
      }
    } catch (e) {}
  }

  broadcastSocialUpdate('FRIEND_ADDED', { userId: me.id, friendId: target.id });
  return {
    success: true,
    message: `✅ ${target.name}님을 친구로 추가했습니다!`,
    friend: target,
    updatedUser: updatedMe,
  };
}

export function removeFriend(friendId: string): UserProfile {
  const me = getCurrentUser();
  const updatedMe: UserProfile = {
    ...me,
    friends: (me.friends || []).filter((id) => id !== friendId),
  };
  saveCurrentUser(updatedMe);
  broadcastSocialUpdate('FRIEND_REMOVED', { userId: me.id, friendId });
  return updatedMe;
}

// ==========================================
// 3. CLASSROOMS MANAGEMENT (Teacher Create, 6-Digit Numeric Code)
// ==========================================

export function getAllClassrooms(): Classroom[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(CLASSROOMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export function saveAllClassrooms(classrooms: Classroom[]): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(CLASSROOMS_STORAGE_KEY, JSON.stringify(classrooms));
    } catch (e) {}
  }
}

export function getUserClassrooms(user: UserProfile): Classroom[] {
  const all = getAllClassrooms();
  if (user.role === 'teacher') {
    return all.filter((c) => c.teacherId === user.id);
  }
  return all.filter((c) => c.id === user.classId || c.memberIds.includes(user.id));
}

export function createClassroom(
  teacher: UserProfile,
  name: string,
  photoUrl?: string,
  photoEmoji: string = '🏫'
): { success: boolean; message: string; classroom?: Classroom } {
  if (teacher.role !== 'teacher') {
    return { success: false, message: '학급 생성은 선생님 계정에서만 가능합니다.' };
  }
  const trimmedName = name.trim();
  if (!trimmedName) {
    return { success: false, message: '학급 이름을 입력해 주세요.' };
  }

  const all = getAllClassrooms();
  const code = generateSixDigitClassCode(all.map((c) => c.code));
  const now = Date.now();

  const newClass: Classroom = {
    id: `class_${now}_${Math.random().toString(36).substring(2, 6)}`,
    code,
    name: trimmedName,
    photoUrl: photoUrl || undefined,
    photoEmoji,
    teacherId: teacher.id,
    teacherName: teacher.name,
    memberIds: [],
    createdAt: now,
    updatedAt: now,
  };

  saveAllClassrooms([newClass, ...all]);
  broadcastSocialUpdate('CLASS_CREATED', newClass);
  return {
    success: true,
    message: `🎉 '${trimmedName}' 학급이 생성되었습니다! (입장 코드: ${code})`,
    classroom: newClass,
  };
}

export function updateClassroom(
  teacher: UserProfile,
  classId: string,
  updates: { name?: string; photoUrl?: string | null; photoEmoji?: string }
): { success: boolean; message: string; classroom?: Classroom } {
  if (teacher.role !== 'teacher') {
    return { success: false, message: '학급 수정은 선생님 계정에서만 가능합니다.' };
  }

  const all = getAllClassrooms();
  const target = all.find((c) => c.id === classId);
  if (!target) {
    return { success: false, message: '학급을 찾을 수 없습니다.' };
  }
  if (target.teacherId !== teacher.id) {
    return { success: false, message: '본인이 생성한 학급만 수정할 수 있습니다.' };
  }

  const updatedClass: Classroom = {
    ...target,
    name: updates.name !== undefined && updates.name.trim() ? updates.name.trim() : target.name,
    photoUrl: updates.photoUrl === null ? undefined : updates.photoUrl !== undefined ? updates.photoUrl : target.photoUrl,
    photoEmoji: updates.photoEmoji !== undefined ? updates.photoEmoji : target.photoEmoji,
    updatedAt: Date.now(),
  };

  const nextAll = all.map((c) => (c.id === classId ? updatedClass : c));
  saveAllClassrooms(nextAll);
  broadcastSocialUpdate('CLASS_UPDATED', updatedClass);

  return {
    success: true,
    message: '✅ 학급 정보가 저장되었습니다!',
    classroom: updatedClass,
  };
}

export function deleteClassroom(teacher: UserProfile, classId: string): boolean {
  if (teacher.role !== 'teacher') return false;
  const all = getAllClassrooms();
  const target = all.find((c) => c.id === classId && c.teacherId === teacher.id);
  if (!target) return false;

  saveAllClassrooms(all.filter((c) => c.id !== classId));
  broadcastSocialUpdate('CLASS_DELETED', { classId });
  return true;
}

export function joinClassroomByCode(
  student: UserProfile,
  codeInput: string
): { success: boolean; message: string; classroom?: Classroom; updatedUser?: UserProfile } {
  const code = codeInput.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { success: false, message: '학급 고유 코드는 숫자 6자리로 입력해 주세요.' };
  }

  const all = getAllClassrooms();
  const target = all.find((c) => c.code === code);
  if (!target) {
    return { success: false, message: `코드 '${code}'에 해당하는 학급을 찾을 수 없습니다.` };
  }

  const memberIds = target.memberIds.includes(student.id)
    ? target.memberIds
    : [...target.memberIds, student.id];

  const updatedClass: Classroom = {
    ...target,
    memberIds,
    updatedAt: Date.now(),
  };
  saveAllClassrooms(all.map((c) => (c.id === target.id ? updatedClass : c)));

  const updatedUser: UserProfile = {
    ...student,
    classId: target.id,
  };
  saveCurrentUser(updatedUser);

  broadcastSocialUpdate('CLASS_JOINED', { classId: target.id, userId: student.id });
  return {
    success: true,
    message: `🎉 '${target.name}' 학급에 입장했습니다!`,
    classroom: updatedClass,
    updatedUser,
  };
}

export function leaveClassroom(user: UserProfile, classId: string): UserProfile {
  const all = getAllClassrooms();
  const nextAll = all.map((c) => {
    if (c.id === classId) {
      return {
        ...c,
        memberIds: c.memberIds.filter((id) => id !== user.id),
        updatedAt: Date.now(),
      };
    }
    return c;
  });
  saveAllClassrooms(nextAll);

  const updatedUser: UserProfile = {
    ...user,
    classId: user.classId === classId ? undefined : user.classId,
  };
  saveCurrentUser(updatedUser);
  broadcastSocialUpdate('CLASS_LEFT', { classId, userId: user.id });
  return updatedUser;
}

export function getClassroomMembers(classroom: Classroom): UserProfile[] {
  const allUsers = getAllUsers();
  return classroom.memberIds
    .map((id) => allUsers.find((u) => u.id === id))
    .filter((u): u is UserProfile => u !== undefined);
}
