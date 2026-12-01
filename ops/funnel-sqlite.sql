-- SQLite translations of ops/metrics-and-support.md §4.
-- Local default DB: apps/web/.data/tencheck.sqlite (or DATABASE_PATH).
-- Props are JSON text. json_extract(props, '$.plan') ≈ Postgres props->>'plan'.

-- 4.1 Events from one dogfood session
-- SELECT event_name, user_id, scan_id, ts, props
-- FROM events
-- WHERE user_id = :user_id AND ts >= :session_start AND ts < :session_end
-- ORDER BY ts, event_name;

-- 4.2 One scan
-- SELECT scan_id,
--   max(event_name = 'scan_started') AS has_started,
--   max(event_name = 'scan_completed') AS has_completed,
--   max(event_name = 'verdict_shown') AS has_verdict,
--   max(event_name = 'share_card_created') AS has_share_created,
--   max(event_name = 'share_card_shared') AS has_share_shared
-- FROM events WHERE scan_id = :scan_id GROUP BY scan_id;

SELECT event_name, user_id, scan_id, ts, props
FROM events
ORDER BY ts, event_name
LIMIT 100;

-- 4.6 Preview conversion, N = 35 days from first scan_started
-- WITH first_scan AS (
--   SELECT user_id, min(ts) AS first_scan_started_at
--   FROM events WHERE event_name = 'scan_started' GROUP BY user_id
-- ), first_purchase AS (
--   SELECT user_id, min(ts) AS purchased_at
--   FROM events WHERE event_name = 'sandbox_purchase_completed' GROUP BY user_id
-- )
-- SELECT count(*) AS cohort_users,
--   sum(CASE WHEN p.purchased_at IS NOT NULL
--             AND p.purchased_at >= f.first_scan_started_at
--             AND p.purchased_at < datetime(f.first_scan_started_at, '+35 days')
--            THEN 1 ELSE 0 END) AS converted_users
-- FROM first_scan f
-- LEFT JOIN first_purchase p ON p.user_id = f.user_id;
