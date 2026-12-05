import { useState, useEffect, Suspense, lazy } from 'react';
import { apiFetch, clearSession, getToken, saveToken } from './apiFetch';
import { API_BASE_URL } from './config';
import PatientHeader from './components/patientHeader';
import ProfileBanner from './components/profileBanner';
import LogIn from "./components/logIn";
import SignUp from "./components/signUp";
import UpdateProfile from './components/updateProfile';
import CreateProfile from "./components/createProfile";
import TaskBoard from "./components/taskBoard";
import OnboardingTour from './components/onboardingTour';
import './App.css';

const ClinicalNutritionModule = lazy(() => import('./components/clinicalNutritionModule'));

const ClinicalRehabSchedule = lazy(() => import('./components/clinicalRehabSchedule'));

const JoinTeam = lazy(() => import('./components/joinTeam'));

const Shop = lazy(() => import('./components/shop'));

const PrivacyCenter = lazy(() => import('./components/PrivacyCenter'));

const TelehealthDoctorChatbot = lazy(() => import('./components/telehealthDoctorChatbot'));

const getScheduleKey = (u) => (u?.id ? `workoutSchedule_${u.id}` : null);

const TABS = new Set(['tasks', 'profile', 'food', 'schedule', 'team', 'shop', 'privacy']);
const readTab = () => {
  const value = new URLSearchParams(window.location.search).get('tab');
  return TABS.has(value) ? value : 'tasks';
};

const cacheUser = (value) => {
  if (value?.id) localStorage.setItem('user', JSON.stringify({ id: value.id }));
};

const loadScheduleForUser = (u) => {
  const key = getScheduleKey(u);
  if (!key) return null;
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    console.error("Lỗi parse lịch tập:", e);
    return null;
  }
};

const loadLegacySelectedSlots = () => {
  try {
    const slots = JSON.parse(localStorage.getItem('selectedTimeSlots') || '[]');
    return Array.isArray(slots) ? slots : [];
  } catch {
    return [];
  }
};

