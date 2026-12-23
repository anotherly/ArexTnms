-- V9: WEB status presentation settings only. No RAW / trigger / device / fault history changes.
-- Run in the intended TNMS database after backup, before deploying the V9 web files.
-- Existing CD_SYST_002 color is retained; if it was deleted, restore original local dump default.
SET NAMES utf8mb4;
START TRANSACTION;

INSERT INTO com_cd_info (COM_CD_GROUP_ID,COM_CD,COM_CD_NM,COM_CD_EXPLN,COM_CD_SEQ,COM_CD_USE_YN)
VALUES ('CD_SYST','CD_SYST_002','주의','',2,'Y'),
       ('CD_SYST','CD_SYST_004','통신단절','최근 상태 미수집 또는 연결 상태 확인 불가',4,'Y')
ON DUPLICATE KEY UPDATE COM_CD_NM=VALUES(COM_CD_NM),COM_CD_USE_YN='Y';
INSERT IGNORE INTO web_cd_color_info (COM_CD_GROUP_ID,COM_CD,COLOR_HEX)
VALUES ('CD_SYST','CD_SYST_002','#DB8B00'),('CD_SYST','CD_SYST_004','#A1A1A1');

-- Preserve the existing user-configured order of the three remaining ranks.
UPDATE web_ui_stng_info
SET UI_STNG_VL=TRIM(BOTH ',' FROM REPLACE(REPLACE(CONCAT(',',REPLACE(UI_STNG_VL,' ',''),','),',UNKNOWN,',','),',OFFLINE,',','))
WHERE UI_STNG_CD='STATION_STATUS_PRIORITY';

-- UNKNOWN is a legacy virtual source grade, always saved under CAUTION.
UPDATE web_ui_stng_info SET UI_STNG_VL=TRIM(BOTH ',' FROM REPLACE(CONCAT(',',REPLACE(UI_STNG_VL,' ',''),','),',UNKNOWN,',','))
WHERE UI_STNG_CD IN ('DASHBOARD_CRITICAL_GRADES','DASHBOARD_NORMAL_GRADES');
UPDATE web_ui_stng_info SET UI_STNG_VL=CONCAT_WS(',',NULLIF(TRIM(BOTH ',' FROM REPLACE(CONCAT(',',REPLACE(UI_STNG_VL,' ',''),','),',UNKNOWN,',',')),''),'UNKNOWN')
WHERE UI_STNG_CD='DASHBOARD_CAUTION_GRADES';
COMMIT;

-- Read-only check
SELECT COM_CD,COM_CD_NM,COM_CD_USE_YN FROM com_cd_info WHERE COM_CD_GROUP_ID='CD_SYST' ORDER BY COM_CD_SEQ;
SELECT UI_STNG_CD,UI_STNG_VL FROM web_ui_stng_info
WHERE UI_STNG_CD IN ('STATION_STATUS_PRIORITY','DASHBOARD_CRITICAL_GRADES','DASHBOARD_CAUTION_GRADES','DASHBOARD_NORMAL_GRADES','DASHBOARD_OFFLINE_MIN');
