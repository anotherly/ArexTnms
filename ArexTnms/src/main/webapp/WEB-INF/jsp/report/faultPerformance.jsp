<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" %>
<%
request.setAttribute("pageKey", "reports");
request.setAttribute("pageTitle", "장애·성능 보고서");
request.setAttribute("pageDescription", "장애 조치 및 성능 통계를 기간·설비별 보고서로 조회하고 출력합니다.");
%>
<!doctype html>
<html lang="ko">
<head>
  <jsp:include page="/WEB-INF/jsp/common/common-resources.jsp" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/management-screen.css?v=20261010.3" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/figma-management-20261203.css?v=20261203.2" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/report-stage5.css?v=20261204.1" />
</head>
<body class="figma-management report-stage5">
<div class="app">
  <jsp:include page="/WEB-INF/jsp/common/menu.jsp" />
  <main class="main">
    <jsp:include page="/WEB-INF/jsp/common/header.jsp" />
    <section class="content">
      <div id="pageActions" hidden></div>
      <div id="pageBody"></div>
    </section>
  </main>
</div>
<jsp:include page="/WEB-INF/jsp/common/common-scripts.jsp" />
<script src="<%=request.getContextPath()%>/js/tnms/pages/management-common.js?v=20261010.3"></script>
<script src="<%=request.getContextPath()%>/js/tnms/pages/report/fault-performance.js?v=20261222.13"></script>
</body>
</html>
