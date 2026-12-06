import { LanguageInfo, LanguageCode } from '../types/language';

export const SUPPORTED_LANGUAGES: Record<LanguageCode, LanguageInfo> = {
  ko: { code: 'ko', name: '한국어', nativeName: '한국어', flag: '🇰🇷' },
  en: { code: 'en', name: '영어', nativeName: 'English', flag: '🇺🇸' },
  vi: { code: 'vi', name: '베트남어', nativeName: 'Tiếng Việt', flag: '🇻🇳' },
  zh: { code: 'zh', name: '중국어', nativeName: '中文', flag: '🇨🇳' },
  ru: { code: 'ru', name: '러시아어', nativeName: 'Русский', flag: '🇷🇺' },
  ja: { code: 'ja', name: '일본어', nativeName: '日本語', flag: '🇯🇵' },
  uz: { code: 'uz', name: '우즈베크어', nativeName: "O'zbekcha", flag: '🇺🇿' },
  kk: { code: 'kk', name: '카자흐어', nativeName: 'Қазақша', flag: '🇰🇿' },
  tl: { code: 'tl', name: '필리핀어', nativeName: 'Tagalog', flag: '🇵🇭' },
};

export const LANGUAGE_LIST: LanguageInfo[] = Object.values(SUPPORTED_LANGUAGES);
