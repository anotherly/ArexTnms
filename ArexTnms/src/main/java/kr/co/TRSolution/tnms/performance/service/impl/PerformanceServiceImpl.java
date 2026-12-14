package kr.co.TRSolution.tnms.performance.service.impl;

import kr.co.TRSolution.tnms.common.security.SystemDataScope;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import javax.annotation.Resource;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import kr.co.TRSolution.tnms.performance.mapper.PerformanceMapper;
import kr.co.TRSolution.tnms.gateway.service.GatewayLiveService;
import kr.co.TRSolution.tnms.performance.service.PerformanceService;

@Service("performanceService")
public class PerformanceServiceImpl implements PerformanceService {
    @Resource(name = "performanceMapper") private PerformanceMapper performanceMapper;
    @Resource(name = "gatewayLiveService") private GatewayLiveService gatewayLiveService;

    @Override
    public Map<String, Object> selectOverview(Map<String, Object> params) {
        Map<String, Object> result = new HashMap<String,Object>();
        if (params.get("eqpmntSn") != null && !blank(params.get("eqpmntSn"))) {
            String key=String.valueOf(params.get("eqpmntSn"));
            if (!key.matches("[0-9a-fA-F]{64}")) throw new IllegalArgumentException("장비 식별자가 유효하지 않습니다.");
        }
        if (!"Y".equals(String.valueOf(params.get("pageOnly")))) {
            result.putAll(common());
            result.put("indicatorStates", gatewayLiveService.indicatorStates(params));
        }
        // 일반 화면만 SQL LIMIT/OFFSET. 상세/엑셀은 장비 식별 필터 또는 전체 조회 유지.
        if (params.get("page") != null) {
            int page=positiveInt(params.get("page"),1,1000000);
            int size=positiveInt(params.get("pageSize"),10,100);
            params.put("pageSize",size);
            params.put("offset",(page-1)*size);
            result.put("equipmentTotal",gatewayLiveService.performanceCount(params));
        }
        List<Map<String,Object>> equipmentRows=gatewayLiveService.performance(params);
        result.put("equipments",equipmentRows);
        if(!blank(params.get("eqpmntSn")) && !equipmentRows.isEmpty()){
            Map<String,Object> detailArgs=new HashMap<String,Object>();
            detailArgs.put("linkSysCd",equipmentRows.get(0).get("linkSysCd"));
            result.put("appliedThresholds",performanceMapper.selectAppliedThresholds(detailArgs));
            result.put("periodSummary",gatewayLiveService.periodSummary(params));
        }
        if(params.get("page")==null) result.put("equipmentTotal",equipmentRows.size());
        if (!"Y".equals(String.valueOf(params.get("pageOnly")))) {
            // Overview cards: aggregate original samples across the selected period, not the current page.
            if (blank(params.get("eqpmntSn")) && params.get("page") != null) {
                result.put("periodSummary", gatewayLiveService.periodSummary(params));
            }
            result.put("trend", gatewayLiveService.trend(params));
            if (blank(params.get("topIndicator"))) params.put("topIndicator", "CPU_USGRT");
            result.put("top5", gatewayLiveService.top5(params));
        }
        return result;
    }

    @Override
    public Map<String, Object> selectCycleData(Map<String, Object> params) {
        Map<String, Object> result = common();
        result.put("cycles", performanceMapper.selectCollectionCycles(gatewayLiveService.scope(params)));
        result.put("heatmap", performanceMapper.selectCollectionHeatmap(gatewayLiveService.scope(params)));
        return result;
    }

    @Override
    public Map<String,Object> selectThresholdData(Map<String,Object> params){
      Map<String,Object> r=common();r.put("thresholds",performanceMapper.selectThresholds(gatewayLiveService.scope(params)));return r;
    }

