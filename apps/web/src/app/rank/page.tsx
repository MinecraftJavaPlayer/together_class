'use client';

import React, { useState, useEffect } from 'react';
// @ts-ignore
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  RANK_TIERS,
  UNRANKED_TIER,
  MASTER_MIN_POINTS,
  getUserRank,
  UserProfile,
  getCurrentUser,
  getAllUsers,
  getRankByPoints,
  getTierColor,
} from '@dahamkke/shared';
import { SidebarNav } from '../components/SidebarNav';
import { RankSVGIcon } from '../components/RankSVGIcon';

export default function WebRankPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<UserProfile>(getCurrentUser());
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    // Session check: if no active user session, redirect to login page
    const savedSession = localStorage.getItem('dahamkke_current_user');
    if (!savedSession) {
      router.push('/login');
      return;
    }

    setIsDarkMode(localStorage.getItem('dahamkke_dark_mode') === 'true');
    loadData();
    const handleUserUpdate = (e: any) => {
      loadData();
    };
    window.addEventListener('dahamkke_user_updated', handleUserUpdate);
    return () => window.removeEventListener('dahamkke_user_updated', handleUserUpdate);
  }, []);

  const loadData = () => {
    const cur = getCurrentUser();
    setCurrentUser(cur);
    setAllUsers(getAllUsers());
  };

  // Filter out guest users from leaderboard so guests don't clutter ranks
  const validUsers = allUsers.filter(u => 
    u.id !== 'guest' && 
    !u.id.startsWith('guest') &&
    u.email !== 'guest@dahamkke.kr' && 
    !u.name.includes('게스트')
  );

  // MUST SORT BY POINTS DESCENDING FIRST!
  const sortedUsers = [...validUsers].sort((a, b) => (b.points || 0) - (a.points || 0));

  // Dynamic Leaderboard sorted by Points descending!
  // Grandmaster is strictly assigned to TOP 5 among Masters (points >= 5400)
  const sortedLeaderboard = sortedUsers.map((user, index) => {
    const pts = user.points || 0;
    const isUnranked = !user.isPlacementCompleted && (!user.points || user.points <= 0);
    const baseTier = isUnranked ? UNRANKED_TIER : getRankByPoints(pts);
    const isGrandmaster = !isUnranked && pts >= MASTER_MIN_POINTS && index < 5;
    const tier = isGrandmaster ? (RANK_TIERS.find(r => r.id === 'grandmaster') || baseTier) : baseTier;
    const tierThemeColor = getTierColor(tier.tierGroup);
    return {
      rankNo: index + 1,
      name: user.name || '학생',
      avatarUrl: user.avatarUrl,
      avatarEmoji: user.avatarEmoji,
      points: pts,
      tier: tier.name,
      tierGroup: tier.tierGroup,
      subTier: tier.subTier || '1',
      color: tierThemeColor,
      bgColor: tier.bgColor || '#FEF3C7',
      isUser: !!(currentUser && currentUser.id !== 'guest' && (user.id === currentUser.id || (Boolean(user.email) && Boolean(currentUser.email) && user.email.toLowerCase() === currentUser.email.toLowerCase()))),
    };
  });

  // Dynamic Current Season Key (e.g. 2026-08)
  const currentSeason = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const currentRank = getUserRank(currentUser);

  return (
    <div className="dashboard-container">
      {/* 100% Fixed Left Sidebar Nav */}
      <SidebarNav />

      {/* Main Page Container */}
      <main className="main-content" style={{ display: 'flex', flexDirection: 'column', padding: '28px 32px', backgroundColor: 'var(--bg-main)', transition: 'background-color 0.2s ease' }}>
        {/* Fixed Title Header */}
        <div style={{ flexShrink: 0, marginBottom: '20px' }}>
          <h1 style={{ fontSize: '26px', fontWeight: '900', color: 'var(--text-main)', marginBottom: '4px' }}>🏆 월간 랭크 & 학급 실시간 리더보드</h1>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', margin: 0 }}>1v1 턴제 퀴즈 랭크전에서 승리하여 랭크와 순위를 올려보세요! (마스터 5400~ · 그랜드마스터 마스터 중 TOP 5)</p>
        </div>

        {/* Hero Current Rank Status Banner */}
        <div style={{
          flexShrink: 0,
          background: 'var(--card-bg)',
          border: `2.5px solid ${getTierColor(currentRank.tierGroup)}`,
          padding: '20px 28px',
          borderRadius: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          boxShadow: `0 4px 20px ${getTierColor(currentRank.tierGroup)}25`,
          flexWrap: 'wrap',
          gap: '16px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div style={{ position: 'relative' }}>
              <RankSVGIcon
                tierGroup={currentRank.tierGroup as any}
                subTier={currentRank.subTier || '1'}
                size={84}
              />
            </div>

            <div>
               <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-muted)' }}>시즌: {currentSeason} | 사용자: {currentUser?.name ? currentUser.name.replace(/[()]/g, '') : '로딩 중...'}</div>
               <h2 style={{ fontSize: '30px', fontWeight: '900', color: currentRank.color || 'var(--text-main)', margin: '2px 0' }}>{currentRank.name}</h2>
               <div style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-main)' }}>
                 {currentRank.tierGroup === 'unranked' ? '📋 배치 미완료 (1v1 랭크전 대결로 티어 배치)' : `누적 포인트: ${currentUser?.points ?? 0} pt`}
               </div>
            </div>
          </div>

          <Link href="/battle" style={{ backgroundColor: '#F59E0B', color: 'white', padding: '14px 24px', borderRadius: '16px', fontWeight: '900', fontSize: '15px', textDecoration: 'none', boxShadow: '0 4px 12px rgba(245, 158, 11, 0.35)' }}>
            {currentRank.tierGroup === 'unranked' ? '⚔️ 1v1 배치 랭크전 시작 ➔' : '⚔️ 1v1 랭크전 도전하기 ➔'}
          </Link>
        </div>

        {/* Responsive Flex Container for Dual Cards */}
        <div className="rank-flex-container" style={{ flex: 1, minHeight: 0, display: 'flex', gap: '24px' }}>
          {/* Dynamic Class Leaderboard Card */}
          <div style={{ flex: 1, background: 'var(--card-bg)', border: '1.5px solid var(--border-color)', padding: '24px', borderRadius: '24px', boxShadow: 'var(--shadow-soft)', display: 'flex', flexDirection: 'column', height: '100%', minHeight: '340px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexShrink: 0 }}>
              <h3 style={{ fontSize: '19px', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>🥇 학급 실시간 포인트 리더보드</h3>
            </div>

            {/* ONLY Inner Items List Scrolls! */}
            <div className="inner-scroll" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '6px' }}>
              {sortedLeaderboard.map((item) => {
                const itemRankColor = item.color;
                return (
                  <div
                    key={item.name}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '14px 20px',
                      borderRadius: '18px',
                      backgroundColor: item.isUser ? 'var(--highlight-dialog-bg)' : 'var(--input-bg)',
                      border: item.isUser ? `3px solid ${itemRankColor}` : `2px solid ${itemRankColor}70`,
                      boxShadow: item.isUser ? `0 0 20px ${itemRankColor}50` : 'none',
                      flexShrink: 0,
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                    }}
                  >
                    <span style={{ fontWeight: '900', fontSize: '17px', width: '65px', color: item.rankNo <= 3 ? '#D97706' : 'var(--text-muted)' }}>
                      {item.rankNo === 1 ? '🥇 1위' : item.rankNo === 2 ? '🥈 2위' : item.rankNo === 3 ? '🥉 3위' : `${item.rankNo}위`}
                    </span>

                    {/* Profile Avatar + SVG Rank Icon */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
                      <div style={{ width: '44px', height: '44px', borderRadius: '50%', backgroundColor: 'var(--card-bg)', border: `2px solid ${itemRankColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px', overflow: 'hidden', flexShrink: 0 }}>
                        {item.avatarUrl ? (
                          <img src={item.avatarUrl} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          item.avatarEmoji || '👦'
                        )}
                      </div>
                      <RankSVGIcon
                        tierGroup={item.tierGroup as any}
                        subTier={item.subTier || '1'}
                        size={52}
                      />
                      <div>
                        <span style={{ fontWeight: item.isUser ? '900' : '800', fontSize: '17px', color: item.isUser ? '#3B82F6' : 'var(--text-main)', display: 'block' }}>
                          {item.name.replace(/[()]/g, '')} {item.isUser && '⭐️ (나)'}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>
                          티어: {item.tier}
                        </span>
                      </div>
                    </div>

                    <span style={{ fontWeight: '900', fontSize: '16px', color: 'var(--text-main)' }}>
                      {item.points} pt <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)' }}>({item.tier})</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 13 Rank Tiers Guide Card */}
          <div className="tier-guide-card" style={{ width: '380px', background: 'var(--card-bg)', border: '1.5px solid var(--border-color)', padding: '24px', borderRadius: '24px', boxShadow: 'var(--shadow-soft)', display: 'flex', flexDirection: 'column', height: '100%', minHeight: '340px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexShrink: 0 }}>
              <h3 style={{ fontSize: '19px', fontWeight: '800', margin: 0, color: 'var(--text-main)' }}>📜 전체 {RANK_TIERS.length}개 랭크 티어 안내</h3>
            </div>

            {/* ONLY Inner Items List Scrolls! */}
            <div className="inner-scroll" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingRight: '6px' }}>
              {RANK_TIERS.map((tier) => (
                <div key={tier.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '12px', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
                  <RankSVGIcon tierGroup={tier.tierGroup as any} subTier={tier.subTier || '1'} size={46} />
                  <span style={{ fontWeight: '800', fontSize: '15px', color: (tier as any).color, flex: 1, marginLeft: '12px' }}>{tier.name}</span>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '700' }}>
                    {tier.id === 'grandmaster'
                      ? '마스터 중 TOP 5'
                      : tier.id === 'master'
                      ? `${MASTER_MIN_POINTS} ~ MAX`
                      : `${tier.minPoints} ~ ${tier.maxPoints} pt`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
