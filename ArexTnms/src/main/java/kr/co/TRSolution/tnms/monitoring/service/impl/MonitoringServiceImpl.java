package kr.co.TRSolution.tnms.monitoring.service.impl;

import kr.co.TRSolution.tnms.common.security.SystemDataScope;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.annotation.Resource;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import kr.co.TRSolution.tnms.monitoring.mapper.MonitoringMapper;
import kr.co.TRSolution.tnms.gateway.service.GatewayLiveService;
import kr.co.TRSolution.tnms.monitoring.service.MonitoringService;
import kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO;
import kr.co.TRSolution.tnms.monitoring.vo.StationStatusVO;
import kr.co.TRSolution.tnms.setting.mapper.SettingMapper;
import kr.co.TRSolution.tnms.setting.vo.UiSettingVO;

@Service("monitoringService")
public class MonitoringServiceImpl implements MonitoringService {
    private static final String STATION_STATUS_PRIORITY = "STATION_STATUS_PRIORITY";
    private static final List<String> DEFAULT_STATUS_PRIORITY = Arrays.asList("CRITICAL", "CAUTION", "NORMAL", "UNKNOWN");
    @Resource(name = "monitoringMapper") private MonitoringMapper monitoringMapper;
    @Resource(name = "gatewayLiveService") private GatewayLiveService gatewayLiveService;
    @Resource(name = "systemCodeRegistry") private kr.co.TRSolution.tnms.gateway.service.SystemCodeRegistry systemCodes;
    @Resource(name = "settingMapper") private SettingMapper settingMapper;
    @Resource(name = "faultService") private kr.co.TRSolution.tnms.fault.service.FaultService faultService;

    @Override
    public Map<String, Object> selectDashboard() {
        Map<String, Object> result = new HashMap<String, Object>();
        EquipmentVO all = new EquipmentVO();
        List<String> priority = loadStatusPriority();
        List<EquipmentVO> systems = gatewayLiveService.systems();
        applyEquipmentPriority(systems, priority);
        List<StationStatusVO> stations = gatewayLiveService.stations(all);
        applyStationPriority(stations, priority);
        result.put("systems", systems);
        result.put("stations", stations);
        result.put("statusCodes", dashboardStatusCodes());
        return result;
    }

    @Override
    public Map<String, Object> selectFacility(EquipmentVO searchVO) {
        validateSystem(searchVO == null ? null : searchVO.getLinkSysCd());
        Map<String, Object> result = new HashMap<String, Object>();
        List<StationStatusVO> stations = gatewayLiveService.stations(searchVO);
        applyStationPriority(stations, loadStatusPriority());
        List<EquipmentVO> equipments = gatewayLiveService.devices(searchVO);
        if(hasFacilityMeta(searchVO.getLinkSysCd())) attachFacilityMetadata(equipments,emsId(searchVO.getLinkSysCd()));
        result.put("stations", stations);
        result.put("equipments", equipments);
        result.put("summary", gatewayLiveService.summary(searchVO));
        result.put("statusCodes", dashboardStatusCodes());
        result.put("equipmentClassifications", monitoringMapper.selectEquipmentClassifications(searchVO.getLinkSysCd()));
        if ("EMS_PIDS".equals(searchVO.getLinkSysCd())) {
            attachPidsMetadata(equipments, emsId("EMS_PIDS"));
            EquipmentVO allPids = new EquipmentVO(); allPids.setLinkSysCd("EMS_PIDS");
            List<EquipmentVO> controllers = new ArrayList<EquipmentVO>();
            List<EquipmentVO> lseCandidates = new ArrayList<EquipmentVO>();
            for (EquipmentVO device : gatewayLiveService.devices(allPids)) {
                String type = device.getEqpmntSeCd();
                if (isPidsLse(type)) lseCandidates.add(device);
                if ("HSE".equalsIgnoreCase(type) || "HSE서버".equals(type)) controllers.add(device);
            }
            result.put("lseCandidates", lseCandidates);
            result.put("hseControllers", controllers);
        }
        // One latest unhandled active alarm per device, including WEB thresholds.
        Map<String,Object> faultArgs = new HashMap<String,Object>();
        faultArgs.put("linkSysCd",searchVO.getLinkSysCd());
        if(searchVO.getStnCd()!=null && !searchVO.getStnCd().trim().isEmpty()) faultArgs.put("stnCd",searchVO.getStnCd());
        result.put("gatewayFaults",faultService.selectFacilityActive(faultArgs));
        if ("EMS_TX".equals(searchVO.getLinkSysCd())) {
            result.put("equipmentLinks", java.util.Collections.<kr.co.TRSolution.tnms.monitoring.vo.EquipmentLinkVO>emptyList());
        }
        if ("SCADA_SEC".equals(searchVO.getLinkSysCd())) {
            result.put("scadaEvents", java.util.Collections.<kr.co.TRSolution.tnms.monitoring.vo.ScadaEventVO>emptyList());
        }
        return result;
    }

