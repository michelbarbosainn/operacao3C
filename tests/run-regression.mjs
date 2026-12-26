import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const unitOnly=process.argv.includes('--unit');
const files=readdirSync(new URL('.',import.meta.url)).filter(f=>f.endsWith('.mjs')&&f!=='run-regression.mjs').sort();
const browserTests=new Set(['multifilial-design-regression.mjs']);
let passed=0,failed=0,skipped=0;
for(const file of files){
 if(unitOnly&&browserTests.has(file)){console.log('SKIP (browser explicitly excluded): '+file);skipped++;continue;}
 const p=spawnSync(process.execPath,[fileURLToPath(new URL(file,import.meta.url))],{stdio:'inherit',env:process.env});
 if(p.status===0){passed++;console.log('PASS '+file);}else{failed++;console.error('FAIL '+file);}
}
console.log(`Regression: ${passed} passed, ${failed} failed, ${skipped} skipped`);
process.exitCode=failed?1:0;
