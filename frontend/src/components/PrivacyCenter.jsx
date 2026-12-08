import { apiFetch, getToken, clearSession } from '../apiFetch';
import React, { useState } from 'react';
import {
  ShieldCheck,
  Download,
  Eye,
  Code2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import { useLanguage } from '../useLanguage.js';
import '../style/privacyCenter.css';

const PrivacyCenter = ({ onAccountDeleted, onHealthDataCleared }) => {
  const { t } = useLanguage();
  const [exportData, setExportData] = useState(null);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'json'
  const [loadingExport, setLoadingExport] = useState(false);
  const [loadingClear, setLoadingClear] = useState(false);
  const [loadingDelete, setLoadingDelete] = useState(false);

  const [statusMessage, setStatusMessage] = useState(null); // { type: 'success' | 'error', text: string }
  const [showClearModal, setShowClearModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const getAuthHeaders = () => {
    const token =
      getToken() ||
      sessionStorage.getItem('access_token') ||
      '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  // Chức năng 1: Xem & Tải xuống dữ liệu (Export JSON)
  const handleFetchExport = async () => {
    setLoadingExport(true);
    setStatusMessage(null);
    try {
      let offset = 0;
      let result = null;
      while (offset !== null) {
        const res = await apiFetch(`${API_BASE_URL}/api/privacy/export?offset=${offset}`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || t('Không thể tải dữ liệu cá nhân.', 'Unable to load personal data.'));
        }
        const page = await res.json();
        if (!result) result = { ...page, data: {} };
        for (const [key, rows] of Object.entries(page.data)) {
          (result.data[key] ??= []).push(...rows);
        }
        if (page.next_offset !== null && page.next_offset <= offset) {
          throw new Error(t('Không thể xác nhận dữ liệu xuất đã đầy đủ.', 'Could not confirm complete data export.'));
        }
        offset = page.next_offset ?? null;
      }
      delete result.next_offset;
      setExportData(result);
      setStatusMessage({
        type: 'success',
        text: t('Đã tải dữ liệu cá nhân thành công.', 'Personal data loaded successfully.'),
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message });
    } finally {
      setLoadingExport(false);
    }
  };

  const handleDownloadJson = () => {
    if (!exportData) return;
    const dateStr = new Date().toISOString().split('T')[0];
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my_health_data_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Chức năng 2: Xóa dữ liệu sức khỏe (Clear Health Logs)
  const handleClearHealthLogs = async () => {
    setLoadingClear(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch(`${API_BASE_URL}/api/privacy/health-logs`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || t('Không thể xóa nhật ký sức khỏe.', 'Unable to clear health logs.'));
      }
      const result = await res.json();
      setShowClearModal(false);

      // Cập nhật lại state UI ngay lập tức
      setExportData(null);
      onHealthDataCleared?.();

      setStatusMessage({
        type: 'success',
        text:
          result.message ||
          t(
            'Đã xóa nhật ký sinh hiệu và trạng thái sức khỏe. Tài khoản & XP được giữ nguyên.',
            'Cleared vital logs and health states. Your account and XP remain intact.'
          ),
      });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message });
    } finally {
      setLoadingClear(false);
    }
  };

  // Chức năng 3: Xóa vĩnh viễn tài khoản (Hard Delete)
  const handleDeleteAccount = async () => {
    if (confirmText !== 'XOA') return;
    setLoadingDelete(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch(`${API_BASE_URL}/api/privacy/account`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || t('Không thể xóa vĩnh viễn tài khoản.', 'Unable to permanently delete account.'));
      }

      clearSession();
      sessionStorage.clear();
      setShowDeleteModal(false);

      if (onAccountDeleted) {
        onAccountDeleted();
      } else {
        window.location.href = '/';
      }
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message });
      setLoadingDelete(false);
    }
  };

  return (
    <div className="privacy-center-container">
      <div className="privacy-header">
        <div className="privacy-header-icon">
          <ShieldCheck size={24} />
        </div>
        <div>
          <h2>{t('Quyền riêng tư & Dữ liệu của tôi', 'Privacy & My Data')}</h2>
          <p>
            {t(
              'Xem, tải xuống hoặc xóa dữ liệu cá nhân của bạn theo chuẩn minh bạch dữ liệu.',
              'View, download, or delete your personal data under transparent data control standards.'
            )}
          </p>
        </div>
      </div>

      {statusMessage && (
        <div className={`privacy-alert ${statusMessage.type}`}>
          {statusMessage.type === 'success' ? (
            <CheckCircle2 size={18} />
          ) : (
            <XCircle size={18} />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* 1. Xem & Tải xuống dữ liệu */}
      <section className="privacy-card">
        <div className="privacy-card-header">
          <h3 className="privacy-card-title">
            <Eye size={18} />
            {t('1. Xem & Tải xuống dữ liệu (Export JSON)', '1. View & Download Data (Export JSON)')}
          </h3>
          {exportData && (
            <div className="privacy-actions-row">
              <button
                type="button"
                className="privacy-btn privacy-btn-secondary"
                onClick={() =>
                  setViewMode((m) => (m === 'table' ? 'json' : 'table'))
                }
              >
                <Code2 size={15} />
                {viewMode === 'table' ? t('Xem JSON thô', 'View raw JSON') : t('Xem bảng tóm tắt', 'View summary')}
              </button>
              <button
                type="button"
                className="privacy-btn privacy-btn-primary"
                onClick={handleDownloadJson}
              >
                <Download size={15} />
                {t('Tải xuống tệp .JSON', 'Download .JSON file')}
              </button>
            </div>
          )}
        </div>

        <p className="privacy-card-desc">
          {t(
            'Kiểm tra toàn bộ dữ liệu hệ thống đang lưu trữ cho tài khoản của bạn (hồ sơ chỉ số, lịch tập, ghi chú sinh hiệu, trạng thái sức khỏe).',
            'Inspect all data stored for your account (profile metrics, workout schedule, vital notes, health states).'
          )}
        </p>

        <button
          type="button"
          className="privacy-btn privacy-btn-primary"
          onClick={handleFetchExport}
          disabled={loadingExport}
        >
          <Eye size={15} />
          {loadingExport ? t('Đang tải dữ liệu...', 'Loading data...') : t('Xem dữ liệu của tôi', 'View my data')}
        </button>

        {exportData && viewMode === 'table' && (
          <div className="privacy-summary-grid">
            <div className="privacy-summary-item">
              <div className="privacy-summary-label">{t('Email tài khoản', 'Account Email')}</div>
              <div className="privacy-summary-value" style={{ fontSize: '0.9rem' }}>
                {exportData.email || '—'}
              </div>
            </div>
            <div className="privacy-summary-item">
              <div className="privacy-summary-label">{t('Hồ sơ cá nhân', 'Profile')}</div>
              <div className="privacy-summary-value">
                {exportData.data?.profile?.length || 0} {t('bản ghi', 'records')}
              </div>
            </div>
            <div className="privacy-summary-item">
              <div className="privacy-summary-label">{t('Ghi chú sinh hiệu', 'Vital Notes')}</div>
              <div className="privacy-summary-value">
                {exportData.data?.vitals?.length || 0} {t('bản ghi', 'records')}
              </div>
            </div>
            <div className="privacy-summary-item">
              <div className="privacy-summary-label">{t('Lịch tập luyện', 'Workout Schedule')}</div>
              <div className="privacy-summary-value">
                {exportData.data?.workouts?.length || 0} {t('bản ghi', 'records')}
              </div>
            </div>
            <div className="privacy-summary-item">
              <div className="privacy-summary-label">{t('Trạng thái sức khỏe', 'Health States')}</div>
              <div className="privacy-summary-value">
                {exportData.data?.health_states?.length || 0} {t('bản ghi', 'records')}
              </div>
            </div>
          </div>
        )}

        {exportData && viewMode === 'json' && (
          <pre className="privacy-json-viewer">
            {JSON.stringify(exportData, null, 2)}
          </pre>
        )}
      </section>

      {/* 2. Xóa dữ liệu sức khỏe */}
      <section className="privacy-card">
        <div className="privacy-card-header">
          <h3 className="privacy-card-title">
            <Trash2 size={18} />
            {t('2. Xóa dữ liệu sức khỏe (Clear Health Logs)', '2. Clear Health Logs')}
          </h3>
        </div>
        <p className="privacy-card-desc">
          {t(
            'Xóa sạch lịch sử sinh hiệu, ghi chú chỉ số cá nhân và trạng thái cảnh báo sức khỏe. Tài khoản đăng nhập, Nickname, Avatar và điểm thưởng XP vẫn được giữ nguyên.',
            'Delete all vital history, personal metric notes, and health alert states. Your login account, Nickname, Avatar, and XP rewards are preserved.'
          )}
        </p>
        <button
          type="button"
          className="privacy-btn privacy-btn-warning"
          onClick={() => setShowClearModal(true)}
          disabled={loadingClear}
        >
          <Trash2 size={15} />
          {t('Xóa dữ liệu sức khỏe', 'Clear health logs')}
        </button>
      </section>

      {/* 3. Xóa vĩnh viễn tài khoản */}
      <section className="privacy-card danger-zone">
        <div className="privacy-card-header">
          <h3 className="privacy-card-title" style={{ color: 'var(--med-danger, #be123c)' }}>
            <AlertTriangle size={18} />
            {t('3. Xóa vĩnh viễn tài khoản & toàn bộ dữ liệu', '3. Permanently Delete Account & All Data')}
          </h3>
        </div>
        <p className="privacy-card-desc">
          {t(
            'Hành động này sẽ xóa đồng bộ toàn bộ dữ liệu của bạn khỏi PostgreSQL và xóa vĩnh viễn tài khoản khỏi hệ thống xác thực. Không thể hoàn tác.',
            'This action will permanently delete all your data from PostgreSQL and remove your account from authentication. This cannot be undone.'
          )}
        </p>
        <button
          type="button"
          className="privacy-btn privacy-btn-danger"
          onClick={() => {
            setConfirmText('');
            setShowDeleteModal(true);
          }}
        >
          <AlertTriangle size={15} />
          {t('Xóa vĩnh viễn tài khoản', 'Delete account permanently')}
        </button>
      </section>

      {/* Modal xác nhận xóa dữ liệu sức khỏe */}
      {showClearModal && (
        <div className="privacy-modal-overlay" role="dialog" aria-modal="true">
          <div className="privacy-modal">
            <h3 style={{ color: 'var(--med-warning, #b45309)' }}>
              <AlertTriangle size={20} />
              {t('Xác nhận xóa nhật ký sức khỏe', 'Confirm Clear Health Logs')}
            </h3>
            <p>
              {t(
                'Bạn có chắc chắn muốn xóa toàn bộ lịch sử sinh hiệu và trạng thái sức khỏe? Nickname, Avatar và điểm XP của bạn sẽ được giữ nguyên.',
                'Are you sure you want to delete all vital history and health states? Your Nickname, Avatar, and XP will be kept.'
              )}
            </p>
            <div className="privacy-modal-actions">
              <button
                type="button"
                className="privacy-btn privacy-btn-secondary"
                onClick={() => setShowClearModal(false)}
                disabled={loadingClear}
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                className="privacy-btn privacy-btn-warning"
                onClick={handleClearHealthLogs}
                disabled={loadingClear}
              >
                {loadingClear ? t('Đang xóa...', 'Clearing...') : t('Xác nhận xóa', 'Confirm clear')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Danger Modal xóa vĩnh viễn tài khoản */}
      {showDeleteModal && (
        <div className="privacy-modal-overlay" role="dialog" aria-modal="true">
          <div className="privacy-modal">
            <h3>
              <AlertTriangle size={20} />
              {t('Cảnh báo: Xóa vĩnh viễn tài khoản', 'Warning: Permanent Account Deletion')}
            </h3>
            <p>
              {t(
                'Hành động này không thể hoàn tác. Toàn bộ hồ sơ, lịch sử sinh hiệu, lịch tập luyện và tài khoản đăng nhập sẽ bị xóa vĩnh viễn.',
                'This action cannot be undone. All profile data, vital logs, workout schedules, and your login account will be permanently deleted.'
              )}
            </p>
            <p>
              {t('Vui lòng nhập chính xác XOA vào ô bên dưới để xác nhận:', 'Please type XOA below to confirm:')}
            </p>
            <input
              type="text"
              className="privacy-modal-input"
              placeholder={t('Nhập "XOA" để xác nhận', 'Type "XOA" to confirm')}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
            <div className="privacy-modal-actions">
              <button
                type="button"
                className="privacy-btn privacy-btn-secondary"
                onClick={() => setShowDeleteModal(false)}
                disabled={loadingDelete}
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                className="privacy-btn privacy-btn-danger"
                disabled={confirmText !== 'XOA' || loadingDelete}
                onClick={handleDeleteAccount}
              >
                {loadingDelete ? t('Đang xóa...', 'Deleting...') : t('Xóa vĩnh viễn tài khoản', 'Delete account permanently')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PrivacyCenter;
