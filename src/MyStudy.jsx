import {useEffect,useMemo,useState} from 'react';
import {Bookmark,CalendarDays,Check,CheckCircle2,Clock3,Plus,Trash2,BookOpen,ArrowRight} from 'lucide-react';

export default function MyStudy({supabase,userId,materials,onOpen}){
 const [bookmarks,setBookmarks]=useState([]);
 const [tasks,setTasks]=useState([]); const [activity,setActivity]=useState([]);
 const [title,setTitle]=useState('');
 const [due,setDue]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const load=async()=>{
  const [b,t,a]=await Promise.all([
   supabase.from('study_bookmarks').select('id,material_id,created_at').eq('user_id',userId).order('created_at',{ascending:false}),
   supabase.from('study_tasks').select('*').eq('user_id',userId).order('completed_at',{ascending:true}).order('due_at',{ascending:true}),
   supabase.from('study_activity').select('material_id,opened_at').eq('user_id',userId).order('opened_at',{ascending:false}).limit(10)
  ]);
  if(b.error||t.error||a.error){setError(b.error?.message||t.error?.message||a.error?.message||'Could not load your study workspace.');return;}
  setBookmarks(b.data||[]);setTasks(t.data||[]);setActivity(a.data||[]);
 };
 useEffect(()=>{if(userId)load();},[userId]);
 const bookmarked=useMemo(()=>bookmarks.map(x=>materials.find(m=>m.id===x.material_id)).filter(Boolean),[bookmarks,materials]);
 const recent=useMemo(()=>activity.map(a=>({material:materials.find(m=>m.id===a.material_id),opened_at:a.opened_at})).filter(x=>x.material),[activity,materials]);
 async function addTask(e){e.preventDefault();if(!title.trim())return;setBusy(true);setError('');const{error}=await supabase.from('study_tasks').insert({user_id:userId,title:title.trim(),due_at:due||null});setBusy(false);if(error){setError(error.message);return;}setTitle('');setDue('');setNotice('Study task added.');load();}
 async function toggleTask(task){const{error}=await supabase.from('study_tasks').update({completed_at:task.completed_at?null:new Date().toISOString()}).eq('id',task.id).eq('user_id',userId);if(error){setError(error.message);return;}load();}
 async function removeTask(task){const{error}=await supabase.from('study_tasks').delete().eq('id',task.id).eq('user_id',userId);if(error){setError(error.message);return;}load();}
 async function removeBookmark(material){const{error}=await supabase.from('study_bookmarks').delete().eq('user_id',userId).eq('material_id',material.id);if(error){setError(error.message);return;}load();}
 return <section className="my-study-page">
  <div className="my-study-heading"><span className="eyebrow">PERSONAL LEARNING SPACE</span><h2>My Study</h2><p>Keep your important resources close and plan what to study next.</p></div>
  {error&&<div className="study-message error">{error}</div>}{notice&&<div className="study-message">{notice}</div>}
  <div className="study-columns">
   <section className="study-panel"><div className="study-panel-head"><div><Bookmark/><div><b>Saved resources</b><small>Your bookmarked learning material</small></div></div><span>{bookmarked.length}</span></div>
    {bookmarked.length?bookmarked.map(m=><article className="study-resource" key={m.id}><div className="study-resource-copy"><b>{m.title}</b><small>{m.file_name}</small></div><button onClick={()=>onOpen(m)} aria-label="Open saved resource"><ArrowRight size={17}/></button><button onClick={()=>removeBookmark(m)} aria-label="Remove bookmark"><Trash2 size={16}/></button></article>):<div className="study-empty"><Bookmark/><b>No bookmarks yet</b><small>Save useful resources from the Library to find them here.</small></div>}
   </section>
   <section className="study-panel"><div className="study-panel-head"><div><Clock3/><div><b>Continue learning</b><small>Recently opened resources</small></div></div><span>{recent.length}</span></div>
    {recent.length?recent.map(({material:m,opened_at})=><article className="study-resource" key={m.id}><div className="study-resource-copy"><b>{m.title}</b><small>Last opened {new Date(opened_at).toLocaleDateString()}</small></div><button onClick={()=>onOpen(m)} aria-label="Continue reading"><ArrowRight size={17}/></button></article>):<div className="study-empty"><BookOpen/><b>Nothing opened yet</b><small>Open a resource and it will appear here when access history is available.</small></div>}
   </section>
  </div>
  <section className="study-panel study-planner"><div className="study-panel-head"><div><CalendarDays/><div><b>Study planner</b><small>Personal tasks and study reminders</small></div></div><span>{tasks.filter(t=>!t.completed_at).length} pending</span></div>
   <form className="study-task-form" onSubmit={addTask}><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Revise Child Health Nursing" maxLength={180} required/><input type="date" value={due} onChange={e=>setDue(e.target.value)}/><button className="primary" disabled={busy||!title.trim()}><Plus size={16}/> Add task</button></form>
   <div className="study-task-list">{tasks.map(t=><article className={'study-task '+(t.completed_at?'completed':'')} key={t.id}><button className="study-task-check" onClick={()=>toggleTask(t)} aria-label={t.completed_at?'Mark incomplete':'Mark complete'}>{t.completed_at?<Check size={16}/>:<span/>}</button><div><b>{t.title}</b><small>{t.due_at?'Due '+new Date(t.due_at+'T00:00:00').toLocaleDateString():'No due date'}</small></div><button onClick={()=>removeTask(t)} aria-label="Delete task"><Trash2 size={16}/></button></article>)}{!tasks.length&&<div className="study-empty"><CalendarDays/><b>Your planner is clear</b><small>Add topics, revision sessions or assignment deadlines.</small></div>}</div>
  </section>
 </section>;
}