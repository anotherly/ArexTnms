package kr.co.TRSolution.tnms.monitoring.mapper;
import java.util.List;
import java.util.Map;
import egovframework.rte.psl.dataaccess.mapper.Mapper;
/** 기존 web_eqpmnt_info / web_gateway_device_ref 없이 원천 설비유형만 조회. */
@Mapper("monitoringMapper")
public interface MonitoringMapper {
    int insertGatewayDevice(kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO vo);
    int updateGatewayDevice(kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO vo);
    /** 장비의 SNMP 접속정보 조회(서버 내부에서만 비밀번호 사용). @param params emsId/deviceId @return 저장된 정보 또는 null */
    Map<String,Object> selectSnmpForSave(Map<String,Object> params);
    /** 전송설비 설정 조회(비밀번호 제외). @param params emsId/deviceId @return 화면용 설정 또는 null */
    Map<String,Object> selectTransmissionSettings(Map<String,Object> params);
    /** 기존 OID 컬럼을 보존하며 SNMP 접속정보 저장. @param params SNMP 설정/작성자 @return 처리 행수 */
    int upsertSnmpConfig(Map<String,Object> params);
    /** 장비의 SNMP 접속정보 삭제. @param params emsId/deviceId @return 삭제 행수 */
    int deleteSnmpConfig(Map<String,Object> params);
    int deleteGatewayDevice(Map<String,Object> params);
    List<Map<String,Object>> selectPidsMetadata(Map<String,Object> params);
    List<Map<String,Object>> selectPidsLinks(Map<String,Object> params);
    int savePidsMetadata(kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO vo);
    int deletePidsLinks(Map<String,Object> params);
    int insertPidsLink(Map<String,Object> params);
    int deletePidsMetadata(Map<String,Object> params);
    int deletePidsTargetLinks(Map<String,Object> params);
    int countPidsLse(Map<String,Object> params);
    List<Map<String,Object>> selectFacilityMetadata(Map<String,Object> params);
    int saveFacilityMetadata(kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO vo);
    int deleteFacilityMetadata(Map<String,Object> params);
    int countGatewayDevice(Map<String,Object> params);
    List<Map<String,Object>> selectEquipmentClassifications(String linkSysCd);
}
