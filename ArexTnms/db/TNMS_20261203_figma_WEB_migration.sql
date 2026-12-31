-- Apply to the active TNMS schema before deploying this patch. No RAW/COM change.
-- No automatic classification or inferred connections; all metadata is entered by operators.
CREATE TABLE IF NOT EXISTS web_pids_device_info (
 EMS_ID INT NOT NULL, DEVICE_ID VARCHAR(50) NOT NULL,
 AREA_CD VARCHAR(16) DEFAULT NULL COMMENT 'PLATFORM / LOBBY / NULL (미분류)',
 DEVICE_NO VARCHAR(50) DEFAULT NULL COMMENT '운영자 입력 장비번호(선택)',
 REG_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, REG_ID VARCHAR(20) DEFAULT NULL,
 MOD_DT DATETIME DEFAULT NULL, MOD_ID VARCHAR(20) DEFAULT NULL,
 PRIMARY KEY (EMS_ID,DEVICE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='웹 행선안내 장비 부가정보';
CREATE TABLE IF NOT EXISTS web_pids_lse_link (
 EMS_ID INT NOT NULL, DEVICE_ID VARCHAR(50) NOT NULL, LSE_DEVICE_ID VARCHAR(50) NOT NULL,
 PRIMARY KEY (EMS_ID,DEVICE_ID,LSE_DEVICE_ID), KEY IX_PIDS_LSE (EMS_ID,LSE_DEVICE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='웹 등록 표시장치-LSE 관계';
-- No FK to com_device_info: gateway-owned deletes must not be blocked. WEB deletes clean associated metadata.


-- 기존 DB 선택 후 실행. 기존 임계치 이벤트 활성/비활성 상태는 변경하지 않음.
-- 컬럼 신규값은 기존 발생 횟수로 초기화. 재실행시 기존 복구 설정 보존.
ALTER TABLE web_thrshld_info ADD COLUMN IF NOT EXISTS RECOVERY_NOCS INT UNSIGNED NULL COMMENT '연속 복구 확인 횟수' AFTER CONTN_NOCS;
UPDATE web_thrshld_info SET RECOVERY_NOCS=CONTN_NOCS WHERE RECOVERY_NOCS IS NULL;
ALTER TABLE web_thrshld_info MODIFY RECOVERY_NOCS INT UNSIGNED NOT NULL DEFAULT 3 COMMENT '연속 복구 확인 횟수';
CREATE TABLE IF NOT EXISTS web_user_ntcn_hide_info (
 USER_ID VARCHAR(20) NOT NULL, NTCN_ID VARCHAR(160) NOT NULL, HIDE_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(USER_ID,NTCN_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 임계치 이벤트가 실행 중이면 유지보수 시간에 수행. 이 스크립트는 이벤트 설정을 바꾸지 않음.
DROP PROCEDURE IF EXISTS sp_tnms_web_eval_performance_threshold;
DELIMITER //
CREATE PROCEDURE `sp_tnms_web_eval_performance_threshold`()
BEGIN
 DECLARE finished INT DEFAULT 0;
 DECLARE lock_ok INT DEFAULT 0;
 DECLARE v_profile BIGINT UNSIGNED;
 DECLARE v_need INT;
 DECLARE v_recovery INT;
 DECLARE v_info DECIMAL(8,2);
 DECLARE v_warning DECIMAL(8,2);
 DECLARE v_low DECIMAL(8,2);
 DECLARE v_high DECIMAL(8,2);
 DECLARE v_emergency DECIMAL(8,2);
 DECLARE v_metric VARCHAR(20);
 DECLARE v_seq BIGINT UNSIGNED;
 DECLARE v_ems INT;
 DECLARE v_device VARCHAR(50);
 DECLARE v_dt DATETIME;
 DECLARE v_value DECIMAL(8,2);
 DECLARE v_grade INT;
 DECLARE v_candidate INT;
 DECLARE v_count INT;
 DECLARE v_active INT;
 DECLARE v_active_event BIGINT UNSIGNED;
 DECLARE v_new_event BIGINT UNSIGNED;
 DECLARE cur CURSOR FOR
   SELECT T.THRSHLD_SN,T.CONTN_NOCS,T.RECOVERY_NOCS,T.INFO_VL,T.WARNING_VL,T.LOW_VL,
          T.HIGH_VL,T.EMERGENCY_VL,T.PERF_IDCT_CD,
          R.usage_seq,R.ems_id,R.device_id,R.reg_dt,
          CASE T.PERF_IDCT_CD WHEN 'CPU_USGRT' THEN R.cpu_usage ELSE R.memory_usage END
    FROM raw_usage_log R
    JOIN web_thrshld_info T ON T.USE_YN='Y'
      AND T.PERF_IDCT_CD IN ('CPU_USGRT','MMRY_USGRT')
      AND (T.LINK_SYS_CD IS NULL OR T.LINK_SYS_CD='' OR T.LINK_SYS_CD =
          (SELECT SM.link_sys_cd FROM vw_tnms_system_map SM WHERE SM.ems_id=R.ems_id))
      AND NOT EXISTS (
        SELECT 1 FROM web_thrshld_info Earlier
        WHERE Earlier.USE_YN='Y' AND Earlier.PERF_IDCT_CD=T.PERF_IDCT_CD
          AND COALESCE(Earlier.LINK_SYS_CD,'')=COALESCE(T.LINK_SYS_CD,'')
          AND Earlier.THRSHLD_SN < T.THRSHLD_SN)
      AND NOT (COALESCE(T.LINK_SYS_CD,'')='' AND EXISTS (
        SELECT 1 FROM web_thrshld_info T_SPEC
        WHERE T_SPEC.USE_YN='Y' AND T_SPEC.PERF_IDCT_CD=T.PERF_IDCT_CD
          AND T_SPEC.LINK_SYS_CD=(SELECT SM.link_sys_cd FROM vw_tnms_system_map SM WHERE SM.ems_id=R.ems_id)))
    LEFT JOIN web_perf_thrshld_eval_state S
      ON S.THRSHLD_SN=T.THRSHLD_SN AND S.EMS_ID=R.ems_id AND S.DEVICE_ID=R.device_id
    WHERE R.reg_dt >= NOW() - INTERVAL 10 MINUTE
      AND R.usage_seq > COALESCE(S.LAST_USAGE_SEQ,0)
      AND CASE T.PERF_IDCT_CD WHEN 'CPU_USGRT' THEN R.cpu_usage ELSE R.memory_usage END IS NOT NULL
    ORDER BY R.usage_seq, T.THRSHLD_SN LIMIT 2000;
 DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished=1;
 DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN DO RELEASE_LOCK('tnms_web_threshold_evaluator'); RESIGNAL; END;
 SELECT GET_LOCK('tnms_web_threshold_evaluator',0) INTO lock_ok;
 IF lock_ok=1 THEN
 OPEN cur;
 read_loop: LOOP
  FETCH cur INTO v_profile,v_need,v_recovery,v_info,v_warning,v_low,v_high,v_emergency,
                 v_metric,v_seq,v_ems,v_device,v_dt,v_value;
  IF finished=1 THEN LEAVE read_loop; END IF;
  SET v_grade=CASE
    WHEN v_value>=v_emergency THEN 1 WHEN v_value>=v_high THEN 2
    WHEN v_value>=v_low THEN 3 WHEN v_value>=v_warning THEN 4
    WHEN v_value>=v_info THEN 5 ELSE 0 END;
  INSERT IGNORE INTO web_perf_thrshld_eval_state
   (THRSHLD_SN,EMS_ID,DEVICE_ID,LAST_USAGE_SEQ,CANDIDATE_GRADE,CANDIDATE_COUNT,ACTIVE_GRADE,MOD_DT)
   VALUES(v_profile,v_ems,v_device,0,0,0,0,NOW());
  SELECT CANDIDATE_GRADE,CANDIDATE_COUNT,ACTIVE_GRADE,ACTIVE_EVENT_SN
    INTO v_candidate,v_count,v_active,v_active_event
    FROM web_perf_thrshld_eval_state
    WHERE THRSHLD_SN=v_profile AND EMS_ID=v_ems AND DEVICE_ID=v_device FOR UPDATE;
  IF v_candidate=v_grade THEN SET v_count=v_count+1;
  ELSE SET v_candidate=v_grade; SET v_count=1; END IF;
  SET v_new_event=v_active_event;
  IF v_active<>v_grade AND v_count >= CASE WHEN v_active<>0 AND (v_grade=0 OR v_grade>v_active) THEN v_recovery ELSE v_need END THEN
    IF v_active_event IS NOT NULL THEN
      UPDATE web_perf_thrshld_event
         SET EVENT_YN=0,EVENT_EDT=v_dt,LAST_VALUE=v_value
       WHERE PERF_EVENT_SN=v_active_event AND EVENT_YN=1;
    END IF;
    SET v_new_event=NULL;
    IF v_grade<>0 THEN
      INSERT INTO web_perf_thrshld_event
        (THRSHLD_SN,EMS_ID,DEVICE_ID,PERF_IDCT_CD,EVENT_GRADE,EVENT_YN,EVENT_DT,LAST_VALUE)
      VALUES(v_profile,v_ems,v_device,v_metric,v_grade,1,v_dt,v_value);
      SET v_new_event=LAST_INSERT_ID();
    END IF;
    SET v_active=v_grade;
  END IF;
  UPDATE web_perf_thrshld_eval_state
    SET LAST_USAGE_SEQ=v_seq,CANDIDATE_GRADE=v_candidate,CANDIDATE_COUNT=v_count,
        ACTIVE_GRADE=v_active,ACTIVE_EVENT_SN=v_new_event,LAST_VALUE=v_value,MOD_DT=NOW()
  WHERE THRSHLD_SN=v_profile AND EMS_ID=v_ems AND DEVICE_ID=v_device;
 END LOOP;
 CLOSE cur;
 DO RELEASE_LOCK('tnms_web_threshold_evaluator');
 END IF;
END//

DELIMITER ;

-- 수동 등록 설비 부가정보: 원천 장비구분과 실제 상태를 변경하지 않음
CREATE TABLE IF NOT EXISTS web_facility_device_meta (
 EMS_ID INT NOT NULL, DEVICE_ID VARCHAR(50) NOT NULL,
 LOCATION_KIND VARCHAR(10) NULL, TRACK_SECTION VARCHAR(200) NULL, ACCESS_ZONE VARCHAR(200) NULL,
 PBX_KIND VARCHAR(10) NULL, PIDS_CCTV_LINK VARCHAR(200) NULL, PIDS_CLOCK_LINK VARCHAR(200) NULL,
 PIDS_FIRE_LINK VARCHAR(200) NULL, PIDS_TRAIN_LINK VARCHAR(200) NULL,
 MOD_ID VARCHAR(20) NULL, MOD_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(EMS_ID,DEVICE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
