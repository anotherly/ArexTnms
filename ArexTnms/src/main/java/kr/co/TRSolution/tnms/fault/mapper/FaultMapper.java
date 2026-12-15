package kr.co.TRSolution.tnms.fault.mapper;
import java.util.List;
import java.util.Map;
import egovframework.rte.psl.dataaccess.mapper.Mapper;
/** 장애유형은 게이트웨이 최신 상태 및 WEB 예외설정에서 조회합니다. */
@Mapper("faultMapper")
public interface FaultMapper {
    List<Map<String,Object>> selectLinkSystems();
    List<Map<String,Object>> selectStations();
    List<Map<String,Object>> selectFaultTypes(Map<String,Object> params);
    Map<String,Object> selectFaultType(Map<String,Object> params);
    List<Map<String,Object>> selectExceptionSystems();
    List<String> selectExceptionDeviceIds(Integer emsId);
    List<Map<String, Object>> selectExceptionGroups();
    Map<String, Object> selectExceptionGroup(Long groupSn);
    List<Map<String, Object>> selectExceptionGroupMembers(Long groupSn);
    List<Map<String,Object>> selectExceptionTypes(Long groupSn);
    List<Map<String,Object>> selectExceptionTypeCandidates(Long groupSn);
    Map<String,Object> lockExceptionGroup(Long groupSn);
    int deleteExceptionTypes(Long groupSn);
    int insertExceptionType(Map<String,Object> params);
    List<Map<String, Object>> selectExceptionEquipmentCandidates(Map<String, Object> params);
    int insertExceptionGroup(Map<String, Object> params);
    int updateExceptionGroup(Map<String, Object> params);
    int deleteExceptionGroupMemberIndicators(Long groupSn);
    int deleteExceptionGroupMembers(Long groupSn);
    int deleteExceptionGroupMember(Map<String,Object> params);
    int insertExceptionGroupMember(Map<String, Object> params);
    int deleteExceptionGroup(Long groupSn);

}
