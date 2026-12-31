"""SQLite relational regression with the actual V10 view SELECT (MariaDB DDL/collation adapted)."""
from pathlib import Path
import re
import sqlite3

root = Path(__file__).resolve().parents[1]
sql = (root / 'db/20261222_V10_FAULT_EXCEPTION_EXPLICIT_TYPES.sql').read_text()
select = re.search(r'VIEW vw_tnms_fault_exception_rule AS\s*(SELECT.*?);', sql, re.S).group(1)
db = sqlite3.connect(':memory:')
db.executescript("""
CREATE TABLE web_dsblty_excp_group_info (EXCP_GROUP_SN INTEGER PRIMARY KEY, EXCP_GROUP_NM TEXT, USE_YN TEXT, EXCP_TYPE_CD TEXT);
CREATE TABLE web_dsblty_excp_group_eqpmnt_rel (EXCP_GROUP_SN INTEGER, EMS_ID INTEGER, DEVICE_ID TEXT);
CREATE TABLE web_dsblty_excp_group_type_rel (EXCP_GROUP_SN INTEGER, EMS_ID INTEGER, SOURCE_CD TEXT NOT NULL, EVENT_TYPE TEXT NOT NULL);
INSERT INTO web_dsblty_excp_group_info VALUES
  (1,'empty','Y','FAULT'),(2,'explicit','Y','FAULT'),(3,'disabled','N','FAULT'),
  (4,'offline','Y','OFFLINE'),(5,'wrong EMS','Y','FAULT'),(6,'overlap','Y','FAULT');
INSERT INTO web_dsblty_excp_group_eqpmnt_rel VALUES
  (1,10,'A'),(1,10,'B'),(2,10,'C'),(2,10,'D'),(3,10,'E'),(4,10,'F'),
  (5,10,'G'),(6,10,'B'),(6,10,'C');
INSERT INTO web_dsblty_excp_group_type_rel VALUES
  (2,10,'GW','X'),(2,10,'WEB','CPU_USGRT'),(3,10,'GW','X'),
  (4,10,'GW','X'),(5,11,'GW','X'),(6,10,'GW','Y');
""")
db.execute('CREATE VIEW vw_tnms_fault_exception_rule AS ' + select.replace('COLLATE utf8mb4_unicode_ci','COLLATE NOCASE'))
def excluded(device, source='GW', event_type='X', ems=10):
    return bool(db.execute("""SELECT EXISTS(SELECT 1 FROM vw_tnms_fault_exception_rule R
    WHERE R.ems_id=? AND R.device_id=? AND (R.source_cd IS NULL OR (R.source_cd=? AND R.event_type=?)))""",
    (ems,device,source,event_type)).fetchone()[0])
assert not excluded('A')                  # empty group
assert not excluded('B') and excluded('B',event_type='Y')  # overlap
assert excluded('C') and excluded('D')
assert not excluded('C',event_type='Z')
assert excluded('D','WEB','CPU_USGRT') and not excluded('D','GW','CPU_USGRT')
assert not excluded('E')                  # disabled
assert not excluded('F')                  # OFFLINE isn't FAULT
assert not excluded('G')                  # different EMS
assert not excluded('C',ems=11)
assert db.execute('SELECT COUNT(*) FROM vw_tnms_fault_exception_rule WHERE source_cd IS NULL OR event_type IS NULL').fetchone()[0]==0
db.execute("INSERT INTO web_dsblty_excp_group_type_rel VALUES (1,10,'GW','X')")
assert excluded('A') and excluded('B')
db.execute('DELETE FROM web_dsblty_excp_group_type_rel WHERE EXCP_GROUP_SN=1')
assert not excluded('A') and not excluded('B') and excluded('B',event_type='Y')
db.execute('DELETE FROM web_dsblty_excp_group_type_rel WHERE EXCP_GROUP_SN=2')
assert not excluded('C') and not excluded('D') and excluded('C',event_type='Y')
assert db.execute("SELECT COUNT(*) FROM web_dsblty_excp_group_eqpmnt_rel WHERE EXCP_GROUP_SN=1").fetchone()[0]==2
assert db.execute("""SELECT EXISTS(SELECT 1 FROM web_dsblty_excp_group_eqpmnt_rel R
JOIN web_dsblty_excp_group_info G ON G.EXCP_GROUP_SN=R.EXCP_GROUP_SN AND G.USE_YN='Y' AND G.EXCP_TYPE_CD='OFFLINE'
WHERE R.EMS_ID=10 AND R.DEVICE_ID='F')""").fetchone()[0]==1
print('PASS: zero, explicit, source/EMS scope, disabled, OFFLINE, overlapping groups, add/delete last, no wildcard')
