-- Run on arex_tnms before and after migration (selected schema).
SELECT DATABASE() AS active_schema, @@session.time_zone AS session_timezone, NOW() AS db_now;
-- Review existing group membership before deployment. Existing groups require explicit type selection.
SELECT G.EXCP_GROUP_SN, G.EXCP_GROUP_NM, G.USE_YN, COUNT(R.DEVICE_ID) AS members
FROM web_dsblty_excp_group_info G LEFT JOIN web_dsblty_excp_group_eqpmnt_rel R ON R.EXCP_GROUP_SN=G.EXCP_GROUP_SN
GROUP BY G.EXCP_GROUP_SN,G.EXCP_GROUP_NM,G.USE_YN;
-- Active alarms with no device/station/system mapping; investigate separately, never guess mappings.
SELECT A.ems_id,A.device_id,E.device_nm,E.stn_cd,E.use_yn,A.event_grade,A.event_dt,A.event_msg,
       S.stts_cd,S.stts_expln
FROM vw_tnms_gateway_fault_effective A
LEFT JOIN com_device_info E ON E.ems_id=A.ems_id AND E.device_id=A.device_id
LEFT JOIN vw_tnms_device_status S ON S.ems_id=A.ems_id AND S.device_id=A.device_id
WHERE A.event_yn=1 AND A.event_grade IN ('1','2','3','4','5')
ORDER BY A.event_dt DESC;
SELECT COUNT(*) AS today_gateway_active FROM raw_event_action
WHERE event_yn=1 AND event_grade IN ('1','2','3','4','5') AND event_dt>=CURDATE() AND event_dt<CURDATE()+INTERVAL 1 DAY;
SELECT S.ems_id,S.device_id,S.stn_cd,S.stts_cd,S.stts_expln,F.mapped_fault_priority
FROM vw_tnms_device_status S JOIN vw_tnms_active_fault_summary F ON F.ems_id=S.ems_id AND F.device_id=S.device_id
WHERE (F.mapped_fault_priority=2 AND S.stts_cd<>'CRITICAL') OR (F.mapped_fault_priority=1 AND S.stts_cd<>'CAUTION');

-- Past active alarms remain visible in history; no transfer job is needed.
SELECT DATE(event_dt) AS event_day, COUNT(*) AS active_count FROM raw_event_action
WHERE event_yn=1 AND event_grade IN ('1','2','3','4','5') AND event_dt<CURDATE()
GROUP BY DATE(event_dt) ORDER BY event_day DESC;
