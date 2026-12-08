import { createContext, useContext } from 'react';

export const LanguageContext = createContext({
  lang: 'vi',
  setLang: () => {},
  toggleLang: () => {},
  t: (vi) => vi,
});

export const useLanguage = () => useContext(LanguageContext);