    @Override
    public List<StationStatusVO> selectStationSummary(EquipmentVO searchVO) {
        List<StationStatusVO> stations = gatewayLiveService.stations(searchVO == null ? new EquipmentVO() : searchVO);
        applyStationPriority(stations, loadStatusPriority());
        return stations;
    }

    @Override
    public List<EquipmentVO> selectStationSystemSummary(String stnCd) {
        if (stnCd == null || stnCd.trim().length() == 0) throw new IllegalArgumentException("역사코드가 필요합니다.");
        List<EquipmentVO> systems = gatewayLiveService.stationSystems(stnCd);
        applyEquipmentPriority(systems, loadStatusPriority());
        return systems;
    }

    private boolean hasFacilityMeta(String sys) {return Arrays.asList("EMS_PIDS","SCADA_SEC","PBX").contains(sys);}
    private void attachFacilityMetadata(List<EquipmentVO> devices,int ems){
        Map<String,Object> q=new HashMap<String,Object>();q.put("emsId",ems);
        Map<String,Map<String,Object>> byId=new HashMap<String,Map<String,Object>>();
        for(Map<String,Object> r:monitoringMapper.selectFacilityMetadata(q))byId.put((String)r.get("deviceId"),r);
        for(EquipmentVO e:devices){Map<String,Object> r=byId.get(e.getGatewayDeviceId());if(r==null)continue;
            e.setLocationKind((String)r.get("locationKind"));e.setTrackSection((String)r.get("trackSection"));e.setAccessZone((String)r.get("accessZone"));e.setPbxKind((String)r.get("pbxKind"));
            e.setPidsCctvLink((String)r.get("pidsCctvLink"));e.setPidsClockLink((String)r.get("pidsClockLink"));e.setPidsFireLink((String)r.get("pidsFireLink"));e.setPidsTrainLink((String)r.get("pidsTrainLink"));
        }
    }
    private boolean isPidsLse(String type) {
        return "LSE".equalsIgnoreCase(type) || "LSE서버".equals(type);
    }

    // Only facility reads use these tables; dashboard and raw gateway projections remain untouched.
    private void attachPidsMetadata(List<EquipmentVO> devices, int ems) {
        Map<String,Object> query=new HashMap<String,Object>(); query.put("emsId",ems);
        Map<String,Map<String,Object>> meta=new HashMap<String,Map<String,Object>>();
        for(Map<String,Object> row:monitoringMapper.selectPidsMetadata(query)) meta.put(String.valueOf(row.get("deviceId")),row);
        Map<String,List<Map<String,Object>>> links=new HashMap<String,List<Map<String,Object>>>();
        for(Map<String,Object> row:monitoringMapper.selectPidsLinks(query)) {
            String key=String.valueOf(row.get("deviceId"));
            if(!links.containsKey(key))links.put(key,new ArrayList<Map<String,Object>>());
            links.get(key).add(row);
        }
        for(EquipmentVO device:devices) {
            Map<String,Object> row=meta.get(device.getGatewayDeviceId());
            if(row!=null){device.setPidsArea((String)row.get("pidsArea"));device.setPidsDeviceNo((String)row.get("pidsDeviceNo"));}
            List<Map<String,Object>> related=links.get(device.getGatewayDeviceId());
            List<String> ids=new ArrayList<String>(), names=new ArrayList<String>();
            if(related!=null)for(Map<String,Object> link:related){ids.add(String.valueOf(link.get("lseId")));names.add(String.valueOf(link.get("lseName")));}
            device.setPidsLseIds(ids.toArray(new String[ids.size()]));device.setLseEqpmntNms(String.join(", ",names));
        }
    }

