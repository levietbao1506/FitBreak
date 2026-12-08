import { apiFetch } from '../apiFetch';
import { API_BASE_URL } from '../config';
import { useState } from 'react';
import { useLanguage } from '../useLanguage.js';
import LanguageSelect from './LanguageSelect';
import "../style/signUp.css";

const SignUp = ({ onSignUpSuccess, onGoToLogIn }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [id]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/register`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        if (Array.isArray(data.detail)) {
          throw new Error(data.detail[0].msg || t('Dữ liệu nhập vào không hợp lệ!', 'Invalid input data!'));
        }
        throw new Error(data.detail || data.message || t('Đăng ký thất bại!', 'Sign up failed!'));
      }

      onSignUpSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="signup-vitalab-signup-page">
      <LanguageSelect variant="floating" />
      <div className="signup-vitalab-content-wrapper">
        <div className="signup-vitalab-logo-section">
          <div className="signup-badge-hero">
            <span>🛡️</span>
            <span>{t('NỀN TẢNG Y TẾ & PHỤC HỒI THỂ LỰC', 'HEALTH & PHYSICAL RECOVERY PLATFORM')}</span>
          </div>
          <h1 className="signup-vitalab-logo">
            Vita<span className="signup-logo-accent">Lab</span>
          </h1>
          <p className="signup-hero-tagline">
            {t(
              'Giải pháp theo dõi chỉ số sinh hiệu, lịch trình vận động thể chất khoa học và hỗ trợ dinh dưỡng chuẩn y khoa được cá nhân hóa bởi AI.',
              'Track your vital signs, build science-backed workout schedules, and get AI-assisted nutrition guidance personalized for you.'
            )}
          </p>
          <div className="signup-features-list">
            <div className="signup-feature-item">
              <span className="signup-feature-icon">🩺</span>
              <span>{t('Theo dõi chỉ số sinh hiệu (BMI, Huyết áp, SpO2, Đường huyết)', 'Track vital metrics (BMI, Blood Pressure, SpO2, Glucose)')}</span>
            </div>
            <div className="signup-feature-item">
              <span className="signup-feature-icon">🥗</span>
              <span>{t('Gợi ý thực đơn tham khảo theo mục tiêu cá nhân', 'Reference meal suggestions tailored to your goal')}</span>
            </div>
            <div className="signup-feature-item">
              <span className="signup-feature-icon">🤖</span>
              <span>{t('Trợ lý tra cứu thông tin sức khỏe hỗ trợ 24/7', '24/7 AI health information lookup assistant')}</span>
            </div>
          </div>
        </div>

        <div className="signup-form-container">
          <div className="signup-form-header">
            <h2>{t('Tạo Tài Khoản Mới', 'Create New Account')}</h2>
            <p>{t('Bắt đầu hành trình nâng cao và bảo vệ sức khỏe toàn diện ngay hôm nay', 'Start your comprehensive health & wellness journey today')}</p>
          </div>

          <form className="signup-form" onSubmit={handleSubmit}>
            {error && <div className="signup-error-alert">⚠️ {error}</div>}
            
            <div className="signup-form-group">
              <label htmlFor="email" className="signup-form-label">{t('Email đăng ký', 'Email Address')}</label>
              <input 
                type="email" 
                id="email" 
                className="signup-form-input" 
                placeholder={t('tennguoidung@example.com', 'user@example.com')}
                value={formData.email}
                onChange={handleChange}
                required
              />
            </div>

            <div className="signup-form-group">
              <label htmlFor="password" className="signup-form-label">{t('Mật khẩu (ít nhất 8 ký tự)', 'Password (min 8 characters)')}</label>
              <input 
                type="password" 
                id="password" 
                className="signup-form-input" 
                placeholder="••••••••"
                value={formData.password}
                onChange={handleChange}
                minLength="8"
                maxLength="256"
                autoComplete="new-password"
                required
              />
            </div>
            
            <div className="signup-form-actions">
              <button type="submit" className="signup-submit-btn" disabled={loading}>
                {loading ? t('Đang tạo hồ sơ...', 'Creating account...') : t('Đăng Ký Tài Khoản', 'Sign Up')}
              </button>
              
              <div className="signup-divider-row">
                <span className="divider-line"></span>
                <span className="divider-text">{t('Đã có tài khoản?', 'Already have an account?')}</span>
                <span className="divider-line"></span>
              </div>

              <button type="button" className="signup-switch-btn" onClick={onGoToLogIn}>
                {t('Đăng nhập ngay', 'Sign in now')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SignUp;
