-- v5: read-only pre/post check. Select the deployed TNMS database first.
-- Run with a DB administrator account so all object definitions are visible.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SELECT DATABASE() AS active_schema, VERSION() AS db_version;
-- Before: 5 tables (unless retired tables already dropped). After: 3 tables.
SELECT TABLE_NAME, TABLE_TYPE, TABLE_ROWS AS estimated_rows
FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND (TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel') OR TABLE_NAME IN ('web_dsblty_excp_group_info','web_dsblty_excp_group_eqpmnt_rel','web_dsblty_excp_group_type_rel'))
ORDER BY TABLE_NAME;
-- All three current views should exist.
SELECT TABLE_NAME, SECURITY_TYPE FROM information_schema.VIEWS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('vw_tnms_fault_exception_rule','vw_tnms_active_fault_summary','vw_tnms_device_status');
SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='web_dsblty_excp_group_info' AND COLUMN_NAME='EXCP_TYPE_CD';
-- Must return zero rows before running the DROP script.
SELECT 'VIEW' AS object_type, TABLE_SCHEMA AS object_schema, TABLE_NAME AS object_name
FROM information_schema.VIEWS
WHERE TABLE_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(VIEW_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(VIEW_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR VIEW_DEFINITION IS NULL)
UNION ALL
SELECT 'ROUTINE' AS object_type, ROUTINE_SCHEMA AS object_schema, ROUTINE_NAME AS object_name
FROM information_schema.ROUTINES
WHERE ROUTINE_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(ROUTINE_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(ROUTINE_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR ROUTINE_DEFINITION IS NULL)
UNION ALL
SELECT 'TRIGGER' AS object_type, TRIGGER_SCHEMA AS object_schema, TRIGGER_NAME AS object_name
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(ACTION_STATEMENT,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(ACTION_STATEMENT,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR ACTION_STATEMENT IS NULL OR EVENT_OBJECT_TABLE IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel'))
UNION ALL
SELECT 'EVENT' AS object_type, EVENT_SCHEMA AS object_schema, EVENT_NAME AS object_name
FROM information_schema.EVENTS
WHERE EVENT_SCHEMA=DATABASE() AND ((INSTR(LOWER(COALESCE(EVENT_DEFINITION,'')), 'web_dsblty_excp_schdl_info') > 0 OR INSTR(LOWER(COALESCE(EVENT_DEFINITION,'')), 'web_dsblty_excp_schdl_grd_rel') > 0) OR EVENT_DEFINITION IS NULL)
UNION ALL
SELECT 'EXTERNAL_FK' AS object_type, TABLE_SCHEMA AS object_schema, CONCAT(TABLE_NAME, '.', CONSTRAINT_NAME) AS object_name
FROM information_schema.KEY_COLUMN_USAGE
WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel')
  AND NOT (TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('web_dsblty_excp_schdl_info', 'web_dsblty_excp_schdl_grd_rel'));
