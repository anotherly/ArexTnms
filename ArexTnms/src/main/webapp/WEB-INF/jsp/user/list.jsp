<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" %>
<%
request.setAttribute("pageKey", "users");
request.setAttribute("pageTitle", "운영관리 > 계정관리");
request.setAttribute("pageDescription", "계정 신청부터 승인·계정 관리까지 한 화면에서 처리합니다.");
%>
<!doctype html>
<html lang="ko">
<head>
  <jsp:include page="/WEB-INF/jsp/common/common-resources.jsp" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/figma-management-20261203.css?v=20261203.2" />
  <link rel="stylesheet" href="<%=request.getContextPath()%>/css/tnms/operations-stage6.css?v=20261204.1" />
</head>
<body class="figma-management stage6-users">
<div class="app">
  <jsp:include page="/WEB-INF/jsp/common/menu.jsp" />
  <main class="main">
    <jsp:include page="/WEB-INF/jsp/common/header.jsp" />
    <section class="content">
      <div class="heading">
        <div class="stage6-sr-only"><h1>계정관리</h1></div>
        <div class="actions page-actions" id="pageActions"></div>
      </div>
      <div id="pageBody"></div>
    </section>
  </main>
</div>
<jsp:include page="/WEB-INF/jsp/common/common-scripts.jsp" />
<script src="<%=request.getContextPath()%>/js/tnms/pages/user/applications.js?v=20261222.13"></script>
<script src="<%=request.getContextPath()%>/js/tnms/pages/user/users.js?v=20261222.13"></script>
</body>
</html>
