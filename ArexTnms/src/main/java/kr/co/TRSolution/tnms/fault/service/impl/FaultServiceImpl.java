package kr.co.TRSolution.tnms.fault.service.impl;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.annotation.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import kr.co.TRSolution.tnms.common.security.SystemDataScope;
import kr.co.TRSolution.tnms.fault.mapper.FaultMapper;
import kr.co.TRSolution.tnms.fault.mapper.WebFaultProcessMapper;
import kr.co.TRSolution.tnms.fault.service.FaultService;
import kr.co.TRSolution.tnms.gateway.service.GatewayLiveService;

/** Gateway event source stays immutable; web handling/exceptions are separate web-owned records. */
@Service("faultService")
public class FaultServiceImpl implements FaultService {
  @Resource(name="faultMapper") private FaultMapper faultMapper;
  @Resource(name="webFaultProcessMapper") private WebFaultProcessMapper processMapper;
  @Resource(name="gatewayLiveService") private GatewayLiveService gatewayLiveService;

  @Override @Transactional(readOnly=true) public Map<String,Object> selectRealtime(Map<String,Object> p){return workflow(p,true);}
  @Override @Transactional(readOnly=true) public Map<String,Object> selectHistory(Map<String,Object> p){return workflow(p,false);}
  /** Facility display includes physically active faults even if an operator transferred/completed them. */
  @Override @Transactional(readOnly=true) public List<Map<String,Object>> selectFacilityActive(Map<String,Object> p){
    Map<String,Object> query=gatewayLiveService.scope(p);query.put("live",true);
    return overlay(processMapper.selectFacilityActive(query));
  }
  private Map<String,Object> workflow(Map<String,Object> p,boolean live){
    Map<String,Object> query=gatewayLiveService.scope(p);query.put("live",live);
    query.remove("offset");query.remove("pageSize");
    if(live){query.remove("startDt");query.remove("endDt");}
    Map<String,Object> r=common();Map<String,Object> summary=processMapper.selectWorkflowSummary(query);
    long total=((Number)summary.get("totalCount")).longValue();
    int size=20;long page=1;
    if(Boolean.TRUE.equals(query.get("facilityRecent"))){query.put("offset",0);query.put("pageSize",4);}
    else if(p!=null && p.get("page")!=null){
      try{size=Math.max(1,Math.min(100,Integer.parseInt(String.valueOf(p.get("pageSize")))));}catch(Exception e){size=20;}
      try{page=Math.max(1,Long.parseLong(String.valueOf(p.get("page"))));}catch(Exception e){page=1;}
      page=Math.min(page,Math.max(1,(total+size-1)/size));query.put("offset",(page-1)*size);query.put("pageSize",size);
    }
    List<Map<String,Object>> rows=overlay(processMapper.selectWorkflowRows(query));
    r.put("faults",rows);r.put("summary",summary);r.put("page",page);r.put("total",total);r.put("pageSize",size);return r;
  }
  @Override public Map<String,Object> selectFaultDetail(String no){
    if(blank(no)||!no.matches("(GW-[AH]|WEB-P)-[0-9]{1,18}"))throw new IllegalArgumentException("장애 ID가 유효하지 않습니다.");
    Map<String,Object> row=getOriginal(no);
    if(row==null)throw new IllegalArgumentException("장애정보를 찾을 수 없거나 접근권한이 없습니다.");
    row.put("dsbltyNo",no);Map<String,Object> state=processMapper.selectState(no);
    applyWorkflowState(row,state);
    Map<String,Object> r=new HashMap<String,Object>();r.put("fault",row);
    List<Map<String,Object>> actions=new ArrayList<Map<String,Object>>();
    if(no.startsWith("GW-"))actions.addAll(gatewayLiveService.faultActions(no));
    actions.addAll(processMapper.selectActions(no));
    for(Map<String,Object> a:actions)a.put("actionSource","GATEWAY".equals(a.get("actnSeCd"))?"RAW":"WEB");
    sortByDate(actions,"actnDt",true);r.put("actions",actions);return r;
  }
  private void sortByDate(List<Map<String,Object>> rows,final String key,final boolean ascending){
    java.util.Collections.sort(rows,new java.util.Comparator<Map<String,Object>>(){
      public int compare(Map<String,Object> a,Map<String,Object> b){
        Object av=a.get(key),bv=b.get(key);
        if(av==null)return bv==null?0:1;if(bv==null)return -1;
        int cmp=(av instanceof java.util.Date && bv instanceof java.util.Date)
          ? ((java.util.Date)av).compareTo((java.util.Date)bv):String.valueOf(av).compareTo(String.valueOf(bv));
        return ascending?cmp:-cmp;
      }
    });
  }
  /** Gateway rows are filtered by SQL exception schedule BEFORE web workflow flags are layered. */
  private List<Map<String,Object>> overlay(List<Map<String,Object>> rows){
    if(rows==null||rows.isEmpty())return rows==null?new ArrayList<Map<String,Object>>():rows;
    List<String> ids=new ArrayList<String>();for(Map<String,Object> row:rows)ids.add(value(row.get("dsbltyNo")));
    Map<String,Object> args=new HashMap<String,Object>();args.put("ids",ids);
    List<Map<String,Object>> states=new ArrayList<Map<String,Object>>();
    for(int from=0;from<ids.size();from+=500){args.put("ids",ids.subList(from,Math.min(from+500,ids.size())));states.addAll(processMapper.selectStates(args));}
    Map<String,Map<String,Object>> by=new HashMap<String,Map<String,Object>>();
    for(Map<String,Object> st:states)by.put(value(st.get("faultKey")),st);
    for(Map<String,Object> row:rows)applyWorkflowState(row,by.get(value(row.get("dsbltyNo"))));
    return rows;
  }