    @Override
    public EquipmentVO selectFacilityEquipment(int ems, String key) {
        EquipmentVO device=gatewayLiveService.device(ems,key);
        if("EMS_PIDS".equals(device.getLinkSysCd()))attachPidsMetadata(java.util.Collections.singletonList(device),ems);
        if(hasFacilityMeta(device.getLinkSysCd()))attachFacilityMetadata(java.util.Collections.singletonList(device),ems);
        return device;
    }

    @Override
    public EquipmentVO selectEquipment(Long eqpmntSn) {
        throw new UnsupportedOperationException("기존 EQPMNT_SN 상세조회는 종료되었습니다. (emsId, deviceId)로 /facility/gateway-detail.ajax를 사용하세요.");
    }

    /**
     * 웹 장비 기본정보 저장; 전송설비는 SNMP 설정 및 PING 심각도를 동일 트랜잭션으로 처리.
     * 게이트웨이 소유 ping_alive, ping_dt 및 raw_ 데이터는 수정하지 않는다.
     * @param vo 장비 기본정보/프로토콜 설정 입력
     * @param actorId 로그인 사용자 ID
     * @return 기존 API와 동일한 성공 식별값(1)
     */
    @Override
    @Transactional(rollbackFor=Exception.class)
    public Long saveEquipment(EquipmentVO vo, String actorId) {
        if (vo==null || blank(vo.getLinkSysCd())) throw new IllegalArgumentException("연계시스템을 선택해 주세요.");
        int ems=emsId(vo.getLinkSysCd());
        if (vo.getEmsId()!=null && !blank(vo.getEmsId()) && Integer.parseInt(vo.getEmsId())!=ems)
            throw new IllegalArgumentException("EMS ID와 화면의 연계시스템이 일치하지 않습니다.");
        kr.co.TRSolution.tnms.common.security.SystemDataScope.requireSystem(vo.getLinkSysCd());
        String key=vo.getGatewayDeviceId();
        boolean modify=!blank(key);
        if (!modify) key=vo.getEqpmntMngNo();
        if (blank(key) || key.length()>50 || blank(vo.getEqpmntNm()) || blank(vo.getEqpmntSeCd()) || blank(vo.getEqpmntIpAddr()) || blank(vo.getInstlPlcNm()))
            throw new IllegalArgumentException("장비 ID(50자 이하), 장비명, 종류, IP, 설치장소는 필수입니다.");
        if (vo.getEqpmntIpAddr().length()>20) throw new IllegalArgumentException("IP는 20자 이하여야 합니다.");
        vo.setEmsId(String.valueOf(ems));
        vo.setEqpmntMngNo(key);
        // 원본 장비 CRUD 방식은 유지하고 전송설비만 프로토콜별 설정을 확장한다.
        boolean transmission="EMS_TX".equals(vo.getLinkSysCd());
        Map<String,Object> transmissionSnmp = transmission
            ? prepareTransmissionSnmp(vo, ems, key, actorId) : null;
        if (!transmission) vo.setPingLevel(null); // 다른 4개 시스템의 기존 CRUD는 PING 심각도를 사용하지 않음.
        if (blank(vo.getStnCd())) vo.setStnCd("Unknown");
        if (vo.getDeviceCheck()==null) vo.setDeviceCheck(0);
        if (blank(vo.getTestYn())) vo.setTestYn("N");
        vo.setUseYn("Y"); // New registration only; update SQL never changes use_yn.
        if (!"Y".equals(vo.getTestYn()) && !"N".equals(vo.getTestYn())) throw new IllegalArgumentException("테스트 장비 여부가 올바르지 않습니다.");
        vo.setRegId(actorId);vo.setModId(actorId);
        if (modify) {
            if (monitoringMapper.updateGatewayDevice(vo)!=1) throw new IllegalArgumentException("수정 대상 장비가 없습니다.");
        } else {
            monitoringMapper.insertGatewayDevice(vo);
        }
        if ("EMS_PIDS".equals(vo.getLinkSysCd()) && vo.getPidsArea()!=null) {
            String area=vo.getPidsArea();
            if(!Arrays.asList("", "PLATFORM", "LOBBY").contains(area))throw new IllegalArgumentException("표시장치 구분이 올바르지 않습니다.");
            String no=vo.getPidsDeviceNo();
            if(no!=null && no.length()>50)throw new IllegalArgumentException("장비번호는 50자 이하입니다.");
            if(("PLATFORM".equals(area)||"LOBBY".equals(area)) && (isPidsLse(vo.getEqpmntSeCd())||"HSE서버".equals(vo.getEqpmntSeCd())||"HSE".equalsIgnoreCase(vo.getEqpmntSeCd())))
                throw new IllegalArgumentException("HSE/LSE 서버는 표시장치로 분류할 수 없습니다.");
            // LSE is derived from the same station; no client-supplied linkage is stored.
            monitoringMapper.savePidsMetadata(vo);
        }
        String sys=vo.getLinkSysCd();
        // Old clients do not submit the manual fields: preserve previously saved metadata.
        boolean saveMeta=("SCADA_SEC".equals(sys)&&vo.getLocationKind()!=null)||("PBX".equals(sys)&&vo.getPbxKind()!=null)||("EMS_PIDS".equals(sys)&&vo.getPidsCctvLink()!=null);
        if(saveMeta){
            if("SCADA_SEC".equals(sys)){
                if(!Arrays.asList("","STATION","TRACK").contains(vo.getLocationKind()))throw new IllegalArgumentException("위치 유형을 확인해 주세요.");
                if("TRACK".equals(vo.getLocationKind())&&blank(vo.getTrackSection()))throw new IllegalArgumentException("선로구간을 입력해 주세요.");
                if(!"TRACK".equals(vo.getLocationKind()))vo.setTrackSection(null);
            }else{vo.setLocationKind(null);vo.setTrackSection(null);vo.setAccessZone(null);}
            if("PBX".equals(sys)){if(!Arrays.asList("","EXCHANGE","CONTROL").contains(vo.getPbxKind()))throw new IllegalArgumentException("설비 구분을 확인해 주세요.");}
            else vo.setPbxKind(null);
            if(!"EMS_PIDS".equals(sys)){vo.setPidsCctvLink(null);vo.setPidsClockLink(null);vo.setPidsFireLink(null);vo.setPidsTrainLink(null);}
            for(String v:new String[]{vo.getTrackSection(),vo.getAccessZone(),vo.getPidsCctvLink(),vo.getPidsClockLink(),vo.getPidsFireLink(),vo.getPidsTrainLink()})if(v!=null&&v.length()>200)throw new IllegalArgumentException("부가정보는 200자 이하로 입력해 주세요.");
            monitoringMapper.saveFacilityMetadata(vo);
        }
        if (transmission) {
            Map<String,Object> ref=snmpKey(ems,key);
            if (vo.getDeviceCheck()==10) monitoringMapper.deleteSnmpConfig(ref);
            else monitoringMapper.upsertSnmpConfig(transmissionSnmp);
        }
        return Long.valueOf(1L);
    }

