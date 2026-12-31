<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" %>
<%
request.setAttribute("pageKey", "applications");
request.setAttribute("pageTitle", "계정 신청 현황");
request.setAttribute("pageDescription", "사용자 계정 사용 신청을 검토하고 승인·반려합니다.");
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
        <div><h1>계정 신청 현황</h1><p>사용자 계정 사용 신청을 검토하고 승인·반려합니다.</p></div>
        <div class="actions page-actions" id="pageActions"></div>
      </div>
      <div id="pageBody"></div>
    </section>
  </main>
</div>
<jsp:include page="/WEB-INF/jsp/common/common-scripts.jsp" />
<script src="<%=request.getContextPath()%>/js/tnms/pages/user/applications.js?v=20261222.13"></script>
</body>
</html>
