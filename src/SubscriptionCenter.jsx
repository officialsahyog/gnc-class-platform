import {useCallback,useEffect,useState} from 'react';
import {supabase} from './lib/supabase';
import {CheckCircle2,Clock3,XCircle,RefreshCw,Save,ArrowUpRight,ArrowLeft,Crown,Sparkles,ShieldCheck,HardDrive,Check,LockKeyhole} from 'lucide-react';

const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format((p||0)/100);
const date=v=>v?new Date(v).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—';
const planInfo={
 free:{title:'Free',price:0,storage:'100 MB',features:['Teachers can add resources to the college Library','Students cannot browse shared Library','Private personal uploads · 100 MB storage']},
 basic:{title:'Basic',price:2000,storage:'1 GB',features:['View-only college library','No downloads','No teacher-shared content','1 GB personal storage','Standard support']},
 premium:{title:'Premium',price:5000,storage:'5 GB',features:['Full college library access','Downloads as permitted','Teacher-shared content','5 GB personal storage','Priority support']}
};
const pill=s=>s==='approved'?'good':s==='pending_verification'?'pending':s==='rejected'?'bad':'neutral';

export default function SubscriptionCenter({profile,platformAdmin,onNotice,onRefresh}) {
 const [plans,setPlans]=useState([]),[payments,setPayments]=useState([]),[current,setCurrent]=useState(null),[settings,setSettings]=useState({upi_id:'6397030578@ptyes',payee_name:'GNC Class'}),[activePayment,setActivePayment]=useState(null),[utr,setUtr]=useState(''),[reason,setReason]=useState({}),[members,setMembers]=useState([]),[memberSubs,setMemberSubs]=useState([]),[grantMember,setGrantMember]=useState(''),[grantPlan,setGrantPlan]=useState('basic'),[grantDays,setGrantDays]=useState('30'),[grantReason,setGrantReason]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[view,setView]=useState('plans');
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const tasks=[
    supabase.from('subscription_plans').select('*').eq('active',true).order('monthly_price_paise'),
    supabase.from('payment_settings').select('upi_id,payee_name').eq('id',true).maybeSingle(),
    platformAdmin
     ?supabase.from('subscription_payments').select('*, profiles:member_id(full_name,email), subscription_plans(name)').order('created_at',{ascending:false}).limit(200)
     :supabase.from('subscription_payments').select('*').eq('member_id',profile.id).order('created_at',{ascending:false}).limit(30),
    platformAdmin?supabase.from('member_subscriptions').select('*, profiles:member_id(full_name,email,role)').order('updated_at',{ascending:false}).limit(300):supabase.from('member_subscriptions').select('*').eq('member_id',profile.id).maybeSingle(),
    platformAdmin?supabase.from('profiles').select('id,full_name,email,role,college_id').eq('status','active').in('role',['college_admin','teacher','student']).order('full_name').limit(500):Promise.resolve({data:[],error:null})
   ];
   const [p,s,pay,c,m]=await Promise.all(tasks);const err=[p,s,pay,c,m].find(x=>x.error)?.error;if(err)throw err;
   setPlans(p.data||[]);if(s.data)setSettings(s.data);setPayments(pay.data||[]);setCurrent(platformAdmin?null:c.data||null);setMembers(m.data||[]);setMemberSubs(platformAdmin?(c.data||[]):[]);
   const pending=(pay.data||[]).find(x=>x.status==='awaiting_payment');
   setActivePayment(pending||null);if(pending&&!platformAdmin)setView('payment');
  }catch(e){onNotice?.({text:e.message||'Unable to load subscription details.',type:'error'});}
  finally{setLoading(false);}
 },[platformAdmin,profile.id,onNotice]);
 useEffect(()=>{load()},[load]);
 const cancelPayment=async({returnToPlans=true,quiet=false}={})=>{
  if(!activePayment)return true;
  setBusy(true);
  try{
   const {error}=await supabase.rpc('cancel_subscription_payment',{p_payment_id:activePayment.id});
   if(error)throw error;
   setActivePayment(null);setUtr('');
   if(returnToPlans)setView('plans');
   if(!quiet)onNotice?.({text:'Unpaid payment request cancelled. You can choose another plan now.',type:'success'});
   await load();
   return true;
  }catch(e){onNotice?.({text:e.message||'Could not cancel this payment request.',type:'error'});return false;}
  finally{setBusy(false);}
 };
 const startPayment=async(code)=>{
  setBusy(true);
  try{
   if(activePayment){
    const {error:cancelError}=await supabase.rpc('cancel_subscription_payment',{p_payment_id:activePayment.id});
    if(cancelError)throw cancelError;
    setActivePayment(null);
   }
   const {data,error}=await supabase.rpc('create_subscription_payment',{p_plan_code:code});if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(!row)throw Error('Payment order could not be created.');setActivePayment({id:row.payment_id,order_reference:row.order_reference,amount_paise:row.amount_paise,plan_code:code,upi_id:row.upi_id,payee_name:row.payee_name,status:'awaiting_payment'});setUtr('');setView('payment');
  }
  catch(e){onNotice?.({text:e.message,type:'error'});await load();}
  finally{setBusy(false);}
 };
 const submitUtr=async()=>{
  setBusy(true);try{const {error}=await supabase.rpc('submit_subscription_utr',{p_payment_id:activePayment.id,p_utr:utr.trim()});if(error)throw error;onNotice?.({text:'UTR submitted. Subscription will activate after Super Admin verification.',type:'success'});setActivePayment(null);setUtr('');setView('plans');await load();}
  catch(e){onNotice?.({text:e.message,type:'error'});}finally{setBusy(false);}
 };
 const review=async(item,approve)=>{
  setBusy(true);try{const {error}=await supabase.rpc('review_subscription_payment',{p_payment_id:item.id,p_approve:approve,p_reason:reason[item.id]||null});if(error)throw error;onNotice?.({text:approve?'Member subscription activated.':'Payment rejected.',type:'success'});await load();onRefresh?.();}
  catch(e){onNotice?.({text:e.message,type:'error'});}finally{setBusy(false);}
 };
 const grantMembership=async()=>{if(!grantMember)return onNotice?.({text:'Select a member first.',type:'error'});setBusy(true);try{const {error}=await supabase.rpc('grant_member_subscription',{p_member_id:grantMember,p_plan_code:grantPlan,p_duration_days:Number(grantDays),p_reason:grantReason.trim()||null});if(error)throw error;onNotice?.({text:'Complimentary '+grantPlan.toUpperCase()+' membership granted successfully.',type:'success'});setGrantReason('');await load();onRefresh?.();}catch(e){onNotice?.({text:e.message||'Could not grant membership.',type:'error'});}finally{setBusy(false);}};
 const saveSettings=async()=>{
  setBusy(true);try{const {error}=await supabase.from('payment_settings').update({upi_id:settings.upi_id.trim(),payee_name:settings.payee_name.trim(),updated_at:new Date().toISOString()}).eq('id',true);if(error)throw error;onNotice?.({text:'UPI payment settings updated.',type:'success'});}
  catch(e){onNotice?.({text:e.message,type:'error'});}finally{setBusy(false);}
 };
 const cardStyle={border:'1px solid #e7eaf2',borderRadius:18,padding:18,background:'#fff'};
 if(loading)return <section className="panel" style={cardStyle}>Loading subscription details…</section>;
 if(platformAdmin)return <section style={{display:'grid',gap:16}}>
  <div className="section-title"><div><h2>Member subscriptions</h2><p>Verify UPI payments, grant complimentary memberships and manage billing.</p></div><button className="secondary" onClick={load}><RefreshCw size={15}/> Refresh</button></div>
  <div className="panel" style={cardStyle}><h3>Grant a free membership</h3><p className="muted">Super Admin can grant Basic or Premium without payment. Grants are time-limited and recorded in the audit log.</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:10}}>
   <label>Member<select value={grantMember} onChange={e=>setGrantMember(e.target.value)}><option value="">Select active member...</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name||m.email||m.id} · {m.role}</option>)}</select></label>
   <label>Plan<select value={grantPlan} onChange={e=>setGrantPlan(e.target.value)}><option value="basic">Basic · 1 GB</option><option value="premium">Premium · 5 GB</option></select></label>
   <label>Duration (days)<input type="number" min="1" max="3650" value={grantDays} onChange={e=>setGrantDays(e.target.value)}/></label>
   <label>Reason / note<input value={grantReason} onChange={e=>setGrantReason(e.target.value)} placeholder="Complimentary access / support"/></label>
  </div><button className="primary" style={{marginTop:12}} disabled={busy||!grantMember||!Number(grantDays)||Number(grantDays)>3650} onClick={grantMembership}><Crown size={16}/> Grant membership</button></div>
  <div className="panel" style={cardStyle}><h3>Current memberships</h3>{memberSubs.length?memberSubs.map(ms=><div key={ms.id} style={{padding:"10px 0",borderTop:"1px solid #edf0f5",display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><span><b>{ms.profiles?.full_name||ms.profiles?.email||"Member"} · {(ms.plan_code||"free").toUpperCase()}</b><small style={{display:"block"}}>{ms.grant_source==="super_admin"?"Complimentary grant":"Verified payment"} · Expires {date(ms.current_period_end)}</small></span><span className={"status "+(ms.status==="active"&&new Date(ms.current_period_end)>new Date()?"active":"neutral")}>{ms.status==="active"&&new Date(ms.current_period_end)>new Date()?"ACTIVE":"FREE / EXPIRED"}</span></div>):<p className="muted">No paid memberships are currently recorded.</p>}</div>
  <div className="panel" style={cardStyle}><h3>UPI payment settings</h3><p className="muted">Each member pays their selected monthly amount. No payment screenshot is collected.</p><div style={{display:'grid',gap:10,maxWidth:520}}><label>UPI ID<input value={settings.upi_id} onChange={e=>setSettings(v=>({...v,upi_id:e.target.value}))}/></label><label>Payee name<input value={settings.payee_name} onChange={e=>setSettings(v=>({...v,payee_name:e.target.value}))}/></label><button className="primary" disabled={busy||!settings.upi_id.trim()||!settings.payee_name.trim()} onClick={saveSettings}><Save size={15}/> Save payment settings</button></div></div>
  <div className="panel" style={cardStyle}><h3>Payment requests</h3>{payments.length?payments.map(item=><article key={item.id} style={{padding:'15px 0',borderTop:'1px solid #edf0f5',display:'grid',gap:8}}>
   <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><b>{item.profiles?.full_name||item.profiles?.email||'Member'} · {planInfo[item.plan_code]?.title||item.plan_code}</b><span className={'status '+pill(item.status)}>{item.status.replaceAll('_',' ')}</span></div>
   <div className="muted" style={{fontSize:12}}>Amount: {money(item.amount_paise)} · UTR: {item.utr||'Not submitted'} · Order: {item.order_reference} · {date(item.created_at)}</div>
   {item.status==='pending_verification'&&<><label>Rejection reason (only if rejecting)<input value={reason[item.id]||''} onChange={e=>setReason(v=>({...v,[item.id]:e.target.value}))} placeholder="Optional reason"/></label><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="approve" disabled={busy} onClick={()=>review(item,true)}><CheckCircle2 size={15}/> Verify & activate</button><button className="reject" disabled={busy} onClick={()=>review(item,false)}><XCircle size={15}/> Reject</button></div></>}
  </article>):<p className="muted">No member payment requests yet.</p>}</div>
 </section>;
 const active=current?.status==='active'&&current.current_period_end&&new Date(current.current_period_end)>new Date();
 const currentCode=active?current.plan_code:'free';
 if(view==='payment'&&activePayment)return <section className="subscription-payment-page">
  <button className="subscription-back" onClick={()=>setView('plans')}><ArrowLeft size={17}/> Back to plans</button>
  <div className="subscription-payment-shell">
   <div className="subscription-payment-intro"><span className="subscription-kicker"><LockKeyhole size={14}/> SECURE UPI CHECKOUT</span><h2>Complete your<br/><em>subscription.</em></h2><p>You're one step away from unlocking your {planInfo[activePayment.plan_code]?.title||activePayment.plan_code} membership.</p><div className="subscription-order-summary"><span>{planInfo[activePayment.plan_code]?.title||activePayment.plan_code} plan</span><b>{money(activePayment.amount_paise)} <small>/ month</small></b><small>Personal storage: {planInfo[activePayment.plan_code]?.storage}</small></div></div>
   <div className="subscription-checkout-card"><div className="checkout-card-head"><span><ShieldCheck size={17}/> UPI payment</span><span className="checkout-step">STEP 1 OF 2</span></div>
    <div className="checkout-qr"><img alt="UPI payment QR" width="210" height="210" src={'https://api.qrserver.com/v1/create-qr-code/?size=240x240&data='+encodeURIComponent('upi://pay?pa='+encodeURIComponent(activePayment.upi_id||settings.upi_id)+'&pn='+encodeURIComponent(activePayment.payee_name||settings.payee_name)+'&am='+(activePayment.amount_paise/100).toFixed(2)+'&cu=INR&tr='+encodeURIComponent(activePayment.order_reference)+'&tn='+encodeURIComponent('GNC Class '+activePayment.plan_code+' monthly'))}/></div>
    <div className="checkout-payee"><span>Pay to</span><b>{activePayment.payee_name||settings.payee_name}</b><span>UPI ID</span><b>{activePayment.upi_id||settings.upi_id}</b></div>
    <div className="checkout-amount"><span>Total amount</span><b>{money(activePayment.amount_paise)}</b></div>
    <p className="checkout-hint">Scan the QR using any UPI app. Complete the payment, then enter your UTR / transaction ID below.</p>
    <label className="checkout-utr">UPI UTR / Transaction ID<input value={utr} onChange={e=>setUtr(e.target.value)} placeholder="Enter 8–32 character transaction reference" autoComplete="off"/></label>
    <button className="primary checkout-submit" disabled={busy||utr.trim().length<8} onClick={submitUtr}>{busy?'Submitting…':'Submit payment reference'} <ArrowUpRight size={16}/></button>
    <p className="checkout-footnote"><LockKeyhole size={13}/> Your plan activates after Super Admin verifies the payment.</p>
    <button type="button" className="subscription-cancel-payment" disabled={busy} onClick={()=>cancelPayment()}>Cancel this payment and choose another plan</button>
   </div>
  </div>
 </section>;
 return <section className="subscription-page">
  <div className="subscription-banner"><div className="subscription-banner-copy"><span className="subscription-kicker"><Sparkles size={14}/> YOUR MEMBERSHIP</span><h2>More room to<br/><em>learn and grow.</em></h2><p>Choose the access and personal storage that fit your learning workflow. Simple monthly pricing, per member.</p><div className="subscription-banner-pills"><span><ShieldCheck size={14}/> Secure account billing</span><span><HardDrive size={14}/> Personal storage</span></div></div><div className="subscription-banner-art"><div className="subscription-orbit orbit-one"/><div className="subscription-orbit orbit-two"/><div className="subscription-crown"><Crown size={39}/></div><div className="subscription-floating-card"><b>GNC CLASS</b><span>YOUR NEXT LEVEL</span><Sparkles size={17}/></div></div></div>
  <div className="subscription-current"><div><span className="subscription-kicker">CURRENT MEMBERSHIP</span><h3>{planInfo[currentCode]?.title||'Free'} plan</h3><p>{active?'Active until '+date(current.current_period_end):'Free access · 100 MB personal storage'}</p></div><span className={'status '+(active?'active':'neutral')}>{active?'ACTIVE':'FREE PLAN'}</span></div>
  <div className="subscription-plans-heading"><div><span className="subscription-kicker">SIMPLE MONTHLY PLANS</span><h2>Choose your plan</h2><p>One account. One subscription. No college-wide billing.</p></div><button className="secondary" onClick={load}><RefreshCw size={15}/> Refresh</button></div>
  <div className="subscription-plan-grid">
   {plans.map(plan=>{const info=planInfo[plan.code]||{title:plan.name,features:[],storage:'Personal storage'};const featured=plan.code==='premium';return <article key={plan.code} className={'subscription-plan-card '+(featured?'featured-plan':'')}>
    {featured&&<div className="subscription-popular"><Sparkles size={13}/> MOST BENEFITS</div>}
    <div className="subscription-plan-top"><span className={'subscription-plan-icon '+plan.code}>{plan.code==='premium'?<Crown/>:plan.code==='basic'?<ArrowUpRight/>:<ShieldCheck/>}</span><span className="subscription-plan-name">{plan.name}</span></div>
    <div className="subscription-price">{money(plan.monthly_price_paise)}<small>/ member / month</small></div><div className="subscription-storage"><HardDrive size={14}/>{info.storage} personal storage</div>
    <ul>{info.features.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
    {plan.code==='free'?<span className="subscription-free-note">Included for every member</span>:<button className="subscription-select-plan" disabled={busy||currentCode===plan.code&&active} onClick={()=>startPayment(plan.code)}>{busy?'Please wait…':activePayment?'Switch to '+plan.name:currentCode===plan.code&&active?'Current plan':'Choose '+plan.name}<ArrowUpRight size={16}/></button>}
   </article>})}
  </div>
  <div className="subscription-history"><div className="subscription-history-head"><div><span className="subscription-kicker">YOUR RECORDS</span><h3>Payment history</h3></div></div>{payments.length?payments.map(p=><div key={p.id} className="subscription-history-row"><span><b>{planInfo[p.plan_code]?.title||p.plan_code}</b><small>{date(p.created_at)} · {p.utr||p.order_reference}</small></span><span><b>{money(p.amount_paise)}</b><small className={'status '+pill(p.status)}>{p.status.replaceAll('_',' ')}</small></span></div>):<p className="muted">No payments yet.</p>}</div>
 </section>;
}