    @Override public void deleteEquipment(Long sn, String actorId) {
        throw new IllegalArgumentException("일련번호가 아니라 EMS ID와 장비 ID로 삭제해야 합니다.");
    }

    /**
     * 장비 기본정보를 논리 삭제한다. SNMP, WEB 부가정보 및 장애 이력은 보존한다.
     * @param ems EMS ID @param key 장비 ID @param actorId 로그인 사용자 ID
     * @return 없음
     */
    @Override
    @Transactional(rollbackFor=Exception.class)
    public void deleteEquipmentByKey(int ems, String key, String actorId) {
        String sys=systemCode(ems);
        kr.co.TRSolution.tnms.common.security.SystemDataScope.requireSystem(sys);
        if (blank(key)) throw new IllegalArgumentException("장비 ID가 필요합니다.");
        Map<String,Object> q=new HashMap<String,Object>();q.put("emsId",ems);q.put("deviceId",key);
        q.put("actorId",actorId);
        if (monitoringMapper.deleteGatewayDevice(q)!=1) throw new IllegalArgumentException("장비가 없거나 이미 삭제되었습니다.");
    }

    /**
     * 전송설비 장비의 PING 심각도 및 SNMP 설정을 조회한다. 비밀번호/커뮤니티는 반환하지 않는다.
     * @param emsId EMS ID @param deviceId 장비 ID
     * @return 화면용 설정(비밀 값은 등록 여부 플래그만 포함)
     */
    @Override
    public Map<String,Object> selectTransmissionSettings(int emsId, String deviceId) {
        if (!"EMS_TX".equals(systemCode(emsId))) throw new IllegalArgumentException("전송설비 장비만 조회할 수 있습니다.");
        SystemDataScope.requireSystem("EMS_TX");
        if (blank(deviceId) || deviceId.length()>50) throw new IllegalArgumentException("장비 ID가 올바르지 않습니다.");
        Map<String,Object> settings=monitoringMapper.selectTransmissionSettings(snmpKey(emsId,deviceId));
        if (settings==null) throw new IllegalArgumentException("조회할 장비가 없습니다.");
        return settings;
    }

