-- Run after migration and after resumed ingestion. All queries read-only.
SELECT DATABASE(),NOW(),@@session.time_zone;
SELECT TRIGGER_NAME,EVENT_OBJECT_TABLE,ACTION_ORDER FROM information_schema.TRIGGERS
 WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE IN ('raw_event_log','raw_action_log') ORDER BY EVENT_OBJECT_TABLE,ACTION_ORDER;
SELECT LEGACY_YN,EVENT_YN,COUNT(*) AS occurrence_count FROM web_dsblty_info GROUP BY LEGACY_YN,EVENT_YN;
-- Both mismatch queries should return 0 rows. GW duplicate identities, manual edits or late events require investigation.
SELECT A.event_seq,A.ems_id,A.device_id,A.event_loc,A.event_type,A.event_grade,A.event_dt
 FROM raw_event_action A LEFT JOIN web_dsblty_info H ON H.ACTIVE_GW_EVENT_SEQ=A.event_seq
 WHERE A.event_yn=1 AND A.event_grade IN ('1','2','3','4','5') AND (H.DSBLTY_SN IS NULL
 OR H.EMS_ID<>A.ems_id OR H.DEVICE_ID<>CONVERT(A.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
 OR H.EVENT_LOC<>CONVERT(A.event_loc USING utf8mb4) COLLATE utf8mb4_unicode_ci OR H.EVENT_TYPE<>CONVERT(A.event_type USING utf8mb4) COLLATE utf8mb4_unicode_ci);
SELECT H.DSBLTY_SN,H.GW_EVENT_SEQ,H.EMS_ID,H.DEVICE_ID,H.EVENT_TYPE,H.EVENT_DT,A.event_yn,A.event_grade
 FROM web_dsblty_info H LEFT JOIN raw_event_action A ON A.event_seq=H.GW_EVENT_SEQ
 WHERE H.EVENT_YN=1 AND (A.event_seq IS NULL OR A.event_yn<>1 OR A.event_grade NOT IN ('1','2','3','4','5'));
-- Also detect stale/out-of-order active messages that left the GW and WEB grade/time different.
SELECT A.event_seq,H.DSBLTY_SN,A.event_grade AS gw_grade,H.EVENT_GRADE AS web_grade,A.event_dt AS gw_dt,H.LAST_EVENT_DT AS web_last_dt
 FROM raw_event_action A JOIN web_dsblty_info H ON H.ACTIVE_GW_EVENT_SEQ=A.event_seq
 WHERE A.event_yn=1 AND (A.event_grade<>H.EVENT_GRADE OR A.event_dt<>H.LAST_EVENT_DT);
SELECT ems_id,device_id,event_loc,event_type,COUNT(*) AS cnt FROM raw_event_action GROUP BY ems_id,device_id,event_loc,event_type HAVING COUNT(*)>1;
-- Active list vs realtime date scope: old active faults remain on dashboard, not realtime.
SELECT fault_key,gw_event_seq,history_seq,ems_id,device_id,event_type,event_dt,original_event_grade,event_grade
 FROM vw_tnms_gateway_fault_effective WHERE event_yn=1 AND event_grade IN ('1','2','3','4','5') ORDER BY event_dt DESC;
SELECT fault_key,gw_event_seq,history_seq,ems_id,device_id,event_type,event_dt,event_grade
 FROM vw_tnms_gateway_fault_effective WHERE event_yn=1 AND event_grade IN ('1','2','3','4','5') AND history_seq IS NOT NULL
 AND event_dt>=CURDATE() AND event_dt<CURDATE()+INTERVAL 1 DAY ORDER BY event_dt DESC;
-- Check historical recurrence: same GW seq, separate WEB keys and first/recovery timestamps.
SELECT fault_key,gw_event_seq,legacy_yn,event_dt,event_edt,event_yn,original_event_grade,event_grade
 FROM vw_tnms_web_fault_history_effective ORDER BY event_dt DESC,event_seq DESC LIMIT 100;
-- Legacy workflow data not linked to a snapshot. Retained for manual review.
SELECT F.FAULT_KEY,F.PRCS_STTS_CD,F.OVERRIDE_EVENT_GRADE FROM web_fault_process_info F
 LEFT JOIN vw_tnms_web_fault_history_effective H ON H.fault_key=F.FAULT_KEY
 WHERE F.FAULT_KEY LIKE 'GW-A-%' AND H.history_seq IS NULL;
-- Review query plans on actual live size. Current-state source must not scan RAW logs.
EXPLAIN SELECT A.event_seq,H.DSBLTY_SN FROM raw_event_action A LEFT JOIN web_dsblty_info H ON H.ACTIVE_GW_EVENT_SEQ=A.event_seq WHERE A.event_yn=1;
EXPLAIN SELECT event_seq,event_grade FROM vw_tnms_web_fault_history_effective WHERE event_dt>=CURDATE()-INTERVAL 29 DAY AND event_dt<CURDATE()+INTERVAL 1 DAY;
EXPLAIN SELECT * FROM vw_tnms_gateway_fault_effective WHERE event_yn=1 AND history_seq IS NOT NULL AND event_dt>=CURDATE() AND event_dt<CURDATE()+INTERVAL 1 DAY;
