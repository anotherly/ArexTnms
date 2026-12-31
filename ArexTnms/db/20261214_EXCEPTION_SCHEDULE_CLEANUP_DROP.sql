-- v5: only remove the two retired schedule tables. Requires v3 DB patch.
-- Stop Tomcat; back up these two tables first; run as DB administrator.
-- Apply to the selected TNMS schema. Do not run with --force.
-- Current exception groups, equipment links, types, views and raw/com data are unchanged.
-- MariaDB anonymous compound statement; execute via mariadb client.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
DELIMITER //
BEGIN NOT ATOMIC
  IF DATABASE() IS NULL OR DATABASE() IN ('mysql','information_schema','performance_schema','sys') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Select the TNMS database before running cleanup.';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME IN ('web_dsblty_excp_group_info','web_dsblty_excp_group_eqpmnt_rel','web_dsblty_excp_group_type_rel')) <> 3
     OR NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='web_dsblty_excp_group_info' AND COLUMN_NAME='EXCP_TYPE_CD')
     OR (SELECT COUNT(*) FROM information_schema.VIEWS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('vw_tnms_fault_exception_rule','vw_tnms_active_fault_summary','vw_tnms_device_status')) <> 3 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Current v3 exception schema/views not found. Do not drop legacy tables.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(VIEW_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(VIEW_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR VIEW_DEFINITION IS NULL))
     OR EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(ROUTINE_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(ROUTINE_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR ROUTINE_DEFINITION IS NULL))
     OR EXISTS (SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(ACTION_STATEMENT,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(ACTION_STATEMENT,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR ACTION_STATEMENT IS NULL OR EVENT_OBJECT_TABLE IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel')))
     OR EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(EVENT_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(EVENT_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR EVENT_DEFINITION IS NULL))
     OR EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel')
  AND NOT (TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel'))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Legacy dependency or invisible definition detected. Run the read-only check; no tables dropped.';
  END IF;
  -- Child first, then parent. Never disable foreign key checks.
  DROP TABLE IF EXISTS `web_dsblty_excp_schdl_grd_rel`;
  DROP TABLE IF EXISTS `web_dsblty_excp_schdl_info`;
END//
DELIMITER ;
SELECT TABLE_NAME FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel');
-- Expected: zero rows.