function App() {
  const [currentScreen, setCurrentScreen] = useState('login');
  const [activeTab, setActiveTab] = useState(readTab);
  const [user, setUser] = useState(null);
  const [showCreateProfileModal, setShowCreateProfileModal] = useState(false);
  const [showOnboardingTour, setShowOnboardingTour] = useState(false);
  const [workoutSchedule, setWorkoutSchedule] = useState(null);
  const [selectedTimeSlots, setSelectedTimeSlots] = useState([]);
  const [authNotice, setAuthNotice] = useState('');
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [syncVersion, setSyncVersion] = useState(0);
  const [appNotice, setAppNotice] = useState('');

  useEffect(() => {
    const onNavigate = () => setActiveTab(readTab());
    window.addEventListener('popstate', onNavigate);
    return () => window.removeEventListener('popstate', onNavigate);
  }, []);

  const selectTab = (tab) => {
    if (!TABS.has(tab) || tab === activeTab) return;
    const url = new URL(window.location.href);
    if (tab === 'tasks') url.searchParams.delete('tab');
    else url.searchParams.set('tab', tab);
    window.history.pushState(null, '', url);
    setActiveTab(tab);
  };

  const handleAvatarUpdated = () => {
    setAvatarVersion((prev) => prev + 1);
  };

  const refreshClosedLoopState = async () => {
    const token = getToken();
    if (token) {
      const updatedProfile = await fetchUserProfile(token);
      if (updatedProfile) {
        const newFull = { ...user, ...updatedProfile };
        setUser(newFull);
        cacheUser(newFull);
      }
    }
    setSyncVersion((prev) => prev + 1);
  };
  const fetchUserProfile = async (token, signal) => {
    try {
      const response = await apiFetch(`${API_BASE_URL}/profiles/me`, {
        method: 'GET',
        signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (response.status === 401) {
        clearSession();
        setUser(null);
        setCurrentScreen('login');
        return undefined;
      }

      if (response.ok) {
        return await response.json();
      }
      const failure = await response.json().catch(() => ({}));
      setAuthNotice(failure.detail || 'Không thể kiểm tra hồ sơ hiện có. Vui lòng thử lại sau.');
      return undefined;
    } catch (error) {
      console.error("Lá»—i khi láº¥y thÃ´ng tin profile:", error);
      return undefined;
    }
  };

  const fetchUserStats = async (token) => {
    if (!token) return null;
    try {
      const response = await apiFetch(`${API_BASE_URL}/get-stats`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        return await response.json();
      }
      return null;
    } catch (error) {
      console.error("Lá»—i khi láº¥y thÃ´ng tin stats:", error);
      return null;
    }
  };

  const saveScheduleToServer = async (schedule, slots, tokenOverride) => {
    const token = tokenOverride || getToken();
    if (!token) return false;
    const response = await apiFetch(`${API_BASE_URL}/user-schedules/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        workout_schedule: schedule || {},
        selected_time_slots: Array.isArray(slots) ? slots : [],
      }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || 'Không thể lưu lịch tập');
    }
    return true;
  };

  const loadScheduleFromServer = async (token, userObj) => {
    if (!token) return { schedule: null, slots: [] };
    try {
      const response = await apiFetch(`${API_BASE_URL}/user-schedules/me`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Không thể tải lịch tập');
      const data = await response.json();
      let schedule = data.workout_schedule;
      let slots = data.selected_time_slots || [];

      if (!schedule || Object.keys(schedule).length === 0) {
        const legacySchedule = loadScheduleForUser(userObj);
        const legacySlots = loadLegacySelectedSlots();
        if (legacySchedule) {
          schedule = legacySchedule;
          slots = legacySlots;
          await saveScheduleToServer(schedule, slots, token);
          const legacyKey = getScheduleKey(userObj);
          if (legacyKey) localStorage.removeItem(legacyKey);
          localStorage.removeItem('workoutSchedule');
          localStorage.removeItem('selectedTimeSlots');
        }
      }
      return {
        schedule: schedule && Object.keys(schedule).length > 0 ? schedule : null,
        slots,
      };
    } catch (error) {
      console.error('Lỗi đồng bộ lịch tập:', error);
      const schedule = loadScheduleForUser(userObj);
      return { schedule, slots: schedule ? loadLegacySelectedSlots() : [] };
    }
  };

  const openSession = async (identity, token, signal) => {
    const profile = await fetchUserProfile(token, signal);
    if (profile === undefined || signal?.aborted) return;
    let stats = null;
    let savedSchedule = { schedule: null, slots: [] };
    if (profile) {
      try {
        const repair = await apiFetch(`${API_BASE_URL}/profiles/repair-onboarding`, {
          method: 'POST', signal,
        });
        if (!repair.ok) setAppNotice('Hồ sơ đã tải. Chưa thể kiểm tra cấu hình đội và vật phẩm.');
      } catch {
        if (!signal?.aborted) setAppNotice('Chưa thể kiểm tra cấu hình đội và vật phẩm.');
      }
      const currentToken = getToken();
      [stats, savedSchedule] = await Promise.all([
        fetchUserStats(currentToken), loadScheduleFromServer(currentToken, identity),
      ]);
    }
    if (signal?.aborted) return;
    const fullUserData = { ...identity, ...profile, ...stats, hasProfile: Boolean(profile) };
    setUser(fullUserData);
    cacheUser(fullUserData);
    setWorkoutSchedule(savedSchedule.schedule);
    setSelectedTimeSlots(savedSchedule.slots);
    setCurrentScreen('main');
    setShowCreateProfileModal(!profile);
    setShowOnboardingTour(Boolean(profile) && !localStorage.getItem('fitbreak_tour_completed'));
  };

  useEffect(() => {
    const controller = new AbortController();
    const checkUserStatus = async () => {
      const identity = JSON.parse(localStorage.getItem('user') || 'null');
      if (!identity?.id) return;
      const token = getToken() || identity.token || identity.access_token;
      if (token) saveToken(token);
      cacheUser(identity);
      await openSession({ id: identity.id }, token, controller.signal);
    };
    checkUserStatus().catch(() => {
      if (!controller.signal.aborted) setAuthNotice('Không thể khôi phục phiên. Vui lòng thử đăng nhập lại.');
    });
    return () => controller.abort();
    // The session is loaded once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthSuccess = async (data, isSignUp = false) => {
    const token = data?.access_token;
    if (!token && isSignUp) {
      setAuthNotice(data?.message || 'Đăng ký thành công. Vui lòng xác nhận email rồi đăng nhập.');
      setCurrentScreen('login');
      return;
    }
    if (!token || !data?.user?.id) return;
    clearSession();
    saveToken(token);
    cacheUser(data.user);
    setAuthNotice('');
    setAppNotice('');
    await openSession(data.user, token);
  };

  const handleUpdateProfileSuccess = async (updatedData) => {
    const token = getToken();
    const refreshedProfile = await fetchUserProfile(token);
    const newProfileInfo = refreshedProfile || updatedData?.profile || updatedData?.user || updatedData || {};

    setUser((prevUser) => {
      const newUserState = { ...prevUser, ...newProfileInfo };
      cacheUser(newUserState);
      return newUserState;
    });
  };

  const handleCreateProfileSuccess = async (data) => {
    const token = getToken();
    const [profile, stats] = await Promise.all([
      fetchUserProfile(token),
      fetchUserStats(token),
    ]);
    if (!profile) return false;
    const updatedUser = { ...user, ...(data?.user || {}), ...profile, ...stats, hasProfile: true };
    setUser(updatedUser);
    cacheUser(updatedUser);
    setShowCreateProfileModal(false);
    if (!localStorage.getItem('fitbreak_tour_completed')) setShowOnboardingTour(true);
    return true;
  };

  const handleUpdateCoins = (newCoins) => {
    setUser((prevUser) => {
      const updatedUser = { ...prevUser, coins: newCoins };
      cacheUser(updatedUser);
      return updatedUser;
    });
  };

  const handleRefreshStats = async () => {
    const token = getToken();
    const stats = await fetchUserStats(token);
    if (!stats) return;

    setUser((prevUser) => {
      const updatedUser = { ...prevUser, ...stats };
      cacheUser(updatedUser);
      return updatedUser;
    });
  };

  const handleScheduleGenerated = async (newSchedule, slots = selectedTimeSlots) => {
    if (!await saveScheduleToServer(newSchedule, slots)) throw new Error('Phiên đăng nhập đã hết hạn.');
    setWorkoutSchedule(newSchedule);
    setSelectedTimeSlots(slots);
    selectTab('schedule');
  };

  const handleLogout = (notice = '') => {
    clearSession();
    setAuthNotice(notice);
    setAppNotice('');
    setWorkoutSchedule(null);
    setSelectedTimeSlots([]);
    setUser(null);
    setCurrentScreen('login');
  };

  if (currentScreen === 'main') {
    return (
      <div className="app-container">
        <PatientHeader 
          user={user} 
          onLogout={handleLogout} 
          activeTab={activeTab} 
          onSelectTab={selectTab}
          onOpenTour={() => setShowOnboardingTour(true)}
        />
        
        <ProfileBanner 
          user={user} 
          teamName={user?.team || 1}
          token={getToken()}
          avatarVersion={avatarVersion}
        />
        
        {appNotice && <p role="status" className="main-content">{appNotice}</p>}
        <div className="main-content">
          <Suspense fallback={<p role="status">Đang tải…</p>}>
          {activeTab === 'tasks' && (
            <TaskBoard 
              user={user} 
              scheduleData={workoutSchedule} 
              onUpdateCoins={handleUpdateCoins}
              selectedTimeSlots={selectedTimeSlots}
            />
          )}
          {activeTab === 'profile' && (
            <UpdateProfile user={user} onUpdateProfileSuccess={handleUpdateProfileSuccess} />
          )}
          {activeTab === 'food' && (
            <ClinicalNutritionModule
              user={user}
              syncVersion={syncVersion}
              onHealthModeCleared={refreshClosedLoopState}
            />
          )}
          {activeTab === 'schedule' && (
            <ClinicalRehabSchedule
              key={`schedule-${syncVersion}`}
              scheduleData={workoutSchedule}
              onScheduleGenerated={handleScheduleGenerated}
              initialSelectedTimeSlots={selectedTimeSlots}
            />
          )}
          {activeTab === 'team' && <JoinTeam />}
          {activeTab === 'shop' && (
            <Shop 
              user={user} 
              onUpdateCoins={handleUpdateCoins} 
              onAvatarUpdated={handleAvatarUpdated}
              onStatsUpdated={handleRefreshStats}
            />
          )}
          {activeTab === 'privacy' && (
            <PrivacyCenter
              onHealthDataCleared={refreshClosedLoopState}
              onAccountDeleted={() => {
                handleLogout();
                selectTab('tasks');
              }}
            />
          )}
          </Suspense>
        </div>

        {showCreateProfileModal && (
          <CreateProfile 
            user={user}
            onCreateProfileSuccess={handleCreateProfileSuccess}
          />
        )}

        <OnboardingTour
          isOpen={showOnboardingTour}
          onClose={() => setShowOnboardingTour(false)}
          onNavigateTab={selectTab}
          activeTab={activeTab}
        />

        <Suspense fallback={null}>
          <TelehealthDoctorChatbot user={user} onProfileUpdated={refreshClosedLoopState} />
        </Suspense>
      </div>
    );
  }

  if (currentScreen === 'signup') {
    return (
      <SignUp 
        onSignUpSuccess={(data) => handleAuthSuccess(data, true)}
        onGoToLogIn={() => setCurrentScreen('login')} 
      />
    );
  }

  return (
    <LogIn 
      onLoginSuccess={handleAuthSuccess} 
      onGoToSignUp={() => setCurrentScreen('signup')} 
      notice={authNotice}
    />
  );
}

export default App;
