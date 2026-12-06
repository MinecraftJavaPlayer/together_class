'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  playClickSound,
  unlockAudio,
  getCurrentSeason,
  SeasonType,
  updateUserActivityStatus,
  UserActivityStatus,
} from '@dahamkke/shared';

function getActivityForPath(pathname: string): { status: UserActivityStatus; label: string } {
  if (pathname.startsWith('/battle')) {
    return { status: 'battle', label: '1v1 퀴즈 배틀 중' };
  }
  if (pathname.startsWith('/quiz')) {
    return { status: 'quiz', label: '10문항 평가 풀이 중' };
  }
  if (
    pathname.startsWith('/translate') ||
    pathname.startsWith('/interpret') ||
    pathname.startsWith('/debate') ||
    pathname.startsWith('/persona') ||
    pathname.startsWith('/dictation') ||
    pathname.startsWith('/writing') ||
    pathname.startsWith('/notice')
  ) {
    return { status: 'learning', label: '교과서 학습 중' };
  }
  return { status: 'online', label: '로비 접속 중' };
}

export function ThemeWatcher() {
  const pathname = usePathname() || '/';

  // Track real-time activity status for Friends & Classroom presence
  useEffect(() => {
    if (pathname.startsWith('/login') || pathname.startsWith('/signup')) return;

    const { status, label } = getActivityForPath(pathname);
    updateUserActivityStatus(status, label);

    const heartbeat = setInterval(() => {
      const current = getActivityForPath(pathname);
      updateUserActivityStatus(current.status, current.label);
    }, 20000);

    return () => clearInterval(heartbeat);
  }, [pathname]);

  useEffect(() => {
    // Unlock audio engine on mount
    unlockAudio();

    // 1. Initial theme load on client-side mount
    const applyTheme = () => {
      const isDark = localStorage.getItem('dahamkke_dark_mode') === 'true';
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    };

    // 2. Initial season load on client-side mount (Strictly calendar-based, locked)
    const applySeason = () => {
      try {
        localStorage.removeItem('dahamkke_season_override');
      } catch (e) {}
      const season: SeasonType = getCurrentSeason();
      document.documentElement.setAttribute('data-season', season);
      document.documentElement.style.setProperty('--season-bg-desktop', `url('/backgrounds/desktop_${season}.jpg')`);
      document.documentElement.style.setProperty('--season-bg-mobile', `url('/backgrounds/mobile_${season}.jpg')`);
    };

    applyTheme();
    applySeason();

    // 3. Listen to custom theme change event
    const handleThemeChange = (e: any) => {
      if (e.detail === true) {
        document.documentElement.classList.add('dark');
      } else if (e.detail === false) {
        document.documentElement.classList.remove('dark');
      }
    };

    // 4. Listen to custom season change event
    const handleSeasonChange = () => {
      applySeason();
    };

    // 5. Global button click sound effect (Loud volume)
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest(
        'button, a, [role="button"], input, select, label, .card, .clickable, .dashboard-tab-btn, .tab-cards-grid > div, .btn, [onclick]'
      );
      if (interactive) {
        playClickSound();
      }
    };

    window.addEventListener('dahamkke_theme_changed', handleThemeChange as any);
    window.addEventListener('dahamkke_season_changed', handleSeasonChange as any);
    window.addEventListener('click', handleGlobalClick, true);

    return () => {
      window.removeEventListener('dahamkke_theme_changed', handleThemeChange as any);
      window.removeEventListener('dahamkke_season_changed', handleSeasonChange as any);
      window.removeEventListener('click', handleGlobalClick, true);
    };
  }, []);

  return null;
}
