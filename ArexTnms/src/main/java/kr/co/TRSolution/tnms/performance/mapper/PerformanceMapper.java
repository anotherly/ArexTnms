package kr.co.TRSolution.tnms.performance.mapper;

import java.util.List;
import java.util.Map;

import egovframework.rte.psl.dataaccess.mapper.Mapper;

@Mapper("performanceMapper")
public interface PerformanceMapper {
    List<Map<String,Object>> selectThresholds(Map<String,Object> params);
    List<Map<String,Object>> selectAppliedThresholds(Map<String,Object> params);
    Map<String,Object> selectThreshold(Long sn);
    Map<String,Object> selectThresholdByIndicator(String perfIdctCd);
    int insertThreshold(Map<String,Object> params);
    int updateThreshold(Map<String,Object> params);
    Integer lockThresholdEvaluator();
    Integer releaseThresholdEvaluator();
    int closeProfileEvents(Map<String,Object> params);
    int resetProfileState(Long sn);
    List<Map<String, Object>> selectLinkSystems();
    List<Map<String, Object>> selectStations();
    List<Map<String, Object>> selectCollectionCycles(Map<String, Object> params);
    List<Map<String, Object>> selectCollectionHeatmap(Map<String, Object> params);
    List<Map<String, Object>> selectInterfaceRawData(Map<String, Object> params);
    long selectInterfaceRawCount(Map<String,Object> params);
    Map<String, Object> selectRawRetentionSummary(Map<String,Object> params);
}
