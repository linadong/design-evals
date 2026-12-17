import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {handleApi} from '../backend/api.js';
import {publicUrl} from '../backend/public-web.js';

// Public version: no access code. Each anonymous visitor (signed cookie) may research a few
// companies per Beijing day; a per-IP and a site-wide daily cap bound model spend.
const cookieName='design-evals-visitor';
const DAY_MS=86400000,BEIJING_MS=8*3600000;
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const active=new Map();

const positive=(value,fallback)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:fallback;};
export function limits(env){
 return {
  companies:positive(env.DESIGN_EVALS_DAILY_COMPANIES,3),
  aiPerCompany:positive(env.DESIGN_EVALS_AI_PER_COMPANY,5),
  collects:positive(env.DESIGN_EVALS_DAILY_COLLECTS,15),
  ipCompanies:positive(env.DESIGN_EVALS_DAILY_COMPANIES_PER_IP,9),
  siteAi:positive(env.DESIGN_EVALS_DAILY_AI_TOTAL,150),
 };
}
export function beijingDay(now){
 const shifted=now+BEIJING_MS,day=new Date(shifted).toISOString().slice(0,10);
 const resetAt=new Date(Math.floor(shifted/DAY_MS)*DAY_MS+DAY_MS-BEIJING_MS).toISOString();
 return {day,resetAt,ttl:Math.max(60,Math.ceil((Date.parse(resetAt)-now)/1000)+3600)};
}
export const companyKey=url=>publicUrl(url).hostname.toLowerCase().replace(/^www\./,'');

function sign(secret,id){return id+'.'+createHmac('sha256',secret).update('visitor:'+id).digest('base64url');}
function visitor(request,secret){
 const raw=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(raw){const[id,sig,extra]=raw.split('.');if(!extra&&/^[A-Za-z0-9_-]{16,40}$/.test(id||'')&&equal(raw,sign(secret,id)))return {id,fresh:false};}
 return {id:randomBytes(16).toString('base64url'),fresh:true};
}
const clientIp=request=>request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||request.headers.get('x-real-ip')||'unknown';
const ipKey=(secret,ip)=>createHmac('sha256',secret).update('ip:'+ip).digest('base64url').slice(0,24);

function summary(record,lim,resetAt){
 const used=Object.keys(record.companies);
 return {companiesLimit:lim.companies,companiesUsed:used,companiesRemaining:Math.max(0,lim.companies-used.length),aiPerCompany:lim.aiPerCompany,aiUsed:record.companies,resetAt};
}

// store: {get(key) -> value|null, set(key,value,{ttl})}. Vercel Runtime Cache in production.
export async function handlePublic(request,env,dependencies={},now=Date.now()){
 const url=new URL(request.url),path=url.pathname.replace(/^\/api\/design-evals/,'');
 const secret=env.DESIGN_EVALS_SESSION_SECRET;
 if(!secret||secret.length<32||!dependencies.store)return json({error:'服务尚未配置完成，请稍后再试。'},503);
 if(request.method!=='GET'&&request.headers.get('origin')!==url.origin)return json({error:'请从 Design Evals 页面发起请求。'},403);
 if(!['/status','/collect','/analyze'].includes(path))return json({error:'接口不存在。'},404);
 const store=dependencies.store,lim=limits(env),{day,resetAt,ttl}=beijingDay(now);
 const who=visitor(request,secret);
 const setCookie=who.fresh?{'Set-Cookie':`${cookieName}=${sign(secret,who.id)}; HttpOnly; SameSite=Strict; Path=/api/design-evals; Max-Age=31536000${url.protocol==='https:'?'; Secure':''}`}:{};
 const reply=async(response,extra={})=>{const headers=new Headers(response.headers);for(const[k,v]of Object.entries({...setCookie,...extra}))headers.set(k,v);return new Response(response.body,{status:response.status,headers});};
 const vKey=`v:${day}:${who.id}`,iKey=`ip:${day}:${ipKey(secret,clientIp(request))}`,sKey=`site:${day}`;
 const record=(await store.get(vKey))||{companies:{},collects:0};

 if(path==='/status'){
  if(request.method!=='GET')return json({error:'请求方式不支持。'},405,setCookie);
  const status=await handleApi(new Request(new URL('/api/status',url),{method:'GET'}),env,dependencies);
  return json({...(await status.json()),quota:summary(record,lim,resetAt)},status.status,setCookie);
 }
 if(request.method!=='POST')return json({error:'请求方式不支持。'},405,setCookie);
 const bytes=new Uint8Array(await request.arrayBuffer());
 let company;try{company=companyKey(JSON.parse(new TextDecoder().decode(bytes)).url);}catch{return json({error:'请输入完整的公开网页地址。'},400,setCookie);}
 const known=company in record.companies;
 const quota=()=>summary(record,lim,resetAt);
 if(!known&&Object.keys(record.companies).length>=lim.companies)return json({error:`今天已研究 ${lim.companies} 家公司，北京时间明天 0 点恢复。已有研究可以继续编辑和导出。`,quota:quota()},429,setCookie);
 const ipRecord=(await store.get(iKey))||{companies:[]};
 if(!known&&!ipRecord.companies.includes(company)&&ipRecord.companies.length>=lim.ipCompanies)return json({error:'当前网络今天的研究次数已用完，北京时间明天 0 点恢复。',quota:quota()},429,setCookie);
 if(path==='/collect'&&record.collects>=lim.collects)return json({error:'今天的网页采集次数已用完，北京时间明天 0 点恢复；可以手动补充来源和截图。',quota:quota()},429,setCookie);
 let site;
 if(path==='/analyze'){
  if((record.companies[company]||0)>=lim.aiPerCompany)return json({error:`这家公司今天的 ${lim.aiPerCompany} 次 AI 分析已用完，北京时间明天 0 点恢复。可以继续手动编辑提案。`,quota:quota()},429,setCookie);
  site=(await store.get(sKey))||{ai:0};
  if(site.ai>=lim.siteAi)return json({error:'今天的公共 AI 分析额度已用完，北京时间明天 0 点恢复。已有研究可以继续编辑和导出。',quota:quota()},503,setCookie);
 }
 if(active.has(who.id)&&now-active.get(who.id)<125000)return json({error:'已有一个任务正在进行，请等它完成后再试。'},429,setCookie);
 active.set(who.id,now);
 try{
  const forwarded=new Request(new URL('/api'+path,url),{method:'POST',headers:request.headers,body:bytes,signal:request.signal});
  const response=await handleApi(forwarded,env,dependencies);
  // Model calls cost money even when the answer is unusable: count every call that reached the provider.
  const reachedModel=path==='/analyze'&&(response.ok||response.status===502||response.status===429);
  // A collection that found nothing (site blocks bots, empty page) must not use up a company slot.
  let collectedNothing=false;
  if(path==='/collect'&&response.ok){try{collectedNothing=!(await response.clone().json()).sources?.length;}catch{collectedNothing=true;}}
  if(path==='/collect'&&response.ok){record.collects++;}
  if((response.ok&&!collectedNothing)||reachedModel){
   record.companies[company]=(record.companies[company]||0)+(reachedModel?1:0);
   if(!ipRecord.companies.includes(company)){ipRecord.companies.push(company);await store.set(iKey,ipRecord,{ttl});}
  }
  if(response.ok||reachedModel)await store.set(vKey,record,{ttl});
  if(reachedModel){site.ai++;await store.set(sKey,site,{ttl});}
  return reply(response,{'X-Design-Evals-Quota':encodeURIComponent(JSON.stringify(quota()))});
 }finally{active.delete(who.id);}
}
