"""Extrai o ESQUEMA (sem dados) de um projeto Supabase para SQL local, usando apenas SELECT nos catalogos.

Uso:  SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... python3 clone_schema.py <pasta_de_saida>
Depois: psql -f bootstrap.sql, 01_types_seq.sql, 02_tables.sql, 03_constraints.sql, 04_indexes.sql,
        05_functions.sql (com "set check_function_bodies=off;"), 06_triggers.sql, 08_views.sql, 07_grants.sql.
Nunca grava no banco remoto e nunca extrai linhas de dados.
"""
import json, os, sys, urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
TOKEN = os.environ["SUPABASE_ACCESS_TOKEN"]
REF = os.environ["SUPABASE_PROJECT_REF"]

def run(sql):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/database/query/read-only",
                                 data=json.dumps({"query": sql}).encode(),
                                 headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json", "User-Agent": "curl/8.5.0"})
    return json.load(urllib.request.urlopen(req, timeout=120))

SCH="('public','private')"
out=[]
def rows(sql):
    r=run(sql)
    if isinstance(r,dict): raise SystemExit("ERR "+str(r)[:600]+"\nSQL="+sql[:300])
    return r
def qi(x): return '"'+x.replace('"','""')+'"'

# tipos
for r in rows(f"select n.nspname s, t.typname n, array_to_json(array_agg(e.enumlabel order by e.enumsortorder)) l from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid where n.nspname in {SCH} group by 1,2"):
    out.append(f"create type {qi(r['s'])}.{qi(r['n'])} as enum ({', '.join(chr(39)+x.replace(chr(39),chr(39)*2)+chr(39) for x in r['l'])});")
for r in rows(f"select n.nspname s, t.typname n, format_type(t.typbasetype,t.typtypmod) b, t.typnotnull nn, pg_get_expr(t.typdefaultbin,0) d, (select string_agg(pg_get_constraintdef(c.oid),' ') from pg_constraint c where c.contypid=t.oid) ck from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typtype='d' and n.nspname in {SCH}"):
    out.append(f"create domain {qi(r['s'])}.{qi(r['n'])} as {r['b']}{' not null' if r['nn'] else ''}{(' default '+r['d']) if r['d'] else ''}{(' '+r['ck']) if r['ck'] else ''};")
# sequences
for r in rows(f"select schemaname s, sequencename n, data_type, start_value, increment_by, min_value, max_value from pg_sequences where schemaname in {SCH}"):
    out.append(f"create sequence if not exists {qi(r['s'])}.{qi(r['n'])} as {r['data_type']} start {r['start_value']} increment {r['increment_by']} minvalue {r['min_value']} maxvalue {r['max_value']};")
open(os.path.join(OUT, '01_types_seq.sql'),'w').write('\n'.join(out)); out=[]

# tabelas
cols=rows(f"""select n.nspname s, c.relname t, a.attnum, a.attname, format_type(a.atttypid,a.atttypmod) ty, a.attnotnull nn,
 pg_get_expr(d.adbin,d.adrelid) df, a.attgenerated g, a.attidentity idn, c.relkind k
 from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
 left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
 where n.nspname in {SCH} and c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped order by 1,2,3""")
tabs={}
for c in cols: tabs.setdefault((c['s'],c['t']),[]).append(c)
for (s,t),cs in tabs.items():
    lines=[]
    for c in cs:
        l=f"  {qi(c['attname'])} {c['ty']}"
        if c['idn']: l+=f" generated {'always' if c['idn']=='a' else 'by default'} as identity"
        elif c['g']=='s': l+=f" generated always as ({c['df']}) stored"
        elif c['df'] is not None: l+=f" default {c['df']}"
        if c['nn'] and not c['idn']: l+=" not null"
        lines.append(l)
    out.append(f"create table {qi(s)}.{qi(t)} (\n"+",\n".join(lines)+"\n);")
open(os.path.join(OUT, '02_tables.sql'),'w').write('\n'.join(out)); out=[]
print("tabelas",len(tabs))

# constraints
cons=rows(f"select conrelid::regclass::text rel, conname, contype, pg_get_constraintdef(oid) d from pg_constraint where connamespace in (select oid from pg_namespace where nspname in {SCH}) and conrelid<>0 and conrelid in (select c.oid from pg_class c where c.relkind in ('r','p'))")
order={'p':0,'u':1,'c':2,'x':3,'f':4}
for c in sorted(cons,key=lambda x:order.get(x['contype'],9)):
    out.append(f"alter table {c['rel']} add constraint {qi(c['conname'])} {c['d']};")
open(os.path.join(OUT, '03_constraints.sql'),'w').write('\n'.join(out)); out=[]
print("constraints",len(cons))

# indexes sem constraint
ix=rows(f"select pg_get_indexdef(i.indexrelid) d from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in {SCH} and c.relkind in ('r','p') and not exists (select 1 from pg_constraint k where k.conindid=i.indexrelid)")
for r in ix: out.append(r['d']+';')
open(os.path.join(OUT, '04_indexes.sql'),'w').write('\n'.join(out)); out=[]
print("indexes",len(ix))

# funcoes
fn=rows(f"select p.oid::int oid, n.nspname s, p.proname n, pg_get_function_identity_arguments(p.oid) a, pg_get_functiondef(p.oid) d, has_function_privilege('anon',p.oid,'execute') an, has_function_privilege('authenticated',p.oid,'execute') au, has_function_privilege('service_role',p.oid,'execute') sr from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in {SCH} and p.prokind in ('f','p') and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by 2,3")
for r in fn: out.append(r['d'].rstrip()+';\n')
open(os.path.join(OUT, '05_functions.sql'),'w').write('\n'.join(out)); out=[]
g=[]
for r in fn:
    sig=f"{qi(r['s'])}.{qi(r['n'])}({r['a']})"
    # PUBLIC padrao concede execute; replicamos explicitamente por papel
    for role,k in (('anon','an'),('authenticated','au'),('service_role','sr')):
        g.append(f"{'grant' if r[k] else 'revoke'} execute on function {sig} to {role};" if r[k] else f"revoke execute on function {sig} from {role};")
open(os.path.join(OUT, '07_grants.sql'),'w').write('\n'.join(g))
print("funcoes",len(fn))

# triggers
tg=rows(f"select pg_get_triggerdef(t.oid) d from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in {SCH} and c.relkind in ('r','p')")
for r in tg: out.append(r['d']+';')
open(os.path.join(OUT, '06_triggers.sql'),'w').write('\n'.join(out)); out=[]
print("triggers",len(tg))

# views
vw=rows(f"select n.nspname s, c.relname v, pg_get_viewdef(c.oid,true) d, c.relkind k from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in {SCH} and c.relkind in ('v','m')")
for r in vw: out.append(f"create {'materialized ' if r['k']=='m' else ''}view {qi(r['s'])}.{qi(r['v'])} as {r['d'].rstrip().rstrip(';')};")
open(os.path.join(OUT, '08_views.sql'),'w').write('\n'.join(out))
print("views",len(vw))
