import { icon } from './shared'
const field=document.querySelector('.search input')
const links=[...document.querySelectorAll('aside a')]
const sections=links.map(link=>document.getElementById(link.hash.slice(1)))
const label=document.getElementById('matches')
field.oninput=()=>{
  const q=field.value.trim().toLowerCase()
  let hits=0
  links.forEach((link,i)=>{
    const ok=sections[i].textContent.toLowerCase().includes(q)
    link.hidden=!ok
    if(ok) hits++
  })
  label.textContent=q?(hits?'找到 '+hits+' 个章节':'没有匹配的章节，试试「模型」或「端口」'):''
}
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&document.activeElement!==field){e.preventDefault();field.focus()}
  if(e.key==='Escape'){field.value='';field.oninput();field.blur()}
})
function track(){
  const i=sections.findLastIndex(s=>s.getBoundingClientRect().top<=145)
  links.forEach((a,j)=>a.classList.toggle('active',j===Math.max(0,i)))
}
window.addEventListener('scroll',track,{passive:true})
track()
for(const pre of document.querySelectorAll('pre')){
  const code=pre.querySelector('code')
  const prompt=code.classList.contains('language-text')
  const action=prompt?'复制提示词':'复制代码'
  if(prompt) pre.classList.add('prompt')
  const button=document.createElement('button')
  button.className='copy'
  function show(symbol, text){
    button.innerHTML=icon(symbol)+(prompt?text:'')
    button.setAttribute('aria-label',text)
  }
  show('copy',action)
  let reset
  button.onclick=async()=>{
    clearTimeout(reset)
    try{
      await navigator.clipboard.writeText(code.textContent.trimEnd())
      show('check','已复制')
    }catch{
      const range=document.createRange()
      range.selectNodeContents(code)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      button.textContent='请手动复制'
      button.setAttribute('aria-label','请手动复制')
    }
    reset=setTimeout(()=>show('copy',action),1700)
  }
  pre.prepend(button)
}
