-- V6: v3/v4/v5 applied. Select target schema first. STOP gateway writers and Tomcat.
-- Run once, stop on first error (do NOT use --force). DDL commits independently.
-- No raw/com DDL/DML, no changes to existing GW triggers. Seed is a latest-state snapshot, not reconstructed history.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
DELIMITER $$
CREATE PROCEDURE web_v6_check_install_once()
BEGIN
  IF DATABASE() IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Select target database'; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='web_dsblty_info') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='V6 history table already exists; do not reseed';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND ACTION_TIMING='AFTER' AND EVENT_MANIPULATION='INSERT' AND ((TRIGGER_NAME='trg_raw_event_log_after_insert' AND EVENT_OBJECT_TABLE='raw_event_log') OR (TRIGGER_NAME='trg_raw_action_log_after_insert' AND EVENT_OBJECT_TABLE='raw_action_log')))<>2 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Expected gateway triggers missing; inspect live definitions';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME IN ('trg_web_raw_event_log_after_insert','trg_web_raw_action_log_after_insert')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='WEB triggers already exist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='vw_tnms_fault_exception_rule') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Apply V3 exception views first';
  END IF;
  IF EXISTS (SELECT 1 FROM raw_event_action GROUP BY ems_id,device_id,event_loc,event_type HAVING COUNT(*)>1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Duplicate GW identities; resolve with gateway owner first';
  END IF;
END$$
DELIMITER ;
CALL web_v6_check_install_once();
DROP PROCEDURE web_v6_check_install_once;

CREATE TABLE web_dsblty_info (
  DSBLTY_SN BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'WEB 장애 발생 일련번호',
  GW_EVENT_SEQ BIGINT UNSIGNED NOT NULL COMMENT '게이트웨이 최신 상태 일련번호(재사용 가능)',
  EMS_ID INT NOT NULL,
  DEVICE_ID VARCHAR(50) NOT NULL,
  EVENT_LOC VARCHAR(20) NOT NULL,
  EVENT_TYPE VARCHAR(20) NOT NULL,
  FIRST_EVENT_GRADE CHAR(1) NOT NULL COMMENT '최초 수신 등급(이관 건은 최신 보존 등급)',
  EVENT_GRADE CHAR(1) NOT NULL COMMENT '마지막 발생 등급; 해제 시에도 보존',
  EVENT_YN TINYINT NOT NULL COMMENT '1:발생, 0:해제',
  EVENT_DT DATETIME NOT NULL COMMENT '최초 발생일시(이관 건은 최신 상태 시각)',
  EVENT_EDT DATETIME NULL COMMENT '해제일시',
  EVENT_MSG TEXT NOT NULL,
  LAST_EVENT_DT DATETIME NOT NULL COMMENT '최종 처리된 이벤트 시각',
  FIRST_EVENT_SEQ BIGINT UNSIGNED NULL COMMENT '최초 raw_event_log PK',
  LAST_EVENT_SEQ BIGINT UNSIGNED NULL COMMENT '최종 발생 raw_event_log PK',
  CLEAR_EVENT_SEQ BIGINT UNSIGNED NULL COMMENT '해제 raw_event_log PK',
  ACTION_SEQ BIGINT UNSIGNED NULL COMMENT '최종 연결 raw_action_log PK',
  ACTION_DT DATETIME NULL COMMENT '게이트웨이 조치일시(해제일시와 별도)',
  EVENT_SYMPTOM TEXT NULL,
  EVENT_CAUSE TEXT NULL,
  ACTION_TEXT TEXT NULL,
  ACTION_PLAN TEXT NULL,
  ACTION_HANDLER VARCHAR(20) NULL,
  LEGACY_YN CHAR(1) NOT NULL DEFAULT 'N' COMMENT 'Y:전환 시점 최신 상태 스냅샷, 기존 GW-A 키 유지',
  REG_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  MDFCN_DT DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ACTIVE_GW_EVENT_SEQ BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN EVENT_YN=1 THEN GW_EVENT_SEQ ELSE NULL END) PERSISTENT,
  LEGACY_GW_EVENT_SEQ BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN LEGACY_YN='Y' THEN GW_EVENT_SEQ ELSE NULL END) PERSISTENT,
  PRIMARY KEY (DSBLTY_SN),
  UNIQUE KEY UX_WEB_FAULT_ACTIVE (ACTIVE_GW_EVENT_SEQ),
  UNIQUE KEY UX_WEB_FAULT_LEGACY (LEGACY_GW_EVENT_SEQ),
  KEY IX_WEB_FAULT_GW_HISTORY (GW_EVENT_SEQ,EVENT_DT,DSBLTY_SN),
  KEY IX_WEB_FAULT_DT (EVENT_DT),
  KEY IX_WEB_FAULT_EMS_DT (EMS_ID,EVENT_DT),
  KEY IX_WEB_FAULT_DEVICE_DT (EMS_ID,DEVICE_ID,EVENT_DT),
  KEY IX_WEB_FAULT_ACTIVE_DT (EVENT_YN,EVENT_DT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='WEB 장애 발생 단위 이력';

-- Preserve old GW-A process/read/action keys on this ONE snapshot only.
-- Original first occurrence is not recoverable from this table. Do not claim these are reconstructed episodes.
INSERT INTO web_dsblty_info (GW_EVENT_SEQ,EMS_ID,DEVICE_ID,EVENT_LOC,EVENT_TYPE,FIRST_EVENT_GRADE,EVENT_GRADE,
 EVENT_YN,EVENT_DT,EVENT_EDT,EVENT_MSG,LAST_EVENT_DT,ACTION_DT,EVENT_SYMPTOM,EVENT_CAUSE,ACTION_TEXT,ACTION_PLAN,ACTION_HANDLER,LEGACY_YN)
SELECT A.event_seq,A.ems_id,A.device_id,A.event_loc,A.event_type,A.event_grade,A.event_grade,
 A.event_yn,A.event_dt,CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_dt END,A.event_msg,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_dt ELSE A.event_dt END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_dt END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.event_symptom END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.event_cause END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_text END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_plan END,
 CASE WHEN A.event_yn=0 AND A.action_dt>=A.event_dt THEN A.action_handler END,'Y'
FROM raw_event_action A WHERE A.event_grade IN ('1','2','3','4','5') AND A.event_yn IN (0,1);

DELIMITER $$
-- FOLLOWS: the original GW trigger has already maintained raw_event_action in this same transaction.
-- Only NEW and the small latest-state table are read; no historical RAW scan.
CREATE TRIGGER trg_web_raw_event_log_after_insert AFTER INSERT ON raw_event_log
FOR EACH ROW FOLLOWS trg_raw_event_log_after_insert
BEGIN
  DECLARE v_gw BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_end DATETIME DEFAULT NULL;
  DECLARE v_clear DATETIME DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id=NULL;
  SELECT event_seq INTO v_gw FROM raw_event_action
    WHERE ems_id=NEW.ems_id AND device_id=NEW.device_id AND event_loc=NEW.event_loc AND event_type=NEW.event_type
    ORDER BY event_seq DESC LIMIT 1 FOR UPDATE;
  IF v_gw IS NOT NULL AND NOT EXISTS (SELECT 1 FROM web_dsblty_info H WHERE H.ACTIVE_GW_EVENT_SEQ=v_gw AND NOT (H.EMS_ID=NEW.ems_id AND H.DEVICE_ID=CONVERT(NEW.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_LOC=CONVERT(NEW.event_loc USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_TYPE=CONVERT(NEW.event_type USING utf8mb4) COLLATE utf8mb4_unicode_ci)) THEN
    SELECT DSBLTY_SN INTO v_id FROM web_dsblty_info
      WHERE ACTIVE_GW_EVENT_SEQ=v_gw FOR UPDATE;
    IF NEW.event_yn=1 AND NEW.event_grade IN ('1','2','3','4','5') THEN
      IF v_id IS NOT NULL THEN
        -- Repeat: preserve first time, first grade and WEB key. Ignore older timestamps.
        UPDATE web_dsblty_info SET EVENT_GRADE=NEW.event_grade,EVENT_MSG=NEW.event_msg,
          LAST_EVENT_DT=NEW.event_dt,LAST_EVENT_SEQ=NEW.event_seq
        WHERE DSBLTY_SN=v_id AND NEW.event_dt>=LAST_EVENT_DT;
      ELSE
        -- Reject events older than the most recent known recovery; equal timestamps use receipt order.
        SELECT COALESCE(EVENT_EDT,LAST_EVENT_DT) INTO v_end FROM web_dsblty_info H
          WHERE GW_EVENT_SEQ=v_gw AND EVENT_YN=0 AND H.EMS_ID=NEW.ems_id AND H.DEVICE_ID=CONVERT(NEW.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_LOC=CONVERT(NEW.event_loc USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_TYPE=CONVERT(NEW.event_type USING utf8mb4) COLLATE utf8mb4_unicode_ci
          ORDER BY EVENT_DT DESC,DSBLTY_SN DESC LIMIT 1 FOR UPDATE;
        IF v_end IS NULL OR NEW.event_dt>=v_end THEN
          INSERT INTO web_dsblty_info (GW_EVENT_SEQ,EMS_ID,DEVICE_ID,EVENT_LOC,EVENT_TYPE,FIRST_EVENT_GRADE,
            EVENT_GRADE,EVENT_YN,EVENT_DT,EVENT_MSG,LAST_EVENT_DT,FIRST_EVENT_SEQ,LAST_EVENT_SEQ)
          VALUES (v_gw,NEW.ems_id,NEW.device_id,NEW.event_loc,NEW.event_type,NEW.event_grade,
            NEW.event_grade,1,NEW.event_dt,NEW.event_msg,NEW.event_dt,NEW.event_seq,NEW.event_seq);
        END IF;
      END IF;
    ELSEIF NEW.event_yn=0 OR NEW.event_grade='0' THEN
      SET v_clear=COALESCE(NEW.event_edt,NEW.event_dt);
      IF v_id IS NOT NULL THEN
        UPDATE web_dsblty_info SET EVENT_YN=0,EVENT_EDT=v_clear,LAST_EVENT_DT=v_clear,CLEAR_EVENT_SEQ=NEW.event_seq
        WHERE DSBLTY_SN=v_id AND v_clear>=EVENT_DT AND v_clear>=LAST_EVENT_DT;
      END IF;
    END IF;
  END IF;
END$$

-- Existing gateway semantics: raw_action_log closes its latest state. WEB binds the action by timestamp.
CREATE TRIGGER trg_web_raw_action_log_after_insert AFTER INSERT ON raw_action_log
FOR EACH ROW FOLLOWS trg_raw_action_log_after_insert
BEGIN
  DECLARE v_gw BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id=NULL;
  SELECT event_seq INTO v_gw FROM raw_event_action
    WHERE ems_id=NEW.ems_id AND device_id=NEW.device_id AND event_loc=NEW.event_loc AND event_type=NEW.event_type
    ORDER BY event_seq DESC LIMIT 1 FOR UPDATE;
  IF v_gw IS NOT NULL THEN
    -- Latest occurrence at action time; a late action must not close a newer occurrence.
    SELECT DSBLTY_SN INTO v_id FROM web_dsblty_info H
      WHERE GW_EVENT_SEQ=v_gw AND EVENT_DT<=NEW.action_dt AND H.EMS_ID=NEW.ems_id AND H.DEVICE_ID=CONVERT(NEW.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_LOC=CONVERT(NEW.event_loc USING utf8mb4) COLLATE utf8mb4_unicode_ci
       AND H.EVENT_TYPE=CONVERT(NEW.event_type USING utf8mb4) COLLATE utf8mb4_unicode_ci
      ORDER BY EVENT_DT DESC,DSBLTY_SN DESC LIMIT 1 FOR UPDATE;
    IF v_id IS NOT NULL THEN
      -- Keep only the most recent gateway action snapshot per occurrence; operator actions are separate.
      UPDATE web_dsblty_info SET
        EVENT_EDT=CASE WHEN EVENT_YN=1 THEN NEW.action_dt ELSE COALESCE(EVENT_EDT,NEW.action_dt) END,
        LAST_EVENT_DT=CASE WHEN EVENT_YN=1 THEN NEW.action_dt ELSE LAST_EVENT_DT END,
        EVENT_YN=0,ACTION_SEQ=NEW.action_seq,ACTION_DT=NEW.action_dt,
        EVENT_SYMPTOM=NEW.event_symptom,EVENT_CAUSE=NEW.event_cause,ACTION_TEXT=NEW.action_text,
        ACTION_PLAN=NEW.action_plan,ACTION_HANDLER=NEW.action_handler
      WHERE DSBLTY_SN=v_id AND (EVENT_YN=0 OR NEW.action_dt>=LAST_EVENT_DT)
        AND (ACTION_DT IS NULL OR NEW.action_dt>=ACTION_DT);
    END IF;
  END IF;
END$$
DELIMITER ;

-- Occurrence-based source for history, detail, reports, statistics and notifications.
CREATE OR REPLACE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW vw_tnms_web_fault_history_effective AS
SELECT H.DSBLTY_SN AS event_seq,H.EVENT_LOC AS event_loc,H.EVENT_TYPE AS event_type,H.EVENT_YN AS event_yn,
 DATE(H.EVENT_DT) AS event_day,H.EVENT_DT AS event_dt,H.EVENT_MSG AS event_msg,H.ACTION_DT AS action_dt,
 H.EVENT_SYMPTOM AS event_symptom,H.EVENT_CAUSE AS event_cause,H.ACTION_TEXT AS action_text,H.ACTION_PLAN AS action_plan,H.ACTION_HANDLER AS action_handler,
 H.EMS_ID AS ems_id,H.DEVICE_ID AS device_id,H.REG_DT AS reg_dt,H.MDFCN_DT AS mod_dt,
 H.EVENT_GRADE AS original_event_grade,
 COALESCE(CAST(F.OVERRIDE_EVENT_GRADE AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci,H.EVENT_GRADE) AS event_grade,
 H.DSBLTY_SN AS history_seq,H.GW_EVENT_SEQ AS gw_event_seq,H.LEGACY_YN AS legacy_yn,H.EVENT_EDT AS event_edt,H.ACTION_SEQ AS action_seq,
 (CASE WHEN H.LEGACY_YN='Y' THEN CONCAT('GW-A-',H.GW_EVENT_SEQ) ELSE CONCAT('WEB-D-',H.DSBLTY_SN) END) COLLATE utf8mb4_unicode_ci AS fault_key,
 H.LEGACY_GW_EVENT_SEQ AS legacy_gw_event_seq
FROM web_dsblty_info H LEFT JOIN web_fault_process_info F
 ON F.FAULT_KEY=(CASE WHEN H.LEGACY_YN='Y' THEN CONCAT('GW-A-',H.GW_EVENT_SEQ) ELSE CONCAT('WEB-D-',H.DSBLTY_SN) END) COLLATE utf8mb4_unicode_ci
 AND F.OVERRIDE_EVENT_GRADE BETWEEN 1 AND 5;

-- Latest state source: keep existing GW table as driver; one indexed active episode lookup only.
-- Unlinked active GW state still shows on dashboard (raw grade); never inherits a stale legacy override.
CREATE OR REPLACE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW vw_tnms_gateway_fault_effective AS
SELECT A.event_seq,A.event_loc,A.event_type,A.event_yn,
 DATE(COALESCE(H.EVENT_DT,A.event_dt)) AS event_day,COALESCE(H.EVENT_DT,A.event_dt) AS event_dt,A.event_msg,
 H.ACTION_DT AS action_dt,A.event_symptom,A.event_cause,A.action_text,A.action_plan,A.action_handler,
 A.ems_id,A.device_id,A.reg_dt,A.mod_dt,A.event_grade AS original_event_grade,
 COALESCE(CAST(F.OVERRIDE_EVENT_GRADE AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci,A.event_grade) AS event_grade,
 H.DSBLTY_SN AS history_seq,A.event_seq AS gw_event_seq,H.LEGACY_YN AS legacy_yn,H.EVENT_EDT AS event_edt,H.ACTION_SEQ AS action_seq,
 (CASE WHEN H.DSBLTY_SN IS NULL THEN CONCAT('UNLINKED-',A.event_seq) WHEN H.LEGACY_YN='Y' THEN CONCAT('GW-A-',H.GW_EVENT_SEQ) ELSE CONCAT('WEB-D-',H.DSBLTY_SN) END) COLLATE utf8mb4_unicode_ci AS fault_key
FROM raw_event_action A
LEFT JOIN web_dsblty_info H ON H.ACTIVE_GW_EVENT_SEQ=A.event_seq AND A.event_yn=1 AND A.event_grade IN ('1','2','3','4','5')
 AND H.EMS_ID=A.ems_id AND H.DEVICE_ID=CONVERT(A.device_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
 AND H.EVENT_LOC=CONVERT(A.event_loc USING utf8mb4) COLLATE utf8mb4_unicode_ci AND H.EVENT_TYPE=CONVERT(A.event_type USING utf8mb4) COLLATE utf8mb4_unicode_ci
LEFT JOIN web_fault_process_info F ON F.FAULT_KEY=(CASE WHEN H.LEGACY_YN='Y' THEN CONCAT('GW-A-',H.GW_EVENT_SEQ) ELSE CONCAT('WEB-D-',H.DSBLTY_SN) END) COLLATE utf8mb4_unicode_ci
 AND F.OVERRIDE_EVENT_GRADE BETWEEN 1 AND 5;
-- Existing V3 active summary, status, live device views inherit the current-state source unchanged.
