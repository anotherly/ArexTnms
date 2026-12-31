package kr.co.TRSolution.tnms.monitoring.service;

import java.util.List;
import java.util.Map;

import kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO;
import kr.co.TRSolution.tnms.monitoring.vo.StationStatusVO;

public interface MonitoringService {
    Map<String, Object> selectDashboard();
    Map<String, Object> selectFacility(EquipmentVO searchVO);
    List<StationStatusVO> selectStationSummary(EquipmentVO searchVO);
    List<EquipmentVO> selectStationSystemSummary(String stnCd);
    EquipmentVO selectEquipment(Long eqpmntSn);
    EquipmentVO selectFacilityEquipment(int emsId, String deviceId);
    Long saveEquipment(EquipmentVO equipmentVO, String actorId);
    /** 전송설비 장비설정 조회. @param emsId EMS ID @param deviceId 장비 ID @return 비밀정보 제외한 설정 */
    Map<String,Object> selectTransmissionSettings(int emsId, String deviceId);
    void deleteEquipmentByKey(int emsId, String deviceId, String actorId);
    void deleteEquipment(Long eqpmntSn, String actorId);
}
