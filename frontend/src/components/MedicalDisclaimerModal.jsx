import React, { useState, useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../useLanguage.js';
import '../style/medicalDisclaimer.css';

export const AI_HEALTH_CONSENT_KEY = 'ai_health_consent_v1';

const MedicalDisclaimerModal = ({ isOpen = true, onAccept }) => {
  const { t } = useLanguage();
  const [checked, setChecked] = useState(false);
  const modal = useRef(null);

  // Chặn phím ESC để người dùng không thể bỏ qua bước xác nhận
  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    const dialog = modal.current;
    dialog?.focus();
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.key !== 'Tab' || !dialog) return;
      const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || (e.shiftKey && document.activeElement === first)
          || (!e.shiftKey && document.activeElement === last)
          || !controls.includes(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (!checked) return;
    try {
      localStorage.setItem(AI_HEALTH_CONSENT_KEY, 'true');
    } catch {
      // Ignore storage errors in restricted environments
    }
    if (onAccept) {
      onAccept();
    }
  };

  return (
    <div
      className="med-consent-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-consent-title"
      ref={modal}
      tabIndex={-1}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="med-consent-modal" onClick={(e) => e.stopPropagation()}>
        <div className="med-consent-header">
          <div className="med-consent-icon">
            <ShieldAlert size={22} />
          </div>
          <h3 id="med-consent-title" className="med-consent-title">
            {t('Lưu ý về giới hạn hỗ trợ của AI', 'Notice on AI Support Limitations')}
          </h3>
        </div>

        <div className="med-consent-body">
          <p>
            {t(
              'Các thông tin, gợi ý thực đơn và phân tích chỉ số trong mục này được hỗ trợ bởi trí tuệ nhân tạo (AI) và công thức tham khảo.',
              'The information, meal suggestions, and metric analyses in this section are supported by AI and reference formulas.'
            )}
          </p>
          <p>
            {t(
              'Công cụ không cung cấp dịch vụ khám chữa bệnh, chẩn đoán y khoa hay thay thế cho bác sĩ hoặc chuyên gia y tế.',
              'This tool does not provide medical treatment, diagnosis, or replace a licensed physician or healthcare professional.'
            )}
          </p>
        </div>

        <label className="med-consent-checkbox-label">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          <span>
            {t(
              'Tôi hiểu đây là công cụ hỗ trợ tham khảo bằng AI, không thay thế chẩn đoán hay chỉ định của bác sĩ',
              'I understand this is an AI reference tool and does not replace a doctor’s diagnosis or prescription'
            )}
          </span>
        </label>

        <div className="med-consent-actions">
          <button
            type="button"
            className="med-consent-btn"
            disabled={!checked}
            onClick={handleConfirm}
          >
            {t('Tôi đã hiểu và tiếp tục', 'I understand and continue')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MedicalDisclaimerModal;
