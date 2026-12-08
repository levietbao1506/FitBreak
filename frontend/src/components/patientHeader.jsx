import React from 'react';
import LogOut from './logOut';
import CoinIcon from './CoinIcon';
import LanguageSelect from './LanguageSelect';
import { HelpCircle } from 'lucide-react';
import { useLanguage } from '../useLanguage.js';
import '../style/patientHeader.css';

/**
 * PatientHeader Component
 * Giao diện Header & Vitals Summary y khoa chuẩn mực (Clinical & MedTech Web Platform).
 * Đáp ứng chuẩn WCAG 2.1 AA, Mobile-First, hạn chế tải nhận thức (low cognitive load).
 */
const PatientHeader = ({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  onOpenTour
}) => {
  const { t } = useLanguage();
  const name = user?.nickname || t("Chiến binh", "User");
  const height = user?.height || 0;
  const weight = user?.weight || 0;
  const bmi = height > 0 ? (weight / ((height / 100) ** 2)).toFixed(1) : user?.bmi || "--";
  const levelOfActivity = user?.level_of_physical_activity || "medium";
  const foodRecommendation = user?.food_recommendation;
  const coins = user?.coins || 0;

  // Đánh giá thể trạng BMI theo chuẩn WHO / Y tế Châu Á
  const getBmiStatus = (bmiVal) => {
    const val = parseFloat(bmiVal);
    if (isNaN(val)) return { text: t("Chưa đo đạc", "Not measured"), badge: "badge-primary" };
    if (val < 18.5) return { text: t("Nhẹ cân (CED)", "Underweight"), badge: "badge-warning" };
    if (val < 23.0) return { text: t("Thể trạng chuẩn", "Normal"), badge: "badge-success" };
    if (val < 25.0) return { text: t("Tiền béo phì", "Overweight"), badge: "badge-warning" };
    return { text: t("Béo phì / Cần điều chỉnh", "Obese / Needs care"), badge: "badge-danger" };
  };

  // Cường độ vận động y tế
  const getActivityLevelLabel = (lvl) => {
    switch (lvl) {
      case 'heavy':
        return { text: t('Cường độ cao (Heavy)', 'High Intensity (Heavy)'), badge: 'badge-primary' };
      case 'medium':
        return { text: t('Cường độ vừa (Medium)', 'Moderate (Medium)'), badge: 'badge-success' };
      case 'light':
      default:
        return { text: t('Vận động nhẹ / Phục hồi (Light)', 'Light / Recovery (Light)'), badge: 'badge-warning' };
    }
  };

  const bmiMeta = getBmiStatus(bmi);
  const activityMeta = getActivityLevelLabel(levelOfActivity);

  const navItems = [
    { id: 'tasks', label: t('Vận Động', 'Workout') },
    { id: 'profile', label: t('Chỉ Số Cá Nhân', 'Health Vitals') },
    { id: 'food', label: t('Thực Đơn', 'Meal Plan') },
    { id: 'schedule', label: t('Lịch Tập', 'Schedule') },
    { id: 'team', label: t('Nhóm', 'Team') },
    { id: 'shop', label: t('Vật Phẩm', 'Shop') },
    { id: 'privacy', label: t('Quyền Riêng Tư', 'Privacy') },
  ];

  return (
    <div className="patient-header-container" role="banner">
      {/* 1. TOPBAR NAVIGATION */}
      <div className="patient-header-topbar">
        <div 
          className="patient-brand" 
          onClick={() => onSelectTab('tasks')}
          role="button"
          tabIndex={0}
          aria-label="Về trang chủ VitaLab"
        >
          <div className="patient-brand-logo" aria-hidden="true">
            VL
          </div>
          <div className="patient-brand-text">
            <h1>VitaLab</h1>
            <span>Clinical Platform</span>
          </div>
        </div>

        {/* Navigation list */}
        <nav className="patient-nav" aria-label="Điều hướng hệ thống">
          {navItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`patient-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectTab(item.id);
              }}
              aria-current={activeTab === item.id ? 'page' : undefined}
            >
              <span>{item.label}</span>
            </a>
          ))}
        </nav>

        {/* User Status & Log Out */}
        <div className="patient-actions">
          <LanguageSelect variant="inline" />

          {onOpenTour && (
            <button
              type="button"
              className="patient-tour-pill-btn"
              onClick={onOpenTour}
              title={t("Xem lại hướng dẫn lộ trình", "Replay onboarding guide")}
            >
              <HelpCircle size={15} />
              <span>{t('Hướng dẫn', 'Guide')}</span>
            </button>
          )}

          <div className="patient-profile-pill" title={t(`Điểm thưởng sức khỏe: ${coins}`, `Health reward coins: ${coins}`)}>
            <CoinIcon size={16} />
            <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#b45309' }}>
              {coins.toLocaleString()}
            </span>
          </div>

          <div className="patient-profile-pill">
            <div className="patient-avatar-circle" aria-hidden="true">
              {name.charAt(0).toUpperCase()}
            </div>
            <div className="patient-profile-info">
              <p className="patient-name">{name}</p>
              <p className="patient-status-indicator">{t('Đã đồng bộ', 'Synced')}</p>
            </div>
          </div>

          <LogOut onLogoutSuccess={onLogout} />
        </div>
      </div>

      {/* 2. PATIENT SUMMARY & CLINICAL VITALS BANNER (Chỉ hiển thị tại tab Ghi Chú Chỉ Số Cá Nhân) */}
      {activeTab === 'profile' && (
      <div className="patient-vitals-banner">
        <div className="patient-banner-card">
          {/* Header Row of Banner */}
          <div className="patient-banner-header">
            <div className="patient-meta-group">
              <div className="patient-big-avatar" aria-hidden="true">
                {name.charAt(0).toUpperCase()}
              </div>
              <div className="patient-meta-text">
                <h2>Hồ Sơ Sức Khỏe: {name}</h2>
                <p>Phân loại thể trạng: <strong>{bmiMeta.text}</strong></p>
              </div>
            </div>

            <div className="patient-badge-row">
              <span className={`clinical-badge ${bmiMeta.badge}`}>
                BMI {bmi} kg/m²
              </span>
              <span className={`clinical-badge ${activityMeta.badge}`}>
                {activityMeta.text}
              </span>
            </div>
          </div>

          {/* Vitals Quick Cards Grid */}
          <div className="patient-vitals-grid">
            {/* Card 1: BMI */}
            <div className="vital-card">
              <div className="vital-card-top">
                <span className="vital-title">Thể trạng (BMI)</span>
              </div>
              <div className="vital-value-row">
                <span className="vital-value">{bmi}</span>
                <span className="vital-unit">kg/m²</span>
              </div>
              <div className="vital-evaluation" style={{ color: bmiMeta.badge === 'badge-success' ? '#15803d' : '#b45309' }}>
                ● {bmiMeta.text}
              </div>
            </div>

            {/* Card 2: Cân nặng & Chiều cao */}
            <div className="vital-card">
              <div className="vital-card-top">
                <span className="vital-title">Chỉ số hình thể</span>
              </div>
              <div className="vital-value-row">
                <span className="vital-value">{weight || '--'}</span>
                <span className="vital-unit">kg / {height || '--'} cm</span>
              </div>
              <div className="vital-evaluation" style={{ color: '#71717a' }}>
                Đo đạc kiểm tra định kỳ
              </div>
            </div>

            {/* Card 3: Nhu cầu Năng Lượng / TDEE */}
            <div className="vital-card">
              <div className="vital-card-top">
                <span className="vital-title">Năng lượng mục tiêu (TDEE)</span>
              </div>
              <div className="vital-value-row">
                <span className="vital-value">{user?.calories_need || user?.tdee || '2,000'}</span>
                <span className="vital-unit">kcal/ngày</span>
              </div>
              <div className="vital-evaluation" style={{ color: '#0f766e' }}>
                Đạm mục tiêu: <strong>{user?.protein_need || user?.protein || '75'}g</strong>
              </div>
            </div>

            {/* Card 4: Chế độ Vận động */}
            <div className="vital-card">
              <div className="vital-card-top">
                <span className="vital-title">Cường độ khuyến nghị</span>
              </div>
              <div className="vital-value-row">
                <span className="vital-value" style={{ textTransform: 'capitalize' }}>
                  {levelOfActivity}
                </span>
              </div>
              <div className="vital-evaluation" style={{ color: '#71717a' }}>
                Đồng bộ theo lộ trình vận động
              </div>
            </div>
          </div>

          {/* Card 5: Lời khuyên y khoa cá nhân hóa */}
          {foodRecommendation && (
            <div className="patient-diet-notice">
              <div className="diet-notice-content">
                <h4>Thông tin sức khỏe &amp; Gợi ý thực đơn tham khảo</h4>
                <p>{foodRecommendation}</p>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};

export default PatientHeader;
