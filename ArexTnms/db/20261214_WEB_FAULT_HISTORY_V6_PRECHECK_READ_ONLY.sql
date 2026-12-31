-- Run before migration, on the target schema. No historical RAW scans or writes.
SELECT DATABASE() AS target_db, VERSION() AS db_version, NOW() AS db_now, @@session.time_zone AS session_time_zone;
SELECT TRIGGER_NAME,EVENT_OBJECT_TABLE,ACTION_TIMING,EVENT_MANIPULATION,ACTION_ORDER,ACTION_STATEMENT
FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()
 AND EVENT_OBJECT_TABLE IN ('raw_event_log','raw_action_log') ORDER BY EVENT_OBJECT_TABLE,ACTION_ORDER;
SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
 AND TABLE_NAME IN ('web_dsblty_info','vw_tnms_web_fault_history_effective','vw_tnms_gateway_fault_effective','vw_tnms_fault_exception_rule','vw_tnms_active_fault_summary');
-- Must be empty: duplicate natural GW identity.
SELECT ems_id,device_id,event_loc,event_type,COUNT(*) AS cnt FROM raw_event_action
 GROUP BY ems_id,device_id,event_loc,event_type HAVING COUNT(*)>1;
-- Only these retained 1~5 grade rows can be copied as the legacy snapshot.
SELECT event_yn,event_grade,COUNT(*) AS rows_count FROM raw_event_action GROUP BY event_yn,event_grade ORDER BY event_yn,event_grade;
-- Old closed rows with no reliable recovery time; not counted as known recovery.
SELECT event_seq,ems_id,device_id,event_type,event_dt,action_dt FROM raw_event_action
 WHERE event_yn=0 AND event_grade IN ('1','2','3','4','5') AND (action_dt IS NULL OR action_dt<event_dt);
-- Existing operator records that cannot be attached to a reliable grade 1~5 snapshot. Retain, never delete.
SELECT F.FAULT_KEY,F.PRCS_STTS_CD,F.OVERRIDE_EVENT_GRADE,F.REG_DT,F.MDFCN_DT
FROM web_fault_process_info F LEFT JOIN raw_event_action A
 ON F.FAULT_KEY=CONCAT('GW-A-',A.event_seq) AND A.event_grade IN ('1','2','3','4','5') AND A.event_yn IN (0,1)
WHERE F.FAULT_KEY LIKE 'GW-A-%' AND A.event_seq IS NULL;
