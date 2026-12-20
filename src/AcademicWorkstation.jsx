import {useEffect,useMemo,useState} from 'react';
import html2canvas from 'html2canvas';
import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import {CalendarDays,Hospital,Users,ClipboardList,FileText,BookOpen,ClipboardCheck,GraduationCap,CalendarRange,Plus,Save,Printer,Download,Trash2,ArrowLeft,RefreshCw,AlertTriangle,CheckCircle2,LockKeyhole} from 'lucide-react';

const TOOLS=[
 ['timetable','Smart Timetable','Flexible periods, lunch, merged events and faculty allocation',CalendarDays],
 ['master_rotation','Master Rotation Plan','Integrated theory, practical and clinical rotation planning',Hospital],
 ['lesson_plan','Lesson Plan Maker','Structured teaching plans and evaluation',BookOpen],
 ['attendance','Attendance Register','Month-wise semester attendance and percentage calculation',ClipboardCheck],
 ['duty_roster','Duty Roster Maker','Exam, practical and invigilation duties',Users],
 ['notice','Notice & Circular Maker','College notices and circulars',FileText],
 ['question_paper','Question Paper Maker','Questions, sections and marks distribution',ClipboardList],
 ['marks','Marks & Result Manager','Internal assessment and result records',GraduationCap],
 ['academic_calendar','Academic Calendar','Events, holidays, examinations and activities',CalendarRange]
];
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const mondayISO=(value)=>{const d=value instanceof Date?new Date(value):new Date(String(value||'')+'T12:00:00');if(!Number.isFinite(d.getTime()))return '';d.setHours(12,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const dateAt=(start,index)=>{const d=new Date(String(start||'')+'T12:00:00');if(!Number.isFinite(d.getTime()))return '';d.setDate(d.getDate()+index);return d};
const dateLabel=(start,index)=>{const d=dateAt(start,index);return d?d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):''};
const weekRangeLabel=(start)=>dateLabel(start,0)+' – '+dateLabel(start,5);
const monthsForRange=(start,end)=>{
 if(!start||!end)return [];
 const a=new Date(start+'T12:00:00'),b=new Date(end+'T12:00:00');
 if(!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||a>b)return [];
 const out=[],d=new Date(a.getFullYear(),a.getMonth(),1,12);
 while(d<=b&&out.length<24){out.push(d.toLocaleString('en-US',{month:'long'}));d.setMonth(d.getMonth()+1);}
 return out;
};
const defaultSlots=['9:00 AM–10:00 AM','10:00 AM–11:00 AM','11:00 AM–12:00 PM','12:00 PM–1:00 PM Lunch','1:00 PM–2:00 PM','2:00 PM–3:00 PM','3:00 PM–4:00 PM'];
const formatClock=(value)=>{const m=String(value||'').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);if(!m)return value;let h=Number(m[1]);const suffix=m[3]?.toUpperCase();if(suffix)return (h%12||12)+':'+m[2]+' '+suffix;return (h%12||12)+':'+m[2]+' '+(h>=12?'PM':'AM')};
const formatPeriod=(value)=>String(value||'').replace(/(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)/gi,formatClock);
const TABLE_SCHEMAS={
 duty_roster:[['teacher','Staff / faculty','text'],['duty','Duty / responsibility','text'],['venue','Venue / department','text'],['date','Duty date','date'],['startTime','Start time','time'],['endTime','End time','time'],['notes','Remarks','text']],
 marks:[['rollNo','Roll number','text'],['studentName','Student name','text'],['maxMarks','Maximum marks','number'],['marksObtained','Marks obtained','number'],['remarks','Remarks','text']],
 academic_calendar:[['date','Event date','date'],['event','Event / activity','text'],['venue','Venue','text'],['description','Description','text']],
 question_paper:[['section','Section','text'],['question','Question / instruction','text'],['marks','Marks','number'],['choice','Choice / notes','text']]
};
const blankTableRow=(tool,index=0,fields={})=>({id:uid(),...(tool==='attendance'?{rollNo:String(index+1),studentName:'',status:'',remarks:''}:tool==='duty_roster'?{teacher:'',duty:'',venue:'',date:fields.date||'',startTime:'',endTime:'',notes:''}:tool==='marks'?{rollNo:String(index+1),studentName:'',maxMarks:fields.maxMarks||100,marksObtained:'',remarks:''}:tool==='question_paper'?{section:'Section A',question:'',marks:'',choice:''}:{date:fields.eventDate||'',event:'',venue:'',description:''})});
const uid=()=>Math.random().toString(36).slice(2,10);
const csv=(rows)=>rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n');
function download(name,text,type='text/csv'){const blob=new Blob([text],{type});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href)}
export default function AcademicWorkstation({supabase,user,profile,colleges=[],onNotice,canUseTools=true}){
 const [tool,setTool]=useState(''),[docs,setDocs]=useState([]),[busy,setBusy]=useState(false),[pendingPdf,setPendingPdf]=useState(null),[editing,setEditing]=useState(null),[title,setTitle]=useState(''),[collegeName,setCollegeName]=useState(profile?.college_name||''),[selectedCollege,setSelectedCollege]=useState(profile?.college_id||'');
 const [slots,setSlots]=useState(defaultSlots),[day,setDay]=useState('Monday'),[slot,setSlot]=useState(0),[span,setSpan]=useState(1),[entry,setEntry]=useState({subject:'',faculty:'',room:'',kind:'Lecture'}),[entries,setEntries]=useState([]);
 const [showTimetableEditor,setShowTimetableEditor]=useState(false);
 const [repeatDays,setRepeatDays]=useState([]);
 const [weekStart,setWeekStart]=useState(()=>mondayISO(new Date()));
 const [attendanceMonths,setAttendanceMonths]=useState([]);
 const [attendanceWorking,setAttendanceWorking]=useState({});
 const [attendanceStudents,setAttendanceStudents]=useState([]);
 const [attendanceStudentCount,setAttendanceStudentCount]=useState(0);
 const [attendanceSession,setAttendanceSession]=useState('2026-27');
 const [signatureBlocks,setSignatureBlocks]=useState([]);
 const [signatureNote,setSignatureNote]=useState('');

 const [weekStatus,setWeekStatus]=useState('');
 const [dayStatuses,setDayStatuses]=useState({});
 const [groups,setGroups]=useState(['Group A','Group B','Group C','Group D']),[departments,setDepartments]=useState(['Medical Surgical','OBG','Paediatric','Community Health']),[weeks,setWeeks]=useState(4),[rotationStart,setRotationStart]=useState(''),[instructors,setInstructors]=useState(''),[rotationRows,setRotationRows]=useState([]);
 const [fields,setFields]=useState({course:'B.Sc. Nursing',semester:'6',date:new Date().toISOString().slice(0,10),topic:'',objectives:'',method:'',aids:'',evaluation:'',studentGroup:'',teacher:'',venue:'',content:'',recipient:'',subject:'',eventDate:'',startTime:'',endTime:'',maxMarks:'100',questions:'',studentName:'',rollNo:'',present:'',absent:'',notes:''});
 const [selectedDoc,setSelectedDoc]=useState(null);
 const isPlatformAdmin=profile?.role==='platform_admin';
 const collegeId=isPlatformAdmin?selectedCollege:profile?.college_id;
 const load=async()=>{if(!user?.id){setDocs([]);return;}let query=supabase.from('academic_documents').select('*').eq('owner_id',user.id).order('updated_at',{ascending:false}).limit(200);if(collegeId)query=query.eq('college_id',collegeId);const {data,error}=await query;if(error){onNotice?.(error.message,'error');return;}setDocs(data||[])};
 useEffect(()=>{load()},[collegeId,isPlatformAdmin]);
 const reset=()=>{setWeekStart(mondayISO(new Date()));setTool('');setEditing(null);setSelectedDoc(null);setTitle('');setEntries([]);setAttendanceStudentCount(0);setSignatureBlocks([]);setSignatureNote('');setRotationRows([]);setWeekStatus('');setDayStatuses({});setShowTimetableEditor(false);setFields({course:'B.Sc. Nursing',semester:'6',date:new Date().toISOString().slice(0,10),topic:'',objectives:'',method:'',aids:'',evaluation:'',studentGroup:'',teacher:'',venue:'',content:'',recipient:'',subject:'',eventDate:'',startTime:'',endTime:'',maxMarks:'100',questions:'',studentName:'',rollNo:'',present:'',absent:'',notes:''})};
 const updateField=(k,v)=>setFields(x=>({...x,[k]:v}));
 const statusForDay=(d)=>String(dayStatuses[d]||weekStatus||'').trim();
 const startTool=(type)=>{if(type==='timetable')setWeekStart(mondayISO(new Date()));setTool(type);setEditing(null);setSelectedDoc(null);setTitle(({timetable:'Weekly Timetable',master_rotation:'Integrated Master Rotation Plan',lesson_plan:'Lesson Plan',attendance:'Attendance Register',duty_roster:'Duty Roster',notice:'College Notice',question_paper:'Question Paper',marks:'Marks Register',academic_calendar:'Academic Calendar'})[type]);setEntries([]);setRotationRows([]);setShowTimetableEditor(false);setWeekStatus('');setDayStatuses({});setAttendanceMonths([]);setAttendanceWorking({});setAttendanceStudents([]);setAttendanceStudentCount(0);setSignatureBlocks([]);setSignatureNote('')};
 const addEntry=()=>{const clinical=entry.kind==='Clinical';if(clinical&&!entry.faculty.trim())return onNotice?.('Enter the clinical duty teacher name.','error');if(!clinical&&!entry.subject.trim()&&entry.kind!=='Examination')return onNotice?.('Enter a subject or activity name.','error');const nextSlot=Number(slot),nextSpan=Math.max(1,Math.min(Number(span)||1,slots.length-Number(slot)));const targetDays=[...new Set([day,...repeatDays])];for(const targetDay of targetDays){const conflict=entries.find(x=>x.day===targetDay&&nextSlot<(Number(x.slot)+(Number(x.span)||1))&&Number(x.slot)<nextSlot+nextSpan);if(conflict)return onNotice?.('There is already a class overlapping on '+targetDay+'. Remove that day or choose another period.','error');if(clinical){const other=entries.find(x=>x.day===targetDay&&x.kind==='Clinical'&&x.faculty.trim()&&x.faculty.trim().toLowerCase()!==entry.faculty.trim().toLowerCase());if(other)return onNotice?.('Only one clinical duty teacher can be assigned for '+targetDay+'.','error');}}setEntries(v=>[...v,...targetDays.map(targetDay=>({...entry,room:clinical?'':entry.room,id:uid(),day:targetDay,slot:nextSlot,span:nextSpan}))]);setEntry({subject:'',faculty:'',room:'',kind:'Lecture'});setRepeatDays([]);if(tool==='timetable')setShowTimetableEditor(false);};
 const makeRotation=()=>{const result=groups.map((g,gi)=>({group:g,allocations:departments.map((d,di)=>({department:d,week:((di-gi+departments.length)%departments.length)+1}))}));setRotationRows(result)};
 const save=async(status='draft')=>{if(!canUseTools)return onNotice?.('Premium membership is required to create or edit academic tools.','error');if(!collegeId)return onNotice?.(isPlatformAdmin?'Select a college workspace first.':'Your account is not assigned to a college workspace yet. Ask the College Admin to assign it.','error');if(!title.trim())return onNotice?.('Enter a document title.','error');setBusy(true);try{const payload=tool==='timetable'?{course:fields.course,semester:fields.semester,slots,entries,week_start:weekStart,week_status:weekStatus,day_statuses:dayStatuses}:tool==='master_rotation'?{course:fields.course,semester:fields.semester,start_date:rotationStart,weeks:Number(weeks),groups,departments,instructors,rotation_rows:rotationRows,theory_entries:entries,slots}:tool==='lesson_plan'?fields:tool==='attendance'?{...fields,attendance_session:attendanceSession,attendance_months:attendanceMonths,attendance_working_days:attendanceWorking,attendance_students:attendanceStudents,attendance_student_count:attendanceStudentCount}:tool==='duty_roster'?{...fields,duties:entries}:tool==='notice'?{...fields,college_name:collegeName}:tool==='question_paper'?{...fields,questions:entries.map(r=>r.question||''),question_rows:entries}:tool==='marks'?{...fields,marks_rows:entries}: {...fields,calendar_events:entries};
 const row={college_id:collegeId,owner_id:selectedDoc?.owner_id||user.id,document_type:tool,title:title.trim(),payload:{...payload,signature_blocks:signatureBlocks,signature_note:signatureNote},status,updated_at:new Date().toISOString()};
 const result=editing?await supabase.from('academic_documents').update(row).eq('id',editing).select().single():await supabase.from('academic_documents').insert(row).select().single();
 if(result.error)throw result.error;onNotice?.('Saved successfully.','success');await load();setEditing(result.data.id);setSelectedDoc(result.data);
 }catch(e){onNotice?.(e.message||'Could not save this document.','error')}finally{setBusy(false)}};
 const openDoc=(d)=>{if(!canUseTools)return onNotice?.('Premium membership is required to open and edit academic documents.','error');setSelectedDoc(d);if(isPlatformAdmin)setSelectedCollege(d.college_id);setEditing(d.id);setTool(d.document_type);setTitle(d.title);const p=d.payload||{};setFields(x=>({...x,...p}));setSignatureBlocks(Array.isArray(p.signature_blocks)?p.signature_blocks:[]);setSignatureNote(p.signature_note||'');setSlots((p.slots||defaultSlots).map(formatPeriod));if(d.document_type==='timetable')setWeekStart(mondayISO(p.week_start||new Date()));setWeekStatus('');setDayStatuses(Object.fromEntries(days.map(d=>[d,(p.day_statuses&&p.day_statuses[d])||p.week_status||''])));setEntries(p.entries||p.theory_entries||p.attendance_rows||p.duties||p.marks_rows||p.calendar_events||[]);if(d.document_type==='attendance'){setAttendanceSession(p.attendance_session||'2026-27');const rangeMonths=monthsForRange(p.semesterStart||'',p.semesterEnd||'');setAttendanceMonths(rangeMonths.length?rangeMonths:(p.attendance_months||[]));setAttendanceWorking(p.attendance_working_days||{});setAttendanceStudents(p.attendance_students||[]);setAttendanceStudentCount(Number(p.attendance_student_count??p.attendance_students?.length??0))}setShowTimetableEditor(false);if(d.document_type==='master_rotation'){setGroups(p.groups||groups);setDepartments(p.departments||departments);setWeeks(p.weeks||4);setRotationRows(p.rotation_rows||[]);setRotationStart(p.start_date||'');setInstructors(p.instructors||'')}};
 const remove=async d=>{if(!canUseTools)return onNotice?.('Premium membership is required to manage academic documents.','error');if(!confirm('Delete this saved document?'))return;const{error}=await supabase.from('academic_documents').delete().eq('id',d.id);if(error)onNotice?.(error.message,'error');else{onNotice?.('Document deleted.','success');load();if(selectedDoc?.id===d.id)reset()}};
 const sourceReady=()=>true;
const downloadPdf=async()=>{
 setBusy(true);
 try{
  const isTimetable=tool==='timetable';
  const landscape=isTimetable||tool==='duty_roster'||tool==='attendance';
  const pdf=new jsPDF({orientation:landscape?'landscape':'portrait',unit:'mm',format:'a4',compress:true});
  const safeName=String(title||currentTool?.[1]||'Academic document').replace(/[^a-z0-9-_]+/gi,'_').replace(/^_+|_+$/g,'')||'Academic_document';
  const pageW=pdf.internal.pageSize.getWidth(),pageH=pdf.internal.pageSize.getHeight();
  const margin=12,contentW=pageW-margin*2;
  if(isTimetable){
   const tableX=8,tableW=pageW-16,timeW=46,dayW=(tableW-timeW)/days.length;
   const titleY=11,tableY=43,headH=15,rowH=18.1;
   pdf.setTextColor(15,15,15);pdf.setFont('helvetica','bold');pdf.setFontSize(22);
   pdf.text(title||'Weekly Timetable',pageW/2,titleY,{align:'center'});
   pdf.setFont('helvetica','normal');pdf.setFontSize(11);
   pdf.text((fields.course||'Course')+' · Semester / Year '+(fields.semester||'—'),pageW/2,titleY+10,{align:'center'});
   pdf.setFontSize(10);pdf.text(weekRangeLabel(weekStart),pageW/2,titleY+17,{align:'center'});
   const drawCell=(x,y,w,h,lines,opts={})=>{
    pdf.setFillColor(...(opts.fill||[255,255,255]));pdf.setDrawColor(20,20,20);pdf.setLineWidth(.45);pdf.rect(x,y,w,h,'FD');
    if(lines===null||lines===undefined||lines==='')return;
    const arr=(Array.isArray(lines)?lines:String(lines).split('\n')).flatMap(v=>pdf.splitTextToSize(String(v),w-5));
    const size=opts.size||9,lh=opts.lineH||size*.48,total=(arr.length-1)*lh;
    pdf.setFont('helvetica',opts.bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...(opts.color||[25,25,25]));
    let ty=y+h/2-total/2+size*.12;
    arr.forEach((line,i)=>pdf.text(line,x+w/2,ty+i*lh,{align:'center',maxWidth:w-4}));
   };
   drawCell(tableX,tableY,timeW,headH,'Period / Time',{bold:true,size:9,fill:[240,240,240]});
   days.forEach((d,i)=>drawCell(tableX+timeW+i*dayW,tableY,dayW,headH,[d,dateLabel(weekStart,i)],{bold:true,size:9,fill:[240,240,240],lineH:4.4}));
   slots.forEach((period,ri)=>{
    const y=tableY+headH+ri*rowH;
    drawCell(tableX,y,timeW,rowH,formatPeriod(period),{bold:true,size:8.7,fill:[247,247,247]});
    if(/lunch|break/i.test(period)){
     drawCell(tableX+timeW,y,tableW-timeW,rowH,'LUNCH / BREAK',{bold:true,size:10,fill:[235,235,235]});return;
    }
    days.forEach((d,di)=>{
     const x=tableX+timeW+di*dayW;
     const covered=entries.some(e=>e.day===d&&Number(e.slot)<ri&&ri<Number(e.slot)+(Number(e.span)||1));
     if(covered)return;
     const item=entries.find(e=>e.day===d&&Number(e.slot)===ri);
     const status=statusForDay(d);
     if(status){drawCell(x,y,dayW,rowH,status,{size:9});return;}
     if(!item){drawCell(x,y,dayW,rowH,'');return;}
     const span=Math.max(1,Math.min(Number(item.span)||1,slots.length-ri));
     const h=rowH*span;
     const lines=[];
     if(item.kind==='Clinical')lines.push({t:'CLINICAL',b:true});
     else if(item.kind==='Practical')lines.push({t:'PRACTICAL',b:true});
     else if(item.kind==='Examination')lines.push({t:'EXAMINATION',b:true});
     else lines.push({t:item.subject||item.kind||'',b:true});
     if(item.kind==='Clinical'&&item.faculty)lines.push({t:'Duty teacher: '+item.faculty});
     else if(item.kind==='Practical'&&item.subject)lines.push({t:item.subject});
     else if(item.kind==='Examination'&&item.subject)lines.push({t:item.subject});
     else if(item.faculty)lines.push({t:item.faculty});
     if(item.room)lines.push({t:item.room});
     if(span>1)lines.push({t:span+' consecutive periods'});
     drawCell(x,y,dayW,h,'',{});
     const total=lines.length*4.3;let ty=y+h/2-total/2+2;
     lines.forEach((line,li)=>{pdf.setFont('helvetica',line.b?'bold':'normal');pdf.setFontSize(line.b?9.2:8.4);pdf.setTextColor(line.b?20:80,line.b?20:80,line.b?20:80);const wrapped=pdf.splitTextToSize(line.t,dayW-5);wrapped.forEach((part,pi)=>pdf.text(part,x+dayW/2,ty+(li+pi)*4.3,{align:'center'}));ty+=(Math.max(1,wrapped.length)-1)*4.3;});
    });
   });
   const footerY=tableY+headH+slots.length*rowH+5;
   if(signatureNote.trim()&&footerY<pageH-15){pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.text(pdf.splitTextToSize(signatureNote,tableW),tableX,footerY);}
   if(signatureBlocks.length&&footerY<pageH-18){const w=tableW/signatureBlocks.length;signatureBlocks.forEach((b,i)=>{const x=tableX+i*w+w/2;pdf.setDrawColor(30);pdf.line(x-17,footerY+6,x+17,footerY+6);pdf.setFont('helvetica','bold');pdf.setFontSize(8);pdf.text(b.name||' ',x,footerY+11,{align:'center'});pdf.setFont('helvetica','normal');pdf.text(b.role||b.caption||'',x,footerY+15,{align:'center'});});}
   pdf.setFont('helvetica','normal');pdf.setFontSize(7);pdf.setTextColor(90);pdf.text('GNC Class · Weekly Timetable',pageW-8,pageH-4,{align:'right'});
  }else if(tool==='attendance'){
   const left=10,right=10,tableW=pageW-left-right;
   pdf.setTextColor(18,18,18);pdf.setFont('helvetica','bold');pdf.setFontSize(20);
   pdf.text(title||'Attendance Register',pageW/2,14,{align:'center'});
   pdf.setFont('helvetica','normal');pdf.setFontSize(10);
   pdf.text((fields.course||'Course')+' · Semester / Year '+(fields.semester||'—')+' · Academic session '+attendanceSession,pageW/2,23,{align:'center'});
   const dateRange=[fields.semesterStart,fields.semesterEnd].filter(Boolean).join(' to ');
   if(dateRange)pdf.text(dateRange,pageW/2,29,{align:'center'});
   const monthHeaders=attendanceMonths.map(m=>m+'\n'+(attendanceWorking[m]??0)+' working days');
   const head=[['Roll No.','Student name',...monthHeaders,'Total present','Working days','Attendance %']];
   const body=attendanceStudents.map(st=>{
    const present=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(st.present?.[m])||0),0);
    const working=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(attendanceWorking[m])||0),0);
    return [st.rollNo||'—',st.studentName||'—',...attendanceMonths.map(m=>st.present?.[m]??'—'),present,working,working?(present/working*100).toFixed(2)+'%':'—'];
   });
   const colCount=head[0].length;
   const fixed={0:14,1:36};
   const monthCols=attendanceMonths.map((_,i)=>i+2);
   const fixedTotal=14+36+monthCols.length*19+19+19+18;
   const monthW=Math.max(13,(tableW-(14+36+19+19+18))/Math.max(1,monthCols.length));
   const columnStyles={0:{cellWidth:14},1:{cellWidth:36},...Object.fromEntries(monthCols.map(i=>[i,{cellWidth:monthW}])),[colCount-3]:{cellWidth:19},[colCount-2]:{cellWidth:19},[colCount-1]:{cellWidth:18}};
   autoTable(pdf,{startY:36,head,body,theme:'grid',margin:{left,right,top:12,bottom:14},tableWidth:'auto',columnStyles,styles:{font:'helvetica',fontSize:8.5,cellPadding:3.2,overflow:'linebreak',valign:'middle',halign:'center',textColor:[20,20,20],lineColor:[45,45,45],lineWidth:.3,minCellHeight:9},headStyles:{fontStyle:'bold',fontSize:8,fillColor:[237,240,244],textColor:[15,15,15],lineColor:[35,35,35],minCellHeight:14},alternateRowStyles:{fillColor:[250,250,250]},rowPageBreak:'avoid',showHead:'everyPage'});
   let signY=(pdf.lastAutoTable?.finalY||36)+17;
   if(signatureNote.trim()){if(signY>pageH-32){pdf.addPage();signY=24;}pdf.setFont('helvetica','normal');pdf.setFontSize(8.5);pdf.text(pdf.splitTextToSize(signatureNote,tableW),left,signY-7);}
   if(signatureBlocks.length){
    if(signY>pageH-30){pdf.addPage();signY=24;}
    const gap=18,blockW=(tableW-gap*(signatureBlocks.length-1))/signatureBlocks.length;
    signatureBlocks.forEach((block,i)=>{
     const x=left+i*(blockW+gap),center=x+blockW/2;
     pdf.setDrawColor(65,65,65);pdf.setLineWidth(.35);pdf.line(x+4,signY,x+blockW-4,signY);
     pdf.setFont('helvetica','bold');pdf.setFontSize(9);pdf.setTextColor(25,25,25);
     const name=block.name||' ';pdf.text(pdf.splitTextToSize(name,blockW-8),center,signY+5,{align:'center'});
     pdf.setFont('helvetica','normal');pdf.setFontSize(8);
     const role=block.role||'';if(role)pdf.text(pdf.splitTextToSize(role,blockW-8),center,signY+10,{align:'center'});
     const caption=block.caption||'';if(caption)pdf.text(pdf.splitTextToSize(caption,blockW-8),center,signY+15,{align:'center'});
    });
   }
   pdf.setFont('helvetica','normal');pdf.setFontSize(7);pdf.setTextColor(100);
   for(let page=1;page<=pdf.getNumberOfPages();page++){pdf.setPage(page);pdf.text('GNC Class · Attendance Register · '+attendanceStudents.length+' students',pageW-right,pageH-5,{align:'right'});}
  }else{
   const source=document.querySelector('.academic-workstation .aw-editor>.aw-print-sheet')||document.querySelector('.academic-workstation .aw-print-sheet');
   const clone=source?.cloneNode(true);
   if(!clone){
    addText(title||currentTool?.[1]||'Academic Document',{size:20,bold:true,align:'center',gapAfter:8});
    addText('Course: '+(fields.course||'—')+'    Semester / Year: '+(fields.semester||'—'),{align:'center',gapAfter:8});
    const fieldRows=Object.entries(fields||{}).filter(([k,v])=>v!==''&&v!==null&&v!==undefined).map(([k,v])=>[k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase()),String(v)]);
    if(fieldRows.length)autoTable(pdf,{startY:y,head:[['Field','Details']],body:fieldRows,theme:'grid',margin:{left:margin,right:margin,top:margin,bottom:margin},styles:{font:'helvetica',fontSize:9,cellPadding:3,overflow:'linebreak',valign:'middle'},headStyles:{fontStyle:'bold',fillColor:[239,241,244],textColor:[15,15,15]}});
    y=pdf.lastAutoTable?.finalY?pdf.lastAutoTable.finalY+7:y;
    if(entries?.length){const cols=[...new Set(entries.flatMap(r=>Object.keys(r).filter(k=>k!=='id')))];autoTable(pdf,{startY:y,head:[cols.map(k=>k.replace(/([A-Z])/g,' $1'))],body:entries.map(r=>cols.map(k=>String(r[k]??'—'))),theme:'grid',margin:{left:margin,right:margin,top:margin,bottom:margin},styles:{font:'helvetica',fontSize:8,cellPadding:2.5,overflow:'linebreak',valign:'middle'},headStyles:{fontStyle:'bold',fillColor:[239,241,244],textColor:[15,15,15]},horizontalPageBreak:true,horizontalPageBreakRepeat:0});}
   }else{
   let y=margin;
   const addText=(raw,opts={})=>{
    const text=String(raw||'').replace(/\\s+/g,' ').trim();if(!text)return;
    const size=opts.size||10,align=opts.align||'left';
    pdf.setFont('helvetica',opts.bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...(opts.color||[25,25,25]));
    const lines=pdf.splitTextToSize(text,opts.width||contentW),lineH=size*.48,height=lines.length*lineH+(opts.gapAfter??3);
    if(y+height>pageH-margin){pdf.addPage();y=margin;}
    lines.forEach((line,i)=>{const x=align==='center'?pageW/2:align==='right'?pageW-margin:margin;pdf.text(line,x,y+i*lineH,{align});});
    y+=height;
   };
   const header=clone.querySelector('.aw-print-header');
   if(header){[...header.children].forEach((el,i)=>{const tag=el.tagName.toLowerCase();addText(el.innerText||el.textContent,{size:tag==='h1'?20:tag==='h2'?15:tag==='h3'?12:10,bold:/^h[1-3]$/.test(tag),align:'center',gapAfter:i===header.children.length-1?8:2});});}
   else if(title)addText(title,{size:20,bold:true,align:'center',gapAfter:8});
   const renderTable=(table)=>{
    const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.children].map(cell=>(cell.innerText||cell.textContent||'').replace(/\\s+/g,' ').trim()));
    if(!rows.length)return;
    const cols=Math.max(...rows.map(r=>r.length)),width=contentW/cols;
    if(y+14>pageH-margin){pdf.addPage();y=margin;}
    autoTable(pdf,{startY:y,head:[rows[0]],body:rows.slice(1),theme:'grid',margin:{left:margin,right:margin,top:margin,bottom:margin},tableWidth:contentW,styles:{font:'helvetica',fontSize:9,cellPadding:2.8,overflow:'linebreak',valign:'middle',textColor:[25,25,25],lineColor:[45,45,45],lineWidth:.3,minCellHeight:7},headStyles:{fontStyle:'bold',fontSize:9.5,fillColor:[239,241,244],textColor:[15,15,15],lineColor:[30,30,30]},alternateRowStyles:{fillColor:[250,250,250]},rowPageBreak:'avoid'});
    y=pdf.lastAutoTable.finalY+7;
   };
   const walk=(node)=>{
    [...node.children].forEach(el=>{
     const tag=el.tagName.toLowerCase(),cls=el.className?.toString()||'';
     if(tag==='table'){renderTable(el);return;}
     if(tag==='footer'){addText(el.innerText||el.textContent,{size:8,align:'right',color:[90,90,90]});return;}
     if(cls.includes('aw-print-signature-area')){
      if(y+30>pageH-margin){pdf.addPage();y=margin;}
      const note=el.querySelector('.aw-print-signature-note');
      if(note?.textContent?.trim())addText(note.textContent,{size:9,gapAfter:5});
      const blocks=[...el.querySelectorAll('.aw-print-signature-block')],count=Math.max(1,blocks.length),gap=10,blockW=(contentW-gap*(count-1))/count;
      blocks.forEach((block,i)=>{
       const x=margin+i*(blockW+gap),center=x+blockW/2,top=y+5;
       pdf.setDrawColor(60);pdf.setLineWidth(.3);pdf.line(x+blockW*.12,top+8,x+blockW*.88,top+8);
       pdf.setFont('helvetica','bold');pdf.setFontSize(9);pdf.setTextColor(25);pdf.text(block.querySelector('b')?.textContent?.trim()||' ',center,top+13,{align:'center',maxWidth:blockW});
       pdf.setFont('helvetica','normal');pdf.setFontSize(8);
       const role=block.querySelector('span')?.textContent?.trim()||'';
       if(role)pdf.text(pdf.splitTextToSize(role,blockW-3),center,top+18,{align:'center'});
       const caption=block.querySelector('small')?.textContent?.trim()||'';
       if(caption)pdf.text(pdf.splitTextToSize(caption,blockW-3),center,top+22,{align:'center'});
      });
      y+=blocks.length?34:0;return;
     }
     if(cls.includes('aw-print-signature-line'))return;
     if(['h1','h2','h3','h4','p','li'].includes(tag)){
      const isHeading=/^h[1-4]$/.test(tag)||!!el.querySelector('b,strong');
      const st=window.getComputedStyle(el);
      addText(el.innerText||el.textContent,{size:tag==='h1'?18:tag==='h2'?14:tag==='h3'?12:tag==='h4'?11:10,bold:isHeading,align:st.textAlign==='center'?'center':st.textAlign==='right'?'right':'left',gapAfter:tag==='li'?2:4});
      return;
     }
     if(['b','strong','span','small'].includes(tag)){addText(el.innerText||el.textContent,{size:tag==='small'?8:10,bold:tag==='b'||tag==='strong',gapAfter:2});return;}
     walk(el);
    });
   };
   const content=clone.cloneNode(true);content.querySelector('.aw-print-header')?.remove();content.querySelector('.aw-print-footer')?.remove();walk(content);
   }
  }
  const blob=pdf.output('blob');
  const file=new File([blob],safeName+'.pdf',{type:'application/pdf'});
  const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(isIOS){setPendingPdf(file);onNotice?.('PDF is ready. Tap Share / Save PDF, then choose Save to Files.','success');}
  else{
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=safeName+'.pdf';a.rel='noopener';a.style.cssText='position:fixed;left:-9999px;top:0;';
   document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60000);
   onNotice?.('PDF download started. Check your Downloads folder.','success');
  }
 }catch(error){console.error('Vector PDF export failed',error);onNotice?.('PDF generation failed. Please try again.','error');}
 finally{setBusy(false);}
};
const sharePdf=async()=>{
 if(!pendingPdf)return;
 try{
  if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[pendingPdf]}))){
   await navigator.share({files:[pendingPdf],title:pendingPdf.name});
  }else{
   const url=URL.createObjectURL(pendingPdf),opened=window.open(url,'_blank');
   if(!opened){const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';document.body.appendChild(link);link.click();link.remove();}
   window.setTimeout(()=>URL.revokeObjectURL(url),5*60*1000);
   onNotice?.('PDF opened. Use Safari Share and choose Save to Files.','success');
  }
 }catch(error){if(error?.name!=='AbortError'){console.error('PDF share failed',error);onNotice?.('Could not open the iOS share sheet. Please try again.','error');}}
};
const print=()=>{
  const source=document.querySelector('.academic-workstation .aw-editor>.aw-print-sheet');
  if(!source){window.print();return;}
  const printWindow=window.open('','_blank');
  if(!printWindow){window.print();return;}
  const styles=[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>'<link rel="stylesheet" href="'+link.href+'">').join('');
  const wrapper=document.createElement('div');
  wrapper.className='academic-workstation';
  const editor=document.createElement('div');
  editor.className='aw-editor';
  const sheet=source.cloneNode(true);
  sheet.style.display='block';
  editor.appendChild(sheet);
  wrapper.appendChild(editor);
  printWindow.document.open();
  printWindow.document.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+String(title||currentTool?.[1]||'Academic document').replace(/[<>&"]/g,'')+'</title>'+styles+'<style>'+String.raw`@page{size:A4 landscape;margin:10mm}
html,body{background:#fff!important;color:#111!important;margin:0!important;padding:0!important;width:100%!important;height:auto!important;min-height:0!important;overflow:visible!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}*{box-shadow:none!important}
.academic-workstation{display:block!important;position:static!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;background:#fff!important;color:#111!important}
.aw-editor{display:block!important;border:0!important;margin:0!important;padding:0!important;background:#fff!important}
.aw-print-sheet{display:block!important;visibility:visible!important;width:100%!important;max-width:100%!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;box-sizing:border-box!important;background:#fff!important;color:#111!important;break-after:avoid!important;page-break-after:avoid!important}
.aw-print-sheet *{visibility:visible!important;box-sizing:border-box!important}
html body .academic-workstation .aw-print-sheet table{width:100%!important;max-width:100%!important;border:1px solid #111!important;border-collapse:collapse!important;border-spacing:0!important;table-layout:fixed!important;background:#fff!important;color:#111!important}
html body .academic-workstation .aw-print-sheet table thead,
html body .academic-workstation .aw-print-sheet table tbody{display:table-row-group!important}
html body .academic-workstation .aw-print-sheet table thead{display:table-header-group!important}
html body .academic-workstation .aw-print-sheet table tr{display:table-row!important;break-inside:avoid!important;page-break-inside:avoid!important}html body .academic-workstation .aw-print-sheet .aw-print-break-cell{font-weight:700!important;letter-spacing:.08em!important;background:#ededed!important;text-align:center!important}
html body .academic-workstation .aw-print-sheet table th,
html body .academic-workstation .aw-print-sheet table td{display:table-cell!important;border:1px solid #111!important;border-style:solid!important;border-color:#111!important;outline:0.25px solid #111!important;outline-offset:-0.25px!important;padding:6px 5px!important;text-align:center!important;vertical-align:middle!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;background:#fff!important;color:#111!important;min-width:0!important}
html body .academic-workstation .aw-print-sheet table thead th{font-weight:700!important;background:#f1f1f1!important}
html body .academic-workstation .aw-print-sheet table tbody th{font-weight:700!important;background:#f7f7f7!important}
html body .academic-workstation .aw-print-sheet .aw-print-header{text-align:center!important;margin:0 0 12px!important}
html body .academic-workstation .aw-print-sheet .aw-print-header h1{color:#111!important}
html body .academic-workstation .aw-print-sheet .aw-print-header p{color:#333!important}
html body .academic-workstation .aw-print-sheet .aw-print-signature-area{break-inside:avoid!important;page-break-inside:avoid!important}
html body .academic-workstation .aw-print-sheet .aw-print-signature-line{border-bottom:1px solid #111!important}
html body .academic-workstation .aw-print-sheet .aw-print-footer{color:#333!important}`+'</style></head><body>'+wrapper.outerHTML+'</body></html>');
  const runPrint=()=>{if(printWindow.__printed)return;printWindow.__printed=true;printWindow.focus();printWindow.print();};
  printWindow.addEventListener('load',()=>{if(printWindow.document.fonts?.ready)printWindow.document.fonts.ready.then(()=>requestAnimationFrame(runPrint)).catch(runPrint);else requestAnimationFrame(runPrint);},{once:true});
  printWindow.document.close();
 };
 const exportTable=()=>{if(tool==='attendance'){const rows=[['Roll No.','Student Name',...attendanceMonths.map(m=>m+' Present'), 'Total Present','Total Working Days','Attendance %']];attendanceStudents.forEach(st=>{const p=attendanceMonths.reduce((n,m)=>n+(Number(st.present?.[m])||0),0);const w=attendanceMonths.reduce((n,m)=>n+(Number(attendanceWorking[m])||0),0);rows.push([st.rollNo,st.studentName,...attendanceMonths.map(m=>st.present?.[m]??0),p,w,w?(p/w*100).toFixed(2)+'%':''])});download('semester-attendance-register.csv',csv([['Course',fields.course],['Semester',fields.semester],['Session',attendanceSession],[],...rows]));}else if(tool==='timetable'){const rows=[['Day','Date',...slots]];days.forEach((d,di)=>{const status=statusForDay(d);rows.push([d,dateLabel(weekStart,di),...slots.map((_,i)=>status||entries.filter(e=>e.day===d&&e.slot===i).map(e=>e.kind==='Clinical'?'CLINICAL'+(e.faculty?' / '+e.faculty:''):e.kind==='Examination'?'EXAMINATION'+(e.subject?' / '+e.subject:''):[e.subject,e.faculty,e.room].filter(Boolean).join(' / ')).join(' + '))])});download('timetable.csv',csv(rows));}else if(tool==='master_rotation'){download('master-rotation.csv',csv([['Group',...departments],...rotationRows.map(r=>[r.group,...departments.map(d=>{const x=r.allocations.find(a=>a.department===d);return x?'Week '+x.week:''})])]));}else if(tool==='question_paper'){download((title||'question-paper')+'.csv',csv([['College',collegeName],['Title',title],['Course',fields.course],['Semester',fields.semester],['Subject',fields.subject],['Subject code',fields.subjectCode],['Exam type',fields.examType],['Exam date',fields.date],['Duration',fields.duration],['Maximum marks',fields.maxMarks],['General instructions',fields.instructions],[],['Section','Question type','Question','Marks','Choice / notes'],...entries.map(r=>[r.section,r.type,r.question,r.marks,r.choice])]));}else download((title||'academic-document')+'.csv',csv([['Title',title],['Course',fields.course],['Semester',fields.semester],['Date',fields.date],['Details',fields.content||fields.topic||fields.notes]]))};
 const renderFields=(keys)=>keys.map(([key,label,type='text',placeholder=''])=><label className="aw-field" key={key}>{label}{type==='textarea'?<textarea value={fields[key]||''} onChange={e=>updateField(key,e.target.value)} placeholder={placeholder}/>:<input type={type} value={fields[key]||''} onChange={e=>updateField(key,e.target.value)} placeholder={placeholder}/>}</label>);
 const genericFields=()=>{const common=[['course','Course'],['semester','Semester']];let extra=[];if(tool==='lesson_plan')extra=[['topic','Topic'],['objectives','Learning objectives','textarea'],['method','Teaching method'],['aids','Teaching aids'],['evaluation','Evaluation','textarea'],['date','Date','date']];if(tool==='attendance')extra=[['studentGroup','Student group']];if(tool==='duty_roster')extra=[];if(tool==='notice')extra=[['recipient','To / audience'],['subject','Notice subject'],['date','Issue date','date'],['content','Notice content','textarea']];if(tool==='question_paper')extra=[['subject','Subject'],['subjectCode','Subject code'],['examType','Examination type'],['date','Exam date','date'],['duration','Duration (e.g. 3 hours)'],['maxMarks','Maximum marks','number'],['instructions','General instructions','textarea']];if(tool==='marks')extra=[['subject','Subject'],['maxMarks','Default maximum marks','number']];if(tool==='academic_calendar')extra=[];return <div className="aw-form-grid">{renderFields(common)}{renderFields(extra)}</div>};
 const generateAttendanceRows=()=>{const count=Math.max(0,Math.min(1000,Math.floor(Number(attendanceStudentCount)||0)));if(!count)return onNotice?.('Enter the total number of students first.','error');if(count<attendanceStudents.length){const removed=attendanceStudents.slice(count);const hasSavedValues=removed.some(st=>String(st.studentName||'').trim()||Object.values(st.present||{}).some(v=>v!==''&&v!=null&&Number(v)>0));if(hasSavedValues)return onNotice?.('Some rows beyond this count contain student or attendance data. Remove those rows manually first to avoid losing records.','error');}setAttendanceStudents(current=>count>=current.length?[...current,...Array.from({length:count-current.length},(_,i)=>({id:uid(),rollNo:String(current.length+i+1),studentName:'',present:{}}))]:current.slice(0,count));onNotice?.('Attendance table generated for '+count+' students.','success')};
 const updateEntry=(id,key,value)=>setEntries(rows=>rows.map(row=>row.id===id?{...row,[key]:value}:row));
 const removeEntry=id=>setEntries(rows=>rows.filter(row=>row.id!==id));
 const addBlankEntry=(values={})=>setEntries(rows=>[...rows,{id:uid(),...values}]);
 const addSimpleRow=()=>{if(tool==='attendance')return;else if(tool==='duty_roster')setEntries(v=>[...v,{id:uid(),teacher:fields.teacher,venue:fields.venue,startTime:fields.startTime,endTime:fields.endTime,notes:fields.notes}]);else if(tool==='marks')setEntries(v=>[...v,{id:uid(),studentName:fields.studentName,rollNo:fields.rollNo,marks:fields.present,maxMarks:fields.maxMarks,notes:fields.notes}]);else setEntries(v=>[...v,{id:uid(),date:fields.eventDate,title:fields.subject,venue:fields.venue,notes:fields.notes}]);};
 const rotationDate=(week)=>{if(!rotationStart)return 'Week '+week;const d=new Date(rotationStart+'T00:00:00');d.setDate(d.getDate()+(week-1)*7);return d.toLocaleDateString()};
 const currentTool=TOOLS.find(x=>x[0]===tool);
 return <section className="academic-workstation">
 <div className="aw-hero"><div><span className="eyebrow">{isPlatformAdmin?'SUPER ADMIN WORKSPACE':'TEACHER WORKSTATION'}</span><h2>{isPlatformAdmin?'Review academic tools across colleges.':'Academic work, made simple.'}</h2><p>{isPlatformAdmin?'Choose a college workspace to review its academic records and coordinator-managed workflows.':'Manage class records, timetables, attendance, clinical rotations and reports in one simple place. Teachers are not required to submit daily online updates.'}</p></div><div className="aw-hero-icon"><GraduationCap size={34}/></div></div>
 {!tool?<>{isPlatformAdmin&&<label className="aw-field aw-college-picker">Test in college workspace<select value={selectedCollege} onChange={e=>setSelectedCollege(e.target.value)}><option value="">All colleges · browse only</option>{colleges.filter(x=>x.status==='active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}<div className="aw-tool-grid">{TOOLS.map(([id,name,desc,Icon])=><button className="aw-tool-card" key={id} disabled={isPlatformAdmin&&!selectedCollege} onClick={()=>{if(!canUseTools){onNotice?.('This academic tool requires Premium membership. Upgrade your membership to use it.','error');return;}startTool(id)}}><span><Icon size={21}/></span><b>{name}</b><small>{desc}</small><em>{canUseTools?'Create':'Premium access required'} {canUseTools?<Plus size={14}/>:<LockKeyhole size={14}/>}</em></button>)}</div><div className="aw-saved"><div className="aw-section-head"><div><h3>Saved academic documents</h3><p>{isPlatformAdmin?'Super Admin can review documents from every college. Choose a college above before creating a test document.':'Only documents created by your account appear here. Each document remains private to its creator.'}</p></div><button className="secondary" onClick={load}><RefreshCw size={15}/> Refresh</button></div>{docs.length?docs.map(d=><article className="aw-saved-row" key={d.id}><div><b>{d.title}</b><small>{colleges.find(c=>c.id===d.college_id)?.name||'College'} · {TOOLS.find(x=>x[0]===d.document_type)?.[1]||d.document_type} · {new Date(d.updated_at).toLocaleDateString()}</small></div><button className="secondary" onClick={()=>openDoc(d)}>Open</button><button className="icon-btn danger" onClick={()=>remove(d)}><Trash2 size={16}/></button></article>):<p className="aw-empty">Your saved plans and documents will appear here.</p>}</div></>:<><div className="aw-editor-head"><button className="secondary" onClick={reset}><ArrowLeft size={16}/> All tools</button><div><b>{currentTool?.[1]}</b><small>Draft and preview before publishing or printing.</small></div></div><div className="aw-editor"><label className="aw-field">Document title<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
 {tool==='master_rotation'&&<div className="aw-form-grid"><label className="aw-field">Course<input value={fields.course} onChange={e=>updateField('course',e.target.value)}/></label><label className="aw-field">Semester / year<input value={fields.semester} onChange={e=>updateField('semester',e.target.value)}/></label></div>}
 {tool==='timetable'&&<>
 <div className="aw-form-grid"><label className="aw-field">Course<input value={fields.course} onChange={e=>updateField('course',e.target.value)}/></label><label className="aw-field">Semester / year<input value={fields.semester} onChange={e=>updateField('semester',e.target.value)}/></label></div>
 <details className="aw-period-settings"><summary>Period timings <span>{slots.length} periods</span></summary>
  <label className="aw-field">Edit period timings (one per line)<textarea value={slots.join('\n')} onChange={e=>setSlots(e.target.value.split('\n').filter(x=>x.trim()))}/></label>
  <p className="aw-help">Add Lunch or Break in a period name to mark it as non-teaching time.</p>
 </details>
 <div className="aw-week-date-control"><label className="aw-field">Choose any date in the required week<input type="date" value={weekStart} onChange={e=>setWeekStart(mondayISO(e.target.value))}/></label><span>{weekRangeLabel(weekStart)}</span></div>
 <div className="aw-timetable-heading"><div><b>Weekly class schedule</b><small>Each day shows its actual date. Select a period to add or edit an activity.</small></div><span>{entries.length} classes added</span></div>
 <div className="aw-week-matrix-wrap"><table className="aw-week-matrix"><thead><tr><th>Period / Time</th>{days.map((d,di)=><th key={d}><span>{d.slice(0,3)}</span><small className="aw-matrix-date">{dateLabel(weekStart,di)}</small></th>)}</tr></thead><tbody>{slots.map((period,i)=><tr key={i}><th>{formatPeriod(period)}</th>{days.map(d=>{const e=entries.find(x=>x.day===d&&x.slot===i);const covered=entries.some(x=>x.day===d&&x.slot<i&&i<x.slot+(x.span||1));const status=statusForDay(d);if(covered)return null;const width=e?Math.max(1,Math.min(Number(e.span)||1,slots.length-i)):1;return <td key={d+i} rowSpan={width}><button type="button" disabled={!!status} aria-label={status?d+' '+formatPeriod(period)+' '+status:e?'Edit '+(e.subject||e.kind):'Add class '+d+' '+formatPeriod(period)} className={status?'aw-matrix-cell aw-matrix-status':e?'aw-matrix-cell has-entry':'aw-matrix-cell'} onClick={()=>{setDay(d);setSlot(i);if(e){setEntry({subject:e.subject||'',faculty:e.faculty||'',room:e.room||'',kind:e.kind||'Lecture'});setSpan(e.span||1);setRepeatDays([])}else{setEntry({subject:'',faculty:'',room:'',kind:'Lecture'});setSpan(1);setRepeatDays([])}setShowTimetableEditor(true)}}>{status?<><b>{status}</b><small>Day status</small></>:e?<><b>{e.kind==='Clinical'?'CLINICAL':e.kind==='Examination'?'EXAMINATION':e.subject||e.kind}</b><small>{e.kind==='Clinical'?(e.faculty||'Duty teacher not set'):(e.faculty||e.kind||'')}</small>{width>1&&<small>{width} consecutive periods</small>}</>:/lunch|break/i.test(period)?'Break':'＋ Add'}</button></td>})}</tr>)}</tbody></table></div>
 <div className="aw-day-picker" role="tablist" aria-label="Select timetable day">{days.map((d,di)=><button type="button" role="tab" aria-selected={day===d} className={day===d?'active':''} onClick={()=>{setDay(d);setShowTimetableEditor(false)}}><span>{d.slice(0,3)}</span><small>{dateLabel(weekStart,di)}</small></button>)}</div> <div className="aw-schedule-controls">
  <div className="aw-schedule-control-row"><b>Whole week</b><button type="button" className="aw-status-btn" onClick={()=>{setWeekStatus('');setDayStatuses(Object.fromEntries(days.map(d=>[d,'Vacation'])));setShowTimetableEditor(false)}}>Set full week vacation</button><button type="button" className="aw-status-clear" onClick={()=>{setWeekStatus('');setDayStatuses({});setShowTimetableEditor(false)}}>Clear status</button></div>
  <div className="aw-schedule-control-row"><b>{day} only</b><select aria-label="Set selected day status" value={dayStatuses[day]||''} onChange={e=>{const v=e.target.value;setWeekStatus('');setDayStatuses(x=>({...x,[day]:v}));setShowTimetableEditor(false)}}><option value="">Normal schedule</option><option>Vacation</option><option>Holiday</option><option>GH</option><option>Examination</option><option>College Activity</option></select></div>
 </div>
 {statusForDay(day)?<div className="aw-full-day-status"><b>{statusForDay(day)}</b><span>{days.every(d=>statusForDay(d)===statusForDay(day))?'Applied to Monday–Saturday':'Applied to all periods on '+day}</span><button type="button" onClick={()=>{setWeekStatus('');setDayStatuses(x=>({...x,[day]:''}))}}>Remove status</button></div>:null}

 {showTimetableEditor&&<div className="aw-timetable-entry">
  <div className="aw-timetable-entry-head"><div><b>{entries.some(e=>e.day===day&&e.slot===Number(slot))?'Edit class':'Add a class'}</b><small>{day} · {dateLabel(weekStart,days.indexOf(day))} · {slots[Number(slot)]}</small></div><button type="button" className="aw-inline-edit" onClick={()=>setShowTimetableEditor(false)}>Close</button></div>
  <div className="aw-form-grid">
   <label className="aw-field">Class type<select value={entry.kind} onChange={e=>setEntry(v=>({...v,kind:e.target.value,subject:e.target.value==='Clinical'?'':v.subject,room:e.target.value==='Clinical'?'':v.room}))}><option>Lecture</option><option>Practical</option><option>Clinical</option><option>Programme / Event</option><option>Examination</option><option>GH</option><option>Activity</option></select></label>
   {entry.kind==='Clinical'?<label className="aw-field">Clinical duty teacher<input autoFocus list="aw-clinical-teacher-suggestions" value={entry.faculty} onChange={e=>setEntry(v=>({...v,faculty:e.target.value}))} placeholder="Teacher on clinical duty"/><datalist id="aw-clinical-teacher-suggestions">{[...new Set(entries.map(x=>x.faculty).filter(Boolean))].map(name=><option key={name} value={name}/>)}</datalist></label>:<><label className="aw-field">{entry.kind==='Examination'?'Exam title (optional)':'Subject / activity'}<input autoFocus value={entry.subject} onChange={e=>setEntry(v=>({...v,subject:e.target.value}))} placeholder={entry.kind==='Examination'?'e.g. Internal assessment':'e.g. Medical Surgical Nursing'}/></label><label className="aw-field">Faculty<input list="aw-faculty-suggestions" value={entry.faculty} onChange={e=>setEntry(v=>({...v,faculty:e.target.value}))} placeholder="Faculty name"/><datalist id="aw-faculty-suggestions">{[...new Set(entries.map(x=>x.faculty).filter(Boolean))].map(name=><option key={name} value={name}/>)}</datalist></label><label className="aw-field">Room / department<input value={entry.room} onChange={e=>setEntry(v=>({...v,room:e.target.value}))} placeholder="Room or department"/></label></>}
   <label className="aw-field">Duration (periods)<input type="number" min="1" max={slots.length-Number(slot)} value={span} onChange={e=>setSpan(e.target.value)}/></label>
  </div>
  <div className="aw-repeat-days"><b>Repeat this class on other days</b><div>{days.filter(d=>d!==day).map(d=><label key={d}><input type="checkbox" checked={repeatDays.includes(d)} onChange={e=>setRepeatDays(v=>e.target.checked?[...v,d]:v.filter(x=>x!==d))}/>{d.slice(0,3)}</label>)}</div><small>Same period, subject and faculty will be copied to selected days. You can edit any copy later.</small></div><div className="aw-timetable-entry-actions"><button type="button" className="secondary" onClick={()=>setShowTimetableEditor(false)}>Cancel</button><button type="button" className="primary" onClick={()=>{const existing=entries.find(e=>e.day===day&&e.slot===Number(slot));if(existing){if(entry.kind==='Clinical'&&!entry.faculty.trim())return onNotice?.('Enter the clinical duty teacher name.','error');if(entry.kind==='Clinical'&&entries.some(x=>x.id!==existing.id&&x.day===day&&x.kind==='Clinical'&&x.faculty.trim().toLowerCase()!==entry.faculty.trim().toLowerCase()))return onNotice?.('Only one clinical duty teacher can be assigned for '+day+'.','error');if(entry.kind!=='Clinical'&&!entry.subject.trim()&&entry.kind!=='Examination')return onNotice?.('Enter a subject or activity name.','error');const editSpan=Math.max(1,Math.min(Number(span)||1,slots.length-Number(slot)));const overlap=entries.find(x=>x.id!==existing.id&&x.day===day&&Number(slot)<Number(x.slot)+(Number(x.span)||1)&&Number(x.slot)<Number(slot)+editSpan);if(overlap)return onNotice?.('These periods overlap another class. Choose a different period range.','error');setEntries(rows=>rows.map(x=>x.id===existing.id?{...x,...entry,room:entry.kind==='Clinical'?'':entry.room,span:editSpan}:x));setShowTimetableEditor(false);setEntry({subject:'',faculty:'',room:'',kind:'Lecture'})}else addEntry()}}><Plus size={15}/> Save class</button></div>
 </div>}
 </>}{tool==='master_rotation'&&<><div className="aw-form-grid"><label className="aw-field">Posting start date<input type="date" value={rotationStart} onChange={e=>setRotationStart(e.target.value)}/></label><label className="aw-field">Rotation weeks<input type="number" min="1" max="52" value={weeks} onChange={e=>setWeeks(Number(e.target.value))}/></label><label className="aw-field">Student groups (comma separated)<input value={groups.join(', ')} onChange={e=>setGroups(e.target.value.split(',').map(x=>x.trim()).filter(Boolean))}/></label><label className="aw-field">Departments / postings (comma separated)<input value={departments.join(', ')} onChange={e=>setDepartments(e.target.value.split(',').map(x=>x.trim()).filter(Boolean))}/></label><label className="aw-field">Clinical instructors<input value={instructors} onChange={e=>setInstructors(e.target.value)} placeholder="Names, comma separated"/></label></div><button className="primary" onClick={makeRotation}><RefreshCw size={15}/> Generate rotation plan</button>{rotationRows.length>0&&<><div className="aw-table-tools"><span><b>Editable rotation matrix</b><small>Change a group's name or select a different posting week in any department cell.</small></span></div><div className="aw-table-wrap"><table className="aw-table"><thead><tr><th>Group</th>{departments.map(d=><th>{d}</th>)}</tr></thead><tbody>{rotationRows.map((r,ri)=><tr><th><input value={r.group} onChange={e=>setRotationRows(rows=>rows.map((x,i)=>i===ri?{...x,group:e.target.value}:x))}/></th>{departments.map(d=>{const allocation=r.allocations.find(a=>a.department===d);return <td><select value={allocation?.week||''} onChange={e=>setRotationRows(rows=>rows.map((x,i)=>i===ri?{...x,allocations:[...x.allocations.filter(a=>a.department!==d),...(e.target.value?[{department:d,week:Number(e.target.value)}]:[])]}:x))}><option value="">—</option>{Array.from({length:Number(weeks)||1},(_,i)=><option value={i+1}>Week {i+1}</option>)}</select></td>})}</tr>)}</tbody></table><p className="aw-help">Rotation pattern repeats when the number of groups exceeds available departments. Verify hospital capacity and official clinical-hour requirements before publishing.</p></div></>}<h3>Integrated theory / practical periods</h3><label className="aw-field">Period times<textarea value={slots.join('\n')} onChange={e=>setSlots(e.target.value.split('\n').filter(x=>x.trim()))}/></label><div className="aw-form-grid"><label className="aw-field">Day<select value={day} onChange={e=>setDay(e.target.value)}>{days.map(x=><option>{x}</option>)}</select></label><label className="aw-field">Period<select value={slot} onChange={e=>setSlot(Number(e.target.value))}>{slots.map((x,i)=><option value={i}>{x}</option>)}</select></label><label className="aw-field">Subject / activity<input value={entry.subject} onChange={e=>setEntry(v=>({...v,subject:e.target.value}))}/></label><label className="aw-field">Faculty<input value={entry.faculty} onChange={e=>setEntry(v=>({...v,faculty:e.target.value}))}/></label></div><button className="secondary" onClick={addEntry}><Plus size={15}/> Add theory / practical entry</button>{entries.length>0&&<p className="aw-help">{entries.length} academic timetable entries added.</p>}</>}
 {tool==='attendance'?<div className="aw-attendance">{genericFields()}
 <div className="aw-attendance-setup">
  <label className="aw-field">Academic session<input value={attendanceSession} onChange={e=>setAttendanceSession(e.target.value)} placeholder="2026-27"/></label>
  <label className="aw-field">Semester start<input type="date" value={fields.semesterStart||''} onChange={e=>{const start=e.target.value;updateField('semesterStart',start);const next=monthsForRange(start,fields.semesterEnd||'');setAttendanceMonths(next);setAttendanceWorking(x=>Object.fromEntries(next.map(m=>[m,x[m]??0])));}}/></label>
  <label className="aw-field">Semester end<input type="date" value={fields.semesterEnd||''} onChange={e=>{const end=e.target.value;updateField('semesterEnd',end);const next=monthsForRange(fields.semesterStart||'',end);setAttendanceMonths(next);setAttendanceWorking(x=>Object.fromEntries(next.map(m=>[m,x[m]??0])));}}/></label>
 </div>
 <div className="aw-attendance-months">
  <div><b>Month-wise working days</b><small>Months are generated automatically from the semester start and end dates. Enter actual working days after excluding holidays and vacations.</small></div>
  {attendanceMonths.length>0?<div className="aw-month-config">{attendanceMonths.map(m=><label key={m}>{m}<input type="number" min="0" value={attendanceWorking[m]??0} onChange={e=>setAttendanceWorking(x=>({...x,[m]:e.target.value===''?'':Math.max(0,Number(e.target.value))}))}/></label>)}</div>:<p className="aw-help">Select valid semester start and end dates to generate the months.</p>}
 </div>
 <div className="aw-attendance-actions"><b>Student list · {attendanceStudents.length} {attendanceStudents.length===1?'student':'students'}</b><div><label className="aw-field" style={{display:'inline-flex',minWidth:130,margin:0}}>Total students<input aria-label="Total number of students" type="number" min="1" max="1000" value={attendanceStudentCount} onChange={e=>setAttendanceStudentCount(e.target.value)} placeholder="e.g. 60"/></label><button type="button" className="primary" onClick={generateAttendanceRows}>Generate table</button><label className="secondary aw-import-label">Import student list<input type="file" accept=".csv,text/csv" onChange={e=>{const file=e.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{const lines=String(reader.result||'').split(/\r?\n/).filter(Boolean);const parsed=lines.slice(1).map(line=>{const cols=line.split(',').map(x=>x.trim().replace(/^"|"$/g,''));return {id:uid(),rollNo:cols[0]||'',studentName:cols[1]||'',present:{}}}).filter(x=>x.rollNo||x.studentName);setAttendanceStudents(x=>[...x,...parsed]);onNotice?.(parsed.length+' students imported.','success');setAttendanceStudentCount(v=>Number(v||0)+parsed.length)};reader.readAsText(file);e.target.value=''}}/></label><button type="button" className="primary" onClick={()=>{setAttendanceStudents(x=>[...x,{id:uid(),rollNo:String(x.length+1),studentName:'',present:{}}]);setAttendanceStudentCount(x=>Number(x||0)+1)}}>＋ Add student</button></div></div>
 <div className="aw-attendance-table-wrap"><table className="aw-attendance-table"><thead><tr><th rowSpan="2">Roll No.</th><th rowSpan="2">Student name</th>{attendanceMonths.map(m=><th>{m}</th>)}<th rowSpan="2">Total present</th><th rowSpan="2">Working days</th><th rowSpan="2">Attendance %</th><th rowSpan="2">Action</th></tr><tr>{attendanceMonths.map(m=><th>{attendanceWorking[m]??0} days</th>)}</tr></thead><tbody>{attendanceStudents.map(st=>{const present=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(st.present?.[m])||0),0);const working=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(attendanceWorking[m])||0),0);return <tr><td><input aria-label="Roll number" value={st.rollNo} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,rollNo:e.target.value}:x))}/></td><td><input aria-label="Student name" value={st.studentName} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,studentName:e.target.value}:x))}/></td>{attendanceMonths.map(m=><td><input aria-label={m+' present days'} type="number" min="0" max={Number(attendanceWorking[m])} value={st.present?.[m]??''} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,present:{...x.present,[m]:e.target.value===''?'':Math.min(Math.max(0,Number(e.target.value)),Number(attendanceWorking[m]))}}:x))}/></td>)}<td className="aw-attendance-total">{present}</td><td>{working}</td><td className="aw-attendance-total">{working?(present/working*100).toFixed(2)+'%':'—'}</td><td><button type="button" className="aw-remove" onClick={()=>{setAttendanceStudents(xs=>xs.filter(x=>x.id!==st.id));setAttendanceStudentCount(x=>Math.max(0,Number(x||0)-1))}}>Remove</button></td></tr>})}</tbody></table></div><div className="aw-attendance-mobile-list">{attendanceStudents.map((st,idx)=>{const present=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(st.present?.[m])||0),0);const working=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(attendanceWorking[m])||0),0);return <article className="aw-student-card" key={st.id}><div className="aw-student-card-head"><b>Student {idx+1}</b><button type="button" className="aw-remove" onClick={()=>{setAttendanceStudents(xs=>xs.filter(x=>x.id!==st.id));setAttendanceStudentCount(x=>Math.max(0,Number(x||0)-1))}}>Remove</button></div><div className="aw-student-identity"><label>Roll number<input aria-label="Roll number" value={st.rollNo} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,rollNo:e.target.value}:x))}/></label><label>Student name<input aria-label="Student name" value={st.studentName} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,studentName:e.target.value}:x))}/></label></div><div className="aw-student-month-grid">{attendanceMonths.map(m=><label key={m}><span>{m}<small>{attendanceWorking[m]??0} working days</small></span><input aria-label={m+' present days'} type="number" inputMode="numeric" min="0" max={Number(attendanceWorking[m])} value={st.present?.[m]??''} onChange={e=>setAttendanceStudents(xs=>xs.map(x=>x.id===st.id?{...x,present:{...x.present,[m]:e.target.value===''?'':Math.min(Math.max(0,Number(e.target.value)),Number(attendanceWorking[m]))}}:x))}/></label>)}</div><div className="aw-student-summary"><span>Present <b>{present}</b></span><span>Working <b>{working}</b></span><span>Attendance <b>{working?(present/working*100).toFixed(2)+'%':'—'}</b></span></div></article>})}</div>
 <p className="aw-help">Enter only each student's present days per month. Total present days and semester percentage are calculated automatically. Working days are common for the selected class and semester.</p>
 </div>:<>{tool==='timetable'?null:tool==='question_paper'?<div className="aw-question-builder">{genericFields()}<div className="aw-question-summary"><div><small>Questions added</small><b>{entries.length}</b></div><div><small>Marks assigned</small><b>{entries.reduce((n,r)=>n+(Number(r.marks)||0),0)}</b></div><div><small>Maximum marks</small><b>{Number(fields.maxMarks)||0}</b></div></div>{entries.reduce((n,r)=>n+(Number(r.marks)||0),0)!==Number(fields.maxMarks)&&<p className="aw-question-warning">Question marks total {entries.reduce((n,r)=>n+(Number(r.marks)||0),0)}. Paper maximum is {Number(fields.maxMarks)||0}; check the distribution before publishing.</p>}<div className="aw-question-add"><h3>Add a question</h3><div className="aw-form-grid"><label className="aw-field">Section<input value={fields.questionSection||'Section A'} onChange={e=>updateField('questionSection',e.target.value)} placeholder="Section A"/></label><label className="aw-field">Question type<select value={fields.questionType||'Short answer'} onChange={e=>updateField('questionType',e.target.value)}><option>MCQ</option><option>Very short answer</option><option>Short answer</option><option>Long answer</option><option>Case-based question</option></select></label><label className="aw-field">Marks<input type="number" min="0" step="0.5" value={fields.questionMarks||''} onChange={e=>updateField('questionMarks',e.target.value)} placeholder="e.g. 5"/></label><label className="aw-field">Choice / notes<input value={fields.questionChoice||''} onChange={e=>updateField('questionChoice',e.target.value)} placeholder="e.g. Attempt any 2"/></label></div><label className="aw-field">Question<textarea rows="3" value={fields.questionText||''} onChange={e=>updateField('questionText',e.target.value)} placeholder="Write the complete question here..."/></label><button type="button" className="primary" onClick={()=>{if(!String(fields.questionText||'').trim())return onNotice?.('Enter the question text first.','error');if(!(Number(fields.questionMarks)>0))return onNotice?.('Enter marks greater than zero.','error');setEntries(rows=>[...rows,{id:uid(),section:String(fields.questionSection||'Section A').trim()||'Section A',type:fields.questionType||'Short answer',question:fields.questionText.trim(),marks:Number(fields.questionMarks),choice:fields.questionChoice||''}]);updateField('questionText','');updateField('questionMarks','');updateField('questionChoice','');}}>＋ Add question</button><button type="button" className="secondary" onClick={()=>{const next=String.fromCharCode(65+Math.min(25,new Set(entries.map(r=>r.section)).size));updateField('questionSection','Section '+next);}}>＋ Add section</button></div><div className="aw-question-list"><h3>Paper structure</h3>{[...new Set(entries.map(r=>r.section))].map(section=><section className="aw-question-section" key={section}><h4>{section} <small>· {entries.filter(r=>r.section===section).length} questions · {entries.filter(r=>r.section===section).reduce((n,r)=>n+(Number(r.marks)||0),0)} marks</small></h4>{entries.filter(r=>r.section===section).map((r,index)=><article className="aw-question-card" key={r.id}><div className="aw-question-card-top"><b>Q{entries.indexOf(r)+1}</b><span>{r.type} · {r.marks} marks</span><button type="button" className="aw-remove" onClick={()=>removeEntry(r.id)}>Remove</button></div><textarea aria-label="Question text" value={r.question} onChange={e=>updateEntry(r.id,'question',e.target.value)}/><div className="aw-form-grid"><label className="aw-field">Section<input value={r.section} onChange={e=>updateEntry(r.id,'section',e.target.value)}/></label><label className="aw-field">Type<select value={r.type||'Short answer'} onChange={e=>updateEntry(r.id,'type',e.target.value)}><option>MCQ</option><option>Very short answer</option><option>Short answer</option><option>Long answer</option><option>Case-based question</option></select></label><label className="aw-field">Marks<input type="number" min="0" step="0.5" value={r.marks} onChange={e=>updateEntry(r.id,'marks',Number(e.target.value))}/></label><label className="aw-field">Choice / notes<input value={r.choice||''} onChange={e=>updateEntry(r.id,'choice',e.target.value)}/></label></div></article>)}</section>)}{!entries.length&&<p className="aw-help">No questions added yet. Add a section and start building the paper.</p>}</div></div>:genericFields()}{['duty_roster','marks','academic_calendar'].includes(tool)&&<><div className="aw-table-tools"><span><b>Direct table editing</b><small>Click any cell to type. Changes are included when you save or publish.</small></span><button className="primary" onClick={()=>addBlankEntry(tool==='attendance'?{studentName:'',rollNo:'',status:'P',notes:''}:tool==='duty_roster'?{teacher:'',venue:'',startTime:'',endTime:'',notes:''}:tool==='marks'?{studentName:'',rollNo:'',marks:'',maxMarks:fields.maxMarks,notes:''}:{date:fields.eventDate||'',title:'',venue:'',notes:''})}><Plus size={15}/> Add blank row</button></div>{entries.length>0&&<div className="aw-table-wrap"><table className="aw-table"><thead><tr>{Object.keys(entries[0]).filter(k=>k!=='id').map(k=><th>{k}</th>)}<th>Action</th></tr></thead><tbody>{entries.map(r=><tr key={r.id}>{Object.keys(r).filter(k=>k!=='id').map(k=><td><input aria-label={k} value={r[k]??''} onChange={e=>updateEntry(r.id,k,e.target.value)}/></td>)}<td><button className="aw-remove" onClick={()=>removeEntry(r.id)}>Remove</button></td></tr>)}</tbody></table></div>}</>}</>}
 <details className="aw-signature-settings"><summary><span>Signature & approval template</span><small>{signatureBlocks.length} signatories · appears on PDF</small></summary><p className="aw-help">Add the authorities who need to sign this document. Their blocks will appear at the bottom of the PDF in the same left-to-right order.</p><div className="aw-signature-editor-list">{signatureBlocks.map((block,index)=><div className="aw-signature-editor-card" key={block.id||index}><div className="aw-signature-editor-head"><b>Signature {index+1}</b><button type="button" className="aw-remove" onClick={()=>setSignatureBlocks(rows=>rows.filter((_,i)=>i!==index))}>Remove</button></div><div className="aw-form-grid"><label className="aw-field">Authority / signatory name<input value={block.name||''} onChange={e=>setSignatureBlocks(rows=>rows.map((x,i)=>i===index?{...x,name:e.target.value}:x))} placeholder="e.g. Principal"/></label><label className="aw-field">Designation / role<input value={block.role||''} onChange={e=>setSignatureBlocks(rows=>rows.map((x,i)=>i===index?{...x,role:e.target.value}:x))} placeholder="e.g. Principal, GNC Haldwani"/></label><label className="aw-field">Text below signature<input value={block.caption||''} onChange={e=>setSignatureBlocks(rows=>rows.map((x,i)=>i===index?{...x,caption:e.target.value}:x))} placeholder="e.g. College seal"/></label></div></div>)}</div><button type="button" className="secondary" disabled={signatureBlocks.length>=4} onClick={()=>setSignatureBlocks(rows=>[...rows,{id:uid(),name:'',role:'',caption:''}])}>＋ Add signatory {signatureBlocks.length>=4?'(maximum 4)':''}</button><label className="aw-field">Additional footer note<input value={signatureNote} onChange={e=>setSignatureNote(e.target.value)} placeholder="e.g. Verified and approved for academic session 2026–27"/></label></details>
 {tool==='timetable'&&<div className="aw-print-sheet aw-timetable-print-sheet">
 <header className="aw-print-header"><h1>{title||'Weekly Timetable'}</h1><p>{fields.course||'Course'} · Semester / Year {fields.semester||'—'}</p><p>{weekRangeLabel(weekStart)}</p></header>
 <table className="aw-print-table aw-timetable-print-table"><thead><tr><th>Period / Time</th>{days.map((d,di)=><th key={d}>{d}<small className="aw-print-day-date">{dateLabel(weekStart,di)}</small></th>)}</tr></thead><tbody>{slots.map((period,i)=>{const isBreak=/lunch|break/i.test(period);return <tr key={i} className={isBreak?'aw-print-break-row':''}><th>{formatPeriod(period)}</th>{isBreak?<td className="aw-print-break-cell" colSpan={days.length}>LUNCH / BREAK</td>:days.map(d=>{const status=statusForDay(d);const item=entries.find(e=>e.day===d&&e.slot===i);const covered=entries.some(e=>e.day===d&&e.slot<i&&i<e.slot+(e.span||1));if(covered)return null;const width=item?Math.max(1,Math.min(Number(item.span)||1,slots.length-i)):1;return <td key={d} rowSpan={width}>{status|| (item?<div className="aw-print-timetable-entry"><b>{item.kind==='Clinical'?'CLINICAL':item.kind==='Practical'?'PRACTICAL':item.kind==='Examination'?'EXAMINATION':item.subject||item.kind}</b>{item.kind==='Practical'&&item.subject&&<small>{item.subject}</small>}{item.kind==='Clinical'&&item.faculty&&<small>Duty teacher: {item.faculty}</small>}{item.kind==='Examination'&&item.subject&&<small>{item.subject}</small>}{item.kind!=='Clinical'&&item.kind!=='Examination'&&item.faculty&&<small>{item.faculty}</small>}{item.kind!=='Clinical'&&item.room&&<small>{item.room}</small>}{width>1&&<small>{width} consecutive periods</small>}</div>:null)}</td>})}</tr>})}</tbody></table>
 {(signatureBlocks.length>0||signatureNote.trim())&&<div className="aw-print-signature-area">{signatureNote.trim()&&<p className="aw-print-signature-note">{signatureNote}</p>}{signatureBlocks.length>0&&<div className="aw-print-signature-grid">{signatureBlocks.map((block,index)=><div className="aw-print-signature-block" key={block.id||index}><div className="aw-print-signature-line"></div><b>{block.name||' '}</b>{block.role&&<span>{block.role}</span>}{block.caption&&<small>{block.caption}</small>}</div>)}</div>}</div>}
 <footer className="aw-print-footer">GNC Class · Weekly Timetable</footer>
 </div>}
 {tool==='attendance'&&<div className="aw-print-sheet aw-attendance-print-sheet">
  <header className="aw-print-header"><h1>{title||'Attendance Register'}</h1><p>{fields.course||'Course'} · Semester / Year {fields.semester||'—'} · Academic session {attendanceSession}</p>{(fields.semesterStart||fields.semesterEnd)&&<p>{fields.semesterStart||'—'} to {fields.semesterEnd||'—'}</p>}</header>
  <table className="aw-print-table aw-attendance-print-table"><thead><tr><th>Roll No.</th><th>Student name</th>{attendanceMonths.map(m=><th key={m}>{m}<small>{attendanceWorking[m]??0} working days</small></th>)}<th>Total present</th><th>Working days</th><th>Attendance %</th></tr></thead>
   <tbody>{attendanceStudents.map(st=>{const present=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(st.present?.[m])||0),0);const working=attendanceMonths.reduce((n,m)=>n+Math.max(0,Number(attendanceWorking[m])||0),0);return <tr key={st.id}><td>{st.rollNo||'—'}</td><td>{st.studentName||'—'}</td>{attendanceMonths.map(m=><td key={m}>{st.present?.[m]??'—'}</td>)}<td><b>{present}</b></td><td>{working}</td><td><b>{working?(present/working*100).toFixed(2)+'%':'—'}</b></td></tr>})}</tbody>
  </table>
  {(signatureBlocks.length>0||signatureNote.trim())&&<div className="aw-print-signature-area">{signatureNote.trim()&&<p className="aw-print-signature-note">{signatureNote}</p>}{signatureBlocks.length>0&&<div className="aw-print-signature-grid">{signatureBlocks.map((block,index)=><div className="aw-print-signature-block" key={block.id||index}><div className="aw-print-signature-line"></div><b>{block.name||' '}</b>{block.role&&<span>{block.role}</span>}{block.caption&&<small>{block.caption}</small>}</div>)}</div>}</div>}
  <footer className="aw-print-footer">GNC Class · Attendance Register · {attendanceStudents.length} students</footer>
 </div>}
 {['master_rotation','lesson_plan','notice'].includes(tool)&&<div className="aw-print-sheet aw-document-print-sheet">
 <header className="aw-print-header"><h1>{title||currentTool?.[1]||'Academic Document'}</h1><p>{fields.course||collegeName||'GNC Class'} · {fields.semester?'Semester / Year '+fields.semester:''}</p></header>
 {tool==='master_rotation'&&<><p><b>Posting start:</b> {rotationStart||'—'} · <b>Duration:</b> {weeks} weeks</p><table className="aw-print-table aw-data-print-table"><thead><tr><th>Student group</th>{departments.map(d=><th key={d}>{d}</th>)}</tr></thead><tbody>{rotationRows.map((r,i)=><tr key={i}><td>{r.group}</td>{departments.map(d=>{const x=r.allocations?.find(v=>v.department===d);return <td key={d}>{x?rotationDate(x.week):'—'}</td>})}</tr>)}</tbody></table><p><b>Clinical instructors:</b> {instructors||'—'}</p></>}
 {tool==='lesson_plan'&&<div className="aw-document-print-content"><p><b>Topic:</b> {fields.topic||'—'}</p><p><b>Date:</b> {fields.date||'—'}</p><p><b>Learning objectives</b><br/>{fields.objectives||'—'}</p><p><b>Teaching method:</b> {fields.method||'—'}</p><p><b>Teaching aids:</b> {fields.aids||'—'}</p><p><b>Evaluation</b><br/>{fields.evaluation||'—'}</p></div>}
 {tool==='notice'&&<div className="aw-document-print-content"><p><b>College:</b> {collegeName||'—'}</p><p><b>To:</b> {fields.recipient||'—'}</p><p><b>Subject:</b> {fields.subject||'—'}</p><p><b>Date:</b> {fields.date||'—'}</p><p>{fields.content||'—'}</p></div>}
 {(signatureBlocks.length>0||signatureNote.trim())&&<div className="aw-print-signature-area">{signatureNote.trim()&&<p className="aw-print-signature-note">{signatureNote}</p>}{signatureBlocks.length>0&&<div className="aw-print-signature-grid">{signatureBlocks.map((block,index)=><div className="aw-print-signature-block" key={block.id||index}><div className="aw-print-signature-line"></div><b>{block.name||' '}</b>{block.role&&<span>{block.role}</span>}{block.caption&&<small>{block.caption}</small>}</div>)}</div>}</div>}
 <footer className="aw-print-footer">GNC Class · {currentTool?.[1]||'Academic document'}</footer>
 </div>}
 {tool==='question_paper'&&<div className="aw-print-sheet aw-question-print-sheet">
 <header className="aw-print-header"><h1>{collegeName||'GNC Class'}</h1><h2>{title||'Question Paper'}</h2><p>{fields.examType||'Examination'} · {fields.course||'Course'} · Semester / Year {fields.semester||'—'}</p><p><b>Subject:</b> {fields.subject||'—'} {fields.subjectCode?'('+fields.subjectCode+')':''} · <b>Date:</b> {fields.date||'—'}</p><p><b>Duration:</b> {fields.duration||'—'} · <b>Maximum marks:</b> {fields.maxMarks||'—'}</p></header>
 {fields.instructions&&<div className="aw-question-print-instructions"><b>General instructions</b><p>{fields.instructions}</p></div>}
 {[...new Set(entries.map(r=>r.section))].map(section=><section className="aw-question-print-section" key={section}><h3>{section}</h3><ol>{entries.filter(r=>r.section===section).map((r,i)=><li key={r.id}><div className="aw-question-print-row"><span>{r.question}</span><b>({r.marks} marks)</b></div>{r.choice&&<p className="aw-question-print-choice">{r.choice}</p>}<small>{r.type}</small></li>)}</ol></section>)}
 {(signatureBlocks.length>0||signatureNote.trim())&&<div className="aw-print-signature-area">{signatureNote.trim()&&<p className="aw-print-signature-note">{signatureNote}</p>}{signatureBlocks.length>0&&<div className="aw-print-signature-grid">{signatureBlocks.map((block,index)=><div className="aw-print-signature-block" key={block.id||index}><div className="aw-print-signature-line"></div><b>{block.name||' '}</b>{block.role&&<span>{block.role}</span>}{block.caption&&<small>{block.caption}</small>}</div>)}</div>}</div>}
 <footer className="aw-print-footer">GNC Class · {entries.length} questions · {entries.reduce((n,r)=>n+(Number(r.marks)||0),0)} marks</footer>
 </div>}
 {TABLE_SCHEMAS[tool]&&<div className="aw-print-sheet aw-data-print-sheet">
 <header className="aw-print-header"><h1>{title||'Academic Register'}</h1><p>{fields.course||'Course'} · Semester / Year {fields.semester||'—'} · {tool==='attendance'?'Attendance date: '+(fields.date||'—')+' · Group: '+(fields.studentGroup||'—'):tool==='duty_roster'?'Duty roster':tool==='marks'?'Subject: '+(fields.subject||'—'):'Academic calendar'}</p></header>
 <table className="aw-print-table aw-data-print-table"><thead><tr>{TABLE_SCHEMAS[tool].map(c=><th key={c[0]}>{c[1]}</th>)}{tool==='marks'&&<th>Percentage</th>}</tr></thead><tbody>{entries.map((r,i)=><tr key={r.id||i}>{TABLE_SCHEMAS[tool].map(c=><td key={c[0]}>{c[2]==='select'?(r[c[0]]||'P'):r[c[0]]||'—'}</td>)}{tool==='marks'&&<td>{Number(r.maxMarks)>0&&r.marksObtained!==''?(Number(r.marksObtained)/Number(r.maxMarks)*100).toFixed(2)+'%':'—'}</td>}</tr>)}</tbody></table>{(signatureBlocks.length>0||signatureNote.trim())&&<div className="aw-print-signature-area">{signatureNote.trim()&&<p className="aw-print-signature-note">{signatureNote}</p>}{signatureBlocks.length>0&&<div className="aw-print-signature-grid">{signatureBlocks.map((block,index)=><div className="aw-print-signature-block" key={block.id||index}><div className="aw-print-signature-line"></div><b>{block.name||' '}</b>{block.role&&<span>{block.role}</span>}{block.caption&&<small>{block.caption}</small>}</div>)}</div>}</div>}<footer className="aw-print-footer">GNC Class · {entries.length} records</footer></div>}
 
 <div className="aw-actions"><button type="button" className="secondary aw-download-pdf" disabled={busy} onClick={downloadPdf}><Download size={15}/> {busy?'Preparing PDF…':'Download PDF'}</button>{pendingPdf&&<button type="button" className="primary aw-share-pdf" onClick={sharePdf}><Download size={15}/> Share / Save PDF</button>}<button className="secondary" onClick={print}><Printer size={15}/> Print preview</button><button className="secondary" onClick={exportTable}><Download size={15}/> Export CSV</button><button className="primary" disabled={busy||isPlatformAdmin&&!collegeId} onClick={()=>save('draft')}><Save size={15}/>{busy?'Saving…':'Save draft'}</button><button className="primary" disabled={busy||isPlatformAdmin&&!collegeId} onClick={()=>save('published')}><CheckCircle2 size={15}/> Publish</button></div>
 <div className="aw-help"><AlertTriangle size={15}/> Publishing means the document is marked as approved for your college workspace; verify dates, allocations and institutional rules before sharing.</div>
 </div></>}
 </section>
}
