package kr.co.TRSolution.tnms.facility.web;

import java.util.HashMap;
import java.util.Map;
import javax.annotation.Resource;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.ModelAndView;
import kr.co.TRSolution.tnms.common.BaseController;
import kr.co.TRSolution.tnms.fault.service.FaultService;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

@Controller
public class FacilityController extends BaseController {
    @Resource(name="faultService") private FaultService faultService;

    /** 설비 화면의 장애·알림 조회. 기존 권한 인터셉터와 SystemDataScope 적용. */
    @RequestMapping(value="/facility/fault-history.ajax", method=RequestMethod.GET)
    public ModelAndView facilityFaultHistory(@RequestParam Map<String,String> input) {
        try {
            String system=input.get("linkSysCd");
            if(!java.util.Arrays.asList("SCADA_SEC", "VMS", "EMS_TX", "EMS_PIDS", "PBX").contains(system)) return fail("조회할 설비를 확인해 주세요.");
            Map<String,Object> p=new HashMap<String,Object>();
            for(String key:new String[]{"linkSysCd","stnCd","startDt","endDt","grade","keyword","prcsSttsCd","eventYn","page","pageSize","sortKey","sortDir"})
                if(input.containsKey(key)) p.put(key,input.get(key));
            p.put("facilityHistory",Boolean.TRUE);
            if("Y".equals(input.get("recent"))) p.put("facilityRecent",Boolean.TRUE);
            else if(!p.containsKey("page")) p.put("page",1);
            return success(faultService.selectHistory(p));
        } catch(Exception e) { return fail(e.getMessage()==null?"장애이력 조회에 실패했습니다.":e.getMessage()); }
    }

    /** Download exactly the same facility history filters, not the current page. */
    @SuppressWarnings("unchecked")
    @RequestMapping(value="/facility/fault-history-export.ajax",method=RequestMethod.GET)
    public void facilityHistoryExport(@RequestParam Map<String,String> input, javax.servlet.http.HttpServletResponse response) throws Exception {
        String system=input.get("linkSysCd");
        if(!java.util.Arrays.asList("SCADA_SEC","VMS","EMS_TX","EMS_PIDS","PBX").contains(system)){response.sendError(400);return;}
        Map<String,Object> p=new HashMap<String,Object>();
        for(String key:new String[]{"linkSysCd","stnCd","startDt","endDt","grade","keyword","prcsSttsCd","eventYn","sortKey","sortDir"})
            if(input.containsKey(key))p.put(key,input.get(key));
        p.put("facilityHistory",Boolean.TRUE);
        java.util.List<Map<String,Object>> rows=(java.util.List<Map<String,Object>>)faultService.selectHistory(p).get("faults");
        if(rows.size()>1048575){response.sendError(400,"조회기간을 나누어 다운로드해 주세요.");return;}
        org.apache.poi.xssf.streaming.SXSSFWorkbook wb=new org.apache.poi.xssf.streaming.SXSSFWorkbook(100);
        try {
            org.apache.poi.ss.usermodel.Sheet sheet=wb.createSheet("설비 장애이력");
            String[] headers={"NO.","등급","역사","장비명","장애내용","발생시각","해제시각","지속시간(초)","장애상태","처리상태"};
            org.apache.poi.ss.usermodel.Row head=sheet.createRow(0);
            for(int i=0;i<headers.length;i++){head.createCell(i).setCellValue(headers[i]);sheet.setColumnWidth(i,(i==4?42:20)*256);}
            java.text.SimpleDateFormat fmt=new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
            int index=0;
            for(Map<String,Object> r:rows){
                org.apache.poi.ss.usermodel.Row row=sheet.createRow(++index);
                Object start=r.get("dsbltyOcrnDt"), end=r.get("dsbltyEndDt");
                boolean active="1".equals(String.valueOf(r.get("eventYn")));
                Object duration=r.get("facilityDurationSec");
                Object[] values={index,r.get("dsbltyGrdNm"),r.get("stnNm"),r.get("eqpmntNm")==null?r.get("souEqpmntId"):r.get("eqpmntNm"),r.get("dsbltyOcrnCn"),start,end,duration,active?"미해제":"0".equals(String.valueOf(r.get("eventYn")))?"해제":"미확인",r.get("prcsSttsNm")};
                for(int i=0;i<values.length;i++){Object v=values[i];org.apache.poi.ss.usermodel.Cell c=row.createCell(i);if(v instanceof Number)c.setCellValue(((Number)v).doubleValue());else c.setCellValue(v==null?"":v instanceof java.util.Date?fmt.format((java.util.Date)v):String.valueOf(v));}
            }
            response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            response.setHeader("Content-Disposition","attachment; filename*=UTF-8''"+java.net.URLEncoder.encode("TNMS_설비_장애이력.xlsx","UTF-8").replace("+","%20"));
            wb.write(response.getOutputStream());response.getOutputStream().flush();
        }finally{wb.dispose();wb.close();}
    }

    @RequestMapping(value = "/facility/transmission.do", method = RequestMethod.GET)
    public String transmission() { return "facility/transmission"; }

    @RequestMapping(value = "/facility/pids.do", method = RequestMethod.GET)
    public String pids() { return "facility/pids"; }

    @RequestMapping(value = "/facility/pbx.do", method = RequestMethod.GET)
    public String pbx() { return "facility/pbx"; }

    @RequestMapping(value = "/facility/cctv.do", method = RequestMethod.GET)
    public String cctv() { return "facility/cctv"; }

    @RequestMapping(value = "/facility/scada.do", method = RequestMethod.GET)
    public String scada() { return "facility/scada"; }
}