    @Override
    @Transactional(readOnly=true)
    public Map<String, Object> selectRawData(Map<String, Object> params) {
        Map<String,Object> result = common();
        Map<String,Object> summaryScope=gatewayLiveService.scope(null);
        result.put("retention", performanceMapper.selectRawRetentionSummary(summaryScope));
        Map<String,Object> args=gatewayLiveService.scope(params);
        int size=positiveInt(params.get("pageSize"),20,100);
        int page=positiveInt(params.get("page"),1,1000000);
        long total=rawCount(args);
        long last=Math.max(1,(total+size-1)/size);
        page=(int)Math.min(page,last);
        args.put("pageSize",size);args.put("offset",(long)(page-1)*size);
        result.put("rows",rawRows(args));result.put("total",total);result.put("page",page);result.put("pageSize",size);
        return result;
    }
    private long rawCount(Map<String,Object> args){return "interface".equalsIgnoreCase(value(args.get("tab")))?performanceMapper.selectInterfaceRawCount(args):gatewayLiveService.rawUsageCount(args);}
    private List<Map<String,Object>> rawRows(Map<String,Object> args){return "interface".equalsIgnoreCase(value(args.get("tab")))?performanceMapper.selectInterfaceRawData(args):gatewayLiveService.rawUsage(args);}
    // Excel export uses bounded batches in a single consistent read transaction, not browser-supplied paging.
    @Override
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public void exportRawRows(Map<String,Object> params,java.util.function.Consumer<Map<String,Object>> consumer){
        Map<String,Object> args=gatewayLiveService.scope(params);
        long total=rawCount(args);
        // One worksheet permits 1,048,576 rows, including header. Reject rather than silently truncate.
        if(total>1048575L)throw new IllegalArgumentException("Excel 최대 행 수를 초과했습니다. 조회기간을 나누어 다운로드해 주세요.");
        int size=2000;args.put("pageSize",size);
        for(long offset=0;offset<total;offset+=size){args.put("offset",offset);for(Map<String,Object> row:rawRows(args))consumer.accept(row);}
    }

    /** 게이트웨이 수집 설정은 웹 DB에 저장하지 않습니다. */
    @Override
    public Map<String, Object> selectCycle(Long clctCycleSn) {
        throw new UnsupportedOperationException("게이트웨이 수집주기는 웹에서 수정할 수 없습니다. 수신 현황만 조회합니다.");
    }

    @Override
    public void saveCycle(Map<String, Object> params, String actorId) {
        throw new UnsupportedOperationException("게이트웨이 수집주기 변경은 게이트웨이 담당 설정에서 처리해 주세요.");
    }

