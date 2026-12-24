import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'

const run = (file,...args) => execFileSync(file,args,{encoding:'utf8',maxBuffer:8*1024*1024})
const read = f => readFileSync(f,'utf8')
const inGit = existsSync('.git')
const output = resolve('site-dist')
const required = ['LICENSE','THIRD_PARTY_NOTICES.md','README.md','README.en.md','package-lock.json',
  'runtime/scripts/codex-dispatch.mjs','runtime/scripts/claude-advisor.mjs','docs/install.md','docs/usage.md','SECURITY.md']
const files = inGit ? run('git','ls-files','-z').split('\0').filter(Boolean) :
  readdirSync('.',{recursive:true}).filter(f=>! /^(node_modules|dist|dist-server|site-dist|work|releases)\//.test(f)&&!lstatSync(f).isDirectory())
const blocked = /(^|\/)(work|releases|dist|node_modules|\.codex|\.gemini|\.triad-studio|\.env[^/]*|\.DS_Store)(\/|$)|\.(pem|key|log|jsonl|p12|sqlite|zip)$/i
const secret = /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[\w-]{30,}|AKIA[A-Z0-9]{16}|\/(?:Users|home)\/[\w.-]+\/|\/var\/folders\//
for(const f of required) assert(files.includes(f),'Missing '+f)
if(inGit) assert.equal(run('git','status','--porcelain','--untracked-files=normal'),'','Commit the intended changes before packaging')
for(const f of files){
  assert(!blocked.test(f),'Local artifact '+f)
  assert(lstatSync(f).isFile(),'Unexpected link '+f)
  if(/\.(png|ico|woff2)$/.test(f)) continue
  const text=read(f)
  assert(!secret.test(text),'Review possible credential or local path in '+f)
  if(f.endsWith('.md')) for(const [,url] of text.matchAll(/\]\(([^)]+)\)/g)){
    if(!/^(https?:|#)/.test(url)) assert(existsSync(resolve(dirname(f),url.split('#')[0])),f+' → '+url)
  }
}
for(const entry of ['index.html','docs/index.html']){
  const page=read(join(output,entry))
  assert(!page.includes('<!--head-->') && !secret.test(page),'Invalid page '+entry)
  const header=page.match(/<header>([\s\S]*?)<\/header>/)?.[1] ?? ''
  const githubLinks=[...header.matchAll(/href="https:\/\/github\.com\/([^"]+)"/g)]
  assert.equal(githubLinks.length,1,'Expected one GitHub link in '+entry)
  assert.equal(githubLinks[0][1],process.env.GITHUB_ACTIONS==='true'?process.env.GITHUB_REPOSITORY:'JaneEric/triad-studio','Unexpected GitHub destination in '+entry)
  for(const [,url] of page.matchAll(/ (?:src|href)="([^"]+)"/g)){
    if(/^https?:/.test(url))continue
    assert(!url.startsWith('/'),'Root-relative URL '+url)
    const [file,fragment]=url.split('#')
    const path=file?resolve(output,dirname(entry),file,file.endsWith('/')?'index.html':''):join(output,entry)
    assert(path.startsWith(output+'/')&&existsSync(path),entry+' → '+url)
    if(fragment) assert(read(path).includes('id="'+fragment+'"'),'Missing fragment '+url)
  }
}
if(inGit){
  const zip=join(output,'triad-studio.zip')
  const hash=createHash('sha256').update(readFileSync(zip)).digest('hex')
  assert.equal(read(zip+'.sha256').trim(),hash+'  triad-studio.zip')
  const packed=run('unzip','-Z1',zip).trim().split('\n').filter(f=>!f.endsWith('/')).sort()
  assert.deepEqual(packed,files.map(f=>'triad-studio/'+f).sort())
  assert.equal(run('unzip','-z',zip).trim().split('\n').at(-1),run('git','rev-parse','HEAD').trim())
  console.log('ZIP SHA-256',hash)
}
console.log('Checked', files.length, 'source files, documentation links and static entry points.')
