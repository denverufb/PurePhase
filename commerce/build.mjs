import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const ui=['html','css','js'].map((ext,i)=>'export const '+['html','css','client'][i]+'='+JSON.stringify(read('admin.'+ext))).join('\n')
writeFileSync(new URL('ui.mjs',import.meta.url),ui)