    /**
     * 전송설비 등록방법별 SNMP 입력을 검증하고 기존 접속정보와 병합한다.
     * PING은 SNMP 레코드를 저장하지 않으며 심각도만 기본정보에 설정한다.
     * @param vo 화면에서 전달한 등록/수정 정보
     * @param emsId EMS ID @param deviceId 장비 ID @param actorId 작성자 ID
     * @return SNMP 등록/수정용 Map, PING이면 null
     */
    private Map<String,Object> prepareTransmissionSnmp(EquipmentVO vo, int emsId, String deviceId, String actorId) {
        Integer method=vo.getDeviceCheck();
        if (method==null || (method!=2 && method!=3 && method!=10))
            throw new IllegalArgumentException("전송설비의 등록방법은 PING, SNMPv2c, SNMPv3 중 선택해 주세요.");
        if (method==10) {
            Integer level=vo.getPingLevel();
            if (level==null || level<0 || level>4) throw new IllegalArgumentException("PING 심각도를 선택해 주세요.");
            return null;
        }
        vo.setPingLevel(null); // SNMP 장비에서 PING 심각도는 사용하지 않음.
        Map<String,Object> result=snmpKey(emsId,deviceId);
        result.put("actorId",actorId);
        Map<String,Object> saved=monitoringMapper.selectSnmpForSave(result);
        int oldMethod=intValue(saved==null?null:saved.get("existingCheck"), -1);
        if (method==2) {
            String community=trimToNull(vo.getV2Community());
            if (community==null && oldMethod==2 && saved!=null) community=trimToNull((String)saved.get("v2Community"));
            if (community==null || community.length()>50) throw new IllegalArgumentException("SNMPv2c Community를 50자 이내로 입력해 주세요.");
            result.put("v2Community",community);
            result.put("v3SecureName",null);
            result.put("v3SecureLevel",null);
            result.put("v3AuthProtocol",null);
            result.put("v3AuthPw",null);
            result.put("v3PrivProtocol",null);
            result.put("v3PrivPw",null);
            return result;
        }
        String user=trimToNull(vo.getV3SecureName());
        if (user==null || user.length()>50) throw new IllegalArgumentException("SNMPv3 사용자명을 50자 이내로 입력해 주세요.");
        Integer level=vo.getV3SecureLevel();
        if (level==null || level<0 || level>2) throw new IllegalArgumentException("SNMPv3 secure_level(0~2)을 선택해 주세요.");
        result.put("v2Community",null);
        result.put("v3SecureName",user);
        result.put("v3SecureLevel",level);
        // 사용자명이 변경되면 기존 계정의 인증/암호화 비밀번호를 새 계정에 자동 승계하지 않는다.
        boolean sameV3User=oldMethod==3 && saved!=null && user.equals(saved.get("v3SecureName"));
        if (level>=1) {
            Integer protocol=vo.getV3AuthProtocol();
            if (protocol==null || protocol<0 || protocol>3) throw new IllegalArgumentException("SNMPv3 인증 알고리즘을 선택해 주세요.");
            String pw=trimToNull(vo.getV3AuthPw());
            if (pw==null && sameV3User && intValue(saved.get("v3SecureLevel"),-1)>=1)
                pw=trimToNull((String)saved.get("v3AuthPw"));
            if (pw==null || pw.length()>50) throw new IllegalArgumentException("SNMPv3 인증 비밀번호를 50자 이내로 입력해 주세요.");
            result.put("v3AuthProtocol",protocol);
            result.put("v3AuthPw",pw);
        } else {
            result.put("v3AuthProtocol",null);
            result.put("v3AuthPw",null);
        }
        if (level==2) {
            Integer protocol=vo.getV3PrivProtocol();
            if (protocol==null || protocol<0 || protocol>3) throw new IllegalArgumentException("SNMPv3 암호화 알고리즘을 선택해 주세요.");
            String pw=trimToNull(vo.getV3PrivPw());
            if (pw==null && sameV3User && intValue(saved.get("v3SecureLevel"),-1)==2)
                pw=trimToNull((String)saved.get("v3PrivPw"));
            if (pw==null || pw.length()>50) throw new IllegalArgumentException("SNMPv3 암호화 비밀번호를 50자 이내로 입력해 주세요.");
            result.put("v3PrivProtocol",protocol);
            result.put("v3PrivPw",pw);
        } else {
            result.put("v3PrivProtocol",null);
            result.put("v3PrivPw",null);
        }
        return result;
    }

