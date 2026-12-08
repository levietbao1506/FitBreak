import React from 'react';
import { Sparkles, Calculator } from 'lucide-react';
import { useLanguage } from '../useLanguage.js';
import '../style/medicalDisclaimer.css';

export const AiTransparencyBadge = ({ className = '' }) => {
  const { t } = useLanguage();
  return (
    <span className={`ai-transparency-badge ${className}`.trim()}>
      <Sparkles size={12} />
      <span>{t('[Do AI tổng hợp - Chỉ mang tính tham khảo]', '[AI-synthesized - For reference only]')}</span>
    </span>
  );
};

export const DeterministicBadge = ({
  label,
  className = '',
}) => {
  const { t } = useLanguage();
  const displayLabel = label || t('Tính toán theo công thức chuẩn / Bộ lọc dữ liệu', 'Standard Formula / Data Filter');
  return (
    <span className={`deterministic-source-badge ${className}`.trim()}>
      <Calculator size={12} />
      <span>{displayLabel}</span>
    </span>
  );
};

export default AiTransparencyBadge;
