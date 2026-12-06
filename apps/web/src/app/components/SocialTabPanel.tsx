'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  UserProfile,
  Classroom,
  getCurrentUser,
  getUserRank,
  generateProfileFriendCode,
  getFriendsList,
  addFriendByCode,
  removeFriend,
  getEffectiveUserStatus,
  getUserClassrooms,
  createClassroom,
  updateClassroom,
  deleteClassroom,
  joinClassroomByCode,
  leaveClassroom,
  getClassroomMembers,
  getAllUsers,
  getUiText,
} from '@dahamkke/shared';
import { RankSVGIcon } from './RankSVGIcon';

const CLASS_EMOJI_PRESETS = ['🏫', '🌻', '🚀', '📚', '🌈', '⭐', '🍀', '🎨'];

function compressClassPhoto(file: File, maxSize = 240): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('이미지 로드 실패'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('파일 읽기 실패'));
    reader.readAsDataURL(file);
  });
}

interface SocialTabPanelProps {
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

export function SocialTabPanel({ currentUser, onUserUpdated }: SocialTabPanelProps) {
  const [subView, setSubView] = useState<'friends' | 'class'>('friends');

  // Friends State
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [friendFeedback, setFriendFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [copiedMyCode, setCopiedMyCode] = useState(false);

  // Classroom State
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [newClassName, setNewClassName] = useState('');
  const [newClassEmoji, setNewClassEmoji] = useState('🏫');
  const [newClassPhotoUrl, setNewClassPhotoUrl] = useState<string | undefined>(undefined);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [classFeedback, setClassFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedClassCodeId, setCopiedClassCodeId] = useState<string | null>(null);

  // Teacher Class Edit State
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassPhotoUrl, setEditClassPhotoUrl] = useState<string | undefined>(undefined);
  const [editClassEmoji, setEditClassEmoji] = useState('🏫');

  const createPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const editPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const myFriendCode = currentUser.friendCode || generateProfileFriendCode(`${currentUser.id}_${currentUser.email}`);
  const isTeacher = currentUser.role === 'teacher';
  const t = getUiText(currentUser);

  const refreshData = () => {
    const freshUser = getCurrentUser();
    setFriends(getFriendsList(freshUser));
    setClassrooms(getUserClassrooms(freshUser));
  };

  useEffect(() => {
    refreshData();

    const handleRefresh = () => refreshData();
    window.addEventListener('dahamkke_social_updated', handleRefresh);
    window.addEventListener('dahamkke_user_updated', handleRefresh);

    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel('dahamkke_social_sync_v1');
      bc.onmessage = () => refreshData();
    }

    const poll = setInterval(refreshData, 10000);
    return () => {
      window.removeEventListener('dahamkke_social_updated', handleRefresh);
      window.removeEventListener('dahamkke_user_updated', handleRefresh);
      if (bc) bc.close();
      clearInterval(poll);
    };
  }, [currentUser.id, currentUser.role]);

