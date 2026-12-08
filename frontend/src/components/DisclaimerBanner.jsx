import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '../useLanguage.js';
import '../style/medicalDisclaimer.css';

const DisclaimerBanner = ({
  sticky = true,
  text,
  className = '',
}) => {
  const { t } = useLanguage();
  const displayText =
    text ||
    t(
      'Thông tin chỉ mang tính tham khảo do AI hỗ trợ, không thay thế chẩn đoán hay tư vấn y tế chuyên nghiệp.',
      'Information is for AI-assisted reference only and does not replace professional medical diagnosis or advice.'
    );

  return (
    <div
      className={`med-disclaimer-banner ${sticky ? 'is-sticky' : ''} ${className}`.trim()}
      role="note"
      aria-label={t('Cảnh báo tham khảo', 'Reference disclaimer')}
    >
      <AlertTriangle size={16} className="med-disclaimer-banner-icon" />
      <p className="med-disclaimer-banner-text">{displayText}</p>
    </div>
  );
};

export default DisclaimerBanner;