  private void applyWorkflowState(Map<String,Object> row,Map<String,Object> state){
    if(state!=null)row.putAll(state);
    else {row.put("prcsSttsCd","UNCONFIRMED");row.put("tempActionYn","N");}
    String status=value(row.get("prcsSttsCd"));
    row.put("prcsSttsNm","COMPLETED".equals(status)?"완료":"CONFIRMED".equals(status)?"이관":"TEMP_ACTN".equals(status)?"임시조치":"미확인");
  }
  private Map<String,Object> getOriginal(String no){
    if(no.startsWith("WEB-P-")){
      Map<String,Object> p=new HashMap<String,Object>();
      p.put("eventSeq",Long.valueOf(no.substring(6)));
      return processMapper.selectWebThresholdDetail(gatewayLiveService.scope(p));
    }
    return gatewayLiveService.faultDetail(no);
  }
  private void ensureAccess(String no){
    if(blank(no)||!no.matches("(GW-A|WEB-P)-[0-9]{1,18}") || getOriginal(no)==null)
      throw new IllegalArgumentException("장애정보가 없거나 조회권한이 없습니다.");
  }
  private void persistAction(String no,String type,String content,Map<String,Object> p,String actorId,String actorName){
    Map<String,Object>a=new HashMap<String,Object>();a.put("faultKey",no);a.put("actnSeCd",type);
    a.put("actnCn",content);a.put("symptom",p.get("symptom"));
    a.put("reason",p.get("actionReason")!=null?p.get("actionReason"):p.get("reason"));
    a.put("result",p.get("result"));a.put("plan",p.get("plan"));
    a.put("actorId",actorId);a.put("actorName",actorName);
    processMapper.insertAction(a);
  }
  private void update(String no,Map<String,Object> p){
    processMapper.ensureState(no);
    p.put("faultKey",no);processMapper.updateState(p);
  }
  @Override @Transactional(rollbackFor=Exception.class)
  public void saveFault(Map<String,Object> p,String actorId,String actorName){
    String no=value(p.get("dsbltyNo"));ensureAccess(no);
    processMapper.ensureState(no);
    Map<String,Object> prior=processMapper.selectStateForUpdate(no);
    String previousStatus=prior==null?"UNCONFIRMED":valueOr(prior.get("prcsSttsCd"),"UNCONFIRMED");
    String previousJudgment=prior==null?null:value(prior.get("dsbltyJgmtCd"));
    String judgment=value(p.get("dsbltyJgmtCd"));
    if(!blank(judgment)&&!Arrays.asList("SERVICE","STATUS","INFO").contains(judgment))
      throw new IllegalArgumentException("장애판단값이 잘못되었습니다.");
    Map<String,Object> m=new HashMap<String,Object>();
    if(!blank(judgment))m.put("dsbltyJgmtCd",judgment);
    // Use explicit ORIGINAL sentinel: the shared form encoder omits empty values.
    Map<String,Object> gradeAudit=null;
    if(p.containsKey("overrideEventGrade")){
      String requested=value(p.get("overrideEventGrade"));
      if(!Arrays.asList("ORIGINAL","1","2","3","4","5").contains(requested))
        throw new IllegalArgumentException("장애등급은 원본 또는 1~5 등급만 선택할 수 있습니다.");
      Integer beforeOverride=prior.get("overrideEventGrade")==null?null:Integer.valueOf(value(prior.get("overrideEventGrade")));
      Integer afterOverride="ORIGINAL".equals(requested)?null:Integer.valueOf(requested);
      if(!java.util.Objects.equals(beforeOverride,afterOverride)){
        String reason=value(p.get("gradeChangeReason"));
        if(blank(reason)||reason.length()>1000)throw new IllegalArgumentException("장애등급 변경 사유를 1~1000자로 입력해 주세요.");
        Map<String,Object> original=getOriginal(no);
        if(original==null)throw new IllegalArgumentException("장애 원본 정보를 찾을 수 없습니다.");
        String originalGrade=value(original.get("gatewayGrade"));
        if(!Arrays.asList("1","2","3","4","5").contains(originalGrade))
          throw new IllegalArgumentException("원본 장애등급을 확인할 수 없습니다.");
        Integer originalValue=Integer.valueOf(originalGrade);
        Integer before=beforeOverride==null?originalValue:beforeOverride;
        Integer after=afterOverride==null?originalValue:afterOverride;
        m.put("updateOverrideGrade",true);m.put("overrideEventGrade",afterOverride);
        gradeAudit=new HashMap<String,Object>();
        gradeAudit.put("faultKey",no);gradeAudit.put("actnSeCd","GRADE_CHANGE");
        gradeAudit.put("actnCn","장애등급: "+before+" → "+after+(afterOverride==null?" (원본 복원)":" (관리자 지정)"));
        gradeAudit.put("reason",reason);gradeAudit.put("actorId",actorId);gradeAudit.put("actorName",actorName);
        gradeAudit.put("gradeBefore",before);gradeAudit.put("gradeAfter",after);
        gradeAudit.put("overrideBefore",beforeOverride);gradeAudit.put("overrideAfter",afterOverride);
      }
    }
    for(String k:Arrays.asList("dsbltyTypeNm","dsbltyOcrnCn","dsbltyOcrnPlcNm","mgmtMemoCn"))
      if(p.containsKey(k))m.put(k,p.get(k));
    String status=valueOr(p.get("prcsSttsCd"),previousStatus);
    if(!Arrays.asList("UNCONFIRMED","TEMP_ACTN","CONFIRMED","COMPLETED").contains(status))
      throw new IllegalArgumentException("잘못된 장애 조치 상태입니다.");
    String temp=valueOr(p.get("tempActionCn"),value(p.get("actionCn")));
    String finish=value(p.get("completeActionCn"));
    List<Map<String,Object>> existing=processMapper.selectActions(no);
    Map<String,Object> lastTemp=lastAction(existing,"TEMP"),lastComplete=lastAction(existing,"COMPLETE");
    boolean tempInput=!blank(temp)||(!"COMPLETED".equals(status)&&blank(finish)
      &&(!blank(p.get("symptom"))||!blank(p.get("actionReason"))));
    if(tempInput&&blank(temp))temp=lastTemp==null?"임시조치":valueOr(lastTemp.get("actnCn"),"임시조치");
    boolean tempChanged=tempInput && (lastTemp==null||!same(temp,lastTemp.get("actnCn"))
      ||changed(p,"symptom",lastTemp,"symptom")||changed(p,"actionReason",lastTemp,"reason"));
    if(tempChanged){m.put("tempActionYn","Y");if(blank(p.get("prcsSttsCd"))&&"UNCONFIRMED".equals(status))status="TEMP_ACTN";}
    if(!blank(finish)&&!same(finish,lastComplete==null?null:lastComplete.get("actnCn")))status="COMPLETED";
    m.put("prcsSttsCd",status);m.put("completeYn","COMPLETED".equals(status)?"Y":"N");
    if(!same(status,previousStatus)&&("CONFIRMED".equals(status)||"COMPLETED".equals(status)))m.put("idntyUserId",actorId);
    update(no,m);
    if(gradeAudit!=null)processMapper.insertAction(gradeAudit);
    if(!blank(judgment)&&!same(judgment,previousJudgment))persistAction(no,"JUDGMENT","장애판단: "+judgment,new HashMap<String,Object>(),actorId,actorName);
    if(tempChanged)persistAction(no,"TEMP",temp,p,actorId,actorName);
    if("CONFIRMED".equals(status)&&!same(status,previousStatus))persistAction(no,"TRANSFER","장애 이관",new HashMap<String,Object>(),actorId,actorName);
    if("COMPLETED".equals(status)&&(!same(status,previousStatus)||lastComplete==null
        ||(!blank(finish)&&!same(finish,lastComplete.get("actnCn")))
        ||changed(p,"plan",lastComplete,"plan")||changed(p,"result",lastComplete,"result")
        ||changed(p,"symptom",lastComplete,"symptom")||changed(p,"actionReason",lastComplete,"reason")))
      persistAction(no,"COMPLETE",valueOr(finish,lastComplete==null?"완료조치":valueOr(lastComplete.get("actnCn"),"완료조치")),p,actorId,actorName);
  }
  private boolean same(Object a,Object b){return java.util.Objects.equals(value(a),value(b));}
  private boolean changed(Map<String,Object> p,String input,Map<String,Object> old,String field){return p.containsKey(input)&&(old==null||!same(p.get(input),old.get(field)));}
  private Map<String,Object> lastAction(List<Map<String,Object>> actions,String type){
    for(int i=actions.size()-1;i>=0;i--)if(type.equals(actions.get(i).get("actnSeCd")))return actions.get(i);
    return null;
  }
  @Override @Transactional(rollbackFor=Exception.class)
  public void applyJudgment(String keys,String judgment,String actorId,String actorName){
    if(!Arrays.asList("SERVICE","STATUS","INFO").contains(judgment))throw new IllegalArgumentException("판단 유형이 잘못되었습니다.");
    for(String no:split(keys)){ensureAccess(no);Map<String,Object>m=new HashMap<String,Object>();m.put("dsbltyJgmtCd",judgment);
      update(no,m);persistAction(no,"JUDGMENT","장애판단: "+judgment,new HashMap<String,Object>(),actorId,actorName);}
  }
  @Override @Transactional(rollbackFor=Exception.class)
  public void transfer(String keys,String actorId,String actorName){
    for(String no:split(keys)){ensureAccess(no);Map<String,Object>m=new HashMap<String,Object>();m.put("prcsSttsCd","CONFIRMED");m.put("completeYn","N");m.put("idntyUserId",actorId);
      update(no,m);persistAction(no,"TRANSFER","장애 이관",new HashMap<String,Object>(),actorId,actorName);}
  }
  @Override @Transactional(rollbackFor=Exception.class)
  public void complete(Map<String,Object> p,String actorId,String actorName){
    List<String> keys=blank(p.get("keys"))?java.util.Collections.singletonList(value(p.get("dsbltyNo"))):split(value(p.get("keys")));
    keys=new ArrayList<String>(new java.util.LinkedHashSet<String>(keys));
    if(!blank(p.get("keys")) && blank(p.get("actionCn"))) throw new IllegalArgumentException("완료조치 내용을 입력해 주세요.");
    for(String no:keys) ensureAccess(no);
    for(String no:keys){Map<String,Object>m=new HashMap<String,Object>();
      m.put("prcsSttsCd","COMPLETED");m.put("completeYn","Y");m.put("idntyUserId",actorId);update(no,m);
      persistAction(no,"COMPLETE",valueOr(p.get("actionCn"),"완료조치"),p,actorId,actorName);
    }
  }
  @Override public Map<String,Object> selectTypes(Map<String,Object> p){Map<String,Object>r=common();r.put("types",faultMapper.selectFaultTypes(gatewayLiveService.scope(p)));return r;}
  @Override public Map<String,Object> selectType(Long sn){
    if(sn==null)throw new IllegalArgumentException("장애유형을 선택해 주세요.");
    Map<String,Object>p=new HashMap<String,Object>();p.put("eventSeq",sn);
    Map<String,Object>r=faultMapper.selectFaultType(gatewayLiveService.scope(p));
    if(r==null)throw new IllegalArgumentException("장애유형 정보가 없습니다.");return r;
  }
    @Override
    public Map<String, Object> selectExceptions(Map<String, Object> params) {
        Map<String, Object> result = common();
        List<Map<String,Object>> groups = faultMapper.selectExceptionGroups();
        result.put("groups", groups);
        if (blank(params.get("groupSn")) && !groups.isEmpty()) params.put("groupSn", groups.get(0).get("groupSn"));
        result.put("schedules", faultMapper.selectExceptionSchedules(params));
        return result;
    }

