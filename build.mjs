import {build} from 'esbuild';
import {mkdir,copyFile,readFile,writeFile,readdir} from 'node:fs/promises';
await mkdir('public/ocr/core',{recursive:true});await mkdir('public/ocr/lang',{recursive:true});
await copyFile('node_modules/tesseract.js/dist/worker.min.js','public/ocr/worker.min.js');
for(const name of await readdir('node_modules/tesseract.js-core'))if(/-lstm\.wasm(?:\.js)?$/.test(name))await copyFile('node_modules/tesseract.js-core/'+name,'public/ocr/core/'+name);
await copyFile('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','public/ocr/lang/eng.traineddata.gz');
await mkdir('public/assets',{recursive:true});
let publicConfig={};
try{publicConfig=JSON.parse(await readFile('supabase/public-config.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const url=process.env.VITE_SUPABASE_URL||publicConfig.url||'';
const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY||publicConfig.key||'';
if(key.startsWith('sb_secret_'))throw new Error('Use only a public Supabase publishable key.');
await build({entryPoints:['src/main.jsx'],bundle:true,minify:true,format:'esm',outfile:'public/assets/app.js',define:{__APP_CONFIG__:JSON.stringify({url,key}),'process.env.NODE_ENV':'"production"'}});
const sw=await readFile('public/sw.js','utf8');await writeFile('public/sw-runtime.js',sw.replace('BUILD_VERSION',Date.now().toString()));