    /** SNMP 레코드 복합키 생성. @param emsId EMS ID @param deviceId 장비 ID @return MyBatis용 Map */
    private Map<String,Object> snmpKey(int emsId, String deviceId) {
        Map<String,Object> map=new HashMap<String,Object>();
        map.put("emsId",Integer.valueOf(emsId)); map.put("deviceId",deviceId);
        return map;
    }

    /** 숫자 DB 값을 null 허용 기본값으로 읽기. @param value SQL 숫자 @param fallback 대체값 @return int */
    private int intValue(Object value, int fallback) {
        return value instanceof Number ? ((Number)value).intValue() : fallback;
    }

    /** 입력을 공백 정리하고 비어 있으면 null 반환. @param value 입력값 @return 문자열 또는 null */
    private String trimToNull(String value) {
        return value==null || value.trim().isEmpty() ? null : value.trim();
    }

    private int emsId(String code) { return systemCodes.emsForCode(code); }
    private String systemCode(int id) {
        String code=systemCodes.codeForEms(id);
        if(code==null) throw new IllegalArgumentException("허용되지 않은 EMS ID입니다.");
        return code;
    }

    private void validateSystem(String linkSysCd) {
        if (blank(linkSysCd)) throw new IllegalArgumentException("연계시스템 코드가 필요합니다.");
    }

