const icons = {
  arrow:'M4 12h16m-7-7 7 7-7 7',
  play:'M6 5Q6 3 8 4L20 11Q21 12 20 13L8 20Q6 21 6 19Z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0',
  moon:'M20.6 14.3A9 9 0 0 1 9.7 3.4a9 9 0 1 0 10.9 10.9Z',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 1 1 1h14q1 0 1-1v-4',
  search:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  copy:'M9 9h11v12H9zM15 6V3H4v12h2',
  check:'M4 12l5 5L20 6',
  external:'M5 19 19 5M6 5h13v13'
}
export const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
for(const el of document.querySelectorAll('[data-icon]')) el.innerHTML=icon(el.dataset.icon)
const button = document.querySelector('#mode')
function theme(name) {
  document.documentElement.dataset.theme=name
  button.innerHTML=icon(name==='light'?'moon':'sun')
  button.setAttribute('aria-label',name==='light'?'切换到深色':'切换到浅色')
}
theme(document.documentElement.dataset.theme)
button.onclick=()=>{
  theme(document.documentElement.dataset.theme==='light'?'dark':'light')
  try{ localStorage.setItem('triad-site',document.documentElement.dataset.theme) }catch{}
}
