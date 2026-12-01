-- [수동 적용 전 검토] 2026-11-20 전송설비 PING 심각도 저장 컬럼 추가
-- 사용자 요청에 따라 com_device_info.ping_level만 추가하며 다른 com_/raw_ 객체는 변경하지 않습니다.
-- 대상 스키마 선택 후 1회 실행. 사전에 SHOW COLUMNS FROM com_device_info LIKE 'ping_level'; 로 존재 여부 확인.
ALTER TABLE com_device_info
  ADD COLUMN ping_level TINYINT NULL DEFAULT NULL
  COMMENT 'PING 심각도: 4-긴급, 3-높음, 2-낮음, 1-경고, 0-정보';