    /** 신규 CD_SYST_### 식별자를 화면 상태코드 NORMAL/CAUTION/CRITICAL/UNKNOWN으로 변환. */
    private List<kr.co.TRSolution.tnms.setting.vo.CommonCodeVO> dashboardStatusCodes() {
        List<kr.co.TRSolution.tnms.setting.vo.CommonCodeVO> codes = settingMapper.selectCommonCodeList("CD_SYST");
        for (kr.co.TRSolution.tnms.setting.vo.CommonCodeVO code : codes) {
            String id=code.getComCd();
            if ("CD_SYST_001".equals(id)) code.setComCd("CRITICAL");
            else if ("CD_SYST_002".equals(id)) code.setComCd("CAUTION");
            else if ("CD_SYST_003".equals(id)) code.setComCd("NORMAL");
            else if ("CD_SYST_004".equals(id)) code.setComCd("UNKNOWN");
        }
        final List<String> priority = loadStatusPriority();
        codes.sort((a,b) -> Integer.compare(statusOrder(priority, a.getComCd()), statusOrder(priority, b.getComCd())));
        return codes;
    }

    private int statusOrder(List<String> priority, String code) {
        int rank = priority.indexOf(normalizeStatusCode(code));
        return rank < 0 ? priority.size() : rank;
    }

    private String trim(String value) { return value == null || value.trim().length() == 0 ? null : value.trim(); }

    private boolean blank(String value) { return value == null || value.trim().length() == 0; }

    private String normalizeStatusCode(String value) {
        if (value == null) return "";
        String code = value.trim();
        if ("WARNING".equals(code)) return "CAUTION";
        return "OFFLINE".equals(code) ? "UNKNOWN" : code;
    }

    private List<String> loadStatusPriority() {
        UiSettingVO setting = settingMapper.selectUiSetting(STATION_STATUS_PRIORITY);
        if (setting == null || blank(setting.getUiStngVl())) return DEFAULT_STATUS_PRIORITY;
        String[] values = setting.getUiStngVl().split(",");
        List<String> result = new ArrayList<String>();
        Set<String> unique = new HashSet<String>();
        for (String value : values) {
            String code = normalizeStatusCode(value);
            if (DEFAULT_STATUS_PRIORITY.contains(code) && unique.add(code)) result.add(code);
        }
        // 구버전 3개 설정은 저장된 순서를 보존하고 통신단절을 마지막에 추가.
        if (result.size() == 3 && !unique.contains("UNKNOWN")) result.add("UNKNOWN");
        return result.size() == DEFAULT_STATUS_PRIORITY.size() ? result : DEFAULT_STATUS_PRIORITY;
    }


    private void applyEquipmentPriority(List<EquipmentVO> systems, List<String> priority) {
        if (systems == null) return;
        for (EquipmentVO system : systems) {
            system.setSttsCd(resolveStatus(system.getTotalNocs(), system.getNormalNocs(), system.getCautionNocs(),
                    system.getCriticalNocs(), system.getOfflineNocs(), system.getUnknownNocs(), priority));
        }
    }

    private void applyStationPriority(List<StationStatusVO> stations, List<String> priority) {
        if (stations == null) return;
        for (StationStatusVO station : stations) {
            station.setSttsCd(resolveStatus(station.getTotalNocs(), station.getNormalNocs(), station.getCautionNocs(),
                    station.getCriticalNocs(), station.getOfflineNocs(), station.getUnknownNocs(), priority));
        }
    }

    private String resolveStatus(Integer total, Integer normal, Integer caution, Integer critical,
                                 Integer offline, Integer unknown, List<String> priority) {
        if (!positive(total)) return "UNKNOWN";
        // 역사 대표색만 설정 우선순위로 결정. 개별 장비의 실제 장애 상태/건수는 변경하지 않는다.
        for (String code : priority) {
            if ("CRITICAL".equals(code) && positive(critical)) return code;
            if ("CAUTION".equals(code) && positive(caution)) return code;
            if ("NORMAL".equals(code) && positive(normal)) return code;
            if ("UNKNOWN".equals(code) && (positive(offline) || positive(unknown)))
                return positive(offline) ? "OFFLINE" : "UNKNOWN";
        }
        return "UNKNOWN";
    }

    private boolean positive(Integer value) { return value != null && value.intValue() > 0; }
}