    @Override
    public Map<String,Object> selectThreshold(Long sn,String perfIdctCd){
      if(sn!=null){Map<String,Object>x=performanceMapper.selectThreshold(sn);
        if(x==null)throw new IllegalArgumentException("임계치 설정이 없습니다.");
        String system=value(x.get("linkSysCd"));if(!blank(system))SystemDataScope.requireSystem(system);return x;}
      if(!"CPU_USGRT".equals(perfIdctCd)&&!"MMRY_USGRT".equals(perfIdctCd))
        throw new IllegalArgumentException("CPU/MEMORY 성능지표만 허용합니다.");
      Map<String,Object> x=new HashMap<String,Object>();
      x.put("perfIdctCd",perfIdctCd);x.put("perfIdctNm","CPU_USGRT".equals(perfIdctCd)?"CPU 사용률":"MEMORY 사용률");
      x.put("unitNm","%");x.put("useYn","Y");x.put("contnNocs",3);x.put("recoveryNocs",3);return x;
    }
    @Override
    @Transactional(rollbackFor=Exception.class)
    public Long saveThreshold(Map<String,Object> p,String actorId){
      if(p==null)throw new IllegalArgumentException("임계치 데이터가 없습니다.");
      String metric=value(p.get("perfIdctCd"));
      if(!"CPU_USGRT".equals(metric)&&!"MMRY_USGRT".equals(metric))throw new IllegalArgumentException("허용되지 않는 성능지표입니다.");
      String system=value(p.get("linkSysCd"));
      requireThresholdWriteScope(system);
      // Existing evaluator uses the same MariaDB advisory lock. Hold it until commit/rollback.
      if(!org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive())throw new IllegalStateException("임계치 변경 트랜잭션이 필요합니다.");
      if(!Integer.valueOf(1).equals(performanceMapper.lockThresholdEvaluator()))throw new IllegalStateException("임계치 판정 처리 중입니다. 다시 시도해 주세요.");
      org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronizationAdapter(){
        @Override public void afterCompletion(int status){performanceMapper.releaseThresholdEvaluator();}
      });
      Long originalSn=longValue(p.get("thrshldSn"));
      Map<String,Object> original=null;
      if(!blank(p.get("thrshldSn")) && originalSn==null)throw new IllegalArgumentException("잘못된 임계치 식별자입니다.");
      if(originalSn!=null){original=performanceMapper.selectThreshold(originalSn);if(original==null)throw new IllegalArgumentException("수정할 임계치가 없습니다.");requireThresholdWriteScope(value(original.get("linkSysCd")));}
      BigDecimal prev=null;
      for(String field:new String[]{"infoVl","warningVl","lowVl","highVl","emergencyVl"}){
        BigDecimal d=decimal(p.get(field));
        if(d==null||d.compareTo(BigDecimal.ZERO)<0||d.compareTo(new BigDecimal("100"))>0||(prev!=null&&d.compareTo(prev)<=0))
          throw new IllegalArgumentException("임계치는 0~100 범위에서 정보 < 경고 < 낮음 < 높음 < 긴급 순서로 입력해야 합니다.");
        p.put(field,d);prev=d;
      }
      int count=intValue(p.get("contnNocs"),3);
      if(count<1||count>100)throw new IllegalArgumentException("지속조건은 1~100회입니다.");
      p.put("contnNocs",count);
      int recovery=intValue(p.get("recoveryNocs"),count);
      if(recovery<1||recovery>100)throw new IllegalArgumentException("복구조건은 1~100회입니다.");
      p.put("recoveryNocs",recovery);
      String profile=value(p.get("profileNm"));if(blank(profile)||profile.length()>100)throw new IllegalArgumentException("프로파일명(100자 이하)을 입력해 주세요.");
      p.put("useYn","N".equals(value(p.get("useYn")))?"N":"Y");p.put("rgtrId",actorId);p.put("mdfrId",actorId);
      Long sn=longValue(p.get("thrshldSn"));
      if(sn==null){performanceMapper.insertThreshold(p);sn=longValue(p.get("thrshldSn"));}
      else if(performanceMapper.updateThreshold(p)!=1)throw new IllegalArgumentException("수정할 임계치가 없습니다.");
      if(original!=null){
        boolean disabled="N".equals(p.get("useYn"));
        boolean targetChanged=!java.util.Objects.equals(value(original.get("linkSysCd")),system) && !(blank(original.get("linkSysCd"))&&blank(system));
        boolean metricChanged=!java.util.Objects.equals(value(original.get("perfIdctCd")),metric);
        if(disabled||targetChanged||metricChanged){p.put("endReason",disabled?"PROFILE_DISABLED":"PROFILE_CHANGED");performanceMapper.closeProfileEvents(p);performanceMapper.resetProfileState(sn);}
      }
      return sn;
    }

    private void requireThresholdWriteScope(String system){
        if(blank(system)){if(SystemDataScope.isLimited())throw new SecurityException("전체 시스템 임계치를 수정할 권한이 없습니다.");}
        else SystemDataScope.requireSystem(system);
    }
    private Map<String, Object> common() {
        Map<String, Object> result = new HashMap<String, Object>();
        result.put("systems", performanceMapper.selectLinkSystems());
        result.put("stations", performanceMapper.selectStations());
        return result;
    }

    private int positiveInt(Object value,int defaultValue,int max) {
        try {int x=Integer.parseInt(String.valueOf(value));if(x>=1 && x<=max)return x;}
        catch(Exception ignored){}
        return defaultValue;
    }
    private boolean blank(Object v) { return v == null || String.valueOf(v).trim().length() == 0; }
    private String value(Object v) { return v == null ? null : String.valueOf(v).trim(); }
    private Long longValue(Object v) { try { return blank(v) ? null : Long.valueOf(String.valueOf(v)); } catch (Exception e) { return null; } }
    private int intValue(Object v, int d) { try { return blank(v) ? d : Integer.parseInt(String.valueOf(v)); } catch (Exception e) { return d; } }
    private BigDecimal decimal(Object v) { try { return blank(v) ? null : new BigDecimal(String.valueOf(v)); } catch (Exception e) { return null; } }
}
