// 开发期：竖屏首屏完整性检查（不经过横屏 resize）。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT=9352; const ROOT=path.resolve(process.cwd()); const SHOTS=path.join(ROOT,'test','shots');
const PROFILE=path.join(process.env.TEMP||ROOT,`jd-portrait-${Date.now()}`);
await fs.mkdir(SHOTS,{recursive:true});
const edge=spawn(EDGE,['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'about:blank'],{stdio:'ignore'});
const delay=(ms)=>new Promise(r=>setTimeout(r,ms));
let page; for(let i=0;i<40&&!page;i+=1){try{const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();page=l.find(t=>t.type==='page')}catch{} if(!page)await delay(250)}
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
let seq=0;const pending=new Map();const errors=[];
ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result)}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text)});
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression)=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value};
const wait=async(sel,timeout=12000)=>{const s=Date.now();while(Date.now()-s<timeout){if(await ev(`Boolean(document.querySelector(${JSON.stringify(sel)}))`))return true;await delay(160)}return false};
const click=async(sel)=>{const ok=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true})()`);if(!ok)throw new Error('missing '+sel);await delay(300)};
const shot=async(name)=>{const r=await send('Page.captureScreenshot',{format:'png',fromSurface:true});await fs.writeFile(path.join(SHOTS,name),Buffer.from(r.data,'base64'))};
await send('Page.enable');await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,screenOrientation:{type:'portraitPrimary',angle:0}});
await send('Page.navigate',{url:'http://127.0.0.1:3000/'});await delay(1600);
await shot('portrait-title.png');
await click('[data-action="open-solo"]');await wait('[data-action="start-solo"]');await click('[data-action="start-solo"]');await wait('.game-screen');await delay(1100);
const info=await ev(`(()=>{const s=document.querySelector('.game-screen');const tops=document.querySelectorAll('.game-topbar').length;return {topbars:tops,screens:document.querySelectorAll('.game-screen').length,bodyW:document.body.scrollWidth,bodyH:document.body.scrollHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight,screenH:s.getBoundingClientRect().height,scrollY:window.scrollY,topbar:s.querySelector('.game-topbar')?.getBoundingClientRect().toJSON(),boardW:document.querySelector('.board')?.getBoundingClientRect().width,varBoard:getComputedStyle(s).getPropertyValue('--board-w'),inline:s.getAttribute('style'),portrait:matchMedia('(orientation: portrait)').matches}})()`);
await shot('adapt-portrait-fresh-top.png');
await ev(`window.scrollTo(0,document.body.scrollHeight)`);await delay(500);await shot('adapt-portrait-fresh-bottom.png');
console.log(JSON.stringify({info,errors},null,2));ws.close();edge.kill();process.exit(0);
