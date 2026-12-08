import { apiFetch } from '../apiFetch';
import { API_BASE_URL } from '../config';
import { useState } from 'react';
import { useLanguage } from '../useLanguage.js';
import LanguageSelect from './LanguageSelect';
import "../style/logIn.css";

const LogIn = ({ onLoginSuccess, onGoToSignUp, notice = '' }) => {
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
      const response = await apiFetch(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: "include",
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        if (Array.isArray(data.detail)) {
          throw new Error(data.detail[0].msg || t('Dữ liệu nhập vào không hợp lệ!', 'Invalid input data!'));
        }
        throw new Error(data.detail || data.message || t('Đăng nhập thất bại!', 'Sign in failed!'));
      }

      onLoginSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-vitalab-login-page">
      <LanguageSelect variant="floating" />
      <div className="login-vitalab-content-wrapper">
        <div className="login-vitalab-logo-section">
          <div className="login-badge-hero">
            <span>🛡️</span>
            <span>{t('NỀN TẢNG Y TẾ & PHỤC HỒI THỂ LỰC', 'HEALTH & PHYSICAL RECOVERY PLATFORM')}</span>
          </div>
          <h1 className="login-vitalab-logo">
            Vita<span className="login-logo-accent">Lab</span>
          </h1>
          <p className="login-hero-tagline">
            {t(
              'Giải pháp theo dõi chỉ số sinh hiệu, lịch trình vận động thể chất khoa học và hỗ trợ dinh dưỡng chuẩn y khoa được cá nhân hóa bởi AI.',
              'Track your vital signs, build science-backed workout schedules, and get AI-assisted nutrition guidance personalized for you.'
            )}
          </p>
          <div className="login-features-list">
            <div className="feature-item">
              <span className="feature-icon">🩺</span>
              <span>{t('Theo dõi chỉ số sinh hiệu (BMI, Huyết áp, SpO2, Đường huyết)', 'Track vital metrics (BMI, Blood Pressure, SpO2, Glucose)')}</span>
            </div>
            <div className="feature-item">
              <span className="feature-icon">🥗</span>
              <span>{t('Gợi ý thực đơn tham khảo theo mục tiêu cá nhân', 'Reference meal suggestions tailored to your goal')}</span>
            </div>
            <div className="feature-item">
              <span className="feature-icon">🤖</span>
              <span>{t('Trợ lý tra cứu thông tin sức khỏe hỗ trợ 24/7', '24/7 AI health information lookup assistant')}</span>
            </div>
          </div>
        </div>

        <div className="login-form-container">
          <div className="login-form-header">
            <h2>{t('Đăng Nhập Hệ Thống', 'Sign In')}</h2>
            <p>{t('Truy cập ghi chú chỉ số cá nhân và tiếp tục lộ trình chăm sóc sức khỏe của bạn', 'Access your health notes and continue your wellness journey')}</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            {notice && <div className="login-success-alert">✅ {notice}</div>}
            {error && <div className="login-error-alert">⚠️ {error}</div>}
            
            <div className="login-form-group">
              <label htmlFor="email" className="login-form-label">{t('Email tài khoản', 'Account Email')}</label>
              <input 
                type="email" 
                id="email" 
                className="login-form-input" 
                placeholder={t('bacsi_hoac_benhnhan@example.com', 'user@example.com')}
                value={formData.email}
                onChange={handleChange}
                required
              />
            </div>

            <div className="login-form-group">
              <label htmlFor="password" className="login-form-label">{t('Mật khẩu', 'Password')}</label>
              <input 
                type="password" 
                id="password" 
                className="login-form-input" 
                placeholder="••••••••"
                value={formData.password}
                onChange={handleChange}
                required
              />
            </div>
            
            <div className="login-form-actions">
              <button type="submit" className="login-submit-btn" disabled={loading}>
                {loading ? t('Đang xác thực bảo mật...', 'Authenticating...') : t('Đăng Nhập', 'Sign In')}
              </button>
              
              <div className="login-divider-row">
                <span className="divider-line"></span>
                <span className="divider-text">{t('Chưa có hồ sơ?', 'New here?')}</span>
                <span className="divider-line"></span>
              </div>

              <button type="button" className="login-switch-btn" onClick={onGoToSignUp}>
                {t('Đăng ký tài khoản mới', 'Create an account')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default LogIn;
