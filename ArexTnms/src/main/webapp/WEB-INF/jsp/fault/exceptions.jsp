<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" %>
<%
request.setAttribute("pageKey", "exceptions");
request.setAttribute("pageTitle", "장애 예외설정");
request.setAttribute("pageDescription", "예외 그룹의 제외유형에 따라 장애 또는 통신단절 표출을 제외합니다.");
%>
<!doctype html>
<html lang="ko">
<head>
  <jsp:include page="/WEB-INF/jsp/common/common-resources.jsp" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/management-screen.css?v=20261106.4" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/figma-management-20261203.css?v=20261203.2" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/fault-stage3.css?v=20261214.4" />
</head>
<body class="figma-management fault-stage3 fault-stage3-exceptions">
<div class="app">
  <jsp:include page="/WEB-INF/jsp/common/menu.jsp" />
  <main class="main">
    <jsp:include page="/WEB-INF/jsp/common/header.jsp" />
    <section class="content">
      <div class="heading">
        <div><h1>장애 예외설정</h1><p>예외 그룹의 제외유형에 따라 장애 또는 통신단절 표출을 제외합니다.</p></div>
        <div class="actions page-actions" id="pageActions"></div>
      </div>
      <div id="pageBody"></div>
    </section>
  </main>
</div>
<jsp:include page="/WEB-INF/jsp/common/common-scripts.jsp" />
<script src="<%=request.getContextPath()%>/js/tnms/pages/management-common.js?v=20261106.4"></script>
<script src="<%=request.getContextPath()%>/js/tnms/pages/fault/exceptions.js?v=20261222.10"></script>
</body>
</html>
