import { API_BASE_URL } from '../config';
import { useState, useEffect, useRef } from 'react';
import { apiFetch } from '../apiFetch';
import '../style/taskBoard.css';

const vietnamWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const vietnamDate = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Ho_Chi_Minh',
});
const exerciseId = (exercise) => exercise.exercise || exercise.name || '';

const MINI_TASKS = [
  "Hít đất 10 cái",
  "Đi uống 1 cốc nước đầy",
  "Vươn vai và nhắm mắt thư giãn 2 phút",
  "Squat 15 cái",
  "Đi bộ quanh phòng 2 phút",
  "Giãn cơ vai và lưng 5 phút"
];


const formatDayTimeRanges = (day, selectedTimeSlots = []) => {
  try {
    const slotsArray = selectedTimeSlots;
    const dayPrefix = `${day}-`;
    const daySlots = slotsArray.filter(s => s.startsWith(dayPrefix));
    if (daySlots.length === 0) return '';

    const minutesList = daySlots.map(s => {
      const parts = s.split('-');
      const h = parseInt(parts[1], 10);
      const m = parseInt(parts[2], 10);
      return h * 60 + m;
    });

    const sortedMinutes = Array.from(new Set(minutesList)).sort((a, b) => a - b);
    if (sortedMinutes.length === 0) return '';

    const intervals = [];
    let start = sortedMinutes[0];
    let prev = start;

    for (let i = 1; i < sortedMinutes.length; i++) {
      const current = sortedMinutes[i];
      if (current === prev + 30) {
        prev = current;
      } else {
        intervals.push([start, prev + 30]);
        start = current;
        prev = current;
      }
    }
    intervals.push([start, prev + 30]);

    const fmt = (min) => {
      const h = Math.floor(min / 60);
      const m = min % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    return intervals.map(([s, e]) => `${fmt(s)} - ${fmt(e)}`).join(', ');
  } catch (e) {
    return '';
  }
};

const TaskBoard = ({ scheduleData, onUpdateCoins, selectedTimeSlots = [] }) => {
  const [today, setToday] = useState(() => new Date());
  const [log, setLog] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const [notice, setNotice] = useState('');
  const busy = useRef(false);
  const request = useRef(null);
  const todayName = vietnamWeekday.format(today);
  const todayDate = vietnamDate.format(today);
  const completed = log?.date === todayDate ? log.exercise_ids : [];
  const miniRewardClaimed = completed.includes('mini_break_task');
  const currentSlots = scheduleData?.[todayName];
  const todaySchedule = Array.isArray(currentSlots) ? currentSlots.filter(Boolean) : [];

  const POMODORO_TIME = 25 * 60;
  const [timeLeft, setTimeLeft] = useState(POMODORO_TIME);
  const [isRunning, setIsRunning] = useState(false);
  const [isBreak, setIsBreak] = useState(false);
  const [currentMiniTask, setCurrentMiniTask] = useState("");

  useEffect(() => {
    const updateClock = () => setToday(new Date());
    const interval = setInterval(updateClock, 30000);
    window.addEventListener('focus', updateClock);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', updateClock);
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadLog = async () => {
      try {
        const response = await apiFetch(`${API_BASE_URL}/exercises-log/today`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const saved = await response.json();
        if (!controller.signal.aborted) {
          setLog((previous) => previous?.date === saved.date
            ? { ...saved, exercise_ids: [...new Set([...previous.exercise_ids, ...saved.exercise_ids])] }
            : saved);
        }
      } catch {
        if (!controller.signal.aborted) setNotice('Chưa tải được danh sách bài tập đã hoàn thành.');
      }
    };
    loadLog();
    window.addEventListener('focus', loadLog);
    return () => {
      controller.abort();
      window.removeEventListener('focus', loadLog);
    };
  }, [todayDate]);

  useEffect(() => {
    let interval = null;
    if (isRunning && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (isRunning && timeLeft === 0) {
      setIsRunning(false);
      setIsBreak(true);
      
      const randomTask = MINI_TASKS[Math.floor(Math.random() * MINI_TASKS.length)];
      setCurrentMiniTask(randomTask);
      
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification('Đã đến giờ nghỉ', { body: randomTask, icon: '/favicon.svg' });
        } catch {
          // Some browsers support notifications only through service workers.
        }
      }
    }
    return () => clearInterval(interval);
  }, [isRunning, timeLeft]);

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const finishBreak = () => {
    setIsBreak(false);
    setTimeLeft(POMODORO_TIME);
  };

  const completeExercise = async (id) => {
    if (!id || busy.current) return;
    if (id === 'mini_break_task' && miniRewardClaimed) {
      finishBreak();
      return;
    }
    busy.current = true;
    const controller = new AbortController();
    request.current = controller;
    setPendingId(id);
    setNotice('');
    try {
      const response = await apiFetch(`${API_BASE_URL}/exercises-log`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exercise_id: id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = typeof data.detail === 'string' ? data.detail : 'Chưa thể ghi nhận bài tập.';
        throw new Error(detail);
      }
      if (controller.signal.aborted) return;
      const date = data.date || todayDate;
      setLog((previous) => ({
        date,
        exercise_ids: [...new Set([...(previous?.date === date ? previous.exercise_ids : []), id])],
      }));
      if (typeof data.new_coins === 'number') onUpdateCoins?.(data.new_coins);
      if (data.boss) window.dispatchEvent(new CustomEvent('raid:boss-updated', { detail: data.boss }));
      if (id === 'mini_break_task') finishBreak();
      setNotice(data.message || 'Đã ghi nhận bài tập.');
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error.message);
    } finally {
      busy.current = false;
      if (!controller.signal.aborted) setPendingId(null);
    }
  };

  return (
    <div className="taskboard-page-wrapper">
      <div className="pomodoro-sidebar">
        <div className="pomodoro-header-row">
          <span className="pomodoro-badge">NHỊP ĐỘ LÀM VIỆC</span>
          <h3>Pomodoro Phục Hồi</h3>
        </div>

        {!isBreak ? (
          <div className="timer-section">
            <div className="timer-display-wrapper">
              <div className={`timer-display ${isRunning ? 'timer-running' : ''}`}>
                {formatTime(timeLeft)}
              </div>
              <div className="timer-mode-tag">
                {isRunning ? 'Đang chạy' : 'Tạm dừng'}
              </div>
            </div>

            <p className="timer-desc">Tập trung làm việc. Nghỉ ngơi giải lao và vận động sau mỗi 25 phút.</p>

            <div className="timer-controls">
              <button 
                className={`btn-timer ${isRunning ? 'btn-pause' : 'btn-start'}`}
                onClick={() => {
                  if (!isRunning && 'Notification' in window && Notification.permission === 'default') {
                    Promise.resolve().then(() => Notification.requestPermission()).catch(() => {});
                  }
                  setIsRunning(!isRunning);
                }}
              >
                {isRunning ? 'Tạm dừng' : 'Bắt đầu'}
              </button>
              <button 
                className="btn-timer btn-reset"
                onClick={() => {
                  setIsRunning(false);
                  setTimeLeft(POMODORO_TIME);
                }}
              >
                Đặt lại
              </button>
            </div>
          </div>
        ) : (
          <div className="break-section fade-in">
            <div className="break-badge-alert">THỜI GIAN NGHỈ</div>
            <h4 className="break-title">Hết 25 phút làm việc</h4>
            <p className="break-task-text">Đứng lên và thực hiện vận động nhẹ:</p>
            <div className="highlight-task">{currentMiniTask}</div>
            <button 
              className="btn-complete-mini"
              disabled={pendingId !== null}
              onClick={() => completeExercise('mini_break_task')}
            >
              {pendingId === 'mini_break_task' ? 'Đang ghi nhận...' : miniRewardClaimed ? 'Kết thúc nghỉ' : 'Đã hoàn thành (+2 Xu nếu còn lượt thưởng)'}
            </button>
            <button 
              className="btn-skip-mini"
              onClick={finishBreak}
            >
              Bỏ qua lần này
            </button>
          </div>
        )}
      </div>

      <div className="taskboard-container">
        <div className="taskboard-header">
          <div className="taskboard-header-content">
            <h2>Kế hoạch vận động trong ngày</h2>
            <span className="taskboard-day-chip">{todayName}</span>
          </div>
        </div>

        {notice && <p role="status">{notice}</p>}
        {todaySchedule.length === 0 ? (
          <div className="empty-schedule-card">
            <h3>Chưa có lịch vận động hôm nay</h3>
            <p>Vui lòng chuyển sang mục Lịch Trình Vận Động để đăng ký khung giờ rảnh và tạo lịch phục hồi.</p>
          </div>
        ) : (
          todaySchedule.map((slot, slotIndex) => {
            const visibleExercises = Array.isArray(slot.exercises)
              ? slot.exercises.filter((exercise) => exercise && !completed.includes(exerciseId(exercise)))
              : [];
            const hasExercises = visibleExercises.length > 0;

            if (slot.day_type === 'Rest') {
              return (
                <div key={slotIndex} className="rest-day-card">
                  <h3>Hôm nay là ngày nghỉ phục hồi</h3>
                  <p>Dành thời gian nghỉ ngơi để cơ bắp tái tạo và thư giãn cột sống.</p>
                </div>
              );
            }

            if (!hasExercises) {
              return (
                <div key={slotIndex} className="completed-block">
                  <h3>Đã hoàn tất toàn bộ bài tập trong mục này</h3>
                  <p>Bạn đã duy trì thói quen vận động rất tốt hôm nay.</p>
                </div>
              );
            }

            return (
              <div key={slotIndex} className="workout-block">
                <div className="block-title">
                  <div className="block-title-main">
                    <h3>Phân nhóm: <span className="highlight-type">{(slot.day_type || '').replace('_', ' ').toUpperCase()}</span></h3>
                  </div>
                  {(() => {
                    const timeRange = formatDayTimeRanges(todayName, selectedTimeSlots);
                    return timeRange ? (
                      <span className="block-time-badge">{timeRange}</span>
                    ) : (
                      <span className="block-time-badge">{slot.total_time} / {slot.slot_budget} phút</span>
                    );
                  })()}
                </div>

                <div className="exercise-list">
                  {visibleExercises.map((item, exIndex) => {
                    const id = exerciseId(item);
                    const taskId = `${slotIndex}-${id}-${exIndex}`;

                    const exerciseTitle = item.exercise || item.name || item.exercise_name || "Bài tập";
                    const bodyPart = item.body_part || "Toàn thân";
                    const duration = item.time_need || 0;
                    const level = item["level of physical activity"] || item.level || "Vừa";

                    return (
                      <div key={taskId} className="exercise-card">
                        <div className="exercise-checkbox-wrapper">
                          <input
                            type="checkbox"
                            id={`chk-${taskId}`}
                            className="exercise-checkbox"
                            checked={pendingId === id}
                            aria-label={`Hoàn thành ${exerciseTitle}`}
                            disabled={!id || pendingId !== null}
                            onChange={() => completeExercise(id)}
                          />
                        </div>
                        <div className="exercise-info">
                          <div className="exercise-header-row">
                            <h4>{exerciseTitle}</h4>
                            <span className="body-part-badge">{bodyPart}</span>
                          </div>
                          <div className="exercise-meta-row">
                            <span className="exercise-duration">Thời lượng: <b>{duration} phút</b></span>
                            <span className="exercise-meta-separator">•</span>
                            <span className="exercise-level">Cường độ: <span className="level-text">{level}</span></span>
                            <span className="exercise-meta-separator">•</span>
                            {pendingId === id && <span role="status">Đang ghi nhận…</span>}
                          </div>
                          {item.source_citation && (
                            <div className="exercise-source-citation">
                              Nguồn dữ liệu: {item.source_citation}.
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default TaskBoard;
