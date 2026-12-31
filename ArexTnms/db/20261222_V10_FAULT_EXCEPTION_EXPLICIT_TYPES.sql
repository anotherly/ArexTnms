-- AREX TNMS V10: FAULT group with zero registered types excludes nothing.
-- Run in the selected TNMS database, after saving SHOW CREATE VIEW output.
-- This changes only the view below. No table, group, raw or historical data is modified.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Before applying: review groups previously treated as all-fault exceptions.
SELECT G.EXCP_GROUP_SN, G.EXCP_GROUP_NM, G.USE_YN,
       COUNT(M.DEVICE_ID) AS member_count
FROM web_dsblty_excp_group_info G
LEFT JOIN web_dsblty_excp_group_eqpmnt_rel M ON M.EXCP_GROUP_SN=G.EXCP_GROUP_SN
WHERE G.EXCP_TYPE_CD='FAULT' AND G.USE_YN='Y'
  AND NOT EXISTS (
      SELECT 1 FROM web_dsblty_excp_group_type_rel T
      WHERE T.EXCP_GROUP_SN=G.EXCP_GROUP_SN
  )
GROUP BY G.EXCP_GROUP_SN, G.EXCP_GROUP_NM, G.USE_YN;

-- Preserve the existing view interface, collation and invoker security.
-- Only explicit rules for the same group AND EMS produce exception rows.
CREATE OR REPLACE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW vw_tnms_fault_exception_rule AS
SELECT M.EMS_ID AS ems_id, M.DEVICE_ID COLLATE utf8mb4_unicode_ci AS device_id,
       T.SOURCE_CD AS source_cd, T.EVENT_TYPE AS event_type
FROM web_dsblty_excp_group_eqpmnt_rel M
JOIN web_dsblty_excp_group_info G
  ON G.EXCP_GROUP_SN=M.EXCP_GROUP_SN AND G.USE_YN='Y' AND G.EXCP_TYPE_CD='FAULT'
JOIN web_dsblty_excp_group_type_rel T
  ON T.EXCP_GROUP_SN=G.EXCP_GROUP_SN AND T.EMS_ID=M.EMS_ID;

-- After applying: wildcard rules must be zero.
SELECT COUNT(*) AS wildcard_rule_count
FROM vw_tnms_fault_exception_rule
WHERE source_cd IS NULL OR event_type IS NULL;
