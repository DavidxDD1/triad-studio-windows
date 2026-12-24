import React,{useState,useEffect} from 'react'
import { createRoot } from 'react-dom/client'
import { AgentLogo, AGENT_BRAND } from '../src/ui/brand/AgentLogo'
import { drawWave } from '../src/ui/backgrounds/drawWave'
import './shared'
import './home.css'

const scenarios=[
  ['Portfolio','重设计作品集首页','我想让作品集首页更像一本摄影杂志。先看看怎么排，再帮我把首页改好。','我会先梳理首屏的阅读顺序，再调整排版，保留原来的作品和导航。','让第一张照片占满首屏的三分之二。项目名和年份放在同一条基线上，给下一组作品留一点预告。','调整了首图比例和标题间距。首页构建通过，原有的 12 个项目链接均可访问。','首页已更新。建议再用一张竖幅照片检查裁切效果。'],
  ['ClipKit','整理剪贴板历史','剪贴板越用越乱，帮我加个搜索，想清楚怎么分组，直接做出来。','先评估按内容还是按时间分组，再加入本地搜索，不改变已有的复制操作。','保留时间顺序，把图片、链接和文本做成可叠加的筛选条件。搜索结果标出匹配片段。','加入本地索引、类型筛选和空结果提示。搜索与复制的 9 项用例已通过。','可以用关键词和类型一起过滤了。已有收藏和复制快捷键保持不变。'],
  ['Lens Notes','相机参数对比工具','我想快速比较两台相机，别堆满参数，先定一下展示方式，再做个能用的页面。','我会先选出影响购买的参数，再用本地示例数据实现双机对比。','默认只展示重量、画幅和防抖。把相同规格折叠起来，突出差异，并保留查看完整规格的入口。','完成机型选择和差异高亮，补了缺失参数的占位。对比逻辑测试已通过。','已完成双机对比。正式使用前，请把示例规格换成你核实过的数据。']
]
const agents=['gemini','claude','codex','gemini'] as const
const verbs=['梳理需求','评审方案','执行与验证','复核结果']
const symbols={
  folder:'M3 6q0-1 1-1h6l2 2h8q1 0 1 1v10q0 1-1 1H4q-1 0-1-1Z',
  next:'M9 6l6 6-6 6',plus:'M12 4v16M4 12h16', mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 1 1-6 0ZM5 10v1a7 7 0 1 0 14 0v-1m-7 8v4',
  panel:'M3 5h18v14H3zM9 5v14', up:'M12 20V4M5 11l7-7 7 7',pause:'M8 5v14M16 5v14',
  play:'M6 4v16l14-8Z', replay:'M4 10a8 8 0 1 1 1 7M4 4v6h6'
}
function Glyph({name}:{name:keyof typeof symbols}){
  return <svg width="17" height="17" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={symbols[name]}/></svg>
}
function Demo(){
  const [project,choose]=useState(0)
  const [step,change]=useState(3)
  const [playing,play]=useState(false)
  const data=scenarios[project]
  const start=()=>{change(0);play(true)}
  useEffect(()=>{
    document.getElementById('play')!.onclick=()=>{
      const demo=document.getElementById('demo')!
      const available=innerHeight-document.querySelector('header')!.offsetHeight
      demo.scrollIntoView({block:demo.offsetHeight>available?'start':'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
      start()
    }
  },[])
  useEffect(()=>{
    if(!playing)return
    const timer=setTimeout(()=>{if(step<3)change(step+1);else play(false)},3200)
    return ()=>clearTimeout(timer)
  },[playing,step,project])
  return <div className="window">
    <div className="bar">
      <div className="lights"><i/><i/><i/></div>
      <span>Triad Studio</span>
      <button onClick={()=>playing?play(false):step===3?start():play(true)}>
        <Glyph name={playing?'pause':step===3?'replay':'play'}/>{playing?'暂停演示':step===3?'示例回放':'继续演示'}
      </button>
    </div>
    <div className="desk">
      <div className="rail">
        <div className="network">{(['claude','gemini','codex'] as const).map(agent=>
          <div key={agent} className={playing&&agent===agents[step]?'running':''}>
            <AgentLogo agent={agent} monochrome={false}/>{AGENT_BRAND[agent].name}
          </div>)}</div>
        <div className="projects">项目 <span>3</span></div>
        {scenarios.map(([name,title],i)=><button key={name} aria-pressed={project===i} onClick={()=>{choose(i);start()}}>
          <span><Glyph name="folder"/>{name}</span>
          <small>{title}{project===i&&<i className={playing?'spin':''}/>}</small>
        </button>)}
      </div>
      <div className="pane">
        <div className="crumb"><Glyph name="panel"/>{data[0]}<Glyph name="next"/><b>{data[1]}</b><small>{playing?verbs[step]:step===3?'已完成':'已暂停'}</small></div>
        <div className="chat" key={project} aria-live="polite">
          <div className="bubble">{data[2]}</div>
          {agents.slice(0,step+1).map((agent,i)=><div className={playing?'answer enter':'answer'} key={i}><AgentLogo agent={agent} monochrome={false}/>
            <div><strong>{AGENT_BRAND[agent].name}</strong><small>{verbs[i]}</small><p>{data[i+3]}</p></div></div>)}
        </div>
        <div className="composer" aria-hidden="true"><Glyph name="plus"/>告诉 Gemini…<Glyph name="mic"/><span><Glyph name="up"/></span></div>
      </div>
    </div>
  </div>
}
createRoot(document.getElementById('demo')!).render(<Demo/>)
const canvas=document.querySelector('canvas')!
const ctx=canvas.getContext('2d')!
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
let frame=0,last=-100,visible=false
function paint(time:number){
  if(time-last>48 || !time){
    last=time
    drawWave(ctx,canvas.offsetWidth,canvas.offsetHeight,time/1000)
  }
  if(visible&&!document.hidden&&!reduced.matches)frame=requestAnimationFrame(paint)
}
function resume(){
  cancelAnimationFrame(frame)
  const k=Math.min(2,devicePixelRatio)
  canvas.width=canvas.offsetWidth*k
  canvas.height=canvas.offsetHeight*k
  ctx.setTransform(k,0,0,k,0,0)
  last=-100
  paint(performance.now())
}
new ResizeObserver(resume).observe(canvas)
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()}).observe(canvas)
reduced.addEventListener('change',resume)
document.addEventListener('visibilitychange',resume)
