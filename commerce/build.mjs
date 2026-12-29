import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
let ui=['html','css','js'].map((ext,i)=>'export const '+['html','css','client'][i]+'='+JSON.stringify(read('admin.'+ext))).join('\n')
ui+='\nexport const payHtml='+JSON.stringify(read('preorder.html'))+'\nexport const payJS='+JSON.stringify(read('preorder.js'))
writeFileSync(new URL('ui.mjs',import.meta.url),ui)

const entry=read('worker.mjs').replace("import {html, client, css, payHtml, payJS} from './ui.mjs'",()=>ui.replaceAll('export const ','const '))
writeFileSync(new URL('bundle.txt',import.meta.url),entry+'\n// End PurePhase Operations\n')
