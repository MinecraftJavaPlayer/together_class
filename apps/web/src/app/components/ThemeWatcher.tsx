'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  playClickSound,
  unlockAudio,
  getCurrentSeason,
  SeasonType,
  updateUserActivityStatus,
  UserActivityStatus,
  getCurrentUser,
  getUiLanguage,
  isGuestUser,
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

function getScaleFactor(scaleKey: string | null): number {
  if (scaleKey === '115') return 1.15;
  if (scaleKey === '130') return 1.3;
  return 1.0;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'SVG', 'PATH', 'IMG', 'CANVAS', 'VIDEO', 'AUDIO', 'LINK', 'META', 'NOSCRIPT']);

/**
 * Scales BOTH root rem font-size and inline px font-sizes cleanly across the DOM.
 * Stores original inline px size in data-base-fs so toggling 100% / 115% / 130% is exact and reversible.
 */
function applyFontScaleToDOM(scaleKey: string | null): void {
  if (typeof document === 'undefined' || !document.body) return;

  const user = getCurrentUser();
  // Guest accounts always use default 100% scale (settings disabled for guests)
  const effectiveKey = isGuestUser(user) ? '100' : (scaleKey || '100');
  const factor = getScaleFactor(effectiveKey);

  if (effectiveKey === '100') {
    document.documentElement.removeAttribute('data-font-scale');
    document.documentElement.style.fontSize = '';
  } else {
    document.documentElement.setAttribute('data-font-scale', effectiveKey);
    document.documentElement.style.fontSize = `${Math.round(16 * factor * 10) / 10}px`;
  }

  const allElements = document.body.querySelectorAll<HTMLElement>('*');
  for (let i = 0; i < allElements.length; i++) {
    const el = allElements[i];
    if (SKIP_TAGS.has(el.tagName)) continue;

    const inlineFs = el.style.fontSize;
    if (!inlineFs) continue;

    // Only process px-based inline font sizes
    if (!inlineFs.endsWith('px')) continue;

    const appliedFs = el.dataset.appliedFs;
    const appliedScale = el.dataset.appliedScale;

    // Already scaled to this exact factor
    if (appliedFs === inlineFs && appliedScale === String(factor)) {
      continue;
    }

    // Determine base font size
    let basePx: number;
    if (el.dataset.baseFs && appliedFs === inlineFs) {
      basePx = parseFloat(el.dataset.baseFs);
    } else {
      const parsed = parseFloat(inlineFs);
      if (Number.isNaN(parsed) || parsed <= 0) continue;
      basePx = parsed;
      el.dataset.baseFs = String(basePx);
    }

    if (factor === 1) {
      const restored = `${basePx}px`;
      if (inlineFs !== restored) {
        el.style.fontSize = restored;
      }
      delete el.dataset.appliedFs;
      delete el.dataset.appliedScale;
    } else {
      const scaled = `${Math.round(basePx * factor * 10) / 10}px`;
      el.dataset.appliedFs = scaled;
      el.dataset.appliedScale = String(factor);
      el.style.fontSize = scaled;
    }
  }
}

export function ThemeWatcher() {
  const pathname = usePathname() || '/';
  const rafRef = useRef<number | null>(null);

  // Track real-time activity status & sync document lang
  useEffect(() => {
    const user = getCurrentUser();
    document.documentElement.lang = getUiLanguage(user);

    if (!pathname.startsWith('/login') && !pathname.startsWith('/signup')) {
      const { status, label } = getActivityForPath(pathname);
      updateUserActivityStatus(status, label);

      const heartbeat = setInterval(() => {
        const current = getActivityForPath(pathname);
        updateUserActivityStatus(current.status, current.label);
      }, 20000);

      return () => clearInterval(heartbeat);
    }
  }, [pathname]);

  // Re-apply font scale whenever route changes
  useEffect(() => {
    const savedScale = localStorage.getItem('dahamkke_font_scale');
    const timer = setTimeout(() => {
      applyFontScaleToDOM(savedScale);
    }, 30);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    // Unlock audio engine on mount
    unlockAudio();

    const applyTheme = () => {
      const isDark = localStorage.getItem('dahamkke_dark_mode') === 'true';
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    };

    const applySeason = () => {
      try {
        localStorage.removeItem('dahamkke_season_override');
      } catch (e) {}
      const season: SeasonType = getCurrentSeason();
      document.documentElement.setAttribute('data-season', season);
      document.documentElement.style.setProperty('--season-bg-desktop', `url('/backgrounds/desktop_${season}.jpg')`);
      document.documentElement.style.setProperty('--season-bg-mobile', `url('/backgrounds/mobile_${season}.jpg')`);
    };

    const scheduleFontScalePass = () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        applyFontScaleToDOM(localStorage.getItem('dahamkke_font_scale'));
      });
    };

    applyTheme();
    applySeason();
    scheduleFontScalePass();

    // Observe newly mounted/updated DOM nodes so font scaling applies dynamically on tab switches & modals
    const observer = new MutationObserver(() => {
      const scaleKey = localStorage.getItem('dahamkke_font_scale');
      if (scaleKey && scaleKey !== '100') {
        scheduleFontScalePass();
      }
    });
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style'],
      });
    }

    const handleThemeChange = (e: any) => {
      if (e.detail === true) {
        document.documentElement.classList.add('dark');
      } else if (e.detail === false) {
        document.documentElement.classList.remove('dark');
      }
    };

    const handleSeasonChange = () => {
      applySeason();
    };

    const handleFontScaleChange = (e: any) => {
      const nextKey = typeof e.detail === 'string' ? e.detail : localStorage.getItem('dahamkke_font_scale');
      applyFontScaleToDOM(nextKey);
    };

    const handleUserUpdate = () => {
      const user = getCurrentUser();
      document.documentElement.lang = getUiLanguage(user);
      scheduleFontScalePass();
    };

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
    window.addEventListener('dahamkke_font_scale_changed', handleFontScaleChange as any);
    window.addEventListener('dahamkke_user_updated', handleUserUpdate as any);
    window.addEventListener('click', handleGlobalClick, true);

    return () => {
      observer.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('dahamkke_theme_changed', handleThemeChange as any);
      window.removeEventListener('dahamkke_season_changed', handleSeasonChange as any);
      window.removeEventListener('dahamkke_font_scale_changed', handleFontScaleChange as any);
      window.removeEventListener('dahamkke_user_updated', handleUserUpdate as any);
      window.removeEventListener('click', handleGlobalClick, true);
    };
  }, []);

  return null;
}
