-- V6/V7 required. Back up SHOW CREATE VIEW vw_tnms_active_fault_summary before applying.
-- No changes to RAW tables, existing gateway triggers, or fault history.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE OR REPLACE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `vw_tnms_active_fault_summary` AS SELECT
        q.ems_id                   AS ems_id,
        q.device_id                AS device_id,
        COUNT(0)                   AS fault_count,
        MIN(q.event_grade)         AS severe_grade,
        MAX(q.event_dt)            AS last_event_dt,
        MAX(CASE WHEN FIND_IN_SET(q.grade_code, REPLACE(COALESCE(C.UI_STNG_VL,''),' ','')) > 0 THEN 2
                 WHEN FIND_IN_SET(q.grade_code, REPLACE(COALESCE(W.UI_STNG_VL,''),' ','')) > 0 THEN 1
                 WHEN FIND_IN_SET(q.grade_code, REPLACE(COALESCE(N.UI_STNG_VL,''),' ','')) > 0 THEN 0
                 ELSE -1 END) AS mapped_fault_priority

    FROM (
        -- A. Gateway 장애
        SELECT
            a.ems_id AS ems_id,
            CONVERT(a.device_id USING utf8mb4)
                COLLATE utf8mb4_unicode_ci AS device_id,
            CAST(a.event_grade AS UNSIGNED) AS event_grade,
            a.event_dt AS event_dt,
            'GW' AS source_cd, a.event_type COLLATE utf8mb4_unicode_ci AS event_type,
            CASE a.event_grade WHEN '1' THEN 'EMERGENCY' WHEN '2' THEN 'HIGH' WHEN '3' THEN 'LOW' WHEN '4' THEN 'WARNING' WHEN '5' THEN 'INFO' ELSE 'CLEAR' END AS grade_code
        FROM vw_tnms_gateway_fault_effective a
        WHERE a.event_yn = 1
          AND a.event_grade IN ('1', '2', '3', '4', '5')
          AND NOT EXISTS (SELECT 1 FROM web_fault_process_info F WHERE F.FAULT_KEY=a.fault_key AND F.PRCS_STTS_CD IN ('TEMP_ACTN','CONFIRMED','COMPLETED'))

        UNION ALL

        -- B. WEB 성능 임계치에서 자체 생성한 장애
        SELECT
            p.EMS_ID AS ems_id,
            CONVERT(p.DEVICE_ID USING utf8mb4)
                COLLATE utf8mb4_unicode_ci AS device_id,
            CAST(p.EVENT_GRADE AS UNSIGNED) AS event_grade,
            p.EVENT_DT AS event_dt,
            'WEB' AS source_cd, p.PERF_IDCT_CD COLLATE utf8mb4_unicode_ci AS event_type,
            CASE p.EVENT_GRADE WHEN 1 THEN 'EMERGENCY' WHEN 2 THEN 'HIGH' WHEN 3 THEN 'LOW' WHEN 4 THEN 'WARNING' WHEN 5 THEN 'INFO' ELSE 'CLEAR' END AS grade_code
        FROM vw_tnms_web_threshold_fault_effective p
        WHERE p.EVENT_YN = 1 AND p.EVENT_GRADE IN (1,2,3,4,5)
          AND NOT EXISTS (SELECT 1 FROM web_fault_process_info F WHERE F.FAULT_KEY=CONCAT('WEB-P-',p.PERF_EVENT_SN) COLLATE utf8mb4_unicode_ci AND F.PRCS_STTS_CD IN ('TEMP_ACTN','CONFIRMED','COMPLETED'))
    ) q
    LEFT JOIN web_ui_stng_info C ON C.UI_STNG_CD='DASHBOARD_CRITICAL_GRADES' AND C.USE_YN='Y'
    LEFT JOIN web_ui_stng_info W ON W.UI_STNG_CD='DASHBOARD_CAUTION_GRADES' AND W.USE_YN='Y'
    LEFT JOIN web_ui_stng_info N ON N.UI_STNG_CD='DASHBOARD_NORMAL_GRADES' AND N.USE_YN='Y'

    WHERE EXISTS (SELECT 1 FROM com_device_info E WHERE E.ems_id=q.ems_id AND E.device_id=q.device_id AND E.use_yn='Y')
      AND NOT EXISTS (SELECT 1 FROM vw_tnms_fault_exception_rule R WHERE R.ems_id=q.ems_id AND R.device_id=q.device_id AND (R.source_cd IS NULL OR (R.source_cd=q.source_cd AND R.event_type=q.event_type)))
    GROUP BY q.ems_id, q.device_id ;


SELECT COUNT(*) AS visible_fault_devices FROM vw_tnms_active_fault_summary;
