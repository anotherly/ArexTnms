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
