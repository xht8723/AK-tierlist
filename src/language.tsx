import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { browserLanguage, copy } from './locale';
import type { Language } from './locale';
import { Icon } from './icons';

const key = 'ak-tierlist.language';
const LanguageContext = createContext<Language>('zh');

export function useLanguage() {
  const locale = useContext(LanguageContext);
  return { locale, t: copy[locale] };
}

function defaultLanguage() {
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // The language selector still works for this session.
  }
  return browserLanguage(navigator.languages);
}

export function LanguageProvider({ children }: { children: (select: ReactNode) => ReactNode }) {
  const [locale, setLocale] = useState(defaultLanguage);
  const [error, setError] = useState(false);
  const t = copy[locale];
  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-Hans' : 'en';
    document.title = t.site;
  }, [locale, t]);

  const selector = <div className="language-control">
    <select aria-label={t.language} value={locale} onChange={event => {
      const next = event.target.value as Language;
      setLocale(next);
      try {
        localStorage.setItem(key, next);
        setError(false);
      } catch {
        setError(true);
      }
    }}>
      <option value="zh" lang="zh-Hans">简体中文</option>
      <option value="en" lang="en">English</option>
    </select>
    <Icon name="chevron" size={15}/>
    {error && <span role="alert" className="language-error">{t.languageError}</span>}
  </div>;
  return <LanguageContext.Provider value={locale}>{children(selector)}</LanguageContext.Provider>;
}
