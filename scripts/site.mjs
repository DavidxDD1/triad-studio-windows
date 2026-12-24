import { build, preview } from 'vite'
import { marked } from 'marked'
import { readFileSync, writeFileSync, copyFileSync, cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const read = path => readFileSync(path,'utf8')
const outDir=resolve('site-dist')
const archive=existsSync('.git') && !process.env.TRIAD_NO_ARCHIVE
const sections=['install','usage','privacy','troubleshooting'].map(id=>{
  const md=read('docs/'+id+'.md')
  return {id,title:md.split('\n')[0].slice(2),body:marked.parse(md).replace(/href="([a-z]+)\.md"/g,'href="#$1"')}
})
const word=read('src/ui/brand/Wordmark.tsx').match(/<svg[\s\S]*<\/svg>/)[0].replace('className=', 'class=')
const mark=read('public/triad.svg').match(/<g id="triad-mark">([\s\S]*?)<\/g>/)[1]
const brand='<svg viewBox="0 0 332 270" fill="currentColor" aria-hidden="true">'+mark+'</svg>'+word
const repo=process.env.GITHUB_REPOSITORY
const githubPath=process.env.GITHUB_ACTIONS==='true'&&/^[\w.-]+\/[\w.-]+$/.test(repo)?repo:'JaneEric/triad-studio'
const github=`<a class="button github" href="https://github.com/${githubPath}" target="_blank" rel="noopener noreferrer" aria-label="前往 GitHub 主页（新标签页打开）">
  ${read('site/github.svg').trim()}
  <span><span class="wide">前往 </span>GitHub<span class="wide"> 主页</span></span>
  <i data-icon="external"></i>
</a>`
function template(html,ctx){
  const doc=ctx.filename.endsWith('docs/index.html')
  const root=doc?'../':'./'
  const logo='<a class="brand" href="'+root+'">'+brand+'</a>'
  const download=archive?'<a href="'+root+'triad-studio.zip" download aria-label="下载源码" title="下载源码"><i data-icon="download"></i><span>下载源码</span></a>':''
  const nav='<a href="'+root+'#flow">工作原理</a><a href="'+root+'docs/">使用文档</a><a href="'+root+'#faq">常见问题</a>'
  const head='<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><meta property="og:title" content="Triad Studio"><meta property="og:type" content="website"><meta property="og:description" content="Gemini、Claude 与 Codex 共用一个本地工作台。"><link rel="icon" href="/triad.svg"><link rel="stylesheet" href="/base.css">'+(doc?'<link rel="stylesheet" href="/guide.css">':'')+
    '<script>try{document.documentElement.dataset.theme=localStorage.getItem("triad-site")||"dark"}catch{document.documentElement.dataset.theme="dark"}</script>'
  return html.replace('<!--head-->',head)
    .replace('<!--header-->',`<header>
      ${logo}
      <nav aria-label="主导航">${nav}</nav>
      <div class="header-actions"><button id="mode" aria-label="切换配色"></button>${download}${github}</div>
    </header>`)
    .replace('<!--footer-->','<footer>'+logo+'<small>© 2026 <a href="https://github.com/JaneEric">Oliver Chen</a></small><a href="'+root+'docs/#privacy">权限与数据</a><a href="'+root+'LICENSE.txt">MIT License</a><a href="'+root+'notices.txt">第三方声明</a></footer>')
    .replace('<!--contents-->',sections.map(s=>'<a href="#'+s.id+'">'+s.title+'</a>').join(''))
    .replace('<!--articles-->',sections.map(s=>'<section id="'+s.id+'">'+s.body+'</section>').join(''))
}
const config={root:resolve('site'),configFile:false,base:'./',publicDir:resolve('public'),build:{outDir,emptyOutDir:true,
  rollupOptions:{input:{main:resolve('site/index.html'),docs:resolve('site/docs/index.html')}}}}
await build({...config,plugins:[{name:'triad-docs',transformIndexHtml:{order:'pre',handler:template}}]})
cpSync('docs/images',outDir+'/docs/images',{recursive:true})
copyFileSync('LICENSE',outDir+'/LICENSE.txt')
writeFileSync(outDir+'/notices.txt',read('THIRD_PARTY_NOTICES.md')+'\n\nGeist\n'+read('public/Geist-OFL.txt')+'\n\nReact\n'+read('node_modules/react/LICENSE'))
if(archive){
  const zip=outDir+'/triad-studio.zip'
  execFileSync('git',['archive','--prefix=triad-studio/','--format=zip','-o',zip,'HEAD'])
  writeFileSync(zip+'.sha256',createHash('sha256').update(readFileSync(zip)).digest('hex')+'  triad-studio.zip\n')
}
if(process.argv.includes('--serve')){
  const server=await preview({...config,preview:{host:'127.0.0.1',port:4390,strictPort:true}})
  server.printUrls()
}
