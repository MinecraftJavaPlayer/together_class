'use client';

import React, { useState, useEffect } from 'react';
// @ts-ignore
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  getCurrentUser,
  isAllLearningCompleted,
  getCurrentSeason,
  SEASONS,
  SeasonType,
  APP_VERSION,
  getUiText,
  UserProfile,
} from '@dahamkke/shared';

export function SidebarNav() {
  const pathname = usePathname() || '/';
  const [currentUser, setCurrentUser] = useState<UserProfile>(getCurrentUser());
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [currentSeasonKey, setCurrentSeasonKey] = useState<SeasonType>('autumn');

  useEffect(() => {
    setCurrentUser(getCurrentUser());
    setCurrentSeasonKey(getCurrentSeason());

    const handleUserUpdate = () => {
      setCurrentUser(getCurrentUser());
    };
    const updateSeason = () => {
      setCurrentSeasonKey(getCurrentSeason());
    };
    window.addEventListener('dahamkke_user_updated', handleUserUpdate);
    window.addEventListener('dahamkke_season_changed', updateSeason);
    return () => {
      window.removeEventListener('dahamkke_user_updated', handleUserUpdate);
      window.removeEventListener('dahamkke_season_changed', updateSeason);
    };
  }, []);

  const isQuizUnlocked = isAllLearningCompleted(currentUser);
  const t = getUiText(currentUser);
  const activeSeasonConfig = SEASONS[currentSeasonKey] || SEASONS.autumn;

  const navItems = [
    { href: '/', label: `🏠 ${t.navHome}` },
    { href: '/rank', label: `🏆 ${t.navRank}`, highlight: true, color: 'var(--nav-highlight-rank-text)', bg: 'var(--nav-highlight-rank-bg)' },
    { href: '/battle', label: `⚔️ ${t.navBattle}`, highlight: true, color: '#16A34A', bg: '#DCFCE7' },
    {
      href: isQuizUnlocked ? '/quiz' : '/translate',
      label: isQuizUnlocked ? `📝 ${t.navQuiz}` : `🔒 ${t.navQuizLocked}`,
      highlight: true,
      color: isQuizUnlocked ? 'var(--nav-highlight-quiz-text)' : '#94A3B8',
      bg: isQuizUnlocked ? 'var(--nav-highlight-quiz-bg)' : '#334155',
    },
    { href: '/translate', label: `📷 ${t.navTranslate}` },
    { href: '/interpret', label: `🎙️ ${t.navInterpret}` },
    { href: '/debate', label: `💬 ${t.navDebate}` },
    { href: '/persona', label: `🎭 ${t.navPersona}` },
    { href: '/dictation', label: `✍️ ${t.navDictation}` },
    { href: '/notice', label: `📄 ${t.navNotice}` },
    { href: '/records', label: `📚 ${t.navRecords}` },
  ];

  return (
    <aside className={`sidebar ${isMobileMenuOpen ? 'mobile-open' : ''}`}>
      {/* Top Header Row for Mobile & Brand Logo */}
      <div className="sidebar-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: '16px' }}>
        <div className="brand-logo" style={{ padding: '0 10px', display: 'flex', alignItems: 'center', flex: 1 }}>
          <img
            src="/logo_light.png"
            alt="다함께 교실 Logo"
            className="logo-light"
            style={{ width: 'auto', height: '42px', maxHeight: '42px', objectFit: 'contain' }}
          />
          <img
            src="/logo_dark.png"
            alt="다함께 교실 Logo"
            className="logo-dark"
            style={{ width: 'auto', height: '42px', maxHeight: '42px', objectFit: 'contain' }}
          />
        </div>

        {/* Mobile Menu Toggle Button */}
        <button
          className="mobile-toggle-btn"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label="Toggle navigation menu"
          style={{
            background: 'var(--card-bg)',
            border: '1.5px solid var(--border-color)',
            color: 'var(--text-main)',
            padding: '8px 14px',
            borderRadius: '10px',
            fontWeight: '800',
            fontSize: '14px',
            cursor: 'pointer',
          }}
        >
          {isMobileMenuOpen ? '✕' : '☰'}
        </button>
      </div>

      {/* Navigation List */}
      <ul className="nav-list" style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px', padding: 0, margin: 0, width: '100%' }}>
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li
              key={item.href}
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setIsMobileMenuOpen(false)}
              style={{
                borderRadius: '12px',
                backgroundColor: isActive ? '#CCFBF1' : item.bg || 'transparent',
              }}
            >
              <Link
                href={item.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  fontWeight: isActive || item.highlight ? '800' : '600',
                  color: isActive ? '#0D9488' : item.color || '#1F2937',
                  textDecoration: 'none',
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              >
                {item.label}
              </Link>
            </li>
          );
        })}

        <li className="nav-item" onClick={() => setIsMobileMenuOpen(false)} style={{ marginTop: 'auto', borderRadius: '12px', backgroundColor: 'var(--nav-highlight-admin-bg)' }}>
          <Link
            href="/admin"
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '12px 16px',
              borderRadius: '12px',
              fontWeight: '700',
              color: 'var(--nav-highlight-admin-text)',
              textDecoration: 'none',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            {currentUser?.role === 'teacher' ? `👨‍🏫 ${t.navTeacherConsole}` : `🔒 ${t.navTeacherConsoleLocked}`}
          </Link>
        </li>

        {/* Real-time Season Wallpaper & Version Badge */}
        <li style={{ listStyle: 'none', marginTop: '10px' }}>
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '14px',
              backgroundColor: 'var(--card-bg)',
              border: '1.5px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: 'var(--shadow-soft)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>{activeSeasonConfig.icon}</span>
              <div>
                <div style={{ fontSize: '12px', fontWeight: '800', color: 'var(--text-main)' }}>
                  {activeSeasonConfig.name}
                </div>
                <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)' }}>
                  {activeSeasonConfig.dateRange}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px' }}>
              <span style={{ fontSize: '11px', fontWeight: '800', color: '#10B981', backgroundColor: '#ECFDF5', padding: '2px 6px', borderRadius: '6px' }}>
                {t.seasonApplied}
              </span>
              <span style={{ fontSize: '10px', fontWeight: '900', color: '#6366F1', backgroundColor: 'rgba(99, 102, 241, 0.14)', padding: '1px 6px', borderRadius: '6px' }}>
                {APP_VERSION}
              </span>
            </div>
          </div>
        </li>
      </ul>
    </aside>
  );
}
