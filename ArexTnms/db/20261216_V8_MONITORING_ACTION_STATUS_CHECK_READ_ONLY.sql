-- Execute in the same selected schema as V8 APPLY. All queries read-only.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SELECT DATABASE() AS active_schema, NOW() AS db_now;
SHOW CREATE VIEW vw_tnms_active_fault_summary;
SELECT C.COM_CD, C.COM_CD_NM, W.COLOR_HEX
FROM com_cd_info C LEFT JOIN web_cd_color_info W ON W.COM_CD_GROUP_ID=C.COM_CD_GROUP_ID AND W.COM_CD=C.COM_CD
WHERE C.COM_CD_GROUP_ID='CD_SYST' ORDER BY C.COM_CD_SEQ;
-- Operator status per current GW/WEB event, not per device: another unresolved event can keep device abnormal.
SELECT X.source_cd,X.fault_key,X.ems_id,X.device_id,X.event_type,X.event_grade,
 COALESCE(F.PRCS_STTS_CD,'UNCONFIRMED') AS workflow_status,
 CASE WHEN E.use_yn IS NULL OR E.use_yn<>'Y' THEN 'DEVICE_DISABLED_OR_MISSING'
      WHEN F.PRCS_STTS_CD IN ('TEMP_ACTN','CONFIRMED','COMPLETED') THEN 'HANDLED'
      WHEN EXISTS (SELECT 1 FROM vw_tnms_fault_exception_rule R WHERE R.ems_id=X.ems_id AND R.device_id=X.device_id AND (R.source_cd IS NULL OR (R.source_cd=X.source_cd AND R.event_type=X.event_type))) THEN 'EXCEPTED'
      ELSE 'VISIBLE' END AS monitoring_fault_reason,
 V.stts_cd AS device_status,V.stts_expln AS device_status_reason
FROM (
 SELECT 'GW' AS source_cd,A.fault_key,A.ems_id,CONVERT(A.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS device_id,A.event_type COLLATE utf8mb4_unicode_ci AS event_type,CAST(A.event_grade AS UNSIGNED) AS event_grade
 FROM vw_tnms_gateway_fault_effective A WHERE A.event_yn=1 AND A.event_grade IN ('1','2','3','4','5')
 UNION ALL
 SELECT 'WEB',CONCAT('WEB-P-',P.PERF_EVENT_SN) COLLATE utf8mb4_unicode_ci,P.EMS_ID,CONVERT(P.DEVICE_ID USING utf8mb4) COLLATE utf8mb4_unicode_ci,P.PERF_IDCT_CD COLLATE utf8mb4_unicode_ci,P.EVENT_GRADE
 FROM vw_tnms_web_threshold_fault_effective P WHERE P.EVENT_YN=1 AND P.EVENT_GRADE IN (1,2,3,4,5)
) X
LEFT JOIN web_fault_process_info F ON F.FAULT_KEY=X.fault_key
LEFT JOIN com_device_info E ON E.ems_id=X.ems_id AND E.device_id=X.device_id
LEFT JOIN vw_tnms_device_status V ON V.ems_id=X.ems_id AND V.device_id=X.device_id
ORDER BY X.ems_id,X.device_id,X.fault_key;
-- Logically deleted devices are not present in live device view; history is deliberately retained.
SELECT D.ems_id,D.device_id,D.device_nm,D.use_yn,D.mod_dt,D.mod_id
FROM com_device_info D WHERE D.use_yn='N' ORDER BY D.ems_id,D.device_id;
SELECT COUNT(*) AS disabled_devices_in_live_view_should_be_zero
FROM vw_tnms_gateway_device_live V JOIN com_device_info D ON D.ems_id=V.ems_id AND D.device_id=V.device_id WHERE D.use_yn='N';
