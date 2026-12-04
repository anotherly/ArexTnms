<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" %>
<%
request.setAttribute("pageKey", "faultHistory");
request.setAttribute("pageTitle", "장애이력·조치");
request.setAttribute("pageDescription", "발생·해제된 장애와 장비 및 사용자 조치이력을 조회합니다.");
%>
<!doctype html>
<html lang="ko">
<head>
  <jsp:include page="/WEB-INF/jsp/common/common-resources.jsp" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/management-screen.css?v=20261106.4" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/figma-management-20261203.css?v=20261203.2" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/fault-stage3.css?v=20261203.11" />
</head>
<body class="figma-management fault-stage3 fault-stage3-history">
<div class="app">
  <jsp:include page="/WEB-INF/jsp/common/menu.jsp" />
  <main class="main">
    <jsp:include page="/WEB-INF/jsp/common/header.jsp" />
    <section class="content">
      <div class="heading">
        <div><h1>장애이력·조치</h1><p>발생·해제된 장애와 장비 및 사용자 조치이력을 조회합니다.</p></div>
        <div class="actions page-actions" id="pageActions"></div>
      </div>
      <div id="pageBody"></div>
    </section>
  </main>
</div>
<jsp:include page="/WEB-INF/jsp/common/common-scripts.jsp" />
<script src="<%=request.getContextPath()%>/js/tnms/pages/management-common.js?v=20261106.4"></script>
<script src="<%=request.getContextPath()%>/js/tnms/pages/fault/grade-edit.js?v=20261203.11"></script>
<script src="<%=request.getContextPath()%>/js/tnms/pages/fault/history.js?v=20261203.11"></script>
</body>
</html>
