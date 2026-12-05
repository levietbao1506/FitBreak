import { apiFetch, getToken } from '../apiFetch';
import { API_BASE_URL } from '../config';
import { useState, useEffect } from 'react';
import "../style/foodSuggestForm.css";
import "../style/foodSuggestResult.css";

const initialFormState = {
    calories_need: "",
    protein_need: "",
    daily_budget: "",
    aim: "",
    diet_type: "",
    allergen: ""
};

const FoodSuggest = () => {
    const [formData, setFormData] = useState(initialFormState);
    const [profile, setProfile] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const [fetchingProfile, setFetchingProfile] = useState(true);
    const [resultData, setResultData] = useState(null);

    useEffect(() => {
        const fetchUserProfile = async () => {
            try {
                const token = getToken();
                let data = null;
                if (token) {
                    const res = await apiFetch(`${API_BASE_URL}/profiles/me`, {
                        headers: {
                            'Authorization': `Bearer ${token}`,
                        },
                    });
                    if (res.ok) {
                        data = await res.json();
                    }
                }

                if (!data) {
                    const fallbackRes = await apiFetch(`${API_BASE_URL}/profile`, {
                        headers: {
                            'Authorization': `Bearer ${token}`,
                        },
                    });
                    if (fallbackRes.ok) {
                        data = await fallbackRes.json();
                    }
                }

                if (data) {
                    setProfile(data);
                    
                    if (data.goal) {
                        const goalLower = data.goal.toLowerCase();
                        let mappedGoal = 'Cân bằng';
                        if (goalLower.includes('tăng cơ')) mappedGoal = 'Tăng cơ';
                        else if (goalLower.includes('giảm cân')) mappedGoal = 'Giảm cân';
                        
                        setFormData(prev => ({ ...prev, aim: mappedGoal }));
                    }
                }
            } catch (err) {
                console.error("Lỗi khi tải dữ liệu profile:", err);
            } finally {
                setFetchingProfile(false);
            }
        };

        fetchUserProfile();
    }, []);

    const getAllergenArray = (allergenStr) => {
        if (!allergenStr) return [];
        return allergenStr.split(';').map(item => item.trim()).filter(Boolean);
    };

    const handleInputChange = (e) => {
        const { name, value, type, checked } = e.target;
        
        if (type === 'checkbox') {
            setFormData((prev) => {
                const currentList = getAllergenArray(prev.allergen);
                let updatedList;
                
                if (checked) {
                    updatedList = [...currentList, value];
                } else {
                    updatedList = currentList.filter(item => item !== value);
                }
                
                return { 
                    ...prev, 
                    allergen: updatedList.join(';')
                };
            });
        } else {
            setFormData((prev) => ({
                ...prev,
                [name]: value,
            }));
        }
    };

    const handleBudgetPreset = (value) => {
        setFormData(prev => ({ ...prev, daily_budget: value }));
    };
    
    const DIET_MAP = {
        'Ăn chay': 'vegetarian',
        'Eat clean': 'eatclean',
        'Không kiêng': ''
    };

    const ALLERGEN_MAP = {
        'Đậu nành': 'soy',
        'Lactose': 'lactose',
        'Hải sản': 'seafood'
    };

    const handleSubmit = async (e, isRefresh = false) => {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setLoading(true);

        // Nếu bấm "Đổi thực đơn khác", gom danh sách tên món cũ lại để gửi lên loại trừ
        const currentDishes = [];
        if (isRefresh && resultData?.meals) {
            resultData.meals.forEach(m => {
                if (m.name) {
                    // Cắt bỏ phần cơm và hệ số khẩu phần (VD: "Phở bò (x1.5 phần) + 150g cơm" -> "Phở bò")
                    let baseName = m.name.split('+')[0].trim();
                    baseName = baseName.replace(/\s*\(x[0-9.]+\s*phần\)/i, '').trim();
                    currentDishes.push(baseName);
                }
            });
        }

        setResultData(null);

        const rawAllergens = getAllergenArray(formData.allergen);
        const mappedAllergens = rawAllergens
            .map(item => ALLERGEN_MAP[item] || item)
            .join(';');

        const activityMinutesByFrequency = { 1: 60, 2: 120, 3: 180 };
        const profileFreeMinutes = Number(profile?.free_minutes_per_week);
        const derivedFreeMinutes = activityMinutesByFrequency[Number(profile?.activity_frequency)];
        const payload = {
            ...formData,
            diet_type: DIET_MAP[formData.diet_type] || formData.diet_type,
            allergen: mappedAllergens,
            calories_need: Number(profile?.tdee) || Number(formData.calories_need) || 0,
            protein_need: Number(profile?.protein) || Number(formData.protein_need) || 0,
            daily_budget: Number(formData.daily_budget) || 0,
            exclude_dishes: currentDishes,
            food_recommendation: profile?.food_recommendation || "",
            height_cm: Number(profile?.height) || null,
            weight_kg: Number(profile?.weight) || null,
            age: profile?.birth_year ? new Date().getFullYear() - Number(profile.birth_year) : null,
            free_minutes_per_week: Number.isFinite(profileFreeMinutes) && profileFreeMinutes >= 0
                ? profileFreeMinutes
                : (derivedFreeMinutes ?? null),
            medical_conditions: Array.isArray(profile?.medical_conditions)
                ? profile.medical_conditions
                : (profile?.medical_conditions ? [String(profile.medical_conditions)] : []),
            user_notes: profile?.user_notes || "",
        };

        try {
            const response = await apiFetch(`${API_BASE_URL}/food-suggest`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${getToken()}`,
                },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || 'Lỗi khi lấy thực đơn!');
            }

            setResultData(data.result || data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleReset = () => {
        setFormData(initialFormState);
        setResultData(null);
        setError(null);
    };

    return (
    <div className="food-container">
        <header className="food-header">
            <span className="food-header-icon">🍱</span>
            <h1 className="food-header-title">Gợi Ý Thực Đơn AI</h1>
            <div className="food-header-subtitle">Thực đơn cá nhân hóa theo mục tiêu & ngân sách của bạn</div>
        </header>

        {profile && (
            <div className="food-profile-sync-wrapper">
                <div className="food-profile-sync-badge">
                    <span className="food-sync-icon">💡</span>
                    <span className="food-sync-text">
                        Chỉ số từ hồ sơ: <strong>{profile.tdee} kcal/ngày</strong> • <strong>{profile.protein}g protein/ngày</strong>
                    </span>
                </div>
                {profile.food_recommendation && (
                    <div className="food-recommendation-pill">
                        <span className="food-rec-icon">🩺</span>
                        <span className="food-rec-text">
                            <strong>Lưu ý sức khỏe / Y tế:</strong> {profile.food_recommendation}
                        </span>
                    </div>
                )}
            </div>
        )}

        {!loading && !resultData && (
            <form className="food-quiz-wrapper food-fade-in" onSubmit={handleSubmit} noValidate>
                <div className="food-quiz-group">
                    <div className="food-quiz-label">
                        <span className="food-quiz-label-icon">💰</span> Ngân sách mỗi ngày
                    </div>
                    <div className="food-budget-input-wrapper">
                        <input
                            type="number"
                            name="daily_budget"
                            value={formData.daily_budget}
                            onChange={handleInputChange}
                            className="food-budget-input"
                            placeholder="Ví dụ: 80000"
                            min="0" step="1000" required
                        />
                        <span className="food-budget-unit">VNĐ / ngày</span>
                    </div>
                    <div className="food-budget-presets">
                        {['50000', '80000', '120000', '200000'].map(val => (
                            <button
                                key={val} type="button"
                                className={`food-budget-preset ${formData.daily_budget === val ? 'food-active' : ''}`}
                                onClick={() => handleBudgetPreset(val)}
                            >
                                {Number(val) / 1000}K
                            </button>
                        ))}
                    </div>
                </div>

                <div className="food-quiz-group">
                    <div className="food-quiz-label">
                        <span className="food-quiz-label-icon">🎯</span> Mục tiêu của bạn
                    </div>
                    <div className="food-option-list">
                        {['Tăng cơ', 'Giảm cân', 'Cân bằng'].map(aim => {
                            const isYouth = profile?.birth_year && new Date().getFullYear() - Number(profile.birth_year) < 18;
                            const displayLabel = isYouth && aim === 'Giảm cân'
                                ? 'Cân bằng năng lượng & hỗ trợ phát triển thể chất'
                                : aim;
                            return (
                            <label className="food-option-item" key={aim}>
                                <input type="radio" name="aim" value={aim} checked={formData.aim === aim} onChange={handleInputChange} />
                                <span className="food-option-chip">
                                    <span className="food-option-chip-icon">{aim === 'Tăng cơ' ? '💪' : aim === 'Giảm cân' ? '🏃' : '⚖️'}</span>
                                    {displayLabel}
                                </span>
                            </label>
                            );
                        })}
                    </div>
                </div>

                <div className="food-quiz-group">
                    <div className="food-quiz-label">
                        <span className="food-quiz-label-icon">🥗</span> Chế độ ăn
                    </div>
                    <div className="food-option-list">
                        {[
                            { value: 'Ăn chay', icon: '🌱' },
                            { value: 'Eat clean', icon: '🥦' },
                            { value: 'Không kiêng', icon: '🍽️' }
                        ].map(diet => (
                            <label className="food-option-item" key={diet.value}>
                                <input type="radio" name="diet_type" value={diet.value} checked={formData.diet_type === diet.value} onChange={handleInputChange} />
                                <span className="food-option-chip">
                                    <span className="food-option-chip-icon">{diet.icon}</span> {diet.value}
                                </span>
                            </label>
                        ))}
                    </div>
                </div>

                <div className="food-quiz-group">
                    <div className="food-quiz-label">
                        <span className="food-quiz-label-icon">⚠️</span> Dị ứng thực phẩm
                    </div>
                    <div className="food-quiz-hint">Chọn các loại thực phẩm bạn dị ứng (nếu có)</div>
                    <div className="food-option-list">
                        {['Đậu nành', 'Lactose', 'Hải sản'].map(allergy => (
                            <label className="food-option-item" key={allergy}>
                                <input type="checkbox" name="allergen" value={allergy} checked={formData.allergen.includes(allergy)} onChange={handleInputChange} />
                                <span className="food-option-chip">{allergy}</span>
                            </label>
                        ))}
                    </div>
                </div>

                <button type="submit" className="food-btn-submit" disabled={!formData.daily_budget || fetchingProfile}>
                    Gợi ý thực đơn AI
                </button>
            </form>
        )}

        {loading && (
            <div className="food-loading-wrapper food-visible food-fade-in">
                <div className="food-loading-spinner"></div>
                <div className="food-loading-text">AI đang phân tích khẩu phần...</div>
                <div className="food-loading-subtext">Đang tính toán dưỡng chất và tối ưu ngân sách phù hợp</div>
            </div>
        )}

        {error && !loading && (
            <div className="food-error-wrapper food-visible food-fade-in">
                <div className="food-error-icon">😥</div>
                <div className="food-error-title">Không thể tạo thực đơn</div>
                <div className="food-error-detail">{error}</div>
                <button className="food-btn-retry" onClick={handleSubmit}>Thử lại</button>
            </div>
        )}

        {resultData && !loading && (
            <div className="food-result-wrapper food-visible food-fade-in">
                <div className="food-result-summary">
                    <div className="food-result-summary-header">
                        <div className="food-result-summary-title">
                            <span>📋</span> Thực đơn AI gợi ý
                        </div>
                        <div className="food-result-tags">
                            {formData.aim && <span className="food-result-tag food-result-tag--goal">{formData.aim}</span>}
                            {formData.diet_type && <span className="food-result-tag food-result-tag--diet">{formData.diet_type}</span>}
                            <span className="food-result-tag food-result-tag--budget">
                                {Number(formData.daily_budget || 0).toLocaleString()}đ / ngày
                            </span>
                        </div>
                    </div>
                </div>

                {resultData.nutrition_note && (
                    <div className="food-nutrition-note-card">
                        <div className="food-nutrition-note-header">
                            <span className="food-nutrition-note-icon">💡</span>
                            <span className="food-nutrition-note-title">Phân tích & Lý do gợi ý thực đơn</span>
                        </div>
                        <p className="food-nutrition-note-content">{resultData.nutrition_note}</p>
                    </div>
                )}

                <div className="food-daily-stats">
                    <div className="food-stat-card">
                        <div className="food-stat-value">{(resultData.total_calories || 0).toLocaleString()}</div>
                        <div className="food-stat-label">KCAL / NGÀY</div>
                    </div>
                    <div className="food-stat-card">
                        <div className="food-stat-value">{resultData.total_protein || 0}g</div>
                        <div className="food-stat-label">PROTEIN</div>
                    </div>
                    <div className="food-stat-card">
                        <div className="food-stat-value">{(resultData.total_cost || 0).toLocaleString()}đ</div>
                        <div className="food-stat-label">CHI PHÍ</div>
                    </div>
                </div>

                <div className="food-meals-grid">
                    {(resultData.meals || []).map((meal, index) => (
                        <div className="food-meal-card" key={meal.id || index}>
                            <div className="food-meal-header">
                                <div className="food-meal-title">
                                    <span className="food-meal-title-icon">{meal.type === 'Bữa sáng' ? '🌅' : meal.type === 'Bữa trưa' ? '🌞' : '🌙'}</span>
                                    {meal.type}
                                </div>
                                <div className="food-meal-time">{meal.time}</div>
                            </div>
                            
                            <div className="food-meal-body">
                                <div className="food-meal-name">{meal.name}</div>
                                <div className="food-meal-description">{meal.desc}</div>
                                
                                <div className="food-meal-meta">
                                    <div className="food-meal-meta-item">
                                        <span className="food-meal-meta-icon">🔥</span>
                                        <span className="food-meal-meta-value">{meal.kcal || 0} kcal</span>
                                    </div>
                                    <div className="food-meal-meta-item">
                                        <span className="food-meal-meta-icon">💵</span>
                                        <span className="food-meal-meta-value">{(meal.cost || 0).toLocaleString()}đ</span>
                                    </div>
                                </div>

                                <div className="food-meal-nutrition">
                                    <div className="food-nutrition-item">
                                        <div className="food-nutrition-value">{meal.protein || 0}g</div>
                                        <div className="food-nutrition-label">PROTEIN</div>
                                        <div className="food-nutrition-bar"><div className="food-nutrition-fill food-nutrition-fill--protein" style={{width: `${Math.min(100, ((meal.protein || 0)/50)*100)}%`}}></div></div>
                                    </div>
                                    <div className="food-nutrition-item">
                                        <div className="food-nutrition-value">{meal.carbs || 0}g</div>
                                        <div className="food-nutrition-label">CARBS</div>
                                        <div className="food-nutrition-bar"><div className="food-nutrition-fill food-nutrition-fill--carb" style={{width: `${Math.min(100, ((meal.carbs || 0)/50)*100)}%`}}></div></div>
                                    </div>
                                    <div className="food-nutrition-item">
                                        <div className="food-nutrition-value">{meal.fat || 0}g</div>
                                        <div className="food-nutrition-label">FAT</div>
                                        <div className="food-nutrition-bar"><div className="food-nutrition-fill food-nutrition-fill--fat" style={{width: `${Math.min(100, ((meal.fat || 0)/50)*100)}%`}}></div></div>
                                    </div>
                                </div>

                                <div className="food-meal-ingredients">
                                    <strong>Nguyên liệu:</strong> {meal.ingredients}
                                </div>

                                <div className="food-meal-citation" style={{
                                    marginTop: '8px',
                                    padding: '6px 10px',
                                    background: 'rgba(2, 132, 199, 0.05)',
                                    borderLeft: '2px solid #0284c7',
                                    borderRadius: '4px',
                                    fontSize: '0.74rem'
                                }}>
                                    <div style={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: '0.66rem' }}>
                                        Nguồn dữ liệu:
                                    </div>
                                    <div style={{ color: '#334155', fontStyle: 'italic', marginTop: '2px' }}>
                                        {meal.source_citation || "Chưa ghi nguồn dữ liệu"}
                                        {meal.valid_period && ` · Mốc dữ liệu: ${meal.valid_period}`}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="food-result-actions">
                    <button className="food-btn-refresh" onClick={(e) => handleSubmit(e, true)}>
                        <span>🔄</span> Đổi thực đơn khác
                    </button>
                    <button className="food-btn-reset" onClick={handleReset}>
                        <span>↩️</span> Làm lại câu hỏi
                    </button>
                </div>
            </div>
        )}
    </div>
    );
};

export default FoodSuggest;
