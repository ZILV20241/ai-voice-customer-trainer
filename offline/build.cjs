const fs=require('fs'),esbuild=require('../frontend/node_modules/esbuild'),path=require('path');
const rows=JSON.parse(require('child_process').execFileSync(process.env.PYTHON || 'python3',['offline/export.py'],{encoding:'utf8'})).map(s=>({...s,has_post:true,roles:s.roles.map(({customer_name,customer_opening,style})=>({customer_name,customer_opening,style})),url:s.url.split('?')[0]}))
const dir=path.resolve("frontend/src")
const logo=k=>'data:image/svg+xml;base64,'+fs.readFileSync('frontend/public/'+k+'.svg').toString('base64');
const source=fs.readFileSync(dir+'/WorkbenchApp.tsx','utf8')
.replaceAll('麦克风 · 接通时授权','离线题库 · 文字演练')
.replaceAll('复练时切换顾客性格、问法与音色。也可手动选声。','离线版模拟角色轮换，仅文字练习，不录音。')
.replaceAll('实战或挑战获得 75 分即可通关，每攻克 4 个不同场景升一级。','离线自测 · 每题回复后查看参考要点。刷新会清空本次进度。')
.replaceAll('选择关卡，开始语音对练','小红书案例 · 文字演练')
.replaceAll('选择「小红书图文」或「小红书视频」，在通话里向顾客索取已有资料。','选择图文或视频案例，练习索取已有资料。')
.replaceAll('统计最近 500 条中的新版实战与挑战成绩。旧版满分 95，教学和专项单独保留。','仅记录本次打开期间的练习。离线自测不计综合成绩。')
.replace(/<div className="xp"[\s\S]*?<\/div>/,'<div className="xp"><Medal/> 今日自测 {today} / 60</div>')
.replaceAll('"/voice" + i + ".svg"',JSON.stringify([0,1,2,3].map(i=>logo('voice'+i)))+'[i]')
.replace('import OfficialVoiceCall from "./OfficialVoiceCall";','')
const demo=fs.readFileSync('offline/drill.tsx','utf8').replace('ORBITART',logo('orbit'))
const result=esbuild.buildSync({stdin:{contents:'const cases='+JSON.stringify(rows)+';\n'+source+'\n'+demo,resolveDir:dir,loader:'tsx'},bundle:true,minify:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}})
const dist='frontend/dist/assets/'
let css=fs.readFileSync(dist+fs.readdirSync(dist).find(n=>n.endsWith('.css')),'utf8').replace(/url\(([^)]+)\)/g,(m,n)=>n.includes('orbit.svg')?'url('+logo("orbit")+')':n.includes('logo.svg')?'url('+logo("logo")+')':n.includes('woff')?'none':m)
const html='<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>石头售后 · 60 题文字演练</title><style>'+css+fs.readFileSync('offline/drill.css','utf8')+'</style><body><div id=root></div><script>'+result.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script></body></html>'
fs.writeFileSync('Practice-60.html',html)
