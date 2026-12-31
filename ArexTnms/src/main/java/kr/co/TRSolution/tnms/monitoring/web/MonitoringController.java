package kr.co.TRSolution.tnms.monitoring.web;

import javax.annotation.Resource;
import javax.servlet.http.HttpServletRequest;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.ModelAndView;

import kr.co.TRSolution.tnms.audit.service.AuditService;
import kr.co.TRSolution.tnms.common.BaseController;
import kr.co.TRSolution.tnms.common.util.ClientIpUtil;
import kr.co.TRSolution.tnms.monitoring.service.MonitoringService;
import kr.co.TRSolution.tnms.gateway.service.GatewayLiveService;
import kr.co.TRSolution.tnms.monitoring.vo.EquipmentVO;
import kr.co.TRSolution.tnms.user.vo.UserVO;

@Controller
public class MonitoringController extends BaseController {
    @Resource(name = "monitoringService") private MonitoringService monitoringService;
    @Resource(name = "gatewayLiveService") private GatewayLiveService gatewayLiveService;
    @Resource(name = "auditService") private AuditService auditService;

    @RequestMapping(value = "/main/dashboard-data.ajax", method = RequestMethod.GET)
    public ModelAndView dashboard(@RequestParam(value="mapAlerts", defaultValue="N") String mapAlerts) {
        try {
            java.util.Map<String,Object> result = monitoringService.selectDashboard();
            if ("Y".equals(mapAlerts)) {
                java.util.Map<String,Object> scope = gatewayLiveService.scope(null);
                scope.put("live", Boolean.TRUE);
                scope.put("todayOnly", Boolean.FALSE);
                try {
                    result.put("mapAlerts", processMapper.selectDashboardMapAlerts(scope));
                } catch (org.springframework.dao.DataAccessException ex) {
                    org.slf4j.LoggerFactory.getLogger(MonitoringController.class).warn("Map alert lookup failed", ex);
                    result.put("mapAlertsError", Boolean.TRUE);
                }
            }
            return success(result);
        }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/main/dashboard-fault-analytics.ajax", method = RequestMethod.GET)
    public ModelAndView dashboardFaultAnalytics() {
        try { return success(gatewayLiveService.dashboardFaultAnalytics()); }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/main/dashboard-station.ajax", method = RequestMethod.GET)
    public ModelAndView dashboardStation(@RequestParam("stnCd") String stnCd) {
        try { return success(monitoringService.selectStationSystemSummary(stnCd)); }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/main/dashboard-system-stations.ajax", method = RequestMethod.GET)
    public ModelAndView dashboardSystemStations(@RequestParam("linkSysCd") String linkSysCd) {
        try {
            EquipmentVO searchVO = new EquipmentVO();
            searchVO.setLinkSysCd(linkSysCd);
            return success(monitoringService.selectStationSummary(searchVO));
        } catch (Exception e) { return fail(message(e)); }
    }

    @Resource(name = "systemCodeRegistry") private kr.co.TRSolution.tnms.gateway.service.SystemCodeRegistry systemCodes;
    @Resource(name = "webFaultProcessMapper") private kr.co.TRSolution.tnms.fault.mapper.WebFaultProcessMapper processMapper;

    /** Dashboard station panel: unhandled active faults and current device state. */
    @RequestMapping(value = "/main/dashboard-system-detail.ajax", method = RequestMethod.GET)
    public ModelAndView dashboardSystemDetail(@RequestParam("linkSysCd") String linkSysCd,
                                               @RequestParam("stnCd") String stnCd) {
        try {
            if (stnCd == null || stnCd.trim().isEmpty() || linkSysCd == null || linkSysCd.trim().isEmpty())
                throw new IllegalArgumentException("시스템 및 역사코드가 필요합니다.");
            kr.co.TRSolution.tnms.common.security.SystemDataScope.requireSystem(linkSysCd);
            EquipmentVO query = new EquipmentVO(); query.setLinkSysCd(linkSysCd); query.setStnCd(stnCd);
            java.util.Map<String,Object> args = new java.util.HashMap<String,Object>();
            args.put("linkSysCd",linkSysCd); args.put("stnCd",stnCd);
            java.util.Map<String,Object> scoped = gatewayLiveService.scope(args);
            java.util.List<java.util.Map<String,Object>> faults = new java.util.ArrayList<java.util.Map<String,Object>>(gatewayLiveService.activeFaults(args));
            faults.addAll(processMapper.selectWebThresholdFaults(scoped));
            java.util.Map<String,Object> result = new java.util.HashMap<String,Object>();
            result.put("emsId",systemCodes.emsForCode(linkSysCd));
            result.put("devices",gatewayLiveService.devices(query));
            result.put("faults",faults);
            return success(result);
        } catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/facility/data.ajax", method = RequestMethod.GET)
    public ModelAndView facility(@ModelAttribute EquipmentVO searchVO) {
        try { return success(monitoringService.selectFacility(searchVO)); }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/facility/detail.ajax", method = RequestMethod.GET)
    public ModelAndView detail(@RequestParam("eqpmntSn") Long eqpmntSn) {
        try { return success(monitoringService.selectEquipment(eqpmntSn)); }
        catch (Exception e) { return fail(message(e)); }
    }

    /** 실데이터 장비의 복합키 조회. 기존 웹 장비 일련번호와 혼용하지 않습니다. */
    @RequestMapping(value = "/facility/gateway-detail.ajax", method = RequestMethod.GET)
    public ModelAndView gatewayDetail(@RequestParam("emsId") Integer emsId,
                                       @RequestParam("deviceId") String deviceId) {
        try { return success(monitoringService.selectFacilityEquipment(emsId.intValue(), deviceId)); }
        catch (Exception e) { return fail(message(e)); }
    }

    /** 전송설비 장비 설정 조회(비밀번호와 community 반환 금지). @param emsId EMS ID @param deviceId 장비 ID @return 화면용 설정 */
    @RequestMapping(value = "/facility/transmission-settings.ajax", method = RequestMethod.GET)
    public ModelAndView transmissionSettings(@RequestParam("emsId") int emsId,
                                              @RequestParam("deviceId") String deviceId) {
        try { return success(monitoringService.selectTransmissionSettings(emsId, deviceId)); }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/facility/save.ajax", method = RequestMethod.POST)
    public ModelAndView save(@ModelAttribute EquipmentVO equipmentVO, HttpServletRequest request) {
        UserVO actor = loginUser(request);
        try {
            Long sn = monitoringService.saveEquipment(equipmentVO, actor.getUserId());
            auditService.record(actor, ClientIpUtil.getClientIp(request), "설비관리",
                equipmentVO.getGatewayDeviceId() == null || equipmentVO.getGatewayDeviceId().trim().isEmpty() ? "REG" : "MDFCN",
                equipmentVO.getEmsId() + ":" + equipmentVO.getEqpmntMngNo(), "장비 정보 저장", "SUCCESS");
            return success("장비 정보를 저장했습니다.", sn);
        } catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value="/facility/gateway-delete.ajax",method=RequestMethod.POST)
    public ModelAndView gatewayDelete(@RequestParam("emsId") int emsId,@RequestParam("deviceId") String deviceId,HttpServletRequest request){
        UserVO actor=loginUser(request);
        try {
            monitoringService.deleteEquipmentByKey(emsId,deviceId,actor.getUserId());
            auditService.record(actor,ClientIpUtil.getClientIp(request),"설비관리","DEL",emsId+":"+deviceId,"장비 삭제","SUCCESS");
            return success("장비를 삭제했습니다.",null);
        } catch(Exception e){return fail(message(e));}
    }
    @RequestMapping(value="/facility/delete.ajax",method=RequestMethod.POST)
    public ModelAndView legacyDelete(@RequestParam("eqpmntSn") Long sn){
        return fail("구형 EQPMNT_SN 삭제는 지원하지 않습니다. EMS ID와 장비 ID를 사용하세요.");
    }

    private String message(Exception e) { return e.getMessage() == null ? "처리 중 오류가 발생했습니다." : e.getMessage(); }
}
