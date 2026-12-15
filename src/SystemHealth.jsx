import {useCallback,useEffect,useState} from 'react';
import {supabase} from './lib/supabase';
import {Activity,Database,HardDrive,Users,Building2,RefreshCw,AlertTriangle,CheckCircle2,ShieldCheck} from 'lucide-react';

const fmt=n=>{const v=Number(n||0);if(v<1024)return v+' B';const units=['KB','MB','GB','TB'];let x=v/1024,i=0;while(x>=1024&&i<units.length-1){x/=1024;i++}return x.toFixed(1)+' '+units[i]};
const pct=(used,limit)=>limit?Math.min(100,Math.round(Number(used||0)/Number(limit)*100)):0;
function UsageCard({icon:Icon,title,used,limit,unit='bytes',note}){const p=pct(used,limit);const tone=p>=95?'danger':p>=85?'warning':p>=70?'caution':'good';return <article className="health-card"><div className="health-card-top"><span className="health-icon"><Icon size={18}/></span><span className={'health-state '+tone}>{p}% used</span></div><b>{title}</b><strong>{unit==='bytes'?fmt(used):Number(used||0).toLocaleString()}</strong><div className="health-track"><i className={tone} style={{width:p+'%'}}/></div><small>{limit?fmt(limit)+' free-tier reference limit':note}</small></article>}
export default function SystemHealth(){const[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
const load=useCallback(async()=>{setBusy(true);setError('');try{const{data,error}=await supabase.rpc('platform_usage_snapshot');if(error)throw error;setData(data)}catch(e){setError(e.message||'Could not load system usage.')}finally{setBusy(false)}},[]);
useEffect(()=>{load()},[load]);
const warning=data?[['Database',pct(data.database_bytes,data.database_limit_bytes)],['File storage',pct(data.storage_bytes,data.storage_limit_bytes)]].filter(x=>x[1]>=70):[];
return <section className="system-health">
<div className="section-title"><div><span className="eyebrow">FREE-TIER PROTECTION</span><h2>System health & usage</h2><p>Live database and file-storage snapshot. No paid upgrade or billing action is performed here.</p></div><button className="secondary" onClick={load} disabled={busy}><RefreshCw size={15}/>{busy?'Refreshing…':'Refresh usage'}</button></div>
{error&&<div className="health-alert danger"><AlertTriangle size={17}/><span>{error}</span></div>}
{data&&<><div className="health-banner"><ShieldCheck size={18}/><div><b>Free-plan protection is active</b><small>Application-side quota controls remain in place. Provider-level bandwidth and request consumption must still be checked in provider dashboards.</small></div></div>
{warning.length>0&&<div className="health-alert warning"><AlertTriangle size={17}/><span>Usage warning: {warning.map(x=>x[0]+' '+x[1]+'%').join(', ')}. Review uploads and usage before limits are reached.</span></div>}
<div className="health-grid">
<UsageCard icon={Database} title="Database size" used={data.database_bytes} limit={data.database_limit_bytes}/>
<UsageCard icon={HardDrive} title="File storage" used={data.storage_bytes} limit={data.storage_limit_bytes}/>
<UsageCard icon={Users} title="Registered users" used={data.user_count} note="Monitor against your current Auth plan allowance." unit="count"/>
<UsageCard icon={Building2} title="College workspaces" used={data.college_count} note="Active and registered college records." unit="count"/>
</div>
<div className="section-title space-top"><div><h2>College-wise file storage</h2><p>Storage objects grouped by college workspace.</p></div></div>
<div className="panel">{(data.colleges||[]).map(c=><div className="health-college" key={c.college_id}><div><b>{c.college_name}</b><small>{Number(c.file_count||0).toLocaleString()} files · {fmt(c.storage_bytes)}</small></div><span>{c.quota_bytes?fmt(c.quota_bytes)+' quota':'No college quota set'}</span></div>)}{!data.colleges?.length&&<div className="empty"><b>No college storage records</b></div>}</div>
<div className="health-footnote"><b>Not measured in this snapshot:</b> monthly bandwidth/egress, edge-function invocations, peak concurrent connections and provider request quotas. These require provider-side usage metrics; this page does not pretend to measure them. Last refreshed: {new Date(data.generated_at).toLocaleString()}.</div>
</>}
</section>}
