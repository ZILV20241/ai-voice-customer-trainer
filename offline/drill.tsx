import {createRoot} from 'react-dom/client'
const learner={display_name:'训练员',role:'employee',id:'local',username:'local'}
const log=[], attempts={}
let active
const now=()=>new Date().toISOString()
function add(role,text){active.turns.push({id:active.turns.length+1,role,text,created_at:now()})}
function share(){
 const sc=active.scenario
 if(!active.turns.some(t=>t.post))active.turns.at(-1).post={kind:sc.media_type,url:sc.url,title:sc.title,summary:sc.public_situation}
}
function localApi(path, opts){
 const args=JSON.parse(opts?.body||'{}')
 if(path==='/api/auth/me')return {employee:learner}
 if(path==='/api/overview')return {employee:learner,scenarios:cases,scenario:cases[0],voices:EMPTY_VOICES,stats:{total:log.length,average:null,best:null},recent_sessions:log.slice(0,5),daily:log.length,cleared:[...new Set(log.map(s=>s.scenario.id))]}
 if(path.startsWith('/api/sessions?'))return log
 if(path==='/api/sessions'){
  const pool=cases.filter(s=>s.difficulty==='进阶')
  const sc=args.mode==='exam'?pool[Math.floor(Math.random()*pool.length)]:cases.find(c=>c.id===args.scenario_id)
  const n=attempts[sc.id]||0;attempts[sc.id]=n+1
  active={id:'practice'+(log.length+1),scenario_id:sc.id,voice_id:args.voice_id,scenario:{...sc,...sc.roles[n%6]},turns:[],mode:args.mode,status:'active',created_at:now()}
  add('customer',active.scenario.customer_opening);return active
 }
 if(path.endsWith('/finish')){
  active.status='completed';active.duration_seconds=args.duration_seconds;active.ended_at=now()
  active.report={unscored:true,dimensions:{},call_quality_score:0,summary:'自测参考 · '+active.scenario.evaluation_brief,grade:'自测',strengths:[],next_practice:[active.scenario.hidden_facts[0],active.scenario.evaluation_brief],critical_errors:[],missing_actions:[],violations:[],tags:[],evidence:[]}
  active.grade="已练习";active.score=null;log.unshift(active);return active
 }
 return log.find(r=>path.endsWith('/'+r.id))||active
}
window.fetch=async (path,opts)=>new Response(JSON.stringify(localApi(path,opts)),{status:200})
function OfficialVoiceCall({onConnected,onEnded,tip}){
 const [text,setText]=useState('')
 const [rev,refresh]=useState(0)
 const sc=active.scenario
 useEffect(()=>{onConnected()},[])
 const submitted=active.turns.some(t=>t.role==='employee')
 return <main className="drill">
  <div className="drill-title"><b>石头售后　/　离线文字练习</b><span>第 {log.length+1} 次 · {sc.media_type}题</span></div>
  <div className="drill-layout">
    <section className="drill-info">
      <img src="ORBITART" alt=""/>
      <div><small>{active.mode==="exam"?"独立判断":sc.style} · {sc.device}</small>
      <h1>{sc.customer_name}</h1><p>{sc.customer_opening}</p></div>
      <div className="cue">{tip||'先回应顾虑，按需要索取资料，再说出你的下一步安排。'}<br/>本地自测使用预设台词。回复后可核对原帖背景和参考要点。</div>
    </section>
    <section className="drill-log">
      <CallLog key={rev} live name={sc.customer_name} lines={active.turns} ask={async()=>{share();refresh(rev+1)}}/>
      <form onSubmit={e=>{
       e.preventDefault();const input=text.trim();if(!input)return
       add('employee',input)
       if(/视频|图片|照片|链接|截图|小红书|录屏|拍照/.test(input)&&!/不用|不需|请勿|不要|视频客服/.test(input)){share();add('customer','我发过来了，您看一下。')}
       else if(!active.disclosed){add('customer',sc.hidden_facts[0].split('：').at(-1));active.disclosed=true}
       else add('customer','明白了。那下一步我需要注意什么？')
       setText('');refresh(rev+1)
      }}>
      <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="输入你的回复，按句号或问号分句…" maxLength={600}></textarea>
      <div><button type="button" disabled={!submitted} onClick={onEnded}>结束并核对要点</button><button disabled={!text.trim()}>发送回复</button></div>
      </form>
    </section>
  </div>
 </main>
}
createRoot(document.getElementById('root')).render(<WorkbenchApp/>)
