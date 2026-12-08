import React from 'react';
import { useLanguage } from '../useLanguage.js';
import '../style/languageSelect.css';

const LanguageSelect = ({ variant = 'inline' }) => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className={`lang-switch-group ${variant === 'floating' ? 'floating' : ''}`}
      role="group"
      aria-label={lang === 'en' ? 'Language selector' : 'Chọn ngôn ngữ'}
    >
      <button
        type="button"
        className={`lang-switch-btn ${lang === 'vi' ? 'active' : ''}`}
        onClick={() => setLang('vi')}
        aria-pressed={lang === 'vi'}
      >
        VI
      </button>
      <button
        type="button"
        className={`lang-switch-btn ${lang === 'en' ? 'active' : ''}`}
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
      >
        EN
      </button>
    </div>
  );
};

export default LanguageSelect;
