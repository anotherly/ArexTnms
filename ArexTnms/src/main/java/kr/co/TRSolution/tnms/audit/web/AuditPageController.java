package kr.co.TRSolution.tnms.audit.web;

import javax.annotation.Resource;
import javax.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.HashMap;
import java.util.List;
import java.net.URLEncoder;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Row;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.ModelAndView;

import kr.co.TRSolution.tnms.audit.service.AuditService;
import kr.co.TRSolution.tnms.audit.vo.AuditVO;
import kr.co.TRSolution.tnms.common.BaseController;

@Controller
public class AuditPageController extends BaseController {
    @Resource(name = "auditService") private AuditService auditService;
    @RequestMapping(value = "/audit/job-log.do", method = RequestMethod.GET)
    public String jobLog() { return "audit/jobLog"; }

    @RequestMapping(value = "/audit/job-log/list.ajax", method = RequestMethod.GET)
    public ModelAndView list(@ModelAttribute AuditVO searchVO) {
        try {
            long total=auditService.countJobLogs(searchVO);
            int size=Math.max(1,Math.min(100,searchVO.getPageSize()==null?20:searchVO.getPageSize()));
            long page=Math.max(1,Math.min(Math.max(1,(total+size-1)/size),searchVO.getPageIndex()==null?1:searchVO.getPageIndex()));
            searchVO.setPageSize(size);searchVO.setOffset((page-1)*size);
            Map<String,Object> data=new HashMap<String,Object>();data.put("total",total);data.put("page",page);data.put("rows",auditService.selectJobLogList(searchVO));data.put("menus",auditService.selectJobLogMenus());return success(data);
        }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value = "/audit/job-log/detail.ajax", method = RequestMethod.GET)
    public ModelAndView detail(@RequestParam("jobLogSn") Long jobLogSn) {
        try { return success(auditService.selectJobLog(jobLogSn)); }
        catch (Exception e) { return fail(message(e)); }
    }

    @RequestMapping(value="/audit/job-log/excel.do",method=RequestMethod.GET)
    public void excel(@ModelAttribute AuditVO vo,HttpServletResponse response) throws Exception {
        long total=auditService.countJobLogs(vo);
        if(total>1048575){response.sendError(400,"조회기간을 나누어 다운로드해 주세요.");return;}
        SXSSFWorkbook wb=new SXSSFWorkbook(100);
        try{
            Sheet sh=wb.createSheet("작업로그");String[] headers={"No.","로그일련번호","사용자ID","사용자명","접속IP","메뉴","작업구분","대상","로그인일시","작업일시","결과","내용"};
            Row h=sh.createRow(0);for(int i=0;i<headers.length;i++)h.createCell(i).setCellValue(headers[i]);
            vo.setPageSize(500);int index=1;
            for(long off=0;off<total;off+=500){vo.setOffset(off);List<AuditVO> list=auditService.selectJobLogList(vo);for(AuditVO x:list){
                if(index>1048575)throw new IllegalStateException("Excel 최대 행 수 초과");
                Row r=sh.createRow(index);Object[] a={index,x.getJobLogSn(),x.getUserId(),x.getUserNm(),x.getUserIpAddr(),x.getCntnMenuNm(),x.getJobSeCd(),x.getTrgtKeyVal(),x.getLgnDt(),x.getLogCrtDt(),x.getJobRsltCd(),x.getLogCn()};
                for(int c=0;c<a.length;c++)r.createCell(c).setCellValue(a[c]==null?"":String.valueOf(a[c]));index++;
            }}
            response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");response.setHeader("Content-Disposition","attachment; filename*=UTF-8''"+URLEncoder.encode("TNMS_작업로그.xlsx","UTF-8"));wb.write(response.getOutputStream());
        }finally{wb.dispose();wb.close();}
    }
    private String message(Exception e) { return e.getMessage() == null ? "처리 중 오류가 발생했습니다." : e.getMessage(); }
}
