import test from 'node:test';import assert from 'node:assert/strict';
import {handlePublic,beijingDay,companyKey} from '../server/gateway.mjs';

const origin='https://evals.example';
const env={DESIGN_EVALS_SESSION_SECRET:'fixture-secret-not-real-01234567890123456789',AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fixture-key-not-real'};
const memoryStore=()=>{const m=new Map();return {get:async k=>m.has(k)?structuredClone(m.get(k)):null,set:async(k,v)=>{m.set(k,structuredClone(v));},m};};
let ipSeq=0;
function request(path,{method='GET',body,cookie,ip,site=origin}={}){return new Request(origin+'/api/design-evals/'+path,{method,headers:{origin:site,'content-type':'application/json','x-forwarded-for':ip||'203.0.113.'+(++ipSeq%250),...(cookie?{cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const okModel=(calls)=>async()=>{calls.n++;return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'}]}]});};
const cookieOf=r=>r.headers.get('set-cookie')?.split(';')[0];
const analyzeBody=url=>({url,focus:'',sources:[{id:'E1',url,title:'t',excerpt:'x',limitation:'l'}],mode:'company'});
const collectOk=async()=>new Response('<html><title>t</title><body>hello world</body></html>',{headers:{'content-type':'text/html'}});

test('fails closed without a session secret or quota store',async()=>{
 assert.equal((await handlePublic(request('status'),{},{store:memoryStore()})).status,503);
 assert.equal((await handlePublic(request('status'),env,{})).status,503);
});
test('anyone can open status without a code; visitor cookie is signed, HttpOnly and never exposes credentials',async()=>{
 const r=await handlePublic(request('status'),env,{store:memoryStore()});
 assert.equal(r.status,200);for(const flag of ['HttpOnly','SameSite=Strict','Secure','Path=/api/design-evals'])assert.ok(r.headers.get('set-cookie').includes(flag));
 const text=await r.clone().text();assert.ok(!text.includes('fixture-key-not-real'));assert.ok(!text.includes(env.DESIGN_EVALS_SESSION_SECRET));
 const data=await r.json();assert.equal(data.quota.companiesLimit,3);assert.equal(data.quota.companiesRemaining,3);
 const again=await handlePublic(request('status',{cookie:cookieOf(r)}),env,{store:memoryStore()});assert.equal(again.headers.get('set-cookie'),null);
 const forged=await handlePublic(request('status',{cookie:cookieOf(r).slice(0,-2)+'xx'}),env,{store:memoryStore()});assert.ok(forged.headers.get('set-cookie'),'forged cookie gets a fresh identity');
});
test('cross-origin POST and unknown routes are rejected before any work',async()=>{
 const transport=()=>assert.fail('No cross-origin work');
 assert.equal((await handlePublic(request('collect',{method:'POST',body:{url:'https://a.fixture-co.com'},site:'https://evil.example'}),env,{store:memoryStore(),transport})).status,403);
 for(const route of ['unlock','waitlist','session'])assert.equal((await handlePublic(request(route,route==='session'?{}:{method:'POST',body:{}}),env,{store:memoryStore()})).status,404);
});
test('each visitor researches at most three companies per day; same company keeps working',async()=>{
 const store=memoryStore(),calls={n:0};const first=await handlePublic(request('status'),env,{store});const cookie=cookieOf(first);
 for(const host of ['a','b','c']){const r=await handlePublic(request('analyze',{method:'POST',body:analyzeBody(`https://www.${host}.fixture-co.com/`),cookie}),env,{store,aiFetch:okModel(calls)});assert.notEqual(r.status,429,host);}
 const again=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://a.fixture-co.com/pricing'),cookie}),env,{store,aiFetch:okModel(calls)});assert.notEqual(again.status,429,'www and paths count as the same company');
 const fourth=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://d.fixture-co.com/'),cookie}),env,{store,aiFetch:()=>assert.fail('blocked before model')});
 assert.equal(fourth.status,429);const data=await fourth.json();assert.match(data.error,/3 家公司/);assert.equal(data.quota.companiesRemaining,0);
 assert.equal(calls.n,4);
});
test('AI calls per company are capped and counted even when the model answer is unusable',async()=>{
 const store=memoryStore();const cookie=cookieOf(await handlePublic(request('status'),env,{store}));
 const bad=async()=>new Response('nope',{status:500});
 for(let i=0;i<5;i++)await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://a.fixture-co.com'),cookie}),env,{store,aiFetch:bad});
 const r=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://a.fixture-co.com'),cookie}),env,{store,aiFetch:()=>assert.fail('capped')});
 assert.equal(r.status,429);assert.match((await r.json()).error,/5 次 AI 分析/);
});
test('invalid input is not charged against the quota',async()=>{
 const store=memoryStore();const cookie=cookieOf(await handlePublic(request('status'),env,{store}));
 assert.equal((await handlePublic(request('analyze',{method:'POST',body:{url:'not a url'},cookie}),env,{store})).status,400);
 const r=await handlePublic(request('analyze',{method:'POST',body:{url:'https://a.fixture-co.com',sources:[]},cookie}),env,{store,aiFetch:()=>assert.fail('invalid')});
 assert.equal(r.status,400);const status=await(await handlePublic(request('status',{cookie}),env,{store})).json();assert.equal(status.quota.companiesRemaining,3);
});
test('clearing cookies does not escape the per-network cap',async()=>{
 const store=memoryStore(),calls={n:0},ip='198.51.100.7';
 for(let i=0;i<9;i++){const r=await handlePublic(request('analyze',{method:'POST',body:analyzeBody(`https://c${i}.fixture-co.com`),ip}),env,{store,aiFetch:okModel(calls)});assert.notEqual(r.status,429);}
 const r=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://c99.fixture-co.com'),ip}),env,{store,aiFetch:()=>assert.fail('ip cap')});
 assert.equal(r.status,429);assert.match((await r.json()).error,/当前网络/);
});
test('site-wide daily AI cap stops all model calls',async()=>{
 const store=memoryStore(),calls={n:0},capped={...env,DESIGN_EVALS_DAILY_AI_TOTAL:'2'};
 for(let i=0;i<2;i++)await handlePublic(request('analyze',{method:'POST',body:analyzeBody(`https://s${i}.fixture-co.com`)}),capped,{store,aiFetch:okModel(calls)});
 const r=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://s9.fixture-co.com')}),capped,{store,aiFetch:()=>assert.fail('site cap')});
 assert.equal(r.status,503);assert.match((await r.json()).error,/公共 AI 分析额度/);
});
test('collection counts toward companies and has its own daily cap',async()=>{
 const store=memoryStore();const cookie=cookieOf(await handlePublic(request('status'),env,{store}));const capped={...env,DESIGN_EVALS_DAILY_COLLECTS:'1'};
 const deps={store,transport:collectOk};
 const ok=await handlePublic(request('collect',{method:'POST',body:{url:'https://a.fixture-co.com'},cookie}),capped,deps);
 assert.equal(ok.status,200,await ok.clone().text());{const r=await handlePublic(request('collect',{method:'POST',body:{url:'https://a.fixture-co.com'},cookie}),capped,deps);assert.equal(r.status,429);assert.match((await r.json()).error,/采集次数/);}
});
test('one running task per visitor prevents parallel duplicate work',async()=>{
 const store=memoryStore();const cookie=cookieOf(await handlePublic(request('status'),env,{store}));let release;
 const slow=()=>new Promise(resolve=>{release=()=>resolve(Response.json({status:'completed',output:[]}));});
 const first=handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://a.fixture-co.com'),cookie}),env,{store,aiFetch:slow});
 await new Promise(r=>setTimeout(r,10));
 const second=await handlePublic(request('analyze',{method:'POST',body:analyzeBody('https://a.fixture-co.com'),cookie}),env,{store,aiFetch:()=>assert.fail('parallel')});
 assert.equal(second.status,429);release();await first;
});
test('Beijing day boundary and company normalisation',()=>{
 const before=Date.parse('2026-12-16T15:59:00Z'),after=Date.parse('2026-12-16T16:01:00Z');
 assert.equal(beijingDay(before).day,'2026-12-16');assert.equal(beijingDay(after).day,'2026-12-17');
 assert.equal(beijingDay(before).resetAt,'2026-12-16T16:00:00.000Z');
 assert.equal(companyKey('https://WWW.Linear.app/pricing?x=1'),'linear.app');
});
test('a collection that finds no content does not use a company slot',async()=>{
 const store=memoryStore();const cookie=cookieOf(await handlePublic(request('status'),env,{store}));
 const empty=async()=>new Response('blocked',{status:403});
 const r=await handlePublic(request('collect',{method:'POST',body:{url:'https://blocked.fixture-co.com'},cookie}),env,{store,transport:empty});
 assert.equal(r.status,200);assert.equal((await r.json()).sources.length,0);
 const status=await(await handlePublic(request('status',{cookie}),env,{store})).json();assert.equal(status.quota.companiesRemaining,3);
});
