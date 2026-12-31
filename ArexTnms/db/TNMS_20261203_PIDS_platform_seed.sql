-- 실행 전 HeidiSQL에서 대상 TNMS DB를 선택하십시오.
-- 기존 TDI 표시장치 중 미분류만 승강장으로 초기 등록합니다.
-- 장비번호/LSE/기존 승강장·대합실 분류는 변경하지 않습니다.
-- RAW/COM 데이터 변경 없음. 직전 누적 WEB migration 적용 상태 필요.
START TRANSACTION;
INSERT INTO web_pids_device_info (EMS_ID, DEVICE_ID, AREA_CD)
SELECT D.ems_id, D.device_id, 'PLATFORM'
  FROM com_device_info D
 WHERE D.device_type = 'TDI'
   AND EXISTS (SELECT 1 FROM vw_tnms_system_map S
                WHERE S.ems_id = D.ems_id AND S.link_sys_cd = 'EMS_PIDS')
   AND NOT EXISTS (SELECT 1 FROM web_pids_device_info M
                    WHERE M.EMS_ID = D.ems_id AND M.DEVICE_ID = D.device_id);
UPDATE web_pids_device_info M
  JOIN com_device_info D ON D.ems_id = M.EMS_ID AND D.device_id = M.DEVICE_ID
   SET M.AREA_CD = 'PLATFORM', M.MOD_DT = NOW()
 WHERE D.device_type = 'TDI'
   AND (M.AREA_CD IS NULL OR M.AREA_CD = '')
   AND EXISTS (SELECT 1 FROM vw_tnms_system_map S
                WHERE S.ems_id = D.ems_id AND S.link_sys_cd = 'EMS_PIDS');
COMMIT;
SELECT M.AREA_CD, COUNT(*) AS device_cnt
 FROM web_pids_device_info M
 JOIN com_device_info D ON D.ems_id = M.EMS_ID AND D.device_id = M.DEVICE_ID
 WHERE D.device_type='TDI'
   AND EXISTS (SELECT 1 FROM vw_tnms_system_map S
                WHERE S.ems_id=D.ems_id AND S.link_sys_cd='EMS_PIDS')
 GROUP BY M.AREA_CD;
