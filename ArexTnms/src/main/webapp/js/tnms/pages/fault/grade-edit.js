// Fault-page only: preserve source grade and allow explicit restoration.
function faultGradeEditFields(row, codes) {
  const source=String(row.gatewayGrade==null?'':row.gatewayGrade);
  const selected=row.overrideEventGrade==null?'ORIGINAL':String(row.overrideEventGrade);
  const grades=(codes||[]).filter(x=>/^[1-5]$/.test(String(x.gwCd)));
  const origin=grades.find(x=>String(x.gwCd)===source);
  const originLabel=origin?origin.name:source||'-';
  const options='<option value="ORIGINAL" '+(selected==='ORIGINAL'?'selected':'')+'>원본 등급 ('+mgmtE(originLabel)+')</option>'+
    mgmtOptions(grades,'gwCd','name',selected);
  return '<div class="mgmt-field"><label>장애등급 변경</label><select class="input" name="overrideEventGrade" data-original-selection="'+mgmtE(selected)+'" onchange="faultGradeReasonChanged(this)">'+options+'</select></div>'+
    '<div class="mgmt-field"><label>등급 변경 사유</label><input class="input" name="gradeChangeReason" maxlength="1000" placeholder="등급 변경·원본 복원 시 필수"></div>';
}
function faultGradeReasonChanged(select) {
  const reason=select.form && select.form.elements.gradeChangeReason;
  if(reason)reason.required=select.value!==select.dataset.originalSelection;
}