    @Override
    public Map<String, Object> selectExceptionGroup(Long groupSn) {
        Map<String, Object> result = new HashMap<String, Object>();
        Map<String, Object> group = groupSn == null ? null : faultMapper.selectExceptionGroup(groupSn);
        result.put("group", group);
        result.put("members", groupSn == null ? new ArrayList<Map<String,Object>>() : faultMapper.selectExceptionGroupMembers(groupSn));
        result.put("candidates", faultMapper.selectExceptionEquipmentCandidates(new HashMap<String,Object>()));
        result.put("systems", faultMapper.selectLinkSystems());
        result.put("stations", faultMapper.selectStations());
        return result;
    }

    @Override
    public Map<String, Object> searchExceptionEquipment(Map<String, Object> params) {
        Map<String,Object> result = new HashMap<String,Object>();
        result.put("rows", faultMapper.selectExceptionEquipmentCandidates(params == null ? new HashMap<String,Object>() : params));
        return result;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long saveExceptionGroup(Map<String, Object> params, String actorId) {
        String name = value(params.get("groupNm"));
        if (blank(name)) throw new IllegalArgumentException("그룹명을 입력해 주세요.");
        if (SystemDataScope.isLimited()) throw new SecurityException("시스템별 예외설정 변경은 관리자 권한에서 처리해 주세요.");
        Long sn = longValue(params.get("groupSn"));
        params.put("rgtrId", actorId); params.put("mdfrId", actorId); params.put("useYn", "N".equals(value(params.get("useYn"))) ? "N" : "Y");
        if (sn == null) { faultMapper.insertExceptionGroup(params); sn = longValue(params.get("groupSn")); }
        else { params.put("groupSn", sn); faultMapper.updateExceptionGroup(params); faultMapper.deleteExceptionGroupMemberIndicators(sn); faultMapper.deleteExceptionGroupMembers(sn); }
        String members = value(params.get("memberSns"));
        if (!blank(members)) for (String m : members.split(",")) {
            String[] parts=m.trim().split(":",2);if(parts.length!=2 || blank(parts[1]))continue;
            int ems;try{ems=Integer.parseInt(parts[0]);}catch(NumberFormatException invalid){continue;}
            Map<String,Object> rel = new HashMap<String,Object>(); rel.put("groupSn", sn); rel.put("emsId", ems); rel.put("deviceId",parts[1]); rel.put("allIdctYn", "Y");
            faultMapper.insertExceptionGroupMember(rel);
        }
        return sn;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteExceptionGroup(Long groupSn) {
        if (SystemDataScope.isLimited()) throw new SecurityException("시스템별 예외설정 변경은 관리자 권한에서 처리해 주세요.");
        if (groupSn == null) throw new IllegalArgumentException("삭제할 그룹을 선택해 주세요.");
        // Figma 3_3_4: never cascade-delete linked exception schedules.
        Map<String,Object> lookup = new HashMap<String,Object>();
        lookup.put("groupSn", groupSn);
        if (!faultMapper.selectExceptionSchedules(lookup).isEmpty())
            throw new IllegalArgumentException("연결된 예외 일정이 있습니다. 해당 그룹의 예외 일정을 먼저 삭제해 주세요.");
        faultMapper.deleteExceptionGroupMemberIndicators(groupSn);
        faultMapper.deleteExceptionGroupMembers(groupSn);
        if (faultMapper.deleteExceptionGroup(groupSn) != 1) throw new IllegalArgumentException("예외그룹을 찾을 수 없습니다.");
    }

    @Override
    public Map<String, Object> selectExceptionSchedule(Long scheduleSn) {
        if (scheduleSn == null) throw new IllegalArgumentException("일정을 선택해 주세요.");
        Map<String,Object> result = new HashMap<String,Object>();
        Map<String,Object> row = faultMapper.selectExceptionSchedule(scheduleSn);
        if (row == null) throw new IllegalArgumentException("예외일정을 찾을 수 없습니다.");
        result.put("schedule", row);
        result.put("grades", faultMapper.selectExceptionScheduleGrades(scheduleSn));
        result.put("members", faultMapper.selectExceptionGroupMembers(longValue(row.get("groupSn"))));
        return result;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long saveExceptionSchedule(Map<String, Object> params, String actorId) {
        if (SystemDataScope.isLimited()) throw new SecurityException("시스템별 예외설정 변경은 관리자 권한에서 처리해 주세요.");
        Long groupSn = longValue(params.get("groupSn"));
        if (groupSn == null) throw new IllegalArgumentException("예외그룹을 선택해 주세요.");
        if (blank(params.get("beginDt"))) throw new IllegalArgumentException("시작일시를 입력해 주세요.");
        if (blank(params.get("reason"))) throw new IllegalArgumentException("설명을 입력해 주세요.");

        Map<String,Object> group = faultMapper.selectExceptionGroup(groupSn);
        if (group == null) throw new IllegalArgumentException("선택한 예외그룹을 찾을 수 없습니다.");
        String scheduleNm = value(params.get("scheduleNm"));
        if (blank(scheduleNm)) {
            Long existingSn = longValue(params.get("scheduleSn"));
            if (existingSn != null) {
                Map<String,Object> existing = faultMapper.selectExceptionSchedule(existingSn);
                if (existing != null) scheduleNm = value(existing.get("scheduleNm"));
            }
        }
        if (blank(scheduleNm)) {
            String groupNm = valueOr(group.get("groupNm"), "장애 예외");
            String start = value(params.get("beginDt")).replace('T', ' ');
            String kind = "REPEAT".equalsIgnoreCase(value(params.get("runType"))) ? "반복" : "1회";
            scheduleNm = groupNm + " " + kind + " " + start;
        }
        if (scheduleNm.length() > 100) scheduleNm = scheduleNm.substring(0, 100);
        params.put("scheduleNm", scheduleNm);

        String runType = valueOr(params.get("runType"), "ONCE").toUpperCase();
        if (!("ONCE".equals(runType) || "REPEAT".equals(runType))) throw new IllegalArgumentException("실행구분을 확인해 주세요.");
        String noEndYn = "Y".equalsIgnoreCase(value(params.get("noEndYn"))) ? "Y" : "N";
        if ("ONCE".equals(runType)) noEndYn = "N";
        if ("N".equals(noEndYn) && blank(params.get("endDt"))) throw new IllegalArgumentException("종료일시를 입력하거나 종료일 제외를 선택해 주세요.");

        String repeatCycle = null;
        String repeatDays = null;
        if ("REPEAT".equals(runType)) {
            repeatCycle = valueOr(params.get("repeatCycle"), "DAILY").toUpperCase();
            if (!("DAILY".equals(repeatCycle) || "WEEKLY".equals(repeatCycle) || "MONTHLY".equals(repeatCycle)))
                throw new IllegalArgumentException("반복주기를 확인해 주세요.");
            repeatDays = value(params.get("repeatDays"));
            if ("WEEKLY".equals(repeatCycle) && blank(repeatDays)) throw new IllegalArgumentException("반복 요일을 하나 이상 선택해 주세요.");
            if (blank(params.get("startTime")) || blank(params.get("endTime"))) throw new IllegalArgumentException("반복 시작/종료 시간을 입력해 주세요.");
        }

        params.put("runType", runType);
        params.put("noEndYn", noEndYn);
        params.put("repeatCycle", repeatCycle);
        params.put("repeatDays", repeatDays);
        params.put("bgngDt", dateTimeValue(params.get("beginDt")));
        params.put("endDt", "Y".equals(noEndYn) ? null : dateTimeValue(params.get("endDt")));
        params.put("startTime", timeValue(params.get("startTime"), params.get("beginDt")));
        params.put("endTime", timeValue(params.get("endTime"), params.get("endDt")));
        params.put("reptCycleCn", "REPEAT".equals(runType) ? "REPEAT|" + repeatCycle + "|" + valueOr(repeatDays, "") : "ONCE");
        params.put("excpRsn", value(params.get("reason")));
        Long sn = longValue(params.get("scheduleSn"));
        params.put("rgtrId", actorId); params.put("mdfrId", actorId); params.put("useYn", "Y");
        if (sn == null) { faultMapper.insertExceptionSchedule(params); sn = longValue(params.get("scheduleSn")); }
        else { params.put("scheduleSn", sn); faultMapper.updateExceptionSchedule(params); faultMapper.deleteExceptionScheduleGrades(sn); }
        String grades=value(params.get("grades"));
        if (!blank(grades)) for(String gr:grades.split(",")){
            String grade=gr.trim(); if(!java.util.Arrays.asList("EMERGENCY","HIGH","LOW","WARNING","INFO").contains(grade))continue;
            Map<String,Object> row=new HashMap<String,Object>();row.put("scheduleSn",sn);row.put("grade",grade);
            faultMapper.insertExceptionScheduleGrade(row);
        }
        return sn;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteExceptionSchedule(Long scheduleSn) {
        if (SystemDataScope.isLimited()) throw new SecurityException("시스템별 예외설정 변경은 관리자 권한에서 처리해 주세요.");
        if (scheduleSn == null) throw new IllegalArgumentException("삭제할 일정을 선택해 주세요.");
        faultMapper.deleteExceptionScheduleGrades(scheduleSn);
        if (faultMapper.deleteExceptionSchedule(scheduleSn) != 1) throw new IllegalArgumentException("예외일정을 찾을 수 없습니다.");
    }

  private Map<String,Object> common(){Map<String,Object>r=new HashMap<String,Object>();
    r.put("systems",faultMapper.selectLinkSystems());r.put("stations",faultMapper.selectStations());
    r.put("gradeCodes",gatewayLiveService.faultGradeCodes());
    List<Map<String,Object>> statuses=new ArrayList<Map<String,Object>>();
    for(String[] x:new String[][]{{"UNCONFIRMED","미확인"},{"TEMP_ACTN","임시조치"},{"CONFIRMED","이관"},{"COMPLETED","완료"}}){
      Map<String,Object>v=new HashMap<String,Object>();v.put("code",x[0]);v.put("name",x[1]);statuses.add(v);}
    r.put("processCodes",statuses);return r;
  }
  private List<String> split(String csv){List<String>r=new ArrayList<String>();if(csv!=null)for(String s:csv.split(","))if(!blank(s))r.add(s.trim());if(r.isEmpty())throw new IllegalArgumentException("장애를 선택해 주세요.");return r;}
  private boolean blank(Object v){return v==null||String.valueOf(v).trim().length()==0;}
  private String value(Object v){return v==null?null:String.valueOf(v).trim();}
  private String valueOr(Object v,String def){String s=value(v);return blank(s)?def:s;}
  private Long longValue(Object v){try{return blank(v)?null:Long.valueOf(value(v));}catch(Exception x){return null;}}
  private String dateTimeValue(Object v){String s=value(v);if(s==null)return null;s=s.replace('T',' ');return s.length()==16?s+":00":s;}
  private String timeValue(Object explicit,Object dateTime){
    String s=value(explicit);if(!blank(s))return s.length()==5?s+":00":s;
    String dt=value(dateTime);if(blank(dt))return null;dt=dt.replace('T',' ');
    int idx=dt.indexOf(' ');return idx>=0&&dt.length()>idx+5?dt.substring(idx+1,Math.min(idx+9,dt.length())):null;
  }
}
