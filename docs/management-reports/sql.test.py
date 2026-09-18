"""Read-only PostgreSQL planning and fictional-data tests; not a DataFusion test.
Restricted to multi_rust_dev2. Run from the repository root.
"""
import os,subprocess,urllib.parse
from pathlib import Path
v={}
for l in Path('.env').read_text().splitlines():
 if l.strip() and not l.lstrip().startswith('#') and '=' in l:
  k,x=l.split('=',1);v[k.strip()]=x.strip().strip('"').strip("'")
u=urllib.parse.urlparse(v['DATABASE_URL']);e=os.environ.copy();e['PGPASSWORD']=u.password;e['PGCONNECT_TIMEOUT']='3'
assert u.path == '/multi_rust_dev2', 'Refusing any database except multi_rust_dev2'
def db(sql):
 r=subprocess.run(['psql','-X','-v','ON_ERROR_STOP=1','-h',u.hostname,'-U',u.username,'-d','multi_rust_dev2','-Atc',sql],env=e,text=True,capture_output=True,timeout=5)
 if r.returncode: raise RuntimeError(r.stderr)
 return r.stdout.strip()

import json
sources = {
 'Uc_Osnova': ('rok_2017', {'1':'C.Uctu','3':'Nazov','5':'APNV'}),
 'Uctovnictvo': ('rok_2017', {'2':'Datum','3':'MD','4':'D','account_id':'C.Uctu','8':'Stredisko','11':'Firma'}),
 'Skladova_karta': ('rok_2017', {'2':'C.Skladu','13':'Tovar','7':'Nakupna_cena','8':'Pocet MJ','9':'Hodnota','11':'Dodavatel'}),
 'Prijem_Vydaj': ('rok_2017', {'1':'Datum','3':'Pocet_MJ','4':'Karta'}),
 'Sk_Osnova': ('rok_2017', {'2':'Nazov'}),
 'adresar': ('global', {'1':'Firma'}),
}
ctes=[]
for name,(schema,cols) in sources.items():
 fields=', '.join(['id']+[f'"{k}" AS "{v}"' for k,v in cols.items()])
 ctes.append(f'"{name}" AS (SELECT {fields} FROM "{schema}"."{name}" WHERE NOT deleted)')
ctes.append("""ledger_accounts AS (SELECT id,full_path FROM public.ledger_accounts WHERE NOT deleted AND schema_id=(SELECT id FROM schemas WHERE name='rok_2017'))""")
queries=[]
for path in Path('client-gui2/docs/management-reports').glob('*.json'):
 for q in json.loads(path.read_text())['content']['Dashboard']['queries']:
  sql=q['definition']['sql'].replace('$date_from', "DATE '2017-01-01'").replace('$date_to', "DATE '2017-12-31'")
  sql='WITH '+', '.join(ctes)+(', '+sql[5:] if sql.startswith('WITH ') else ' '+sql)
  queries.append('EXPLAIN '+sql)
db("BEGIN READ ONLY; SET LOCAL statement_timeout='3s'; "+'; '.join(queries)+"; ROLLBACK;")
print('Planned',len(queries),'queries in multi_rust_dev2, read-only; DataFusion preview still required.')

fixtures = [
""" "Uc_Osnova" AS (SELECT * FROM (VALUES (1,'Revenue','V'),(2,'Expense','N'),(3,'Asset','A'),(4,'Duplicate','N'),(4,'Duplicate','N')) v("C.Uctu","Nazov","APNV")) """,
""" "ledger_accounts" AS (SELECT * FROM (VALUES (1,'600'),(2,'500'),(3,'100'),(4,'501')) v(id,full_path)) """,
""" "Uctovnictvo" AS (SELECT * FROM (VALUES
 (1,DATE '2017-01-01',0.0,1000.0,1,'A',1),
 (2,DATE '2017-01-02',400.0,0.0,2,'A',1),
 (3,DATE '2017-02-01',0.0,50.0,2,'A',1),
 (4,DATE '2017-01-02',200.0,0.0,3,'A',1),
 (5,DATE '2017-01-02',999.0,0.0,4,'A',1),
 (6,CAST(NULL AS DATE),0.0,123.0,1,'A',1),
 (7,DATE '2017-02-02',0.0,200.0,1,'A',1)
 ) v(id,"Datum","MD","D","C.Uctu","Stredisko","Firma")) """,
""" "Skladova_karta" AS (SELECT * FROM (VALUES
 (1,1,'Example A',5.0,10.0,1,60.0),(2,1,'Example B',100.0,2.0,2,200.0),
 (3,1,'Example C',5.0,-2.0,1,-10.0),(4,1,'Example D',NULL,3.0,1,NULL),
 (5,1,'Example E',0.0,5.0,1,0.0)
 ) v(id,"C.Skladu","Tovar","Nakupna_cena","Pocet MJ","Dodavatel","Hodnota")) """,
""" "Prijem_Vydaj" AS (SELECT * FROM (VALUES
 (1,DATE '2017-01-01',1.0,1),(2,DATE '2017-12-31',-1.0,2),
 (3,CAST(NULL AS DATE),NULL,4),(4,DATE '2017-12-31',0.0,999)
 ) v(id,"Datum","Pocet_MJ","Karta")) """,
""" "Sk_Osnova" AS (SELECT 1 AS id, 'Example warehouse' AS "Nazov") """,
""" "adresar" AS (SELECT * FROM (VALUES (1,'Example supplier A'),(2,'Example supplier B')) v(id,"Firma")) """
]
statements=[]
for path in Path('client-gui2/docs/management-reports').glob('*.json'):
 for q in json.loads(path.read_text())['content']['Dashboard']['queries']:
  sql=q['definition']['sql'].replace('$date_from', "DATE '2017-01-01'").replace('$date_to', "DATE '2017-12-31'")
  sql='WITH '+', '.join(fixtures)+(', '+sql[5:] if sql.startswith('WITH ') else ' '+sql)
  statements.append("SELECT json_build_object('key', '"+q['key']+"', 'rows', COALESCE(json_agg(row_to_json(fixture_output)), '[]')) FROM ("+sql+") fixture_output")
rows=db("BEGIN READ ONLY; SET LOCAL statement_timeout='3s'; "+'; '.join(statements)+"; ROLLBACK;")
results={item['key']:item['rows'] for item in [json.loads(line) for line in rows.splitlines() if line.startswith('{')]}
assert results['overview']==[dict(entries=6,revenue=1200.0,expenses=350.0,result=850.0,unclassified=1)],results['overview']
assert [r['cumulative_result'] for r in results['cumulative']]==[600,850]
assert results['stock_summary']==[dict(cards=5,positive_cards=4,exposure=260.0,missing_value=1,negative_cards=1)],results['stock_summary']
assert sum(r['exposure'] for r in results['suppliers'])==260
groups={r['inactivity']:r for r in results['inactivity']}
assert groups['4 · Over 180 days']['exposure']==60
assert groups['2 · Within 90 days']['exposure']==200
assert groups['1 · No dated movement for card']['cards']==2
print('All 21 queries executed on fictional CTE fixtures; accounting totals, duplicates, stock exclusions and historical recency assertions passed.')

