export type LanguageCode = 'ko' | 'en' | 'ru' | 'zh' | 'vi' | 'ja' | 'uz' | 'kk' | 'tl';

export interface LanguageInfo {
  code: LanguageCode;
  name: string;
  nativeName: string;
  flag: string;
}