  // Friend Handlers
  const handleAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addFriendByCode(friendCodeInput);
    setFriendFeedback({ ok: res.success, msg: res.message });
    if (res.success && res.updatedUser) {
      setFriendCodeInput('');
      onUserUpdated(res.updatedUser);
      refreshData();
    }
  };

  const handleRemoveFriend = (friendId: string, friendName: string) => {
    if (!confirm(`${friendName}님을 친구 목록에서 삭제할까요?`)) return;
    const updated = removeFriend(friendId);
    onUserUpdated(updated);
    refreshData();
  };

  const handleCopyMyCode = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(myFriendCode).then(() => {
        setCopiedMyCode(true);
        setTimeout(() => setCopiedMyCode(false), 2000);
      }).catch(() => prompt('프로필 고유 코드:', myFriendCode));
    } else {
      prompt('프로필 고유 코드:', myFriendCode);
    }
  };

  // Classroom Handlers
  const handleCreatePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressClassPhoto(file);
      setNewClassPhotoUrl(url);
    } catch {
      alert('학급 사진을 불러오지 못했습니다.');
    } finally {
      if (createPhotoInputRef.current) createPhotoInputRef.current.value = '';
    }
  };

  const handleCreateClass = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createClassroom(currentUser, newClassName, newClassPhotoUrl, newClassEmoji);
    setClassFeedback({ ok: res.success, msg: res.message });
    if (res.success) {
      setNewClassName('');
      setNewClassPhotoUrl(undefined);
      setNewClassEmoji('🏫');
      refreshData();
    }
  };

  const handleStartEditClass = (cls: Classroom) => {
    setEditingClassId(cls.id);
    setEditClassName(cls.name);
    setEditClassPhotoUrl(cls.photoUrl);
    setEditClassEmoji(cls.photoEmoji || '🏫');
  };

  const handleEditPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressClassPhoto(file);
      setEditClassPhotoUrl(url);
    } catch {
      alert('학급 사진을 불러오지 못했습니다.');
    } finally {
      if (editPhotoInputRef.current) editPhotoInputRef.current.value = '';
    }
  };

  const handleSaveClassEdit = (classId: string) => {
    const res = updateClassroom(currentUser, classId, {
      name: editClassName,
      photoUrl: editClassPhotoUrl === undefined ? null : editClassPhotoUrl,
      photoEmoji: editClassEmoji,
    });
    setClassFeedback({ ok: res.success, msg: res.message });
    if (res.success) {
      setEditingClassId(null);
      refreshData();
    }
  };

  const handleDeleteClass = (cls: Classroom) => {
    if (!confirm(`'${cls.name}' 학급을 정말 삭제할까요?`)) return;
    deleteClassroom(currentUser, cls.id);
    refreshData();
  };

  const handleJoinClass = (e: React.FormEvent) => {
    e.preventDefault();
    const res = joinClassroomByCode(currentUser, joinCodeInput);
    setClassFeedback({ ok: res.success, msg: res.message });
    if (res.success && res.updatedUser) {
      setJoinCodeInput('');
      onUserUpdated(res.updatedUser);
      refreshData();
    }
  };

  const handleLeaveClass = (cls: Classroom) => {
    if (!confirm(`'${cls.name}' 학급에서 나가시겠습니까?`)) return;
    const updated = leaveClassroom(currentUser, cls.id);
    onUserUpdated(updated);
    refreshData();
  };

  const handleCopyClassCode = (cls: Classroom) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cls.code).then(() => {
        setCopiedClassCodeId(cls.id);
        setTimeout(() => setCopiedClassCodeId(null), 2000);
      }).catch(() => prompt('학급 입장 코드 (숫자 6자리):', cls.code));
    } else {
      prompt('학급 입장 코드 (숫자 6자리):', cls.code);
    }
  };

  // Discoverable sample friend codes for quick testing
  const discoverableUsers = getAllUsers()
    .filter((u) => u.id !== currentUser.id && !(currentUser.friends || []).includes(u.id))
    .slice(0, 3);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '18px', overflowY: 'auto', paddingBottom: '20px' }} className="inner-scroll">
      {/* Sub-navigation Pills */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flexShrink: 0 }}>
        <button
          onClick={() => setSubView('friends')}
          style={{
            backgroundColor: subView === 'friends' ? '#3B82F6' : 'var(--card-bg)',
            color: subView === 'friends' ? '#FFFFFF' : 'var(--text-main)',
            border: subView === 'friends' ? '2px solid #3B82F6' : '1.5px solid var(--border-color)',
            borderRadius: '16px',
            padding: '10px 24px',
            fontSize: '16px',
            fontWeight: '900',
            cursor: 'pointer',
            boxShadow: subView === 'friends' ? '0 0 16px rgba(59, 130, 246, 0.45)' : 'var(--shadow-soft)',
            backdropFilter: 'blur(12px)',
          }}
        >
          🤝 {t.friendsTab} ({friends.length})
        </button>
        <button
          onClick={() => setSubView('class')}
          style={{
            backgroundColor: subView === 'class' ? '#10B981' : 'var(--card-bg)',
            color: subView === 'class' ? '#FFFFFF' : 'var(--text-main)',
            border: subView === 'class' ? '2px solid #10B981' : '1.5px solid var(--border-color)',
            borderRadius: '16px',
            padding: '10px 24px',
            fontSize: '16px',
            fontWeight: '900',
            cursor: 'pointer',
            boxShadow: subView === 'class' ? '0 0 16px rgba(16, 185, 129, 0.45)' : 'var(--shadow-soft)',
            backdropFilter: 'blur(12px)',
          }}
        >
          🏫 {t.classTab} ({classrooms.length})
        </button>
      </div>

      {/* ================= 1. FRIENDS VIEW ================= */}
      {subView === 'friends' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* My Profile Code & Add Friend Box */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
            {/* My Alphanumeric Friend Code */}
            <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '22px 26px', boxShadow: 'var(--shadow-soft)' }}>
              <div style={{ fontSize: '15px', fontWeight: '900', color: 'var(--text-main)', marginBottom: '6px' }}>
                🔑 내 프로필 고유 코드
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                숫자와 문자로 이루어진 내 고유 코드를 친구에게 공유하세요.
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ flex: 1, padding: '10px 16px', borderRadius: '12px', backgroundColor: 'var(--input-bg)', border: '1.5px solid var(--border-color)', fontSize: '19px', fontWeight: '900', letterSpacing: '2px', color: '#3B82F6', fontFamily: 'monospace', textAlign: 'center' }}>
                  {myFriendCode}
                </span>
                <button
                  onClick={handleCopyMyCode}
                  style={{ padding: '11px 16px', borderRadius: '12px', backgroundColor: copiedMyCode ? '#10B981' : '#4F46E5', color: '#FFF', border: 'none', fontWeight: '800', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  {copiedMyCode ? '✓ 복사됨' : '📋 복사'}
                </button>
              </div>
            </div>

            {/* Add Friend by Code */}
            <form onSubmit={handleAddFriend} style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '22px 26px', boxShadow: 'var(--shadow-soft)' }}>
              <div style={{ fontSize: '15px', fontWeight: '900', color: 'var(--text-main)', marginBottom: '6px' }}>
                ➕ 프로필 고유 코드로 친구 추가
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                친구의 고유 코드(숫자와 문자 조합)를 입력해 추가하세요.
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={friendCodeInput}
                  onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
                  placeholder="예: DK7M4A92"
                  style={{ flex: 1, padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-color)', backgroundColor: 'var(--input-bg)', color: 'var(--text-main)', fontSize: '15px', fontWeight: '800', letterSpacing: '1px', fontFamily: 'monospace', outline: 'none' }}
                />
                <button
                  type="submit"
                  style={{ padding: '10px 18px', borderRadius: '12px', backgroundColor: '#3B82F6', color: '#FFF', border: 'none', fontWeight: '900', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  추가
                </button>
              </div>
              {friendFeedback && (
                <div style={{ marginTop: '8px', fontSize: '12px', fontWeight: '800', color: friendFeedback.ok ? '#10B981' : '#EF4444' }}>
                  {friendFeedback.msg}
                </div>
              )}
            </form>
          </div>

          {/* Friends List with Live Activity Status */}
          <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '24px 28px', boxShadow: 'var(--shadow-soft)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                👥 내 친구 목록 &amp; 실시간 상태
              </h3>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)' }}>
                총 {friends.length}명
              </span>
            </div>

            {friends.length === 0 ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '36px', marginBottom: '8px' }}>🤝</div>
                <div style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '6px' }}>
                  아직 등록된 친구가 없습니다.
                </div>
                <div style={{ fontSize: '13px', marginBottom: '16px' }}>
                  위 입력창에 친구의 프로필 고유 코드(숫자+문자)를 입력해 친구를 추가해 보세요!
                </div>
                {discoverableUsers.length > 0 && (
                  <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', padding: '12px 16px', borderRadius: '14px', backgroundColor: 'var(--input-bg)', border: '1px dashed var(--border-color)' }}>
                    <span style={{ fontSize: '12px', fontWeight: '800', color: 'var(--text-muted)', width: '100%' }}>
                      💡 우리 학교 친구 코드 바로 입력해보기:
                    </span>
                    {discoverableUsers.map((u) => {
                      const code = u.friendCode || generateProfileFriendCode(`${u.id}_${u.email}`);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setFriendCodeInput(code)}
                          style={{ padding: '5px 10px', borderRadius: '8px', backgroundColor: 'var(--card-bg)', border: '1px solid var(--border-color)', color: 'var(--text-main)', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                        >
                          {u.name}: <span style={{ color: '#3B82F6', fontFamily: 'monospace' }}>{code}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {friends.map((friend) => {
                  const rank = getUserRank(friend);
                  const st = getEffectiveUserStatus(friend);
                  const fCode = friend.friendCode || generateProfileFriendCode(`${friend.id}_${friend.email}`);
                  return (
                    <div
                      key={friend.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '12px',
                        padding: '14px 18px',
                        borderRadius: '18px',
                        backgroundColor: 'var(--input-bg)',
                        border: '1.5px solid var(--border-color)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div style={{ position: 'relative', width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'var(--card-bg)', border: `2px solid ${st.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px', overflow: 'hidden', flexShrink: 0 }}>
                          {friend.avatarUrl ? (
                            <img src={friend.avatarUrl} alt={friend.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            friend.avatarEmoji || '🧑'
                          )}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--text-main)' }}>{friend.name}</span>
                            <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-muted)', fontFamily: 'monospace' }}>#{fCode}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: '800', padding: '2px 10px', borderRadius: '9999px', backgroundColor: st.bgColor, color: st.color }}>
                              <span>{st.icon}</span>
                              <span>{st.label}</span>
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: '800', color: rank.color }}>
                              <RankSVGIcon tierGroup={rank.tierGroup as any} subTier={rank.subTier || '1'} size={18} />
                              {rank.name} ({friend.points} pt)
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleRemoveFriend(friend.id, friend.name)}
                        style={{ padding: '7px 14px', borderRadius: '10px', backgroundColor: 'rgba(239, 68, 68, 0.14)', color: '#EF4444', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                      >
                        삭제
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= 2. CLASSROOM VIEW ================= */}
      {subView === 'class' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Teacher: Create Classroom Card | Student: Join by 6-digit Numeric Code */}
          {isTeacher ? (
            <form onSubmit={handleCreateClass} style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '24px 28px', boxShadow: 'var(--shadow-soft)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ fontSize: '19px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                    🏫 새 학급 생성 (선생님 전용)
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                    학급을 생성하면 학생이 입장할 수 있는 랜덤 고유 코드(숫자 6자리)가 자동 발급됩니다.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <div
                  onClick={() => createPhotoInputRef.current?.click()}
                  title="학급 사진 업로드"
                  style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '18px',
                    backgroundColor: 'var(--input-bg)',
                    border: '2px dashed var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '30px',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {newClassPhotoUrl ? (
                    <img src={newClassPhotoUrl} alt="학급 사진" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    newClassEmoji
                  )}
                </div>
                <input ref={createPhotoInputRef} type="file" accept="image/*" onChange={handleCreatePhotoUpload} style={{ display: 'none' }} />

                <div style={{ flex: 1, minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      maxLength={30}
                      placeholder="학급 이름 입력 (예: 4학년 2반 해바라기반)"
                      style={{ flex: 1, minWidth: '180px', padding: '11px 14px', borderRadius: '12px', border: '1.5px solid var(--border-color)', backgroundColor: 'var(--input-bg)', color: 'var(--text-main)', fontSize: '14px', fontWeight: '700', outline: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => createPhotoInputRef.current?.click()}
                      style={{ padding: '11px 14px', borderRadius: '12px', backgroundColor: 'var(--input-bg)', border: '1.5px solid var(--border-color)', color: 'var(--text-main)', fontWeight: '800', fontSize: '12px', cursor: 'pointer' }}
                    >
                      📷 사진 선택
                    </button>
                    <button
                      type="submit"
                      style={{ padding: '11px 20px', borderRadius: '12px', backgroundColor: '#10B981', color: '#FFF', border: 'none', fontWeight: '900', fontSize: '14px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      + 학급 생성
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)' }}>기본 아이콘:</span>
                    {CLASS_EMOJI_PRESETS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setNewClassEmoji(em);
                          setNewClassPhotoUrl(undefined);
                        }}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          fontSize: '16px',
                          backgroundColor: !newClassPhotoUrl && newClassEmoji === em ? 'rgba(16, 185, 129, 0.2)' : 'var(--input-bg)',
                          border: !newClassPhotoUrl && newClassEmoji === em ? '1.5px solid #10B981' : '1px solid var(--border-color)',
                          cursor: 'pointer',
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {classFeedback && (
                <div style={{ fontSize: '13px', fontWeight: '800', color: classFeedback.ok ? '#10B981' : '#EF4444' }}>
                  {classFeedback.msg}
                </div>
              )}
            </form>
          ) : (
            /* STUDENT: Join Classroom with 6-Digit Numeric Code */
            <form onSubmit={handleJoinClass} style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '24px 28px', boxShadow: 'var(--shadow-soft)' }}>
              <h3 style={{ fontSize: '19px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 6px 0' }}>
                🚪 학급 입장하기 (숫자 6자리 코드)
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 14px 0' }}>
                선생님께 안내받은 학급 고유 코드 숫자 6자리를 입력해 우리 반에 들어가세요.
              </p>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="숫자 6자리 입력 (예: 482915)"
                  style={{ flex: 1, minWidth: '200px', padding: '12px 16px', borderRadius: '12px', border: '1.5px solid var(--border-color)', backgroundColor: 'var(--input-bg)', color: 'var(--text-main)', fontSize: '18px', fontWeight: '900', letterSpacing: '4px', fontFamily: 'monospace', outline: 'none' }}
                />
                <button
                  type="submit"
                  style={{ padding: '12px 24px', borderRadius: '12px', backgroundColor: '#10B981', color: '#FFF', border: 'none', fontWeight: '900', fontSize: '14px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  학급 들어가기 ➔
                </button>
              </div>
              {classFeedback && (
                <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: '800', color: classFeedback.ok ? '#10B981' : '#EF4444' }}>
                  {classFeedback.msg}
                </div>
              )}
            </form>
          )}

          {/* Classroom Cards List */}
          {classrooms.length === 0 ? (
            <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '36px 24px', textAlign: 'center', color: 'var(--text-muted)', boxShadow: 'var(--shadow-soft)' }}>
              <div style={{ fontSize: '42px', marginBottom: '10px' }}>🏫</div>
              <div style={{ fontSize: '16px', fontWeight: '800', color: 'var(--text-main)' }}>
                {isTeacher ? '아직 생성한 학급이 없습니다.' : '아직 소속된 학급이 없습니다.'}
              </div>
              <div style={{ fontSize: '13px', marginTop: '4px' }}>
                {isTeacher
                  ? '위에서 새 학급을 생성하고 숫자 6자리 코드를 학생들에게 공유해 보세요!'
                  : '선생님이 생성한 학급 코드 숫자 6자리를 입력하면 학급에 입장할 수 있습니다.'}
              </div>
            </div>
          ) : (
            classrooms.map((cls) => {
              const members = getClassroomMembers(cls);
              const isEditing = editingClassId === cls.id;
              return (
                <div
                  key={cls.id}
                  style={{
                    backgroundColor: 'var(--card-bg)',
                    borderRadius: '24px',
                    border: '1.5px solid var(--border-color)',
                    padding: '24px 28px',
                    boxShadow: 'var(--shadow-soft)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px',
                  }}
                >
                  {/* Class Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div
                        style={{
                          width: '68px',
                          height: '68px',
                          borderRadius: '20px',
                          backgroundColor: 'var(--input-bg)',
                          border: '2px solid #10B981',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '34px',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {(isEditing ? editClassPhotoUrl : cls.photoUrl) ? (
                          <img
                            src={isEditing ? editClassPhotoUrl : cls.photoUrl}
                            alt={cls.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          isEditing ? editClassEmoji : cls.photoEmoji || '🏫'
                        )}
                      </div>

                      <div>
                        <h3 style={{ fontSize: '21px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                          {cls.name}
                        </h3>
                        <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)', marginTop: '4px' }}>
                          담임 선생님: {cls.teacherName} · 소속 학생 {members.length}명
                        </div>
                      </div>
                    </div>

                    {/* 6-Digit Class Code & Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.14)', border: '1.5px solid rgba(16, 185, 129, 0.4)' }}>
                        <span style={{ fontSize: '11px', fontWeight: '800', color: '#059669' }}>학급 코드</span>
                        <span style={{ fontSize: '18px', fontWeight: '900', letterSpacing: '3px', color: '#10B981', fontFamily: 'monospace' }}>
                          {cls.code}
                        </span>
                      </div>
                      <button
                        onClick={() => handleCopyClassCode(cls)}
                        style={{ padding: '9px 14px', borderRadius: '10px', backgroundColor: copiedClassCodeId === cls.id ? '#10B981' : 'var(--input-bg)', color: copiedClassCodeId === cls.id ? '#FFF' : 'var(--text-main)', border: '1px solid var(--border-color)', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                      >
                        {copiedClassCodeId === cls.id ? '✓ 복사됨' : '📋 복사'}
                      </button>
                      {isTeacher && cls.teacherId === currentUser.id ? (
                        <>
                          <button
                            onClick={() => (isEditing ? setEditingClassId(null) : handleStartEditClass(cls))}
                            style={{ padding: '9px 14px', borderRadius: '10px', backgroundColor: '#3B82F6', color: '#FFF', border: 'none', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                          >
                            {isEditing ? '취소' : '✏️ 이름/사진 수정'}
                          </button>
                          <button
                            onClick={() => handleDeleteClass(cls)}
                            style={{ padding: '9px 14px', borderRadius: '10px', backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#EF4444', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                          >
                            삭제
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => handleLeaveClass(cls)}
                          style={{ padding: '9px 14px', borderRadius: '10px', backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#EF4444', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '12px', fontWeight: '800', cursor: 'pointer' }}
                        >
                          학급 나가기
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Teacher Edit Panel (Name & Photo) */}
                  {isTeacher && isEditing && (
                    <div style={{ padding: '16px 20px', borderRadius: '16px', backgroundColor: 'var(--input-bg)', border: '1.5px solid #3B82F6', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ fontSize: '14px', fontWeight: '900', color: 'var(--text-main)' }}>
                        ✏️ 학급 이름 및 사진 수정
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={editClassName}
                          onChange={(e) => setEditClassName(e.target.value)}
                          maxLength={30}
                          placeholder="새 학급 이름"
                          style={{ flex: 1, minWidth: '180px', padding: '10px 14px', borderRadius: '10px', border: '1.5px solid var(--border-color)', backgroundColor: 'var(--card-bg)', color: 'var(--text-main)', fontSize: '14px', fontWeight: '700', outline: 'none' }}
                        />
                        <input ref={editPhotoInputRef} type="file" accept="image/*" onChange={handleEditPhotoUpload} style={{ display: 'none' }} />
                        <button
                          type="button"
                          onClick={() => editPhotoInputRef.current?.click()}
                          style={{ padding: '10px 14px', borderRadius: '10px', backgroundColor: '#4F46E5', color: '#FFF', border: 'none', fontWeight: '800', fontSize: '12px', cursor: 'pointer' }}
                        >
                          📷 학급 사진 변경
                        </button>
                        {editClassPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setEditClassPhotoUrl(undefined)}
                            style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--card-bg)', color: 'var(--text-main)', border: '1px solid var(--border-color)', fontWeight: '800', fontSize: '12px', cursor: 'pointer' }}
                          >
                            사진 제거
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSaveClassEdit(cls.id)}
                          style={{ padding: '10px 18px', borderRadius: '10px', backgroundColor: '#10B981', color: '#FFF', border: 'none', fontWeight: '900', fontSize: '13px', cursor: 'pointer' }}
                        >
                          💾 저장
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)' }}>기본 아이콘:</span>
                        {CLASS_EMOJI_PRESETS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setEditClassEmoji(em);
                              setEditClassPhotoUrl(undefined);
                            }}
                            style={{
                              width: '30px',
                              height: '30px',
                              borderRadius: '8px',
                              fontSize: '16px',
                              backgroundColor: !editClassPhotoUrl && editClassEmoji === em ? 'rgba(59, 130, 246, 0.2)' : 'var(--card-bg)',
                              border: !editClassPhotoUrl && editClassEmoji === em ? '1.5px solid #3B82F6' : '1px solid var(--border-color)',
                              cursor: 'pointer',
                            }}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Class Members List */}
                  <div style={{ borderTop: '1px dashed var(--border-color)', paddingTop: '14px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '10px' }}>
                      🎒 학급 구성원 ({members.length}명)
                    </div>
                    {members.length === 0 ? (
                      <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '8px 0' }}>
                        아직 입장한 학생이 없습니다. 학급 코드 <b>{cls.code}</b>를 공유해 주세요!
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
                        {members.map((m) => {
                          const r = getUserRank(m);
                          const st = getEffectiveUserStatus(m);
                          return (
                            <div
                              key={m.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                padding: '10px 12px',
                                borderRadius: '14px',
                                backgroundColor: 'var(--input-bg)',
                                border: '1px solid var(--border-color)',
                              }}
                            >
                              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'var(--card-bg)', border: `2px solid ${st.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', overflow: 'hidden', flexShrink: 0 }}>
                                {m.avatarUrl ? (
                                  <img src={m.avatarUrl} alt={m.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  m.avatarEmoji || '🎒'
                                )}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '14px', fontWeight: '900', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {m.name}
                                </div>
                                <div style={{ fontSize: '11px', fontWeight: '800', color: st.color }}>
                                  {st.icon} {st.label} · <span style={{ color: r.color }}>{r.name}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
