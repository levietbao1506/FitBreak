BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.fitbreak_team_id_seq AS integer;
LOCK TABLE public.stats, public.raid IN SHARE ROW EXCLUSIVE MODE;
SELECT setval('public.fitbreak_team_id_seq',
    GREATEST(
        (SELECT COALESCE(max(team), 0) FROM public.stats),
        (SELECT COALESCE(max(team), 0) FROM public.raid),
        (SELECT last_value FROM public.fitbreak_team_id_seq)
    ), true);

-- Additive schema changes for databases upgraded before health flags existed.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS nickname text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS birth_year integer;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status_flag text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status_note text;
ALTER TABLE public.raid ADD COLUMN IF NOT EXISTS invite_code uuid DEFAULT gen_random_uuid();
UPDATE public.raid SET invite_code = gen_random_uuid() WHERE invite_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS raid_invite_code_unique ON public.raid (invite_code);
CREATE TABLE IF NOT EXISTS public.health_states (
    user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE
);
ALTER TABLE public.health_states ADD COLUMN IF NOT EXISTS status_flag text;
ALTER TABLE public.health_states ADD COLUMN IF NOT EXISTS active_health_flags jsonb DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS public.user_schedules (
    user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    selected_time_slots jsonb NOT NULL DEFAULT '[]'::jsonb,
    workout_schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fitbreak_health_states_user_id_idx ON public.health_states (user_id);
CREATE INDEX IF NOT EXISTS fitbreak_exercise_logs_daily_idx ON public.exercise_logs (user_id, completed_at);

CREATE OR REPLACE FUNCTION public.fitbreak_initialize_profile(p_user uuid, p_profile jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    profile_data public.profiles%ROWTYPE;
    current_team public.stats.team%TYPE;
    default_boss public.boss%ROWTYPE;
    has_profile boolean;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
    SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user) INTO has_profile;
    IF NOT has_profile THEN
        IF p_profile IS NULL THEN RAISE SQLSTATE 'PT404'; END IF;
        profile_data := jsonb_populate_record(NULL::public.profiles, p_profile);
        INSERT INTO public.profiles
            (id, nickname, birth_year, gender, height, weight, goal, activity_frequency,
             bmi, bmr, tdee, protein, food_recommendation, level_of_physical_activity)
        VALUES
            (p_user, profile_data.nickname, profile_data.birth_year, profile_data.gender,
             profile_data.height, profile_data.weight, profile_data.goal, profile_data.activity_frequency,
             profile_data.bmi, profile_data.bmr, profile_data.tdee, profile_data.protein,
             profile_data.food_recommendation, profile_data.level_of_physical_activity);
    ELSIF p_profile IS NOT NULL
        AND EXISTS (SELECT 1 FROM public.stats s JOIN public.raid r ON r.team = s.team WHERE s.user_id = p_user)
        AND EXISTS (SELECT 1 FROM public."user" WHERE user_id = p_user)
    THEN
        RAISE SQLSTATE 'PT409';
    END IF;

    SELECT team INTO current_team FROM public.stats WHERE user_id = p_user FOR UPDATE;
    IF current_team IS NULL THEN
        current_team := nextval('public.fitbreak_team_id_seq');
        INSERT INTO public.stats (user_id, team, damage, coins)
        VALUES (p_user, current_team, 1, 0)
        ON CONFLICT (user_id) DO UPDATE SET team = EXCLUDED.team;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.raid WHERE team = current_team) THEN
        SELECT * INTO STRICT default_boss FROM public.boss WHERE id = 1;
        INSERT INTO public.raid (team, boss_id, boss_name, health, reward_coins)
        VALUES (current_team, default_boss.id, default_boss.name, default_boss.health, default_boss.reward_coins)
        ON CONFLICT (team) DO NOTHING;
    END IF;
    INSERT INTO public."user" (user_id, skin, shirt, hair)
    VALUES (p_user, 'Orange Skin', 'Blue Shirt', 'Black Hair') ON CONFLICT (user_id) DO NOTHING;
    RETURN jsonb_build_object('message', 'Hồ sơ đã sẵn sàng.');
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_join_team(p_user uuid, p_invite uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    target_team public.raid.team%TYPE;
BEGIN
    SELECT team INTO target_team FROM public.raid WHERE invite_code = p_invite FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    UPDATE public.stats SET team = target_team WHERE user_id = p_user;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_change_equipment(p_user uuid, p_item text, p_purchase boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    selected_item public.item%ROWTYPE;
    avatar public."user"%ROWTYPE;
    stock jsonb;
    balance public.stats.coins%TYPE;
    new_damage public.stats.damage%TYPE;
    price public.item.price%TYPE;
    category text;
    owned boolean;
BEGIN
    SELECT * INTO selected_item FROM public.item WHERE item_id::text = p_item;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    SELECT COALESCE(coins, 0) INTO balance FROM public.stats WHERE user_id = p_user FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    SELECT * INTO avatar FROM public."user" WHERE user_id = p_user FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;

    stock := COALESCE(NULLIF(to_jsonb(avatar.inventory), 'null'::jsonb), '[]'::jsonb);
    price := COALESCE(selected_item.price, 0);
    IF price < 0 THEN RAISE SQLSTATE 'PT422'; END IF;
    owned := stock ? selected_item.name
        OR selected_item.name = ANY (array_remove(ARRAY[avatar.background, avatar.skin, avatar.shirt, avatar.hair, avatar.weapon], NULL));
    IF price > 0 AND NOT owned THEN
        IF NOT p_purchase THEN RAISE SQLSTATE 'PT409'; END IF;
        IF balance < price THEN
            RETURN jsonb_build_object('success', false, 'message', 'Bạn không đủ xu.');
        END IF;
        balance := balance - price;
        stock := stock || jsonb_build_array(selected_item.name);
    END IF;
    category := CASE
        WHEN selected_item.name ILIKE '%background%' THEN 'background'
        WHEN selected_item.name ILIKE '%skin%' THEN 'skin'
        WHEN selected_item.name ILIKE '%shirt%' THEN 'shirt'
        WHEN selected_item.name ILIKE '%hair%' THEN 'hair'
        ELSE 'weapon'
    END;
    avatar := jsonb_populate_record(avatar, jsonb_build_object('inventory', stock, category, selected_item.name));
    UPDATE public."user" SET inventory = avatar.inventory, background = avatar.background,
        skin = avatar.skin, shirt = avatar.shirt, hair = avatar.hair, weapon = avatar.weapon
    WHERE user_id = p_user;
    SELECT COALESCE(sum(strength), 0) INTO new_damage FROM public.item
    WHERE name = ANY (ARRAY[avatar.background, avatar.skin, avatar.shirt, avatar.hair, avatar.weapon]);
    UPDATE public.stats SET coins = balance, damage = new_damage WHERE user_id = p_user;
    RETURN jsonb_build_object('success', true, 'message', 'Đã trang bị ' || selected_item.name,
                              'remaining_coin', balance, 'damage', new_damage);
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_log_exercise(p_user uuid, p_exercise text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    player public.stats%ROWTYPE;
    current_team public.stats.team%TYPE;
    raid_state public.raid%ROWTYPE;
    next_boss public.boss%ROWTYPE;
    right_now timestamptz := now();
    day_start timestamptz := date_trunc('day', right_now, 'Asia/Ho_Chi_Minh');
    day_end timestamptz := day_start + interval '24 hours';
    day_key text := (ARRAY['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])[
        extract(dow FROM right_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::int + 1];
    reward integer;
    awarded integer;
    boss_result jsonb;
BEGIN
    SELECT team INTO current_team FROM public.stats WHERE user_id = p_user;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    IF current_team IS NOT NULL THEN
        SELECT * INTO raid_state FROM public.raid WHERE team = current_team FOR UPDATE;
        IF NOT FOUND THEN RAISE SQLSTATE 'PT409'; END IF;
    END IF;
    SELECT * INTO player FROM public.stats WHERE user_id = p_user FOR UPDATE;
    IF NOT FOUND OR player.team IS DISTINCT FROM current_team THEN RAISE SQLSTATE 'PT409'; END IF;

    IF EXISTS (SELECT 1 FROM public.exercise_logs WHERE user_id = p_user AND exercise_id = p_exercise
        AND completed_at >= day_start AND completed_at < day_end) THEN
        RETURN jsonb_build_object('message', 'Bài tập đã được ghi nhận hôm nay.',
            'date', (right_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
            'new_coins', player.coins, 'rewarded_coins', 0, 'already_completed', true, 'boss', NULL);
    END IF;
    IF p_exercise = 'mini_break_task' THEN
        reward := 2;
    ELSE
        IF NOT EXISTS (
            SELECT 1 FROM public.user_schedules s
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(to_jsonb(s.workout_schedule)->day_key) = 'array'
                     THEN to_jsonb(s.workout_schedule)->day_key ELSE '[]'::jsonb END
            ) AS slots(slot)
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(slot->'exercises') = 'array'
                     THEN slot->'exercises' ELSE '[]'::jsonb END
            ) AS exercises(exercise)
            WHERE s.user_id = p_user AND COALESCE(exercise->>'exercise', exercise->>'name') = p_exercise
        ) THEN RAISE SQLSTATE 'PT422'; END IF;
        reward := 10;
    END IF;

    SELECT COALESCE(sum(coins), 0) INTO awarded FROM public.exercise_logs
    WHERE user_id = p_user AND completed_at >= day_start AND completed_at < day_end;
    reward := LEAST(reward, GREATEST(0, 100 - awarded));
    INSERT INTO public.exercise_logs (user_id, exercise_id, completed_at, coins)
    VALUES (p_user, p_exercise, right_now, reward);
    UPDATE public.stats SET coins = COALESCE(coins, 0) + reward WHERE user_id = p_user;

    IF reward > 0 AND raid_state.team IS NOT NULL AND COALESCE(player.damage, 0) > 0 THEN
        raid_state.health := raid_state.health - player.damage;
        IF raid_state.health > 0 THEN
            UPDATE public.raid SET health = raid_state.health WHERE team = current_team;
            boss_result := jsonb_build_object('boss_defeated', false, 'current_health', raid_state.health);
        ELSE
            SELECT * INTO STRICT next_boss FROM public.boss
            ORDER BY (id <= raid_state.boss_id), id LIMIT 1;
            UPDATE public.stats SET coins = COALESCE(coins, 0) + COALESCE(raid_state.reward_coins, 0)
            WHERE team = current_team;
            UPDATE public.raid SET boss_id = next_boss.id, boss_name = next_boss.name,
                health = next_boss.health, reward_coins = next_boss.reward_coins
            WHERE team = current_team;
            boss_result := jsonb_build_object(
                'boss_defeated', true, 'reward_coins', raid_state.reward_coins,
                'next_boss', jsonb_build_object('id', next_boss.id, 'name', next_boss.name,
                                               'health', next_boss.health, 'reward_coins', next_boss.reward_coins));
        END IF;
    END IF;
    SELECT coins INTO player.coins FROM public.stats WHERE user_id = p_user;
    RETURN jsonb_build_object('message', 'Đã ghi nhận bài tập.', 'rewarded_coins', reward,
                              'date', (right_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
                              'new_coins', player.coins, 'boss', boss_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_clear_health_logs(p_user uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    UPDATE public.profiles SET status_flag = NULL, status_note = NULL, food_recommendation = NULL
    WHERE id = p_user;
    IF to_regclass('public.vitals') IS NOT NULL THEN
        DELETE FROM public.vitals WHERE user_id = p_user;
    END IF;
    DELETE FROM public.health_states WHERE user_id = p_user;
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_delete_user_data(p_user uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    player_team public.stats.team%TYPE;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
    SELECT team INTO player_team FROM public.stats WHERE user_id = p_user;
    PERFORM 1 FROM public.raid WHERE team = player_team FOR UPDATE;
    PERFORM 1 FROM public.stats WHERE user_id = p_user AND team IS NOT DISTINCT FROM player_team FOR UPDATE;
    IF NOT FOUND AND EXISTS (SELECT 1 FROM public.stats WHERE user_id = p_user) THEN
        RAISE SQLSTATE 'PT409';
    END IF;
    PERFORM public.fitbreak_clear_health_logs(p_user);
    IF to_regclass('public.workouts') IS NOT NULL THEN
        DELETE FROM public.workouts WHERE user_id = p_user;
    END IF;
    DELETE FROM public.user_schedules WHERE user_id = p_user;
    DELETE FROM public.exercise_logs WHERE user_id = p_user;
    DELETE FROM public."user" WHERE user_id = p_user;
    DELETE FROM public.stats WHERE user_id = p_user;
    DELETE FROM public.profiles WHERE id = p_user;
    DELETE FROM public.raid WHERE team = player_team
        AND NOT EXISTS (SELECT 1 FROM public.stats WHERE team = player_team);
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_clear_health_flags(p_user uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    cleared public.health_states%ROWTYPE;
BEGIN
    UPDATE public.profiles SET status_flag = 'maintain_activity', status_note = NULL WHERE id = p_user;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    cleared := jsonb_populate_record(NULL::public.health_states, '{"active_health_flags":[]}');
    INSERT INTO public.health_states (user_id, status_flag, active_health_flags)
    VALUES (p_user, 'maintain_activity', cleared.active_health_flags)
    ON CONFLICT (user_id) DO UPDATE SET status_flag = EXCLUDED.status_flag,
        active_health_flags = EXCLUDED.active_health_flags;
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_confirm_health_update(p_user uuid, p_update jsonb, p_flags jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    profile_data public.profiles%ROWTYPE;
    health_data public.health_states%ROWTYPE;
BEGIN
    profile_data := jsonb_populate_record(NULL::public.profiles, p_update);
    UPDATE public.profiles SET status_flag = profile_data.status_flag, status_note = profile_data.status_note,
        food_recommendation = COALESCE(profile_data.food_recommendation, food_recommendation),
        level_of_physical_activity = COALESCE(profile_data.level_of_physical_activity, level_of_physical_activity)
    WHERE id = p_user;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404'; END IF;
    health_data := jsonb_populate_record(NULL::public.health_states,
        jsonb_build_object('active_health_flags', COALESCE(p_flags, '[]'::jsonb)));
    INSERT INTO public.health_states (user_id, status_flag, active_health_flags)
    VALUES (p_user, profile_data.status_flag, health_data.active_health_flags)
    ON CONFLICT (user_id) DO UPDATE SET status_flag = EXCLUDED.status_flag,
        active_health_flags = CASE WHEN p_flags IS NULL THEN health_states.active_health_flags
                                   ELSE EXCLUDED.active_health_flags END;
END;
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_release_ready()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM public.boss WHERE id = 1)
        AND to_regprocedure('public.get_my_team_roster()') IS NOT NULL
        AND to_regclass('public.user_schedules') IS NOT NULL
        AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.profiles'::regclass
                    AND attname = 'birth_year' AND NOT attisdropped)
        AND NOT has_column_privilege('authenticated', 'public.stats', 'coins', 'UPDATE');
$$;

CREATE OR REPLACE FUNCTION public.fitbreak_export_user_page(p_user uuid, p_offset integer, p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
    source record;
    page jsonb;
    result jsonb := '{}'::jsonb;
    has_more boolean := false;
BEGIN
    IF p_offset < 0 OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE SQLSTATE 'PT422'; END IF;
    FOR source IN
        SELECT * FROM (VALUES
            ('profile','profiles','id',false), ('vitals','vitals','user_id',true),
            ('workouts','workouts','user_id',true), ('health_states','health_states','user_id',false),
            ('schedules','user_schedules','user_id',false), ('exercise_logs','exercise_logs','user_id',false),
            ('stats','stats','user_id',false), ('avatar','user','user_id',false)
        ) AS sources(output_key, table_name, owner_column, optional)
    LOOP
        IF source.optional AND to_regclass(format('public.%I', source.table_name)) IS NULL THEN
            page := '[]'::jsonb;
        ELSE
            EXECUTE format(
                'SELECT COALESCE(jsonb_agg(row_data ORDER BY row_data), ''[]''::jsonb) FROM (
                    SELECT to_jsonb(t) AS row_data FROM public.%I t WHERE %I = $1
                    ORDER BY row_data OFFSET $2 LIMIT $3
                ) AS rows',
                source.table_name, source.owner_column
            ) INTO page USING p_user, p_offset, p_limit + 1;
        END IF;
        IF jsonb_array_length(page) > p_limit THEN
            has_more := true;
            page := page - p_limit;
        END IF;
        result := result || jsonb_build_object(source.output_key, page);
    END LOOP;
    RETURN jsonb_build_object('data', result, 'has_more', has_more);
END;
$$;

REVOKE ALL ON FUNCTION public.fitbreak_initialize_profile(uuid, jsonb),
    public.fitbreak_join_team(uuid, uuid), public.fitbreak_change_equipment(uuid, text, boolean),
    public.fitbreak_log_exercise(uuid, text), public.fitbreak_clear_health_flags(uuid),
    public.fitbreak_clear_health_logs(uuid), public.fitbreak_delete_user_data(uuid),
    public.fitbreak_confirm_health_update(uuid, jsonb, jsonb),
    public.fitbreak_release_ready(), public.fitbreak_export_user_page(uuid, integer, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fitbreak_initialize_profile(uuid, jsonb),
    public.fitbreak_join_team(uuid, uuid), public.fitbreak_change_equipment(uuid, text, boolean),
    public.fitbreak_log_exercise(uuid, text), public.fitbreak_clear_health_flags(uuid),
    public.fitbreak_clear_health_logs(uuid), public.fitbreak_delete_user_data(uuid),
    public.fitbreak_confirm_health_update(uuid, jsonb, jsonb),
    public.fitbreak_release_ready(), public.fitbreak_export_user_page(uuid, integer, integer)
    TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.fitbreak_team_id_seq TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.stats, public.raid, public."user",
    public.exercise_logs, public.health_states, public.user_schedules TO service_role;
GRANT SELECT ON public.boss, public.item TO service_role;
REVOKE ALL ON public.profiles, public.stats, public.raid, public."user", public.exercise_logs,
    public.health_states, public.user_schedules FROM anon, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles, public.stats, public.raid, public."user",
    public.exercise_logs, public.health_states, public.user_schedules FROM authenticated;
REVOKE UPDATE (coins, damage, team), INSERT (coins, damage, team) ON public.stats FROM authenticated, anon, PUBLIC;
GRANT SELECT ON public.profiles, public.stats, public.raid, public."user", public.exercise_logs,
    public.health_states, public.user_schedules, public.boss, public.item TO authenticated;

ALTER TABLE public.stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY fitbreak_stats_owner ON public.stats AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_stats_read ON public.stats FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_raid_member ON public.raid AS RESTRICTIVE FOR SELECT TO authenticated
    USING (team IN (SELECT s.team FROM public.stats s WHERE s.user_id = (SELECT auth.uid())));
CREATE POLICY fitbreak_raid_read ON public.raid FOR SELECT TO authenticated
    USING (team IN (SELECT s.team FROM public.stats s WHERE s.user_id = (SELECT auth.uid())));
CREATE POLICY fitbreak_avatar_owner ON public."user" AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_avatar_read ON public."user" FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_exercise_owner ON public.exercise_logs AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_exercise_read ON public.exercise_logs FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_health_states_owner ON public.health_states AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_health_states_read ON public.health_states FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_profiles_owner ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY fitbreak_profiles_read ON public.profiles FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY fitbreak_schedules_owner ON public.user_schedules AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY fitbreak_schedules_read ON public.user_schedules FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

NOTIFY pgrst, 'reload schema';
COMMIT;
