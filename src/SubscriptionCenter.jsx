import {useCallback,useEffect,useState} from 'react';
import {supabase} from './lib/supabase';
import {CreditCard,QrCode,CheckCircle2,Clock3,XCircle,RefreshCw,Save,ShieldCheck,ArrowUpRight} from 'lucide-react';

const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format((p||0)/100);
const date=v=>v?new Date(v).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—';
const planInfo={
 free:{title:'Free',price:0,storage:'100 MB',features:['Basic library access','Limited uploads','Basic offline access']},
 basic:{title:'Basic',price:10000,storage:'1 GB',features:['Expanded library access','Higher upload capacity','Offline access','Selected advanced features','Standard support']},
 premium:{title:'Premium',price:20000,storage:'5 GB',features:['Full library access','Highest upload capacity','Offline access','All available advanced features','Priority support']}
};
const pill=s=>s==='approved'?'good':s==='pending_verification'?'pending':s==='rejected'?'bad':'neutral';

export default function SubscriptionCenter({profile,platformAdmin,onNotice,onRefresh}) {
 const [plans,setPlans]=useState([]),[payments,setPayments]=useState([]),[current,setCurrent]=useState(null),[settings,setSettings]=useState({upi_id:'6397030578@ptyes',payee_name:'GNC Class'}),[activePayment,setActivePayment]=useState(null),[selected,setSelected]=useState('basic'),[utr,setUtr]=useState(''),[reason,setReason]=useState({}),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const load=useCallback(async()=>{
  setLoading(true);
  try {
   const tasks=[
    supabase.from('subscription_plans').select('*').eq('active',true).order('monthly_price_paise'),
    supabase.from('payment_settings').select('upi_id,payee_name').eq('id',true).maybeSingle(),
    platformAdmin?supabase.from('subscription_payments').select('*, colleges(name), subscription_plans(name)').order('created_at',{ascending:false}).limit(100):supabase.from('subscription_payments').select('*').order('created_at',{ascending:false}).limit(30),
    platformAdmin?Promise.resolve({data:null,error:null}):supabase.from('college_subscriptions').select('*').eq('college_id',profile.college_id).maybeSingle()
   ];
   const [p,s,pay,c]=await Promise.all(tasks);
   const err=[p,s,pay,c].find(x=>x.error)?.error;if(err)throw err;
   setPlans(p.data||[]);if(s.data)setSettings(s.data);setPayments(pay.data||[]);setCurrent(c.data||null);
   setActivePayment((pay.data||[]).find(x=>x.status==='awaiting_payment')||null);
  } catch(e){onNotice?.({text:e.message||'Unable to load subscription details.',type:'error'});}
  finally{setLoading(false);}
 },[platformAdmin,profile.college_id,onNotice]);
 useEffect(()=>{load()},[load]);
 const startPayment=async()=>{
  setBusy(true);
  try{
   const {data,error}=await supabase.rpc('create_subscription_payment',{p_plan_code:selected});
   if(error)throw error;
   const row=Array.isArray(data)?data[0]:data;
   if(!row)throw Error('Payment order could not be created.');
   setActivePayment({id:row.payment_id,order_reference:row.order_reference,amount_paise:row.amount_paise,plan_code:selected,upi_id:row.upi_id,payee_name:row.payee_name,status:'awaiting_payment'});
   setUtr('');
   await load();
  }catch(e){onNotice?.({text:e.message,type:'error'});}
  finally{setBusy(false);}
 };
 const submitUtr=async()=>{
  setBusy(true);
  try{const {error}=await supabase.rpc('submit_subscription_utr',{p_payment_id:activePayment.id,p_utr:utr.trim()});if(error)throw error;onNotice?.({text:'UTR submitted. Subscription will activate after Super Admin verification.',type:'success'});setActivePayment(null);setUtr('');await load();}
  catch(e){onNotice?.({text:e.message,type:'error'});}
  finally{setBusy(false);}
 };
 const review=async(item,approve)=>{
  setBusy(true);
  try{const {error}=await supabase.rpc('review_subscription_payment',{p_payment_id:item.id,p_approve:approve,p_reason:reason[item.id]||null});if(error)throw error;onNotice?.({text:approve?'Payment approved and subscription activated.':'Payment rejected.',type:'success'});await load();onRefresh?.();}
  catch(e){onNotice?.({text:e.message,type:'error'});}
  finally{setBusy(false);}
 };
 const saveSettings=async()=>{
  setBusy(true);
  try{const {error}=await supabase.from('payment_settings').update({upi_id:settings.upi_id.trim(),payee_name:settings.payee_name.trim(),updated_at:new Date().toISOString()}).eq('id',true);if(error)throw error;onNotice?.({text:'UPI payment settings updated.',type:'success'});}
  catch(e){onNotice?.({text:e.message,type:'error'});}
  finally{setBusy(false);}
 };
 const cardStyle={border:'1px solid #e7eaf2',borderRadius:15,padding:18,background:'#fff'};
 if(loading)return <section className="panel" style={cardStyle}>Loading subscription details…</section>;
 if(platformAdmin)return <section style={{display:'grid',gap:16}}>
  <div className="section-title"><div><h2>Subscription payments</h2><p>Verify UPI payments and manage the platform payment destination.</p></div><button className="secondary" onClick={load}><RefreshCw size={15}/> Refresh</button></div>
  <div className="panel" style={cardStyle}><h3>UPI payment settings</h3><p className="muted">The UPI ID is encoded into each amount-specific QR. No payment screenshot is collected.</p><div style={{display:'grid',gap:10,maxWidth:520}}><label>UPI ID<input value={settings.upi_id} onChange={e=>setSettings(v=>({...v,upi_id:e.target.value}))}/></label><label>Payee name<input value={settings.payee_name} onChange={e=>setSettings(v=>({...v,payee_name:e.target.value}))}/></label><button className="primary" disabled={busy||!settings.upi_id.trim()||!settings.payee_name.trim()} onClick={saveSettings}><Save size={15}/> Save payment settings</button></div></div>
  <div className="panel" style={cardStyle}><h3>Payment requests</h3>{payments.length?payments.map(item=><article key={item.id} style={{padding:'15px 0',borderTop:'1px solid #edf0f5',display:'grid',gap:8}}>
   <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><b>{item.colleges?.name||'College'} · {planInfo[item.plan_code]?.title||item.plan_code}</b><span className={'status '+pill(item.status)}>{item.status.replaceAll('_',' ')}</span></div>
   <div className="muted" style={{fontSize:12}}>Amount: {money(item.amount_paise)} · UTR: {item.utr||'Not submitted'} · Order: {item.order_reference} · {date(item.created_at)}</div>
   {item.status==='pending_verification'&&<><label>Rejection reason (only if rejecting)<input value={reason[item.id]||''} onChange={e=>setReason(v=>({...v,[item.id]:e.target.value}))} placeholder="Optional reason"/></label><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="approve" disabled={busy} onClick={()=>review(item,true)}><CheckCircle2 size={15}/> Verify & activate</button><button className="reject" disabled={busy} onClick={()=>review(item,false)}><XCircle size={15}/> Reject</button></div></>}
  </article>):<p className="muted">No payment requests yet.</p>}</div>
 </section>;
 return <section style={{display:'grid',gap:18}}>
  <div className="section-title"><div><h2>My Subscription</h2><p>Choose a plan, pay through UPI and track verification.</p></div><button className="secondary" onClick={load}><RefreshCw size={15}/> Refresh</button></div>
  <div className="panel" style={cardStyle}><div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><div><span className="eyebrow">CURRENT PLAN</span><h2 style={{margin:'6px 0'}}>{current?.plan_code?planInfo[current.plan_code]?.title||current.plan_code:'Free'}</h2><p className="muted">{current?.status==='active'?'Active until '+date(current.current_period_end):'Free access'}</p></div><span className={'status '+(current?.status==='active'?'active':'neutral')}>{current?.status||'free'}</span></div></div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
   {plans.map(plan=>{const info=planInfo[plan.code]||{title:plan.name,features:[]};return <article key={plan.code} style={{...cardStyle,border:plan.code==='premium'?'1px solid #8bc7a3':'1px solid #e7eaf2',display:'grid',gap:10}}>
    <div><span className="eyebrow">{plan.code==='premium'?'ALL BENEFITS':plan.code==='basic'?'ESSENTIAL UPGRADE':'START HERE'}</span><h3 style={{margin:'7px 0'}}>{plan.name}</h3><div style={{fontSize:26,fontWeight:800}}>{money(plan.monthly_price_paise)}<small style={{fontSize:12,fontWeight:500,color:'#8993a5'}}> / month</small></div><small className="muted">{info.storage||'Plan storage'}</small></div>
    <ul style={{paddingLeft:18,margin:0,lineHeight:1.8,fontSize:12}}>{info.features.map(f=><li key={f}>{f}</li>)}</ul>
    {plan.code==='free'?<span className="status active">No payment required</span>:<button className="primary" disabled={busy||!!activePayment||current?.plan_code===plan.code&&current?.status==='active'} onClick={()=>{setSelected(plan.code);startPaymentFor(plan.code)}}>Choose {plan.name}</button>}
   </article>})}
  </div>
  {activePayment&&<div className="panel" style={{...cardStyle,display:'grid',gap:12}}><div><span className="eyebrow">PAYMENT ORDER</span><h3 style={{margin:'5px 0'}}>Pay {money(activePayment.amount_paise)}</h3><p className="muted">Order reference: {activePayment.order_reference}</p></div>
   <div style={{display:'flex',gap:20,alignItems:'center',flexWrap:'wrap'}}><img alt="UPI payment QR" width="210" height="210" style={{border:'1px solid #e5e8ef',borderRadius:12}} src={'https://api.qrserver.com/v1/create-qr-code/?size=240x240&data='+encodeURIComponent('upi://pay?pa='+encodeURIComponent(activePayment.upi_id||settings.upi_id)+'&pn='+encodeURIComponent(activePayment.payee_name||settings.payee_name)+'&am='+(activePayment.amount_paise/100).toFixed(2)+'&cu=INR&tr='+encodeURIComponent(activePayment.order_reference)+'&tn='+encodeURIComponent('GNC Class '+activePayment.plan_code+' monthly'))}/><div style={{display:'grid',gap:7}}><b>{activePayment.upi_id||settings.upi_id}</b><b>{money(activePayment.amount_paise)}</b><small className="muted">Scan with any UPI app. Complete the payment, then enter the UTR below.</small></div></div>
   <label>UPI UTR / Transaction ID<input value={utr} onChange={e=>setUtr(e.target.value)} placeholder="Enter transaction reference" autoComplete="off"/></label><button className="primary" disabled={busy||utr.trim().length<8} onClick={submitUtr}>Submit payment reference <ArrowUpRight size={15}/></button>
  </div>}
  <div className="panel" style={cardStyle}><h3>Payment history</h3>{payments.length?payments.map(p=><div key={p.id} style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',padding:'12px 0',borderTop:'1px solid #edf0f5'}}><span><b>{planInfo[p.plan_code]?.title||p.plan_code}</b><small className="muted" style={{display:'block'}}>{date(p.created_at)} · {p.utr||p.order_reference}</small></span><span style={{textAlign:'right'}}><b>{money(p.amount_paise)}</b><small className={'status '+pill(p.status)} style={{display:'block',marginTop:4}}>{p.status.replaceAll('_',' ')}</small></span></div>):<p className="muted">No payments yet.</p>}</div>
 </section>;
 function startPaymentFor(code){setSelected(code);setBusy(true);supabase.rpc('create_subscription_payment',{p_plan_code:code}).then(async({data,error})=>{if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(!row)throw Error('Payment order could not be created.');setActivePayment({id:row.payment_id,order_reference:row.order_reference,amount_paise:row.amount_paise,plan_code:code,upi_id:row.upi_id,payee_name:row.payee_name,status:'awaiting_payment'});setUtr('');}).catch(e=>onNotice?.({text:e.message,type:'error'})).finally(()=>setBusy(false));}
}
