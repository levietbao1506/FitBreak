import { apiFetch, getToken } from '../apiFetch';
import { API_BASE_URL } from '../config';
import { useState } from 'react';
import { useLanguage } from '../useLanguage.js';
import "../style/logOut.css";

const LogOut = ({ onLogoutSuccess }) => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    const token = getToken();

    let notice = '';
    try {
      const response = await apiFetch(`${API_BASE_URL}/session/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(t("Đăng xuất thất bại", "Sign out failed"));
      }
      const data = await response.json();
      if (!data.revoked) notice = data.message;
    } catch {
      // Thu hồi phiên phía máy chủ là best-effort. Người dùng vẫn phải có thể
      // đăng xuất khỏi thiết bị khi backend chậm, mất mạng hoặc lỗi CORS.
      notice = t(
        'Đã thoát trên thiết bị. Chưa thể xác nhận thu hồi phiên từ máy chủ.',
        'Signed out on this device. Server session revocation could not be confirmed.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (onLogoutSuccess) {
        onLogoutSuccess(notice);
      }
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      className="log-out-btn"
      onClick={handleLogout}
      disabled={loading}
      title={t("Đăng xuất khỏi phiên làm việc", "Log out of your session")}
    >
      <span className="log-out-icon">🚪</span>
      <span>{loading ? '...' : t('Đăng xuất', 'Log Out')}</span>
    </button>
  );
};

export default LogOut;
