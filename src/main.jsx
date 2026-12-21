// GNC weekly lunch settings release
import React from 'react';
import{createRoot}from'react-dom/client';
import App from './App.jsx';
import './styles.css';

// Disable the stale offline shell while the app is stabilised.
// Old service-worker caches can keep serving outdated entry bundles after deploys.
if('serviceWorker' in navigator){
 window.addEventListener('load',()=>{
  navigator.serviceWorker.getRegistrations()
   .then(registrations=>Promise.all(registrations.map(registration=>registration.unregister())))
   .catch(()=>{});
  if('caches' in window){
   caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('gnc-class-')).map(key=>caches.delete(key)))).catch(()=>{});
  }
 });
}
class AppErrorBoundary extends React.Component{
 constructor(props){super(props);this.state={failed:false}}
 static getDerivedStateFromError(){return{failed:true}}
 componentDidCatch(error){console.error('GNC Class render error:',error)}
 render(){
  if(this.state.failed)return <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,fontFamily:'system-ui,sans-serif',color:'#26364c',background:'#f5f7fb'}}><section style={{maxWidth:420,textAlign:'center'}}><h2>GNC Class could not load</h2><p>Please refresh once. If the problem continues, contact your college administrator.</p><button onClick={()=>window.location.reload()} style={{padding:'12px 20px',border:0,borderRadius:10,background:'#345fc4',color:'#fff',fontWeight:700}}>Reload website</button></section></main>;
  return this.props.children;
 }
}
createRoot(document.getElementById('root')).render(<React.StrictMode><AppErrorBoundary><App/></AppErrorBoundary></React.StrictMode>);
