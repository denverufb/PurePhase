import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const ui=['html','css','js'].map((ext,i)=>'export const '+['html','css','client'][i]+'='+JSON.stringify(read('admin.'+ext))).join('\n')
writeFileSync(new URL('ui.mjs',import.meta.url),ui)

const entry=read('worker.mjs').replace("import {html, client, css} from './ui.mjs'",()=>ui.replaceAll('export const ','const '))
writeFileSync(new URL('bundle.txt',import.meta.url),entry+'\n// End PurePhase Operations\n')
