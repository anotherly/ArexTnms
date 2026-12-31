-- Apply to selected database after backup. No raw_* / com_* DDL/DML.
-- Existing groups are retained but inactive until their type is explicitly selected.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE web_dsblty_excp_group_info ADD COLUMN IF NOT EXISTS EXCP_TYPE_CD VARCHAR(10) NULL DEFAULT NULL COMMENT '제외유형(FAULT:장애유형, OFFLINE:통신단절)';

CREATE TABLE IF NOT EXISTS web_dsblty_excp_group_type_rel (
 EXCP_GROUP_SN BIGINT UNSIGNED NOT NULL,
 EMS_ID INT NOT NULL,
 SOURCE_CD VARCHAR(8) NOT NULL COMMENT 'GW / WEB',
 EVENT_TYPE VARCHAR(20) NOT NULL COMMENT 'Gateway event_type or WEB PERF_IDCT_CD',
 REG_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (EXCP_GROUP_SN, EMS_ID, SOURCE_CD, EVENT_TYPE),
 CONSTRAINT FK_EXCP_GROUP_TYPE_GROUP FOREIGN KEY (EXCP_GROUP_SN)
 REFERENCES web_dsblty_excp_group_info(EXCP_GROUP_SN) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE OR REPLACE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW vw_tnms_fault_exception_rule AS
SELECT M.EMS_ID AS ems_id, M.DEVICE_ID COLLATE utf8mb4_unicode_ci AS device_id,
 T.SOURCE_CD AS source_cd, T.EVENT_TYPE AS event_type
FROM web_dsblty_excp_group_eqpmnt_rel M
JOIN web_dsblty_excp_group_info G ON G.EXCP_GROUP_SN=M.EXCP_GROUP_SN AND G.USE_YN='Y' AND G.EXCP_TYPE_CD='FAULT'
LEFT JOIN web_dsblty_excp_group_type_rel T ON T.EXCP_GROUP_SN=G.EXCP_GROUP_SN
WHERE T.EXCP_GROUP_SN IS NULL OR T.EMS_ID=M.EMS_ID;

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
        WHERE p.EVENT_YN = 1
    ) q
    LEFT JOIN web_ui_stng_info C ON C.UI_STNG_CD='DASHBOARD_CRITICAL_GRADES' AND C.USE_YN='Y'
    LEFT JOIN web_ui_stng_info W ON W.UI_STNG_CD='DASHBOARD_CAUTION_GRADES' AND W.USE_YN='Y'
    LEFT JOIN web_ui_stng_info N ON N.UI_STNG_CD='DASHBOARD_NORMAL_GRADES' AND N.USE_YN='Y'

    WHERE 1 = 1
      AND NOT EXISTS (SELECT 1 FROM vw_tnms_fault_exception_rule R WHERE R.ems_id=q.ems_id AND R.device_id=q.device_id AND (R.source_cd IS NULL OR (R.source_cd=q.source_cd AND R.event_type=q.event_type)))
    GROUP BY q.ems_id, q.device_id ;

