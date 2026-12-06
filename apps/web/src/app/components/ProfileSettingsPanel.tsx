'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  UserProfile,
  getUserRank,
  updateUserProfileInfo,
  generateProfileFriendCode,
} from '@dahamkke/shared';
import { RankSVGIcon } from './RankSVGIcon';

const AVATAR_PRESETS = ['👦', '👧', '🦁', '🦊', '🐼', '🐰', '🐱', '🐻', '🐧', '🦄', '🧑‍🚀', '🌟'];

function compressImageToDataUrl(file: File, maxSize = 200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('파일을 읽을 수 없습니다.'));
    reader.readAsDataURL(file);
  });
}

interface ProfileSettingsPanelProps {
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

export function ProfileSettingsPanel({ currentUser, onUserUpdated }: ProfileSettingsPanelProps) {
  const [nickname, setNickname] = useState(currentUser.name || '');
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string | undefined>(currentUser.avatarUrl);
  const [selectedEmoji, setSelectedEmoji] = useState<string>(currentUser.avatarEmoji || '👦');
  const [savedToast, setSavedToast] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNickname(currentUser.name || '');
    setPreviewAvatarUrl(currentUser.avatarUrl);
    setSelectedEmoji(currentUser.avatarEmoji || '👦');
  }, [currentUser]);

  const currentRank = getUserRank(currentUser);
  const myFriendCode = currentUser.friendCode || generateProfileFriendCode(`${currentUser.id}_${currentUser.email}`);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('이미지 파일만 업로드할 수 있습니다.');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file, 200);
      setPreviewAvatarUrl(dataUrl);
      const updated = updateUserProfileInfo({ avatarUrl: dataUrl });
      onUserUpdated(updated);
      setSavedToast('✅ 프로필 사진이 변경되었습니다!');
      setTimeout(() => setSavedToast(''), 2500);
    } catch (err) {
      alert('프로필 사진 업로드에 실패했습니다.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetPhoto = () => {
    setPreviewAvatarUrl(undefined);
    const updated = updateUserProfileInfo({ avatarUrl: null, avatarEmoji: selectedEmoji });
    onUserUpdated(updated);
    setSavedToast('✅ 기본 아바타로 변경되었습니다!');
    setTimeout(() => setSavedToast(''), 2500);
  };

  const handleSelectEmoji = (emoji: string) => {
    setSelectedEmoji(emoji);
    setPreviewAvatarUrl(undefined);
    const updated = updateUserProfileInfo({ avatarUrl: null, avatarEmoji: emoji });
    onUserUpdated(updated);
    setSavedToast('✅ 아바타 아이콘이 적용되었습니다!');
    setTimeout(() => setSavedToast(''), 2000);
  };

  const handleSaveNickname = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nickname.trim();
    if (!trimmed) {
      alert('닉네임을 입력해 주세요.');
      return;
    }
    if (trimmed.length > 20) {
      alert('닉네임은 20자 이내로 입력해 주세요.');
      return;
    }
    const updated = updateUserProfileInfo({ name: trimmed });
    onUserUpdated(updated);
    setSavedToast('✅ 닉네임이 성공적으로 변경되었습니다!');
    setTimeout(() => setSavedToast(''), 2500);
  };

  const handleCopyFriendCode = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(myFriendCode).then(() => {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }).catch(() => {
        prompt('내 프로필 고유 코드를 복사하세요:', myFriendCode);
      });
    } else {
      prompt('내 프로필 고유 코드를 복사하세요:', myFriendCode);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Profile Photo & Identity Card */}
      <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '28px 32px', boxShadow: 'var(--shadow-soft)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '20px', marginBottom: '22px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div
              style={{
                width: '88px',
                height: '88px',
                borderRadius: '50%',
                backgroundColor: 'var(--input-bg)',
                border: `3px solid ${currentRank.color}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '44px',
                overflow: 'hidden',
                flexShrink: 0,
                boxShadow: `0 6px 20px ${currentRank.color}40`,
              }}
            >
              {previewAvatarUrl ? (
                <img src={previewAvatarUrl} alt="프로필 사진" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                selectedEmoji
              )}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '22px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                  {currentUser.name}
                </h3>
                <span style={{ fontSize: '12px', fontWeight: '800', padding: '2px 10px', borderRadius: '8px', backgroundColor: currentUser.role === 'teacher' ? '#EEF2FF' : '#EFF6FF', color: currentUser.role === 'teacher' ? '#4338CA' : '#1D4ED8' }}>
                  {currentUser.role === 'teacher' ? '👨‍🏫 선생님' : '🎒 학생'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                <RankSVGIcon tierGroup={currentRank.tierGroup as any} subTier={currentRank.subTier || '1'} size={24} />
                <span style={{ fontSize: '14px', fontWeight: '800', color: currentRank.color }}>
                  {currentRank.name} ({currentUser.points} pt)
                </span>
              </div>
            </div>
          </div>

          {/* Photo Upload Controls */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                backgroundColor: '#3B82F6',
                color: '#FFFFFF',
                border: 'none',
                fontWeight: '800',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              📷 프로필 사진 업로드
            </button>
            {previewAvatarUrl && (
              <button
                type="button"
                onClick={handleResetPhoto}
                style={{
                  padding: '10px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--input-bg)',
                  color: 'var(--text-main)',
                  border: '1.5px solid var(--border-color)',
                  fontWeight: '800',
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                🔄 기본 아바타로
              </button>
            )}
          </div>
        </div>

        {/* Preset Emoji Picker */}
        <div style={{ marginBottom: '22px' }}>
          <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '8px' }}>
            🎨 빠른 아바타 아이콘 선택
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {AVATAR_PRESETS.map((emoji) => {
              const isSelected = !previewAvatarUrl && selectedEmoji === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSelectEmoji(emoji)}
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    fontSize: '22px',
                    backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.2)' : 'var(--input-bg)',
                    border: isSelected ? '2px solid #3B82F6' : '1.5px solid var(--border-color)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        </div>

        {/* Nickname Edit Form */}
        <form onSubmit={handleSaveNickname} style={{ borderTop: '1px dashed var(--border-color)', paddingTop: '20px' }}>
          <label style={{ display: 'block', fontSize: '14px', fontWeight: '900', color: 'var(--text-main)', marginBottom: '8px' }}>
            ✏️ 닉네임 변경
          </label>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={20}
              placeholder="새 닉네임을 입력하세요 (최대 20자)"
              style={{
                flex: 1,
                minWidth: '200px',
                padding: '12px 16px',
                borderRadius: '12px',
                border: '1.5px solid var(--border-color)',
                backgroundColor: 'var(--input-bg)',
                color: 'var(--text-main)',
                fontSize: '15px',
                fontWeight: '700',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              style={{
                padding: '12px 24px',
                borderRadius: '12px',
                backgroundColor: '#10B981',
                color: '#FFFFFF',
                border: 'none',
                fontWeight: '900',
                fontSize: '14px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              💾 닉네임 저장
            </button>
          </div>
          {savedToast && (
            <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: '800', color: '#10B981' }}>
              {savedToast}
            </div>
          )}
        </form>
      </div>

      {/* My Profile Friend Code Card */}
      <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '22px 32px', boxShadow: 'var(--shadow-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h4 style={{ fontSize: '17px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🔑</span> 내 프로필 고유 코드 (친구 추가용)
          </h4>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
            친구 &amp; 학급 탭에서 친구가 이 숫자+문자 코드를 입력하면 서로의 접속 상태를 확인할 수 있습니다.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span
            style={{
              padding: '10px 18px',
              borderRadius: '12px',
              backgroundColor: 'var(--input-bg)',
              border: '1.5px solid var(--border-color)',
              fontSize: '18px',
              fontWeight: '900',
              letterSpacing: '2px',
              color: '#3B82F6',
              fontFamily: 'monospace',
            }}
          >
            {myFriendCode}
          </span>
          <button
            type="button"
            onClick={handleCopyFriendCode}
            style={{
              padding: '10px 16px',
              borderRadius: '12px',
              backgroundColor: copiedCode ? '#10B981' : '#4F46E5',
              color: '#FFFFFF',
              border: 'none',
              fontWeight: '800',
              fontSize: '13px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {copiedCode ? '✓ 복사됨!' : '📋 코드 복사'}
          </button>
        </div>
      </div>
    </div>
  );
}