CREATE OR REPLACE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `vw_tnms_device_status` AS SELECT D.*, F.fault_count, F.severe_grade, F.last_event_dt,
    CASE
        WHEN F.mapped_fault_priority=2 THEN 'CRITICAL'
        WHEN F.mapped_fault_priority=1 THEN 'CAUTION'
        WHEN F.mapped_fault_priority=-1 THEN 'UNKNOWN'
        WHEN EXISTS (SELECT 1 FROM web_dsblty_excp_group_eqpmnt_rel R JOIN web_dsblty_excp_group_info G ON G.EXCP_GROUP_SN=R.EXCP_GROUP_SN AND G.USE_YN='Y' AND G.EXCP_TYPE_CD='OFFLINE' WHERE R.EMS_ID=D.ems_id AND R.DEVICE_ID COLLATE utf8mb4_unicode_ci=D.device_id) AND (D.ping_dt IS NULL OR COALESCE(D.ping_alive,0)<>1 OR TIMESTAMPDIFF(SECOND,D.ping_dt,CURRENT_TIMESTAMP()) > 60 * GREATEST(1,COALESCE((SELECT CAST(UI_STNG_VL AS UNSIGNED) FROM web_ui_stng_info WHERE UI_STNG_CD='DASHBOARD_OFFLINE_MIN' AND USE_YN='Y' LIMIT 1),5))) THEN 'NORMAL'
        WHEN D.ping_dt IS NULL OR D.ping_alive=0 THEN 'UNKNOWN'
        WHEN TIMESTAMPDIFF(SECOND,D.ping_dt,CURRENT_TIMESTAMP()) >
            60 * GREATEST(1,COALESCE((SELECT CAST(UI_STNG_VL AS UNSIGNED)
                       FROM web_ui_stng_info WHERE UI_STNG_CD='DASHBOARD_OFFLINE_MIN'
                         AND USE_YN='Y' LIMIT 1),5)) THEN 'UNKNOWN'
        WHEN D.ping_alive=-1 THEN 'OFFLINE'
        WHEN COALESCE(D.ping_alive,0)<>1 THEN 'UNKNOWN'
        ELSE 'NORMAL'
    END COLLATE utf8mb4_unicode_ci AS stts_cd,
    CASE
        WHEN F.mapped_fault_priority IN (1,2,-1) THEN CONCAT('발생 장애(등급 ',F.severe_grade,')')
        WHEN EXISTS (SELECT 1 FROM web_dsblty_excp_group_eqpmnt_rel R JOIN web_dsblty_excp_group_info G ON G.EXCP_GROUP_SN=R.EXCP_GROUP_SN AND G.USE_YN='Y' AND G.EXCP_TYPE_CD='OFFLINE' WHERE R.EMS_ID=D.ems_id AND R.DEVICE_ID COLLATE utf8mb4_unicode_ci=D.device_id) AND (D.ping_dt IS NULL OR COALESCE(D.ping_alive,0)<>1 OR TIMESTAMPDIFF(SECOND,D.ping_dt,CURRENT_TIMESTAMP()) > 60 * GREATEST(1,COALESCE((SELECT CAST(UI_STNG_VL AS UNSIGNED) FROM web_ui_stng_info WHERE UI_STNG_CD='DASHBOARD_OFFLINE_MIN' AND USE_YN='Y' LIMIT 1),5))) THEN '통신단절 예외'
        WHEN D.ping_alive=0 OR D.ping_dt IS NULL THEN 'PING 미확인'
        WHEN TIMESTAMPDIFF(SECOND,D.ping_dt,CURRENT_TIMESTAMP()) >
            60 * GREATEST(1,COALESCE((SELECT CAST(UI_STNG_VL AS UNSIGNED)
                       FROM web_ui_stng_info WHERE UI_STNG_CD='DASHBOARD_OFFLINE_MIN'
                         AND USE_YN='Y' LIMIT 1),5)) THEN 'PING 수집 지연'
        WHEN D.ping_alive=-1 THEN 'PING 실패'
        WHEN COALESCE(D.ping_alive,0)<>1 THEN 'PING 미확인'
        ELSE '정상'
    END AS stts_expln
FROM vw_tnms_device_base D
LEFT JOIN vw_tnms_active_fault_summary F ON F.ems_id=D.ems_id AND F.device_id=D.device_id ;

CREATE OR REPLACE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW `vw_tnms_gateway_device_live` AS SELECT S.ems_id, S.device_id, S.device_nm, S.device_type, S.device_ip,
       S.device_station, S.stn_cd, S.device_desc, S.device_model,
       S.server_ip, S.device_maker, S.device_check, S.test_yn,
       S.ping_alive, S.ping_dt, S.link_sys_cd,
       P.cpu_usage, P.memory_usage, P.disk_usage, P.usage_dt,
       S.fault_count, S.severe_grade, S.last_event_dt,
       P.usage_fresh_yn, S.stts_cd, S.stts_expln
  FROM vw_tnms_device_status S
  LEFT JOIN vw_tnms_device_performance P
    ON P.ems_id=S.ems_id AND P.device_id=S.device_id ;

-- Review existing groups: NULL type is not applied until explicitly classified in the UI.
SELECT G.EXCP_GROUP_SN, G.EXCP_GROUP_NM, G.EXCP_TYPE_CD, G.USE_YN, COUNT(R.DEVICE_ID) AS member_count
FROM web_dsblty_excp_group_info G LEFT JOIN web_dsblty_excp_group_eqpmnt_rel R ON R.EXCP_GROUP_SN=G.EXCP_GROUP_SN
GROUP BY G.EXCP_GROUP_SN, G.EXCP_GROUP_NM, G.EXCP_TYPE_CD, G.USE_YN;
